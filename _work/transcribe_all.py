import sys,glob,os
from faster_whisper import WhisperModel
m=WhisperModel('_work/whisper_small_en',device='cpu',compute_type='int8',cpu_threads=8)
for f in sorted(glob.glob('исходники/joewo/clips/c*.mp4')):
    segs,_=m.transcribe(f,vad_filter=True,language='en')
    txt=' '.join(f'[{s.start:.0f}] {s.text.strip()}' for s in segs)
    print(os.path.basename(f), '::', txt, flush=True)
