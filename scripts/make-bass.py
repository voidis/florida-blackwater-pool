"""Build a largemouth bass (Micropterus salmoides) from reference anatomy.

References: live Colber Lake specimen photo, museum specimen, illustration.
Key shape: deep compressed body, big head, upper jaw past the eye, spiny
dorsal joined to a soft dorsal, forked tail, dark broken lateral band.

Run: blender.exe --background --python scripts/make-bass.py
"""

import bpy
import math
import os
import random
import sys

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import fishlib as fl

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', 'public', 'models'))
os.makedirs(OUT, exist_ok=True)
random.seed(23)

NOSE_Y = -0.16
END_Y = 0.13
STATIONS = 56
SEGS = 38

# t, half width, half height, centre z. Deep through the middle, compressed.
P = [
    (0.000, 0.0100, 0.0130, -0.0010),
    (0.020, 0.0140, 0.0180, -0.0008),
    (0.050, 0.0185, 0.0240, -0.0004),
    (0.090, 0.0225, 0.0305, 0.0000),
    (0.130, 0.0258, 0.0375, 0.0008),
    (0.180, 0.0282, 0.0440, 0.0015),
    (0.240, 0.0296, 0.0490, 0.0018),
    (0.300, 0.0300, 0.0515, 0.0016),
    (0.380, 0.0300, 0.0530, 0.0012),
    (0.480, 0.0292, 0.0520, 0.0008),
    (0.600, 0.0262, 0.0470, 0.0004),
    (0.720, 0.0212, 0.0380, 0.0000),
    (0.830, 0.0152, 0.0278, 0.0000),
    (0.920, 0.0094, 0.0188, 0.0000),
    (1.000, 0.0056, 0.0120, 0.0000),
]


# ---------------------------------------------------------------- textures
W, H = 3072, 2048
NSU, NSV = 44, 92


def lerp(a, b, t):
    return a + (b - a) * t


cols = []
for y in range(H):
    row = bytearray()
    v = y / (H - 1)
    for x in range(W):
        u = x / (W - 1)
        b = abs(u - 0.5) * 2.0

        f1 = fl.smoothstep(0.0, 0.42, b)
        f2 = fl.smoothstep(0.66, 0.96, b)
        # Reference palette from FWC and Florida Museum largemouth photos:
        # olive-green back, olive-gold flank, cream belly. The belly stays a
        # little below white so the tone map does not blow it out.
        r = lerp(lerp(0.205, 0.330, f1), 0.720, f2)
        g = lerp(lerp(0.228, 0.348, f1), 0.700, f2)
        bl = lerp(lerp(0.098, 0.152, f1), 0.575, f2)

        # Gold-green sheen on the upper flank.
        gold = math.exp(-((b - 0.29) / 0.13) ** 2)
        r += 0.040 * gold
        g += 0.036 * gold
        bl += 0.008 * gold

        # Lateral band, laid out as in the reference photos: it starts behind
        # the eye high on the flank, breaks into oval blotches through the
        # middle of the body, then closes into a solid stripe at the caudal
        # peduncle. Narrow at the head, wide at mid body.
        bandc = 0.395 + 0.022 * math.sin(v * 8.5 + 0.4)
        bw = 0.108 * (0.55 + 0.45 * fl.smoothstep(0.04, 0.30, v))
        bw *= 1.0 + 0.16 * math.sin(v * 5.0 + 1.1)
        band = math.exp(-((b - bandc) / bw) ** 2)
        blotch = 0.55 + 0.45 * (
            0.5 + 0.5 * math.sin(v * 58.0 + 0.9 * math.sin(v * 17.0)))
        mod = lerp(blotch, 1.0, fl.smoothstep(0.80, 0.91, v))
        band *= mod
        band *= fl.smoothstep(0.09, 0.20, v) * (1.0 - fl.smoothstep(0.975, 1.0, v))
        k = 1.0 - 0.64 * band
        r *= k
        g *= k
        bl *= k * 0.96

        # Rounded ctenoid scales in a diagonal lattice. A subtle dark free
        # edge is baked into the colour, with a bright lip just inside it:
        # that dark seam is what makes a real flank read as scales and not
        # as soft paint at close range.
        su = u * NSU
        sv = v * NSV
        e = min(abs(su + sv - round(su + sv)), abs(su - sv - round(su - sv)))
        plate = fl.smoothstep(0.0, 0.24, e)
        headfade = 0.35 + 0.65 * fl.smoothstep(0.03, 0.18, v)
        sk = 0.955 + 0.062 * plate
        edge = 0.62 * fl.scale_edge(e, 0.060, 1.2) + 0.38 * fl.scale_edge(e, 0.170)
        shade = 1.0 + (sk - 1.0) * headfade - 0.22 * edge * headfade
        r *= shade
        g *= shade
        bl *= shade
        rim = math.exp(-((e - 0.115) / 0.040) ** 2) * 0.028 * headfade
        r += rim * 0.9
        g += rim * 0.78
        bl += rim * 0.30

        # Fine speckle and a lateral-line of pores.
        n = math.sin(x * 0.117 + y * 0.071) * math.sin(x * 0.029 - y * 0.093)
        r *= 1.0 + n * 0.028
        g *= 1.0 + n * 0.028
        ll = math.exp(-((b - 0.455) / 0.013) ** 2) * (0.5 + 0.5 * math.sin(v * 240.0))
        r *= 1.0 - 0.14 * ll
        g *= 1.0 - 0.14 * ll

        row += bytes((
            max(0, min(255, int(r * 255))),
            max(0, min(255, int(g * 255))),
            max(0, min(255, int(bl * 255))),
            255,
        ))
    cols.append(row)

