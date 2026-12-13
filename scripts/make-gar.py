"""Build a Florida gar (Lepisosteus platyrhincus) and export it as GLB.

Reference anatomy (Florida Museum, FWC, Wikimedia photos):
  - slender, almost cylindrical body, depth about 1/9 of total length
  - broad, flattened snout shorter than 75% of the head, one row of teeth
  - small eye set far forward, high on the head
  - single dorsal fin directly above the anal fin, both far back near the tail
  - low pectoral fins just behind the gill cover, pelvics at mid belly
  - rounded paddle caudal fin, never forked
  - ganoid diamond scales, olive-brown back, cream belly, round dark spots
    on the head, body and every fin

Run headless:
  blender.exe --background --python scripts/make-gar.py

The fish is built with its nose toward -Y and its back toward +Z. The glTF
exporter turns that into nose +Z and up +Y, which is what src/fish.js expects.
"""

import bpy
import math
import os
import random
import struct
import sys
import zlib
from mathutils import Vector

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import fishlib as fl

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', 'public', 'models'))
TEX = os.path.join(OUT, 'florida-gar-spots.png')
FIN_TEX = os.path.join(OUT, 'florida-gar-fin.png')
EYE_TEX = os.path.join(OUT, 'florida-gar-eye.png')
NORMAL_TEX = os.path.join(OUT, 'florida-gar-normal.png')
os.makedirs(OUT, exist_ok=True)

L = 0.55           # total length in metres
NOSE_Y = -L / 2
BODY_END_Y = 0.245
random.seed(11)


def clamp01(x):
    return 0.0 if x < 0 else 1.0 if x > 1 else x


def smoothstep(a, b, x):
    t = clamp01((x - a) / (b - a))
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- textures
def write_png(path, w, h, rows):
    raw = b''.join(b'\x00' + bytes(row) for row in rows)

    def chunk(tag, data):
        return (
            struct.pack('>I', len(data))
            + tag
            + data
            + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9))
    png += chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)


# ---- body colour: ganoid scale lattice, mottling, round spots, soft belly
W, H = 4096, 2048
NSU, NSV = 24, 62          # scales around the body, scales along the body
# Reference palette from FWC and Florida Museum Florida gar photos: olive
# brown back, olive-gold flank, cream-yellow belly. The pool light lifts
# these, so the albedo stays a little under the photo values.
COLS = []
BACK = (0.175, 0.180, 0.088)
FLANK = (0.255, 0.245, 0.118)
BELLY = (0.660, 0.610, 0.440)

for y in range(H):
    row = bytearray()
    v = y / (H - 1)
    for x in range(W):
        u = x / (W - 1)
        # u = 0.5 is the spine, 0 and 1 meet on the belly. b: 0 back, 1 belly.
        b = min(1.0, abs(u - 0.5) * 2.0)

        f = smoothstep(0.02, 0.46, b)
        g = smoothstep(0.74, 1.0, b)
        r = BACK[0] + (FLANK[0] - BACK[0]) * f + (BELLY[0] - FLANK[0]) * g
        gg = BACK[1] + (FLANK[1] - BACK[1]) * f + (BELLY[1] - FLANK[1]) * g
        bb = BACK[2] + (FLANK[2] - BACK[2]) * f + (BELLY[2] - FLANK[2]) * g

        # Broad olive mottling, then faint warm patches.
        n = (
            math.sin(x * 0.0071 + y * 0.011) * math.sin(x * 0.0023 - y * 0.006)
            + 0.5 * math.sin(x * 0.021 + y * 0.017 + 1.7)
        )
        m = 1.0 + n * 0.095
        r *= m
        gg *= m
        bb *= m * 0.97

        # Ganoid plates: diamond lattice with a raised, brighter centre and a
        # dark groove. e is 0 on the groove and 0.5 at the plate centre.
        su = u * NSU
        sv = v * NSV
        f1 = su + sv
        f2 = su - sv
        e = min(abs(f1 - round(f1)), abs(f2 - round(f2)))
        plate = smoothstep(0.0, 0.17, e)
        # The snout has no big ganoid plates. Fading the lattice over the head
        # stops the long snout reading as a woven basket while the flank keeps
        # its armour.
        headfade = smoothstep(0.02, 0.17, v)
        k = 1.0 + (0.17 * plate - 0.13) * (0.30 + 0.70 * headfade)
        # Baked dark groove along the free edge of each ganoid plate. This is
        # the seam that makes the armour read in the reference photos; a
        # smooth gradient turned the flank into painted leather up close.
        edge = 0.70 * fl.scale_edge(e, 0.048, 1.2) + 0.30 * fl.scale_edge(e, 0.130)
        k -= 0.22 * edge * (0.35 + 0.65 * headfade)
        # Thin, slightly cool edge where the next plate overlaps.
        rim = math.exp(-((e - 0.075) / 0.030) ** 2) * 0.034 * (0.25 + 0.75 * headfade)
        r *= k + rim * 0.55
        gg *= k + rim * 0.72
        bb *= k + rim * 0.50
        # Fine growth rings inside each plate.
        rings = 0.5 + 0.5 * math.sin((e * 19.0 + plate * 1.3) * math.tau)
        r *= 1.0 + rings * 0.025
        gg *= 1.0 + rings * 0.025

        # A soft dark lateral-line shadow just above mid flank.
        lat = math.exp(-((b - 0.36) / 0.045) ** 2) * (0.5 + 0.5 * math.sin(v * 120))
        r *= 1.0 - lat * 0.055
        gg *= 1.0 - lat * 0.055
        bb *= 1.0 - lat * 0.045

        row += bytes((
            max(0, min(255, int(r * 255))),
            max(0, min(255, int(gg * 255))),
            max(0, min(255, int(bb * 255))),
            255,
        ))
    COLS.append(row)

