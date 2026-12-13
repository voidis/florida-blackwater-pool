"""Build a bluegill (Lepomis macrochirus) from reference anatomy.

References: Georgia Aquarium / FWC photos of live bluegill.
Key shape: deep disc-like body, small upturned mouth, large eye, black
opercular ear flap, blue streak on the cheek, 6-8 faint vertical bars,
long pointed pectoral, slightly forked tail, orange breast.

Run: blender.exe --background --python scripts/make-bluegill.py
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
random.seed(17)

NOSE_Y = -0.0725
END_Y = 0.0725
STATIONS = 54
SEGS = 36

# t, half width, half height, centre z.  Deep and thin, deepest at mid body.
P = [
    (0.000, 0.0020, 0.0035, -0.0004),
    (0.015, 0.0038, 0.0060, -0.0003),
    (0.040, 0.0060, 0.0110, 0.0000),
    (0.080, 0.0085, 0.0175, 0.0002),
    (0.130, 0.0102, 0.0235, 0.0004),
    (0.190, 0.0115, 0.0290, 0.0005),
    (0.260, 0.0122, 0.0330, 0.0005),
    (0.340, 0.0125, 0.0355, 0.0004),
    (0.430, 0.0124, 0.0360, 0.0003),
    (0.520, 0.0118, 0.0335, 0.0002),
    (0.620, 0.0106, 0.0285, 0.0001),
    (0.720, 0.0090, 0.0225, 0.0000),
    (0.820, 0.0068, 0.0160, 0.0000),
    (0.910, 0.0045, 0.0105, 0.0000),
    (1.000, 0.0028, 0.0075, 0.0000),
]


# ---------------------------------------------------------------- textures
W, H = 3072, 2048
NSU, NSV = 36, 60


def lerp(a, b, t):
    return a + (b - a) * t


cols = []
for y in range(H):
    row = bytearray()
    v = y / (H - 1)
    for x in range(W):
        u = x / (W - 1)
        b = abs(u - 0.5) * 2.0

        f1 = fl.smoothstep(0.0, 0.40, b)
        f2 = fl.smoothstep(0.58, 0.96, b)
        # Reference palette from FWC and Florida Museum bluegill photos:
        # dark blue-olive back, teal-olive flank, gold-cream lower body. These
        # are sRGB values, so they stay below the photo albedo to survive the
        # tannin water and the tone map.
        r = lerp(lerp(0.105, 0.300, f1), 0.660, f2)
        g = lerp(lerp(0.150, 0.375, f1), 0.610, f2)
        bl = lerp(lerp(0.095, 0.235, f1), 0.360, f2)

        # Warm orange breast toward the front of the belly.
        warm = 1.0 - fl.smoothstep(0.16, 0.42, v)
        belly_b = fl.smoothstep(0.62, 0.95, b)
        r += belly_b * warm * 0.38
        g += belly_b * warm * 0.15
        bl -= belly_b * warm * 0.05

        # A little blue iridescence on the mid flank. Kept weak: the pool
        # light and the sheen already cool the flank, and too much of this
        # turned the fish silver-blue instead of olive-green.
        blue = math.exp(-((b - 0.44) / 0.15) ** 2) * 0.5
        r -= 0.020 * blue
        g += 0.018 * blue
        bl += 0.042 * blue

        # Vertical bars down the flank. The reference fish has five to nine
        # bars that stop well above the belly, with chainlike breaks on small
        # fish. They must not reach the pale underside.
        bars = 0.0
        for k, bc in enumerate((0.300, 0.370, 0.440, 0.510, 0.580, 0.650, 0.720, 0.790)):
            bw = 0.015 + 0.0035 * math.sin(k * 2.1)
            bars += math.exp(-((v - bc) / bw) ** 2) * (0.72 + 0.28 * math.sin(k * 1.7 + 0.5))
        bars *= fl.smoothstep(0.07, 0.22, b) * (1.0 - fl.smoothstep(0.56, 0.82, b))
        bars *= fl.smoothstep(0.22, 0.28, v) * (1.0 - fl.smoothstep(0.88, 0.96, v))
        # Staggered breaks along each bar.
        bars *= 0.64 + 0.36 * (0.5 + 0.5 * math.sin(b * 19.0 + v * 7.0))
        bars = min(1.0, bars) * 0.78
        # Dark olive bars, not blue-grey: the reference bars are near-black
        # green, and dropping blue furthest had made them look blue-grey.
        r *= 1.0 - bars * 0.95
        g *= 1.0 - bars * 0.90
        bl *= 1.0 - bars * 0.72

        # Large scales: a subtle dark free edge baked into the colour, a
        # bright iridescent lip inside it, then the pale plate.
        su, sv = u * NSU, v * NSV
        e = min(abs(su + sv - round(su + sv)), abs(su - sv - round(su - sv)))
        plate = fl.smoothstep(0.0, 0.30, e)
        headfade = 0.40 + 0.60 * fl.smoothstep(0.03, 0.20, v)
        sk = 0.950 + 0.075 * plate
        edge = 0.60 * fl.scale_edge(e, 0.070, 1.15) + 0.40 * fl.scale_edge(e, 0.200)
        shade = 1.0 + (sk - 1.0) * headfade - 0.20 * edge * headfade
        r *= shade
        g *= shade
        bl *= shade
        rim = math.exp(-((e - 0.130) / 0.045) ** 2) * 0.038 * headfade
        r += rim * 0.7
        g += rim * 0.9
        bl += rim * 0.8

        # Gill cover: brighter cheek, blue streak, black ear flap.
        if v < 0.30:
            cheek = fl.smoothstep(0.30, 0.20, v)
            r += 0.020 * cheek
            g += 0.030 * cheek
            bl += 0.012 * cheek

        n = math.sin(x * 0.13 + y * 0.08) * math.sin(x * 0.037 - y * 0.11)
        r *= 1.0 + n * 0.018
        g *= 1.0 + n * 0.018
        bl *= 1.0 + n * 0.018

        row += bytes((
            max(0, min(255, int(r * 255))),
            max(0, min(255, int(g * 255))),
            max(0, min(255, int(bl * 255))),
            255,
        ))
    cols.append(row)


def stain(px, py, f, rgb):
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
    for oy in range(int(0.055 * H), int(0.14 * H)):
        for ox in range(int((side_u - 0.038) * W), int((side_u + 0.038) * W)):
            du = (ox / W - side_u) / 0.023
            dv = (oy / H - 0.105) / 0.024
            d = math.hypot(du, dv)
            if d < 1.5:
                stain(ox, oy, 0.55 * fl.smoothstep(1.5, 0.9, d), (14, 16, 12))

    # Small mouth line and pale lower lip at the front.
    for oy in range(0, int(0.055 * H)):
        v = oy / H
        uc = side_u + sgn * (-0.018 - 0.008 * fl.smoothstep(0.0, 0.05, v))
        for ox in range(int((uc - 0.012) * W), int((uc + 0.012) * W)):
            du = abs(ox / W - uc) / 0.007
            if du < 1:
                stain(ox, oy, 0.75 * (1 - fl.smoothstep(0.2, 1.0, du)), (10, 8, 6))
        ul = uc + sgn * 0.014
        for ox in range(int((ul - 0.008) * W), int((ul + 0.008) * W)):
            du = abs(ox / W - ul) / 0.005
            if du < 1:
                stain(ox, oy, 0.24 * (1 - fl.smoothstep(0.2, 1.0, du)), (155, 145, 116))

    # Blue streak along the lower cheek / opercle.
    for oy in range(int(0.155 * H), int(0.235 * H)):
        v = oy / H
        for ox in range(int((side_u - 0.16) * W), int((side_u + 0.06) * W)):
            u = ox / W
            du = abs(u - side_u)
            if 0.03 < du < 0.115:
                fade = 1.0 - abs(v - 0.195) / 0.038
                if fade > 0:
                    stain(ox, oy, 0.35 * fade * (1 - (du - 0.03) / 0.10), (8, 62, 74))

    # Opercle crease.
    for oy in range(int(0.24 * H), int(0.32 * H)):
        v = oy / H
        for ox in range(int((side_u - 0.17) * W), int((side_u + 0.17) * W)):
            du = abs(ox / W - side_u)
            edge_v = 0.295 + 0.012 * math.cos(du / 0.17 * math.pi)
            d = abs(v - edge_v)
            if d < 0.007:
                stain(ox, oy, 0.64 * (1 - fl.smoothstep(0.001, 0.007, d)) * (1 - du / 0.17),
                      (10, 14, 9))
            if 0.004 < v - edge_v < 0.011:
                stain(ox, oy, 0.14 * (1 - du / 0.17), (120, 118, 90))

    # The ear flap is a real 3D part (below), not a painted spot. Painting a
    # second oval here made the flap read as a puncture once the body UV was
    # no longer flipped.

fl.write_png(os.path.join(OUT, 'bluegill-skin.png'), W, H, cols)

# ---- normal map
NW, NH = 2048, 1366
height = [0.0] * (NW * NH)
for y in range(NH):
    v = y / (NH - 1)
    for x in range(NW):
        u = x / (NW - 1)
        su, sv = u * NSU, v * NSV
        e = min(abs(su + sv - round(su + sv)), abs(su - sv - round(su - sv)))
        height[y * NW + x] = fl.smoothstep(0.0, 0.30, e)
nrows = []
for y in range(NH):
    row = bytearray()
    for x in range(NW):
        # Weights scale with resolution, so the relief keeps the same slope
        # per millimetre of fish as the old 1536-wide map.
        dx = (height[y * NW + (x - 1) % NW] - height[y * NW + (x + 1) % NW]) * 2.27
        dy = (height[((y - 1) % NH) * NW + x] - height[((y + 1) % NH) * NW + x]) * 1.33
        ln = math.sqrt(dx * dx + dy * dy + 1.0)
        row += bytes((
            int((dx / ln * 0.5 + 0.5) * 255),
            int((dy / ln * 0.5 + 0.5) * 255),
            int((1.0 / ln * 0.5 + 0.5) * 255),
            255,
        ))
    nrows.append(row)
fl.write_png(os.path.join(OUT, 'bluegill-normal.png'), NW, NH, nrows)

# ---- fins: olive amber rays with a dusky margin
FW = FH = 1024
frows = []
for y in range(FH):
    row = bytearray()
    v = y / (FH - 1)
    for x in range(FW):
        u = x / (FW - 1)
        ray = 0.5 + 0.5 * math.cos(u * math.tau * 20.0)
        ridge = ray ** 7
        # Sunlit olive-amber membrane. The old values (0.175/0.155/0.070)
        # rendered as a flat black paddle in the tannin water; the rays and
        # the warm base keep the fin readable as a fin.
        r = 0.300 + 0.110 * ray + 0.080 * ridge
        g = 0.255 + 0.095 * ray + 0.060 * ridge
        b = 0.115 + 0.045 * ray + 0.025 * ridge
        edge = 1.0 - 0.34 * fl.smoothstep(0.78, 1.0, v)
        r *= edge
        g *= edge
        b *= edge
        if v < 0.06:
            r *= 1.20
            g *= 1.15
        row += bytes((
            max(0, min(255, int(r * 255))),
            max(0, min(255, int(g * 255))),
            max(0, min(255, int(b * 255))),
            255,
        ))
    frows.append(row)
for _ in range(34):
    cx = random.uniform(0, FW)
    cy = random.uniform(0, FH * 0.7)
    rad = random.uniform(2, 10)
    for yy in range(int(cy - rad), int(cy + rad) + 1):
        if 0 <= yy < FH:
            row = frows[yy]
            for xx in range(int(cx - rad), int(cx + rad) + 1):
                if 0 <= xx < FW:
                    dx = (xx - cx) / rad
                    dy = (yy - cy) / rad
                    if dx * dx + dy * dy <= 1:
                        i = xx * 4
                        row[i] = int(row[i] * 0.68)
                        row[i + 1] = int(row[i + 1] * 0.70)
                        row[i + 2] = int(row[i + 2] * 0.72)
fl.write_png(os.path.join(OUT, 'bluegill-fin.png'), FW, FH, frows)

# The soft dorsal carries the bluegill's black blotch at the rear base of
# the fin (reference: FWC bluegill page). Bake it into a second map so the
# other fins keep clean, evenly lit rays.
drows = []
for y in range(FH):
    row = bytearray(frows[y])
    v = y / (FH - 1)
    for x in range(FW):
        u = x / (FW - 1)
        d = math.hypot((u - 0.865) / 0.135, (v - 0.10) / 0.17)
        if d < 1.0:
            f = 0.88 * (1.0 - fl.smoothstep(0.35, 1.0, d))
            i = x * 4
            row[i] = int(row[i] * (1 - f) + 9 * f)
            row[i + 1] = int(row[i + 1] * (1 - f) + 10 * f)
            row[i + 2] = int(row[i + 2] * (1 - f) + 7 * f)
    drows.append(row)
fl.write_png(os.path.join(OUT, 'bluegill-dorsal.png'), FW, FH, drows)

# ---- eye: big black pupil, amber iris, dark rim; reversed for pole v=1
EW = 256
erows = []
for y in range(EW):
    row = bytearray()
    v = y / (EW - 1)
    for x in range(EW):
        u = x / (EW - 1)
        if v < 0.14:
            c = (0.004, 0.004, 0.003)
        elif v < 0.50:
            streak = 0.5 + 0.5 * math.sin(u * math.tau * 34.0 + math.sin(v * 44) * 1.4)
            ring = math.exp(-((v - 0.33) / 0.09) ** 2)
            base = 0.50 + 0.24 * streak + 0.26 * ring
            c = (base * 0.80, base * 0.55, base * 0.14)
            du = (u - 0.40) / 0.040
            dv = (v - 0.245) / 0.030
            hl = math.exp(-(du * du + dv * dv) * 1.6) * 0.6
            c = (c[0] + hl, c[1] + hl, c[2] + hl * 0.85)
        elif v < 0.57:
            c = (0.020, 0.020, 0.010)
        else:
            c = (0.045, 0.055, 0.040)
        row += bytes((
            int(min(1.0, c[0]) * 255),
            int(min(1.0, c[1]) * 255),
            int(min(1.0, c[2]) * 255),
            255,
        ))
    erows.append(row)
fl.write_png(os.path.join(OUT, 'bluegill-eye.png'), EW, EW, erows[::-1])

# ---------------------------------------------------------------- scene
bpy.ops.wm.read_factory_settings(use_empty=True)
skin_img = bpy.data.images.load(os.path.join(OUT, 'bluegill-skin.png'))
normal_img = bpy.data.images.load(os.path.join(OUT, 'bluegill-normal.png'))
fin_img = bpy.data.images.load(os.path.join(OUT, 'bluegill-fin.png'))
dorsal_img = bpy.data.images.load(os.path.join(OUT, 'bluegill-dorsal.png'))
eye_img = bpy.data.images.load(os.path.join(OUT, 'bluegill-eye.png'))
normal_img.colorspace_settings.name = 'Non-Color'

skin = fl.skin_material('Skin_Bluegill', skin_img, normal_img, rough=0.42, coat=0.22,
                        normal_strength=0.50)
fin_mat = fl.fin_material('Fin_Bluegill', fin_img)
dorsal_mat = fl.fin_material('Fin_BluegillDorsal', dorsal_img)
lip_mat = fl.solid_material('Lip_Bluegill', (0.30, 0.28, 0.20), 0.5)
eye_mat = fl.solid_material('Eye_Sclera_Bluegill', (0.030, 0.036, 0.024), 0.14)
iris_mat = fl.eye_material('Eye_Iris_Bluegill', eye_img)
pupil_mat = fl.solid_material('Eye_Pupil_Bluegill', (0.002, 0.002, 0.002), 0.08)
limbal_mat = fl.solid_material('Eye_Limbal_Bluegill', (0.016, 0.013, 0.004), 0.38)
mouth_mat = fl.solid_material('Mouth_Bluegill', (0.035, 0.014, 0.012), 0.5)
gill_mat = fl.solid_material('Gill_Bluegill', (0.06, 0.08, 0.05), 0.5)
flap_mat = fl.solid_material('EarFlap_Bluegill', (0.008, 0.009, 0.006), 0.35)
flap_rim = fl.solid_material('EarFlapRim_Bluegill', (0.20, 0.18, 0.12), 0.5)

body = fl.build_body('BluegillBody', P, NOSE_Y, END_Y, STATIONS, SEGS, skin,
                     top_scale=0.97, bottom_scale=1.03, expo=2.30)

sides = (-1, 1)

# ---------------------------------------------------------------- head
def surf(y, a, out=0.0):
    return fl.surface(P, NOSE_Y, END_Y, y, a, 0.97, 1.03, out)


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
    # Black ear flap at the rear of the gill cover, with a thin pale rear
    # margin. Keep it low, level with the eye, so it cannot read as an eye.
    ey = -0.0302
    ea = side + s * 0.30
    ep = surf(ey, ea, 0.0)
    # The pale margin must be larger than the black flap and sit behind it,
    # or the black hides the rim completely (that was the old order).
    # Rear margin only: a slightly larger rim shifted back, so the pale edge
    # peeks out behind the black flap instead of ringing it like a hole.
    for tag, mat, sx, sy, sz, dy, dx in (
        ('Rim', flap_rim, 0.0005, 0.0060, 0.0043, 0.0032, 0.0002),
        ('Black', flap_mat, 0.0016, 0.0058, 0.0042, 0.0, 0.0009),
    ):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14, radius=1.0,
                                            location=(ep.x + s * dx, ey + dy, ep.z))
        ob = bpy.context.object
        ob.name = 'BluegillEar' + tag + ('L' if s < 0 else 'R')
        ob.scale = (sx, sy, sz)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        ob.data.materials.append(mat)
        for p in ob.data.polygons:
            p.use_smooth = True

# Tiny open mouth and pale lower lip.
fl.add_gape('BluegillMouth', NOSE_Y + 0.0020, 0.0010, 0.0032, 0.0022, 0.0045, mouth_mat)

# Nostrils.
for s in sides:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=0.0008,
                                        location=(s * 0.0024, NOSE_Y + 0.0085, 0.0128))
    ob = bpy.context.object
    ob.name = 'BluegillNostril' + ('L' if s < 0 else 'R')
    ob.data.materials.append(mouth_mat)

# ---------------------------------------------------------------- eyes
for s in sides:
    # Slightly behind the gape, with a larger eye than a bass of the same
    # length: the bluegill's eye is a big part of its look.
    t = 0.125
    y = NOSE_Y + t * (END_Y - NOSE_Y)
    w, h, zc = fl.profile_value(P, t)
    cx = s * (w - 0.0014)
    cz = zc + h * 0.33
    tag = 'L' if s < 0 else 'R'
    fl.eye_sphere('BluegillEye' + tag, (cx, y, cz), 0.0046, s, eye_mat,
                  tilt=0.18, rings=18, segs=34)
    fl.eye_cap('BluegillLimbal' + tag, (cx, y, cz), 0.0046 * 1.001, s, limbal_mat,
               tilt=0.18, cap_deg=51, rings=4, segs=34)
    fl.eye_cap('BluegillIris' + tag, (cx, y, cz), 0.0046 * 1.004, s, iris_mat,
               tilt=0.18, cap_deg=47, rings=5, segs=34)
    fl.eye_cap('BluegillPupil' + tag, (cx, y, cz), 0.0046 * 1.007, s, pupil_mat,
               tilt=0.18, cap_deg=27, rings=4, segs=34)

# ---------------------------------------------------------------- fins
def top_base(y0, y1, count=9, inset=0.0012):
    return [surf(y0 + (y1 - y0) * i / (count - 1), math.pi / 2, -inset)
            for i in range(count)]


def bottom_base(y0, y1, count=9, inset=0.0012):
    return [surf(y0 + (y1 - y0) * i / (count - 1), -math.pi / 2, -inset)
            for i in range(count)]


fl.leaf_fin('BluegillDorsalSpiny', top_base(-0.024, 0.012), (0, 0.14, 1),
            0.019, rays=11, segs=8, mat=fin_mat, scallop=0.008, skew=0.05,
            saw=0.16, thickness=0.0006)
fl.leaf_fin('BluegillDorsalSoft', top_base(0.013, 0.048), (0, 0.20, 1),
            0.020, rays=11, segs=8, mat=dorsal_mat, scallop=0.012, skew=0.20,
            thickness=0.0006)
fl.leaf_fin('BluegillAnal', bottom_base(0.013, 0.043), (0, 0.20, -1),
            0.019, rays=10, segs=8, mat=fin_mat, scallop=0.014, skew=0.18,
            thickness=0.0006)
fl.caudal_fin('BluegillTail', 0.0710, 0.0056, 0.0285, 0.032, 0.20, 20, 9, fin_mat,
              thickness=0.0007)

fins = []
for s in sides:
    ppts = []
    for k in range(6):
        y = -0.043 + 0.024 * k / 5
        ppts.append(surf(y, -0.22, -0.0010))
    tag = 'PectoralL' if s < 0 else 'PectoralR'
    ob = fl.leaf_fin('BluegillPectoral' + ('L' if s < 0 else 'R'), ppts,
                     (s * 0.18, 0.92, -0.35), 0.036, rays=12, segs=8, mat=fin_mat,
                     scallop=0.006, skew=0.03, thickness=0.0005)
    vg = ob.vertex_groups.new(name=tag)
    vg.add(list(range(len(ob.data.vertices))), 1.0, 'REPLACE')
    root = sum(ppts, fl.Vector((0, 0, 0))) / len(ppts)
    tip = root + fl.Vector((s * 0.18, 0.92, -0.35)).normalized() * 0.032
    fins.append((tag, tuple(root), tuple(tip)))
    vpts = []
    for k in range(5):
        y = -0.024 + 0.012 * k / 4
        a = -math.pi / 2 + (0.30 if s > 0 else -0.30)
        vpts.append(surf(y, a, -0.0010))
    fl.leaf_fin('BluegillPelvic' + ('L' if s < 0 else 'R'), vpts,
                (s * 0.22, 0.55, -0.80), 0.017, rays=10, segs=7, mat=fin_mat,
                scallop=0.006, skew=0.05, thickness=0.0005)

# ---------------------------------------------------------------- rig
objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
fl.add_rig(objs, body, 'Bluegill',
           [-0.0725, -0.032, 0.004, 0.040, 0.074],
           [-0.052, -0.014, 0.022, 0.058],
           os.path.join(OUT, 'bluegill.glb'),
           [0.016, 0.050, 0.105, 0.200], width=0.052, frames=48,
           fins=fins)
