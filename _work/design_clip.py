#!/usr/bin/env python3
# usage: design_clip.py SPEC.json SRC SS LEN "hook1" "hook2" "kill_times" OUT [--preview]
# env: STREAMER SURL GAME PLAT CAM DELOGO (как у clip_v3.py)
#
# Параметрический шаблон HypeCuts: оболочку клипа описывает JSON-дизайн (страница «Дизайны» в Studio).
# Утверждённый «HypeCuts Classic» рендерится по-прежнему clip_v3.py — этот файл для остальных дизайнов.
# Слои: фон (картинка или размытый геймплей) → геймплей → UI (хук, пилюли, ник, рамка вебки) → вебка → субтитры.
# --preview: один кадр PNG в OUT, без распознавания речи (образец субтитров) — для страницы дизайна.
import sys, os, json, subprocess, tempfile
from PIL import Image, ImageDraw, ImageFont, ImageFilter

SPEC, SRC, SS, LEN, H1, H2, KT, OUT = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), sys.argv[5], sys.argv[6], sys.argv[7], sys.argv[8]
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from av_start import fix_start
_SS0 = SS
SS = fix_start(SRC, SS)  # видео позже звука в этой точке — сдвиг, чтобы не было чёрного начала
SHIFT = SS - _SS0  # конец и киллы оставляем на прежних местах источника
if SHIFT: LEN = max(1.0, LEN - SHIFT)
PREVIEW = "--preview" in sys.argv
G = os.environ.get("HYPECUTS_HOME") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONTS = G + "/_work/fonts"
FB, FD = FONTS + "/InterDisplay-Black.otf", FONTS + "/InterDisplay-Bold.otf"
NAME, URL = os.environ.get("STREAMER", "JoeWo"), os.environ.get("SURL", "twitch.tv/joewo")
GAME, PLAT = os.environ.get("GAME", "WARZONE").upper(), os.environ.get("PLAT", "TWITCH")
W, H, S = 1080, 1920, 4  # UI рисуем в 4x и уменьшаем — гладкие края

# ------------------------------------------------------------------ дизайн (с умолчаниями)
DEFAULT = {
    "layout": "panel",  # panel — панель сверху + геймплей; full — геймплей на весь кадр, UI поверх; stack — вебка на всю ширину сверху, геймплей снизу; float — геймплей на весь кадр, вебка карточкой сверху (HUD в карточке)
    "accent": "#C8FF2E",
    "background": {"type": "grid", "color": "#0A0C0A", "color2": "#14261A", "glow": True},
    "panel": {"height": 628},
    "hook": {"color": "#FFFFFF", "color2": None, "size": 84, "italic": True, "decor": True, "second": True, "stroke": 8, "strokeColor": "#000000", "font": "inter", "seconds": 0},  # seconds: сколько секунд показывать хук (0 — весь клип)
    "pills": {"show": True, "items": [{"text": "DAILY CLIPS", "style": "pink"}, {"text": "{platform}", "style": "outline"}, {"text": "{game}", "style": "accent"}]},
    "webcam": {"enabled": True, "position": "left", "scale": 1.0, "radius": 14, "border": True, "height": 640, "width": 960, "y": 150, "borderColor": "#FFFFFF"},
    "info": {"show": True},
    "gameplay": {"cropWidth": 950, "offsetX": 0, "grade": False},  # grade — сочнее и резче
    "subtitles": {"show": True, "y": None, "size": 86, "highlight": None, "italic": True},
    "killCounter": {"show": True},
    "bottomLine": True,
    # Врезки HUD игры (кусок исходника 1920x1080 поверх кадра): [{"name", "src": "x:y:w:h", "x", "y", "scale", "radius", "border", "dim", "anchor"}]
    # anchor "card" (только float): x от левого края карточки вебки, y от её НИЖНЕГО края (минус — вверх)
    "hud": [],
}


def merge(a, b):
    out = dict(a)
    for k, v in (b or {}).items():
        out[k] = merge(a[k], v) if isinstance(v, dict) and isinstance(a.get(k), dict) else v
    return out


D = merge(DEFAULT, json.load(open(SPEC)))


def rgb(h, alpha=None):
    h = (h or "#ffffff").lstrip("#")
    c = tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))
    return c + ((alpha,) if alpha is not None else ())


ACC = rgb(D["accent"])
HOOK1C = rgb(D["hook"]["color"])
HOOK2C = rgb(D["hook"]["color2"]) if D["hook"]["color2"] else ACC
PINK = (255, 46, 136)
CAM_ON = bool(D["webcam"]["enabled"])
STACK = D["layout"] == "stack" and CAM_ON  # без вебки «стопка» = полный экран
FLOAT = D["layout"] == "float" and CAM_ON
CARD = STACK or FLOAT  # у вебки есть свой блок: в него ставим HUD, счётчик киллов и плашку стримера
SEAM_TAG = STACK and bool(D["info"]["show"])  # «стопка» с плашкой стримера на стыке — хук уходит под неё
FULL = D["layout"] == "full" or (D["layout"] in ("stack", "float") and not CAM_ON)
_cam_env = [float(v) for v in os.environ.get("CAM", "482:230:1438:354").split(":")]

