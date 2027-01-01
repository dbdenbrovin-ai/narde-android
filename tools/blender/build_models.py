"""
Builds the hero 3D models for NARDE (Blender 5.3, headless).

Run:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/build_models.py

Conventions
-----------
Design coordinates (used across the web app): x = long axis, y = up, z = towards camera.
Blender is Z-up, so a design point (x, y, z) is stored as Blender (x, -z, y).
The glTF exporter converts back, so the exported GLB uses design coordinates directly.
"""
import bpy
import bmesh
import math
import os
from mathutils import Vector

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "assets", "models"))
os.makedirs(OUT, exist_ok=True)


def B(x, y, z):
    """Design coordinates -> Blender coordinates."""
    return Vector((x, -z, y))


# ---------------------------------------------------------------------------
# Scene / material helpers
# ---------------------------------------------------------------------------

def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(name, color=(0.5, 0.5, 0.5, 1.0), rough=0.5, metal=0.0):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if len(color) == 3:
        color = (*color, 1.0)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
    return mat


def slot(obj, name, color=(0.5, 0.5, 0.5, 1.0), rough=0.5, metal=0.0):
    mat = make_material(name, color, rough, metal)
    obj.data.materials.append(mat)
    return len(obj.data.materials) - 1


def new_object(name, bm):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def export_glb(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    path = os.path.join(OUT, name)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials='EXPORT',
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
    )
    print(f"[narde] exported {name}: {os.path.getsize(path)} bytes")


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------

def add_box(bm, x0, x1, y0, y1, z0, z1, mat=0, bevel=0.0, seg=2, uv_layer=None):
    """Axis aligned box in design coordinates. Returns created verts."""
    v = [
        bm.verts.new(B(x0, y0, z0)), bm.verts.new(B(x1, y0, z0)),
        bm.verts.new(B(x1, y1, z0)), bm.verts.new(B(x0, y1, z0)),
        bm.verts.new(B(x0, y0, z1)), bm.verts.new(B(x1, y0, z1)),
        bm.verts.new(B(x1, y1, z1)), bm.verts.new(B(x0, y1, z1)),
    ]
    faces_idx = [(0, 1, 5, 4), (3, 7, 6, 2), (0, 3, 2, 1), (4, 5, 6, 7), (0, 4, 7, 3), (1, 2, 6, 5)]
    faces = []
    for idx in faces_idx:
        f = bm.faces.new([v[i] for i in idx])
        f.material_index = mat
        faces.append(f)
    if bevel > 0:
        edges = list({e for f in faces for e in f.edges})
        res = bmesh.ops.bevel(
            bm, geom=edges, offset=bevel, offset_type='OFFSET', segments=seg,
            profile=0.5, affect='EDGES', clamp_overlap=True,
        )
        for f in res.get('faces', []):
            f.material_index = mat
        faces = [f for f in faces if f.is_valid] + [f for f in res.get('faces', []) if f.is_valid]
    return faces


def box_uv(bm, uv, u_scale=1.0, v_scale=1.0, offset=(0.0, 0.0)):
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                a, b = co.x, -co.y  # ground plane (x, z)
            elif ax >= ay:
                a, b = -co.y, co.z   # x-facing: design z, up
            else:
                a, b = co.x, co.z    # z-facing: design x, up
            loop[uv].uv = (a * u_scale + offset[0], b * v_scale + offset[1])