# Dark blotches along the upper edge of the band, like the live bass photo.
for _ in range(64):
    vv = random.uniform(0.10, 0.97)
    bb = random.uniform(0.18, 0.52)
    side = 1 if random.random() < 0.5 else -1
    uc = 0.5 + side * bb * 0.5
    ru = random.uniform(0.012, 0.055)
    rv = random.uniform(0.015, 0.050)
    strength = random.uniform(0.38, 0.68)
    for yy in range(int((vv - rv) * H), int((vv + rv) * H) + 1):
        if yy < 0 or yy >= H:
            continue
        row = cols[yy]
        dy = (yy / H - vv) / rv
        for xx in range(int((uc - ru) * W), int((uc + ru) * W) + 1):
            if xx < 0 or xx >= W:
                continue
            dx = (xx / W - uc) / ru
            ang = math.atan2(dy, dx)
            rr = 1.0 + 0.18 * math.sin(ang * 4 + vv * 30)
            d = math.hypot(dx, dy) / rr
            if d >= 1.0:
                continue
            # A firmer edge on each blotch: the old 55% falloff read as a
            # blurred smudge on the flank at close range.
            f = strength * (1.0 - fl.smoothstep(0.70, 1.0, d))
            i = xx * 4
            row[i] = int(row[i] * (1 - f) + 18 * f)
            row[i + 1] = int(row[i + 1] * (1 - f) + 19 * f)
            row[i + 2] = int(row[i + 2] * (1 - f) + 10 * f)

# ---- painted head anatomy: eye socket, jaw line, lip and gill cover
def darken_px(px, py, f, rgb=(12, 11, 6)):
    if px < 0 or px >= W or py < 0 or py >= H:
        return
    row = cols[py]
    i = px * 4
    row[i] = int(row[i] * (1 - f) + rgb[0] * f)
    row[i + 1] = int(row[i + 1] * (1 - f) + rgb[1] * f)
    row[i + 2] = int(row[i + 2] * (1 - f) + rgb[2] * f)


def lighten_px(px, py, f, rgb=(150, 138, 102)):
    if px < 0 or px >= W or py < 0 or py >= H:
        return
    row = cols[py]
    i = px * 4
    row[i] = int(row[i] * (1 - f) + rgb[0] * f)
    row[i + 1] = int(row[i + 1] * (1 - f) + rgb[1] * f)
    row[i + 2] = int(row[i + 2] * (1 - f) + rgb[2] * f)


