"""Small, dependency-free helpers (kept separate from FastAPI so they are easy to test)."""
import wave
from pathlib import Path
from typing import Optional

# CREMA-D file names look like 1001_DFA_ANG_XX.wav -> ActorID_Sentence_Emotion_Level
CREMA_D_EMOTIONS = {
    "ANG": "Angry",
    "DIS": "Disgust",
    "FEA": "Fear",
    "HAP": "Happy",
    "NEU": "Neutral",
    "SAD": "Sad",
}


def looks_like_wav(head: bytes) -> bool:
    """True if the first bytes are a RIFF/WAVE header."""
    return len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WAVE"


def dataset_label(filename: str) -> Optional[str]:
    """Emotion encoded in a CREMA-D style file name, or None if it does not follow the pattern."""
    parts = Path(filename).stem.split("_")
    if len(parts) >= 3:
        return CREMA_D_EMOTIONS.get(parts[2].upper())
    return None


def wav_duration(path) -> Optional[float]:
    """Duration in seconds of a PCM WAV file, or None if it cannot be read."""
    try:
        with wave.open(str(path), "rb") as w:
            return round(w.getnframes() / float(w.getframerate()), 2)
    except (wave.Error, EOFError, OSError, ZeroDivisionError):
        return None
