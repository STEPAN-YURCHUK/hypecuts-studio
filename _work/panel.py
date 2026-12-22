# usage: panel.py "HOOK1" "hook2" STREAMER twitchurl out.png [GAME]
import os
# drawn at 4x and downscaled -> smooth (anti-aliased) edges
import sys
from PIL import Image,ImageDraw,ImageFont,ImageFilter
H1,H2,NAME,URL,OUT=sys.argv[1:6]; GAME=(sys.argv[6] if len(sys.argv)>6 else 'WARZONE').upper()
S=4; W,HH,TOP=1080,556,72
FB='fonts/InterDisplay-Black.otf'; FD='fonts/InterDisplay-Bold.otf'
LIME=(200,255,46); PINK=(255,46,136)
def F(p,s): return ImageFont.truetype(p,int(s*S))
def k(v): return [int(round(x*S)) for x in v] if isinstance(v,(list,tuple)) else int(round(v*S))
img=Image.new('RGBA',(W*S,(HH+TOP)*S),(10,12,10,255)); d=ImageDraw.Draw(img)
for x in range(0,W,36): d.line(k([x,0,x,HH+TOP]),fill=(22,26,22),width=S)
for y in range(0,HH+TOP,36): d.line(k([0,y,W,y]),fill=(22,26,22),width=S)
g=Image.new('RGBA',img.size,(0,0,0,0)); ImageDraw.Draw(g).ellipse(k([0,252,720,672]),fill=LIME+(70,))
g=g.filter(ImageFilter.GaussianBlur(70*S)); img=Image.alpha_composite(img,g); d=ImageDraw.Draw(img)
def italic(txt,font,fill,shear=0.2):
    bb=font.getbbox(txt); w,h=bb[2]-bb[0]+int(shear*bb[3])+40*S,bb[3]+20*S
    t=Image.new('RGBA',(w,h),(0,0,0,0)); ImageDraw.Draw(t).text((20*S-bb[0]+int(shear*bb[3]),10*S),txt,font=font,fill=fill)
    return t.transform(t.size,Image.AFFINE,(1,shear,0,0,1,0),Image.BICUBIC)
def fit(txt,p,size,maxw):
    while size>20:
        f=F(p,size)
        if f.getlength(txt)<=maxw*S: return f
        size-=2
    return F(p,size)
Y=TOP
t1=italic(H1,fit(H1,FB,84,880),(255,255,255)); img.alpha_composite(t1,((W*S-t1.width)//2,k(Y+18)))
t2=italic(H2,fit(H2,FB,48,840),LIME); img.alpha_composite(t2,((W*S-t2.width)//2,k(Y+104)))
d=ImageDraw.Draw(img)
for y,l in [(132,70),(148,110),(164,50)]:
    d.rounded_rectangle(k([12,Y+y,12+l,Y+y+5]),k(2.5),fill=LIME+(150,)); d.rounded_rectangle(k([W-12-l,Y+y,W-12,Y+y+5]),k(2.5),fill=LIME+(150,))
d.rounded_rectangle(k([100,Y+240,642,Y+508]),k(18),outline=LIME,width=k(5))
def ctext(x0,y0,x1,y1,txt,font,fill,left=None):
    bb=d.textbbox((0,0),txt,font=font,anchor='ls')  # baseline anchor; ink box relative to baseline
    tw=bb[2]-bb[0]; top,bot=bb[1],bb[3]
    cx=(k(x0)+k(x1)-tw)/2-bb[0] if left is None else k(x0+left)-bb[0]
    cy=(k(y0)+k(y1))/2-(top+bot)/2
    d.text((cx,cy),txt,font=font,fill=fill,anchor='ls')
X=668; P0,P1=Y+184,Y+222; MAXW=880; GAP=10
GREY=(200,200,200)
for fs in range(22,13,-1):
    fp=F(FB,fs); pad=14
    items=[('DAILY CLIPS','pink'),(os.environ.get('PLAT','TWITCH'),'grey'),(GAME,'lime')]
    fpk=F(FB,fs+3)
    ws=[(fpk.getlength(t) if kind=='pink' else fp.getlength(t))/S+2*pad+(18 if kind=='pink' else 0) for t,kind in items]
    if sum(ws)+GAP*(len(ws)-1)<=MAXW: break
x=(W-(sum(ws)+GAP*(len(ws)-1)))/2
for (t,kind),w in zip(items,ws):
    if kind=='pink':
        d.rounded_rectangle(k([x,P0,x+w,P1]),k(19),fill=PINK)
        d.ellipse(k([x+pad-2,(P0+P1)/2-5,x+pad+8,(P0+P1)/2+5]),fill='white')
        ctext(x,P0,x+w,P1,t,fpk,'white',left=pad+16)
    else:
        c=GREY if kind=='grey' else LIME
        d.rounded_rectangle(k([x,P0,x+w,P1]),k(19),outline=c,width=k(2.5))
        ctext(x,P0,x+w,P1,t,fp,c)
    x+=w+GAP
tn=italic(NAME.upper(),fit(NAME.upper(),FB,68,300),(255,255,255)); img.alpha_composite(tn,(k(X-14),k(Y+252))); d=ImageDraw.Draw(img)
d.text(k((X,Y+342)),URL,font=F(FD,24),fill=(170,170,170))
d.line(k([X,Y+390,X+312,Y+390]),fill=(40,46,40),width=k(2))
av=Image.open('../лого/hypecuts_avatar_HD.png').convert('RGBA').resize((k(76),k(76)),Image.LANCZOS)
m=Image.new('L',av.size,0); ImageDraw.Draw(m).rounded_rectangle([0,0,av.width-1,av.height-1],k(18),fill=255); av.putalpha(m)
img.alpha_composite(av,(k(X),k(Y+412))); d=ImageDraw.Draw(img)
d.text(k((X+90,Y+418)),'HYPECUTS',font=F(FB,30),fill=(255,255,255))
d.text(k((X+90,Y+454)),'@hypecutsgg',font=F(FD,24),fill=LIME)
gl=Image.new('RGBA',img.size,(0,0,0,0)); ImageDraw.Draw(gl).rectangle(k([0,HH+TOP-10,W,HH+TOP]),fill=LIME+(255,)); gl=gl.filter(ImageFilter.GaussianBlur(8*S))
img=Image.alpha_composite(img,gl); d=ImageDraw.Draw(img); d.rectangle(k([0,HH+TOP-5,W,HH+TOP]),fill=LIME)
img.resize((W,HH+TOP),Image.LANCZOS).convert('RGB').save(OUT)