for side_u in (0.25, 0.75):
    sgn = -1 if side_u < 0.5 else 1
    # Eye socket.
    for oy in range(int(0.07 * H), int(0.165 * H)):
        for ox in range(int((side_u - 0.045) * W), int((side_u + 0.045) * W)):
            du = (ox / W - side_u) / 0.026
            dv = (oy / H - 0.125) / 0.027
            d = math.hypot(du, dv)
            if d < 1.4:
                darken_px(ox, oy, 0.55 * fl.smoothstep(1.4, 0.85, d), (20, 18, 11))

    # Mouth line from the tip back to the jaw corner.
    for oy in range(int(0.010 * H), int(0.185 * H)):
        v = oy / H
        uc = side_u + sgn * (-0.044 + 0.032 * fl.smoothstep(0.01, 0.18, v))
        for ox in range(int((uc - 0.014) * W), int((uc + 0.014) * W)):
            du = abs(ox / W - uc) / 0.0085
            if du < 1.0:
                darken_px(ox, oy, 0.80 * (1 - fl.smoothstep(0.25, 1.0, du)), (8, 7, 4))
        # Pale lower jaw / lip below the line.
        ul = uc + sgn * 0.017
        for ox in range(int((ul - 0.010) * W), int((ul + 0.010) * W)):
            du = abs(ox / W - ul) / 0.0065
            if du < 1.0:
                lighten_px(ox, oy, 0.28 * (1 - fl.smoothstep(0.2, 1.0, du)),
                           (160, 146, 108))

    # Lighter opercle plate with a dark rear edge and a pale rim behind it.
    for oy in range(int(0.185 * H), int(0.255 * H)):
        v = oy / H
        for ox in range(int((side_u - 0.14) * W), int((side_u + 0.14) * W)):
            du = abs(ox / W - side_u)
            if du < 0.14:
                lighten_px(ox, oy, 0.06 * (1 - du / 0.14), (126, 116, 78))
    for oy in range(int(0.235 * H), int(0.305 * H)):
        v = oy / H
        for ox in range(int((side_u - 0.16) * W), int((side_u + 0.16) * W)):
            du = abs(ox / W - side_u)
            edge_v = 0.290 + 0.014 * math.cos(du / 0.16 * math.pi)
            d = abs(v - edge_v)
            if d < 0.008:
                darken_px(ox, oy, 0.80 * (1 - fl.smoothstep(0.001, 0.008, d)) * (1 - du / 0.16),
                          (8, 8, 4))
            if 0.004 < v - edge_v < 0.009:
                lighten_px(ox, oy, 0.10 * (1 - du / 0.16), (112, 103, 74))

fl.write_png(os.path.join(OUT, 'bass-skin.png'), W, H, cols)

# ---- normal map from the scale relief
NW, NH = 2048, 1366
height = [0.0] * (NW * NH)
for y in range(NH):
    v = y / (NH - 1)
    for x in range(NW):
        u = x / (NW - 1)
        su, sv = u * NSU, v * NSV
        e = min(abs(su + sv - round(su + sv)), abs(su - sv - round(su - sv)))
        height[y * NW + x] = fl.smoothstep(0.0, 0.24, e)
nrows = []
for y in range(NH):
    row = bytearray()
    for x in range(NW):
        # Weights scale with resolution, so the relief keeps the same slope
        # per millimetre of fish as the old 1536-wide map.
        dx = (height[y * NW + (x - 1) % NW] - height[y * NW + (x + 1) % NW]) * 2.13
        dy = (height[((y - 1) % NH) * NW + x] - height[((y + 1) % NH) * NW + x]) * 1.20
        ln = math.sqrt(dx * dx + dy * dy + 1.0)
        row += bytes((
            int((dx / ln * 0.5 + 0.5) * 255),
            int((dy / ln * 0.5 + 0.5) * 255),
            int((1.0 / ln * 0.5 + 0.5) * 255),
            255,
        ))
    nrows.append(row)
fl.write_png(os.path.join(OUT, 'bass-normal.png'), NW, NH, nrows)

