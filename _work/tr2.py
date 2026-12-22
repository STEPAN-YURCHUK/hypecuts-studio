import sys
from faster_whisper import WhisperModel
m=WhisperModel('_work/whisper_small_en',device='cpu',compute_type='int8',cpu_threads=4)
for f in sys.argv[1:]:
    segs,_=m.transcribe('исходники/joewo/fresh/'+f,vad_filter=True,language='en')
    txt=' '.join(f'[{s.start:.0f}] {s.text.strip()}' for s in segs)
    open('_work/fresh_tr.txt','a').write(f+' :: '+txt+'\n'); print(f,'::',txt,flush=True)
