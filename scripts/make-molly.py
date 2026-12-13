"""Build a sailfin molly (Poecilia latipinna) for the Everglades pool.

The sailfin molly is native to Florida fresh and brackish water and is common
in the Everglades. It schools in open water and around plant beds. Key shape:
deep, laterally compressed silver body, small head, rows of dark speckles, a
dark spot at the caudal base, and a tall sail-like dorsal fin.

Run: blender.exe --background --python scripts/make-molly.py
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

NOSE_Y = -0.036
END_Y = 0.034
STATIONS = 46
SEGS = 32

# t, half width, half height, centre z. Deep and thin, deepest just behind
# the head. A 7 cm molly is about 3 cm deep and 1.2 cm wide.
P = [
    (0.000, 0.0016, 0.0022, 0.0000),
    (0.020, 0.0028, 0.0042, 0.0005),
    (0.060, 0.0044, 0.0074, 0.0010),
    (0.120, 0.0055, 0.0102, 0.0015),
    (0.200, 0.0062, 0.0122, 0.0014),
    (0.300, 0.0066, 0.0132, 0.0008),
    (0.420, 0.0065, 0.0135, 0.0004),
    (0.540, 0.0060, 0.0127, 0.0000),
    (0.660, 0.0053, 0.0108, -0.0001),
    (0.770, 0.0044, 0.0084, -0.0002),
    (0.870, 0.0034, 0.0060, -0.0001),
    (0.940, 0.0026, 0.0044, 0.0000),
    (1.000, 0.0018, 0.0030, 0.0000),
]


# ---------------------------------------------------------------- skin texture
W, H = 2048, 1024
NSU, NSV = 64, 88


def lerp(a, b, t):
    return a + (b - a) * t


cols = []
for y in range(H):
    row = bytearray()
    v = y / (H - 1)
    for x in range(W):
        u = x / (W - 1)
        b = abs(u - 0.5) * 2.0

        # Reference palette from Florida Museum and Fishes of Texas photos:
        # olive back, bright silver-green flank, near-white belly. Kept a
        # little under the photo albedo so the pool light does not blow it out.
        f1 = fl.smoothstep(0.00, 0.55, b)
        f2 = fl.smoothstep(0.60, 0.97, b)
        r = lerp(lerp(0.210, 0.420, f1), 0.800, f2)
        g = lerp(lerp(0.245, 0.455, f1), 0.795, f2)
        bl = lerp(lerp(0.160, 0.380, f1), 0.730, f2)

        # Cool sheen on the upper flank, the way a molly catches the sky.
        sheen = math.exp(-((b - 0.44) / 0.16) ** 2) * 0.5
        r -= 0.022 * sheen
        g += 0.020 * sheen
        bl += 0.050 * sheen

        # Fine, overlapping scales. Subtle at fish distance, but it keeps the
        # flank from reading as flat silver paint.
        su, sv = u * NSU, v * NSV
        e = min(abs(su + sv - round(su + sv)), abs(su - sv - round(su - sv)))
        plate = fl.smoothstep(0.0, 0.32, e)
        sk = 0.945 + 0.070 * plate
        edge = 0.60 * fl.scale_edge(e, 0.050, 1.2) + 0.40 * fl.scale_edge(e, 0.150)
        shade = sk - 0.16 * edge
        r *= shade
        g *= shade
        bl *= shade

        # Rows of dark speckles along the flank, strongest at mid-body.
        flank = fl.smoothstep(0.16, 0.30, b) * (1.0 - fl.smoothstep(0.86, 0.96, b))
        bodyv = fl.smoothstep(0.12, 0.22, v) * (1.0 - fl.smoothstep(0.88, 0.96, v))
        spots = 0.0
        for rowv in (0.30, 0.42, 0.54, 0.66, 0.78):
            band = math.exp(-((v - rowv) / 0.016) ** 2)
            spots += band * (0.5 + 0.5 * math.sin(u * math.tau * 21.0 + rowv * 45.0))
        spots = max(0.0, spots - 0.66) * 2.0 * flank * bodyv

        # Fine random flecks between the rows.
        h = math.sin(x * 12.9898 + y * 78.233) * 43758.5453
        h -= math.floor(h)
        if 0.25 < v < 0.86 and 0.24 < b < 0.9 and h < 0.05:
            spots += 0.75

        spots = min(1.0, spots)
        r *= 1.0 - spots * 0.46
        g *= 1.0 - spots * 0.42
        bl *= 1.0 - spots * 0.34

        # Blue-green iridescent spots between the dark rows, and a gold
        # sheen on the head and pectoral area (reference: sailfin molly
        # colour notes from Fishes of Texas and STRI).
        glint = 0.0
        for rowv in (0.360, 0.480, 0.600, 0.720):
            glint += math.exp(-((v - rowv) / 0.014) ** 2) * (
                0.5 + 0.5 * math.sin(u * math.tau * 26.0 + 1.3))
        glint = min(1.0, glint) * flank * bodyv
        r -= glint * 0.032
        g += glint * 0.062
        bl += glint * 0.056

        head_gold = (1.0 - fl.smoothstep(0.16, 0.30, v)) * (1.0 - 0.6 * b)
        r += 0.030 * head_gold
        g += 0.026 * head_gold
        bl += 0.006 * head_gold

        # Dark spot at the caudal base, a sailfin molly mark.
        for side_u in (0.25, 0.75):
            du = (u - side_u) / 0.030
            dv = (v - 0.835) / 0.035
            d = math.hypot(du, dv)
            if d < 1.0:
                f = (1.0 - fl.smoothstep(0.45, 1.0, d)) * 0.75
                r = lerp(r, 0.075, f)
                g = lerp(g, 0.075, f)
                bl = lerp(bl, 0.060, f)

        # Eye socket, mouth crease and opercle line.
        for side_u in (0.25, 0.75):
            sgn = -1 if side_u < 0.5 else 1
            du = (u - (side_u + sgn * 0.006)) / 0.030
            dv = (v - 0.108) / 0.032
            d = math.hypot(du, dv)
            if d < 1.35:
                f = 0.50 * fl.smoothstep(1.35, 0.75, d)
                r = lerp(r, 0.04, f)
                g = lerp(g, 0.045, f)
                bl = lerp(bl, 0.035, f)

            if v < 0.035:
                uc = side_u - sgn * 0.030
                du = abs(u - uc) / 0.012
                if du < 1.0:
                    f = 0.70 * (1.0 - fl.smoothstep(0.2, 1.0, du))
                    r = lerp(r, 0.045, f)
                    g = lerp(g, 0.030, f)
                    bl = lerp(bl, 0.022, f)

            if 0.19 < v < 0.27:
                du = abs(u - side_u) / 0.12
                edge_v = 0.225 + 0.010 * math.cos(min(1.0, du) * math.pi)
                d = abs(v - edge_v)
                if d < 0.006:
                    f = 0.30 * (1.0 - fl.smoothstep(0.0, 0.006, d)) * (1.0 - min(1.0, du))
                    r = lerp(r, 0.10, f)
                    g = lerp(g, 0.12, f)
                    bl = lerp(bl, 0.10, f)

        n = math.sin(x * 0.11 + y * 0.07) * math.sin(x * 0.031 - y * 0.09)
        r *= 1.0 + n * 0.012
        g *= 1.0 + n * 0.012
        bl *= 1.0 + n * 0.012

        row += bytes((
            max(0, min(255, int(r * 255))),
            max(0, min(255, int(g * 255))),
            max(0, min(255, int(bl * 255))),
            255,
        ))
    cols.append(row)

fl.write_png(os.path.join(OUT, 'molly-skin.png'), W, H, cols)

# ---- normal map: fine scales, at the full width of the colour map
NW, NH = 2048, 1024
height = [0.0] * (NW * NH)
for y in range(NH):
    v = y / (NH - 1)
    for x in range(NW):
        u = x / (NW - 1)
        su, sv = u * NSU, v * NSV
        e = min(abs(su + sv - round(su + sv)), abs(su - sv - round(su - sv)))
        height[y * NW + x] = fl.smoothstep(0.0, 0.32, e)
nrows = []
for y in range(NH):
    row = bytearray()
    for x in range(NW):
        dx = (height[y * NW + (x - 1) % NW] - height[y * NW + (x + 1) % NW]) * 2.8
        dy = (height[((y - 1) % NH) * NW + x] - height[((y + 1) % NH) * NW + x]) * 1.6
        ln = math.sqrt(dx * dx + dy * dy + 1.0)
        row += bytes((
            int((dx / ln * 0.5 + 0.5) * 255),
            int((dy / ln * 0.5 + 0.5) * 255),
            int((1.0 / ln * 0.5 + 0.5) * 255),
            255,
        ))
    nrows.append(row)
fl.write_png(os.path.join(OUT, 'molly-normal.png'), NW, NH, nrows)

# ---- fin textures. The reference markings differ from fin to fin, so the
# plain membranes, the sail dorsal and the caudal fin get their own maps.
FW = FH = 1024

def write_fin(path, kind):
    rows = []
    for y in range(FH):
        row = bytearray()
        v = y / (FH - 1)
        for x in range(FW):
            u = x / (FW - 1)
            ray = 0.5 + 0.5 * math.cos(u * math.tau * 18.0)
            ridge = ray ** 6
            if kind == 'sail':
                # Sail dorsal: slate blue-grey base, dark reticulate bars low
                # down, a middle row of oval spots, an orange margin and a
                # narrow pale rim (Fishes of Texas / STRI description).
                bar = (0.5 + 0.5 * math.sin(u * math.tau * 6.0 + v * 3.0)) ** 3
                bar *= 1.0 - fl.smoothstep(0.26, 0.60, v)
                r = 0.245 * (1.0 - 0.5 * bar) + 0.024 * ray
                g = 0.300 * (1.0 - 0.5 * bar) + 0.022 * ray
                b = 0.295 * (1.0 - 0.5 * bar) + 0.020 * ray
                for cx in (0.28, 0.46, 0.64, 0.82):
                    d = math.hypot((u - cx) / 0.052, (v - 0.52) / 0.15)
                    if d < 1.0:
                        f = 0.55 * (1.0 - fl.smoothstep(0.45, 1.0, d))
                        r *= 1.0 - f
                        g *= 1.0 - f
                        b *= 1.0 - f
                warm = fl.smoothstep(0.76, 0.91, v)
                r = r * (1.0 - warm) + 0.86 * warm
                g = g * (1.0 - warm) + 0.44 * warm
                b = b * (1.0 - warm) + 0.15 * warm
                pale = fl.smoothstep(0.965, 1.0, v) * 0.38
                r = r * (1.0 - pale) + 0.92 * pale
                g = g * (1.0 - pale) + 0.90 * pale
                b = b * (1.0 - pale) + 0.82 * pale
            elif kind == 'tail':
                # Caudal fin: row spots on the upper half, an orange centre,
                # a dusky black margin and a narrow white rear edge.
                r = 0.360 + 0.090 * ray
                g = 0.365 + 0.085 * ray
                b = 0.300 + 0.070 * ray
                spot = 0.0
                for vr in (0.30, 0.48, 0.66):
                    spot = max(spot, math.exp(-((v - vr) / 0.055) ** 2) * (
                        0.5 + 0.5 * math.cos((u - 0.5) * math.tau * 9.0)))
                spot *= fl.smoothstep(0.46, 0.62, u)
                r *= 1.0 - 0.62 * spot
                g *= 1.0 - 0.60 * spot
                b *= 1.0 - 0.55 * spot
                warm = math.exp(-(((u - 0.48) / 0.18) ** 2 +
                                  ((v - 0.62) / 0.26) ** 2))
                r = r * (1.0 - warm) + 0.86 * warm
                g = g * (1.0 - warm) + 0.46 * warm
                b = b * (1.0 - warm) + 0.16 * warm
                dark = fl.smoothstep(0.80, 0.93, v)
                r *= 1.0 - 0.88 * dark
                g *= 1.0 - 0.88 * dark
                b *= 1.0 - 0.86 * dark
                pale = fl.smoothstep(0.960, 0.995, v) * 0.62
                r = r * (1.0 - pale) + 0.93 * pale
                g = g * (1.0 - pale) + 0.91 * pale
                b = b * (1.0 - pale) + 0.84 * pale
            else:
                # Plain membranes: silver-amber with pale rays.
                r = 0.330 + 0.100 * ray + 0.060 * ridge
                g = 0.350 + 0.090 * ray + 0.050 * ridge
                b = 0.320 + 0.080 * ray + 0.040 * ridge
                edge = 1.0 - 0.22 * fl.smoothstep(0.72, 1.0, v)
                r *= edge
                g *= edge
                b *= edge
            row += bytes((
                max(0, min(255, int(r * 255))),
                max(0, min(255, int(g * 255))),
                max(0, min(255, int(b * 255))),
                255,
            ))
        rows.append(row)
    fl.write_png(os.path.join(OUT, path), FW, FH, rows)


write_fin('molly-fin.png', 'plain')
write_fin('molly-sail.png', 'sail')
write_fin('molly-tail.png', 'tail')

# ---------------------------------------------------------------- scene
bpy.ops.wm.read_factory_settings(use_empty=True)
skin_img = bpy.data.images.load(os.path.join(OUT, 'molly-skin.png'))
normal_img = bpy.data.images.load(os.path.join(OUT, 'molly-normal.png'))
fin_img = bpy.data.images.load(os.path.join(OUT, 'molly-fin.png'))
sail_img = bpy.data.images.load(os.path.join(OUT, 'molly-sail.png'))
tail_img = bpy.data.images.load(os.path.join(OUT, 'molly-tail.png'))
normal_img.colorspace_settings.name = 'Non-Color'

skin = fl.skin_material('Skin_Molly', skin_img, normal_img, rough=0.38, coat=0.26,
                        normal_strength=0.40)
fin_mat = fl.fin_material('Fin_Molly', fin_img)
sail_mat = fl.fin_material('Fin_MollySail', sail_img)
tail_mat = fl.fin_material('Fin_MollyTail', tail_img)
eye_mat = fl.solid_material('Eye_Sclera_Molly', (0.024, 0.027, 0.024), 0.14)
mouth_mat = fl.solid_material('Mouth_Molly', (0.045, 0.024, 0.018), 0.5)

body = fl.build_body('MollyBody', P, NOSE_Y, END_Y, STATIONS, SEGS, skin,
                     top_scale=0.97, bottom_scale=1.03, expo=2.20)

sides = (-1, 1)


def surf(y, a, out=0.0):
    return fl.surface(P, NOSE_Y, END_Y, y, a, 0.97, 1.03, out)


# ---------------------------------------------------------------- head
fl.add_gape('MollyMouth', NOSE_Y + 0.0022, 0.0016, 0.0018, 0.0011, 0.0026, mouth_mat)

for s in sides:
    # A soft gill-cover seam just behind the eye.
    vs = []
    uvs = []
    n = 10
    for i in range(n):
        yy = -0.020 + 0.014 * i / (n - 1)
        a = -0.55 + 1.05 * i / (n - 1)
        p = surf(yy, a, 0.0005)
        vs.append(tuple(p))
        vs.append(tuple(p + fl.Vector((0, 0.0009, 0))))
        uvs.append((0.05, 0.05))
        uvs.append((0.05, 0.05))
    faces = [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(n - 1)]
    # Same material as the mouth: one primitive for the whole head detail.
    fl.make_mesh('MollyGill' + ('L' if s < 0 else 'R'), vs, faces, uvs, mouth_mat,
                 smooth=False)


# ---------------------------------------------------------------- eyes
for s in sides:
    t = 0.112
    y = NOSE_Y + t * (END_Y - NOSE_Y)
    w, h, zc = fl.profile_value(P, t)
    cx = s * (w - 0.0007)
    cz = zc + h * 0.30
    tag = 'L' if s < 0 else 'R'
    # One dark bead with a single catchlight is enough at 7 cm. The four-piece
    # iris assembly cost four draw calls per fish and read as a bright dot.
    fl.eye_sphere('MollyEye' + tag, (cx, y, cz), 0.0023, s, eye_mat,
                  tilt=0.20, rings=16, segs=28)

# ---------------------------------------------------------------- fins
def top_base(y0, y1, count=9, inset=0.0010):
    return [surf(y0 + (y1 - y0) * i / (count - 1), math.pi / 2, -inset)
            for i in range(count)]


def bottom_base(y0, y1, count=9, inset=0.0010):
    return [surf(y0 + (y1 - y0) * i / (count - 1), -math.pi / 2, -inset)
            for i in range(count)]


# Tall sail dorsal, the species' signature. It starts mid-back and flares
# upward and backward.
fl.leaf_fin('MollyDorsal', top_base(-0.009, 0.017), (0, 0.16, 1),
            0.0140, rays=14, segs=9, mat=sail_mat, scallop=0.020,
            curve=0.0020, skew=0.16, thickness=0.0005)

# Broad anal fin below the rear half.
fl.leaf_fin('MollyAnal', bottom_base(0.008, 0.026), (0, 0.20, -1),
            0.0110, rays=10, segs=8, mat=fin_mat, scallop=0.018,
            skew=0.14, thickness=0.0005)

# Rounded fan tail.
fl.caudal_fin('MollyTail', 0.0335, 0.0032, 0.0105, 0.0120, 0.12, 18, 8,
              tail_mat, thickness=0.0005)

for s in sides:
    ppts = []
    for k in range(6):
        y = -0.020 + 0.010 * k / 5
        ppts.append(surf(y, -0.24, -0.0010))
    fl.leaf_fin('MollyPectoral' + ('L' if s < 0 else 'R'), ppts,
                (s * 0.35, 0.90, -0.32), 0.0105, rays=10, segs=7, mat=fin_mat,
                scallop=0.006, skew=0.04, thickness=0.0005)

# ---------------------------------------------------------------- rig
objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
fl.add_rig(objs, body, 'Molly',
           [-0.036, -0.014, 0.008, 0.026, 0.036],
           [-0.024, 0.000, 0.016, 0.030],
           os.path.join(OUT, 'sailfin-molly.glb'),
           [0.018, 0.055, 0.110, 0.200], width=0.028, frames=40)