# ---- fin membrane: olive, fine rays, dusky margin
FW = FH = 1024
frows = []
for y in range(FH):
    row = bytearray()
    v = y / (FH - 1)
    for x in range(FW):
        u = x / (FW - 1)
        ray = 0.5 + 0.5 * math.cos(u * math.tau * 22.0)
        ridge = ray ** 6
        r = 0.225 + 0.060 * ray + 0.045 * ridge
        g = 0.220 + 0.058 * ray + 0.042 * ridge
        b = 0.095 + 0.028 * ray + 0.020 * ridge
        edge = 1.0 - 0.30 * fl.smoothstep(0.80, 1.0, v)
        r *= edge
        g *= edge
        b *= edge
        if u < 0.04:
            r *= 1.10
            g *= 1.05
        row += bytes((
            max(0, min(255, int(r * 255))),
            max(0, min(255, int(g * 255))),
            max(0, min(255, int(b * 255))),
            255,
        ))
    frows.append(row)

for _ in range(30):
    cx = random.uniform(0, FW)
    cy = random.uniform(0, FH * 0.7)
    rad = random.uniform(2, 9)
    for yy in range(int(cy - rad), int(cy + rad) + 1):
        if 0 <= yy < FH:
            row = frows[yy]
            for xx in range(int(cx - rad), int(cx + rad) + 1):
                if 0 <= xx < FW:
                    dx = (xx - cx) / rad
                    dy = (yy - cy) / rad
                    if dx * dx + dy * dy <= 1:
                        i = xx * 4
                        row[i] = int(row[i] * 0.72)
                        row[i + 1] = int(row[i + 1] * 0.72)
                        row[i + 2] = int(row[i + 2] * 0.72)
fl.write_png(os.path.join(OUT, 'bass-fin.png'), FW, FH, frows)

# ---- eye: gold iris, black pupil, dark rim.  Pole v=1 samples the image
# bottom row, so the bands are reversed before writing.
EW = 256
erows = []
for y in range(EW):
    row = bytearray()
    v = y / (EW - 1)
    for x in range(EW):
        u = x / (EW - 1)
        if v < 0.11:
            c = (0.005, 0.005, 0.004)
        elif v < 0.50:
            streak = 0.5 + 0.5 * math.sin(u * math.tau * 30.0 + math.sin(v * 50) * 1.2)
            ring = math.exp(-((v - 0.29) / 0.11) ** 2)
            base = 0.62 + 0.26 * streak + 0.24 * ring
            c = (base * 0.78, base * 0.50, base * 0.10)
            du = (u - 0.38) / 0.040
            dv = (v - 0.235) / 0.032
            hl = math.exp(-(du * du + dv * dv) * 1.7) * 0.55
            c = (c[0] + hl, c[1] + hl, c[2] + hl * 0.9)
        elif v < 0.58:
            c = (0.030, 0.028, 0.012)
        else:
            c = (0.060, 0.060, 0.030)
        row += bytes((
            int(min(1.0, c[0]) * 255),
            int(min(1.0, c[1]) * 255),
            int(min(1.0, c[2]) * 255),
            255,
        ))
    erows.append(row)
fl.write_png(os.path.join(OUT, 'bass-eye.png'), EW, EW, erows[::-1])

# ---------------------------------------------------------------- scene
bpy.ops.wm.read_factory_settings(use_empty=True)
skin_img = bpy.data.images.load(os.path.join(OUT, 'bass-skin.png'))
normal_img = bpy.data.images.load(os.path.join(OUT, 'bass-normal.png'))
fin_img = bpy.data.images.load(os.path.join(OUT, 'bass-fin.png'))
eye_img = bpy.data.images.load(os.path.join(OUT, 'bass-eye.png'))
normal_img.colorspace_settings.name = 'Non-Color'

skin = fl.skin_material('Skin_Bass', skin_img, normal_img, rough=0.44, coat=0.20,
                        normal_strength=0.55)
fin_mat = fl.fin_material('Fin_Bass', fin_img)
lip_mat = fl.solid_material('Lip_Bass', (0.28, 0.25, 0.16), 0.5)
eye_mat = fl.solid_material('Eye_Sclera_Bass', (0.032, 0.038, 0.026), 0.14)
iris_mat = fl.eye_material('Eye_Iris_Bass', eye_img)
pupil_mat = fl.solid_material('Eye_Pupil_Bass', (0.002, 0.002, 0.002), 0.08)
limbal_mat = fl.solid_material('Eye_Limbal_Bass', (0.018, 0.014, 0.004), 0.38)
mouth_mat = fl.solid_material('Mouth_Bass', (0.030, 0.012, 0.010), 0.55)
gill_mat = fl.solid_material('Gill_Bass', (0.10, 0.10, 0.045), 0.5)

