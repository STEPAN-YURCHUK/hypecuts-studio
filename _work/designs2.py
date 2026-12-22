import subprocess,os
F=os.path.abspath('fonts/InterDisplay-Black.otf'); L=os.path.abspath('logo_anim')
CAM="crop=482:230:1438:354,hqdn3d=1.5:1.5:3:3,eq=contrast=1.05:saturation=1.1"
def rnd(r): return f"format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(gt(abs(X-W/2),W/2-{r})*gt(abs(Y-H/2),H/2-{r}),if(lte(hypot(abs(X-W/2)-(W/2-{r}),abs(Y-H/2)-(H/2-{r})),{r}),255,0),255)'"
def circ(): return "format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-W/2,Y-H/2),W/2-2),255,0)'"
def T(t,size,col,x,y,extra=''): return f"drawtext=fontfile={F}:text='{t}':fontsize={size}:fontcolor={col}:x={x}:y={y}{extra}"
GP="crop=950:964:485:6,scale=1262:1280,crop=1080:1280"
SUB=T('I SEE ONE',82,'white','(w-tw)/2',1700,':borderw=7:bordercolor=black')
V={}
# D meme: white top
V['D']=f"""[0]split=2[b][c];[c]{GP}[gp];[b]{CAM},scale=700:334:flags=spline,cas=0.5[cam];
color=white:s=1080x640[top];[top][cam]overlay=190:270[t2];
[t2]{T('I’M SO DEAD...',78,'black','(w-tw)/2',40)},{T('there’s a player right above him',50,'0x222222','(w-tw)/2',140)},{T('@hypecutsgg',30,'0x666666','(w-tw)/2',212)}[t3];
[gp]crop=1080:1280[g];[t3][g]vstack,crop=1080:1920:0:0,{SUB},{T('JoeWo  |  twitch.tv/joewo',38,'white','(w-tw)/2',1840,':box=1:boxcolor=0x9146FF:boxborderw=14')}[v]"""
# E full gameplay + circle cam bottom-left
V['E']=f"""[0]split=2[b][c];[c]crop=900:964:510:6,scale=1796:1924,crop=1080:1920[gp];
[b]crop=230:230:1560:354,hqdn3d=1.5:1.5:3:3,scale=360:360:flags=spline,cas=0.5,{circ()}[cam];
color=0xc8ff2e:s=376x376,{circ()}[ring];
[gp]drawbox=x=0:y=0:w=1080:h=250:color=black@0.6:t=fill,{T('I’M SO DEAD...',76,'white','(w-tw)/2',40,':borderw=6:bordercolor=black')},{T('there’s a player right above him',48,'0xc8ff2e','(w-tw)/2',130,':borderw=5:bordercolor=black')}[g2];
[g2][ring]overlay=36:1360[g3];[g3][cam]overlay=44:1368,{T('JOEWO',46,'white','420',1470,':borderw=5:bordercolor=black')},{T(' LIVE ',30,'white','420',1532,':box=1:boxcolor=red:boxborderw=6')},{T('twitch.tv/joewo',30,'white','530',1536,':borderw=4:bordercolor=black')},{T('I SEE ONE',82,'white','(w-tw)/2',1180,':borderw=7:bordercolor=black')},{T('@hypecutsgg',30,'white','(w-tw)/2',1860,':borderw=4:bordercolor=black')}[v]"""
# F broadcast lower-third on cam, dark gradient top
V['F']=f"""[0]split=3[a][b][c];[c]{GP}[gp];
[a]scale=-2:1920,crop=1080:1920,gblur=sigma=40,eq=brightness=-0.45[bg];
[b]{CAM},scale=900:429:flags=spline,cas=0.5,{rnd(22)}[cam];
[bg][cam]overlay=90:150,{T(' JOEWO ',40,'black','110',500,':box=1:boxcolor=0xc8ff2e:boxborderw=10')},{T(' twitch.tv/joewo ',30,'white','286',506,':box=1:boxcolor=0x9146FF:boxborderw=10')},{T(' ● LIVE ',28,'white','900',170,':box=1:boxcolor=red:boxborderw=8')},
{T('I’M SO DEAD... there’s a player above him',40,'white','(w-tw)/2',50,':borderw=4:bordercolor=black')},{T('@hypecutsgg',28,'0xc8ff2e','(w-tw)/2',104)}[t];
[gp]crop=1080:1240:0:20[g];[t][g]overlay=0:620,drawbox=x=0:y=614:w=1080:h=6:color=0xc8ff2e:t=fill,{SUB}[v]"""
# G brand gradient + rounded cam with shadow
V['G']=f"""[0]split=2[b][c];[c]{GP}[gp];
color=black:s=1080x1920,geq=r='20+60*Y/1920':g='10':b='60+100*(1-X/1080)'[bg];
[b]{CAM},scale=840:400:flags=spline,cas=0.5,{rnd(30)}[cam];
color=black@0.6:s=860x420,{rnd(36)},gblur=sigma=12[sh];
[bg][sh]overlay=110:170[b2];[b2][cam]overlay=120:170,{T('I’M SO DEAD...',80,'white','(w-tw)/2',30)},{T('there’s a player right above him',46,'0xc8ff2e','(w-tw)/2',110)}[t];
[gp]crop=1080:1280[g];[t][g]overlay=0:620,{SUB},{T('JoeWo  •  twitch.tv/joewo  •  @hypecutsgg',30,'white','(w-tw)/2',1870,':box=1:boxcolor=black@0.6:boxborderw=12')}[v]"""
# H tilted polaroid + yellow highlight hook
V['H']=f"""[0]split=3[a][b][c];[c]{GP}[gp];
[a]scale=-2:1920,crop=1080:1920,gblur=sigma=40,eq=brightness=-0.4[bg];
[b]{CAM},scale=720:343:flags=spline,cas=0.5,pad=752:420:16:16:color=white,{T('JoeWo  ·  twitch.tv/joewo',30,'0x333333','(w-tw)/2',375)},format=rgba,rotate=-0.05:c=none:ow=rotw(-0.05):oh=roth(-0.05)[cam];
[bg][cam]overlay=150:175,{T(' I’M SO DEAD... ',70,'black','(w-tw)/2',30,':box=1:boxcolor=0xFFD60A:boxborderw=12')},{T('there’s a player right above him',44,'white','(w-tw)/2',122,':borderw=4:bordercolor=black')},{T('@hypecutsgg',28,'white','860',560,':borderw=3:bordercolor=black')}[t];
[gp]crop=1080:1280[g];[t][g]overlay=0:620,{SUB}[v]"""
outs=[]
for k,fc in V.items():
    fc=fc.replace('\n','')+f";[v]drawtext=fontfile={F}:text='{k}':fontsize=90:fontcolor=red:x=20:y=1780,scale=540:960[o]"
    r=subprocess.run(['ffmpeg','-v','error','-y','-i','/tmp/f/src.png','-filter_complex',fc,'-map','[o]','-frames:v','1',f'/tmp/f/d{k}.png'],capture_output=True,text=True)
    print(k,r.returncode,r.stderr[-300:]); outs.append(f'/tmp/f/d{k}.png')
args=[]
for o in outs: args+=['-i',o]
subprocess.run(['ffmpeg','-v','error','-y']+args+['-filter_complex',f'hstack=inputs={len(outs)}','designs2.png'])
