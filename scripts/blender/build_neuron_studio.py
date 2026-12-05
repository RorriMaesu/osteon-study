"""Build three high-detail 3D Neuron Studio scenes in Blender 4.5 LTS.

Usage:
  blender --background --disable-autoexec --python-exit-code 1 --python scripts/blender/build_neuron_studio.py -- <output_dir> [backup_dir]

Generates (in glTF Y-up coordinates via anatomical helper B(x, y, z)):
  1. neuron-studio-cell.glb     -- Multipolar neuron with cutaway soma, organelles, AIS,
                                   spiraled myelin lamellae, Schwann cells, nodes & boutons
  2. neuron-studio-membrane.glb -- Phospholipid bilayer with articulated Na+/K+ pump,
                                   K+ leak channel, Nav (m-gate + h-gate), and Kv channel
  3. neuron-studio-synapse.glb  -- Chemical synapse cutaway with Cav channels, SNAREs,
                                   morph-target fusing vesicle, reuptake, enzymes, PSD & receptors
"""

import datetime
import hashlib
import json
import math
import os
from pathlib import Path
import shutil
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1:]
if not ARGS:
    raise ValueError("Provide output directory after --")
OUT_DIR = Path(ARGS[0]).resolve()
BACKUP_DIR = Path(ARGS[1]).resolve() if len(ARGS) > 1 else None
OUT_DIR.mkdir(parents=True, exist_ok=True)


def backup_existing(path: Path):
    if not path.is_file() or BACKUP_DIR is None:
        return
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S-%fZ")
    target_dir = BACKUP_DIR / stamp
    target_dir.mkdir(parents=True, exist_ok=True)
    copy_path = target_dir / path.name
    shutil.copy2(path, copy_path)
    if hashlib.sha256(copy_path.read_bytes()).digest() != hashlib.sha256(path.read_bytes()).digest():
        raise OSError(f"Backup verification failed for {path}")


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def B(p):
    """Map anatomical glTF-target (x right, y up, z toward viewer) -> Blender (x, -z, y)."""
    return Vector((float(p[0]), -float(p[2]), float(p[1])))


def from_B(v):
    """Inverse of B(p): Blender Vector -> anatomical (x, y, z)."""
    return Vector((float(v.x), float(v.z), -float(v.y)))


def srgb_to_linear(c):
    return c / 12.92 if c < 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear(hex_str):
    h = hex_str.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


def make_material(name, hex_color, roughness=0.52, metallic=0.0, alpha=1.0,
                  emission_hex=None, emission_strength=0.0, use_vcol=True):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    rgb = hex_to_linear(hex_color)
    mat.diffuse_color = (*rgb, alpha)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND"
    if use_vcol:
        vcol = nt.nodes.new("ShaderNodeVertexColor")
        vcol.layer_name = "Col"
        nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
    if emission_hex and emission_strength > 0.0:
        er, eg, eb = hex_to_linear(emission_hex)
        bsdf.inputs["Emission Color"].default_value = (er, eg, eb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def paint_organic_vcol(mesh_data, base_hex, amp=0.08, freq=5.5, seed=0.0):
    """Bake subtle multi-frequency organic cellular mottling into vertex color layer 'Col'."""
    br, bg, bb = hex_to_linear(base_hex)
    layer = mesh_data.color_attributes.get("Col")
    if layer is None:
        layer = mesh_data.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
    verts = mesh_data.vertices
    for poly in mesh_data.polygons:
        for loop_idx in poly.loop_indices:
            v = verts[mesh_data.loops[loop_idx].vertex_index].co
            n1 = math.sin(v.x * freq + seed) * math.cos(v.y * (freq * 1.13) - seed * 0.7) * math.sin(v.z * (freq * 0.91) + seed * 1.3)
            n2 = 0.45 * math.sin(v.x * freq * 2.4 + v.z * 3.1 + seed * 2.1)
            factor = 1.0 + amp * (n1 + n2)
            r = min(1.0, max(0.0, br * factor))
            g = min(1.0, max(0.0, bg * factor))
            b = min(1.0, max(0.0, bb * factor))
            layer.data[loop_idx].color = (r, g, b, 1.0)


def create_mesh_object(name, bm, mat, label, hex_color, amp=0.07, freq=5.0, seed=0.0,
                       smooth=True, part_id=None, extras=None):
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh_data = bpy.data.meshes.new(name)
    bm.to_mesh(mesh_data)
    bm.free()
    for poly in mesh_data.polygons:
        poly.use_smooth = smooth
    paint_organic_vcol(mesh_data, hex_color, amp=amp, freq=freq, seed=seed)
    mesh_data.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh_data)
    bpy.context.collection.objects.link(obj)
    obj["teachingLabel"] = label
    obj["partId"] = part_id or name.lower().replace("_", "-")
    if extras:
        for k, v in extras.items():
            obj[k] = v
    return obj


def bm_add_tube(bm, points, radii, rings=14, cap_start=True, cap_end=True, arc=2 * math.pi):
    pts = [Vector(p) for p in points]
    if len(pts) < 2:
        return
    open_arc = arc < 2 * math.pi - 1e-4
    width = rings + 1 if open_arc else rings
    ring_verts = []
    radial = None
    for j, p in enumerate(pts):
        tangent = (pts[min(j + 1, len(pts) - 1)] - pts[max(j - 1, 0)]).normalized()
        if tangent.length < 1e-7:
            tangent = Vector((1, 0, 0))
        if j == 0:
            ref = Vector((0, 0, 1)) if abs(tangent.z) < 0.92 else Vector((0, 1, 0))
        else:
            ref = radial
            if abs(tangent.dot(ref)) > 0.96:
                ref = Vector((0, 1, 0)) if abs(tangent.y) < 0.92 else Vector((1, 0, 0))
        radial = (ref - tangent * tangent.dot(ref)).normalized()
        perp = tangent.cross(radial).normalized()
        t = j / (len(pts) - 1)
        rad = radii(t) if callable(radii) else radii
        row = []
        for s in range(width):
            ang = (math.pi - arc * 0.5 if open_arc else 0.0) + arc * s / rings
            pos = p + rad * (radial * math.cos(ang) + perp * math.sin(ang))
            row.append(bm.verts.new(B(pos)))
        ring_verts.append(row)
    for j in range(1, len(pts)):
        r0, r1 = ring_verts[j - 1], ring_verts[j]
        for s in range(rings):
            s2 = s + 1 if open_arc else (s + 1) % rings
            bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))
    if not open_arc:
        if cap_start:
            c0 = bm.verts.new(B(pts[0]))
            r0 = ring_verts[0]
            for s in range(rings):
                bm.faces.new((c0, r0[(s + 1) % rings], r0[s]))
        if cap_end:
            c1 = bm.verts.new(B(pts[-1]))
            r1 = ring_verts[-1]
            for s in range(rings):
                bm.faces.new((c1, r1[s], r1[(s + 1) % rings]))


def bm_add_ellipsoid(bm, center, radii, u_segs=20, v_segs=14, noise_amp=0.0, seed=0.0,
                     cut_z_max=None, rot_euler=(0.0, 0.0, 0.0)):
    """Add an organic ellipsoid (optionally sliced open at +Z with a clean flat rim)."""
    cx, cy, cz = center
    rx, ry, rz = radii
    rot = Euler(rot_euler, "XYZ").to_matrix()
    verts = []
    for i in range(v_segs + 1):
        theta = math.pi * i / v_segs
        st, ct = math.sin(theta), math.cos(theta)
        row = []
        for j in range(u_segs):
            phi = 2 * math.pi * j / u_segs
            mod = 1.0
            if noise_amp > 0.0:
                mod += noise_amp * (
                    0.6 * math.sin(3 * phi + seed) * (st ** 2)
                    + 0.4 * math.cos(5 * phi - 2 * theta + seed * 1.7) * st
                )
            local = Vector((rx * st * math.cos(phi) * mod,
                            ry * ct * mod,
                            rz * st * math.sin(phi) * mod))
            p = rot @ local + Vector((cx, cy, cz))
            if cut_z_max is not None and p.z > cut_z_max:
                p.z = cut_z_max
            row.append(p)
        verts.append(row)
    bm_rows = [[bm.verts.new(B(p)) for p in row] for row in verts]
    for i in range(v_segs):
        for j in range(u_segs):
            jn = (j + 1) % u_segs
            v0, v1, v2, v3 = bm_rows[i][j], bm_rows[i][jn], bm_rows[i + 1][jn], bm_rows[i + 1][j]
            if len({v0, v1, v2, v3}) >= 3:
                try:
                    bm.faces.new((v0, v1, v2, v3))
                except ValueError:
                    pass