body = fl.build_body('BassBody', P, NOSE_Y, END_Y, STATIONS, SEGS, skin,
                     top_scale=0.96, bottom_scale=1.04, expo=2.25)

# ---------------------------------------------------------------- head
sides = (-1, 1)


def surf(y, a, out=0.0):
    return fl.surface(P, NOSE_Y, END_Y, y, a, 0.96, 1.04, out)


def ribbon(name, pts, width, mat, offset):
    vs = []
    uvs = []
    for i, (y, a) in enumerate(pts):
        p = surf(y, a, offset)
        nxt = surf(*pts[min(len(pts) - 1, i + 1)], offset)
        prv = surf(*pts[max(0, i - 1)], offset)
        tang = (nxt - prv)
        if tang.length < 1e-8:
            tang = (0, 1, 0)
        tang = tang.normalized()
        w, h, zc = fl.profile_value(P, (p.y - NOSE_Y) / (END_Y - NOSE_Y))
        nrm = fl.Vector((p.x, 0.0, p.z - zc))
        if nrm.length < 1e-8:
            nrm = fl.Vector((0, 0, 1))
        nrm = nrm.normalized()
        side = tang.cross(nrm).normalized() * (width * 0.5)
        vs.append(tuple(p + side))
        vs.append(tuple(p - side))
        uvs.append((0.02, 0.02))
        uvs.append((0.02, 0.02))
    faces = []
    for i in range(len(pts) - 1):
        a0 = i * 2
        faces.append((a0, a0 + 1, a0 + 3, a0 + 2))
    fl.make_mesh(name, vs, faces, uvs, mat, smooth=False)


for s in sides:
    side = 0.0 if s > 0 else math.pi
    # Gill cover edge: a raised dark crease with a pale rim behind.
    gpts = []
    for k in range(13):
        q = k / 12
        a = side + s * (0.98 - 1.96 * q)
        y = -0.083 + 0.004 * math.sin(math.pi * q)
        gpts.append((y, a))
    # The gill edge is painted into the skin; only the jaw crease gets
    # geometry, so it reads as a dark line and not a pale wire.
    mpts = []
    for k in range(9):
        q = k / 8
        y = -0.156 + q * 0.045
        a = side + s * (-0.28 + 0.17 * q)
        mpts.append((y, a))
    ribbon('BassJaw' + ('L' if s < 0 else 'R'), mpts, 0.0018, mouth_mat, 0.0006)

# Open mouth: dark cavity in front of the snout, with a pale lower jaw.
fl.add_gape('BassMouth', NOSE_Y + 0.0015, -0.0010, 0.0130, 0.0034, 0.0048, mouth_mat)
fl.add_gape('BassLowerJaw', NOSE_Y + 0.0015, -0.0070, 0.0115, 0.0018, 0.0044, lip_mat)

# Nostrils.
for s in sides:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.0013,
                                        location=(s * 0.0046, NOSE_Y + 0.015, 0.0212))
    ob = bpy.context.object
    ob.name = 'BassNostril' + ('L' if s < 0 else 'R')
    ob.data.materials.append(mouth_mat)

# ---------------------------------------------------------------- eyes
for s in sides:
    # A largemouth eye sits behind the jaw hinge, not on the snout tip.
    t = 0.155
    y = NOSE_Y + t * (END_Y - NOSE_Y)
    w, h, zc = fl.profile_value(P, t)
    cx = s * (w - 0.0020)
    cz = zc + h * 0.34
    tag = 'L' if s < 0 else 'R'
    fl.eye_sphere('BassEye' + tag, (cx, y, cz), 0.0058, s, eye_mat,
                  tilt=0.20, rings=18, segs=36)
    fl.eye_cap('BassLimbal' + tag, (cx, y, cz), 0.0058 * 1.001, s, limbal_mat,
               tilt=0.20, cap_deg=55, rings=4, segs=36)
    fl.eye_cap('BassIris' + tag, (cx, y, cz), 0.0058 * 1.004, s, iris_mat,
               tilt=0.20, cap_deg=50, rings=5, segs=36)
    fl.eye_cap('BassPupil' + tag, (cx, y, cz), 0.0058 * 1.007, s, pupil_mat,
               tilt=0.20, cap_deg=24, rings=4, segs=36)

