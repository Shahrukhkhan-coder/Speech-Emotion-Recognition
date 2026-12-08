import importlib
import json
import logging
import os
import tempfile
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from audio_utils import dataset_label, looks_like_wav, wav_duration

logger = logging.getLogger("ser")

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
SAMPLES_DIR = STATIC_DIR / "samples"
CONFIG_PATH = BASE_DIR / "model" / "model_config.json"
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "10"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024


# ---------- response models ----------
class ProbabilityItem(BaseModel):
    emotion: str
    probability: float  # percent, 0-100


class AnalysisWindow(BaseModel):
    offset_seconds: float
    duration_seconds: float
    clip_seconds: Optional[float] = None


class PredictResponse(BaseModel):
    emotion: str
    confidence: float  # percent, 0-100
    probabilities: List[ProbabilityItem]  # sorted, highest first
    analysis: AnalysisWindow
    processing_ms: int


class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    error: Optional[str] = None


class ModelInfo(BaseModel):
    classes: List[str]
    test_accuracy: Optional[float] = None  # fraction 0-1, from model_config.json
    input_shape: List[int]
    n_mfcc: int
    analysis_offset_seconds: float
    analysis_duration_seconds: float
    max_upload_mb: int


class SampleItem(BaseModel):
    id: str
    url: str
    dataset_label: Optional[str] = None
    seconds: Optional[float] = None


# ---------- app ----------
@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.predictor = None
    app.state.load_error = None
    app.state.lock = threading.Lock()  # one inference at a time
    try:
        # Importing predict.py loads the Keras weights, scaler and label encoder.
        app.state.predictor = await run_in_threadpool(importlib.import_module, "predict")
        logger.info("Model loaded.")
    except Exception as exc:  # keep the server up so /api/health can report the problem
        logger.exception("Model failed to load")
        app.state.load_error = f"{type(exc).__name__}: {exc}"
    yield


app = FastAPI(
    title="Speech Emotion Recognition",
    description="Predicts the emotion in a short speech recording (WAV).",
    version="2.0.0",
    lifespan=lifespan,
)


def _read_config() -> dict:
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


@app.get("/", include_in_schema=False)
def index():
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/health", response_model=HealthResponse)
def health(request: Request):
    loaded = request.app.state.predictor is not None
    return HealthResponse(
        status="ok" if loaded else "degraded",
        model_loaded=loaded,
        error=request.app.state.load_error,
    )


@app.get("/api/model", response_model=ModelInfo)
def model_info(request: Request):
    cfg = _read_config()
    predictor = request.app.state.predictor
    return ModelInfo(
        classes=cfg.get("classes", []),
        test_accuracy=cfg.get("test_accuracy"),
        input_shape=cfg.get("input_shape", []),
        n_mfcc=cfg.get("n_mfcc", 40),
        analysis_offset_seconds=getattr(predictor, "OFFSET_SECONDS", 0.5),
        analysis_duration_seconds=getattr(predictor, "DURATION_SECONDS", 3),
        max_upload_mb=MAX_UPLOAD_MB,
    )


@app.get("/api/samples", response_model=List[SampleItem])
def samples():
    if not SAMPLES_DIR.is_dir():
        return []
    return [
        SampleItem(
            id=p.stem,
            url=f"/static/samples/{p.name}",
            dataset_label=dataset_label(p.name),
            seconds=wav_duration(p),
        )
        for p in sorted(SAMPLES_DIR.glob("*.wav"))
    ]


@app.post("/api/predict", response_model=PredictResponse)
def predict(request: Request, audiofile: UploadFile = File(...)):
    """Upload a .wav file (multipart field `audiofile`) and get the predicted emotion."""
    predictor = request.app.state.predictor
    if predictor is None:
        raise HTTPException(503, "The model is not loaded. Check /api/health for details.")

    name = audiofile.filename or ""
    if not name.lower().endswith(".wav"):
        raise HTTPException(415, "Only .wav files are supported.")

    data = audiofile.file.read(MAX_UPLOAD_BYTES + 1)
    if not data:
        raise HTTPException(400, "The file is empty.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"The file is larger than {MAX_UPLOAD_MB} MB.")
    if not looks_like_wav(data[:12]):
        raise HTTPException(400, "This is not a valid WAV file.")

    # The upload only exists on disk for the duration of the request.
    fd, tmp_path = tempfile.mkstemp(suffix=".wav")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        started = time.perf_counter()
        try:
            with request.app.state.lock:
                emotion, confidence, probabilities = predictor.predict_emotion(tmp_path)
        except ValueError as exc:  # e.g. clip too short
            raise HTTPException(422, str(exc))
        except Exception:
            logger.exception("Prediction failed")
            raise HTTPException(500, "The model could not process this audio.")
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        clip_seconds = wav_duration(tmp_path)
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass

    ranked = sorted(probabilities.items(), key=lambda kv: kv[1], reverse=True)
    return PredictResponse(
        emotion=str(emotion),
        confidence=round(float(confidence), 2),
        probabilities=[ProbabilityItem(emotion=str(k), probability=round(float(v), 2)) for k, v in ranked],
        analysis=AnalysisWindow(
            offset_seconds=getattr(predictor, "OFFSET_SECONDS", 0.5),
            duration_seconds=getattr(predictor, "DURATION_SECONDS", 3),
            clip_seconds=clip_seconds,
        ),
        processing_ms=elapsed_ms,
    )


STATIC_DIR.mkdir(exist_ok=True)
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
