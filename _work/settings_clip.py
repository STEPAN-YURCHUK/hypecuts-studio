#!/usr/bin/env python3
# settings clip: no gameplay cam; cam slot = looped webcam from SRC 0..CAMLEN; sections = "t:LABEL" list
import sys, subprocess, os, tempfile
SRC,SS,LEN,H1,H2,SECS,OUT=sys.argv[1],float(sys.argv[2]),float(sys.argv[3]),sys.argv[4],sys.argv[5],sys.argv[6],sys.argv[7]
G=os.environ.get("HYPECUTS_HOME") or os.path.dirname(os.path.dirname(os.path.abspath(__file__))); F=G+"/_work/fonts"; tmp=tempfile.mkdtemp()
secs=[(float(a),b) for a,b in (x.split(":",1) for x in SECS.split(","))]
def ts(t): t=max(0,t); return "%d:%02d:%05.2f"%(t//3600,t%3600//60,t%60)
ass=["[Script Info]","ScriptType: v4.00+","PlayResX: 1080","PlayResY: 1920","","[V4+ Styles]",
"Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
"Style: Sec,Inter Display Black,78,&H002EFFC8,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,7,3,5,40,40,0,1",
"Style: Cta,Inter Display Black,96,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,6,3,5,40,40,0,1",
"","[Events]","Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
for i,(t,lab) in enumerate(secs):
    e=secs[i+1][0] if i+1<len(secs) else LEN
    ass.append("Dialogue: 1,%s,%s,Sec,,0,0,0,,{\\an6\\pos(1040,690)\\fax-0.18\\fscx125\\fscy125\\t(0,160,\\fscx100\\fscy100)}%s"%(ts(t),ts(e),lab))
ass.append("Dialogue: 3,%s,%s,Cta,,0,0,0,,{\\pos(540,1240)\\fax-0.18\\fscx140\\fscy140\\t(0,200,\\fscx100\\fscy100)\\3c&H000000&\\bord10}SAVE THIS FOR LATER"%(ts(LEN-3.5),ts(LEN)))
open(tmp+"/s.ass","w").write("\n".join(ass)+"\n")
env=dict(os.environ,PLAT=os.environ.get("PLAT","YOUTUBE"))
subprocess.run([sys.executable,G+"/_work/panel.py",H1,H2,os.environ.get("STREAMER","DiazBiffle"),os.environ.get("SURL","youtube.com/@diazbiffle"),tmp+"/panel.png","WARZONE"],check=True,cwd=G+"/_work",env=env)
CX,CY,CW,CH=os.environ.get("CAM","1478:402:446:212").split(":")
CL=os.environ.get("CAMLEN","11")
subprocess.run(["ffmpeg","-v","error","-y","-t",CL,"-i",SRC,"-an","-c:v","libx264","-preset","veryfast","-crf","16",tmp+"/cam.mp4"],check=True)
FO=LEN-0.4
fc=f"""
[0:v]fps=30,split[c1][c2];[c1]crop=950:1080:30:0,scale=1080:1228:flags=lanczos,cas=0.4[gp];
[c2]crop=950:1080:30:0,scale=1080:1228,crop=1080:80:0:1148,gblur=sigma=30,eq=brightness=-0.4[bb];
[2:v]fps=30,crop={CW}:{CH}:{CX}:{CY},hqdn3d=1.5:1.5:3:3,scale=534:254:flags=spline,cas=0.5,eq=contrast=1.05:saturation=1.1,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*clip(14+0.5-hypot(max(abs(X+0.5-W/2)-(W/2-14),0),max(abs(Y+0.5-H/2)-(H/2-14),0)),0,1)'[cam];
[1:v]format=rgba[pn];[pn][cam]overlay=104:319:format=auto,format=yuv420p[t1];[t1]pad=1080:1920:0:0[t2];[t2][bb]overlay=0:1850[t3];[t3][gp]overlay=0:628,drawbox=x=0:y=1856:w=1080:h=4:color=0xc8ff2e:t=fill,setsar=1,
ass={tmp}/s.ass:fontsdir={F},fade=t=out:st={FO}:d=0.4[out]"""
subprocess.run(["ffmpeg","-v","error","-y","-ss",str(SS),"-t",str(LEN),"-i",SRC,"-loop","1","-t",str(LEN),"-i",tmp+"/panel.png",
 "-stream_loop","-1","-i",tmp+"/cam.mp4","-filter_complex",fc,"-map","[out]","-map","0:a","-af",f"afade=t=out:st={FO}:d=0.4","-t",str(LEN),
 "-c:v","libx264","-preset","veryfast","-crf","18","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-movflags","+faststart",OUT],check=True)
print("ok",OUT)