# Irregular round dark spots. Dense on the back and head, sparse on the belly.
for _ in range(720):
    cx = random.uniform(0, W)
    cy = random.uniform(0, H)
    u = cx / W
    b = abs(u - 0.5) * 2
    if b > 0.66 and random.random() < 0.8:
        continue
    if b > 0.85:
        continue
    # Reference spots are distinct round marks about 5-10 mm across, not
    # pinprick flecks: at 4 px/mm these radii give 1.8-8 mm marks.
    rad = random.uniform(7.0, 24.0)
    if random.random() < 0.18:
        rad *= 1.45
    wob = random.uniform(0, 6.28)
    strength = random.uniform(0.62, 0.95) * (1.0 - smoothstep(0.55, 0.95, b) * 0.65)
    for yy in range(int(cy - rad * 1.5), int(cy + rad * 1.5) + 1):
        if yy < 0 or yy >= H:
            continue
        row = COLS[yy]
        dy = (yy - cy) / rad
        for xx in range(int(cx - rad * 1.5), int(cx + rad * 1.5) + 1):
            if xx < 0 or xx >= W:
                continue
            dx = (xx - cx) / rad
            ang = math.atan2(dy, dx)
            rr = 1.0 + 0.10 * math.sin(ang * 3 + wob) + 0.05 * math.sin(ang * 5 - wob)
            d = math.hypot(dx, dy) / rr
            if d >= 1.0:
                continue
            fall = 1.0 - smoothstep(0.55, 1.0, d)
            f = strength * fall
            i = xx * 4
            row[i] = int(row[i] * (1 - f) + 13 * f)
            row[i + 1] = int(row[i + 1] * (1 - f) + 14 * f)
            row[i + 2] = int(row[i + 2] * (1 - f) + 8 * f)

# Broad, soft dark patches over the back, as in the reference photos.
for _ in range(120):
    cx = random.uniform(0, W)
    cy = random.uniform(0, H)
    b = abs(cx / W - 0.5) * 2
    if b > 0.55:
        continue
    rx = random.uniform(14, 58)
    ry = rx * random.uniform(0.4, 1.2)
    f0 = random.uniform(0.14, 0.30)
    for yy in range(int(cy - ry), int(cy + ry) + 1):
        if yy < 0 or yy >= H:
            continue
        row = COLS[yy]
        dy = (yy - cy) / ry
        for xx in range(int(cx - rx), int(cx + rx) + 1):
            if xx < 0 or xx >= W:
                continue
            dx = (xx - cx) / rx
            d = math.hypot(dx, dy)
            if d >= 1.0:
                continue
            f = f0 * (1.0 - smoothstep(0.35, 1.0, d))
            i = xx * 4
            row[i] = int(row[i] * (1 - f) + 15 * f)
            row[i + 1] = int(row[i + 1] * (1 - f) + 17 * f)
            row[i + 2] = int(row[i + 2] * (1 - f) + 9 * f)

# ---- painted anatomy: eye sockets, jaw line, lower lip and gill cover edge
# These are drawn into the colour map so they read at tank distance, where a
# millimetre-wide ribbon of geometry disappears.
def darken_px(px, py, f, col=(14, 12, 7)):
    if px < 0 or px >= W or py < 0 or py >= H:
        return
    f = clamp01(f)
    row = COLS[py]
    i = px * 4
    row[i] = int(row[i] * (1 - f) + col[0] * f)
    row[i + 1] = int(row[i + 1] * (1 - f) + col[1] * f)
    row[i + 2] = int(row[i + 2] * (1 - f) + col[2] * f)


# Pale cheek and opercle plate, so the head separates from the dark water.
for oy in range(int(0.145 * H), int(0.320 * H)):
    v = oy / H
    for side_u in (0.25, 0.75):
        for ox in range(int((side_u - 0.135) * W), int((side_u + 0.135) * W)):
            du = abs(ox / W - side_u)
            if du < 0.135:
                # A cream opercle plate. Without this broad pale field the
                # head, gill slit and mouth all sat in the same dark olive.
                f = 0.44 * (1.0 - smoothstep(0.03, 0.135, du))
                f *= smoothstep(0.145, 0.185, v) * (1.0 - smoothstep(0.302, 0.313, v))
                row = COLS[oy]
                i = ox * 4
                row[i] = min(255, int(row[i] * (1 - f) + 190 * f))
                row[i + 1] = min(255, int(row[i + 1] * (1 - f) + 176 * f))
                row[i + 2] = min(255, int(row[i + 2] * (1 - f) + 130 * f))