def lathe(bm, uv, profile, segments, mat_fn, uv_fn=None, origin=(0.0, 0.0, 0.0), smooth=True):
    """Surface of revolution around the up axis (design y).

    profile: list of (radius, height) ordered along the surface.
    mat_fn(i, r_mid, h_mid) -> material index for the strip between profile[i] and [i+1].
    uv_fn(i, seg, r, h, vertex_index_mod) -> (u, v); when None uses simple cylindrical UV.
    """
    ox, oy, oz = origin
    rings = []
    for (r, h) in profile:
        if r <= 1e-7:
            rings.append([bm.verts.new(B(ox, oy + h, oz))])
        else:
            ring = []
            for s in range(segments):
                a = (s / segments) * math.tau
                ring.append(bm.verts.new(B(ox + math.cos(a) * r, oy + h, oz + math.sin(a) * r)))
            rings.append(ring)

    new_faces = []
    n = len(profile)
    for i in range(n - 1):
        a_ring, b_ring = rings[i], rings[i + 1]
        ra, ha = profile[i]
        rb, hb = profile[i + 1]
        r_mid, h_mid = (ra + rb) * 0.5, (ha + hb) * 0.5
        mi = mat_fn(i, r_mid, h_mid)
        for s in range(segments):
            s2 = (s + 1) % segments
            if len(a_ring) == 1 and len(b_ring) == 1:
                continue
            if len(a_ring) == 1:
                verts = [a_ring[0], b_ring[s], b_ring[s2]]
                uvs = [(s / segments * math.tau, ha), (s / segments * math.tau, hb), ((s + 1) / segments * math.tau, hb)]
            elif len(b_ring) == 1:
                verts = [a_ring[s], b_ring[0], a_ring[s2]]
                uvs = [(s / segments * math.tau, ha), (s / segments * math.tau, hb), ((s + 1) / segments * math.tau, ha)]
            else:
                verts = [a_ring[s], b_ring[s], b_ring[s2], a_ring[s2]]
                uvs = [
                    (s / segments * math.tau, ha),
                    (s / segments * math.tau, hb),
                    ((s + 1) / segments * math.tau, hb),
                    ((s + 1) / segments * math.tau, ha),
                ]
            try:
                f = bm.faces.new(verts)
            except ValueError:
                continue
            f.material_index = mi
            f.smooth = smooth
            for loop, (u, vv) in zip(f.loops, uvs):
                loop[uv].uv = uv_fn(i, u, vv) if uv_fn else (u * 0.22, vv * 0.9)
            new_faces.append(f)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    return new_faces


# ---------------------------------------------------------------------------
# 1. Board half (hinge at x = 0, outer edge at x = 2.6, width 2.6)
# ---------------------------------------------------------------------------

def build_board_half():
    reset_scene()
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()

    mat_leather, mat_field, mat_rim, mat_thread, mat_brass = 0, 1, 2, 3, 4

    # Base tray: bottom & walls leather, top playing field leather.
    faces = add_box(bm, 0.0, 2.60, 0.0, 0.160, -1.30, 1.30, mat_leather, bevel=0.022, seg=3, uv_layer=uv)
    # faces[1] — верхняя грань (y = 0.160): это игровое поле.
    for f in bm.faces:
        if all(abs(v.co.z - 0.160) < 1e-4 for v in f.verts):
            f.material_index = mat_field

    # Raised leather-wrapped rails.
    rim_boxes = [
        (2.42, 2.60, 0.145, 0.238, -1.30, 1.30),   # outer long rail
        (0.00, 2.42, 0.145, 0.238, 1.12, 1.30),    # front rail (+z)
        (0.00, 2.42, 0.145, 0.238, -1.30, -1.12),  # back rail (-z)
    ]
    for box in rim_boxes:
        add_box(bm, *box, mat_rim, bevel=0.030, seg=4, uv_layer=uv)

    # Stitched thread dashes on top of the rails.
    stitch_len = 0.050
    step = 0.074
    z0, z1 = -1.22, 1.22
    n = int(round((z1 - z0) / step)) + 1
    for i in range(n):
        z = z0 + i * step
        add_box(bm, 2.493, 2.507, 0.238, 0.246, z - stitch_len / 2, z + stitch_len / 2, mat_thread, bevel=0.006, seg=1)
    x0, x1 = 0.065, 2.40
    n = int(round((x1 - x0) / step)) + 1
    for i in range(n):
        x = x0 + i * step
        for zc in (-1.216, 1.216):
            add_box(bm, x - stitch_len / 2, x + stitch_len / 2, 0.238, 0.246, zc - 0.007, zc + 0.007, mat_thread, bevel=0.006, seg=1)

    # Brass corner caps at the outer corners.
    for zc in (-1.265, 1.265):
        add_box(bm, 2.505, 2.625, 0.196, 0.246, zc - 0.055, zc + 0.055, mat_brass, bevel=0.018, seg=3)
    # Small brass inlay plate at the middle of the outer rail.
    add_box(bm, 2.565, 2.582, 0.105, 0.150, -0.34, 0.34, mat_brass, bevel=0.010, seg=2)

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    box_uv(bm, uv, u_scale=0.62, v_scale=0.62)
    obj = new_object("BoardHalf", bm)
    slot(obj, "board_leather", (0.09, 0.045, 0.025), 0.55)
    slot(obj, "board_field", (0.32, 0.16, 0.075), 0.62)
    slot(obj, "board_rim", (0.12, 0.055, 0.03), 0.5)
    slot(obj, "board_thread", (0.78, 0.64, 0.44), 0.8)
    slot(obj, "brass", (0.72, 0.48, 0.2), 0.28, 1.0)
    export_glb("board_half.glb", [obj])


# ---------------------------------------------------------------------------
# 2. Center spine
# ---------------------------------------------------------------------------

