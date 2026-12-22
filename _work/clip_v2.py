#!/usr/bin/env python3
# usage: clip_v2.py SRC SS LEN "hook1" "hook2" "kill_times(comma, rel to clip)" OUT
import sys, subprocess, os, tempfile
from faster_whisper import WhisperModel
SRC,SS,LEN,H1,H2,KT,OUT=sys.argv[1],float(sys.argv[2]),float(sys.argv[3]),sys.argv[4],sys.argv[5],sys.argv[6],sys.argv[7]
G=os.path.expanduser("~/mnt/Desktop/hypecuts"); F=G+"/_work/fonts"; L=G+"/_work/logo_anim"
kills=[float(x) for x in KT.split(",") if x.strip()]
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
"Style: Sub,Inter Display Black,82,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,7,2,5,40,40,0,1",
"Style: Kill,Inter Display Black,96,&H002EFFC8,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,7,0,5,0,0,0,1",
"","[Events]","Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
# group words into chunks of up to 3
chunks=[];cur=[]
for w in words:
    cur.append(w)
    if len(cur)==3 or w.word.strip().endswith(('.','?','!',',')): chunks.append(cur);cur=[]
if cur: chunks.append(cur)
for ch in chunks:
    for i,w in enumerate(ch):
        end = ch[i+1].start if i+1<len(ch) else w.end+0.25
        txt=" ".join(("{\\c&H2EFFC8&}%s{\\c&HFFFFFF&}"%x.word.strip().upper()) if j==i else x.word.strip().upper() for j,x in enumerate(ch))
        ass.append("Dialogue: 1,%s,%s,Sub,,0,0,0,,{\\pos(540,1735)}%s"%(ts(w.start),ts(end),txt))
for i,k in enumerate(kills):
    end = kills[i+1] if i+1<len(kills) else LEN
    ass.append("Dialogue: 2,%s,%s,Kill,,0,0,0,,{\\pos(540,830)\\fscx130\\fscy130\\t(0,150,\\fscx100\\fscy100)}%d KILL%s"%(ts(k),ts(end),i+1,"" if i==0 else "S"))
open(tmp+"/s.ass","w").write("\n".join(ass)+"\n")
# 2) render
zoom="+".join("between(t,%.2f,%.2f)"%(k,k+0.35) for k in kills) or "0"
FO=LEN-0.4
fc=f"""
[0:v]fps=30,split=4[a][b][c][z];
[a]scale=-2:1920,crop=1080:1920,gblur=sigma=30,eq=brightness=-0.3[bg];
[b]crop=482:230:1438:354,hqdn3d=1.5:1.5:3:3,scale=676:322:flags=spline,cas=0.5,eq=contrast=1.05:saturation=1.1,pad=684:330:4:4:color=0xc8ff2e[cam];
[c]crop=950:964:485:6,scale=1262:1280:flags=lanczos,crop=1080:1280[gp];
[z]crop=950:964:485:6,scale=1413:1434:flags=lanczos,crop=1080:1280[gz];
[gp][gz]overlay=0:0:enable='{zoom}'[gpz];
[bg][cam]overlay=198:196[v1];[v1][gpz]overlay=0:546,setsar=1,
drawbox=x=0:y=540:w=1080:h=6:color=0xc8ff2e:t=fill,
drawtext=fontfile={F}/InterDisplay-Black.otf:text='{H1}':fontsize=64:fontcolor=white:borderw=6:bordercolor=black:x=(w-tw)/2:y=30,
drawtext=fontfile={F}/InterDisplay-Black.otf:text='{H2}':fontsize=64:fontcolor=0xc8ff2e:borderw=6:bordercolor=black:x=(w-tw)/2:y=108,
ass={tmp}/s.ass:fontsdir={F},
drawtext=fontfile={F}/InterDisplay-Black.otf:text='JoeWo  |  twitch.tv/joewo':fontsize=40:fontcolor=white:box=1:boxcolor=0x9146FF:boxborderw=14:x=(w-tw)/2:y=1838,
drawtext=fontfile={F}/InterDisplay-Black.otf:text='@hypecutsgg':fontsize=27:fontcolor=white:borderw=4:bordercolor=black:x=970-tw/2:y=365,
fade=t=out:st={FO}:d=0.4[vt];
[2:v]format=rgba,scale=130:130,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*(0.45+0.45*sin(2*PI*T/1.8))'[gl];
[1:v]format=rgba,scale=130:130[hl];
[vt][gl]overlay=905:225:shortest=1[v2];[v2][hl]overlay=905:225:shortest=1[out]"""
subprocess.run(["ffmpeg","-v","error","-y","-ss",str(SS),"-t",str(LEN),"-i",SRC,"-loop","1","-t",str(LEN),"-i",L+"/h_crisp.png","-loop","1","-t",str(LEN),"-i",L+"/h_glow.png","-filter_complex",fc,"-map","[out]","-map","0:a","-af",f"afade=t=out:st={FO}:d=0.4","-t",str(LEN),"-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-movflags","+faststart",OUT],check=True)
print("ok",OUT,len(words),"words")