# ---------------------------------------------------------------- fins
def top_base(y0, y1, count=9, inset=0.0018):
    pts = []
    for i in range(count):
        y = y0 + (y1 - y0) * i / (count - 1)
        pts.append(surf(y, math.pi / 2, -inset))
    return pts


def bottom_base(y0, y1, count=9, inset=0.0018):
    pts = []
    for i in range(count):
        y = y0 + (y1 - y0) * i / (count - 1)
        pts.append(surf(y, -math.pi / 2, -inset))
    return pts


# Spiny dorsal, soft dorsal with a notch between them.
fl.leaf_fin('BassDorsalSpiny', top_base(-0.040, 0.004), (0, 0.16, 1),
            0.023, rays=12, segs=8, mat=fin_mat, scallop=0.010, skew=0.08,
            saw=0.16, thickness=0.0009)
fl.leaf_fin('BassDorsalSoft', top_base(0.007, 0.062), (0, 0.22, 1),
            0.030, rays=14, segs=9, mat=fin_mat, scallop=0.018, skew=0.22,
            thickness=0.0009)
fl.leaf_fin('BassAnal', bottom_base(0.036, 0.080), (0, 0.22, -1),
            0.029, rays=12, segs=9, mat=fin_mat, scallop=0.018, skew=0.20,
            thickness=0.0009)

fl.caudal_fin('BassTail', 0.128, 0.0085, 0.052, 0.055, 0.30, 26, 10, fin_mat,
              thickness=0.0010)

fins = []
for s in sides:
    # Low pectoral fin just behind the gill cover.
    ppts = []
    for k in range(7):
        y = -0.080 + 0.032 * k / 6
        ppts.append(surf(y, -0.18, -0.0015))
    tag = 'PectoralL' if s < 0 else 'PectoralR'
    ob = fl.leaf_fin('BassPectoral' + ('L' if s < 0 else 'R'), ppts,
                     (s * 0.20, 0.86, -0.45), 0.036, rays=14, segs=8, mat=fin_mat,
                     scallop=0.012, thickness=0.0008)
    vg = ob.vertex_groups.new(name=tag)
    vg.add(list(range(len(ob.data.vertices))), 1.0, 'REPLACE')
    root = sum(ppts, fl.Vector((0, 0, 0))) / len(ppts)
    tip = root + fl.Vector((s * 0.20, 0.86, -0.45)).normalized() * 0.032
    fins.append((tag, tuple(root), tuple(tip)))
    # Pelvic fin under the belly.
    vpts = []
    for k in range(7):
        y = -0.052 + 0.017 * k / 6
        vpts.append(surf(y, -1.45 * s if False else (-math.pi / 2 + 0.25), -0.0015))
    # Mirror the base angle for the left side.
    vpts = []
    for k in range(7):
        y = -0.052 + 0.017 * k / 6
        a = -math.pi / 2 + (0.28 if s > 0 else -0.28)
        vpts.append(surf(y, a, -0.0015))
    fl.leaf_fin('BassPelvic' + ('L' if s < 0 else 'R'), vpts,
                (s * 0.20, 0.55, -0.80), 0.022, rays=12, segs=8, mat=fin_mat,
                scallop=0.010, thickness=0.0008)

# ---------------------------------------------------------------- rig
objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
fl.add_rig(objs, body, 'LargemouthBass',
           [-0.16, -0.060, 0.010, 0.070, 0.140],
           [-0.110, -0.025, 0.040, 0.112],
           os.path.join(OUT, 'largemouth-bass.glb'),
           [0.014, 0.040, 0.090, 0.175], width=0.085, frames=48,
           fins=fins)
