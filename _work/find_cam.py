#!/usr/bin/env python3
# usage: find_cam.py SRC SS LEN  →  JSON {"cam": "w:h:x:y" | null, "hits": n, "frames": N}
# Ищет вебку стримера: лицо, которое стоит на одном месте на большинстве кадров окна
# (лица персонажей в геймплее двигаются). Координаты — в кадре 1920x1080, как в clip_v3.py.
# Кроп — в пропорции слота вебки шаблона (534x254), лицо чуть выше центра.
import sys, os, json, subprocess, tempfile
import cv2, numpy as np

SRC, SS, LEN = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
G = os.environ.get("HYPECUTS_HOME") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H, N = 1920, 1080, 14
ASPECT = 534 / 254

tmp = tempfile.mkdtemp()
frames = []
for i in range(N):
    t = SS + LEN * (i + 0.5) / N
    out = f"{tmp}/f{i}.png"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", SRC, "-frames:v", "1",
                    "-vf", f"scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2", out],
                   stderr=subprocess.DEVNULL)
    img = cv2.imread(out)
    if img is not None:
        frames.append(img)

det = cv2.FaceDetectorYN.create(G + "/_work/face_yunet.onnx", "", (W, H), score_threshold=0.75)
faces = []  # (frame, cx, cy, w)
for fi, img in enumerate(frames):
    _, found = det.detect(img)
    for f in (found if found is not None else []):
        x, y, w, h = f[:4]
        if w < 28:  # мелочь в геймплее
            continue
        faces.append((fi, x + w / 2, y + h / 2, w))

# Самая «неподвижная» группа: лица ближе 70 px друг к другу, считаем разные кадры
best = []
for _, cx, cy, _ in faces:
    group = [f for f in faces if abs(f[1] - cx) < 70 and abs(f[2] - cy) < 70]
    if len({f[0] for f in group}) > len({f[0] for f in best}):
        best = group

hits = len({f[0] for f in best})


def borders(cx, cy, fw):
    """Окно вебки: фон комнаты почти не меняется от кадра к кадру, а геймплей вокруг движется.
    Растим прямоугольник от лица, пока новая полоса пикселей «неподвижна» (временной разброс мал)."""
    k = 4  # считаем в 480x270
    g = np.stack([cv2.cvtColor(cv2.resize(img, (W // k, H // k), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32) for img in frames])
    static = g.std(axis=0) < 9  # пороги подобраны на JoeWo, DiazBiffle (YouTube) и GTA-стримере
    fx, fy, fr = cx / k, cy / k, fw / k
    yy, xx = np.mgrid[0 : H // k, 0 : W // k]
    static |= ((xx - fx) / (fr * 3.0)) ** 2 + ((yy - fy - fr * 0.8) / (fr * 2.2)) ** 2 < 1  # сам стример (голова, плечи, руки) двигается — это не геймплей
    l, r = int(fx - fr), int(fx + fr)
    t, b = int(fy - fr), int(fy + fr)
    ok = lambda line: line.size and line.mean() >= 0.7
    grew = True
    while grew:
        grew = False
        if l > 0 and ok(static[t:b, l - 1]): l -= 1; grew = True
        if r < W // k - 1 and ok(static[t:b, r + 1]): r += 1; grew = True
        if t > 0 and ok(static[t - 1, l:r]): t -= 1; grew = True
        if b < H // k - 1 and ok(static[b + 1, l:r]): b += 1; grew = True
    return l * k, t * k, (r + 1) * k, (b + 1) * k


def frame_edges(cx, cy, fw, l, t, r, b):
    """Статичная плашка оверлея под/над вебкой сливается с окном — ищем настоящую рамку окна:
    первую резкую неподвижную линию от лица наружу, идущую через большую часть ширины/высоты окна."""
    med = np.median(np.stack([cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32) for img in frames]), axis=0)
    l, t, r, b = int(l), int(t), int(min(r, W - 1)), int(min(b, H - 1))

    def hline(y):
        if y < 2 or y > H - 3: return 0
        return float((np.abs(med[y + 2, l:r] - med[y - 2, l:r]) > 30).mean())

    def vline(x):
        if x < 2 or x > W - 3: return 0
        return float((np.abs(med[t:b, x + 2] - med[t:b, x - 2]) > 30).mean())

    for y in range(int(cy + fw * 0.9), b - 2):  # низ
        if hline(y) >= 0.8: b = y - 2; break
    for y in range(int(cy - fw * 1.2), t + 2, -1):  # верх
        if hline(y) >= 0.8: t = y + 2; break
    for x in range(int(cx + fw * 1.2), r - 2):  # право
        if vline(x) >= 0.8: r = x - 2; break
    for x in range(int(cx - fw * 1.2), l + 2, -1):  # лево
        if vline(x) >= 0.8: l = x + 2; break
    return l, t, r, b


cam = None
if frames and hits >= max(3, int(len(frames) * 0.45)):
    cx = float(np.median([f[1] for f in best]))
    cy = float(np.median([f[2] for f in best]))
    fw = float(np.median([f[3] for f in best]))
    l, t, r, b = borders(cx, cy, fw)
    if os.environ.get("CAM_DEBUG"): print("face", round(cx), round(cy), round(fw), "box", l, t, r, b, file=sys.stderr)
    l, t, r, b = frame_edges(cx, cy, fw, l, t, r, b)
    if os.environ.get("CAM_DEBUG"): print("edges", l, t, r, b, file=sys.stderr)
    # Окно вебки разумного размера — берём его; иначе (рамки не нашлись) — ~6.8 ширин лица
    if 2.5 * fw <= r - l <= 12 * fw and 2 * fw <= b - t <= 10 * fw:
        inset = (r - l) * 0.05  # края окна часто с рамкой/полоской геймплея — чуть внутрь
        l, r = l + inset, r - inset
        bw = r - l
        bh = min(b - t, bw / ASPECT)
        bw = min(bw, bh * ASPECT)  # вписываем слот 534x254 внутрь окна вебки
        x = min(max(cx - bw / 2, l), r - bw)
        y = min(max(cy - bh * 0.55, t), b - bh)  # нижний край найден хуже (часто под вебкой статичный HUD) — опираемся на лицо
    else:
        bw = min(max(fw * 6.8, 400), 860)
        bh = bw / ASPECT
        x = min(max(cx - bw / 2, 0), W - bw)
        y = min(max(cy - bh * 0.42, 0), H - bh)
    cam = "%d:%d:%d:%d" % (round(bw), round(bh), round(x), round(y))

print(json.dumps({"cam": cam, "hits": hits, "frames": len(frames)}))
