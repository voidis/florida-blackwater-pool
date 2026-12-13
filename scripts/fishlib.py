"""Shared helpers for the hand-built fish models.

All fish are built nose -Y / back +Z in Blender; the glTF exporter turns that
into nose +Z / up +Y, which is what src/fish.js expects.
"""

import bpy
import math
import os
import struct
import zlib
from mathutils import Vector


def clamp01(x):
    return 0.0 if x < 0 else 1.0 if x > 1 else x


def smoothstep(a, b, x):
    t = clamp01((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def scale_edge(e, width=0.09, power=1.0):
    """Dark free edge of one scale.

    e is the distance to the scale lattice line: 0 on the groove and 0.5 in
    the middle of a plate. Returns 1 on the rim and 0 inside the plate, so the
    colour map gets the crisp dark seam that makes scales read at close range
    instead of a soft gradient.
    """
    return (1.0 - smoothstep(0.0, width, e)) ** power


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


def principled(m):
    m.use_nodes = True
    return m.node_tree.nodes['Principled BSDF']


def skin_material(name, img, nimg, rough=0.44, coat=0.18, normal_strength=0.5):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    ntex = nt.nodes.new('ShaderNodeTexImage')
    ntex.image = nimg
    ntex.image.colorspace_settings.name = 'Non-Color'
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nmap.inputs['Strength'].default_value = normal_strength
    nt.links.new(ntex.outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Coat Weight'].default_value = coat
    bsdf.inputs['Coat Roughness'].default_value = 0.24
    return m


def fin_material(name, img):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    tex = m.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = img
    m.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.62
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Coat Weight'].default_value = 0.05
    m.use_backface_culling = False
    return m


def eye_material(name, img):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    tex = m.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = img
    m.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.10
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Coat Weight'].default_value = 1.0
    bsdf.inputs['Coat Roughness'].default_value = 0.02
    return m


def solid_material(name, rgb, rough=0.55):
    m = bpy.data.materials.new(name)
    bsdf = principled(m)
    bsdf.inputs['Base Color'].default_value = (*rgb, 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0.0
    m.use_backface_culling = False
    return m


def profile_value(P, t):
    t = clamp01(t)
    for i in range(len(P) - 1):
        a, wa, ha, za = P[i]
        b, wb, hb, zb = P[i + 1]
        if t <= b:
            f = (t - a) / (b - a)
            return wa + (wb - wa) * f, ha + (hb - ha) * f, za + (zb - za) * f
    return P[-1][1], P[-1][2], P[-1][3]


def section(P, t, a, top_scale=0.97, bottom_scale=1.03, expo=2.2):
    w, h, zc = profile_value(P, t)
    ca, sa = math.cos(a), math.sin(a)
    e = 2.0 / expo
    x = w * math.copysign(abs(ca) ** e, ca)
    hh = h * (top_scale if sa >= 0 else bottom_scale)
    z = zc + hh * math.copysign(abs(sa) ** e, sa)
    return x, z


def surface(P, nose_y, end_y, y, a, top_scale=0.97, bottom_scale=1.03, out=0.0):
    t = (y - nose_y) / (end_y - nose_y)
    x, z = section(P, t, a, top_scale, bottom_scale)
    w, h, zc = profile_value(P, t)
    nx = x / max(w * w, 1e-9)
    nz = (z - zc) / max(h * h, 1e-9)
    ln = math.hypot(nx, nz) or 1.0
    return Vector((x + nx / ln * out, y, z + nz / ln * out))


def build_body(name, P, nose_y, end_y, stations, segs, mat,
               top_scale=0.97, bottom_scale=1.03, expo=2.2):
    verts = []
    uvs = []
    faces = []
    for i in range(stations):
        t = i / (stations - 1)
        y = nose_y + t * (end_y - nose_y)
        for j in range(segs):
            a = j / segs * math.tau
            x, z = section(P, t, a, top_scale, bottom_scale, expo)
            verts.append((x, y, z))
            u = ((a - 1.5 * math.pi) % math.tau) / math.tau
            # Blender UV v=0 is the bottom of the image; the painted nose is
            # at the top row, so the body V must run backwards from the snout.
            uvs.append((u, 1.0 - t))
    for i in range(stations - 1):
        for j in range(segs):
            j2 = (j + 1) % segs
            A = i * segs + j
            B = i * segs + j2
            C = (i + 1) * segs + j2
            D = (i + 1) * segs + j
            faces.append((A, D, C, B))

    cap = len(verts)
    zc = profile_value(P, 0)[2]
    verts.append((0, nose_y - 0.002, zc))
    uvs.append((0.5, 1.0))
    for j in range(segs):
        faces.append((cap, j, (j + 1) % segs))
    tail = len(verts)
    verts.append((0, end_y, profile_value(P, 1)[2]))
    uvs.append((0.5, 0.0))
    base = (stations - 1) * segs
    for j in range(segs):
        faces.append((tail, base + (j + 1) % segs, base + j))

    ob = make_mesh(name, verts, faces, uvs, mat)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def leaf_fin(name, base_pts, out_dir, length, rays, segs, mat,
             scallop=0.02, curve=0.0, thickness=0.0008, skew=0.0, saw=0.0):
    out = Vector(out_dir).normalized()
    C = base_pts[len(base_pts) // 2]
    U = (base_pts[-1] - base_pts[0])
    if U.length < 1e-6:
        U = Vector((0, 1, 0))
    U.normalize()
    N = U.cross(out).normalized()
    verts = []
    uvs = []
    for i in range(rays + 1):
        s = i / rays
        k = s * (len(base_pts) - 1)
        k0 = int(k)
        k1 = min(len(base_pts) - 1, k0 + 1)
        B = base_pts[k0].lerp(base_pts[k1], k - k0)
        span = 1.0 - 0.48 * (abs(2 * s - 1) ** 2.3)
        span *= 1.0 - skew * s
        span *= 1.0 + scallop * math.sin(s * rays * 1.7 + 0.6)
        if saw > 0:
            span *= 1.0 + saw * abs(math.sin(s * rays * math.pi))
        for j in range(segs + 1):
            r = j / segs
            rr = r * span
            p = C + (B - C) * (1.0 - 0.40 * rr) + out * (length * rr)
            p += U * (curve * rr * rr)
            p += N * (0.00016 * math.sin(i * math.tau / 5.0) * rr)
            verts.append(tuple(p))
            uvs.append((s, rr))
    faces = []
    for i in range(rays):
        for j in range(segs):
            a0 = i * (segs + 1) + j
            faces.append((a0, a0 + segs + 1, a0 + segs + 2, a0 + 1))
    return make_mesh(name, verts, faces, uvs, mat, solidify=thickness)


def caudal_fin(name, y0, base_half, edge_half, length, fork, rays, segs, mat,
               thickness=0.0010, z0=0.0):
    verts = []
    uvs = []
    for i in range(rays + 1):
        s = -1.0 + 2.0 * i / rays
        for j in range(segs + 1):
            r = j / segs
            z = s * (base_half + (edge_half - base_half) * (r ** 0.8))
            y = y0 + length * r * (1.0 - fork * (1.0 - abs(s)) ** 1.5)
            x = 0.0016 * s * r * r
            verts.append((x, y, z0 + z))
            uvs.append((i / rays, r))
    faces = []
    for i in range(rays):
        for j in range(segs):
            a0 = i * (segs + 1) + j
            faces.append((a0, a0 + segs + 1, a0 + segs + 2, a0 + 1))
    return make_mesh(name, verts, faces, uvs, mat, solidify=thickness)


def eye_sphere(name, center, radius, side, mat, tilt=0.18, rings=18, segs=36):
    cx, cy, cz = center
    sx = side
    pole = Vector((sx * math.cos(tilt), 0.0, math.sin(tilt))).normalized()
    u_axis = Vector((0, 1, 0))
    v_axis = pole.cross(u_axis)
    if v_axis.z < 0:
        v_axis.negate()
    v_axis.normalize()
    verts = [(cx + pole.x * radius, cy + pole.y * radius, cz + pole.z * radius)]
    uvs = [(0.5, 1.0)]
    for r in range(1, rings):
        theta = (r / rings) * math.pi
        for a in range(segs):
            phi = a / segs * math.tau
            d = (pole * math.cos(theta)
                 + (u_axis * math.cos(phi) + v_axis * math.sin(phi)) * math.sin(theta))
            verts.append((cx + d.x * radius, cy + d.y * radius, cz + d.z * radius))
            uvs.append((a / segs, 1.0 - r / rings))
    idx = len(verts)
    verts.append((cx - pole.x * radius, cy - pole.y * radius, cz - pole.z * radius))
    uvs.append((0.5, 0.0))
    faces = []
    for a in range(segs):
        a2 = (a + 1) % segs
        faces.append((0, 1 + a, 1 + a2))
    for r in range(1, rings - 1):
        b0 = 1 + (r - 1) * segs
        b1 = 1 + r * segs
        for a in range(segs):
            a2 = (a + 1) % segs
            faces.append((b0 + a, b1 + a, b1 + a2, b0 + a2))
    b = 1 + (rings - 2) * segs
    for a in range(segs):
        a2 = (a + 1) % segs
        faces.append((idx, b + a2, b + a))
    ob = make_mesh(name, verts, faces, uvs, mat)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def eye_cap(name, center, radius, side, mat, tilt=0.18, cap_deg=50.0,
            rings=6, segs=36):
    """A spherical cap on the front of an eyeball: iris, pupil or limbal ring.

    Geometry avoids the UV seam problems of painting a full sphere, and keeps
    the iris colour and pupil readable at tank distance.
    """
    cx, cy, cz = center
    pole = Vector((side * math.cos(tilt), 0.0, math.sin(tilt))).normalized()
    u_axis = Vector((0, 1, 0))
    v_axis = pole.cross(u_axis)
    if v_axis.z < 0:
        v_axis.negate()
    v_axis.normalize()
    tmax = math.radians(cap_deg)
    verts = [(cx + pole.x * radius, cy + pole.y * radius, cz + pole.z * radius)]
    uvs = [(0.5, 1.0)]
    for r in range(1, rings + 1):
        theta = tmax * r / rings
        for a in range(segs):
            phi = a / segs * math.tau
            d = (pole * math.cos(theta)
                 + (u_axis * math.cos(phi) + v_axis * math.sin(phi)) * math.sin(theta))
            verts.append((cx + d.x * radius, cy + d.y * radius, cz + d.z * radius))
            uvs.append((a / segs, 1.0 - r / rings))
    faces = []
    for a in range(segs):
        a2 = (a + 1) % segs
        faces.append((0, 1 + a, 1 + a2))
    for r in range(1, rings):
        b0 = 1 + (r - 1) * segs
        b1 = 1 + r * segs
        for a in range(segs):
            a2 = (a + 1) % segs
            faces.append((b0 + a, b1 + a, b1 + a2, b0 + a2))
    ob = make_mesh(name, verts, faces, uvs, mat)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def add_gape(name, y, z, w, h, d, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=1.0)
    ob = bpy.context.object
    ob.name = name
    ob.scale = (w, d, h)
    ob.location = (0.0, y, z)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.data.materials.append(mat)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def add_rig(objs, body, name, joints, centers, out_path, amps,
            width, frames=48, fins=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    fish = bpy.context.object
    fish.name = name

    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    arm = bpy.context.object
    arm.name = name + 'Rig'
    eb = arm.data.edit_bones
    for b in list(eb):
        eb.remove(b)
    prev = None
    bone_names = []
    for i in range(len(joints) - 1):
        bn = name + 'Bone' + str(i)
        bone_names.append(bn)
        b = eb.new(bn)
        b.head = (0, joints[i], 0)
        b.tail = (0, joints[i + 1], 0)
        if prev:
            b.parent = prev
            b.use_connect = True
        prev = b

    # A pectoral fin pivots at its root, not with the spine. Each fin mesh
    # carries a PectoralL/R group from the builder; one extra bone per fin
    # lets the fin vertices fan while the body keeps its spine weights.
    spine_edit = list(eb)
    for fname, head, tail in (fins or []):
        b = eb.new(fname)
        b.head = head
        b.tail = tail
        b.parent = min(
            spine_edit,
            key=lambda sb: abs((sb.head.y + sb.tail.y) * 0.5 - head[1]),
        )
        b.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')

    fin_names = [f[0] for f in (fins or [])]
    for vg in list(fish.vertex_groups):
        if vg.name not in fin_names:
            fish.vertex_groups.remove(vg)
    for m in list(fish.modifiers):
        if m.type == 'ARMATURE':
            fish.modifiers.remove(m)
    fin_ids = {
        fish.vertex_groups[n].index for n in fin_names if n in fish.vertex_groups
    }
    groups = [fish.vertex_groups.new(name=bn) for bn in bone_names]
    for v in fish.data.vertices:
        # Fin vertices stay fully on their pectoral bone; adding spine weight
        # would pin the base of the fin and cancel the fan.
        if any(g.group in fin_ids for g in v.groups):
            continue
        y = v.co.y
        ws = [max(0.0, 1.0 - abs(y - c) / width) for c in centers]
        total = sum(ws)
        if total <= 1e-7:
            ws = [0.0] * len(groups)
            ws[0 if y < centers[0] else len(groups) - 1] = 1.0
            total = 1.0
        for i, w in enumerate(ws):
            if w > 0:
                groups[i].add([v.index], w / total, 'REPLACE')
    fish.parent = arm
    mod = fish.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm

    arm.animation_data_create()
    action = bpy.data.actions.new('Swim')
    arm.animation_data.action = action
    for f in range(1, frames + 2):
        t = (f - 1) / frames * math.tau
        for i, bn in enumerate(bone_names):
            pb = arm.pose.bones[bn]
            pb.rotation_mode = 'XYZ'
            pb.rotation_euler = (
                math.sin(t * 0.5 + i * 0.4) * 0.007,
                0.0,
                math.sin(t - i * 0.72) * amps[i],
            )
            pb.keyframe_insert('rotation_euler', frame=f)
        # Gentle fan: one slow sweep per clip, mirrored left and right. The
        # clip timeScale in fish.js ties the fan to the tail cadence.
        for fname in fin_names:
            pb = arm.pose.bones.get(fname)
            if pb is None:
                continue
            side = 1.0 if fname.endswith('R') else -1.0
            pb.rotation_mode = 'XYZ'
            pb.rotation_euler = (
                math.sin(t * 2.0) * 0.035,
                0.0,
                math.sin(t) * 0.16 * side,
            )
            pb.keyframe_insert('rotation_euler', frame=f)

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        export_apply=True,
        export_animations=True,
        export_animation_mode='ACTIONS',
    )
    print('FISH_EXPORTED', out_path)
