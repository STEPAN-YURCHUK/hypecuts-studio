#!/usr/bin/env python3
"""HypeCuts: шаблон клипов КАМПАНИЙ (Warzone S1, How to God) — монтаж, а не кусок трейлера.

usage: campaign_clip.py SPEC.json OUT.mp4

TikTok режет «голый» официальный футаж как Unoriginal content (11.11, Warzone S1). Поэтому шаблон —
это наш монтаж: несколько сцен, зум на каждой, вспышка на склейке, подпись к каждой сцене,
хук-панель сверху, плашка кампании и CTA. Своей музыки и голоса нет (правила кампаний).

SPEC (пути — относительно HYPECUTS_HOME):
{
  "layout": "single" | "split",
  "header": "CALL OF DUTY · WARZONE",
  "hook1": "...", "hook2": "...",
  "tagline": "SEASON 1 OUT NOW",            # плашка (single) / тег (split)
  "segments": [{"src": "...", "start": 12.0, "len": 4.0, "callout": "NEW MAP: HAJIN"}],          # single
  "pairs":    [{"top": {...}, "bottom": {...}, "len": 4.0, "callout": "..."}],                    # split
  "labels": ["GOOD", "EVIL"],                # split
  "cta": ["Search HOW TO GOD", "on the Meta Quest store"]   # последние 2.6 с, необязательно
}
"""
import json, os, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SPEC, OUT = sys.argv[1], sys.argv[2]
G = os.environ.get("HYPECUTS_HOME") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = os.path.join(G, "_work/fonts")
FB, FD = os.path.join(FONTS, "InterDisplay-Black.otf"), os.path.join(FONTS, "InterDisplay-Bold.otf")
AVATAR = os.path.join(G, "лого/hypecuts_avatar_HD.png")
W, H, FPS = 1080, 1920, 30
LIME, DARK = (200, 255, 46), (11, 14, 22)
S = 4  # суперсэмплинг панели, как в panel.py

spec = json.load(open(SPEC))
layout = spec.get("layout", "single")
tmp = tempfile.mkdtemp()
p = lambda path: path if os.path.isabs(path) else os.path.join(G, path)


def run(args):
    r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"ffmpeg failed: {r.stderr[-1500:]}")


def even(expr):
    return f"trunc(({expr})/2)*2"


# ---------------------------------------------------------------- 1. сцены
# single: размытый фон + кадр 1080x810 с медленным зумом (каждая вторая сцена — зум в обратную сторону)
# split:  верх/низ по 1080x960 (GOOD/EVIL), белая полоса между
segs = []
items = spec["segments"] if layout == "single" else spec["pairs"]
for i, it in enumerate(items):
    out = os.path.join(tmp, f"seg{i:02d}.mp4")
    if layout == "single":
        L = float(it["len"])
        z = f"1500+70*t" if i % 2 == 0 else f"1500+70*({L}-t)"
        fc = (
            f"[0:v]fps={FPS},scale=1600:-2,split=2[a][b];"
            f"[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=28:2,eq=brightness=-0.22:saturation=1.15[bg];"
            f"[b]scale=w='{even(z)}':h=-2:eval=frame,crop={W}:810[fg];"
            f"[bg][fg]overlay=0:540,fade=in:st=0:d=0.12:color=white,setsar=1[v];"
            f"[0:a]aresample=48000,afade=in:st=0:d=0.04,afade=out:st={max(0, L - 0.06):.2f}:d=0.06[a]"
        )
        run(["ffmpeg", "-v", "error", "-y", "-ss", str(it["start"]), "-t", str(L), "-i", p(it["src"]),
             "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-t", str(L),
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-r", str(FPS),
             "-c:a", "aac", "-b:a", "192k", "-ac", "2", out])
    else:
        L = float(it.get("len") or min(it["top"]["len"], it["bottom"]["len"]))
        fc = (
            f"[0:v]fps={FPS},scale=-2:960,crop={W}:960,setsar=1[t];"
            f"[1:v]fps={FPS},scale=-2:960,crop={W}:960,setsar=1[b];"
            f"[t][b]vstack=inputs=2,drawbox=x=0:y=954:w={W}:h=12:color=white@1:t=fill,fade=in:st=0:d=0.12:color=white[v];"
            f"[0:a]aresample=48000,volume=0.9[a0];[1:a]aresample=48000,volume=0.9[a1];"
            f"[a0][a1]amix=inputs=2:duration=shortest,afade=in:st=0:d=0.04,afade=out:st={max(0, L - 0.06):.2f}:d=0.06[a]"
        )
        run(["ffmpeg", "-v", "error", "-y",
             "-ss", str(it["top"]["start"]), "-t", str(L), "-i", p(it["top"]["src"]),
             "-ss", str(it["bottom"]["start"]), "-t", str(L), "-i", p(it["bottom"]["src"]),
             "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-t", str(L),
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p", "-r", str(FPS),
             "-c:a", "aac", "-b:a", "192k", "-ac", "2", out])
    segs.append((out, L, it.get("callout")))