for _ in range(46):
    vv = random.uniform(0.025, 0.275)
    bb = random.uniform(0.10, 0.80)
    side = 1 if random.random() < 0.5 else -1
    uc = 0.5 + side * bb * 0.5
    ru = random.uniform(0.003, 0.010)
    rv = random.uniform(0.004, 0.012)
    for oy in range(int((vv - rv) * H), int((vv + rv) * H) + 1):
        if oy < 0 or oy >= H:
            continue
        row = COLS[oy]
        for ox in range(int((uc - ru) * W), int((uc + ru) * W) + 1):
            if ox < 0 or ox >= W:
                continue
            dx = (ox / W - uc) / ru
            dy = (oy / H - vv) / rv
            if dx * dx + dy * dy < 1.0:
                darken_px(ox, oy, 0.30, (34, 32, 16))

for side_u in (0.25, 0.75):
    # Rounded eye socket, with a darker lid ring around the eyeball.
    for oy in range(int(0.165 * H), int(0.245 * H)):
        for ox in range(int((side_u - 0.034) * W), int((side_u + 0.034) * W)):
            du = (ox / W - side_u) / 0.017
            dv = (oy / H - 0.205) / 0.018
            d = math.hypot(du, dv)
            if d < 1.4:
                f = 0.55 * smoothstep(1.4, 0.85, d)
                darken_px(ox, oy, f, (16, 14, 7))
    # Dark oblique postorbital bar. Florida gar photos show a dark streak
    # that runs back and down from the top of the eye toward the gill cover.
    for oy in range(int(0.185 * H), int(0.252 * H)):
        v = oy / H
        for ox in range(int((side_u - 0.06) * W), int((side_u + 0.06) * W)):
            uu = ox / W
            c = side_u + (0.010 + 0.60 * (v - 0.205) if side_u < 0.5
                          else -(0.010 + 0.60 * (v - 0.205)))
            d = abs(uu - c)
            if d < 0.010:
                f = (0.38 * (1.0 - smoothstep(0.002, 0.010, d))
                     * smoothstep(0.185, 0.200, v)
                     * (1.0 - smoothstep(0.238, 0.252, v)))
                darken_px(ox, oy, f, (16, 15, 8))

    # Jaw line: a dark crease that curves down toward the jaw corner.
    for oy in range(int(0.012 * H), int(0.172 * H)):
        v = oy / H
        drop = 0.011 * smoothstep(0.02, 0.17, v)
        uc = side_u + (-drop if side_u < 0.5 else drop)
        for ox in range(int((uc - 0.011) * W), int((uc + 0.011) * W)):
            du = abs(ox / W - uc) / 0.0085
            if du < 1.0:
                darken_px(ox, oy, 0.86 * (1.0 - smoothstep(0.30, 1.0, du)), (10, 9, 5))
        # Pale lower lip just under the crease.
        ul = uc + (-0.020 if side_u < 0.5 else 0.020)
        for ox in range(int((ul - 0.009) * W), int((ul + 0.009) * W)):
            du = abs(ox / W - ul) / 0.0075
            if du < 1.0:
                f = 0.52 * (1.0 - smoothstep(0.3, 1.0, du))
                if 0 <= ox < W:
                    row = COLS[oy]
                    i = ox * 4
                    row[i] = int(row[i] * (1 - f) + 154 * f)
                    row[i + 1] = int(row[i + 1] * (1 - f) + 139 * f)
                    row[i + 2] = int(row[i + 2] * (1 - f) + 100 * f)

    # Opercle edge: a soft vertical crease, shaded behind it.
    for oy in range(int(0.255 * H), int(0.335 * H)):
        v = oy / H
        for ox in range(int((side_u - 0.115) * W), int((side_u + 0.115) * W)):
            du = abs(ox / W - side_u)
            edge_v = 0.290 + 0.010 * math.cos(du / 0.115 * math.pi)
            d = abs(v - edge_v)
            if d < 0.014:
                darken_px(ox, oy, 0.96 * (1.0 - smoothstep(0.001, 0.014, d)) * (1.0 - du / 0.115), (8, 7, 3))
            # Pale edge behind the opercle, the way a real gill cover catches
            # light. It must be brighter than the cheek, or the dark crease
            # reads as a soft shadow instead of a gill opening.
            if 0.007 < v - edge_v < 0.013:
                f = 0.55 * (1.0 - du / 0.115)
                if 0 <= ox < W and 0 <= oy < H:
                    row = COLS[oy]
                    i = ox * 4
                    row[i] = min(255, int(row[i] * (1 - f) + 220 * f))
                    row[i + 1] = min(255, int(row[i + 1] * (1 - f) + 207 * f))
                    row[i + 2] = min(255, int(row[i + 2] * (1 - f) + 164 * f))
        if 0.29 < v < 0.33:
            for ox in range(int((side_u - 0.105) * W), int((side_u + 0.105) * W)):
                du = abs(ox / W - side_u)
                if du < 0.105:
                    darken_px(ox, oy, 0.10 * (1.0 - smoothstep(0.02, 0.105, du)), (20, 18, 10))

