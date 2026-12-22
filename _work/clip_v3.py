#!/usr/bin/env python3
# usage: clip_v3.py (HypeCuts B-style). STREAMER/URL via env STREAMER, SURL SRC SS LEN "hook1" "hook2" "kill_times(comma, rel to clip)" OUT
import sys, subprocess, os, tempfile
from faster_whisper import WhisperModel
SRC,SS,LEN,H1,H2,KT,OUT=sys.argv[1],float(sys.argv[2]),float(sys.argv[3]),sys.argv[4],sys.argv[5],sys.argv[6],sys.argv[7]
G=os.environ.get("HYPECUTS_HOME") or os.path.dirname(os.path.dirname(os.path.abspath(__file__))); F=G+"/_work/fonts"; L=G+"/_work/logo_anim"
kills=[float(x) for x in KT.split(",") if x.strip()]
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from av_start import fix_start
_ss=SS; SS=fix_start(SRC,SS)  # видео позже звука в этой точке — сдвиг, чтобы не было чёрного начала
if SS!=_ss: LEN=max(1.0,LEN-(SS-_ss)); kills=[k-(SS-_ss) for k in kills if k-(SS-_ss)>0]  # конец и киллы — на прежних местах
tmp=tempfile.mkdtemp()
# 1) transcribe
subprocess.run(["ffmpeg","-v","error","-y","-ss",str(SS),"-t",str(LEN),"-i",SRC,"-vn","-ac","1","-ar","16000",tmp+"/a.wav"],check=True)
m=WhisperModel(G+"/_work/whisper_small_en",device="cpu",compute_type="int8",cpu_threads=4)
segs,_=m.transcribe(tmp+"/a.wav",word_timestamps=True,vad_filter=True)
words=[w for s in segs for w in (s.words or [])]
def ts(t):
    t=max(0,t); h=int(t//3600); mm=int(t%3600//60); s=t%60; return "%d:%02d:%05.2f"%(h,mm,s)
ass=["[Script Info]","ScriptType: v4.00+","PlayResX: 1080","PlayResY: 1920","",
"[V4+ Styles]","Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
"Style: Sub,Inter Display Black,86,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,7,3,5,40,40,0,1",
"Style: Kill,Inter Display Black,96,&H002EFFC8,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,7,0,5,0,0,0,1",
"","[Events]","Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
# group words into chunks of up to 3
chunks=[];cur=[]
for w in words:
    cur.append(w)
    if len(cur)==3 or w.word.strip().endswith(('.','?','!',',')): chunks.append(cur);cur=[]
if cur: chunks.append(cur)
starts=[ch[0].start for ch in chunks]+[1e9]
for ci,ch in enumerate(chunks):
    for i,w in enumerate(ch):
        end = ch[i+1].start if i+1<len(ch) else min(w.end+0.25, starts[ci+1])
        txt=" ".join(("{\\c&H2EFFC8&}%s{\\c&HFFFFFF&}"%x.word.strip().upper()) if j==i else x.word.strip().upper() for j,x in enumerate(ch))
        ass.append("Dialogue: 1,%s,%s,Sub,,0,0,0,,{\\pos(540,1560)\\fax-0.18}%s"%(ts(w.start),ts(end),txt))
# Счётчик киллов на экране убран (решение владельца 12.11) — остаётся только зум на килле (kill_times)
open(tmp+"/s.ass","w").write("\n".join(ass)+"\n")
# 2) render
# Вебка и затирка вшитых субтитров стримера — по умолчанию раскладка JoeWo (утверждённый эталон).
# CAM="w:h:x:y" в кадре 1920x1080 (кроп подгоняем под слот 534x254 по центру), DELOGO="x:y:w:h" или "none".
def cam_crop(spec):
    w,h,x,y=[float(v) for v in spec.split(":")]
    a=534/254
    if abs(w/h/a-1)<0.03: return "%d:%d:%d:%d"%(w,h,x,y)  # пропорции слота — как есть (эталон 482:230)
    if w/h>a: nw,nh=h*a,h
    else: nw,nh=w,w/a
    return "%d:%d:%d:%d"%(round(nw),round(nh),round(x+(w-nw)/2),round(y+(h-nh)/2))
CAM=cam_crop(os.environ.get("CAM","482:230:1438:354"))
# Геймплей — вырез 950 px по центру (x=485). Если вебка чуть заходит на него сбоку — сдвигаем вырез от неё
GX=485
if "CAM" in os.environ:
    cw,ch,cx,cy=[int(v) for v in CAM.split(":")]
    if cx+cw>GX and cx+cw-GX<=200 and cx<GX: GX=cx+cw+2
    elif cx<GX+950 and GX+950-cx<=200 and cx+cw>GX+950: GX=cx-950-2
    GX=max(0,min(GX,1920-950))
DL=os.environ.get("DELOGO","540:968:840:78")
dl="" if DL=="none" else "delogo=x=%s:y=%s:w=%s:h=%s,"%tuple(DL.split(":"))
# Источник не 1920x1080 (клипы Twitch 720p и т.п.) — приводим; эталонный 1080p не трогаем
wh=subprocess.run(["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=width,height","-of","csv=p=0",SRC],capture_output=True,text=True).stdout.strip()
norm="" if wh.startswith("1920,1080") else "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,"
zoom="+".join("between(t,%.2f,%.2f)"%(k,k+0.35) for k in kills) or "0"
FO=LEN-0.4
subprocess.run([sys.executable,G+"/_work/panel.py",H1,H2,os.environ.get("STREAMER","JoeWo"),os.environ.get("SURL","twitch.tv/joewo"),tmp+"/panel.png",os.environ.get("GAME","WARZONE")],check=True,cwd=G+"/_work")
fc=f"""
[0:v]setpts=PTS-STARTPTS,{norm}fps=30,split=2[b][c0];[c0]{dl}split=2[c][z];
[b]crop={CAM},hqdn3d=1.5:1.5:3:3,scale=534:254:flags=spline,cas=0.5,eq=contrast=1.05:saturation=1.1,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*clip(14+0.5-hypot(max(abs(X+0.5-W/2)-(W/2-14),0),max(abs(Y+0.5-H/2)-(H/2-14),0)),0,1)'[cam];
[c]split[c1][c2];[c1]crop=950:1080:{GX}:0,scale=1080:1228:flags=lanczos[gp];[c2]crop=950:1080:{GX}:0,scale=1080:1228,crop=1080:80:0:1148,gblur=sigma=30,eq=brightness=-0.4[bb];
[z]crop=950:1080:{GX}:0,scale=1210:1375:flags=lanczos,crop=1080:1228[gz];
[gp][gz]overlay=0:0:enable='{zoom}'[gpz];
[1:v]format=rgba[pn];
[pn][cam]overlay=104:319:format=auto,format=yuv420p[t1];[t1]pad=1080:1920:0:0[t2];[t2][bb]overlay=0:1850[t3];[t3][gpz]overlay=0:628,drawbox=x=0:y=1856:w=1080:h=4:color=0xc8ff2e:t=fill,setsar=1,
ass={tmp}/s.ass:fontsdir={F},
fade=t=out:st={FO}:d=0.4[out]"""
subprocess.run(["ffmpeg","-v","error","-y","-ss",str(SS),"-t",str(LEN),"-i",SRC,"-loop","1","-t",str(LEN),"-i",tmp+"/panel.png","-filter_complex",fc,"-map","[out]","-map","0:a","-af",f"afade=t=out:st={FO}:d=0.4","-t",str(LEN),"-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-movflags","+faststart",OUT],check=True)
print("ok",OUT,len(words),"words")