with open(os.path.join(tmp, "list.txt"), "w") as f:
    for out, _, _ in segs:
        f.write(f"file '{out}'\n")
body = os.path.join(tmp, "body.mp4")
run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", os.path.join(tmp, "list.txt"), "-c", "copy", body])
TOTAL = sum(L for _, L, _ in segs)


# ---------------------------------------------------------------- 2. статичная панель (PIL, 4x)
def font(path, size):
    return ImageFont.truetype(path, size * S)


def fit(draw, text, path, size, max_w):
    """Самый крупный кегль, при котором строка влезает в max_w."""
    while size > 28:
        f = font(path, size)
        if draw.textlength(text, font=f) <= max_w * S:
            return f
        size -= 2
    return font(path, size)


def centered(draw, y, text, f, fill, stroke=0, stroke_fill=(0, 0, 0)):
    w = draw.textlength(text, font=f)
    draw.text(((W * S - w) / 2, y * S), text, font=f, fill=fill, stroke_width=stroke * S, stroke_fill=stroke_fill)


def pill(draw, cx, y, text, f, bg, fg, pad=(26, 12)):
    w = draw.textlength(text, font=f)
    asc, desc = f.getmetrics()
    x0, y0 = cx * S - w / 2 - pad[0] * S, y * S
    draw.rounded_rectangle([x0, y0, x0 + w + 2 * pad[0] * S, y0 + asc + desc + 2 * pad[1] * S], radius=14 * S, fill=bg)
    draw.text((x0 + pad[0] * S, y0 + pad[1] * S), text, font=f, fill=fg)


img = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
hook1, hook2 = spec.get("hook1", ""), spec.get("hook2", "")
MAXW = W - 2 * 110  # safe zone

