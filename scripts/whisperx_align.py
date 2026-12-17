#!/usr/bin/env python3
import argparse, json
from pathlib import Path

p = argparse.ArgumentParser()
p.add_argument('--audio', required=True); p.add_argument('--json', required=True); p.add_argument('--model', default='small'); p.add_argument('--language', default='en'); p.add_argument('--device', default='cpu'); p.add_argument('--compute-type', default='int8')
a = p.parse_args()
try:
    import whisperx
except ImportError as exc:
    raise SystemExit('Install WhisperX with: pip install whisperx') from exc

model = whisperx.load_model(a.model, a.device, compute_type=a.compute_type)
result = model.transcribe(a.audio, language=a.language)
try:
    align_model, metadata = whisperx.load_align_model(language_code=a.language, device=a.device)
    result = whisperx.align(result['segments'], align_model, metadata, a.audio, a.device, return_char_alignments=False)
    engine = 'whisperx'
except Exception:
    engine = 'whisper'
segments = []
for seg in result.get('segments', []):
    words = []
    for word in seg.get('words', []):
        if 'start' in word and 'end' in word:
            words.append({'word': word.get('word', '').strip(), 'start': float(word['start']), 'end': float(word['end']), 'score': word.get('score')})
    if words:
        segments.append({'start': float(seg['start']), 'end': float(seg['end']), 'text': seg.get('text', '').strip(), 'words': words})
Path(a.json).write_text(json.dumps({'engine': engine, 'segments': segments}, ensure_ascii=False, indent=2), encoding='utf-8')
print(a.json)