def build_spine():
    reset_scene()
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    mat_rim, mat_thread, mat_brass = 0, 1, 2

    add_box(bm, -0.088, 0.088, 0.0, 0.255, -1.305, 1.305, mat_rim, bevel=0.042, seg=4)

    stitch_len = 0.050
    step = 0.075
    z0, z1 = -1.21, 1.21
    for xc in (-0.060, 0.060):
        n = int(round((z1 - z0) / step)) + 1
        for i in range(n):
            z = z0 + i * step
            add_box(bm, xc - 0.007, xc + 0.007, 0.255, 0.263, z - stitch_len / 2, z + stitch_len / 2, mat_thread, bevel=0.006, seg=1)

    # Brass hinge cover plates.
    for zc in (-0.72, 0.0, 0.72):
        add_box(bm, -0.042, 0.042, 0.25, 0.268, zc - 0.11, zc + 0.11, mat_brass, bevel=0.016, seg=3)
        add_box(bm, -0.024, 0.024, 0.264, 0.274, zc - 0.070, zc + 0.070, mat_brass, bevel=0.010, seg=2)

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    box_uv(bm, uv, u_scale=0.9, v_scale=0.9)
    obj = new_object("BoardSpine", bm)
    slot(obj, "board_rim", (0.12, 0.055, 0.03), 0.5)
    slot(obj, "board_thread", (0.78, 0.64, 0.44), 0.8)
    slot(obj, "brass", (0.72, 0.48, 0.2), 0.28, 1.0)
    export_glb("board_spine.glb", [obj])


# ---------------------------------------------------------------------------
# 3. Checker (radius 0.157, thickness 0.06, top dish has planar UV)
# ---------------------------------------------------------------------------

CHECKER_R = 0.157


def build_checker():
    reset_scene()
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    mat_top, mat_side = 0, 1

    profile = [
        (0.000, -0.030), (0.118, -0.030), (0.134, -0.026), (0.148, -0.031),
        (0.155, -0.023), (CHECKER_R, -0.006), (0.155, 0.009), (0.151, 0.020),
        (0.142, 0.028), (0.132, 0.031), (0.126, 0.0255), (0.118, 0.0255),
        (0.112, 0.0305), (0.102, 0.028), (0.086, 0.0252), (0.060, 0.0228),
        (0.030, 0.0214), (0.000, 0.0208),
    ]
    # Strips 0..8 are side/bottom (strip 8 ends on the outer top bevel).
    # Strips 9.. are the decorative top dish (planar UV).
    def mat_fn(i, r, h):
        return mat_side if i < 9 else mat_top

    def uv_fn(i, u, v):
        return (u, v)

    faces = lathe(bm, uv, profile, 72, mat_fn, uv_fn=uv_fn)
    for f in faces:
        if f.material_index == mat_top:
            for loop in f.loops:
                co = loop.vert.co  # Blender x, -z(design), y(up)
                dx, dz = co.x, co.y
                loop[uv].uv = (dx / CHECKER_R * 0.5 + 0.5, dz / CHECKER_R * 0.5 + 0.5)

    obj = new_object("Checker", bm)
    slot(obj, "checker_top", (0.8, 0.35, 0.08), 0.3)
    slot(obj, "checker_side", (0.7, 0.3, 0.07), 0.35)
    export_glb("checker.glb", [obj])


# ---------------------------------------------------------------------------
# 4. Die (half size 0.11, rounded, with pips as geometry)
# ---------------------------------------------------------------------------

DIE_H = 0.11
PIP_R = 0.0135
PIP_D = 0.0092


def add_pip(bm, center, normal, mat, seg=20):
    """Flat cylinder pip sticking out of a die face."""
    n = Vector(normal)
    # Build an orthonormal basis around the face normal.
    up = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
    a = n.cross(up).normalized()
    b = n.cross(a).normalized()
    c_out = Vector(center) + n * (PIP_D * 0.5)
    c_in = Vector(center) - n * (PIP_D * 0.5)
    ring_out, ring_in = [], []
    for s in range(seg):
        ang = s / seg * math.tau
        dir_v = a * math.cos(ang) + b * math.sin(ang)
        p_out = c_out + dir_v * PIP_R
        p_in = c_in + dir_v * PIP_R
        ring_out.append(bm.verts.new(B(p_out.x, p_out.y, p_out.z)))
        ring_in.append(bm.verts.new(B(p_in.x, p_in.y, p_in.z)))
    vc_out = bm.verts.new(B(c_out.x, c_out.y, c_out.z))
    faces = []
    for s in range(seg):
        s2 = (s + 1) % seg
        f1 = bm.faces.new([ring_out[s], ring_out[s2], vc_out])
        f1.material_index = mat
        f2 = bm.faces.new([ring_out[s], ring_in[s], ring_in[s2], ring_out[s2]])
        f2.material_index = mat
        f2.smooth = True
        faces += [f1, f2]
    return faces