# ------------------------------------------------------------------ геометрия
cs = max(0.6, min(1.5, float(D["webcam"]["scale"])))
CW, CH = round(534 * cs) // 2 * 2, round(254 * cs) // 2 * 2  # слот вебки (чётные — для yuv420)
pos = D["webcam"]["position"]
if STACK:
    # Вебка на всю ширину сверху, геймплей на всю высоту источника снизу, субтитры на стыке
    CH = max(480, min(860, int(D["webcam"].get("height") or 640))) // 2 * 2
    CW = W
    cam_x, cam_y = 0, 0
    PANEL = CH
    HOOK_Y = 150
    PILL_Y = 0
    GP = (0, CH, W, H - CH)
elif FLOAT:
    # Геймплей на весь кадр, вебка — карточка по центру сверху в пропорциях рамки стримера
    CW = max(600, min(1040, int(D["webcam"].get("width") or 960))) // 2 * 2
    CH = max(300, min(720, round(CW * _cam_env[1] / max(1, _cam_env[0])))) // 2 * 2
    cam_x, cam_y = (W - CW) // 2, max(60, min(500, int(D["webcam"].get("y") or 150)))
    PANEL = 0
    HOOK_Y = cam_y + CH + 50
    PILL_Y = 0
    GP = (0, 0, W, H)
elif FULL:
    PANEL = 0
    HOOK_Y = 120
    PILL_Y = 300
    cam_y = 380
    cam_x = {"left": 60, "right": W - 60 - CW, "center": (W - CW) // 2}.get(pos, W - 60 - CW)
    GP = (0, 0, W, H)  # геймплей на весь кадр
else:
    HOOK_Y = 90
    PILL_Y = 256
    cam_y = 319
    cam_x = {"left": 104, "right": W - 104 - CW, "center": (W - CW) // 2}.get(pos, 104)
    need = (cam_y + CH + 48) if CAM_ON else 470
    PANEL = max(int(D["panel"]["height"]) if CAM_ON else min(int(D["panel"]["height"]), 520), need, 360)
    crop_w = max(600, min(1400, int(D["gameplay"]["cropWidth"])))
    gp_h = min(round(W * 1080 / crop_w), H - PANEL - 56)
    GP = (0, PANEL, W, gp_h)
SUB_Y = D["subtitles"]["y"] or (PANEL + round(GP[3] * 0.58) if STACK else 1300 if FLOAT else 1360 if FULL else PANEL + round(GP[3] * 0.76))
KILL_Y = 700 if FULL else PANEL + 200

# ------------------------------------------------------------------ рисование UI
def F(p, s):
    return ImageFont.truetype(p, int(s * S))


def k(v):
    return [int(round(x * S)) for x in v] if isinstance(v, (list, tuple)) else int(round(v * S))


def fit(txt, path, size, maxw):
    while size > 20:
        f = F(path, size)
        if f.getlength(txt) <= maxw * S:
            return f
        size -= 2
    return F(path, size)


def text_img(txt, font, fill, shear):
    bb = font.getbbox(txt)
    w, h = bb[2] - bb[0] + int(shear * bb[3]) + 40 * S, bb[3] + 20 * S
    t = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(t).text((20 * S - bb[0] + int(shear * bb[3]), 10 * S), txt, font=font, fill=fill)
    return t.transform(t.size, Image.AFFINE, (1, shear, 0, 0, 1, 0), Image.BICUBIC) if shear else t


def background():
    b = D["background"]
    img = Image.new("RGBA", (W * S, H * S), rgb(b["color"], 255))
    d = ImageDraw.Draw(img)
    if b["type"] == "gradient":
        c1, c2 = rgb(b["color"]), rgb(b["color2"])
        for y in range(H):
            t = y / H
            d.line(k([0, y, W, y]), fill=tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3)) + (255,), width=S + 1)
    if b["type"] == "grid":
        line = tuple(min(255, c + 12) for c in rgb(b["color"]))
        for x in range(0, W, 36):
            d.line(k([x, 0, x, H]), fill=line, width=S)
        for y in range(0, H, 36):
            d.line(k([0, y, W, y]), fill=line, width=S)
    if b.get("glow") and b["type"] != "blur":
        g = Image.new("RGBA", img.size, (0, 0, 0, 0))
        ImageDraw.Draw(g).ellipse(k([0, 250, 720, 670]), fill=ACC + (70,))
        img = Image.alpha_composite(img, g.filter(ImageFilter.GaussianBlur(70 * S)))
    return img


