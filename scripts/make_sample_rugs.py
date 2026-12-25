"""Draws the made-up rugs for the private v17 test catalogue (no brand artwork).  python3 scripts/make_sample_rugs.py"""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
R = os.path.join(os.path.dirname(__file__), '..', 'v17', 'test'); W, H = 720, 1080; rng = np.random.default_rng(7)
def weave(im, amt=9):
    a = np.asarray(im.convert('RGB')).astype(float); h, w = a.shape[:2]
    n = rng.normal(0, amt, (h // 2 + 1, w // 2 + 1)).repeat(2, 0).repeat(2, 1)[:h, :w] + 4 * np.sin(np.arange(h) * 1.6)[:, None]
    return Image.fromarray(np.clip(a + n[..., None], 0, 255).astype('uint8'))
def new(c): im = Image.new('RGB', (W, H), c); return im, ImageDraw.Draw(im)
def kilim(t):
    a = np.asarray(Image.open(R + '/rug-kilim.jpg').convert('RGB').rotate(90, expand=True).resize((W, H))).astype(float) / 255
    return Image.fromarray((np.clip(a * np.array(t) / 235, 0, 1) * 255).astype('uint8'))
def stripe(c):
    im, d = new(c[0]); y = 0; i = 0
    while y < H: s = [70, 16, 34, 16][i % 4]; d.rectangle([0, y, W, y + s], fill=c[[0, 1, 2, 1][i % 4]]); y += s; i += 1
    return weave(im)
def border(c):
    im, d = new(c[1])
    for m, k in ((46, 0), (66, 2), (74, 0)): d.rectangle([m, m, W - m, H - m], fill=c[k])
    return weave(im)
def medallion(c):
    im, d = new(c[1])
    for i in range(0, W, 48):
        for y in (12, H - 52): d.ellipse([i + 6, y, i + 42, y + 38], outline=c[2], width=5)
    for i in range(48, H - 48, 48):
        for x in (12, W - 52): d.ellipse([x, i + 6, x + 38, i + 42], outline=c[2], width=5)
    d.rectangle([64, 64, W - 64, H - 64], fill=c[0], outline=c[2], width=6); cx, cy = W / 2, H / 2
    for s, k in ((1, 1), (.8, 2), (.7, 0), (.46, 1), (.3, 2), (.18, 0)):
        d.polygon([(cx + s * 230 * np.cos(t) * (1 + .1 * np.cos(8 * t)), cy + s * 340 * np.sin(t) * (1 + .1 * np.cos(8 * t))) for t in np.linspace(0, 2 * np.pi, 160)], fill=c[k])
    for x in (64, W - 64):
        for y in (64, H - 64): d.pieslice([x - 130, y - 130, x + 130, y + 130], 0, 360, outline=c[2], width=6)
    return weave(im)
def checks(c):
    im, d = new(c[0])
    for y in range(9):
        for x in range(6): d.rectangle([x * 120, y * 120, x * 120 + 119, y * 120 + 119], fill=c[(x + y) % 2])
        d.line([0, y * 120, W, y * 120], fill=c[2], width=3)
    for x in range(6): d.line([x * 120, 0, x * 120, H], fill=c[2], width=3)
    return weave(im)
def plain(c):
    a = np.asarray(Image.fromarray(rng.integers(0, 255, (27, 18), 'uint8')).resize((W, H), Image.BICUBIC)).astype(float) / 255
    return weave(Image.fromarray((np.array(c[0]) * a[..., None] + np.array(c[1]) * (1 - a[..., None])).astype('uint8')), 14)
S = {'4 × 6 ft': (183, 122), '5 × 8 ft': (244, 152), '6 × 9 ft': (274, 183), '8 × 10 ft': (305, 244), '2.5 × 8 ft runner': (244, 76)}
D = [
 ('Sample Kilim Rug', 'Flat weave', kilim, [4999, 7999, 10999, 15999], None, [('Ivory', '#efe6d3', None), ('Rust', '#c8693f', (214, 128, 88)), ('Sage', '#9fb08c', (170, 190, 150))]),
 ('Sample Stripe Dhurrie', 'Flat weave', stripe, [2999, 4499, 5999, 8499], 2499, [('Indigo', '#2f4a72', ((47, 74, 114), (236, 230, 216), (120, 146, 180))), ('Mustard', '#d3a13b', ((211, 161, 59), (244, 236, 216), (150, 100, 40))), ('Charcoal', '#4a4a4c', ((74, 74, 76), (226, 222, 214), (140, 138, 134)))]),
 ('Sample Border Rug', 'Hand tufted', border, [5999, 8999, 11999, 16999], None, [('Beige', '#d9cbb2', ((217, 203, 178), (122, 98, 72), (240, 232, 216))), ('Green', '#6f8a72', ((111, 138, 114), (44, 66, 52), (222, 226, 208)))]),
 ('Sample Medallion Rug', 'Hand knotted', medallion, [14999, 22999, 29999, 44999], None, [('Red', '#9c3030', ((156, 48, 48), (36, 46, 78), (226, 196, 142))), ('Navy', '#27345c', ((39, 52, 92), (140, 52, 48), (224, 204, 164))), ('Ivory', '#e8dfcb', ((232, 223, 203), (108, 128, 140), (168, 120, 76)))]),
 ('Sample Checks Rug', 'Hand loom', checks, [3999, 5999, 7999, 10999], None, [('Grey', '#a9a9a6', ((169, 169, 166), (208, 206, 200), (120, 120, 118))), ('Terracotta', '#c4704f', ((196, 112, 79), (232, 200, 176), (150, 74, 48)))]),
 ('Sample Plain Rug', 'Hand loom', plain, [3499, 5499, 7499, 9999], None, [('Sand', '#d2bf9e', ((214, 196, 164), (196, 176, 142))), ('Blue', '#7d95a8', ((130, 154, 174), (108, 130, 150)))]),
]
out = []
for name, cat, fn, price, runner, cols in D:
    for col, hx, arg in cols:
        id = (name.replace('Sample ', '') + '-' + col).lower().replace(' ', '-'); f = 'rugs/' + id + '.jpg'
        fn(arg or (235, 235, 235)).save(f'{R}/{f}', quality=80); Image.open(f'{R}/{f}').resize((240, 360), Image.LANCZOS).save(f'{R}/rugs/{id}-s.jpg', quality=72)
        sz = [{'label': l, 'l_cm': S[l][0], 'w_cm': S[l][1], 'price': p} for l, p in zip(S, price)]
        if runner: sz.append({'label': '2.5 × 8 ft runner', 'l_cm': 244, 'w_cm': 76, 'price': runner})
        out.append({'id': id, 'name': name, 'category': cat, 'color': col, 'hex': hx, 'image': f, 'thumb': 'rugs/' + id + '-s.jpg', 'url': 'rug-kilim.html?rug=' + id, 'sizes': sz})
json.dump({'products': out}, open(R + '/rugs.json', 'w'), ensure_ascii=False, indent=1)
ims = [Image.open(f"{R}/{p['image']}") for p in out]; sh = Image.new('RGB', (len(ims) * 130, 190), 'white')
for i, im in enumerate(ims): im = im.rotate(90, expand=True) if im.width > im.height else im; sh.paste(im.resize((120, 180)), (i * 130 + 5, 5))
sh.save('/private/tmp/claude-501/s/459814844069/scratchpad/rugs.jpg'); print(len(out), 'rugs')