if layout == "single":
    # тёмная подложка под хук (градиент сверху вниз)
    grad = Image.new("L", (1, 540 * S))
    for yy in range(540 * S):
        grad.putpixel((0, yy), int(235 * (1 - (yy / (540 * S)) ** 2.2)))
    img.paste(Image.new("RGBA", (W * S, 540 * S), DARK + (255,)), (0, 0), grad.resize((W * S, 540 * S)))
    if spec.get("header"):
        centered(d, 150, spec["header"], font(FD, 34), LIME)
    centered(d, 205, hook1, fit(d, hook1, FB, 96, MAXW), (255, 255, 255))
    if hook2:
        centered(d, 320, hook2, fit(d, hook2, FB, 58, MAXW), LIME)
    if spec.get("tagline"):
        pill(d, W // 2, 1395, spec["tagline"], font(FB, 44), LIME + (255,), DARK)
    av_y, handle_y = 1640, 1650
else:
    # полупрозрачная плашка под хук поверх верхнего видео
    d.rounded_rectangle([90 * S, 120 * S, (W - 90) * S, 330 * S], radius=28 * S, fill=(0, 0, 0, 150))
    centered(d, 140, hook1, fit(d, hook1, FB, 80, MAXW - 40), (255, 255, 255))
    if hook2:
        centered(d, 240, hook2, fit(d, hook2, FB, 56, MAXW - 40), (255, 225, 77))
    labels = spec.get("labels", ["GOOD", "EVIL"])
    pill(d, 150, 850, labels[0], font(FB, 56), (124, 245, 200, 255), (11, 61, 46))
    pill(d, 150, 1000, labels[1], font(FB, 56), (215, 38, 61, 255), (255, 255, 255))
    if spec.get("tagline"):
        f = font(FB, 40)
        pill(d, W - 110 - d.textlength(spec["tagline"], font=f) / S / 2 - 26, 930, spec["tagline"], f, (255, 255, 255, 255), (0, 0, 0))
    av_y, handle_y = 1770, 1780

# аватар + @hypecutsgg (внизу по центру, в safe zone)
av = Image.open(AVATAR).convert("RGBA").resize((64 * S, 64 * S), Image.LANCZOS)
mask = Image.new("L", av.size, 0)
ImageDraw.Draw(mask).ellipse([0, 0, av.size[0], av.size[1]], fill=255)
handle = "@hypecutsgg"
fh = font(FD, 36)
hw = d.textlength(handle, font=fh)
x0 = (W * S - (64 * S + 16 * S + hw)) / 2
img.paste(av, (int(x0), av_y * S), mask)
d.text((x0 + 80 * S, handle_y * S), handle, font=fh, fill=(255, 255, 255, 235), stroke_width=2 * S, stroke_fill=(0, 0, 0))

panel = os.path.join(tmp, "panel.png")
img.resize((W, H), Image.LANCZOS).save(panel)


# ---------------------------------------------------------------- 3. подписи сцен + CTA (ASS)
def ts(t):
    t = max(0, t)
    return "%d:%02d:%05.2f" % (t // 3600, t % 3600 // 60, t % 60)


ass = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "", "[V4+ Styles]",
       "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
       # подпись сцены: чёрная плашка, белый жирный италик
       "Style: Callout,Inter Display Black,62,&H00FFFFFF,&H00FFFFFF,&H00000000,&H28000000,0,1,0,0,100,100,0,0,3,18,0,2,110,110,0,1",
       "Style: Cta1,Inter Display Black,76,&H00FFFFFF,&H00FFFFFF,&H00000000,&H22000000,0,0,0,0,100,100,0,0,3,24,0,8,110,110,0,1",
       "Style: Cta2,Inter Display Bold,56,&H00C8F57C,&H00FFFFFF,&H00000000,&H22000000,0,0,0,0,100,100,0,0,3,20,0,8,110,110,0,1",
       "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
callout_y = 1335 if layout == "single" else 1700  # над плашкой / над ником
cta = spec.get("cta") or []
cta_start = max(0, TOTAL - 2.6) if cta else TOTAL  # во время CTA подписи сцен не показываем
t = 0.0
for _, L, callout in segs:
    end = min(t + L - 0.05, cta_start)
    if callout and end > t + 0.5:
        ass.append(f"Dialogue: 0,{ts(t + 0.15)},{ts(end)},Callout,,0,0,{H - callout_y},,{{\\fad(120,80)}}{callout}")
    t += L
if cta:
    cs = max(0, TOTAL - 2.6)
    ass.append(f"Dialogue: 1,{ts(cs)},{ts(TOTAL)},Cta1,,0,0,1380,,{{\\fad(150,0)}}{cta[0]}")
    if len(cta) > 1:
        ass.append(f"Dialogue: 1,{ts(cs)},{ts(TOTAL)},Cta2,,0,0,1505,,{{\\fad(150,0)}}{cta[1]}")
with open(os.path.join(tmp, "t.ass"), "w") as f:
    f.write("\n".join(ass) + "\n")

# ---------------------------------------------------------------- 4. сборка
fc = f"[0:v][1:v]overlay=0:0[p];[p]ass={tmp}/t.ass:fontsdir={FONTS},fade=out:st={max(0, TOTAL - 0.35):.2f}:d=0.35[v]"
run(["ffmpeg", "-v", "error", "-y", "-i", body, "-loop", "1", "-t", f"{TOTAL:.2f}", "-i", panel,
     "-filter_complex", fc, "-map", "[v]", "-map", "0:a", "-t", f"{TOTAL:.2f}",
     "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p",
     "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", OUT])
print("ok", OUT, f"{TOTAL:.1f}s", len(segs), "scenes")