# A few pale scale clusters on the upper flank, where the light catches.
for _ in range(120):
    cx = random.uniform(0, W)
    cy = random.uniform(0, H)
    b = abs(cx / W - 0.5) * 2
    if b > 0.5 or random.random() < 0.4:
        continue
    rad = random.uniform(1.5, 4.0)
    for yy in range(int(cy - rad), int(cy + rad) + 1):
        if 0 <= yy < H:
            row = COLS[yy]
            for xx in range(int(cx - rad), int(cx + rad) + 1):
                if 0 <= xx < W:
                    dx = (xx - cx) / rad
                    dy = (yy - cy) / rad
                    if dx * dx + dy * dy <= 1:
                        i = xx * 4
                        row[i] = min(255, int(row[i] * 1.16 + 8))
                        row[i + 1] = min(255, int(row[i + 1] * 1.14 + 7))
                        row[i + 2] = min(255, int(row[i + 2] * 1.10 + 4))

write_png(TEX, W, H, COLS)

# ---- ganoid relief normal map
NW, NH = 2048, 2048
height = [0.0] * (NW * NH)
for y in range(NH):
    v = y / (NH - 1)
    for x in range(NW):
        u = x / (NW - 1)
        su = u * NSU
        sv = v * NSV
        f1 = su + sv
        f2 = su - sv
        e = min(abs(f1 - round(f1)), abs(f2 - round(f2)))
        height[y * NW + x] = smoothstep(0.0, 0.16, e)
normal_rows = []
for y in range(NH):
    row = bytearray()
    for x in range(NW):
        # The texture is stretched along the body, so the v gradient is
        # weighted less to keep the scales looking square on the fish.
        hl = height[y * NW + (x - 2) % NW]
        hr = height[y * NW + (x + 2) % NW]
        hd = height[((y - 1) % NH) * NW + x]
        hu = height[((y + 1) % NH) * NW + x]
        dx = (hl - hr) * 1.45
        dy = (hd - hu) * 0.7
        ln = math.sqrt(dx * dx + dy * dy + 1.0)
        row += bytes((
            int((dx / ln * 0.5 + 0.5) * 255),
            int((dy / ln * 0.5 + 0.5) * 255),
            int((1.0 / ln * 0.5 + 0.5) * 255),
            255,
        ))
    normal_rows.append(row)
write_png(NORMAL_TEX, NW, NH, normal_rows)

# ---- fin membrane: dark olive with ray ridges, spots and a darker edge
FW, FH = 1024, 1024
fin_rows = []
for y in range(FH):
    row = bytearray()
    v = y / (FH - 1)
    for x in range(FW):
        u = x / (FW - 1)
        ray = 0.5 + 0.5 * math.cos(u * math.tau * 24.0)
        ridge = ray ** 8
        r = 0.105 + 0.016 * ray
        g = 0.115 + 0.018 * ray
        b = 0.058 + 0.010 * ray
        # Fine, semi-translucent ray lines.
        r += 0.020 * ridge
        g += 0.021 * ridge
        b += 0.012 * ridge
        # Darker trailing edge and a hint of amber at the leading edge.
        edge = 1.0 - 0.18 * smoothstep(0.82, 1.0, v)
        r *= edge
        g *= edge
        b *= edge
        if u < 0.035:
            r *= 1.25
            g *= 1.05
            b *= 0.8
        # Soft dark pigment between rays.
        r *= 1.0 - 0.10 * (1.0 - ray)
        g *= 1.0 - 0.10 * (1.0 - ray)
        row += bytes((
            max(0, min(255, int(r * 255))),
            max(0, min(255, int(g * 255))),
            max(0, min(255, int(b * 255))),
            255,
        ))
    fin_rows.append(row)

for _ in range(26):
    cx = random.uniform(0, FW)
    cy = random.uniform(0, FH)
    rx = random.uniform(2.5, 9)
    ry = rx * random.uniform(0.7, 1.4)
    ang0 = random.uniform(0, 6.28)
    for yy in range(int(cy - ry * 1.4), int(cy + ry * 1.4) + 1):
        if yy < 0 or yy >= FH:
            continue
        row = fin_rows[yy]
        dy = (yy - cy) / ry
        for xx in range(int(cx - rx * 1.4), int(cx + rx * 1.4) + 1):
            if xx < 0 or xx >= FW:
                continue
            dx = (xx - cx) / rx
            ang = math.atan2(dy, dx)
            rr = 1.0 + 0.25 * math.sin(ang * 3 + ang0)
            d = math.hypot(dx, dy) / rr
            if d >= 1.0:
                continue
            f = 0.45 * (1.0 - smoothstep(0.5, 1.0, d))
            i = xx * 4
            row[i] = int(row[i] * (1 - f) + 15 * f)
            row[i + 1] = int(row[i + 1] * (1 - f) + 17 * f)
            row[i + 2] = int(row[i + 2] * (1 - f) + 9 * f)

write_png(FIN_TEX, FW, FH, fin_rows)

# ---- eye: black pupil at the pole (v = 1 / top row), amber iris, dark rim
EW = 256
eye_rows = []
for y in range(EW):
    row = bytearray()
    v = y / (EW - 1)
    for x in range(EW):
        u = x / (EW - 1)
        if v < 0.10:
            col = (0.004, 0.004, 0.003)
        elif v < 0.55:
            streak = 0.5 + 0.5 * math.sin(u * math.tau * 26.0 + math.sin(v * 44) * 1.2)
            ring = math.exp(-((v - 0.30) / 0.12) ** 2)
            base = 0.66 + 0.28 * streak + 0.22 * ring
            # Pale yellow to mustard iris, as in the gar reference photos.
            col = (base * 0.88, base * 0.68, base * 0.17)
            # Baked corneal catchlight near the upper edge of the iris.
            du = (u - 0.40) / 0.040
            dv = (v - 0.235) / 0.032
            hl = math.exp(-(du * du + dv * dv) * 1.8) * 0.50
            col = (col[0] + hl, col[1] + hl * 0.96, col[2] + hl * 0.88)
        elif v < 0.61:
            col = (0.035, 0.040, 0.016)
        else:
            col = (0.055, 0.060, 0.030)
        row += bytes((int(min(1, col[0]) * 255), int(min(1, col[1]) * 255), int(min(1, col[2]) * 255), 255))
    eye_rows.append(row)