def bm_add_sphere(bm, center, radius, segs=18, rings=12):
    mat = Matrix.Translation(B(center)) @ Matrix.Scale(radius, 4)
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=mat)


def bm_add_ring_protein(bm, center, axis_vec, outer_r, inner_r, height, subunits=5, bulge=0.22):
    """Multi-subunit transmembrane barrel protein aligned along axis_vec."""
    axis = Vector(axis_vec).normalized()
    ref = Vector((1, 0, 0)) if abs(axis.x) < 0.9 else Vector((0, 0, 1))
    u = (ref - axis * axis.dot(ref)).normalized()
    v = axis.cross(u).normalized()
    c = Vector(center)
    ring_r = (outer_r + inner_r) * 0.5
    sub_r = (outer_r - inner_r) * 0.52
    for s in range(subunits):
        ang = 2 * math.pi * s / subunits
        dir_r = u * math.cos(ang) + v * math.sin(ang)
        pts = []
        for k in range(7):
            t = k / 6.0
            y_off = (t - 0.5) * height
            flare = 1.0 + bulge * (abs(t - 0.5) * 2.0) ** 1.8
            pts.append(c + axis * y_off + dir_r * (ring_r * flare))
        bm_add_tube(bm, pts, lambda t: sub_r * (0.82 + 0.28 * math.sin(math.pi * t)), rings=10)


def bm_add_cutaway_dome(bm, center, radii, thickness, cut_dir=(0.18, 0.14, 0.97),
                        cut_dot=0.22, u_segs=44, v_segs=28, lump_fn=None):
    """Build a closed double-walled organic shell sliced cleanly open facing cut_dir."""
    c = Vector(center)
    n_cut = Vector(cut_dir).normalized()
    rx, ry, rz = radii

    def surface_pt(theta, phi, scale_r):
        st, ct = math.sin(theta), math.cos(theta)
        d = Vector((st * math.cos(phi), ct, st * math.sin(phi)))
        lump = lump_fn(d) if lump_fn else 1.0
        return Vector((
            c.x + d.x * rx * scale_r * lump,
            c.y + d.y * ry * scale_r * lump,
            c.z + d.z * rz * scale_r * lump,
        )), d

    # Build oriented frame around cut_dir so rim is a clean circle in spherical angles
    ref = Vector((0, 1, 0)) if abs(n_cut.y) < 0.9 else Vector((1, 0, 0))
    t1 = ref.cross(n_cut).normalized()
    t2 = n_cut.cross(t1).normalized()
    alpha_start = math.acos(max(-0.95, min(0.95, cut_dot)))

    def frame_pt(alpha, phi, scale_r):
        sa, ca = math.sin(alpha), math.cos(alpha)
        d = n_cut * ca + (t1 * math.cos(phi) + t2 * math.sin(phi)) * sa
        lump = lump_fn(d) if lump_fn else 1.0
        return Vector((
            c.x + d.x * rx * scale_r * lump,
            c.y + d.y * ry * scale_r * lump,
            c.z + d.z * rz * scale_r * lump,
        ))

    outer_grid = []
    inner_grid = []
    inner_scale = max(0.55, 1.0 - thickness / max(rx, ry, rz))
    for i in range(v_segs + 1):
        alpha = alpha_start + (math.pi - alpha_start) * i / v_segs
        o_row, i_row = [], []
        for j in range(u_segs):
            phi = 2 * math.pi * j / u_segs
            o_row.append(bm.verts.new(B(frame_pt(alpha, phi, 1.0))))
            i_row.append(bm.verts.new(B(frame_pt(alpha, phi, inner_scale))))
        outer_grid.append(o_row)
        inner_grid.append(i_row)

    for i in range(v_segs):
        for j in range(u_segs):
            jn = (j + 1) % u_segs
            bm.faces.new((outer_grid[i][j], outer_grid[i][jn], outer_grid[i + 1][jn], outer_grid[i + 1][j]))
            bm.faces.new((inner_grid[i][j], inner_grid[i + 1][j], inner_grid[i + 1][jn], inner_grid[i][jn]))

    # Connect cutaway rim smoothly with beveled collar
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        bm.faces.new((outer_grid[0][j], inner_grid[0][j], inner_grid[0][jn], outer_grid[0][jn]))

    # Cap bottom pole
    o_pole = bm.verts.new(B(frame_pt(math.pi, 0.0, 1.0)))
    i_pole = bm.verts.new(B(frame_pt(math.pi, 0.0, inner_scale)))
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        bm.faces.new((outer_grid[-1][j], outer_grid[-1][jn], o_pole))
        bm.faces.new((inner_grid[-1][jn], inner_grid[-1][j], i_pole))


def catmull_rom(pts, samples_per_seg=7):
    pts = [Vector(p) for p in pts]
    if len(pts) < 2:
        return pts
    ext = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for s in range(samples_per_seg):
            t = s / samples_per_seg
            t2, t3 = t * t, t * t * t
            pos = 0.5 * (
                2 * p1
                + (-p0 + p2) * t
                + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
            )
            out.append(pos)
    out.append(pts[-1])
    return out


def export_glb(filename: str):
    path = OUT_DIR / filename
    backup_existing(path)
    staging = path.with_suffix(".staging.glb")
    bpy.ops.export_scene.gltf(
        filepath=str(staging),
        export_format="GLB",
        export_extras=True,
        export_morph=True,
        export_normals=True,
        export_texcoords=False,
        export_materials="EXPORT",
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_yup=True,
    )
    if staging.stat().st_size < 10000:
        raise RuntimeError(f"Exported GLB unexpectedly small: {staging}")
    os.replace(staging, path)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()[:16]
    verts = sum(len(o.data.vertices) for o in bpy.context.scene.objects if o.type == "MESH")
    polys = sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type == "MESH")
    print(f"BUILT {path.name}: {path.stat().st_size} bytes, {verts} verts, {polys} polys, sha256={digest}")


