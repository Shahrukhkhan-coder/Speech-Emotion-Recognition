"""API tests with a fake predictor (no TensorFlow needed).  Run:  pip install pytest httpx && pytest"""
import importlib
import io
import struct
import sys
import types
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
PROBS = {"Angry": 5.0, "Disgust": 5.0, "Fear": 5.0, "Happy": 70.0, "Neutral": 10.0, "Sad": 5.0}


def wav_bytes(seconds=2.0, rate=16000):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        w.writeframes(struct.pack("<h", 0) * int(seconds * rate))
    return buf.getvalue()


@pytest.fixture()
def fake():
    mod = types.ModuleType("predict")
    mod.OFFSET_SECONDS, mod.DURATION_SECONDS = 0.5, 3
    mod.predict_emotion = lambda path: ("Happy", 70.0, dict(PROBS))
    return mod


@pytest.fixture()
def client(fake, monkeypatch):
    monkeypatch.setitem(sys.modules, "predict", fake)
    import app as app_module
    importlib.reload(app_module)
    with TestClient(app_module.app) as c:
        yield c


def post(client, name="clip.wav", data=None):
    return client.post("/api/predict", files={"audiofile": (name, data if data is not None else wav_bytes(), "audio/wav")})


def test_health_and_model(client):
    assert client.get("/api/health").json() == {"status": "ok", "model_loaded": True, "error": None}
    info = client.get("/api/model").json()
    assert info["classes"] == ["Angry", "Disgust", "Fear", "Happy", "Neutral", "Sad"]
    assert info["analysis_offset_seconds"] == 0.5


def test_samples_listed_with_dataset_labels(client):
    labels = {s["dataset_label"] for s in client.get("/api/samples").json()}
    assert {"Angry", "Happy", "Sad", "Neutral", "Disgust"} <= labels


def test_predict_success_is_sorted(client):
    r = post(client)
    assert r.status_code == 200
    body = r.json()
    assert body["emotion"] == "Happy" and body["confidence"] == 70.0
    probs = [p["probability"] for p in body["probabilities"]]
    assert probs == sorted(probs, reverse=True) and abs(sum(probs) - 100) < 0.01
    assert body["analysis"]["clip_seconds"] == 2.0


def test_rejects_bad_input(client):
    assert post(client, "notes.txt", b"hello").status_code == 415
    assert post(client, "fake.wav", b"this is not a wav file").status_code == 400
    assert post(client, "empty.wav", b"").status_code == 400


def test_short_audio_maps_to_422(client, fake):
    def boom(path):
        raise ValueError("This recording is too short.")
    fake.predict_emotion = boom
    r = post(client)
    assert r.status_code == 422 and "too short" in r.json()["detail"]