def build_die():
    reset_scene()
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    mat_body, mat_pip = 0, 1

    h = DIE_H
    bevel = 0.029
    v = [
        bm.verts.new(B(-h, -h, -h)), bm.verts.new(B(h, -h, -h)), bm.verts.new(B(h, h, -h)), bm.verts.new(B(-h, h, -h)),
        bm.verts.new(B(-h, -h, h)), bm.verts.new(B(h, -h, h)), bm.verts.new(B(h, h, h)), bm.verts.new(B(-h, h, h)),
    ]
    faces_idx = [(0, 1, 5, 4), (3, 7, 6, 2), (0, 3, 2, 1), (4, 5, 6, 7), (0, 4, 7, 3), (1, 2, 6, 5)]
    body_faces = []
    for idx in faces_idx:
        f = bm.faces.new([v[i] for i in idx])
        f.material_index = mat_body
        body_faces.append(f)
    edges = list({e for f in body_faces for e in f.edges})
    res = bmesh.ops.bevel(bm, geom=edges, offset=bevel, offset_type='OFFSET', segments=5, profile=0.5, affect='EDGES', clamp_overlap=True)
    for f in res.get('faces', []):
        f.material_index = mat_body
        f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    box_uv(bm, uv, u_scale=2.2, v_scale=2.2)

    # Pip layouts per face. (value, normal, axis_a, axis_b, [(a,b), ...])
    # +Y = 1, -Y = 6, +Z = 2, -Z = 5, +X = 3, -X = 4
    layouts = [
        (1, (0, 1, 0), (1, 0, 0), (0, 0, 1), [(0.0, 0.0)]),
        (6, (0, -1, 0), (1, 0, 0), (0, 0, 1), [(-0.031, -0.041), (0.031, -0.041), (-0.031, 0.0), (0.031, 0.0), (-0.031, 0.041), (0.031, 0.041)]),
        (2, (0, 0, 1), (1, 0, 0), (0, 1, 0), [(-0.031, -0.033), (0.031, 0.033)]),
        (5, (0, 0, -1), (1, 0, 0), (0, 1, 0), [(-0.032, -0.037), (0.032, -0.037), (0.0, 0.0), (-0.032, 0.037), (0.032, 0.037)]),
        (3, (1, 0, 0), (0, 0, 1), (0, 1, 0), [(-0.032, -0.033), (0.0, 0.0), (0.032, 0.033)]),
        (4, (-1, 0, 0), (0, 0, 1), (0, 1, 0), [(-0.032, -0.036), (0.032, -0.036), (-0.032, 0.036), (0.032, 0.036)]),
    ]
    for value, normal, aa, bb, pips in layouts:
        n = Vector(normal)
        a = Vector(aa)
        b = Vector(bb)
        base = n * (h - 0.0035)
        for (pa, pb) in pips:
            center = base + a * pa + b * pb
            add_pip(bm, (center.x, center.y, center.z), normal, mat_pip)

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    obj = new_object("Die", bm)
    slot(obj, "die_body", (0.92, 0.88, 0.8), 0.3)
    slot(obj, "die_pip", (0.02, 0.018, 0.016), 0.35)
    export_glb("die.glb", [obj])


# ---------------------------------------------------------------------------
# 5. Leather dice cup
# ---------------------------------------------------------------------------

