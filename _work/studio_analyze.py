#!/usr/bin/env python3
"""HypeCuts Studio: анализ окна исходника для Editor-агента (шаблон клипа не трогает).

usage: studio_analyze.py SRC SS LEN OUT.json

Пишет JSON:
  duration      — длина окна, с
  segments      — фразы [{start, end, text}] (время от начала ОКНА)
  words         — слова [{start, end, word}]
  loudness      — громкость по секундам, dBFS (крики/реакции = пики)
  peaks         — 10 самых громких секунд (по возрастанию времени): звук игры сжат, абсолютный порог не работает
"""
import json, os, statistics, subprocess, sys, tempfile, wave, array, math

SRC, SS, LEN, OUT = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), sys.argv[4]
G = os.environ.get("HYPECUTS_HOME") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
tmp = tempfile.mkdtemp()
wav = os.path.join(tmp, "a.wav")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(SS), "-t", str(LEN), "-i", SRC,
                "-vn", "-ac", "1", "-ar", "16000", wav], check=True)

# --- громкость по секундам
with wave.open(wav) as w:
    rate = w.getframerate()
    samples = array.array("h", w.readframes(w.getnframes()))
loud = []
for i in range(0, len(samples), rate):
    chunk = samples[i:i + rate]
    if not chunk:
        break
    rms = math.sqrt(sum(s * s for s in chunk) / len(chunk)) or 1
    loud.append(round(20 * math.log10(rms / 32768), 1))
median = statistics.median(loud) if loud else -60
peaks = sorted(i for i, _ in sorted(enumerate(loud), key=lambda x: -x[1])[:10])

# --- транскрипт со словами
from faster_whisper import WhisperModel
model = WhisperModel(os.path.join(G, "_work/whisper_small_en"), device="cpu", compute_type="int8", cpu_threads=4)
segs, _ = model.transcribe(wav, vad_filter=True, language="en", word_timestamps=True)
segments, words = [], []
for s in segs:
    segments.append({"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text.strip()})
    for w in s.words or []:
        words.append({"start": round(w.start, 2), "end": round(w.end, 2), "word": w.word.strip()})

json.dump({"duration": round(len(samples) / rate, 2), "segments": segments, "words": words,
           "loudness": loud, "peaks": peaks}, open(OUT, "w"), ensure_ascii=False)
print("ok", OUT, len(segments), "segments", len(peaks), "peaks")