# glTF puts v = 1 at the bottom image row. The sphere's outward pole uses
# v = 1, so the pupil must sit in the bottom rows. Reverse the drawn bands.
write_png(EYE_TEX, EW, EW, eye_rows[::-1])

# ---------------------------------------------------------------- scene
bpy.ops.wm.read_factory_settings(use_empty=True)
img = bpy.data.images.load(TEX)
fin_img = bpy.data.images.load(FIN_TEX)
eye_img = bpy.data.images.load(EYE_TEX)
normal_img = bpy.data.images.load(NORMAL_TEX)
normal_img.colorspace_settings.name = 'Non-Color'


def skin_material():
    m = bpy.data.materials.new('Skin_Gar')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    ntex = nt.nodes.new('ShaderNodeTexImage')
    ntex.image = normal_img
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nmap.inputs['Strength'].default_value = 0.24
    nt.links.new(ntex.outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Roughness'].default_value = 0.46
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Coat Weight'].default_value = 0.14
    bsdf.inputs['Coat Roughness'].default_value = 0.28
    return m


def fin_material():
    m = bpy.data.materials.new('Fin_Gar')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = fin_img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.62
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Coat Weight'].default_value = 0.06
    m.use_backface_culling = False
    return m


def eye_material():
    m = bpy.data.materials.new('Eye_Iris_Gar')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = eye_img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.10
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Coat Weight'].default_value = 1.0
    bsdf.inputs['Coat Roughness'].default_value = 0.02
    return m


def dark_material(name, color):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.55
    bsdf.inputs['Metallic'].default_value = 0.0
    m.use_backface_culling = False
    return m


skin = skin_material()
fin_mat = fin_material()
eye_mat = dark_material('Eye_Sclera_Gar', (0.030, 0.036, 0.024))
# Use the baked iris map: pale yellow streaks and a corneal catchlight, the
# same cap layout the bass and bluegill eyes use.
iris_mat = eye_material()
pupil_mat = dark_material('Eye_Pupil_Gar', (0.002, 0.002, 0.002))
limbal_mat = dark_material('Eye_Limbal_Gar', (0.018, 0.014, 0.004))
mouth_mat = dark_material('Mouth_Gar', (0.020, 0.016, 0.010))
lip_mat = dark_material('Lip_Gar', (0.310, 0.270, 0.180))


def make_mesh(name, verts, faces, uvs, mat, solidify=0.0, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    uvl = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            uvl.data[li].uv = uvs[vi]
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    if solidify > 0:
        mod = ob.modifiers.new('Thickness', 'SOLIDIFY')
        mod.thickness = solidify
        mod.offset = 0.0
        mod.use_rim = True
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    return ob


# ---------------------------------------------------------------- body
# (t, half width, half height, centre z). t = 0 nose, t = 1 caudal peduncle.
PROFILE = [
    (0.000, 0.0132, 0.0082, 0.0006),
    (0.014, 0.0150, 0.0091, 0.0005),
    (0.040, 0.0160, 0.0098, 0.0003),
    (0.085, 0.0164, 0.0106, 0.0002),
    (0.125, 0.0176, 0.0122, 0.0007),
    (0.160, 0.0205, 0.0158, 0.0014),
    (0.190, 0.0248, 0.0205, 0.0019),
    (0.225, 0.0288, 0.0258, 0.0017),
    (0.270, 0.0298, 0.0280, 0.0012),
    (0.330, 0.0306, 0.0300, 0.0008),
    (0.420, 0.0310, 0.0314, 0.0004),
    (0.520, 0.0298, 0.0302, 0.0002),
    (0.620, 0.0262, 0.0270, 0.0001),
    (0.720, 0.0212, 0.0230, 0.0000),
    (0.810, 0.0160, 0.0188, 0.0000),
    (0.890, 0.0118, 0.0150, 0.0000),
    (0.950, 0.0090, 0.0122, 0.0000),
    (1.000, 0.0068, 0.0102, 0.0000),
]


def profile(t):
    t = clamp01(t)
    for i in range(len(PROFILE) - 1):
        a, wa, ha, za = PROFILE[i]
        b, wb, hb, zb = PROFILE[i + 1]
        if t <= b:
            f = (t - a) / (b - a)
            return wa + (wb - wa) * f, ha + (hb - ha) * f, za + (zb - za) * f
    return PROFILE[-1][1], PROFILE[-1][2], PROFILE[-1][3]


def section(t, a):
    """Point on the body surface at station t and angle a (from +X to +Z)."""
    w, h, zc = profile(t)
    ca, sa = math.cos(a), math.sin(a)
    e = 2.0 / 2.3
    x = w * math.copysign(abs(ca) ** e, ca)
    hh = h * (0.93 if sa >= 0 else 1.07)
    z = zc + hh * math.copysign(abs(sa) ** e, sa)
    return x, z


def surface(t, a, out=0.0):
    x, z = section(t, a)
    w, h, zc = profile(t)
    nx, nz = x / max(w * w, 1e-9), (z - zc) / max(h * h, 1e-9)
    ln = math.hypot(nx, nz) or 1.0
    x += nx / ln * out
    z += nz / ln * out
    return Vector((x, NOSE_Y + t * (BODY_END_Y - NOSE_Y), z))


STATIONS = 72
SEGS = 40
verts = []
uvs = []
faces = []
for i in range(STATIONS):
    t = i / (STATIONS - 1)
    for j in range(SEGS):
        a = j / SEGS * math.tau
        x, z = section(t, a)
        verts.append((x, NOSE_Y + t * (BODY_END_Y - NOSE_Y), z))
        # UV seam runs along the belly, where it cannot be seen. Blender's
        # UV v=0 is the bottom of the image, so the snout must sit at v=1 for
        # the painted head (top rows of the PNG) to land on the head.
        u = ((a - 1.5 * math.pi) % math.tau) / math.tau
        uvs.append((u, 1.0 - t))
for i in range(STATIONS - 1):
    for j in range(SEGS):
        j2 = (j + 1) % SEGS
        A = i * SEGS + j
        B = i * SEGS + j2
        C = (i + 1) * SEGS + j2
        D = (i + 1) * SEGS + j
        faces.append((A, D, C, B))

# Rounded snout cap. The mouth is a flat oval just in front of it.
cap = len(verts)
verts.append((0, NOSE_Y - 0.0015, 0.0008))
uvs.append((0.5, 1.0))
for j in range(SEGS):
    j2 = (j + 1) % SEGS
    faces.append((cap, j, j2))

tailcap = len(verts)
verts.append((0, BODY_END_Y, 0.0))
uvs.append((0.5, 0.0))
base = (STATIONS - 1) * SEGS
for j in range(SEGS):
    j2 = (j + 1) % SEGS
    faces.append((tailcap, base + j2, base + j))

body = make_mesh('GarBody', verts, faces, uvs, skin)

# recalc the body normals as one closed shell
bpy.context.view_layer.objects.active = body
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.normals_make_consistent(inside=False)
bpy.ops.object.mode_set(mode='OBJECT')

# Mouth: dark oval on the blunt snout front plus a seam back along each jaw.
mverts = []
muvs = []
mfaces = []
MOUTH_Y = NOSE_Y - 0.0019
MW, MH = 0.0105, 0.0028
for k in range(18):
    a = k / 18 * math.tau
    # Oval flattened top and bottom, slight downturn at the corners.
    mverts.append((math.cos(a) * MW, MOUTH_Y + 0.0005, math.sin(a) * MH + 0.0006))
    muvs.append((0.5, 0.5))
mverts.append((0, MOUTH_Y + 0.0005, 0.0006))
muvs.append((0.5, 0.5))
for k in range(18):
    k2 = (k + 1) % 18
    mfaces.append((18, k, k2))
make_mesh('GarMouth', mverts, mfaces, muvs, mouth_mat, smooth=False)

# Open beak: a long dark gape along each side of the snout, a pale lower jaw
# tucked under it. The pale jaw must sit inside the snout's silhouette; when
# it hung below, it read as a detached cream oval.
fl.add_gape('GarGape', -0.249, -0.0004, 0.0180, 0.0050, 0.027, mouth_mat)
fl.add_gape('GarLowerJaw', -0.249, -0.0058, 0.0164, 0.0032, 0.025, lip_mat)

# Thin dark ribbon on the body, used for the jaw line and gill cover edge.
def surface_tube(name, pts, radius, mat, segs=9, taper=1.0):
    """Round rim along a 3D curve. A raised edge catches the top light and
    casts a thin shadow, so the jaw and gill read even when the fish is small.
    Flat ribbons sank into the curved snout and showed as a hairline."""
    vs = []
    uvs_ = []
    n = len(pts)
    for i, p in enumerate(pts):
        nxt = pts[min(n - 1, i + 1)]
        prv = pts[max(0, i - 1)]
        tang = (nxt - prv)
        if tang.length < 1e-8:
            tang = Vector((0, 1, 0))
        tang.normalize()
        uax = tang.orthogonal().normalized()
        vax = tang.cross(uax).normalized()
        rad = radius * (1.0 - (1.0 - taper) * (i / max(1, n - 1)))
        for j in range(segs):
            ang = j / segs * math.tau
            d = uax * math.cos(ang) + vax * math.sin(ang)
            vs.append(tuple(p + d * rad))
            uvs_.append((j / segs, i / max(1, n - 1)))
    fs = []
    for i in range(n - 1):
        for j in range(segs):
            j2 = (j + 1) % segs
            fs.append((i * segs + j, (i + 1) * segs + j,
                       (i + 1) * segs + j2, i * segs + j2))
    make_mesh(name, vs, fs, uvs_, mat, smooth=True)


for s in (-1, 1):
    side = 0.0 if s > 0 else math.pi
    pts = []
    for k in range(11):
        t = 0.014 + (0.172 - 0.014) * (k / 10)
        a = side + s * (-0.006 - 0.060 * (k / 10) ** 2)
        pts.append((t, a))
    surface_tube('GarJaw' + ('L' if s < 0 else 'R'),
                 [surface(t, a, 0.0010) for (t, a) in pts],
                 0.0026, mouth_mat, taper=0.45)
    lpts = []
    for k in range(11):
        t = 0.014 + (0.172 - 0.014) * (k / 10)
        a = side + s * (-0.036 - 0.070 * (k / 10) ** 2)
        lpts.append((t, a))
    surface_tube('GarLip' + ('L' if s < 0 else 'R'),
                 [surface(t, a, 0.0010) for (t, a) in lpts],
                 0.0019, lip_mat, taper=0.7)

    # The opercle edge is painted, not built: raised tubes on this short,
    # rounded head stood off the body as pale wire hoops. The texture carries
    # a dark crease with a bright rim behind it (see the opercle block above).

# Nostrils at the tip of the snout.
for s in (-1, 1):
    t = 0.030
    a = math.pi / 2 - 0.40 * s
    p = surface(t, a, -0.0002)
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=10, ring_count=8, radius=0.0011,
        location=(p.x * 0.94, p.y, p.z - 0.0002))
    ob = bpy.context.object
    ob.name = 'GarNostril' + ('L' if s < 0 else 'R')
    ob.data.materials.append(mouth_mat)
    for poly in ob.data.polygons:
        poly.use_smooth = True


# ---------------------------------------------------------------- fins
def leaf_fin(name, base_pts, out_dir, length, rays=20, segs=10, scallop=0.035,
             curve=0.0, thickness=0.0010, skew=0.0):
    """Rounded fan fin rooted on a curve along the body.

    base_pts: list of points on the body seam, ordered along the fin base.
    out_dir: unit direction the fin grows toward.
    """
    out = Vector(out_dir).normalized()
    C = base_pts[len(base_pts) // 2]
    U = (base_pts[-1] - base_pts[0])
    if U.length < 1e-6:
        U = Vector((0, 1, 0))
    U.normalize()
    N = U.cross(out).normalized()
    vs = []
    uvs_ = []
    for i in range(rays + 1):
        s = i / rays
        k = s * (len(base_pts) - 1)
        k0 = int(k)
        k1 = min(len(base_pts) - 1, k0 + 1)
        B = base_pts[k0].lerp(base_pts[k1], k - k0)
        # Half-round outline: the fin is short at the leading and trailing base
        # and reaches full height in the middle.
        span = 1.0 - 0.48 * (abs(2 * s - 1) ** 2.3)
        span *= 1.0 - skew * s
        span *= 1.0 + scallop * math.sin(s * rays * 1.7 + 0.6)
        for j in range(segs + 1):
            r = j / segs
            rr = r * span
            p = C + (B - C) * (1.0 - 0.40 * rr) + out * (length * rr)
            p += U * (curve * rr * rr)
            # Shallow corrugation across the rays; the texture does the rest.
            p += N * (0.00016 * math.sin(i * math.tau / 5.0) * rr)
            vs.append(tuple(p))
            uvs_.append((s, rr))
    fs = []
    for i in range(rays):
        for j in range(segs):
            a0 = i * (segs + 1) + j
            fs.append((a0, a0 + segs + 1, a0 + segs + 2, a0 + 1))
    make_mesh(name, vs, fs, uvs_, fin_mat, solidify=thickness)


def base_along(y0, y1, top=True, inset=0.002, count=9):
    pts = []
    for i in range(count):
        y = y0 + (y1 - y0) * i / (count - 1)
        t = (y - NOSE_Y) / (BODY_END_Y - NOSE_Y)
        w, h, zc = profile(t)
        z = (zc + h * 0.93) if top else (zc - h * 1.07)
        pts.append(Vector((0, y, z + (-inset if top else inset))))
    return pts


# Dorsal and anal are opposite each other, very close to the tail.
leaf_fin('GarDorsal', base_along(0.158, 0.222, True, 0.003), (0, 0.46, 1),
         0.038, rays=30, segs=10, curve=0.006, skew=0.50, scallop=0.008)
leaf_fin('GarAnal', base_along(0.174, 0.226, False, 0.003), (0, 0.40, -1),
         0.033, rays=26, segs=10, curve=0.004, skew=0.50, scallop=0.008)


def caudal_fin():
    """Rounded paddle tail: narrow at the peduncle, wide at the trailing edge."""
    y0 = 0.2455
    vs = []
    uvs_ = []
    rays, segs = 32, 12
    half_base = 0.0115
    half_edge = 0.050
    length = 0.080
    for i in range(rays + 1):
        s = -1.0 + 2.0 * i / rays
        # The trailing edge is longest at the centre and rounds off at the tips.
        sweep = 0.55 + 0.45 * math.sqrt(max(0.0, 1.0 - s * s))
        for j in range(segs + 1):
            r = j / segs
            half = half_base + (half_edge - half_base) * (r ** 0.85)
            p = Vector((0.0, y0 + length * r * sweep, s * half))
            p.x += 0.0020 * s * r * r
            vs.append(tuple(p))
            uvs_.append((i / rays, r))
    fs = []
    for i in range(rays):
        for j in range(segs):
            a0 = i * (segs + 1) + j
            fs.append((a0, a0 + segs + 1, a0 + segs + 2, a0 + 1))
    make_mesh('GarTail', vs, fs, uvs_, fin_mat, solidify=0.0011)


caudal_fin()

for s in (-1, 1):
    t = 0.300
    w, h, zc = profile(t)
    bpts = []
    for k in range(7):
        yy = -0.130 + 0.024 * k / 6
        tt = (yy - NOSE_Y) / (BODY_END_Y - NOSE_Y)
        ww, hh, zz = profile(tt)
        bpts.append(Vector((s * (ww - 0.0025), yy, 0.001 + 0.003 * k / 6)))
    leaf_fin('GarPectoral' + ('L' if s < 0 else 'R'), bpts,
             (s * 0.06, 0.58, -0.81), 0.055, rays=18, segs=8, curve=0.003)
    bpts = []
    for k in range(7):
        yy = 0.010 + 0.022 * k / 6
        tt = (yy - NOSE_Y) / (BODY_END_Y - NOSE_Y)
        ww, hh, zz = profile(tt)
        bpts.append(Vector((s * (ww * 0.55), yy, zz - hh * 1.07 + 0.003)))
    leaf_fin('GarPelvic' + ('L' if s < 0 else 'R'), bpts,
             (s * 0.25, 0.60, -0.76), 0.034, rays=12, segs=8, curve=0.002)


# ---------------------------------------------------------------- eyes
# Gold iris and black pupil are separate spherical caps on a dark eyeball,
# so the eye reads from the side at tank distance without UV seam trouble.
for s in (-1, 1):
    R = 0.0070
    t = 0.205
    yy = NOSE_Y + t * (BODY_END_Y - NOSE_Y)
    w, h, zc = profile(t)
    cx = s * (w - 0.0022)
    cz = zc + h * 0.31
    tilt = 0.18
    tag = 'L' if s < 0 else 'R'
    fl.eye_sphere('GarEye' + tag, (cx, yy, cz), R, s, eye_mat,
                  tilt=tilt, rings=18, segs=36)
    fl.eye_cap('GarLimbal' + tag, (cx, yy, cz), R * 1.001, s, limbal_mat,
               tilt=tilt, cap_deg=55, rings=4, segs=36)
    fl.eye_cap('GarIris' + tag, (cx, yy, cz), R * 1.004, s, iris_mat,
               tilt=tilt, cap_deg=50, rings=5, segs=36)
    fl.eye_cap('GarPupil' + tag, (cx, yy, cz), R * 1.007, s, pupil_mat,
               tilt=tilt, cap_deg=22, rings=4, segs=36)

# ---------------------------------------------------------------- rig
bpy.ops.object.select_all(action='DESELECT')
mesh_objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in mesh_objs:
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
for o in mesh_objs:
    o.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
gar = bpy.context.object
gar.name = 'FloridaGar'

bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
arm = bpy.context.object
arm.name = 'GarRig'
eb = arm.data.edit_bones
for b in list(eb):
    eb.remove(b)
joints = [-0.275, -0.135, -0.005, 0.115, 0.195, 0.245]
names = ['GarHead', 'GarFore', 'GarMid', 'GarRear', 'GarTail']
prev = None
for i in range(5):
    b = eb.new(names[i])
    b.head = (0, joints[i], 0)
    b.tail = (0, joints[i + 1], 0)
    if prev:
        b.parent = prev
        b.use_connect = True
    prev = b
bpy.ops.object.mode_set(mode='OBJECT')

for vg in list(gar.vertex_groups):
    gar.vertex_groups.remove(vg)
for m in list(gar.modifiers):
    if m.type == 'ARMATURE':
        gar.modifiers.remove(m)
centers = [-0.215, -0.075, 0.055, 0.155, 0.250]
groups = [gar.vertex_groups.new(name=n) for n in names]
for v in gar.data.vertices:
    y = v.co.y
    ws = [max(0.0, 1.0 - abs(y - c) / 0.145) for c in centers]
    total = sum(ws)
    if total <= 1e-7:
        ws = [0.0] * 5
        ws[0 if y < 0 else 4] = 1.0
        total = 1.0
    for i, w in enumerate(ws):
        if w > 0:
            groups[i].add([v.index], w / total, 'REPLACE')
gar.parent = arm
mod = gar.modifiers.new('Armature', 'ARMATURE')
mod.object = arm

arm.animation_data_create()
action = bpy.data.actions.new('Swim')
arm.animation_data.action = action
AMPS = [0.010, 0.026, 0.055, 0.100, 0.165]
for f in range(1, 49):
    t = (f - 1) / 48 * math.tau
    for i, pb in enumerate(arm.pose.bones):
        pb.rotation_mode = 'XYZ'
        amp = AMPS[i]
        pb.rotation_euler = (
            math.sin(t * 0.5 + i * 0.4) * 0.008,
            0.0,
            math.sin(t - i * 0.72) * amp,
        )
        pb.keyframe_insert('rotation_euler', frame=f)

# ---------------------------------------------------------------- export
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, 'florida-gar.glb'),
    export_format='GLB',
    export_apply=True,
    export_animations=True,
    export_animation_mode='ACTIONS',
)
print('GAR_EXPORTED', os.path.join(OUT, 'florida-gar.glb'))