def build_cup():
    reset_scene()
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    mat_leather, mat_inner, mat_brass = 0, 1, 2

    # Closed profile: outer bottom -> outer wall -> lip -> inner wall -> inner bottom.
    outer = [
        (0.000, 0.000), (0.168, 0.000), (0.186, 0.014), (0.196, 0.060),
        (0.195, 0.130), (0.187, 0.210), (0.190, 0.310), (0.204, 0.420),
        (0.219, 0.540), (0.229, 0.604), (0.235, 0.620), (0.238, 0.628),
    ]
    lip_to_inner = [(0.233, 0.6335), (0.225, 0.631)]
    inner = [
        (0.213, 0.602), (0.200, 0.520), (0.186, 0.400), (0.172, 0.300),
        (0.168, 0.200), (0.170, 0.130), (0.173, 0.080), (0.150, 0.060),
        (0.060, 0.054), (0.000, 0.053),
    ]
    profile = outer + lip_to_inner + inner
    n_outer = len(outer) + len(lip_to_inner)

    def mat_fn(i, r, h):
        if i >= n_outer - 1:
            return mat_inner
        return mat_leather

    def uv_fn(i, u, v):
        return (u * 0.30, v * 1.15)

    lathe(bm, uv, profile, 64, mat_fn, uv_fn=uv_fn)

    # Decorative brass bands around the cup (thin strips hugging the outer wall).
    def band(yc, r_at, half_h=0.0085, thick=0.006):
        prof = [(r_at - 0.001, yc - half_h), (r_at + thick, yc - half_h * 0.8),
                (r_at + thick, yc + half_h * 0.8), (r_at - 0.001, yc + half_h)]
        lathe(bm, uv, prof, 64, lambda i, r, h: mat_brass, uv_fn=lambda i, u, v: (u * 0.3, v * 1.15))

    band(0.078, 0.1985)
    band(0.565, 0.2245)
    band(0.606, 0.2305, half_h=0.006, thick=0.005)

    obj = new_object("Cup", bm)
    slot(obj, "cup_leather", (0.16, 0.07, 0.035), 0.52)
    slot(obj, "cup_inner", (0.055, 0.03, 0.02), 0.92)
    slot(obj, "brass", (0.72, 0.48, 0.2), 0.28, 1.0)
    export_glb("cup.glb", [obj])


# ---------------------------------------------------------------------------
# 6. Round valet tray for captured / borne-off checkers
# ---------------------------------------------------------------------------

def build_tray():
    reset_scene()
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    mat_leather, mat_felt = 0, 1

    profile = [
        (0.000, 0.000), (0.420, 0.000), (0.462, 0.022), (0.474, 0.070),
        (0.466, 0.098), (0.440, 0.104), (0.424, 0.084), (0.412, 0.048),
        (0.385, 0.030), (0.330, 0.024), (0.000, 0.024),
    ]

    def mat_fn(i, r, h):
        # Top surface of the padded floor and its rounded edge is felt.
        return mat_felt if (i >= 8) else mat_leather

    lathe(bm, uv, profile, 64, mat_fn, uv_fn=lambda i, u, v: (u * 0.45, v * 1.2))
    obj = new_object("Tray", bm)
    slot(obj, "tray_leather", (0.12, 0.05, 0.028), 0.55)
    slot(obj, "tray_felt", (0.07, 0.045, 0.032), 0.95)
    export_glb("tray.glb", [obj])


# ---------------------------------------------------------------------------
# 7. Walnut table
# ---------------------------------------------------------------------------

def build_table():
    reset_scene()
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    mat_wood, mat_dark = 0, 1

    # Table top (y from -0.26 to 0).
    top_faces = add_box(bm, -4.75, 4.75, -0.26, 0.0, -2.85, 2.85, mat_wood, bevel=0.085, seg=5)
    # Apron below the top.
    add_box(bm, -4.48, 4.48, -0.46, -0.20, -2.58, 2.58, mat_dark, bevel=0.05, seg=3)

    # Two turned pedestal legs.
    leg_profile = [
        (0.000, -2.22), (0.46, -2.22), (0.52, -2.16), (0.46, -2.08),
        (0.32, -2.02), (0.25, -1.90), (0.27, -1.70), (0.33, -1.55),
        (0.36, -1.42), (0.30, -1.25), (0.24, -1.05), (0.25, -0.85),
        (0.32, -0.68), (0.36, -0.55), (0.32, -0.46), (0.36, -0.40),
        (0.36, -0.30), (0.30, -0.24), (0.000, -0.24),
    ]
    for xc in (-2.85, 2.85):
        lathe(bm, uv, leg_profile, 40, lambda i, r, h: mat_dark, origin=(xc, 0.0, 0.0))

    # Long stretcher bar between pedestals.
    add_box(bm, -2.85, 2.85, -1.92, -1.70, -0.16, 0.16, mat_dark, bevel=0.05, seg=3)

    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    # Box UV with grain running along x on the top; scale differs per axis so wood planks flow lengthwise.
    box_uv(bm, uv, u_scale=0.26, v_scale=0.95)
    obj = new_object("Table", bm)
    slot(obj, "table_wood", (0.22, 0.11, 0.055), 0.35)
    slot(obj, "table_wood_dark", (0.10, 0.05, 0.028), 0.45)
    export_glb("table.glb", [obj])


if __name__ == "__main__":
    build_board_half()
    build_spine()
    build_checker()
    build_die()
    build_cup()
    build_tray()
    build_table()
    print("[narde] all models exported to", OUT)