# ==============================================================================
# SCENE 1: WHOLE MULTIPOLAR NEURON (neuron-studio-cell.glb)
# ==============================================================================
def build_neuron_cell():
    reset_scene()
    soma_c = Vector((-2.35, 0.0, 0.0))

    def axon_center(x):
        """Smooth organic centerline from axon hillock (-1.80) to telodendria (+2.62)."""
        u = (x + 1.80) / 4.42
        return Vector((
            x,
            0.055 * math.sin(u * math.pi * 1.65),
            0.035 * math.cos(u * math.pi * 1.45) - 0.02,
        ))

    def axon_radius(x):
        if x < -1.36:
            # Hillock taper from soma (-1.82) to AIS (-1.36)
            t = max(0.0, min(1.0, (x + 1.82) / 0.46))
            return 0.29 * ((1.0 - t) ** 1.7) + 0.088
        if x < -0.96:
            # AIS subtle narrowing
            t = (x + 1.36) / 0.40
            return 0.088 - 0.012 * t
        return 0.076 - 0.008 * max(0.0, (x + 0.96) / 3.60)

    # 1. Soma cutaway shell
    mat_soma = make_material("MatSoma", "#d48372", roughness=0.46)
    bm = bmesh.new()

    def soma_lump(d):
        # Flare slightly toward axon hillock (+X) and major dendrite roots
        hillock_flare = 0.22 * max(0.0, d.x) ** 3
        lobe = 0.06 * math.sin(4 * math.atan2(d.y, d.z) + 0.4) * (1.0 - abs(d.x) * 0.5)
        return 1.0 + hillock_flare + lobe

    bm_add_cutaway_dome(bm, soma_c, (0.62, 0.56, 0.54), thickness=0.048,
                        cut_dir=(0.14, 0.08, 0.985), cut_dot=0.22, lump_fn=soma_lump)
    create_mesh_object("Cell_body_Soma", bm, mat_soma, "Cell body (Soma)", "#d48372",
                       amp=0.10, freq=6.0, seed=1.1, part_id="soma")

    # 2. Nucleus & Nucleolus inside soma cutaway
    mat_nuc = make_material("MatNucleus", "#866bb5", roughness=0.42, alpha=0.92)
    bm = bmesh.new()
    nuc_c = soma_c + Vector((-0.03, 0.02, -0.02))
    bm_add_cutaway_dome(bm, nuc_c, (0.24, 0.23, 0.23), thickness=0.024,
                        cut_dir=(0.25, 0.16, 0.95), cut_dot=0.28, u_segs=32, v_segs=20)
    # Nuclear pore rings across outer envelope
    for k in range(22):
        phi = k * 2.39996
        yy = 1.0 - (k / 21.0) * 1.7
        rr = math.sqrt(max(0.0, 1.0 - yy * yy))
        d = Vector((rr * math.cos(phi), yy, rr * math.sin(phi)))
        if d.dot(Vector((0.25, 0.16, 0.95))) < 0.20:
            bm_add_sphere(bm, nuc_c + d * 0.235, 0.016, segs=8, rings=6)
    create_mesh_object("Nucleus", bm, mat_nuc, "Nucleus", "#866bb5", amp=0.09, freq=9.0, seed=2.4)

    mat_ncl = make_material("MatNucleolus", "#563b84", roughness=0.58)
    bm = bmesh.new()
    bm_add_ellipsoid(bm, nuc_c + Vector((-0.02, 0.01, 0.01)), (0.086, 0.082, 0.084),
                     u_segs=18, v_segs=12, noise_amp=0.06, seed=3.1)
    create_mesh_object("Nucleolus", bm, mat_ncl, "Nucleolus", "#563b84", amp=0.12, freq=11.0, seed=3.2)

    # 3. Nissl bodies (Rough ER) & Golgi apparatus
    mat_nissl = make_material("MatNissl", "#5ca8bf", roughness=0.45)
    bm = bmesh.new()
    nissl_arcs = [
        (Vector((-0.34, 0.21, 0.04)), 0.15, 0.4, 2.3),
        (Vector((-0.38, -0.14, 0.05)), 0.17, 2.8, 4.7),
        (Vector((-0.14, -0.31, 0.03)), 0.14, 3.6, 5.5),
        (Vector((-0.10, 0.32, 0.02)), 0.13, 0.7, 2.6),
    ]
    for offset, arc_r, a0, a1 in nissl_arcs:
        for layer in range(3):
            r_cur = arc_r + layer * 0.032
            pts = [
                soma_c + offset + Vector((r_cur * math.cos(a0 + (a1 - a0) * t),
                                          r_cur * math.sin(a0 + (a1 - a0) * t),
                                          0.035 * math.sin(t * math.pi)))
                for t in [k / 8.0 for k in range(9)]
            ]
            bm_add_tube(bm, pts, lambda t: 0.014 * (0.65 + 0.5 * math.sin(math.pi * t)), rings=8)
    create_mesh_object("Nissl_bodies", bm, mat_nissl, "Nissl bodies (Rough ER)", "#5ca8bf",
                       amp=0.08, freq=12.0, seed=4.2)

    mat_golgi = make_material("MatGolgi", "#e6b85c", roughness=0.42)
    bm = bmesh.new()
    for layer in range(4):
        pts = [
            soma_c + Vector((0.20 + layer * 0.028, -0.14 + 0.28 * t, 0.05 + 0.03 * math.sin(math.pi * t)))
            for t in [k / 7.0 for k in range(8)]
        ]
        bm_add_tube(bm, pts, lambda t: 0.014 * (0.7 + 0.55 * math.sin(math.pi * t)), rings=8)
    create_mesh_object("Golgi_apparatus", bm, mat_golgi, "Golgi apparatus", "#e6b85c",
                       amp=0.06, freq=10.0, seed=5.0)

    # 4. Mitochondria (in soma, hillock, axon cutaway & terminals)
    mat_mito = make_material("MatMitochondria", "#e56d50", roughness=0.40)
    bm = bmesh.new()
    mito_specs = [
        (soma_c + Vector((-0.26, 0.34, 0.08)), (0.085, 0.034, 0.034), (0.2, 0.1, 0.7)),
        (soma_c + Vector((0.26, 0.22, 0.09)), (0.090, 0.035, 0.035), (-0.1, 0.2, -0.5)),
        (soma_c + Vector((0.18, -0.26, 0.08)), (0.082, 0.033, 0.033), (0.15, -0.1, 0.4)),
        (soma_c + Vector((-0.34, -0.26, -0.05)), (0.075, 0.032, 0.032), (0.1, 0.2, 1.1)),
        (axon_center(-1.54) + Vector((0, -0.02, 0.03)), (0.070, 0.026, 0.026), (0.0, 0.0, -0.15)),
        (axon_center(0.22) + Vector((0, 0.015, 0.01)), (0.072, 0.022, 0.022), (0.0, 0.0, 0.1)),
        (axon_center(0.49) + Vector((0, -0.015, 0.01)), (0.072, 0.022, 0.022), (0.0, 0.0, -0.08)),
        (Vector((3.28, 0.11, 0.09)), (0.078, 0.029, 0.029), (0.1, -0.1, 0.12)),
        (Vector((3.10, -0.34, 0.22)), (0.068, 0.026, 0.026), (0.2, 0.1, -0.35)),
    ]
    for pos, rad, rot in mito_specs:
        bm_add_ellipsoid(bm, pos, rad, u_segs=14, v_segs=10, rot_euler=rot, cut_z_max=pos.z + rad[2] * 0.42)
    create_mesh_object("Mitochondria", bm, mat_mito, "Mitochondria", "#e56d50", amp=0.12, freq=14.0, seed=6.1)

    # 5. Cytoskeleton microtubules running soma -> AIS -> axon -> terminals
    mat_cyto = make_material("MatCytoskeleton", "#9ad1c4", roughness=0.45)
    bm = bmesh.new()
    for idx, (dy, dz) in enumerate([(0.022, 0.016), (-0.022, 0.014), (0.005, -0.022), (-0.016, -0.016)]):
        pts = [soma_c + Vector((-0.18 + 0.08 * idx, dy * 6.0, dz * 4.0))]
        for k in range(28):
            x = -1.75 + 4.35 * (k / 27.0)
            c = axon_center(x)
            scale = 1.0 if x > -1.3 else 1.0 + 1.8 * ((-1.3 - x) / 0.45)
            twist = idx * 1.57 + x * 0.9
            pts.append(c + Vector((0.0, scale * 0.024 * math.cos(twist), scale * 0.024 * math.sin(twist))))
        bm_add_tube(bm, pts, 0.008, rings=6)
    create_mesh_object("Cytoskeleton_microtubules", bm, mat_cyto, "Microtubule cytoskeleton", "#9ad1c4",
                       amp=0.05, freq=8.0, seed=7.0)

    # 6. Dendrites & dendritic spines + upstream presynaptic terminals
    mat_dend = make_material("MatDendrites", "#9dc2a5", roughness=0.48)
    bm_dend = bmesh.new()
    bm_inputs = bmesh.new()
    dend_specs = [
        ((-1.00, 0.12, 0.05), 1.48, 0.105, True),
        ((-0.82, 0.68, -0.18), 1.42, 0.098, True),
        ((-0.24, 0.94, 0.12), 1.32, 0.092, False),
        ((0.36, 0.88, -0.26), 1.24, 0.085, False),
        ((-0.74, -0.68, 0.16), 1.40, 0.096, True),
        ((-0.14, -0.94, -0.20), 1.28, 0.088, False),
        ((0.40, -0.78, 0.24), 1.18, 0.080, False),
        ((-0.66, -0.06, -0.74), 1.32, 0.090, False),
    ]
    spine_targets = []
    for i, (raw_dir, length, r0, make_input) in enumerate(dend_specs):
        d = Vector(raw_dir).normalized()
        perp1 = Vector((-d.y, d.x, 0.28 * ((i % 3) - 1))).normalized()
        perp2 = d.cross(perp1).normalized()
        # Main curved trunk
        trunk_pts = catmull_rom([
            soma_c + d * 0.42,
            soma_c + d * (length * 0.38) + perp1 * (0.09 * (1 if i % 2 == 0 else -1)),
            soma_c + d * (length * 0.72) - perp2 * 0.07,
            soma_c + d * length + perp1 * 0.06,
        ], samples_per_seg=6)
        bm_add_tube(bm_dend, trunk_pts, lambda t, r=r0: r * (1.0 - 0.78 * t) + 0.012, rings=10)
        # Secondary branches
        for sign in (-1.0, 1.0):
            b_start = trunk_pts[len(trunk_pts) // 2]
            b_mid = b_start + (d * 0.28 + perp1 * (0.22 * sign) + perp2 * (0.09 * sign))
            b_end = b_mid + (d * 0.28 + perp1 * (0.24 * sign) - perp2 * (0.07 * sign))
            branch_pts = catmull_rom([b_start, b_mid, b_end], samples_per_seg=5)
            bm_add_tube(bm_dend, branch_pts, lambda t, r=r0 * 0.46: r * (1.0 - 0.76 * t) + 0.008, rings=8)
            # Mushroom dendritic spines along branches
            for st in (0.45, 0.78):
                sp_base = branch_pts[min(len(branch_pts) - 1, int(st * (len(branch_pts) - 1)))]
                sp_dir = (perp1 * sign * 0.65 + Vector((0, 0, 0.75))).normalized()
                sp_tip = sp_base + sp_dir * 0.068
                bm_add_tube(bm_dend, [sp_base, sp_tip], lambda u: 0.008 + 0.011 * (u ** 2), rings=7)
                bm_add_sphere(bm_dend, sp_tip, 0.023, segs=10, rings=7)
                if st > 0.7 and make_input and sign > 0:
                    spine_targets.append((sp_tip, sp_dir))
        # Tertiary fork from main tip
        tip_start = trunk_pts[-4]
        t_end = trunk_pts[-1] + (d * 0.24 + perp2 * 0.16)
        bm_add_tube(bm_dend, [tip_start, (tip_start + t_end) * 0.5 + perp1 * 0.04, t_end],
                    lambda t: 0.026 * (1.0 - 0.68 * t) + 0.007, rings=7)

    # Upstream presynaptic axons & boutons contacting spines + 1 soma inhibitory bouton
    for sp_tip, sp_dir in spine_targets:
        bouton_c = sp_tip + sp_dir * 0.068
        bm_add_ellipsoid(bm_inputs, bouton_c, (0.048, 0.042, 0.042))
        pre_pts = catmull_rom([bouton_c, bouton_c + sp_dir * 0.18 + Vector((-0.12, 0.14, 0.05)),
                               bouton_c + sp_dir * 0.42 + Vector((-0.26, 0.24, 0.02))], 5)
        bm_add_tube(bm_inputs, pre_pts, 0.016, rings=8)
    # Inhibitory (GABA) terminal contacting proximal soma margin
    inh_target = soma_c + Vector((0.12, 0.55, 0.14))
    bm_add_ellipsoid(bm_inputs, inh_target, (0.052, 0.044, 0.044))
    bm_add_tube(bm_inputs, catmull_rom([inh_target, inh_target + Vector((-0.05, 0.24, 0.08)),
                                        inh_target + Vector((-0.18, 0.48, 0.05))], 5), 0.017, rings=8)

    create_mesh_object("Dendrites", bm_dend, mat_dend, "Dendrites & spines", "#9dc2a5",
                       amp=0.08, freq=9.0, seed=8.2,
                       extras={"dendrite_path": [round(v, 4) for p in [soma_c + Vector((-1.4, 0.6, 0.0)), soma_c + Vector((-0.6, 0.22, 0.0)), soma_c] for v in p]})
    create_mesh_object("Upstream_presynaptic_inputs", bm_inputs,
                       make_material("MatUpstreamInputs", "#f5a55d", roughness=0.42),
                       "Upstream presynaptic terminals", "#f5a55d", amp=0.06, freq=8.0, seed=9.1)

    # 7. Axon Hillock & Axon Initial Segment (AIS) + clustered Nav channels
    mat_hill = make_material("MatHillock", "#d9926b", roughness=0.44)
    bm = bmesh.new()
    h_xs = [-1.82 + 0.46 * (k / 14.0) for k in range(15)]
    bm_add_tube(bm, [axon_center(x) for x in h_xs],
                lambda t: axon_radius(-1.82 + 0.46 * t), rings=20, arc=1.42 * math.pi,
                cap_start=False, cap_end=False)
    create_mesh_object("Axon_hillock", bm, mat_hill, "Axon hillock", "#d9926b",
                       amp=0.07, freq=8.0, seed=10.1)

    mat_ais = make_material("MatAIS", "#ebb267", roughness=0.40)
    bm = bmesh.new()
    ais_xs = [-1.36 + 0.40 * (k / 10.0) for k in range(11)]
    bm_add_tube(bm, [axon_center(x) for x in ais_xs],
                lambda t: axon_radius(-1.36 + 0.40 * t), rings=18, cap_start=False, cap_end=False)
    create_mesh_object("Axon_initial_segment", bm, mat_ais, "Axon initial segment (AIS)", "#ebb267",
                       amp=0.06, freq=12.0, seed=11.0)

    mat_ch_ais = make_material("MatChannelsAIS", "#ffd06b", roughness=0.35, metallic=0.08)
    bm = bmesh.new()
    for k in range(20):
        x = -1.32 + 0.32 * ((k % 5) / 4.0)
        ang = 2 * math.pi * (k * 0.618033)
        c = axon_center(x)
        r = axon_radius(x)
        axis = Vector((0.0, math.cos(ang), math.sin(ang)))
        bm_add_ring_protein(bm, c + axis * r, axis, 0.022, 0.007, 0.030, subunits=4, bulge=0.15)
    create_mesh_object("Initial_segment_Na_channels", bm, mat_ch_ais,
                       "Voltage-gated Na+ channel cluster (AIS)", "#ffd06b", amp=0.04, freq=15.0, seed=11.5)

    # 8. Continuous Axon (Axolemma) with cutaway section inside Internode 2
    mat_axon = make_material("MatAxon", "#e0be7a", roughness=0.43)
    bm = bmesh.new()
    segs = [(-0.96, -0.02, 2 * math.pi), (-0.02, 0.68, 1.38 * math.pi), (0.68, 2.66, 2 * math.pi)]
    all_axon_pts = []
    for x0, x1, arc in segs:
        xs = [x0 + (x1 - x0) * (k / 18.0) for k in range(19)]
        pts = [axon_center(x) for x in xs]
        bm_add_tube(bm, pts, lambda t, a=x0, b=x1: axon_radius(a + (b - a) * t),
                    rings=16, arc=arc, cap_start=False, cap_end=False)
    axon_spine = [axon_center(-1.80 + 4.46 * (k / 64.0)) for k in range(65)]
    create_mesh_object("Axon_axolemma", bm, mat_axon, "Axon (Axolemma)", "#e0be7a",
                       amp=0.06, freq=9.0, seed=12.0,
                       extras={"axon_path": [round(v, 4) for p in axon_spine for v in p]})

    # 9. Myelin Sheaths (4 internodes; internode 2 has longitudinal cutaway showing 5 spiraled lamellae)
    internodes = [(-0.90, -0.14), (-0.02, 0.68), (0.80, 1.54), (1.66, 2.42)]
    mat_myelin = make_material("MatMyelin", "#8bc4d6", roughness=0.38, alpha=0.92)
    bm_mye = bmesh.new()
    bm_schw = bmesh.new()
    for idx, (a, b) in enumerate(internodes):
        xs = [a + (b - a) * (k / 18.0) for k in range(19)]
        pts = [axon_center(x) for x in xs]
        is_cut = (idx == 1)
        if is_cut:
            # 5 concentric cutaway myelin lamellae layers
            for layer in range(5):
                r_off = 0.015 + layer * 0.016
                bm_add_tube(bm_mye, pts,
                            lambda t, x0=a, x1=b, ro=r_off: axon_radius(x0 + (x1 - x0) * t) + ro * (0.35 + 0.65 * math.sin(math.pi * t) ** 0.35),
                            rings=20, arc=1.36 * math.pi, cap_start=False, cap_end=False)
        else:
            bm_add_tube(bm_mye, pts,
                        lambda t, x0=a, x1=b: axon_radius(x0 + (x1 - x0) * t) + 0.088 * (0.28 + 0.72 * math.sin(math.pi * t) ** 0.32),
                        rings=22, arc=2 * math.pi, cap_start=True, cap_end=True)
        # Outer Schwann cell cytoplasmic collar + flattened Schwann nucleus pocket on top (+Y)
        mid_x = (a + b) * 0.5
        mid_c = axon_center(mid_x)
        nuc_pos = mid_c + Vector((0.0, 0.165, -0.02 if is_cut else 0.02))
        bm_add_ellipsoid(bm_schw, nuc_pos, (0.115, 0.036, 0.048), u_segs=14, v_segs=10, noise_amp=0.05, seed=idx + 1.0)
        # Thin outer neurilemma band wrapping the internode middle
        collar_xs = [mid_x - 0.14 + 0.28 * (k / 8.0) for k in range(9)]
        bm_add_tube(bm_schw, [axon_center(x) for x in collar_xs],
                    lambda t, x0=mid_x - 0.14: axon_radius(x0 + 0.28 * t) + 0.092,
                    rings=18, arc=1.36 * math.pi if is_cut else 2 * math.pi, cap_start=False, cap_end=False)

    create_mesh_object("Myelin_sheath", bm_mye, mat_myelin, "Myelin sheath (Lamellae)", "#8bc4d6",
                       amp=0.07, freq=10.0, seed=13.0)
    create_mesh_object("Schwann_cells", bm_schw, make_material("MatSchwann", "#6db8a8", roughness=0.45),
                       "Schwann cells & nuclei", "#6db8a8", amp=0.08, freq=9.0, seed=14.0)

    # 10. Nodes of Ranvier + Nodal Ion Channels
    nodes_intervals = [(-0.14, -0.02), (0.68, 0.80), (1.54, 1.66)]
    mat_node = make_material("MatNodes", "#f2b85e", roughness=0.35)
    bm_nodes = bmesh.new()
    bm_nch = bmesh.new()
    node_centers = []
    for n_idx, (a, b) in enumerate(nodes_intervals):
        xs = [a + (b - a) * (k / 6.0) for k in range(7)]
        pts = [axon_center(x) for x in xs]
        bm_add_tube(bm_nodes, pts, lambda t, x0=a, x1=b: axon_radius(x0 + (x1 - x0) * t) + 0.008,
                    rings=16, cap_start=False, cap_end=False)
        mid_x = (a + b) * 0.5
        nc = axon_center(mid_x)
        node_centers.append(nc)
        r = axon_radius(mid_x) + 0.008
        for k in range(10):
            ang = 2 * math.pi * k / 10.0
            axis = Vector((0.0, math.cos(ang), math.sin(ang)))
            bm_add_ring_protein(bm_nch, nc + axis * r, axis, 0.020, 0.006, 0.026, subunits=4, bulge=0.14)

    create_mesh_object("Nodes_of_Ranvier", bm_nodes, mat_node, "Nodes of Ranvier", "#f2b85e",
                       amp=0.05, freq=12.0, seed=15.0,
                       extras={"node_centers": [round(v, 4) for p in node_centers for v in p]})
    create_mesh_object("Nodal_ion_channels", bm_nch, make_material("MatNodeChannels", "#ffd878", roughness=0.32, metallic=0.08),
                       "Nodal voltage-gated Na+/K+ channels", "#ffd878", amp=0.04, freq=14.0, seed=15.5)

    # 11. Axon Terminals (Telodendria) + hero cutaway terminal bouton & synaptic vesicles
    mat_term = make_material("MatTerminals", "#cc8e77", roughness=0.44)
    bm_term = bmesh.new()
    bm_ves = bmesh.new()
    root = axon_center(2.62)
    boutons = [
        (Vector((3.42, 0.14, 0.08)), True),
        (Vector((3.28, 0.58, -0.20)), False),
        (Vector((3.22, -0.44, 0.28)), False),
        (Vector((3.18, -0.58, -0.28)), False),
        (Vector((3.10, 0.34, 0.42)), False),
    ]
    terminal_paths = []
    for idx, (tip, hero_cut) in enumerate(boutons):
        fork = root.lerp(tip, 0.48) + Vector((0.0, 0.04 * (1 if idx % 2 == 0 else -1), 0.02))
        pts = catmull_rom([root, fork, tip], samples_per_seg=6)
        bm_add_tube(bm_term, pts, lambda t: 0.056 * (1.0 - 0.56 * t) + 0.018, rings=10)
        if hero_cut:
            bm_add_cutaway_dome(bm_term, tip, (0.14, 0.115, 0.11), thickness=0.018,
                                cut_dir=(0.15, 0.05, 0.985), cut_dot=0.25, u_segs=26, v_segs=16)
            for v_off in [(-0.04, 0.02, 0.01), (0.02, 0.04, -0.02), (0.05, -0.02, 0.01),
                          (-0.02, -0.04, 0.02), (0.04, 0.01, 0.03), (-0.05, -0.01, -0.02)]:
                bm_add_sphere(bm_ves, tip + Vector(v_off), 0.021, segs=10, rings=7)
        else:
            bm_add_ellipsoid(bm_term, tip, (0.095, 0.078, 0.075), noise_amp=0.04, seed=idx + 2.0)
        terminal_paths.append([round(v, 4) for p in pts for v in p])

    create_mesh_object("Axon_terminals", bm_term, mat_term, "Axon terminals (Boutons)", "#cc8e77",
                       amp=0.07, freq=9.0, seed=16.0, extras={"terminal_paths": terminal_paths})
    create_mesh_object("Terminal_vesicles", bm_ves, make_material("MatTermVes", "#f7ba59", roughness=0.35),
                       "Synaptic vesicles in terminal", "#f7ba59", amp=0.05, freq=14.0, seed=16.5)

    export_glb("neuron-studio-cell.glb")


# ==============================================================================
# SCENE 2: MEMBRANE & ION CHANNEL CUTAWAY (neuron-studio-membrane.glb)
# ==============================================================================
def build_membrane_cutaway():
    reset_scene()
    # Membrane spans X: [-1.72, 1.72], Z: [-0.62, 0.54], Y: [-0.26, 0.26]
    protein_holes = [(-1.18, 0.0, 0.24), (-0.42, 0.0, 0.19), (0.34, 0.0, 0.25), (1.14, 0.0, 0.22)]

    def inside_protein(x, z):
        for hx, hz, hr in protein_holes:
            if math.hypot(x - hx, z - hz) < hr:
                return True
        return False

    # 1. Phospholipid bilayer heads (top ECF leaflet + bottom ICF leaflet) & hydrophobic tails
    mat_heads = make_material("MatLipidHeads", "#dfbc87", roughness=0.40)
    mat_tails = make_material("MatLipidTails", "#87765c", roughness=0.62)
    bm_heads = bmesh.new()
    bm_tails = bmesh.new()

    step = 0.122
    row_i = 0
    z = -0.56
    while z <= 0.48:
        x_off = (step * 0.5) if (row_i % 2) else 0.0
        x = -1.64 + x_off
        while x <= 1.64:
            if not inside_protein(x, z):
                wave_y = 0.015 * math.sin(x * 2.1 + z * 1.9)
                for side in (-1.0, 1.0):
                    hy = side * 0.25 + wave_y
                    bm_add_sphere(bm_heads, (x, hy, z), 0.048, segs=8, rings=5)
                    # Twin fatty-acid tails pointing toward membrane core
                    for tx in (-0.017, 0.017):
                        t_pts = [
                            (x + tx, hy - side * 0.036, z),
                            (x + tx * 1.4 + 0.008 * side, hy - side * 0.125, z + 0.009 * math.sin(x * 7)),
                            (x + tx * 0.8, hy - side * 0.215, z - 0.006 * math.cos(z * 8)),
                        ]
                        bm_add_tube(bm_tails, t_pts, 0.012, rings=4, cap_start=False, cap_end=True)
            x += step
        z += step * 0.88
        row_i += 1

    create_mesh_object("Phospholipid_bilayer_heads", bm_heads, mat_heads,
                       "Phospholipid bilayer (Hydrophilic heads)", "#dfbc87", amp=0.06, freq=9.0, seed=1.0)
    create_mesh_object("Phospholipid_bilayer_tails", bm_tails, mat_tails,
                       "Phospholipid bilayer (Hydrophobic tails)", "#87765c", amp=0.05, freq=12.0, seed=1.4)

    # 2. Na+/K+ ATPase Pump (x = -1.18) + conformational rocker + ATP cue
    px = -1.18
    bm = bmesh.new()
    bm_add_ring_protein(bm, (px, 0.0, 0.0), (0, 1, 0), 0.22, 0.085, 0.64, subunits=4, bulge=0.20)
    create_mesh_object("Na_K_ATPase_pump", bm, make_material("MatPump", "#8b7ae0", roughness=0.38),
                       "Na+/K+ ATPase pump", "#8b7ae0", amp=0.07, freq=8.0, seed=2.0,
                       extras={"pivot": [px, 0.0, 0.0]})

    bm = bmesh.new()
    # Central transport cradle positioned locally around origin, placed at (px, 0, 0) in object space
    bm_add_ellipsoid(bm, (0.0, 0.0, 0.0), (0.085, 0.24, 0.085), u_segs=14, v_segs=10)
    pump_rocker = create_mesh_object("NaK_pump_rocker", bm, make_material("MatPumpRocker", "#b5a7f5", roughness=0.35),
                                     "Na+/K+ pump conformational domain", "#b5a7f5", amp=0.05, freq=10.0, seed=2.2)
    pump_rocker.location = B((px, 0.0, 0.0))

    bm = bmesh.new()
    bm_add_ellipsoid(bm, (px + 0.14, -0.44, 0.06), (0.065, 0.042, 0.042), noise_amp=0.10, seed=2.5)
    create_mesh_object("ATP_binding_site", bm, make_material("MatATP", "#f5d76e", roughness=0.32),
                       "ATP hydrolysis site", "#f5d76e", amp=0.06, freq=11.0, seed=2.7)

    # 3. K+ Leak Channel (x = -0.42)
    lx = -0.42
    bm = bmesh.new()
    bm_add_ring_protein(bm, (lx, 0.0, 0.0), (0, 1, 0), 0.175, 0.068, 0.58, subunits=4, bulge=0.16)
    create_mesh_object("K_leak_channel", bm, make_material("MatKLeak", "#4dc4b0", roughness=0.36),
                       "K+ leak channel", "#4dc4b0", amp=0.06, freq=9.0, seed=3.0,
                       extras={"pore_x": lx})

    # 4. Voltage-gated Na+ Channel (Nav) (x = +0.34) with m-gate leaves & h-gate ball-and-chain
    nx = 0.34
    bm = bmesh.new()
    # Front-cutaway 4-domain pore (open toward +Z camera at 90 deg so m-gate & h-gate internals are clearly visible!)
    for s, ang_deg in enumerate([145, 215, 290, 355]):
        ang = math.radians(ang_deg)
        dir_r = Vector((math.cos(ang), 0.0, math.sin(ang)))
        pts = [
            Vector((nx, (k / 6.0 - 0.5) * 0.66, 0.0)) + dir_r * (0.155 * (1.0 + 0.22 * (abs(k / 6.0 - 0.5) * 2) ** 1.7))
            for k in range(7)
        ]
        bm_add_tube(bm, pts, lambda t: 0.068 * (0.85 + 0.25 * math.sin(math.pi * t)), rings=10)
        # Flanking S4 voltage-sensing paddle helix
        s4_c = Vector((nx, 0.0, 0.0)) + dir_r * 0.245
        bm_add_tube(bm, [s4_c + Vector((0, -0.23, 0)), s4_c + Vector((0, 0.23, 0))], 0.032, rings=8)
    create_mesh_object("Voltage_gated_Na_channel", bm, make_material("MatNav", "#eba148", roughness=0.36),
                       "Voltage-gated Na+ channel (Nav)", "#eba148", amp=0.07, freq=8.0, seed=4.0,
                       extras={"pore_x": nx})

    # Activation gate (m-gate) - 2 symmetric hinged gate doors at y = -0.02 pivoted at nx ± 0.11
    for side_label, sign in (("L", -1.0), ("R", 1.0)):
        bm = bmesh.new()
        bm_add_ellipsoid(bm, (-sign * 0.052, 0.0, 0.0), (0.056, 0.028, 0.062), u_segs=12, v_segs=8)
        gate = create_mesh_object(f"Nav_activation_gate_{side_label}", bm,
                                  make_material(f"MatNavM{side_label}", "#ffd278", roughness=0.32),
                                  "Nav activation gate (m-gate)", "#ffd278", amp=0.05, freq=12.0, seed=4.3)
        gate.location = B((nx + sign * 0.105, -0.02, 0.0))

    # Inactivation gate (h-gate ball-and-chain) hinged on intracellular collar (nx - 0.18, -0.34, 0.0)
    bm = bmesh.new()
    # Tether chain from pivot (0, 0, 0) to ball (0.18, -0.15, 0) -> swings up to (0.18, 0.08, 0) to plug pore!
    chain_pts = catmull_rom([(0.0, 0.0, 0.0), (0.05, -0.13, 0.02), (0.13, -0.16, 0.01), (0.18, -0.08, 0.0)], 5)
    bm_add_tube(bm, chain_pts, 0.015, rings=7)
    bm_add_sphere(bm, (0.18, -0.05, 0.0), 0.068, segs=16, rings=12)
    h_gate = create_mesh_object("Nav_inactivation_gate", bm,
                                make_material("MatNavH", "#e85858", roughness=0.34),
                                "Nav inactivation gate (h-gate ball)", "#e85858", amp=0.06, freq=10.0, seed=4.8)
    h_gate.location = B((nx - 0.18, -0.32, 0.0))

    # 5. Voltage-gated K+ Channel (Kv) (x = +1.14) with delayed activation gate leaves
    kx = 1.14
    bm = bmesh.new()
    for ang_deg in (145, 215, 290, 355):
        ang = math.radians(ang_deg)
        dir_r = Vector((math.cos(ang), 0.0, math.sin(ang)))
        pts = [
            Vector((kx, (k / 6.0 - 0.5) * 0.62, 0.0)) + dir_r * (0.14 * (1.0 + 0.18 * (abs(k / 6.0 - 0.5) * 2) ** 1.6))
            for k in range(7)
        ]
        bm_add_tube(bm, pts, lambda t: 0.062 * (0.86 + 0.22 * math.sin(math.pi * t)), rings=10)
    create_mesh_object("Voltage_gated_K_channel", bm, make_material("MatKv", "#3ab7db", roughness=0.36),
                       "Voltage-gated K+ channel (Kv)", "#3ab7db", amp=0.06, freq=8.5, seed=5.0,
                       extras={"pore_x": kx})

    for side_label, sign in (("L", -1.0), ("R", 1.0)):
        bm = bmesh.new()
        bm_add_ellipsoid(bm, (-sign * 0.048, 0.0, 0.0), (0.052, 0.026, 0.056), u_segs=12, v_segs=8)
        kv_gate = create_mesh_object(f"Kv_activation_gate_{side_label}", bm,
                                     make_material(f"MatKvG{side_label}", "#7ae0fa", roughness=0.32),
                                     "Kv channel activation gate", "#7ae0fa", amp=0.05, freq=12.0, seed=5.3)
        kv_gate.location = B((kx + sign * 0.095, -0.22, 0.0))

    export_glb("neuron-studio-membrane.glb")


# ==============================================================================
# SCENE 3: CHEMICAL SYNAPSE CUTAWAY (neuron-studio-synapse.glb)
# ==============================================================================
def build_chemical_synapse():
    reset_scene()

    # 1. Presynaptic Terminal (upper dome y = +0.26 to +1.34, open on +Z face)
    bm = bmesh.new()
    # Lathe-like bulbous dome open in front (+Z)
    v_segs, u_segs = 22, 34
    profile = [(0.92, 0.26), (1.02, 0.42), (1.06, 0.64), (0.94, 0.88),
               (0.68, 1.08), (0.38, 1.24), (0.34, 1.44)]
    outer_rows, inner_rows = [], []
    a0, a1 = math.radians(130), math.radians(410)  # gap facing +Z (around 90 deg)
    for r_val, y_val in profile:
        o_row, i_row = [], []
        for j in range(u_segs + 1):
            ang = a0 + (a1 - a0) * j / u_segs
            ca, sa = math.cos(ang), math.sin(ang)
            o_row.append(bm.verts.new(B((r_val * ca, y_val, r_val * sa))))
            i_row.append(bm.verts.new(B(((r_val - 0.065) * ca, y_val, (r_val - 0.065) * sa))))
        outer_rows.append(o_row)
        inner_rows.append(i_row)
    for i in range(len(profile) - 1):
        for j in range(u_segs):
            bm.faces.new((outer_rows[i][j], outer_rows[i][j + 1], outer_rows[i + 1][j + 1], outer_rows[i + 1][j]))
            bm.faces.new((inner_rows[i][j], inner_rows[i + 1][j], inner_rows[i + 1][j + 1], inner_rows[i][j + 1]))
        bm.faces.new((outer_rows[i][0], inner_rows[i][0], inner_rows[i + 1][0], outer_rows[i + 1][0]))
        bm.faces.new((outer_rows[i][-1], outer_rows[i + 1][-1], inner_rows[i + 1][-1], inner_rows[i][-1]))
    # Top rim cap
    for j in range(u_segs):
        bm.faces.new((outer_rows[-1][j], outer_rows[-1][j + 1], inner_rows[-1][j + 1], inner_rows[-1][j]))

    # Active zone phospholipid head floor along y = 0.26 (with openings for Cav channels, reuptake, & fusion pore)
    cav_sites = [(-0.52, 0.14), (0.52, 0.14)]
    reuptake_sites = [(-0.78, -0.10), (0.78, -0.10)]
    fusion_site = (0.0, 0.12)
    z = -0.68
    row_idx = 0
    while z <= 0.42:
        x = -0.84 + (0.045 if row_idx % 2 else 0.0)
        while x <= 0.84:
            if math.hypot(x, z) < 0.86:
                skip = any(math.hypot(x - hx, z - hz) < 0.14 for hx, hz in cav_sites + reuptake_sites)
                skip = skip or math.hypot(x - fusion_site[0], z - fusion_site[1]) < 0.21
                if not skip:
                    bm_add_sphere(bm, (x, 0.255, z), 0.032, segs=8, rings=6)
            x += 0.088
        z += 0.078
        row_idx += 1

    create_mesh_object("Presynaptic_terminal", bm, make_material("MatPreTerm", "#8ebfa8", roughness=0.44),
                       "Presynaptic terminal (Axon bouton)", "#8ebfa8", amp=0.07, freq=7.0, seed=1.0)

    # 2. Terminal Mitochondrion & Microtubule Rail
    bm = bmesh.new()
    mc = Vector((0.46, 0.84, -0.12))
    bm_add_ellipsoid(bm, mc, (0.20, 0.11, 0.11), u_segs=18, v_segs=12, rot_euler=(0.2, 0.1, -0.45),
                     cut_z_max=mc.z + 0.04)
    create_mesh_object("Presynaptic_mitochondrion", bm, make_material("MatSynMito", "#e56d50", roughness=0.40),
                       "Terminal mitochondrion (ATP)", "#e56d50", amp=0.11, freq=12.0, seed=2.0)

    bm = bmesh.new()
    bm_add_tube(bm, catmull_rom([(-0.08, 1.38, -0.18), (-0.04, 1.05, -0.14), (0.0, 0.68, -0.02)], 5),
                0.020, rings=8)
    create_mesh_object("Presynaptic_microtubule", bm, make_material("MatSynMT", "#9cd4c7", roughness=0.45),
                       "Microtubule transport rail", "#9cd4c7", amp=0.04, freq=10.0, seed=2.3)

    # 3. Voltage-gated Ca2+ channels (with articulated gates)
    bm = bmesh.new()
    for cx, cz in cav_sites:
        bm_add_ring_protein(bm, (cx, 0.26, cz), (0, 1, 0), 0.115, 0.042, 0.22, subunits=4, bulge=0.18)
    create_mesh_object("Voltage_gated_Ca_channels", bm, make_material("MatCav", "#4aa9ea", roughness=0.34),
                       "Voltage-gated Ca2+ channels", "#4aa9ea", amp=0.06, freq=10.0, seed=3.0,
                       extras={"cav_sites": [round(v, 4) for p in cav_sites for v in p]})

    for idx, (cx, cz) in enumerate(cav_sites):
        bm = bmesh.new()
        bm_add_ellipsoid(bm, (0.0, 0.0, 0.0), (0.042, 0.018, 0.042), u_segs=10, v_segs=8)
        g = create_mesh_object(f"Cav_gate_{idx}", bm, make_material(f"MatCavG{idx}", "#89d6ff", roughness=0.30),
                               "Ca2+ channel gate", "#89d6ff", amp=0.04, freq=12.0, seed=3.4)
        g.location = B((cx, 0.18, cz))

    # 4. Reserve Synaptic Vesicles + Morph-Target Fusing Vesicle + SNARE complexes
    bm = bmesh.new()
    for vx, vy, vz in [(-0.42, 0.62, -0.06), (-0.18, 0.88, -0.22), (0.24, 0.66, -0.20), (-0.45, 0.94, -0.14)]:
        bm_add_cutaway_dome(bm, (vx, vy, vz), (0.115, 0.115, 0.115), thickness=0.016,
                            cut_dir=(0.0, 0.0, 1.0), cut_dot=0.25, u_segs=20, v_segs=14)
    create_mesh_object("Reserve_synaptic_vesicles", bm, make_material("MatVes", "#d69464", roughness=0.42),
                       "Reserve synaptic vesicles", "#d69464", amp=0.07, freq=9.0, seed=4.0)

    # Fusing vesicle with Shape Keys: Basis (docked sphere) -> Exocytosis (omega fusion pore!)
    bm = bmesh.new()
    f_segs, f_rings = 28, 18
    fv_grid = []
    fx, fz = fusion_site
    for i in range(f_rings + 1):
        # Latitude from bottom (0) to top (pi); cut front +Z window to show internal lumen
        t = i / f_rings
        row = []
        for j in range(f_segs):
            phi = math.radians(125) + math.radians(290) * j / (f_segs - 1)
            theta = 0.22 + (math.pi - 0.30) * t
            r = 0.125
            px = fx + r * math.sin(theta) * math.cos(phi)
            py = 0.43 - r * math.cos(theta)
            pz = fz + r * math.sin(theta) * math.sin(phi)
            row.append(bm.verts.new(B((px, py, pz))))
        fv_grid.append(row)
    for i in range(f_rings):
        for j in range(f_segs - 1):
            bm.faces.new((fv_grid[i][j], fv_grid[i][j + 1], fv_grid[i + 1][j + 1], fv_grid[i + 1][j]))
    fusing = create_mesh_object("Fusing_synaptic_vesicle", bm,
                                make_material("MatFusingVes", "#ebaa6a", roughness=0.38),
                                "Synaptic vesicle (Exocytosis)", "#ebaa6a", amp=0.07, freq=10.0, seed=4.5,
                                extras={"fusion_site": [fx, 0.26, fz]})
    fusing.shape_key_add(name="Basis", from_mix=False)
    exo_key = fusing.shape_key_add(name="Exocytosis", from_mix=False)
    for i in range(f_rings + 1):
        t = i / f_rings
        for j in range(f_segs):
            v_idx = i * f_segs + j
            phi = math.radians(125) + math.radians(290) * j / (f_segs - 1)
            # Morph bottom lip outward into omega-profile fusion pore meeting active zone y=0.26!
            neck = 0.125 + 0.075 * ((1.0 - t) ** 2.6)
            py = 0.25 + 0.19 * (t ** 0.85)
            px = fx + neck * math.cos(phi) * (0.45 + 0.55 * math.sin(min(math.pi, t * math.pi + 0.45)))
            pz = fz + neck * math.sin(phi) * (0.45 + 0.55 * math.sin(min(math.pi, t * math.pi + 0.45)))
            exo_key.data[v_idx].co = B((px, py, pz))

    # SNARE coiled protein complexes flanking the fusing vesicle
    bm = bmesh.new()
    for sx in (-0.135, 0.135):
        pts = [(fx + sx + 0.025 * math.cos(k * 1.1), 0.26 + 0.18 * (k / 9.0),
                fz + 0.025 * math.sin(k * 1.1)) for k in range(10)]
        bm_add_tube(bm, pts, 0.011, rings=6)
    create_mesh_object("SNARE_complexes", bm, make_material("MatSNARE", "#92d48a", roughness=0.40),
                       "SNARE fusion proteins", "#92d48a", amp=0.05, freq=12.0, seed=4.9)

    # 5. Reuptake Transporters & Cleft Degradative Enzymes
    bm = bmesh.new()
    for rx, rz in reuptake_sites:
        bm_add_ring_protein(bm, (rx, 0.26, rz), (0, 1, 0), 0.095, 0.032, 0.20, subunits=3, bulge=0.16)
    create_mesh_object("Presynaptic_reuptake_transporters", bm,
                       make_material("MatReuptake", "#a387e0", roughness=0.38),
                       "Presynaptic reuptake transporters", "#a387e0", amp=0.06, freq=10.0, seed=5.2,
                       extras={"reuptake_sites": [round(v, 4) for p in reuptake_sites for v in p]})

    bm = bmesh.new()
    enzyme_pos = [(-0.28, 0.02, 0.16), (0.30, 0.01, 0.14), (-0.12, -0.02, -0.18)]
    for ex, ey, ez in enzyme_pos:
        bm_add_ellipsoid(bm, (ex, ey, ez), (0.055, 0.042, 0.048), u_segs=14, v_segs=10, noise_amp=0.14, seed=ex * 10)
    create_mesh_object("Cleft_enzymes", bm, make_material("MatEnzymes", "#de789a", roughness=0.42),
                       "Synaptic cleft degradative enzymes", "#de789a", amp=0.08, freq=11.0, seed=5.8,
                       extras={"enzyme_sites": [round(v, 4) for p in enzyme_pos for v in p]})

    # 6. Postsynaptic Dendritic Spine Membrane (cutaway open toward +Z) & Postsynaptic Density (PSD)
    receptor_sites = [(-0.38, 0.08), (0.02, 0.14), (0.42, 0.06)]
    bm = bmesh.new()
    # Double-walled spine bulb & neck profile open in front (+Z) so PSD & ion influx are clearly visible
    spine_prof = [(0.94, -0.22), (0.98, -0.34), (0.82, -0.52), (0.50, -0.68), (0.34, -0.86), (0.32, -1.10)]
    s_out, s_in = [], []
    sa0, sa1, su = math.radians(130), math.radians(410), 34
    for r_val, y_val in spine_prof:
        orow, irow = [], []
        for j in range(su + 1):
            ang = sa0 + (sa1 - sa0) * j / su
            ca, sa = math.cos(ang), math.sin(ang)
            orow.append(bm.verts.new(B((r_val * ca, y_val, r_val * sa))))
            irow.append(bm.verts.new(B(((r_val - 0.055) * ca, y_val, (r_val - 0.055) * sa))))
        s_out.append(orow)
        s_in.append(irow)
    for i in range(len(spine_prof) - 1):
        for j in range(su):
            bm.faces.new((s_out[i][j], s_out[i + 1][j], s_out[i + 1][j + 1], s_out[i][j + 1]))
            bm.faces.new((s_in[i][j], s_in[i][j + 1], s_in[i + 1][j + 1], s_in[i + 1][j]))
        bm.faces.new((s_out[i][0], s_out[i + 1][0], s_in[i + 1][0], s_in[i][0]))
        bm.faces.new((s_out[i][-1], s_in[i][-1], s_in[i + 1][-1], s_out[i + 1][-1]))
    for j in range(su):
        bm.faces.new((s_out[0][j], s_out[0][j + 1], s_in[0][j + 1], s_in[0][j]))
        bm.faces.new((s_out[-1][j], s_in[-1][j], s_in[-1][j + 1], s_out[-1][j + 1]))
    # Top phospholipid heads on y = -0.22
    z = -0.70
    row_idx = 0
    while z <= 0.44:
        x = -0.84 + (0.044 if row_idx % 2 else 0.0)
        while x <= 0.84:
            if math.hypot(x, z) < 0.88:
                if not any(math.hypot(x - rx, z - rz) < 0.155 for rx, rz in receptor_sites):
                    bm_add_sphere(bm, (x, -0.22, z), 0.032, segs=8, rings=6)
            x += 0.088
        z += 0.078
        row_idx += 1
    create_mesh_object("Postsynaptic_membrane", bm, make_material("MatPostMem", "#7db8a5", roughness=0.44),
                       "Postsynaptic dendritic membrane", "#7db8a5", amp=0.07, freq=8.0, seed=6.0)

    bm = bmesh.new()
    bm_add_ellipsoid(bm, (0.0, -0.33, 0.06), (0.64, 0.065, 0.44), u_segs=24, v_segs=12, noise_amp=0.08, seed=6.5)
    create_mesh_object("Postsynaptic_density", bm, make_material("MatPSD", "#67859e", roughness=0.50),
                       "Postsynaptic density (PSD)", "#67859e", amp=0.10, freq=12.0, seed=6.7)

    # 7. Ligand-gated Ionotropic Receptors (with external binding pockets & morph-key pore opening!)
    for idx, (rx, rz) in enumerate(receptor_sites):
        bm = bmesh.new()
        sub_segs = 5
        verts_meta = []
        sub_verts = []
        for s in range(sub_segs):
            ang = 2 * math.pi * s / sub_segs
            dir_r = Vector((math.cos(ang), 0.0, math.sin(ang)))
            perp = Vector((-math.sin(ang), 0.0, math.cos(ang)))
            s_ring = []
            for k in range(7):
                t = k / 6.0
                y = -0.33 + 0.24 * t  # spans -0.33 to -0.09 (extracellular domain above -0.22 membrane)
                base_r = 0.056 + (0.032 if t > 0.65 else 0.0)
                p_ring = []
                for p_ang in range(6):
                    pa = 2 * math.pi * p_ang / 6
                    rad_sub = 0.028 * (1.0 + 0.35 * max(0.0, t - 0.55))
                    local = dir_r * (base_r + rad_sub * math.cos(pa)) + perp * (rad_sub * math.sin(pa)) + Vector((0, y, 0))
                    bv = bm.verts.new(B(local))
                    p_ring.append(bv)
                    verts_meta.append((local, dir_r, t))
                s_ring.append(p_ring)
            sub_verts.append(s_ring)
            for k in range(6):
                for p_ang in range(6):
                    pn = (p_ang + 1) % 6
                    bm.faces.new((s_ring[k][p_ang], s_ring[k][pn], s_ring[k + 1][pn], s_ring[k + 1][p_ang]))
            # Cap bottom and top of each receptor subunit
            bm.faces.new(tuple(reversed(s_ring[0])))
            bm.faces.new(tuple(s_ring[-1]))
        bm.verts.ensure_lookup_table()
        rec = create_mesh_object(f"Ligand_gated_receptor_{idx}", bm,
                                 make_material(f"MatRec{idx}", "#54c99b", roughness=0.34),
                                 "Ligand-gated ionotropic receptor", "#54c99b", amp=0.06, freq=10.0, seed=7.0 + idx,
                                 part_id="ligand-gated-receptors",
                                 extras={"receptor_site": [rx, -0.22, rz]})
        rec.location = B((rx, 0.0, rz))
        rec.shape_key_add(name="Basis", from_mix=False)
        open_key = rec.shape_key_add(name="Open", from_mix=False)
        for v_idx, (local, dir_r, t) in enumerate(verts_meta):
            # Iris outward dilation upon external neurotransmitter docking
            dilate = dir_r * (0.038 * (0.42 + 0.58 * t))
            open_key.data[v_idx].co = B(local + dilate)

    export_glb("neuron-studio-synapse.glb")


if __name__ == "__main__":
    build_neuron_cell()
    build_membrane_cutaway()
    build_chemical_synapse()
