import sys,os
from faster_whisper import WhisperModel
m=WhisperModel('_work/whisper_small_en',device='cpu',compute_type='int8',cpu_threads=4)
for n in sys.argv[1:]:
    f=f'исходники/joewo/clips/{n}.mp4'
    segs,_=m.transcribe(f,vad_filter=True,language='en')
    txt=' '.join(f'[{s.start:.0f}] {s.text.strip()}' for s in segs)
    open('_work/clips_tr.txt','a').write(n+' :: '+txt+'\n'); print(n,'::',txt,flush=True)
