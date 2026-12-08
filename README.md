# Speech Emotion Recognition (FastAPI)

Upload, record or pick a short voice clip and see which of six emotions (Angry, Disgust, Fear, Happy, Neutral, Sad) the model hears.
This version replaces Flask with **FastAPI**, has a new single-page UI (plain HTML, CSS and JavaScript, no build step), and keeps your model code.

## Run
```bash
pip install -r requirements.txt
uvicorn app:app --reload        # http://127.0.0.1:8000   (interactive API docs: /docs)
```
Deploy: the `Procfile` now runs `uvicorn app:app --host 0.0.0.0 --port $PORT`.
Microphone recording needs `localhost` or HTTPS (browser rule).

## What changed
**Backend (Flask → FastAPI)**
| Before (Flask) | Now (FastAPI) |
|---|---|
| `GET /` rendered `index.html` | `GET /` serves `static/index.html` |
| `POST /predict` form, returned an HTML page | `POST /api/predict` (multipart field `audiofile`), returns JSON |
| none | `GET /api/health`, `GET /api/model`, `GET /api/samples`, `/docs` |
| uploads saved in `static/uploads` (public, never deleted, name collisions) | uploads exist only as a temp file during the request and are deleted |
| model loaded on import; any failure crashed the app | loaded at startup; if it fails the server stays up and `/api/health` reports why |
| `.wav` checked by file name only | name, size limit (`MAX_UPLOAD_MB`, default 10), and a real WAV header check; clear status codes (415, 400, 413, 422, 503) |
| inference could run concurrently | one inference at a time, off the event loop |

`predict.py` keeps your model, features and scaler. Three small edits: the analysis window is now named constants (`OFFSET_SECONDS`, `DURATION_SECONDS`), clips shorter than about 1 s raise a clear `ValueError` instead of a cryptic feature error, and that error passes through unwrapped.

**UI**
- One page, no reloads: **Upload** (drag and drop), **Record** (microphone, encoded to WAV in the browser, level meter, 10 s limit) or **Samples** (your six bundled clips).
- Waveform with playback and click-to-seek. The part the model actually hears (0.5 s to 3.5 s) is shaded, and short or long clips get a plain-language note.
- Result: emotion with a face glyph, confidence, all six probabilities as animated bars, a "close call" hint from the top two scores, a note with the model's own test accuracy (57.4% from `model_config.json`, vs about 16.7% for guessing), and a text summary download.
- Samples show the dataset label (from the CREMA-D file name) after the result, so you can see when the model agrees or not.
- Recent analyses for the session, a live model status pill, toasts, keyboard-accessible tabs, mobile layout.

## API
`POST /api/predict` with `audiofile` (a .wav) returns:
```json
{"emotion":"Happy","confidence":70.0,
 "probabilities":[{"emotion":"Happy","probability":70.0}, "..."],
 "analysis":{"offset_seconds":0.5,"duration_seconds":3.0,"clip_seconds":2.2},
 "processing_ms":412}
```
Percentages are 0 to 100, as in your original code.

## Files
```
app.py            FastAPI app          audio_utils.py  WAV check, label parsing (dependency-free)
predict.py        your model code      requirements.txt, Procfile
model/            unchanged            static/index.html, css/style.css, js/*.js, samples/*.wav
tests/            test_audio_utils.py (stdlib), test_api.py (pytest + fake model)
```
**Delete from the old project:** `templates/`, `static/uploads/` (the 6 clips moved to `static/samples/`) and the stray `static/ style.css`.
`model/emotion_model.h5` and `emotion_model.keras` are not used (only the weights file is), so they can go too.

## Notes
- Accuracy is modest (57.4% on the held-out test set). Results are estimates for learning and demonstration, not a judgment of a person.
- `scaler.pkl` and `label_encoder.pkl` were saved with scikit-learn 1.6.1, so `requirements.txt` pins it.
- Not run in the sandbox where this was written: FastAPI, TensorFlow and librosa could not be installed there. The UI was tested in a browser against a stand-in server with fixed answers, and `tests/test_audio_utils.py` passes. Please run the app and `pytest` once on your machine.
