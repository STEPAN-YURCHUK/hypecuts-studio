# usage: panel.py "HOOK1" "hook2" STREAMER twitchurl out.png
import sys
from PIL import Image,ImageDraw,ImageFont,ImageFilter
H1,H2,NAME,URL,OUT=sys.argv[1:6]; GAME=(sys.argv[6] if len(sys.argv)>6 else 'WARZONE').upper()
W,HH=1080,556
FB='fonts/InterDisplay-Black.otf'; FD='fonts/InterDisplay-Bold.otf'
LIME=(200,255,46); PINK=(255,46,136); PURP=(145,70,255)
img=Image.new('RGBA',(W,HH),(10,12,10,255)); d=ImageDraw.Draw(img)
for x in range(0,W,36): d.line([(x,0),(x,HH)],fill=(22,26,22),width=1)
for y in range(0,HH,36): d.line([(0,y),(W,y)],fill=(22,26,22),width=1)
# lime glow behind cam
g=Image.new('RGBA',(W,HH),(0,0,0,0)); gd=ImageDraw.Draw(g)
gd.ellipse([-60,180,760,600],fill=LIME+(70,)); g=g.filter(ImageFilter.GaussianBlur(70)); img=Image.alpha_composite(img,g); d=ImageDraw.Draw(img)
def italic(txt,font,fill,shear=0.2,stroke=0):
    bb=font.getbbox(txt,stroke_width=stroke); w,h=bb[2]-bb[0]+int(abs(shear)*(bb[3]))+40,bb[3]+20
    t=Image.new('RGBA',(w,h),(0,0,0,0)); ImageDraw.Draw(t).text((20-bb[0]+int(shear*bb[3]),10),txt,font=font,fill=fill,stroke_width=stroke,stroke_fill=(0,0,0))
    return t.transform(t.size,Image.AFFINE,(1,shear,0,0,1,0),Image.BICUBIC)
def fit(txt,fontpath,size,maxw):
    while size>20:
        f=ImageFont.truetype(fontpath,size)
        if f.getlength(txt)<=maxw: return f
        size-=2
    return ImageFont.truetype(fontpath,size)
# hooks
f1=fit(H1,FB,84,1000); t1=italic(H1,f1,(255,255,255)); img.alpha_composite(t1,((W-t1.width)//2,18))
f2=fit(H2,FB,50,960); t2=italic(H2,f2,LIME); img.alpha_composite(t2,((W-t2.width)//2,112))
d=ImageDraw.Draw(img)
# speed lines left/right of hook2
for i,(y,l) in enumerate([(140,70),(156,110),(172,50)]):
    d.rounded_rectangle([12,y,12+l,y+5],3,fill=LIME+(150,)); d.rounded_rectangle([W-12-l,y,W-12,y+5],3,fill=LIME+(150,))
# cam frame (cam overlaid by ffmpeg at 34,220 size 640x305)
d.rounded_rectangle([28,214,680,531],18,outline=LIME,width=5)
# right panel
X=706
fg=ImageFont.truetype(FB,22); gw=int(fg.getlength(GAME))+50
def pill_text(x0,y0,x1,y1,txt,font,fill,lpad=None):
    bb=d.textbbox((0,0),txt,font=font); tw,th=bb[2]-bb[0],bb[3]-bb[1]
    tx=(x0+x1-tw)/2-bb[0] if lpad is None else x0+lpad-bb[0]
    d.text((tx,(y0+y1-th)/2-bb[1]),txt,font=font,fill=fill)
PY0,PY1=226,264
d.rounded_rectangle([X,PY0,X+gw,PY1],19,fill=PINK); d.ellipse([X+13,(PY0+PY1)/2-6,X+25,(PY0+PY1)/2+6],fill='white')
pill_text(X,PY0,X+gw,PY1,GAME,fg,'white',lpad=33)
ft=ImageFont.truetype(FB,20); tw2=int(ft.getlength('TWITCH'))+36
d.rounded_rectangle([X+gw+10,PY0,X+gw+10+tw2,PY1],19,outline=(200,200,200),width=2)
pill_text(X+gw+10,PY0,X+gw+10+tw2,PY1,'TWITCH',ft,(220,220,220))
fn=fit(NAME.upper(),FB,68,350); tn=italic(NAME.upper(),fn,(255,255,255)); img.alpha_composite(tn,(X-14,282))
d=ImageDraw.Draw(img)
d.text((X,372),URL,font=ImageFont.truetype(FD,24),fill=(170,170,170))
d.line([(X,420),(X+340,420)],fill=(40,46,40),width=2)
av=Image.open('../лого/hypecuts_avatar_HD.png').convert('RGBA').resize((76,76))
m=Image.new('L',(76,76),0); ImageDraw.Draw(m).rounded_rectangle([0,0,75,75],18,fill=255); av.putalpha(m)
img.alpha_composite(av,(X,442))
d.text((X+90,448),'HYPECUTS',font=ImageFont.truetype(FB,30),fill=(255,255,255))
d.text((X+90,484),'@hypecutsgg',font=ImageFont.truetype(FD,24),fill=LIME)

# bottom glow line
gl=Image.new('RGBA',(W,HH),(0,0,0,0)); ImageDraw.Draw(gl).rectangle([0,HH-10,W,HH],fill=LIME+(255,)); gl=gl.filter(ImageFilter.GaussianBlur(8))
img=Image.alpha_composite(img,gl); d=ImageDraw.Draw(img); d.rectangle([0,HH-5,W,HH],fill=LIME)
# white slash accent across top-right of cam frame, like logo
d.line([(560,548),(1060,520)],fill=(255,255,255),width=0)
TOP=72
full=Image.new('RGBA',(W,HH+TOP),(10,12,10,255)); fd=ImageDraw.Draw(full)
for x in range(0,W,36): fd.line([(x,0),(x,TOP)],fill=(22,26,22),width=1)
for y in range(0,TOP,36): fd.line([(0,y),(W,y)],fill=(22,26,22),width=1)
full.alpha_composite(img,(0,TOP)); full.convert('RGB').save(OUT)
