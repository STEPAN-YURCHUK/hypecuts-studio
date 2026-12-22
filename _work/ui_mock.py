from PIL import Image,ImageDraw,ImageFont
B='fonts/InterDisplay-Black.otf'; D='fonts/InterDisplay-Bold.otf'
base=Image.open('/tmp/f/frame.png').convert('RGBA')
def f(p,s): return ImageFont.truetype(p,s)
def heart(d,cx,cy,r,c='white'):
    d.ellipse([cx-r,cy-r,cx,cy],fill=c); d.ellipse([cx,cy-r,cx+r,cy],fill=c); d.polygon([(cx-r,cy-r/2),(cx+r,cy-r/2),(cx,cy+r)],fill=c)
def bubble(d,cx,cy,r): d.ellipse([cx-r,cy-r*0.8,cx+r,cy+r*0.8],fill='white'); d.polygon([(cx-r*0.4,cy+r*0.5),(cx-r*0.7,cy+r*1.1),(cx,cy+r*0.6)],fill='white')
def share(d,cx,cy,r): d.polygon([(cx-r,cy+r*0.6),(cx+r*0.2,cy-r*0.2),(cx+r*0.2,cy-r*0.8),(cx+r,cy),(cx+r*0.2,cy+r*0.8),(cx+r*0.2,cy+r*0.2)],fill='white')
def grad(img,y0,y1,top=True):
    g=Image.new('RGBA',img.size,(0,0,0,0)); gd=ImageDraw.Draw(g)
    for y in range(y0,y1):
        a=int(170*((y-y0)/(y1-y0) if not top else (y1-y)/(y1-y0))); gd.line([(0,y),(1080,y)],fill=(0,0,0,a))
    return Image.alpha_composite(img,g)
def icons(d,x,ys,labels):
    fns=[heart,bubble,lambda d,cx,cy,r:(d.rectangle([cx-r*0.7,cy-r,cx+r*0.7,cy+r],fill='white'),d.polygon([(cx-r*0.7,cy+r),(cx,cy+r*0.4),(cx+r*0.7,cy+r)],fill=(60,60,60))),share]
    for fn,y,l in zip(fns,ys,labels):
        fn(d,x,y,34); w=d.textlength(l,font=f(D,26)); d.text((x-w/2,y+46),l,font=f(D,26),fill='white')
# TikTok-like
t=grad(base.copy(),1450,1920,False); t=grad(t,0,200); d=ImageDraw.Draw(t)
d.text((330,70),'Following',font=f(D,34),fill=(200,200,200)); d.text((540,70),'For You',font=f(B,36),fill='white'); d.line([(560,118),(640,118)],fill='white',width=5)
d.ellipse([960,880,1050,970],fill=(20,20,20),outline='white',width=4); d.text((985,897),'H',font=f(B,48),fill=(200,255,46))
icons(d,1005,[1080,1250,1420,1590],['1.2K','86','312','Share'])
d.text((40,1700),'@hypecutsgg',font=f(B,36),fill='white'); d.text((40,1750),'I’m so dead… there’s a player right above him 💀',font=f(D,28),fill='white'); d.text((40,1790),'#dmz #callofduty #joewo #gaming',font=f(D,28),fill='white')
d.rectangle([0,1880,1080,1920],fill=(0,0,0,255)); d.text((40,1886),'♪ original sound - hypecutsgg',font=f(D,24),fill='white')
# Reels-like
r=grad(base.copy(),1500,1920,False); r=grad(r,0,180); d=ImageDraw.Draw(r)
d.text((40,70),'Reels',font=f(B,44),fill='white')
icons(d,1005,[1180,1350,1520,1690],['1.2K','86','312','Send'])
d.ellipse([40,1710,110,1780],fill=(20,20,20),outline='white',width=3); d.text((60,1722),'H',font=f(B,38),fill=(200,255,46))
d.text((125,1724),'hypecuts.gg',font=f(B,32),fill='white'); d.rounded_rectangle([340,1720,470,1766],10,outline='white',width=2); d.text((360,1726),'Follow',font=f(D,28),fill='white')
d.text((40,1800),'I’m so dead… there’s a player above him 💀 ...',font=f(D,28),fill='white'); d.text((40,1850),'♪ hypecuts.gg · Original audio',font=f(D,24),fill='white')
# Shorts-like
s=grad(base.copy(),1450,1920,False); s=grad(s,0,180); d=ImageDraw.Draw(s)
d.text((40,70),'Shorts',font=f(B,40),fill='white')
icons(d,1005,[1150,1320,1490,1660],['1.2K','86','Dislike','Share'])
d.ellipse([40,1690,110,1760],fill=(20,20,20),outline='white',width=3); d.text((60,1702),'H',font=f(B,38),fill=(200,255,46))
d.text((125,1704),'@hypecutsgg',font=f(B,32),fill='white'); d.rounded_rectangle([370,1696,560,1752],28,fill='white'); d.text((392,1706),'Subscribe',font=f(B,30),fill='black')
d.text((40,1790),'I’M SO DEAD 💀 JoeWo DMZ #shorts',font=f(B,32),fill='white'); d.rectangle([0,1900,1080,1906],fill=(255,255,255,120)); d.rectangle([0,1900,420,1906],fill=(255,40,40,255))
out=Image.new('RGB',(1080*3+80,1920+120),(30,30,30)); od=ImageDraw.Draw(out)
for i,(im,lab) in enumerate([(t,'TikTok'),(r,'Instagram Reels'),(s,'YouTube Shorts')]):
    out.paste(im.convert('RGB'),(i*1120,120)); od.text((i*1120+20,30),lab,font=f(B,60),fill='white')
out.resize((out.width//2,out.height//2)).save('ui_mock.png')
