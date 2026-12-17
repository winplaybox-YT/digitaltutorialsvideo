#!/usr/bin/env python3
import argparse
from pathlib import Path

p = argparse.ArgumentParser()
p.add_argument('--text-file', required=True); p.add_argument('--output', required=True); p.add_argument('--voice', default='af_heart'); p.add_argument('--lang', default='en-us')
a = p.parse_args()
text = Path(a.text_file).read_text(encoding='utf-8')
try:
    from kokoro_onnx import Kokoro
except ImportError as exc:
    raise SystemExit('Install Kokoro with: pip install kokoro-onnx soundfile; download a Kokoro ONNX model and set KOKORO_MODEL_PATH/KOKORO_VOICES_PATH') from exc
import os, soundfile as sf
model = os.environ.get('KOKORO_MODEL_PATH', 'kokoro-v1.0.onnx')
voices = os.environ.get('KOKORO_VOICES_PATH', 'voices.bin')
kokoro = Kokoro(model, voices)
audio, sample_rate = kokoro.create(text, voice=a.voice, speed=float(os.environ.get('KOKORO_SPEED', '1.0')), lang=a.lang)
sf.write(a.output, audio, sample_rate)
print(a.output)
