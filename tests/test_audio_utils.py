import os
import struct
import sys
import tempfile
import unittest
import wave

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from audio_utils import dataset_label, looks_like_wav, wav_duration  # noqa: E402


class AudioUtilsTests(unittest.TestCase):
    def test_wav_header_detection(self):
        self.assertTrue(looks_like_wav(b"RIFF\x24\x00\x00\x00WAVEfmt "))
        self.assertFalse(looks_like_wav(b"ID3\x03\x00\x00\x00\x00\x00\x00\x00\x00"))
        self.assertFalse(looks_like_wav(b"RIFF"))

    def test_dataset_label(self):
        self.assertEqual(dataset_label("1001_DFA_ANG_XX.wav"), "Angry")
        self.assertEqual(dataset_label("1002_TSI_SAD_XX.wav"), "Sad")
        self.assertEqual(dataset_label("1003_DFA_NEU_XX.wav"), "Neutral")
        self.assertIsNone(dataset_label("my recording.wav"))
        self.assertIsNone(dataset_label("a_b_ZZZ_d.wav"))

    def test_wav_duration(self):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "t.wav")
            with wave.open(path, "wb") as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
                w.writeframes(struct.pack("<h", 0) * 12000)
            self.assertEqual(wav_duration(path), 1.5)
            bad = os.path.join(d, "bad.wav")
            open(bad, "wb").write(b"not a wav")
            self.assertIsNone(wav_duration(bad))


if __name__ == "__main__":
    unittest.main()
