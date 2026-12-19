#!/usr/bin/env python3
"""Kokoro ONNX narration.

Two modes:
  --text-file FILE --output OUT.wav            one WAV for the whole text (legacy)
  --segments-json FILE --output OUT.wav --timings-json T.json
      FILE is [{"id": "...", "text": "...", "minSeconds": 4}]. Each segment is synthesised sentence by
      sentence and joined with short pauses into one WAV; T.json records where every segment and
      sentence starts and ends, so scenes and captions follow the narration exactly.
"""
import argparse
import json
import os
import re
from pathlib import Path

p = argparse.ArgumentParser()
p.add_argument('--text-file')
p.add_argument('--segments-json')
p.add_argument('--timings-json')
p.add_argument('--output', required=True)
p.add_argument('--voice', default='af_heart')
p.add_argument('--lang', default='en-us')
p.add_argument('--sentence-gap', type=float, default=0.18)
p.add_argument('--segment-gap', type=float, default=0.45)
a = p.parse_args()

try:
    from kokoro_onnx import Kokoro
    import numpy as np
    import soundfile as sf
except ImportError as exc:
    raise SystemExit('Install Kokoro with: pip install kokoro-onnx soundfile numpy; download a Kokoro ONNX model and set KOKORO_MODEL_PATH/KOKORO_VOICES_PATH') from exc

model = os.environ.get('KOKORO_MODEL_PATH', 'kokoro-v1.0.onnx')
voices = os.environ.get('KOKORO_VOICES_PATH', 'voices-v1.0.bin')
speed = float(os.environ.get('KOKORO_SPEED', '1.0'))
kokoro = Kokoro(model, voices)

SENTENCE = re.compile(r'(?<=[.!?])\s+')


def speak(text: str):
    audio, rate = kokoro.create(text, voice=a.voice, speed=speed, lang=a.lang)
    return np.asarray(audio, dtype=np.float32), rate


if a.text_file:
    audio, rate = speak(Path(a.text_file).read_text(encoding='utf-8'))
    sf.write(a.output, audio, rate)
    print(a.output)
    raise SystemExit(0)

if not a.segments_json or not a.timings_json:
    raise SystemExit('Pass --text-file, or --segments-json with --timings-json')

segments = json.loads(Path(a.segments_json).read_text(encoding='utf-8'))
rate = 24000
parts = []
cursor = 0.0
timings = []


def silence(seconds: float):
    global cursor
    if seconds <= 0:
        return
    gap = np.zeros(int(rate * seconds), dtype=np.float32)
    parts.append(gap)
    cursor += len(gap) / rate


for index, segment in enumerate(segments):
    text = re.sub(r'\s+', ' ', str(segment.get('text', ''))).strip()
    sentences = [s.strip() for s in SENTENCE.split(text) if s.strip()] if text else []
    seg_start = cursor
    rows = []
    for sentence in sentences:
        audio, rate = speak(sentence)
        start = cursor
        parts.append(audio)
        cursor += len(audio) / rate
        rows.append({'text': sentence, 'start': round(start, 3), 'end': round(cursor, 3)})
        silence(a.sentence_gap)
    silence(float(segment.get('minSeconds', 0) or 0) - (cursor - seg_start))
    if index < len(segments) - 1:
        silence(a.segment_gap)
    timings.append({'id': segment.get('id'), 'start': round(seg_start, 3), 'end': round(cursor, 3), 'sentences': rows})

audio = np.concatenate(parts) if parts else np.zeros(rate, dtype=np.float32)
sf.write(a.output, audio, rate)
Path(a.timings_json).write_text(json.dumps({'sampleRate': rate, 'duration': round(len(audio) / rate, 3), 'segments': timings}, ensure_ascii=False, indent=2), encoding='utf-8')
print(a.output)