def ui():
    img = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
    if STACK:  # всё поверх видео — хук и субтитры в ASS (хук на стыке, лицо не закрываем)
        return img
    if FLOAT:
        return float_ui(img)
    if FULL:  # затемнение сверху и снизу — чтобы текст читался поверх геймплея
        g = Image.new("RGBA", (1, H), (0, 0, 0, 0))
        for y in range(H):
            a = max(0, 1 - y / 760) * 200 if y < 760 else max(0, (y - 1300) / 620) * 170
            g.putpixel((0, y), (0, 0, 0, int(a)))
        img = Image.alpha_composite(img, g.resize(img.size))
    d = ImageDraw.Draw(img)
    shear = 0.2 if D["hook"]["italic"] else 0
    size = int(D["hook"]["size"])
    t1 = text_img(H1, fit(H1, FB, size, 880), HOOK1C, shear)
    img.alpha_composite(t1, ((W * S - t1.width) // 2, k(HOOK_Y)))
    if D["hook"]["second"] and H2.strip():
        t2 = text_img(H2, fit(H2, FB, round(size * 0.57), 840), HOOK2C, shear)
        img.alpha_composite(t2, ((W * S - t2.width) // 2, k(HOOK_Y + size + 2)))
    d = ImageDraw.Draw(img)
    if D["hook"]["decor"] and not FULL:
        for y, l in [(132, 70), (148, 110), (164, 50)]:
            yy = HOOK_Y - 18 + y
            d.rounded_rectangle(k([12, yy, 12 + l, yy + 5]), k(2.5), fill=ACC + (150,))
            d.rounded_rectangle(k([W - 12 - l, yy, W - 12, yy + 5]), k(2.5), fill=ACC + (150,))

    if D["pills"]["show"] and D["pills"]["items"]:
        items = [(it["text"].replace("{platform}", PLAT).replace("{game}", GAME).upper(), it.get("style", "outline")) for it in D["pills"]["items"]][:4]
        P0, P1, gap = PILL_Y, PILL_Y + 38, 10
        for fs in range(22, 13, -1):
            fp, pad = F(FB, fs), 14
            ws = [fp.getlength(t) / S + 2 * pad + (18 if st == "pink" else 0) for t, st in items]
            if sum(ws) + gap * (len(ws) - 1) <= 880:
                break
        x = (W - (sum(ws) + gap * (len(ws) - 1))) / 2
        for (t, st), w in zip(items, ws):
            if st == "pink":
                d.rounded_rectangle(k([x, P0, x + w, P1]), k(19), fill=PINK)
                d.ellipse(k([x + pad - 2, (P0 + P1) / 2 - 5, x + pad + 8, (P0 + P1) / 2 + 5]), fill="white")
                d.text(k((x + pad + 16, (P0 + P1) / 2)), t, font=fp, fill="white", anchor="lm")
            elif st == "solid":
                d.rounded_rectangle(k([x, P0, x + w, P1]), k(19), fill=ACC)
                d.text(k((x + w / 2, (P0 + P1) / 2)), t, font=fp, fill=(10, 12, 10), anchor="mm")
            else:
                c = (200, 200, 200) if st == "outline" else ACC
                d.rounded_rectangle(k([x, P0, x + w, P1]), k(19), outline=c, width=k(2.5))
                d.text(k((x + w / 2, (P0 + P1) / 2)), t, font=fp, fill=c, anchor="mm")
            x += w + gap

    if CAM_ON and D["webcam"]["border"]:
        d.rounded_rectangle(k([cam_x - 4, cam_y - 7, cam_x + CW + 4, cam_y + CH + 7]), k(D["webcam"]["radius"] + 4), outline=ACC, width=k(5))

    if D["info"]["show"]:
        info(img)

    if not FULL:  # светящаяся линия между панелью и геймплеем
        gl = Image.new("RGBA", img.size, (0, 0, 0, 0))
        ImageDraw.Draw(gl).rectangle(k([0, PANEL - 10, W, PANEL]), fill=ACC + (255,))
        img = Image.alpha_composite(img, gl.filter(ImageFilter.GaussianBlur(8 * S)))
        ImageDraw.Draw(img).rectangle(k([0, PANEL - 5, W, PANEL]), fill=ACC)
        if D["bottomLine"]:
            ImageDraw.Draw(img).rectangle(k([0, GP[1] + GP[3], W, GP[1] + GP[3] + 4]), fill=ACC)
    return img


def float_ui(img):
    """Карточка вебки: тень + светлая рамка (вебка ляжет внутрь), лёгкое затемнение сверху, плашка стримера, вотермарк."""
    g = Image.new("RGBA", (1, H), (0, 0, 0, 0))
    for y in range(H):
        a = max(0, 1 - y / (cam_y + CH + 420)) * 120 + (max(0, (y - 1400) / 520) * 170 if y > 1400 else 0)
        g.putpixel((0, y), (0, 0, 0, int(a)))
    img = Image.alpha_composite(img, g.resize(img.size))
    r = int(D["webcam"]["radius"])
    sh = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle(k([cam_x - 6, cam_y + 10, cam_x + CW + 6, cam_y + CH + 26]), k(r + 6), fill=(0, 0, 0, 170))
    img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(18 * S)))
    d = ImageDraw.Draw(img)
    if D["webcam"]["border"]:
        d.rounded_rectangle(k([cam_x - 5, cam_y - 5, cam_x + CW + 5, cam_y + CH + 5]), k(r + 5), fill=rgb(D["webcam"].get("borderColor") or "#FFFFFF", 255))
    if D["info"]["show"]:
        # вотермарк
        av = Image.open(G + "/лого/hypecuts_avatar_HD.png").convert("RGBA").resize((k(46), k(46)), Image.LANCZOS)
        m = Image.new("L", av.size, 0)
        ImageDraw.Draw(m).ellipse([0, 0, av.width - 1, av.height - 1], fill=255)
        av.putalpha(m)
        wm = Image.new("RGBA", img.size, (0, 0, 0, 0))
        fw = F(FB, 30)
        tw = fw.getlength("@hypecutsgg") / S
        x = (W - (46 + 12 + tw)) / 2
        wm.alpha_composite(av, (k(x), k(1676)))
        wd = ImageDraw.Draw(wm)
        wd.text(k((x + 58, 1676 + 23)), "@hypecutsgg", font=fw, fill=(255, 255, 255), anchor="lm", stroke_width=k(2), stroke_fill=(0, 0, 0))
        a = wm.getchannel("A").point(lambda v: int(v * 0.8))
        wm.putalpha(a)
        img = Image.alpha_composite(img, wm)
    return img


TAG_POS = (cam_x + 24, cam_y - 28) if FLOAT else (0, 0)


def name_tag(full=False):
    """Плашка «● НИК  twitch.tv/…» на кромке вебки — отдельным слоем поверх неё (full — в 4x, для сборки слоя)."""
    name, fn, fu = NAME.upper(), F(FB, 30), F(FD, 24)
    wn, wu = fn.getlength(name) / S, fu.getlength(URL) / S
    w, h = int(46 + wn + 18 + wu + 24), 54
    t = Image.new("RGBA", (w * S, h * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(t)
    d.rounded_rectangle([0, 0, w * S - 1, h * S - 1], k(h / 2), fill=(12, 12, 14, 240), outline=(255, 255, 255, 255), width=k(3))
    d.ellipse(k([18, h / 2 - 8, 34, h / 2 + 8]), fill=ACC)
    d.text(k((46, h / 2)), name, font=fn, fill=(255, 255, 255), anchor="lm")
    d.text(k((46 + wn + 18, h / 2 + 1)), URL, font=fu, fill=(185, 185, 185), anchor="lm")
    return t if full else t.resize((w, h), Image.LANCZOS)


def stack_over():
    """Слой поверх вебки для «стопки»: мягкая тень под стыком, плашка стримера по центру стыка,
    вотермарк в углу вебки — ниже шапки приложений (TikTok/Reels/Shorts занимают верхние ~150 px)."""
    hh = CH + 230  # затемнение верхней полосы геймплея: приглушает компас игры под хуком
    g = Image.new("RGBA", (1, hh), (0, 0, 0, 0))
    for y in range(CH, hh):
        g.putpixel((0, y), (0, 0, 0, int(150 * (1 - (y - CH) / 230) ** 1.5)))
    img = g.resize((W * S, hh * S))
    if D["info"]["show"]:
        t = name_tag(full=True)
        img.alpha_composite(t, ((W * S - t.width) // 2, k(CH) - t.height // 2))
        av = Image.open(G + "/лого/hypecuts_avatar_HD.png").convert("RGBA").resize((k(40), k(40)), Image.LANCZOS)
        m = Image.new("L", av.size, 0)
        ImageDraw.Draw(m).ellipse([0, 0, av.width - 1, av.height - 1], fill=255)
        av.putalpha(m)
        wm = Image.new("RGBA", img.size, (0, 0, 0, 0))
        wm.alpha_composite(av, (k(40), k(184)))
        ImageDraw.Draw(wm).text(k((90, 204)), "@hypecutsgg", font=F(FB, 26), fill=(255, 255, 255), anchor="lm", stroke_width=k(2), stroke_fill=(0, 0, 0))
        wm.putalpha(wm.getchannel("A").point(lambda v: int(v * 0.85)))
        img = Image.alpha_composite(img, wm)
    return img.resize((W, hh), Image.LANCZOS)


def skull_badge():
    """Бейдж счётчика киллов для float: тёмная плашка с черепом (число — в ASS)."""
    bw, bh = 150, 84
    b = Image.new("RGBA", (bw * S, bh * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(b)
    d.rounded_rectangle([0, 0, bw * S - 1, bh * S - 1], k(18), fill=(12, 12, 14, 235), outline=ACC + (255,), width=k(3))
    cx, cy = 42, 40
    d.ellipse(k([cx - 21, cy - 24, cx + 21, cy + 14]), fill=(255, 255, 255))
    d.rounded_rectangle(k([cx - 12, cy + 4, cx + 12, cy + 24]), k(4), fill=(255, 255, 255))
    d.ellipse(k([cx - 14, cy - 10, cx - 3, cy + 2]), fill=(12, 12, 14))
    d.ellipse(k([cx + 3, cy - 10, cx + 14, cy + 2]), fill=(12, 12, 14))
    d.polygon(k([cx, cy + 4, cx - 4, cy + 10, cx + 4, cy + 10]), fill=(12, 12, 14))
    for tx in (-6, 0, 6):
        d.line(k([cx + tx, cy + 15, cx + tx, cy + 24]), fill=(12, 12, 14), width=k(2))
    return b.resize((bw, bh), Image.LANCZOS)


def info(img):
    """Ник стримера, ссылка и HypeCuts: рядом с вебкой (панель) или внизу (полный экран / без вебки)."""
    d = ImageDraw.Draw(img)
    av = Image.open(G + "/лого/hypecuts_avatar_HD.png").convert("RGBA")

    def avatar(x, y, s):
        a = av.resize((k(s), k(s)), Image.LANCZOS)
        m = Image.new("L", a.size, 0)
        ImageDraw.Draw(m).rounded_rectangle([0, 0, a.width - 1, a.height - 1], k(s * 0.24), fill=255)
        a.putalpha(m)
        img.alpha_composite(a, (k(x), k(y)))

    side = CAM_ON and not FULL and pos in ("left", "right")
    if side:  # колонка рядом с вебкой, как в Classic
        X = cam_x + CW + 30 if pos == "left" else 100
        t = text_img(NAME.upper(), fit(NAME.upper(), FB, 68, 300), (255, 255, 255), 0.2)
        img.alpha_composite(t, (k(X - 14), k(cam_y - 67 + 72)))
        d = ImageDraw.Draw(img)
        d.text(k((X, cam_y + 95)), URL, font=F(FD, 24), fill=(170, 170, 170))
        d.line(k([X, cam_y + 143, X + 312, cam_y + 143]), fill=(40, 46, 40), width=k(2))
        avatar(X, cam_y + 165, 76)
        d = ImageDraw.Draw(img)
        d.text(k((X + 90, cam_y + 171)), "HYPECUTS", font=F(FB, 30), fill=(255, 255, 255))
        d.text(k((X + 90, cam_y + 207)), "@hypecutsgg", font=F(FD, 24), fill=ACC)
        return
    # строка: НИК · ссылка ............ [аватар] @hypecutsgg
    y = (PANEL - 110) if not FULL else 1760
    if not FULL and CAM_ON:  # вебка по центру — строку под ней
        y = cam_y + CH + 14
    name = NAME.upper()
    t = text_img(name, fit(name, FB, 44, 420), (255, 255, 255), 0.2)
    img.alpha_composite(t, (k(70), k(y - 8)))
    d = ImageDraw.Draw(img)
    d.text(k((84, y + 58)), URL, font=F(FD, 22), fill=(190, 190, 190))
    avatar(W - 70 - 300, y + 6, 64)
    d = ImageDraw.Draw(img)
    d.text(k((W - 70 - 222, y + 10)), "HYPECUTS", font=F(FB, 28), fill=(255, 255, 255))
    d.text(k((W - 70 - 222, y + 44)), "@hypecutsgg", font=F(FD, 22), fill=ACC)


tmp = tempfile.mkdtemp()
background().resize((W, H), Image.LANCZOS).convert("RGB").save(tmp + "/bg.png")
ui().resize((W, H), Image.LANCZOS).save(tmp + "/ui.png")
BADGE = (cam_x + CW - 150 - 16, cam_y + CH - 84 - 16) if FLOAT else (W - 24 - 150, CH - 84 - 24) if STACK else None
if FLOAT:
    skull_badge().save(tmp + "/badge.png")
    (name_tag() if D["info"]["show"] else Image.new("RGBA", (2, 2), (0, 0, 0, 0))).save(tmp + "/tag.png")
elif STACK:
    skull_badge().save(tmp + "/badge.png")
    stack_over().save(tmp + "/tag.png")
_hs = float(D["hook"].get("seconds") or 0)
HOOK_END, HOOK_FADE = (min(LEN, _hs), "\\fad(0,250)") if 0 < _hs < LEN else (LEN, "")

# ------------------------------------------------------------------ субтитры
def ts(t):
    t = max(0, t)
    return "%d:%02d:%05.2f" % (int(t // 3600), int(t % 3600 // 60), t % 60)


def ass_color(c):
    return "&H00%02X%02X%02X&" % (c[2], c[1], c[0])


hl = ass_color(rgb(D["subtitles"]["highlight"]) if D["subtitles"]["highlight"] else ACC)
kills = [float(x) - SHIFT for x in KT.split(",") if x.strip() and float(x) - SHIFT > 0]
ass = [
    "[Script Info]", "ScriptType: v4.00+", "PlayResX: 1080", "PlayResY: 1920", "", "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Sub,Inter Display Black,%d,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,7,3,5,40,40,0,1" % int(D["subtitles"]["size"]),
    "Style: Hook,Inter Display Black,%d,%s,&H00FFFFFF,%s,&H64000000,0,0,0,0,100,100,0,0,1,%d,4,8,70,70,0,1" % (int(D["hook"]["size"]), ass_color(HOOK1C).rstrip("&"), ass_color(rgb(D["hook"]["strokeColor"])).rstrip("&"), int(D["hook"]["stroke"])),
    "Style: HookF,Anton,%d,&H00FFFFFF,&H00FFFFFF,%s,&H96000000,0,0,0,0,100,100,1,0,1,%d,5,8,40,40,0,1" % (int(D["hook"]["size"]), ass_color(rgb(D["hook"]["strokeColor"])).rstrip("&"), int(D["hook"]["stroke"])),
    "Style: Badge,Anton,62,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1",
    "Style: Kill,Inter Display Black,96,%s,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,7,0,5,0,0,0,1" % hl.rstrip("&"),
    "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
]
if STACK and H1.strip():
    # Хук на стыке вебки и геймплея (лицо не закрываем). С плашкой стримера на стыке — сразу под ней,
    # в верхней полосе геймплея (там компас), далеко от прицела. Длинный: сначала ужимаем, потом — в две строки.
    def split2(t):
        ws = t.split()
        if len(ws) < 3:
            return t
        best = min(range(1, len(ws)), key=lambda i: abs(len(" ".join(ws[:i])) - len(" ".join(ws[i:]))))
        return " ".join(ws[:best]) + "\\N" + " ".join(ws[best:])
    first = H1.strip().upper()
    fh = ImageFont.truetype(FB, int(D["hook"]["size"]))
    lines = [first]
    if fh.getlength(first) > 900 and not (SEAM_TAG and fh.getlength(first) * 0.82 <= 900):
        lines = split2(first).split("\\N")
    hsc = min(100, int(100 * 900 / max(fh.getlength(l) for l in lines)))
    hook = "\\N".join(lines)
    if D["hook"]["second"] and H2.strip():
        hook += "\\N{\\fscx70\\fscy70\\c%s}%s" % (hl, H2.strip().upper())
    shear = "\\fax-0.18" if D["hook"]["italic"] else ""
    place = "\\an8\\pos(540,%d)" % (PANEL + 46) if SEAM_TAG else "\\an5\\pos(540,%d)" % PANEL
    ass.append("Dialogue: 3,0:00:00.00,%s,Hook,,0,0,0,,{%s%s\\fscx%d\\fscy%d%s}%s" % (ts(HOOK_END), place, shear, hsc, hsc, HOOK_FADE, hook))
if FLOAT and H1.strip():
    # Хук под карточкой: Anton капсом, длинный — в две строки, вторая акцентом; влетает с «попом»
    fa = ImageFont.truetype(FONTS + "/Anton-Regular.ttf", int(D["hook"]["size"]))
    first = H1.strip().upper().strip('"')
    ws = first.split()
    lines = [first]
    if fa.getlength(first) > 960 and len(ws) > 1:
        best = min(range(1, len(ws)), key=lambda i: max(fa.getlength(" ".join(ws[:i])), fa.getlength(" ".join(ws[i:]))))
        lines = [" ".join(ws[:best]), " ".join(ws[best:])]
    scale = min(125, int(100 * 1000 / max(fa.getlength(l) for l in lines)))  # короткий хук — крупнее
    txt = lines[0] + ("\\N{\\c%s}%s" % (hl, lines[1]) if len(lines) > 1 else "")
    ass.append("Dialogue: 3,0:00:00.00,%s,HookF,,0,0,0,,{\\an8\\pos(540,%d)\\fscx%d\\fscy%d\\t(0,180,\\fscx%d\\fscy%d)%s}%s" % (ts(HOOK_END), HOOK_Y, scale * 125 // 100, scale * 125 // 100, scale, scale, HOOK_FADE, txt))
SUB_FAX = "\\fax-0.18" if D["subtitles"].get("italic", True) else ""
SUB_POP = CARD and not D["subtitles"].get("italic", True)  # прямые субтитры: текущее слово чуть крупнее
FSUB = ImageFont.truetype(FB, int(D["subtitles"]["size"]))
if D["subtitles"]["show"]:
    if PREVIEW:
        ass.append("Dialogue: 1,0:00:00.00,0:00:05.00,Sub,,0,0,0,,{\\pos(540,%d)%s}{\\c%s}THIS{\\c&HFFFFFF&} IS HOW" % (SUB_Y, SUB_FAX, hl))
    else:
        from faster_whisper import WhisperModel

        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(SS), "-t", str(LEN), "-i", SRC, "-vn", "-ac", "1", "-ar", "16000", tmp + "/a.wav"], check=True)
        m = WhisperModel(G + "/_work/whisper_small_en", device="cpu", compute_type="int8", cpu_threads=4)
        segs, _ = m.transcribe(tmp + "/a.wav", word_timestamps=True, vad_filter=True)
        words = [w for s in segs for w in (s.words or [])]
        chunks, cur = [], []
        for w in words:
            cur.append(w)
            if len(cur) == 3 or w.word.strip().endswith((".", "?", "!", ",")):
                chunks.append(cur)
                cur = []
        if cur:
            chunks.append(cur)
        starts = [ch[0].start for ch in chunks] + [1e9]
        for ci, ch in enumerate(chunks):
            for i, w in enumerate(ch):
                end = ch[i + 1].start if i + 1 < len(ch) else min(w.end + 0.25, starts[ci + 1])
                # В «стопке»/«карточке» строка не шире 780 px: справа колонка кнопок приложений (лайк/коммент/шэр)
                wpx = FSUB.getlength(" ".join(x.word.strip().upper() for x in ch)) if CARD else 0
                base = int(100 * 780 / wpx) if wpx > 780 else 100
                pop = "\\fscx%d\\fscy%d" % (base * 112 // 100, base * 112 // 100) if SUB_POP else ""
                txt = " ".join(("{\\c%s%s}%s{\\c&HFFFFFF&\\fscx%d\\fscy%d}" % (hl, pop, x.word.strip().upper(), base, base)) if j == i else x.word.strip().upper() for j, x in enumerate(ch))
                ass.append("Dialogue: 1,%s,%s,Sub,,0,0,0,,{\\pos(540,%d)%s\\fscx%d\\fscy%d}%s" % (ts(w.start), ts(end), SUB_Y, SUB_FAX, base, base, txt))
BK = kills or ([0.0] if PREVIEW else [])  # в превью — образец «3»
if D["killCounter"]["show"] and CARD:
    # Счётчик в бейдже с черепом в углу карточки (бейдж — badge.png, появляется на первом килле)
    for i, kt in enumerate(BK):
        end = BK[i + 1] if i + 1 < len(BK) and BK[i + 1] > kt else LEN
        ass.append("Dialogue: 4,%s,%s,Badge,,0,0,0,,{\\an5\\pos(%d,%d)\\fscx140\\fscy140\\t(0,160,\\fscx100\\fscy100)}%d" % (ts(kt), ts(end), BADGE[0] + 106, BADGE[1] + 43, 3 if PREVIEW and not kills else i + 1))
elif D["killCounter"]["show"]:
    for i, kt in enumerate(kills):
        end = kills[i + 1] if i + 1 < len(kills) else LEN
        ass.append("Dialogue: 2,%s,%s,Kill,,0,0,0,,{\\pos(540,%d)\\fax-0.18\\fscx130\\fscy130\\t(0,150,\\fscx100\\fscy100)}%d KILL%s" % (ts(kt), ts(end), KILL_Y, i + 1, "" if i == 0 else "S"))
open(tmp + "/s.ass", "w").write("\n".join(ass) + "\n")

# ------------------------------------------------------------------ ffmpeg
def cam_crop(spec):
    w, h, x, y = [float(v) for v in spec.split(":")]
    a = CW / CH
    if abs(w / h / a - 1) < 0.03:
        return "%d:%d:%d:%d" % (w, h, x, y)
    nw, nh = (h * a, h) if w / h > a else (w, w / a)
    return "%d:%d:%d:%d" % (round(nw), round(nh), round(x + (w - nw) / 2), round(y + (h - nh) / 2))
    # (stack: вебка 1080xCH — тот же расчёт, обрезаем бока рамки вебки)


CAM = cam_crop(os.environ.get("CAM", "482:230:1438:354"))
DL = os.environ.get("DELOGO", "none")
dl = "" if DL == "none" else "delogo=x=%s:y=%s:w=%s:h=%s," % tuple(DL.split(":"))
wh = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", SRC], capture_output=True, text=True).stdout.strip()
norm = "" if wh.startswith("1920,1080") else "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,"

# Вырез геймплея по горизонтали: центр + сдвиг, и в сторону от вебки, если она чуть заходит на вырез
cw_, ch_, cx_, cy_ = [int(v) for v in CAM.split(":")]
if FULL or STACK or FLOAT:
    src_w = round(1080 * GP[2] / GP[3])  # вся высота источника: 9:16 → 608 px, стопка → ~900 px
else:
    src_w = max(600, min(1400, int(D["gameplay"]["cropWidth"])))
GX = max(0, min(1920 - src_w, (1920 - src_w) // 2 + int(D["gameplay"]["offsetX"])))
if CAM_ON and "CAM" in os.environ:
    if cx_ + cw_ > GX and cx_ + cw_ - GX <= 200 and cx_ < GX:
        GX = min(1920 - src_w, cx_ + cw_ + 2)
    elif cx_ < GX + src_w and GX + src_w - cx_ <= 200 and cx_ + cw_ > GX + src_w:
        GX = max(0, cx_ - src_w - 2)
gh = round(GP[3] * src_w / GP[2]) if not (FULL or STACK or FLOAT) else 1080
gy = max(0, (1080 - gh) // 2)
grade = ",eq=contrast=1.07:saturation=1.22,cas=0.35" if FLOAT or D["gameplay"].get("grade") else ""  # сочнее и резче — как у топовых WZ-шортсов
gpf = f"crop={src_w}:{min(1080, gh)}:{GX}:{gy},scale={GP[2]}:{GP[3]}:flags=lanczos{grade}"
zoomf = f"crop={src_w}:{min(1080, gh)}:{GX}:{gy},scale={round(GP[2] * 1.12) // 2 * 2}:{round(GP[3] * 1.12) // 2 * 2}:flags=lanczos,crop={GP[2]}:{GP[3]}"
zoom = "+".join("between(t,%.2f,%.2f)" % (x, x + 0.35) for x in kills) or "0"
r = int(D["webcam"]["radius"])
camf = (
    f"crop={CAM},hqdn3d=1.5:1.5:3:3,scale={CW}:{CH}:flags=spline,cas=0.5,eq=contrast=1.05:saturation=1.1,format=rgba,"
    f"geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*clip({r}+0.5-hypot(max(abs(X+0.5-W/2)-(W/2-{r}),0),max(abs(Y+0.5-H/2)-(H/2-{r}),0)),0,1)'"
)
if D["background"]["type"] == "blur":
    bgf = "[bgs]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=30:3,eq=brightness=-0.35:saturation=1.2[bg];"
    splits = "split=4[bgs][c][z][b]"
else:
    bgf = "[2:v]format=rgba[bg];"
    splits = "split=3[c][z][b]"
FO = LEN - 0.4
# Врезки HUD: отдельная копия исходника на каждую, кроп → масштаб → скругление → поверх геймплея
HUD = []
# Границы HUD у стримеров разные (настройка игры): hudByStreamer {"DiazBiffle": {"hp": "x:y:w:h"}} подменяет src по имени врезки
_over = {k.lower(): v for k, v in (D.get("hudByStreamer") or {}).items()}.get(NAME.lower(), {})
for h in (D.get("hud") or [])[:4]:
    if h.get("name") in _over:
        h = dict(h, src=_over[h["name"]])
    try:
        hx, hy, hw, hh = [int(float(v)) for v in str(h["src"]).split(":")]
        hx, hy = max(0, min(1918, hx)), max(0, min(1078, hy))
        hw, hh = max(2, min(1920 - hx, hw)) // 2 * 2, max(2, min(1080 - hy, hh)) // 2 * 2
        sc = max(0.5, min(3.0, float(h.get("scale", 1.2))))
        ow, oh = round(hw * sc) // 2 * 2, round(hh * sc) // 2 * 2
        hx2, hy2 = int(h.get("x", 20)), int(h.get("y", 1200))
        if h.get("anchor") == "card" and CARD:  # от левого/нижнего края блока вебки
            hx2, hy2 = cam_x + hx2, cam_y + CH + hy2
        HUD.append({"crop": f"{hw}:{hh}:{hx}:{hy}", "w": ow, "h": oh, "x": hx2, "y": hy2, "bc": h.get("borderColor") or D["accent"],
                    "r": int(h.get("radius", 14)), "border": bool(h.get("border", True)), "dim": bool(h.get("dim", True))})
    except (KeyError, ValueError):
        pass
if HUD:
    splits = splits.replace("split=%d" % (4 if "bgs" in splits else 3), "split=%d" % ((4 if "bgs" in splits else 3) + len(HUD))) + "".join(f"[h{i}]" for i in range(len(HUD)))
hudf = ""
for i, h in enumerate(HUD):
    r = h["r"]
    dim = "eq=brightness=-0.14:contrast=1.25:saturation=1.25," if h["dim"] else ""  # фон игры темнее — текст HUD читается
    hudf += (f"[h{i}]crop={h['crop']},{dim}scale={h['w']}:{h['h']}:flags=lanczos,cas=0.4,format=rgba,"
             f"geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*clip({r}+0.5-hypot(max(abs(X+0.5-W/2)-(W/2-{r}),0),max(abs(Y+0.5-H/2)-(H/2-{r}),0)),0,1)'[hud{i}];")
    if h["border"]:
        hudf += (f"[hud{i}]pad={h['w'] + 6}:{h['h'] + 6}:3:3:color={h['bc']}@0.9,format=rgba,"
                 f"geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*clip({r + 3}+0.5-hypot(max(abs(X+0.5-W/2)-(W/2-{r + 3}),0),max(abs(Y+0.5-H/2)-(H/2-{r + 3}),0)),0,1)'[hudb{i}];")
fc = (
    f"[0:v]setpts=PTS-STARTPTS,{norm}fps=30,{dl}{splits};{bgf}"
    f"[c]{gpf}[gp];[z]{zoomf}[gz];[gp][gz]overlay=0:0:enable='{zoom}'[gpz];"
    f"[bg][gpz]overlay={GP[0]}:{GP[1]}[l1];[1:v]format=rgba[ui];[l1][ui]overlay=0:0[l2];"
    + (f"[b]{camf}[cam];[l2][cam]overlay={cam_x}:{cam_y}:format=auto[l3];" if CAM_ON else "[b]nullsink;[l2]null[l3];")
    + hudf
    + "".join(f"[l3h{i}][{'hudb' if h['border'] else 'hud'}{i}]overlay={h['x'] - (3 if h['border'] else 0)}:{h['y'] - (3 if h['border'] else 0)}:format=auto[l3h{i + 1}];" for i, h in enumerate(HUD)).replace("[l3h0]", "[l3]")
    + (f"[l3h{len(HUD)}]" if HUD else "[l3]")
    + (f"null[lt];[4:v]format=rgba[tg];[lt][tg]overlay={TAG_POS[0]}:{TAG_POS[1]}," if CARD else "")
    + (f"null[lb];[3:v]format=rgba[bdg];[lb][bdg]overlay={BADGE[0]}:{BADGE[1]}:enable='gte(t,{BK[0]:.2f})'," if CARD and BK and D["killCounter"]["show"] else "")
    + f"format=yuv420p,ass={tmp}/s.ass:fontsdir={FONTS}"
    + ("" if PREVIEW else f",fade=t=out:st={FO}:d=0.4")
    + ",setsar=1[out]"
)
base = ["ffmpeg", "-v", "error", "-y", "-ss", str(SS), "-t", str(1 if PREVIEW else LEN), "-i", SRC,
        "-loop", "1", "-t", str(1 if PREVIEW else LEN), "-i", tmp + "/ui.png", "-loop", "1", "-t", str(1 if PREVIEW else LEN), "-i", tmp + "/bg.png",
        *(["-loop", "1", "-t", str(1 if PREVIEW else LEN), "-i", tmp + "/badge.png", "-loop", "1", "-t", str(1 if PREVIEW else LEN), "-i", tmp + "/tag.png"] if CARD else []),
        "-filter_complex", fc, "-map", "[out]"]
if PREVIEW:
    subprocess.run(base + ["-frames:v", "1", OUT], check=True)
else:
    subprocess.run(base + ["-map", "0:a", "-af", f"afade=t=out:st={FO}:d=0.4", "-t", str(LEN), "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", OUT], check=True)
print("ok", OUT)
