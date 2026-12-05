"""Build three studio-grade, UV-mapped, PBR-textured 3D Neuron Studio scenes in Blender 4.5 LTS.

Usage:
  blender --background --disable-autoexec --python-exit-code 1 --python scripts/blender/build_neuron_studio.py -- <output_dir> [backup_dir]

Key realism & animation features baked into the three Draco-compressed GLBs:
  1. neuron-studio-cell.glb     -- Seamlessly wall-anchored dendrites, cristae mitochondria with inner
                                   matrix contrast, cisternal Nissl/Golgi, nodal Nav vs juxtaparanodal Kv,
                                   translucent Axoplasm_core matrix, spiral myelin + paranodal loops
  2. neuron-studio-membrane.glb -- Silky non-wood lipid_tail PBR, chamfered hydrophobic core, two-tone
                                   S1-S4 VSD vs S5-S6 pore helices, recessed ATPase pocket, S6 bundle-crossing
                                   flaps, morph-tracked IFMT h-gate collar & dual pin_anchors
  3. neuron-studio-synapse.glb  -- Three-tone membrane/head/tail active zone & spine bilayers, packed cargo
                                   vesicles, 4-helix SNAREs + synaptotagmin sites, omega fusion vesicle,
                                   cupped Astrocytic_process lamellipodium with cleft-facing EAATs,
                                   agonist pocket binding_sites & surface-verified pin_anchors
"""

import datetime
import hashlib
import math
import os
from pathlib import Path
import shutil
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
import numpy as np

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


_TEX_CACHE = {}


def reset_scene():
    _TEX_CACHE.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)


def B(p):
    """Map anatomical glTF-target (x right, y up, z toward viewer) -> Blender (x, -z, y)."""
    return Vector((float(p[0]), -float(p[2]), float(p[1])))


def srgb_to_linear(c):
    return c / 12.92 if c < 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear(hex_str):
    h = hex_str.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


# ==============================================================================
# TISSUE-SPECIFIC PROCEDURAL PBR TEXTURE ATLASES (NUMPY + PACKED)
# ==============================================================================
def _tileable_fbm(res, base_freq, octaves=4, seed=1.0, aniso_x=1.0, aniso_y=1.0):
    lin = np.linspace(0.0, 2.0 * np.pi, res, endpoint=False, dtype=np.float32)
    yy, xx = np.meshgrid(lin, lin, indexing="ij")
    h = np.zeros((res, res), dtype=np.float32)
    amp = 0.5
    rng = np.random.default_rng(int(seed * 9973))
    for oct_i in range(octaves):
        fx = max(1, int(round(base_freq * aniso_x * (2 ** oct_i))))
        fy = max(1, int(round(base_freq * aniso_y * (2 ** oct_i))))
        for _ in range(3):
            kx = rng.integers(max(1, fx // 2), fx + 1)
            ky = rng.integers(max(1, fy // 2), fy + 1)
            if rng.random() < 0.5:
                kx = -kx
            ph = rng.uniform(0.0, 2.0 * np.pi)
            h += amp * np.sin(kx * xx + ky * yy + ph)
        amp *= 0.5
    return (h - h.min()) / max(1e-5, float(h.max() - h.min()))


def _height_to_normal_rgba(height, bump_strength=1.0):
    gy, gx = np.gradient(height)
    nx = -gx * bump_strength * height.shape[0] * 0.08
    ny = -gy * bump_strength * height.shape[1] * 0.08
    nz = np.ones_like(nx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    rgba = np.empty((height.shape[0], height.shape[1], 4), dtype=np.float32)
    rgba[:, :, 0] = np.clip(nx * inv * 0.5 + 0.5, 0.0, 1.0)
    rgba[:, :, 1] = np.clip(ny * inv * 0.5 + 0.5, 0.0, 1.0)
    rgba[:, :, 2] = np.clip(nz * inv * 0.5 + 0.5, 0.0, 1.0)
    rgba[:, :, 3] = 1.0
    return rgba


def ensure_pbr_texture_pack(kind, rough_min=0.28, rough_max=0.52):
    if kind in _TEX_CACHE:
        return _TEX_CACHE[kind]

    res = 512 if kind in ("protein", "organelle") else 256
    if kind == "membrane":
        h1 = _tileable_fbm(res, 4, octaves=3, seed=1.1)
        h2 = _tileable_fbm(res, 11, octaves=2, seed=2.7)
        height = np.clip(0.72 * h1 + 0.28 * h2, 0.0, 1.0)
        bump = 0.50  # hydrated biological skin
    elif kind == "lipid_tail":
        h1 = _tileable_fbm(res, 3, octaves=3, seed=9.1, aniso_x=0.7, aniso_y=2.2)
        height = h1
        bump = 0.36  # silky hydrocarbon gleam
    elif kind == "myelin":
        h1 = _tileable_fbm(res, 5, octaves=3, seed=3.4, aniso_x=3.2, aniso_y=0.9)
        lin = np.linspace(0.0, 2.0 * np.pi, res, endpoint=False, dtype=np.float32)
        stripes = 0.5 + 0.5 * np.sin(lin[:, None] * 14.0 + h1 * 1.2)
        height = np.clip(0.54 * h1 + 0.46 * stripes, 0.0, 1.0)
        bump = 0.84
    elif kind == "organelle":
        h1 = _tileable_fbm(res, 6, octaves=4, seed=5.2)
        ridge = 1.0 - np.abs(2.0 * h1 - 1.0)
        height = np.clip(0.48 * h1 + 0.52 * ridge, 0.0, 1.0)
        bump = 0.96
    else:  # "protein" — fine hydrated polypeptide micro-relief
        h1 = _tileable_fbm(res, 8, octaves=4, seed=7.8, aniso_x=1.4, aniso_y=1.1)
        h2 = _tileable_fbm(res, 18, octaves=2, seed=11.3)
        height = np.clip(0.74 * h1 + 0.26 * h2, 0.0, 1.0)
        bump = 0.88

    norm_rgba = _height_to_normal_rgba(height, bump_strength=bump)
    norm_img = bpy.data.images.new(f"tex_{kind}_norm", res, res, alpha=False)
    norm_img.colorspace_settings.name = "Non-Color"
    norm_img.pixels.foreach_set(norm_rgba.ravel())
    norm_img.pack()

    rough_vals = rough_min + (rough_max - rough_min) * (1.0 - 0.65 * height)
    rough_rgba = np.empty((res, res, 4), dtype=np.float32)
    rough_rgba[:, :, 0] = rough_vals
    rough_rgba[:, :, 1] = rough_vals
    rough_rgba[:, :, 2] = rough_vals
    rough_rgba[:, :, 3] = 1.0
    rough_img = bpy.data.images.new(f"tex_{kind}_rough", res, res, alpha=False)
    rough_img.colorspace_settings.name = "Non-Color"
    rough_img.pixels.foreach_set(rough_rgba.ravel())
    rough_img.pack()

    _TEX_CACHE[kind] = (norm_img, rough_img)
    return norm_img, rough_img


def make_material(name, hex_color, kind="membrane", rough_min=0.28, rough_max=0.46,
                  metallic=0.0, alpha=1.0, emission_hex=None, emission_strength=0.0,
                  normal_strength=0.20, use_vcol=True):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    rgb = hex_to_linear(hex_color)
    mat.diffuse_color = (*rgb, alpha)
    bsdf.inputs["Roughness"].default_value = (rough_min + rough_max) * 0.5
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

    norm_img, rough_img = ensure_pbr_texture_pack(kind, rough_min, rough_max)
    uv_node = nt.nodes.new("ShaderNodeUVMap")
    uv_node.uv_map = "UVMap"

    t_norm = nt.nodes.new("ShaderNodeTexImage")
    t_norm.image = norm_img
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nm.inputs["Strength"].default_value = normal_strength
    nt.links.new(uv_node.outputs["UV"], t_norm.inputs["Vector"])
    nt.links.new(t_norm.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    t_rough = nt.nodes.new("ShaderNodeTexImage")
    t_rough.image = rough_img
    nt.links.new(uv_node.outputs["UV"], t_rough.inputs["Vector"])
    nt.links.new(t_rough.outputs["Color"], bsdf.inputs["Roughness"])

    if emission_hex and emission_strength > 0.0:
        er, eg, eb = hex_to_linear(emission_hex)
        bsdf.inputs["Emission Color"].default_value = (er, eg, eb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def _col_layer(bm):
    lay = bm.loops.layers.color.get("Col")
    if lay is None:
        lay = bm.loops.layers.color.new("Col")
        for f in bm.faces:
            for l in f.loops:
                l[lay] = (0.0, 0.0, 0.0, 0.0)
    return lay


def compute_cavity_ao(mesh_data, strength=0.32):
    """Fast O(V+E) vertex ambient occlusion from local neighbor concavity."""
    n_verts = len(mesh_data.vertices)
    if n_verts == 0:
        return []
    nb_sum = [Vector((0.0, 0.0, 0.0)) for _ in range(n_verts)]
    nb_cnt = [0] * n_verts
    verts = mesh_data.vertices
    for edge in mesh_data.edges:
        a, b = edge.vertices[0], edge.vertices[1]
        nb_sum[a] += verts[b].co
        nb_sum[b] += verts[a].co
        nb_cnt[a] += 1
        nb_cnt[b] += 1
    ao = [1.0] * n_verts
    for i in range(n_verts):
        if nb_cnt[i] == 0:
            continue
        diff = (nb_sum[i] / nb_cnt[i]) - verts[i].co
        d = diff.dot(verts[i].normal)
        if d > 0.0:
            ao[i] = max(1.0 - strength, 1.0 - min(1.0, d * 18.0) * strength)
        else:
            ao[i] = min(1.05, 1.0 + min(0.5, -d * 8.0) * 0.10)
    return ao


def paint_organic_vcol(mesh_data, base_hex, amp=0.07, freq=5.5, seed=0.0, ao_strength=0.28):
    """Apply subtle organic color modulation + baked vertex cavity AO, preserving zone colors."""
    br, bg, bb = hex_to_linear(base_hex)
    layer = mesh_data.color_attributes.get("Col")
    has_existing = layer is not None
    if layer is None:
        layer = mesh_data.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
    verts = mesh_data.vertices
    ao_vals = compute_cavity_ao(mesh_data, strength=ao_strength) if ao_strength > 0 else None
    for poly in mesh_data.polygons:
        for loop_idx in poly.loop_indices:
            vi = mesh_data.loops[loop_idx].vertex_index
            v = verts[vi].co
            n1 = math.sin(v.x * freq + seed) * math.cos(v.y * (freq * 1.13) - seed * 0.7) * math.sin(v.z * (freq * 0.91) + seed * 1.3)
            n2 = 0.45 * math.sin(v.x * freq * 2.4 + v.z * 3.1 + seed * 2.1)
            ao = ao_vals[vi] if ao_vals else 1.0
            factor = (1.0 + amp * (n1 + n2)) * ao
            if has_existing:
                c = layer.data[loop_idx].color
                cr, cg, cb = (c[0], c[1], c[2]) if (c[0] + c[1] + c[2] > 0.002) else (br, bg, bb)
            else:
                cr, cg, cb = br, bg, bb
            layer.data[loop_idx].color = (
                min(1.0, max(0.0, cr * factor)),
                min(1.0, max(0.0, cg * factor)),
                min(1.0, max(0.0, cb * factor)),
                1.0,
            )


def assign_fallback_planar_uvs(mesh_data, uv_scale=0.9, wave_fn=None):
    uv_main = mesh_data.uv_layers.get("UVMap") or mesh_data.uv_layers.new(name="UVMap")
    uv_wave = mesh_data.uv_layers.get("UVWave") or mesh_data.uv_layers.new(name="UVWave")
    verts = mesh_data.vertices
    for poly in mesh_data.polygons:
        for li in poly.loop_indices:
            co = verts[mesh_data.loops[li].vertex_index].co
            if uv_main.data[li].uv.length < 1e-7:
                ax_x, ax_y, ax_z = co.x, co.z, -co.y
                uv_main.data[li].uv = (ax_x * uv_scale + ax_z * 0.25, ax_y * uv_scale + ax_z * 0.25)
            wt = wave_fn(Vector((co.x, co.z, -co.y))) if wave_fn else max(0.0, min(1.0, (co.x + 4.1) / 7.7))
            uv_wave.data[li].uv = (wt, 0.5)


def snap_anchor_to_surface(mesh_data, candidate_world_pt, origin_offset=(0.0, 0.0, 0.0)):
    """Guarantee pin_anchor sits squarely on an actual vertex/surface of its own mesh."""
    ox, oy, oz = origin_offset
    local_cand = (candidate_world_pt[0] - ox, candidate_world_pt[1] - oy, candidate_world_pt[2] - oz)
    target_bl = B(local_cand)
    best_bl = min(mesh_data.vertices, key=lambda v: (v.co - target_bl).length_squared).co
    return [round(best_bl.x + ox, 4), round(best_bl.z + oy, 4), round(-best_bl.y + oz, 4)]


def create_mesh_object(name, bm, mat, label, hex_color, amp=0.07, freq=5.0, seed=0.0,
                       smooth=True, part_id=None, extras=None, uv_scale=0.9, wave_fn=None,
                       snap_anchor=True, origin_offset=(0.0, 0.0, 0.0)):
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh_data = bpy.data.meshes.new(name)
    bm.to_mesh(mesh_data)
    bm.free()
    for poly in mesh_data.polygons:
        poly.use_smooth = smooth
    assign_fallback_planar_uvs(mesh_data, uv_scale=uv_scale, wave_fn=wave_fn)
    paint_organic_vcol(mesh_data, hex_color, amp=amp, freq=freq, seed=seed)
    mesh_data.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh_data)
    bpy.context.collection.objects.link(obj)
    obj["teachingLabel"] = label
    obj["partId"] = part_id or name.lower().replace("_", "-")
    if extras:
        for k, v in extras.items():
            if k == "pin_anchor" and snap_anchor and len(mesh_data.vertices) > 0:
                obj[k] = snap_anchor_to_surface(mesh_data, v, origin_offset=origin_offset)
            else:
                obj[k] = v
    return obj


# ==============================================================================
# PROCEDURAL BMESH GEOMETRY HELPERS (UV + ZONE VERTEX COLOR READY)
# ==============================================================================
def _uv_layer(bm):
    return bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")


def _new_uv_face(bm, uv_lay, verts, uvs, color_rgba=None, col_lay=None):
    try:
        f = bm.faces.new(verts)
        active_col = col_lay or bm.loops.layers.color.get("Col")
        fill = color_rgba if color_rgba is not None else ((0.0, 0.0, 0.0, 0.0) if active_col is not None else None)
        for loop, uv in zip(f.loops, uvs):
            loop[uv_lay].uv = uv
            if fill is not None and active_col is not None:
                loop[active_col] = fill
        return f
    except ValueError:
        return None


def bm_add_tube(bm, points, radii, rings=16, cap_start=True, cap_end=True, arc=2 * math.pi,
                uv_u_scale=1.0, uv_v_scale=1.0, hex_tint=None):
    pts = [Vector(p) for p in points]
    if len(pts) < 2:
        return
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if hex_tint else None
    rgba = (*hex_to_linear(hex_tint), 1.0) if hex_tint else None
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
            row.append((bm.verts.new(B(pos)), s / rings, t))
        ring_verts.append(row)

    for j in range(1, len(pts)):
        r0, r1 = ring_verts[j - 1], ring_verts[j]
        for s in range(rings):
            s2 = s + 1 if open_arc else (s + 1) % rings
            u0 = r0[s][1] * uv_u_scale
            u1 = ((s + 1) / rings) * uv_u_scale
            v0 = r0[s][2] * uv_v_scale
            v1 = r1[s][2] * uv_v_scale
            _new_uv_face(bm, uv_lay, (r0[s][0], r0[s2][0], r1[s2][0], r1[s][0]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), rgba, col_lay)
    if not open_arc:
        if cap_start:
            c0 = bm.verts.new(B(pts[0]))
            r0 = ring_verts[0]
            for s in range(rings):
                sn = (s + 1) % rings
                _new_uv_face(bm, uv_lay, (c0, r0[sn][0], r0[s][0]), ((0.5, 0.5), (0.8, 0.5), (0.5, 0.8)), rgba, col_lay)
        if cap_end:
            c1 = bm.verts.new(B(pts[-1]))
            r1 = ring_verts[-1]
            for s in range(rings):
                sn = (s + 1) % rings
                _new_uv_face(bm, uv_lay, (c1, r1[s][0], r1[sn][0]), ((0.5, 0.5), (0.5, 0.8), (0.8, 0.5)), rgba, col_lay)


def bm_add_cutaway_tube_shell(bm, points, outer_radii, inner_radii, rings=20, arc=1.38 * math.pi,
                              ang_center=math.pi, cap_start=True, cap_end=True, uv_scale=1.2,
                              hex_outer=None, hex_inner=None):
    pts = [Vector(p) for p in points]
    if len(pts) < 2:
        return
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if (hex_outer or hex_inner) else None
    rgba_o = (*hex_to_linear(hex_outer), 1.0) if hex_outer else None
    rgba_i = (*hex_to_linear(hex_inner), 1.0) if hex_inner else rgba_o
    out_rows, in_rows = [], []
    radial = None
    for j, p in enumerate(pts):
        tangent = (pts[min(j + 1, len(pts) - 1)] - pts[max(j - 1, 0)]).normalized()
        if tangent.length < 1e-7:
            tangent = Vector((1, 0, 0))
        if j == 0:
            ref = Vector((0, 0, 1)) if abs(tangent.z) < 0.9 else Vector((0, 1, 0))
        else:
            ref = radial
            if abs(tangent.dot(ref)) > 0.96:
                ref = Vector((0, 0, 1)) if abs(tangent.z) < 0.9 else Vector((0, 1, 0))
        radial = (ref - tangent * tangent.dot(ref)).normalized()
        perp = tangent.cross(radial).normalized()
        t = j / (len(pts) - 1)
        ro = outer_radii(t) if callable(outer_radii) else outer_radii
        ri = inner_radii(t) if callable(inner_radii) else inner_radii
        orow, irow = [], []
        for s in range(rings + 1):
            ang = ang_center - arc * 0.5 + arc * (s / rings)
            dir_r = radial * math.cos(ang) + perp * math.sin(ang)
            orow.append(bm.verts.new(B(p + dir_r * ro)))
            irow.append(bm.verts.new(B(p + dir_r * ri)))
        out_rows.append(orow)
        in_rows.append(irow)

    for j in range(len(pts) - 1):
        v0 = (j / (len(pts) - 1)) * uv_scale
        v1 = ((j + 1) / (len(pts) - 1)) * uv_scale
        for s in range(rings):
            u0 = (s / rings) * uv_scale
            u1 = ((s + 1) / rings) * uv_scale
            _new_uv_face(bm, uv_lay, (out_rows[j][s], out_rows[j][s + 1], out_rows[j + 1][s + 1], out_rows[j + 1][s]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), rgba_o, col_lay)
            _new_uv_face(bm, uv_lay, (in_rows[j][s], in_rows[j + 1][s], in_rows[j + 1][s + 1], in_rows[j][s + 1]),
                         ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), rgba_i, col_lay)
        _new_uv_face(bm, uv_lay, (out_rows[j][0], out_rows[j + 1][0], in_rows[j + 1][0], in_rows[j][0]),
                     ((0.0, v0), (0.0, v1), (0.2, v1), (0.2, v0)), rgba_o, col_lay)
        _new_uv_face(bm, uv_lay, (out_rows[j][-1], in_rows[j][-1], in_rows[j + 1][-1], out_rows[j + 1][-1]),
                     ((0.0, v0), (0.2, v0), (0.2, v1), (0.0, v1)), rgba_o, col_lay)
    if cap_start:
        for s in range(rings):
            _new_uv_face(bm, uv_lay, (out_rows[0][s], in_rows[0][s], in_rows[0][s + 1], out_rows[0][s + 1]),
                         ((s / rings, 0), (s / rings, 0.2), ((s + 1) / rings, 0.2), ((s + 1) / rings, 0)), rgba_o, col_lay)
    if cap_end:
        for s in range(rings):
            _new_uv_face(bm, uv_lay, (out_rows[-1][s], out_rows[-1][s + 1], in_rows[-1][s + 1], in_rows[-1][s]),
                         ((s / rings, 0), ((s + 1) / rings, 0), ((s + 1) / rings, 0.2), (s / rings, 0.2)), rgba_o, col_lay)


def bm_add_ellipsoid(bm, center, radii, u_segs=22, v_segs=16, noise_amp=0.0, seed=0.0,
                     rot_euler=(0.0, 0.0, 0.0), hex_tint=None):
    cx, cy, cz = center
    rx, ry, rz = radii
    rot = Euler(rot_euler, "XYZ").to_matrix()
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if hex_tint else None
    rgba = (*hex_to_linear(hex_tint), 1.0) if hex_tint else None
    bm_rows = []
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
            row.append(bm.verts.new(B(p)))
        bm_rows.append(row)
    for i in range(v_segs):
        v0, v1 = i / v_segs, (i + 1) / v_segs
        for j in range(u_segs):
            jn = (j + 1) % u_segs
            u0, u1 = j / u_segs, (j + 1) / u_segs
            a, b, c, d = bm_rows[i][j], bm_rows[i][jn], bm_rows[i + 1][jn], bm_rows[i + 1][j]
            if len({a, b, c, d}) >= 3:
                _new_uv_face(bm, uv_lay, (a, b, c, d), ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), rgba, col_lay)


def bm_add_sphere(bm, center, radius, segs=16, rings=12, hex_tint=None):
    bm_add_ellipsoid(bm, center, (radius, radius, radius), u_segs=segs, v_segs=rings, hex_tint=hex_tint)


def bm_add_torus(bm, center, normal_vec, major_r, minor_r, maj_segs=16, min_segs=8, hex_tint=None):
    n = Vector(normal_vec).normalized()
    ref = Vector((0, 1, 0)) if abs(n.y) < 0.9 else Vector((1, 0, 0))
    u = ref.cross(n).normalized()
    v = n.cross(u).normalized()
    c = Vector(center)
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if hex_tint else None
    rgba = (*hex_to_linear(hex_tint), 1.0) if hex_tint else None
    grid = []
    for i in range(maj_segs):
        a = 2 * math.pi * i / maj_segs
        rdir = u * math.cos(a) + v * math.sin(a)
        rc = c + rdir * major_r
        ring = []
        for j in range(min_segs):
            b = 2 * math.pi * j / min_segs
            pos = rc + (rdir * math.cos(b) + n * math.sin(b)) * minor_r
            ring.append(bm.verts.new(B(pos)))
        grid.append(ring)
    for i in range(maj_segs):
        inxt = (i + 1) % maj_segs
        for j in range(min_segs):
            jnxt = (j + 1) % min_segs
            _new_uv_face(bm, uv_lay, (grid[i][j], grid[inxt][j], grid[inxt][jnxt], grid[i][jnxt]),
                         ((i / maj_segs, j / min_segs), ((i + 1) / maj_segs, j / min_segs),
                          ((i + 1) / maj_segs, (j + 1) / min_segs), (i / maj_segs, (j + 1) / min_segs)), rgba, col_lay)


def bm_add_cutaway_dome(bm, center, radii, thickness, cut_dir=(0.14, 0.08, 0.985),
                        cut_dot=0.24, u_segs=56, v_segs=34, lump_fn=None,
                        hex_outer=None, hex_inner=None):
    c = Vector(center)
    n_cut = Vector(cut_dir).normalized()
    rx, ry, rz = radii
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if (hex_outer or hex_inner) else None
    rgba_o = (*hex_to_linear(hex_outer), 1.0) if hex_outer else None
    rgba_i = (*hex_to_linear(hex_inner), 1.0) if hex_inner else rgba_o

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

    outer_grid, inner_grid = [], []
    inner_scale = max(0.55, 1.0 - thickness / max(rx, ry, rz))
    for i in range(v_segs + 1):
        alpha = alpha_start + (math.pi - alpha_start) * i / v_segs
        orow, irow = [], []
        for j in range(u_segs):
            phi = 2 * math.pi * j / u_segs
            orow.append(bm.verts.new(B(frame_pt(alpha, phi, 1.0))))
            irow.append(bm.verts.new(B(frame_pt(alpha, phi, inner_scale))))
        outer_grid.append(orow)
        inner_grid.append(irow)

    for i in range(v_segs):
        v0, v1 = i / v_segs, (i + 1) / v_segs
        for j in range(u_segs):
            jn = (j + 1) % u_segs
            u0, u1 = j / u_segs, (j + 1) / u_segs
            _new_uv_face(bm, uv_lay, (outer_grid[i][j], outer_grid[i][jn], outer_grid[i + 1][jn], outer_grid[i + 1][j]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), rgba_o, col_lay)
            _new_uv_face(bm, uv_lay, (inner_grid[i][j], inner_grid[i + 1][j], inner_grid[i + 1][jn], inner_grid[i][jn]),
                         ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), rgba_i, col_lay)

    mid_ring = []
    mid_scale = 0.5 * (1.0 + inner_scale)
    rim_a = max(0.05, alpha_start - 0.03)
    for j in range(u_segs):
        phi = 2 * math.pi * j / u_segs
        mid_ring.append(bm.verts.new(B(frame_pt(rim_a, phi, mid_scale))))
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        u0, u1 = j / u_segs, (j + 1) / u_segs
        _new_uv_face(bm, uv_lay, (outer_grid[0][j], mid_ring[j], mid_ring[jn], outer_grid[0][jn]),
                     ((u0, 0.0), (u0, 0.1), (u1, 0.1), (u1, 0.0)), rgba_o, col_lay)
        _new_uv_face(bm, uv_lay, (mid_ring[j], inner_grid[0][j], inner_grid[0][jn], mid_ring[jn]),
                     ((u0, 0.1), (u0, 0.2), (u1, 0.2), (u1, 0.1)), rgba_i, col_lay)

    o_pole = bm.verts.new(B(frame_pt(math.pi, 0.0, 1.0)))
    i_pole = bm.verts.new(B(frame_pt(math.pi, 0.0, inner_scale)))
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        _new_uv_face(bm, uv_lay, (outer_grid[-1][j], outer_grid[-1][jn], o_pole), ((0, 1), (1, 1), (0.5, 1)), rgba_o, col_lay)
        _new_uv_face(bm, uv_lay, (inner_grid[-1][jn], inner_grid[-1][j], i_pole), ((1, 1), (0, 1), (0.5, 1)), rgba_i, col_lay)


def bm_add_ribbon_sheet(bm, center_pts, width_vec_fn, half_height, thickness=0.012, u_scale=1.0,
                        end_taper=0.55, hex_tint=None):
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if hex_tint else None
    rgba = (*hex_to_linear(hex_tint), 1.0) if hex_tint else None
    n = len(center_pts)
    if n < 2:
        return
    rows = []
    for i, p in enumerate(center_pts):
        t = i / (n - 1)
        p = Vector(p)
        out_v = Vector(width_vec_fn(t)).normalized() * (thickness * 0.5)
        tang = (Vector(center_pts[min(i + 1, n - 1)]) - Vector(center_pts[max(i - 1, 0)])).normalized()
        binorm = tang.cross(out_v).normalized() * (half_height * (end_taper + (1.0 - end_taper) * math.sin(math.pi * t)))
        v0 = bm.verts.new(B(p + out_v + binorm))
        v1 = bm.verts.new(B(p + out_v - binorm))
        v2 = bm.verts.new(B(p - out_v - binorm))
        v3 = bm.verts.new(B(p - out_v + binorm))
        rows.append((v0, v1, v2, v3))
    for i in range(n - 1):
        u0, u1 = (i / (n - 1)) * u_scale, ((i + 1) / (n - 1)) * u_scale
        a, b = rows[i], rows[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            _new_uv_face(bm, uv_lay, (a[k], a[kn], b[kn], b[k]),
                         ((u0, k * 0.25), (u0, (k + 1) * 0.25), (u1, (k + 1) * 0.25), (u1, k * 0.25)), rgba, col_lay)
    _new_uv_face(bm, uv_lay, (rows[0][3], rows[0][2], rows[0][1], rows[0][0]), ((0, 0), (0, 1), (1, 1), (1, 0)), rgba, col_lay)
    _new_uv_face(bm, uv_lay, rows[-1], ((0, 0), (1, 0), (1, 1), (0, 1)), rgba, col_lay)


def bm_add_cutaway_mitochondrion(bm, pos, rad, rot_euler):
    """Build contrasting outer dark-terracotta capsule vs bright amber-coral inner folded cristae walls."""
    rot = Euler(rot_euler, "XYZ").to_matrix()
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm)
    rgba_outer = (*hex_to_linear("#b84735"), 1.0)
    rgba_matrix = (*hex_to_linear("#782820"), 1.0)
    c = Vector(pos)
    rx, ry, rz = rad

    def X(local):
        return B(c + rot @ local)

    u_segs, v_segs = 22, 12
    rows, in_rows = [], []
    for i in range(v_segs + 1):
        theta = 1.25 + (math.pi - 1.25) * (i / v_segs)
        st, ct = math.sin(theta), math.cos(theta)
        orow, irow = [], []
        for j in range(u_segs):
            phi = 2 * math.pi * j / u_segs
            d = Vector((st * math.cos(phi), st * math.sin(phi), ct))
            orow.append(bm.verts.new(X(Vector((d.x * rx, d.y * ry, d.z * rz)))))
            irow.append(bm.verts.new(X(Vector((d.x * rx * 0.84, d.y * ry * 0.80, d.z * rz * 0.82)))))
        rows.append(orow)
        in_rows.append(irow)
    for i in range(v_segs):
        for j in range(u_segs):
            jn = (j + 1) % u_segs
            _new_uv_face(bm, uv_lay, (rows[i][j], rows[i][jn], rows[i + 1][jn], rows[i + 1][j]),
                         ((j / u_segs, i / v_segs), ((j + 1) / u_segs, i / v_segs), ((j + 1) / u_segs, (i + 1) / v_segs), (j / u_segs, (i + 1) / v_segs)),
                         rgba_outer, col_lay)
            _new_uv_face(bm, uv_lay, (in_rows[i][j], in_rows[i + 1][j], in_rows[i + 1][jn], in_rows[i][jn]),
                         ((j / u_segs, i / v_segs), (j / u_segs, (i + 1) / v_segs), ((j + 1) / u_segs, (i + 1) / v_segs), ((j + 1) / u_segs, i / v_segs)),
                         rgba_matrix, col_lay)
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        _new_uv_face(bm, uv_lay, (rows[0][j], in_rows[0][j], in_rows[0][jn], rows[0][jn]),
                     ((0, 0), (0, 0.2), (0.2, 0.2), (0.2, 0)), rgba_outer, col_lay)

    # Thick 3D serpentine inner membrane cristae ribbon with high visual contrast (#ffaa66)
    c_pts = []
    steps = 28
    for k in range(steps):
        u = -0.68 + 1.36 * (k / (steps - 1))
        wave_y = 0.54 * ry * math.sin(k * 1.45)
        c_pts.append(c + rot @ Vector((u * rx, wave_y, -0.04 * rz)))
    bm_add_ribbon_sheet(bm, c_pts, lambda t: rot @ Vector((0, 0, 1)),
                        half_height=0.28 * rz, thickness=0.14 * ry, end_taper=0.75, hex_tint="#ffab68")


def bm_add_helix_coil(bm, p0, p1, coil_r=0.024, wire_r=0.011, turns=3.2, steps=26,
                      phase=0.0, rings=8, hex_tint=None, band_hex=None):
    """Sculpt a true 3D coiled alpha-helix backbone along segment p0 -> p1 with optional arginine banding."""
    v0, v1 = Vector(p0), Vector(p1)
    axis = (v1 - v0).normalized()
    ref = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
    u = ref.cross(axis).normalized()
    w = axis.cross(u).normalized()
    pts = []
    for k in range(steps):
        t = k / (steps - 1)
        a = phase + t * turns * 2.0 * math.pi
        c_pos = v0.lerp(v1, t) + (u * math.cos(a) + w * math.sin(a)) * coil_r
        pts.append(c_pos)
    bm_add_tube(bm, pts, wire_r, rings=rings, cap_start=True, cap_end=True, hex_tint=hex_tint)
    if band_hex:
        for bf in (0.28, 0.50, 0.72):
            idx = min(steps - 1, int(bf * (steps - 1)))
            bm_add_sphere(bm, pts[idx], wire_r * 1.48, segs=8, rings=6, hex_tint=band_hex)


def bm_add_ring_protein(bm, center, axis_vec, outer_r, inner_r, height, subunits=5, bulge=0.22, hex_tint=None):
    axis = Vector(axis_vec).normalized()
    ref = Vector((1, 0, 0)) if abs(axis.x) < 0.9 else Vector((0, 0, 1))
    u = (ref - axis * axis.dot(ref)).normalized()
    v = axis.cross(u).normalized()
    c = Vector(center)
    ring_r = (outer_r + inner_r) * 0.5
    sub_r = (outer_r - inner_r) * 0.48
    for s in range(subunits):
        ang = 2 * math.pi * s / subunits
        dir_r = u * math.cos(ang) + v * math.sin(ang)
        perp = axis.cross(dir_r).normalized()
        pts = []
        for k in range(11):
            t = k / 10.0
            y_off = (t - 0.5) * height
            flare = 1.0 + bulge * (abs(t - 0.5) * 2.0) ** 1.75
            twist = perp * (0.28 * sub_r * math.sin(t * math.pi * 2.0))
            pts.append(c + axis * y_off + dir_r * (ring_r * flare) + twist)
        bm_add_tube(bm, pts, lambda t: sub_r * (0.80 + 0.30 * math.sin(math.pi * t)), rings=10, hex_tint=hex_tint)


def bm_add_cryo_subunit_verts(bm, base_center, dir_r, height, pore_r, hel_r, twist_rad=0.65,
                              selectivity_pinch=0.0, loop_bulge=0.045,
                              hex_pore="#f0a850", hex_vsd="#c96f32", hex_s4="#ffe57f", hex_filter="#ffe8ab",
                              morph_state=0.0):
    """Build packed 4-helix S1-S4 VSD + coiled S5-S6 pore domain + selectivity filter.
    morph_state in [0, 1] lifts S4 paddles upward & splays intracellular S6 helices radially open.
    Returns vertex metadata for dual shape keys."""
    dr = Vector(dir_r).normalized()
    perp = Vector((-dr.z, 0.0, dr.x)).normalized()
    up = Vector((0.0, 1.0, 0.0))
    bc = Vector(base_center)

    # S6 pore-lining inner coiled alpha-helix (intracellular base splays outward by +0.068 when morph_state = 1)
    s6_pts = []
    for k in range(17):
        t = k / 16.0
        y = (t - 0.5) * height
        pinch = selectivity_pinch * math.exp(-((t - 0.72) ** 2) / 0.015)
        splay = morph_state * 0.070 * ((1.0 - t) ** 1.45)
        helix_coil = 0.011 * math.sin(t * 14.0)
        r = pore_r - pinch + splay + 0.026 * (abs(t - 0.5) * 2.0) ** 1.7
        a = twist_rad * (t - 0.5) + morph_state * 0.24 * (1.0 - t)
        wiggle = perp * (0.012 * math.cos(t * 14.0))
        s6_pts.append(bc + dr * (r * math.cos(a) + helix_coil) + perp * (r * math.sin(a)) + up * y + wiggle)
    bm_add_tube(bm, s6_pts, lambda t: hel_r * (0.92 + 0.16 * math.sin(math.pi * t)), rings=12, hex_tint=hex_pore)

    # S5 outer pore helix
    s5_pts = []
    for k in range(13):
        t = k / 12.0
        y = (t - 0.5) * height * 0.96
        splay = morph_state * 0.025 * (1.0 - t)
        r = pore_r + hel_r * 1.42 + splay + loop_bulge * math.exp(-((t - 0.88) ** 2) / 0.02)
        a = -twist_rad * 0.42 * (t - 0.5)
        coil = 0.008 * math.sin(t * 12.0)
        s5_pts.append(bc + dr * (r * math.cos(a) + coil) + perp * (r * math.sin(a)) + up * y)
    bm_add_tube(bm, s5_pts, hel_r * 0.76, rings=10, hex_tint=hex_pore)

    # P-loop selectivity filter loop + extracellular crown turret
    bm_add_tube(bm, catmull_rom([
        s5_pts[-1],
        (s5_pts[-1] + s6_pts[-3]) * 0.5 + up * (height * 0.085) + dr * 0.024,
        s6_pts[-3]
    ], 6), hel_r * 0.54, rings=8, hex_tint=hex_filter)

    # Packed 4-helix S1-S4 Voltage-Sensing Domain (VSD): S1-S3 scaffold + sliding positive S4 paddle!
    vsd_c = bc + dr * (pore_r + hel_r * 2.58) + perp * (hel_r * 0.55)
    h_vsd = height * 0.78
    for hi, (off_r, off_p, is_s4) in enumerate((
        (-hel_r * 0.45, -hel_r * 0.55, False),
        (hel_r * 0.45, -hel_r * 0.55, False),
        (-hel_r * 0.45, hel_r * 0.55, False),
        (hel_r * 0.35, hel_r * 0.58, True),
    )):
        lift = morph_state * 0.075 if is_s4 else morph_state * 0.015
        p_bot = vsd_c + dr * off_r + perp * off_p + up * (-h_vsd * 0.52 + lift)
        p_top = vsd_c + dr * (off_r * 0.9) + perp * (off_p * 0.9) + up * (h_vsd * 0.48 + lift)
        bm_add_helix_coil(
            bm, p_bot, p_top,
            coil_r=hel_r * 0.24, wire_r=hel_r * (0.48 if is_s4 else 0.36),
            turns=2.6, steps=20, phase=hi * 1.4, rings=7,
            hex_tint=hex_vsd, band_hex=hex_s4 if is_s4 else None
        )
    # Cytoplasmic S4-S5 coupling linker pulling S6 radially as S4 rises!
    s4_bot = vsd_c + dr * (hel_r * 0.35) + perp * (hel_r * 0.58) + up * (-h_vsd * 0.52 + morph_state * 0.075)
    bm_add_tube(bm, [s4_bot, s4_bot.lerp(s6_pts[1], 0.5) - up * 0.02, s6_pts[1]], hel_r * 0.42, rings=8, hex_tint=hex_vsd)


def build_dual_morph_coords(bm_builder_fn):
    """Evaluate a pure topological builder at morph=0 and morph=1 and return (bm_basis, morph_cos)."""
    bm0 = bmesh.new()
    bm_builder_fn(bm0, 0.0)
    bm1 = bmesh.new()
    bm_builder_fn(bm1, 1.0)
    bm0.verts.ensure_lookup_table()
    bm1.verts.ensure_lookup_table()
    if len(bm0.verts) != len(bm1.verts):
        bm1.free()
        return bm0, None
    morph_cos = [Vector(v.co) for v in bm1.verts]
    bm1.free()
    return bm0, morph_cos


def apply_morph_target(obj, name, morph_cos):
    obj.shape_key_add(name="Basis", from_mix=False)
    sk = obj.shape_key_add(name=name, from_mix=False)
    if morph_cos and len(morph_cos) == len(obj.data.vertices):
        for i, co in enumerate(morph_cos):
            sk.data[i].co = co
    return sk


def catmull_rom(pts, samples_per_seg=8):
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
        export_texcoords=True,
        export_materials="EXPORT",
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_yup=True,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16,
        export_draco_normal_quantization=12,
        export_draco_texcoord_quantization=12,
        export_draco_generic_quantization=12,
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
    cut_dir = Vector((0.10, 0.08, 0.99)).normalized()
    cut_dot = 0.24

    def cell_wave_coord(p):
        if p.x < -1.82:
            d = (p - soma_c).length
            return max(0.0, min(0.28, 0.28 - 0.145 * max(0.0, d - 0.45)))
        return max(0.28, min(1.0, 0.28 + (p.x + 1.82) / 5.42 * 0.72))

    def axon_center(x):
        u = (x + 1.82) / 4.48
        return Vector((x, 0.055 * math.sin(u * math.pi * 1.65), 0.032 * math.cos(u * math.pi * 1.45) - 0.02))

    def axon_radius(x):
        if x < -1.34:
            t = max(0.0, min(1.0, (x + 1.82) / 0.48))
            return 0.25 * ((1.0 - t) ** 1.80) + 0.088
        if x < -0.94:
            return 0.088 - 0.011 * ((x + 1.34) / 0.40)
        return 0.077 - 0.007 * max(0.0, (x + 0.94) / 3.60)

    dend_specs = [
        ((-0.96, 0.14, -0.20), 1.56, 0.104, True, 0.22),
        ((-0.78, 0.58, -0.22), 1.48, 0.098, True, 0.28),
        ((-0.26, 0.92, -0.25), 1.38, 0.092, True, 0.34),
        ((0.26, 0.90, -0.32), 1.24, 0.084, False, 0.32),
        ((-0.74, -0.62, -0.25), 1.45, 0.096, True, 0.25),
        ((-0.18, -0.92, -0.32), 1.30, 0.086, False, 0.28),
        ((0.30, -0.82, -0.44), 1.20, 0.080, False, 0.30),
        ((-0.66, -0.05, -0.76), 1.38, 0.090, False, 0.18),
    ]

    # 1. Unified Soma cutaway blending cleanly toward the axon hillock funnel
    mat_soma = make_material("MatSoma", "#d48573", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.16)
    bm = bmesh.new()
    dend_dirs = [Vector(row[0]).normalized() for row in dend_specs]

    def soma_lump(d):
        hillock_flare = 0.08 * max(0.0, d.x) ** 2.6
        dend_flare = 0.0
        for dd in dend_dirs:
            dp = max(0.0, d.dot(dd))
            if dp > 0.72:
                dend_flare += 0.28 * ((dp - 0.72) / 0.28) ** 2
        lobe = 0.045 * math.sin(4 * math.atan2(d.y, d.z) + 0.4) * (1.0 - abs(d.x) * 0.4)
        ripple = 0.015 * math.cos(7 * math.atan2(d.y, d.x) + d.z * 3.0)
        return 1.0 + hillock_flare + min(0.34, dend_flare) + lobe + ripple

    bm_add_cutaway_dome(bm, soma_c, (0.58, 0.54, 0.52), thickness=0.042,
                        cut_dir=cut_dir, cut_dot=cut_dot, u_segs=64, v_segs=38, lump_fn=soma_lump,
                        hex_outer="#d48573", hex_inner="#b36858")
    create_mesh_object("Cell_body_Soma", bm, mat_soma, "Cell body (Soma)", "#d48573",
                       amp=0.07, freq=5.5, seed=1.1, part_id="soma", wave_fn=cell_wave_coord,
                       extras={"pin_anchor": [round(v, 4) for v in (soma_c + Vector((-0.26, 0.44, 0.16)))]})

    # 2. Nucleus with bilayer lip, contrasted dark chromatin matrix, 32 Nuclear Pore Complexes + heterogeneous Nucleolus
    mat_nuc = make_material("MatNucleus", "#866bb5", kind="organelle", rough_min=0.30, rough_max=0.46, normal_strength=0.30)
    bm = bmesh.new()
    nuc_c = soma_c + Vector((-0.05, 0.02, -0.04))
    bm_add_cutaway_dome(bm, nuc_c, (0.242, 0.232, 0.232), thickness=0.026,
                        cut_dir=(0.24, 0.15, 0.96), cut_dot=0.28, u_segs=44, v_segs=28,
                        hex_outer="#9177c2", hex_inner="#5a428a")
    for k in range(32):
        phi = k * 2.39996
        yy = 1.0 - (k / 31.0) * 1.78
        rr = math.sqrt(max(0.0, 1.0 - yy * yy))
        d = Vector((rr * math.cos(phi), yy, rr * math.sin(phi)))
        if d.dot(Vector((0.24, 0.15, 0.96)).normalized()) < 0.22:
            bm_add_torus(bm, nuc_c + d * 0.242, d, 0.017, 0.0055, maj_segs=12, min_segs=6, hex_tint="#bfa6f2")
    create_mesh_object("Nucleus", bm, mat_nuc, "Nucleus", "#866bb5", amp=0.07, freq=8.0, seed=2.4,
                       extras={"pin_anchor": [round(v, 4) for v in (nuc_c + Vector((0.02, 0.20, 0.12)))]})

    mat_ncl = make_material("MatNucleolus", "#492d75", kind="organelle", rough_min=0.42, rough_max=0.62, normal_strength=0.40)
    bm = bmesh.new()
    bm_add_ellipsoid(bm, nuc_c + Vector((-0.02, 0.01, -0.01)), (0.088, 0.082, 0.084),
                     u_segs=26, v_segs=18, noise_amp=0.11, seed=3.1, hex_tint="#4a2e78")
    for sub in ((0.036, 0.024, 0.020), (-0.034, -0.022, 0.018)):
        bm_add_sphere(bm, nuc_c + Vector((-0.02, 0.01, -0.01)) + Vector(sub), 0.032, segs=12, rings=8, hex_tint="#6c4ba1")
    create_mesh_object("Nucleolus", bm, mat_ncl, "Nucleolus", "#492d75", amp=0.10, freq=12.0, seed=3.2,
                       extras={"pin_anchor": [round(v, 4) for v in (nuc_c + Vector((-0.02, 0.01, 0.07)))]})

    # 3. Perinuclear Nissl Rough ER Cisternae (studded with polyribosome beads) & Fenestrated Golgi
    mat_nissl = make_material("MatNissl", "#5ca8bf", kind="organelle", rough_min=0.32, rough_max=0.48, normal_strength=0.36)
    bm = bmesh.new()
    nissl_arcs = [
        (Vector((-0.34, 0.20, -0.04)), 0.135, 0.45, 2.30),
        (Vector((-0.36, -0.15, -0.03)), 0.145, 2.85, 4.75),
        (Vector((-0.14, -0.32, -0.05)), 0.130, 3.65, 5.45),
        (Vector((-0.10, 0.31, -0.05)), 0.120, 0.70, 2.55),
    ]
    for offset, arc_r, a0, a1 in nissl_arcs:
        for layer in range(3):
            r_cur = arc_r + layer * 0.028
            pts = [
                soma_c + offset + Vector((r_cur * math.cos(a0 + (a1 - a0) * t),
                                          r_cur * math.sin(a0 + (a1 - a0) * t),
                                          0.018 * math.sin(t * math.pi)))
                for t in [k / 12.0 for k in range(13)]
            ]
            bm_add_ribbon_sheet(bm, pts, lambda t, p0=pts[0]: (p0 - soma_c), half_height=0.036, thickness=0.011,
                                hex_tint="#4a95ab" if layer % 2 else "#78c8e0")
            for k in (2, 5, 8, 10):
                bm_add_sphere(bm, pts[k] + Vector((0.0, 0.0, 0.022)), 0.0085, segs=7, rings=5, hex_tint="#a6e6f5")
    create_mesh_object("Nissl_bodies", bm, mat_nissl, "Nissl bodies (Rough ER)", "#5ca8bf",
                       amp=0.07, freq=14.0, seed=4.2,
                       extras={"pin_anchor": [round(v, 4) for v in (soma_c + Vector((-0.14, -0.35, 0.04)))]})

    mat_golgi = make_material("MatGolgi", "#e6b85c", kind="organelle", rough_min=0.26, rough_max=0.42, normal_strength=0.28)
    bm = bmesh.new()
    for layer in range(5):
        cr = 0.22 + layer * 0.026
        pts = [
            soma_c + Vector((0.08 + cr * math.cos(-0.62 + 1.24 * t),
                             cr * math.sin(-0.62 + 1.24 * t),
                             0.02 + 0.025 * math.sin(t * math.pi)))
            for t in [k / 12.0 for k in range(13)]
        ]
        bm_add_ribbon_sheet(bm, pts, lambda t: Vector((1.0, 0.0, 0.0)), half_height=0.032, thickness=0.010,
                            hex_tint="#dca645" if layer < 3 else "#f7cf79")
        bm_add_sphere(bm, pts[0] + Vector((0.01, -0.01, 0.01)), 0.013, segs=8, rings=6, hex_tint="#ffdf94")
        bm_add_sphere(bm, pts[-1] + Vector((0.01, 0.01, 0.01)), 0.013, segs=8, rings=6, hex_tint="#ffdf94")
    for vy, vz in ((0.18, 0.05), (-0.17, 0.04), (0.06, 0.08), (-0.06, 0.07)):
        bm_add_sphere(bm, soma_c + Vector((0.38, vy, vz)), 0.018, segs=12, rings=8, hex_tint="#ffdf94")
    create_mesh_object("Golgi_apparatus", bm, mat_golgi, "Golgi apparatus", "#e6b85c",
                       amp=0.06, freq=11.0, seed=5.0,
                       extras={"pin_anchor": [round(v, 4) for v in (soma_c + Vector((0.30, 0.0, 0.06)))]})

    # 4. High-Contrast Cristae Mitochondria
    mat_mito = make_material("MatMitochondria", "#d95d43", kind="organelle", rough_min=0.24, rough_max=0.42, normal_strength=0.28)
    bm = bmesh.new()
    mito_specs = [
        (soma_c + Vector((-0.24, 0.31, -0.02)), (0.088, 0.038, 0.038), (0.2, 0.1, 0.7)),
        (soma_c + Vector((0.22, 0.24, 0.00)), (0.092, 0.040, 0.040), (-0.1, 0.2, -0.5)),
        (soma_c + Vector((0.15, -0.25, -0.02)), (0.086, 0.036, 0.036), (0.15, -0.1, 0.4)),
        (soma_c + Vector((-0.34, -0.25, -0.06)), (0.078, 0.034, 0.034), (0.1, 0.2, 1.1)),
        (axon_center(-1.54) + Vector((0, -0.03, 0.0)), (0.074, 0.028, 0.028), (0.0, 0.0, -0.14)),
        (axon_center(0.22) + Vector((0, 0.02, -0.01)), (0.074, 0.024, 0.024), (0.0, 0.0, 0.08)),
        (axon_center(0.49) + Vector((0, -0.02, -0.01)), (0.074, 0.024, 0.024), (0.0, 0.0, -0.08)),
        (Vector((3.36, 0.12, 0.02)), (0.078, 0.030, 0.030), (0.1, -0.1, 0.12)),
    ]
    for pos, rad, rot in mito_specs:
        bm_add_cutaway_mitochondrion(bm, pos, rad, rot)
    create_mesh_object("Mitochondria", bm, mat_mito, "Mitochondria", "#d95d43", amp=0.06, freq=14.0, seed=6.1,
                       extras={"pin_anchor": [round(v, 4) for v in (soma_c + Vector((0.22, 0.24, 0.04)))]})

    # 5. Non-intersecting Microtubule Cytoskeleton curving cleanly around Nucleus -> Hillock -> Axon
    mat_cyto = make_material("MatCytoskeleton", "#9ad1c4", kind="myelin", rough_min=0.26, rough_max=0.40, normal_strength=0.22)
    bm = bmesh.new()
    for idx in range(6):
        ang = (idx / 6.0) * 2.0 * math.pi
        cy_off = 0.29 * math.cos(ang)
        cz_off = -0.06 + 0.16 * math.sin(ang)
        p_soma0 = nuc_c + Vector((-0.18, cy_off * 1.1, cz_off - 0.06))
        p_soma1 = nuc_c + Vector((0.18, cy_off * 0.92, cz_off - 0.03))
        p_hill = axon_center(-1.72) + Vector((0.0, cy_off * 0.35, 0.01 * math.sin(ang)))
        pts = catmull_rom([p_soma0, p_soma1, p_hill], samples_per_seg=6)
        for k in range(34):
            x = -1.62 + 4.28 * (k / 33.0)
            c = axon_center(x)
            scale = 1.0 if x > -1.2 else 1.0 + 1.4 * ((-1.2 - x) / 0.42)
            twist = ang + x * 0.78
            pts.append(c + Vector((0.0, scale * 0.024 * math.cos(twist), scale * 0.024 * math.sin(twist))))
        bm_add_tube(bm, pts, 0.0072, rings=8)
    create_mesh_object("Cytoskeleton_microtubules", bm, mat_cyto, "Microtubule cytoskeleton", "#9ad1c4",
                       amp=0.05, freq=8.0, seed=7.0,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(0.24) + Vector((0.0, 0.03, 0.04)))]})

    bm = bmesh.new()
    axp_pts = [axon_center(-0.02 + 0.70 * (k / 16.0)) for k in range(17)]
    bm_add_tube(bm, axp_pts, lambda t: axon_radius(-0.02 + 0.70 * t) - 0.020, rings=18)
    create_mesh_object("Axoplasm_core", bm,
                       make_material("MatAxoplasm", "#3f7d85", kind="membrane", rough_min=0.14, rough_max=0.24, alpha=0.24, normal_strength=0.10),
                       "Axoplasm (Cytosolic gel)", "#3f7d85", amp=0.04, freq=6.0, seed=7.4,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(0.14) + Vector((0.0, 0.0, 0.04)))]})

    # 6. Flared Organic Dendrites, True Mushroom Spines & Cleft-Matched Boutons
    mat_dend = make_material("MatDendrites", "#9dc2a5", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.18)
    bm_dend = bmesh.new()
    bm_inputs = bmesh.new()
    spine_targets = []
    hero_dendrite_pin = None
    hero_bouton_pin = None

    for i, (raw_dir, length, r0, make_input, spine_z) in enumerate(dend_specs):
        d = Vector(raw_dir).normalized()
        perp1 = Vector((-d.y, d.x, 0.22 * ((i % 3) - 1))).normalized()
        perp2 = d.cross(perp1).normalized()
        r_outer = Vector((d.x * 0.58, d.y * 0.54, d.z * 0.52)) * soma_lump(d)
        base = soma_c + r_outer * 0.945
        p1 = base + d * (length * 0.32) + perp1 * (0.11 * (1 if i % 2 == 0 else -1)) + perp2 * (0.04 if i % 3 == 0 else -0.04)
        p2 = base + d * (length * 0.66) - perp2 * 0.09 + perp1 * (0.05 * (-1 if i % 2 == 0 else 1))
        p3 = base + d * length + perp1 * 0.08 + perp2 * 0.06
        trunk_pts = catmull_rom([base, p1, p2, p3], samples_per_seg=12)
        bm_add_tube(bm_dend, trunk_pts,
                    lambda t, r=r0, seed_i=i: (
                        (r * (1.0 + 0.52 * ((1.0 - min(1.0, t * 4.2)) ** 2)) * (1.0 - 0.78 * t) + 0.011)
                        * (1.0 + 0.08 * math.sin(t * 22.0 + seed_i))
                    ),
                    rings=16, cap_start=False)
        if i == 1:
            hero_dendrite_pin = trunk_pts[len(trunk_pts) // 2] + Vector((0.0, 0.06, 0.07))

        for b_idx, (frac_b, sign) in enumerate(((0.40, -1.0), (0.54, 1.0))):
            b_start = trunk_pts[int(len(trunk_pts) * frac_b)]
            b_mid = b_start + (d * 0.26 + perp1 * (0.24 * sign) + perp2 * (0.08 * sign))
            b_end = b_mid + (d * 0.28 + perp1 * (0.25 * sign) - perp2 * (0.06 * sign))
            branch_pts = catmull_rom([b_start, b_mid, b_end], samples_per_seg=9)
            bm_add_tube(bm_dend, branch_pts,
                        lambda t, r=r0 * 0.46: r * (1.0 + 0.35 * ((1.0 - min(1.0, t * 3.5)) ** 2)) * (1.0 - 0.76 * t) + 0.008,
                        rings=12)
            # Subtle tertiary twig on major dendrites
            if i < 5 and b_idx == 1:
                t_start = branch_pts[len(branch_pts) // 2]
                t_end = t_start + d * 0.18 + perp1 * (0.16 * sign) + perp2 * 0.10
                bm_add_tube(bm_dend, catmull_rom([t_start, (t_start + t_end) * 0.5 + perp2 * 0.04, t_end], 5),
                            lambda t: 0.024 * (1.0 - 0.68 * t) + 0.006, rings=9)

            for st in (0.44, 0.78):
                sp_base = branch_pts[min(len(branch_pts) - 1, int(st * (len(branch_pts) - 1)))]
                sp_dir = (perp1 * sign * 0.76 + Vector((0.0, 0.0, spine_z))).normalized()
                sp_neck = sp_base + sp_dir * 0.048
                sp_head = sp_base + sp_dir * 0.074
                # Pinched spine neck + expanded cupped mushroom PSD head
                bm_add_tube(bm_dend, [sp_base, sp_neck, sp_head],
                            lambda u: 0.006 + 0.015 * max(0.0, (u - 0.42) / 0.58) ** 1.4, rings=10)
                bm_add_ellipsoid(bm_dend, sp_head, (0.026, 0.025, 0.018), u_segs=14, v_segs=10, hex_tint="#c7ebd0")
                if st > 0.7 and make_input and sign > 0:
                    spine_targets.append((sp_head, sp_dir))

        tip_start = trunk_pts[-6]
        t_end = trunk_pts[-1] + (d * 0.24 + perp2 * 0.14)
        bm_add_tube(bm_dend, catmull_rom([tip_start, (tip_start + t_end) * 0.5 + perp1 * 0.04, t_end], 6),
                    lambda t: 0.024 * (1.0 - 0.70 * t) + 0.007, rings=10)

    for idx, (sp_head, sp_dir) in enumerate(spine_targets):
        bouton_c = sp_head + sp_dir * 0.056  # Leaves visible ~0.025 synaptic cleft gap
        bm_add_ellipsoid(bm_inputs, bouton_c, (0.044, 0.038, 0.038), u_segs=18, v_segs=12)
        pre_pts = catmull_rom([bouton_c + sp_dir * 0.024,
                               bouton_c + sp_dir * 0.18 + Vector((-0.12, 0.14, 0.02)),
                               bouton_c + sp_dir * 0.44 + Vector((-0.26, 0.26, -0.04))], 7)
        bm_add_tube(bm_inputs, pre_pts, lambda t: 0.015 * (1.0 + 0.35 * (1.0 - t) ** 2), rings=10)
        if idx == 0:
            hero_bouton_pin = bouton_c

    inh_target = soma_c + Vector((-0.02, 0.56, -0.18))
    bm_add_ellipsoid(bm_inputs, inh_target, (0.048, 0.040, 0.040), u_segs=16, v_segs=12, hex_tint="#7fa4f5")
    bm_add_tube(bm_inputs, catmull_rom([inh_target, inh_target + Vector((-0.06, 0.24, -0.10)),
                                        inh_target + Vector((-0.20, 0.50, -0.14))], 6), 0.016, rings=10, hex_tint="#7fa4f5")

    create_mesh_object("Dendrites", bm_dend, mat_dend, "Dendrites & spines", "#9dc2a5",
                       amp=0.07, freq=8.0, seed=8.2, wave_fn=cell_wave_coord,
                       extras={"dendrite_path": [round(v, 4) for p in [soma_c + Vector((-1.4, 0.6, -0.2)), soma_c + Vector((-0.6, 0.22, -0.1)), soma_c] for v in p],
                               "pin_anchor": [round(v, 4) for v in (hero_dendrite_pin or soma_c + Vector((-1.3, 0.65, 0.0)))]})
    create_mesh_object("Upstream_presynaptic_inputs", bm_inputs,
                       make_material("MatUpstreamInputs", "#f5a55d", kind="membrane", rough_min=0.26, rough_max=0.42, normal_strength=0.16),
                       "Upstream presynaptic terminals", "#f5a55d", amp=0.07, freq=8.0, seed=9.1,
                       extras={"pin_anchor": [round(v, 4) for v in (hero_bouton_pin or soma_c + Vector((-1.4, 0.75, 0.1)))]})

    # 7. Seamless Color-Blended Double-Walled Hillock & AIS
    mat_hill = make_material("MatHillock", "#d9926b", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.16)
    bm = bmesh.new()
    h_xs = [-1.84 + 0.50 * (k / 18.0) for k in range(19)]
    bm_add_cutaway_tube_shell(bm, [axon_center(x) for x in h_xs],
                              outer_radii=lambda t: axon_radius(-1.84 + 0.50 * t),
                              inner_radii=lambda t: max(0.056, axon_radius(-1.84 + 0.50 * t) - (0.040 - 0.018 * t)),
                              rings=28, arc=1.42 * math.pi, cap_start=False, cap_end=False,
                              hex_outer="#da8d70", hex_inner="#b86d57")
    create_mesh_object("Axon_hillock", bm, mat_hill, "Axon hillock", "#da8d70",
                       amp=0.06, freq=8.0, seed=10.1, wave_fn=cell_wave_coord,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(-1.60) + Vector((0.0, 0.15, 0.08)))]})

    mat_ais = make_material("MatAIS", "#ebb267", kind="membrane", rough_min=0.26, rough_max=0.42, normal_strength=0.16)
    bm = bmesh.new()
    ais_xs = [-1.34 + 0.40 * (k / 14.0) for k in range(15)]
    bm_add_cutaway_tube_shell(bm, [axon_center(x) for x in ais_xs],
                              outer_radii=lambda t: axon_radius(-1.34 + 0.40 * t),
                              inner_radii=lambda t: max(0.050, axon_radius(-1.34 + 0.40 * t) - 0.020),
                              rings=24, arc=1.42 * math.pi, cap_start=False, cap_end=False,
                              hex_outer="#ebb267", hex_inner="#c48e4b")
    create_mesh_object("Axon_initial_segment", bm, mat_ais, "Axon initial segment (AIS)", "#ebb267",
                       amp=0.06, freq=12.0, seed=11.0, wave_fn=cell_wave_coord,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(-1.14) + Vector((0.0, 0.09, 0.06)))]})

    mat_ch_ais = make_material("MatChannelsAIS", "#ffd06b", kind="protein", rough_min=0.22, rough_max=0.36, metallic=0.08, normal_strength=0.24)
    bm = bmesh.new()
    for k in range(18):
        x = -1.30 + 0.32 * ((k % 6) / 5.0)
        ang = math.radians(105) + math.radians(150) * (k / 17.0)
        c = axon_center(x)
        r = axon_radius(x)
        axis = Vector((0.0, math.sin(ang), math.cos(ang)))
        bm_add_ring_protein(bm, c + axis * r, axis, 0.019, 0.006, 0.026, subunits=4, bulge=0.14)
    create_mesh_object("Initial_segment_Na_channels", bm, mat_ch_ais,
                       "Voltage-gated Na+ channel cluster (AIS)", "#ffd06b", amp=0.04, freq=15.0, seed=11.5,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(-1.12) + Vector((0.0, -0.09, 0.04)))]})

    # 8. Axolemma
    mat_axon = make_material("MatAxon", "#e0be7a", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.16)
    bm = bmesh.new()
    for x0, x1, is_cut in [(-0.94, -0.02, False), (-0.02, 0.68, True), (0.68, 2.66, False)]:
        xs = [x0 + (x1 - x0) * (k / 20.0) for k in range(21)]
        pts = [axon_center(x) for x in xs]
        if is_cut:
            bm_add_cutaway_tube_shell(bm, pts,
                                      outer_radii=lambda t, a=x0, b=x1: axon_radius(a + (b - a) * t),
                                      inner_radii=lambda t, a=x0, b=x1: axon_radius(a + (b - a) * t) - 0.018,
                                      rings=20, arc=1.38 * math.pi, cap_start=True, cap_end=True)
        else:
            bm_add_tube(bm, pts, lambda t, a=x0, b=x1: axon_radius(a + (b - a) * t),
                        rings=20, cap_start=False, cap_end=False)
    axon_spine = [axon_center(-1.82 + 4.48 * (k / 68.0)) for k in range(69)]
    create_mesh_object("Axon_axolemma", bm, mat_axon, "Axon (Axolemma)", "#e0be7a",
                       amp=0.06, freq=9.0, seed=12.0, wave_fn=cell_wave_coord,
                       extras={"axon_path": [round(v, 4) for p in axon_spine for v in p],
                               "pin_anchor": [round(v, 4) for v in (axon_center(0.42) + Vector((0.0, 0.08, 0.05)))]})

    # 9. True Spiral Myelin Lamellae + Paranodal Terminal Loops + Integrated Schwann Cytoplasmic Collar
    internodes = [(-0.90, -0.14), (-0.02, 0.68), (0.80, 1.54), (1.66, 2.42)]
    mat_myelin = make_material("MatMyelin", "#8bc4d6", kind="myelin", rough_min=0.20, rough_max=0.34, normal_strength=0.24)
    bm_mye = bmesh.new()
    bm_schw = bmesh.new()
    uv_mye = _uv_layer(bm_mye)
    col_mye = _col_layer(bm_mye)
    rgba_mye_a = (*hex_to_linear("#8bc4d6"), 1.0)
    rgba_mye_b = (*hex_to_linear("#abdced"), 1.0)
    rgba_paranode = (*hex_to_linear("#73b8b0"), 1.0)

    for idx, (a, b) in enumerate(internodes):
        is_cut = (idx == 1)
        mid_x = (a + b) * 0.5
        mid_c = axon_center(mid_x)
        if is_cut:
            # Cutaway Archimedean spiral sheet (4 continuous turns + cytoplasm-filled paranodal loops at ends)
            uv_s = uv_mye
            col_s = col_mye
            turns = 4.0
            rad_steps = 44
            x_steps = 22
            for layer in range(4):
                la = a + (3 - layer) * 0.015
                lb = b - (3 - layer) * 0.015
                xs = [la + (lb - la) * (k / x_steps) for k in range(x_steps + 1)]
                pts = [axon_center(x) for x in xs]
                r_base = lambda t, x0=la, x1=lb, l=layer: axon_radius(x0 + (x1 - x0) * t) + 0.012 + l * 0.018 * (0.20 + 0.80 * math.sin(math.pi * t) ** 0.34)
                r_out = lambda t, rb=r_base: rb(t) + 0.011
                bm_add_cutaway_tube_shell(bm_mye, pts, outer_radii=r_out, inner_radii=r_base,
                                          rings=22, arc=1.34 * math.pi, cap_start=True, cap_end=True,
                                          hex_outer="#8bc4d6" if layer % 2 == 0 else "#addded",
                                          hex_inner="#73b8b0")
                # Paranodal cytoplasm-swollen terminal loops cradling the axolemma at each step end!
                for x_loop in (la + 0.008, lb - 0.008):
                    lc = axon_center(x_loop)
                    lr = axon_radius(x_loop) + 0.014 + layer * 0.012
                    ring_pts = [lc + Vector((0.0, lr * math.cos(th), lr * math.sin(th)))
                                for th in [math.pi * (0.35 + 1.30 * (q / 14.0)) for q in range(15)]]
                    bm_add_tube(bm_mye, ring_pts, 0.010, rings=7, hex_tint="#73b8b0")
        else:
            xs = [a + (b - a) * (k / 24.0) for k in range(25)]
            pts = [axon_center(x) for x in xs]
            bm_add_tube(bm_mye, pts,
                        lambda t, x0=a, x1=b: (axon_radius(x0 + (x1 - x0) * t) + 0.094 * (0.14 + 0.86 * math.sin(math.pi * t) ** 0.42)) * (1.0 + 0.03 * math.sin(t * 14.0)),
                        rings=26, arc=2 * math.pi, cap_start=True, cap_end=True, hex_tint="#8bc4d6")
            # Stepped paranodal terminal loops & delicate Schmidt-Lanterman incisures on intact sheaths
            for x_p in (a + 0.025, b - 0.025):
                bm_add_torus(bm_mye, axon_center(x_p), (1, 0, 0), axon_radius(x_p) + 0.034, 0.011, maj_segs=18, min_segs=6, hex_tint="#78bdb5")

        # Sculpted Schwann outer cytoplasm ridge housing an integrated elongated nucleus (no floating disc!)
        ridge_xs = [a + 0.05 + (b - a - 0.10) * (k / 18.0) for k in range(19)]
        ridge_pts = []
        for k, rx in enumerate(ridge_xs):
            t_r = k / 18.0
            c = axon_center(rx)
            bulge = 0.038 * math.exp(-((t_r - 0.5) ** 2) / 0.045)
            th_r = 0.20 if not is_cut else 2.25
            base_r = axon_radius(rx) + (0.092 if not is_cut else 0.088) + bulge
            ridge_pts.append(c + Vector((0.0, base_r * math.cos(th_r), base_r * math.sin(th_r))))
        bm_add_tube(bm_schw, ridge_pts, lambda t: 0.018 + 0.024 * math.exp(-((t - 0.5) ** 2) / 0.04),
                    rings=10, hex_tint="#5aa194")
        nuc_pos = ridge_pts[len(ridge_pts) // 2]
        bm_add_ellipsoid(bm_schw, nuc_pos, (0.110, 0.030, 0.036), u_segs=18, v_segs=12, noise_amp=0.05, seed=idx + 1.0, hex_tint="#4a8a7e")

    create_mesh_object("Myelin_sheath", bm_mye, mat_myelin, "Myelin sheath (Lamellae)", "#8bc4d6",
                       amp=0.05, freq=10.0, seed=13.0,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(0.28) + Vector((0.0, -0.14, 0.09)))]})
    create_mesh_object("Schwann_cells", bm_schw,
                       make_material("MatSchwann", "#6db8a8", kind="membrane", rough_min=0.26, rough_max=0.42, normal_strength=0.16),
                       "Schwann cells & nuclei", "#6db8a8", amp=0.05, freq=9.0, seed=14.0,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(0.33) + Vector((0.0, -0.12, 0.14)))]})

    # 10. Nodes of Ranvier, Nodal Nav Channels & Juxtaparanodal Kv Channels
    nodes_intervals = [(-0.14, -0.02), (0.68, 0.80), (1.54, 1.66)]
    mat_node = make_material("MatNodes", "#f2b85e", kind="membrane", rough_min=0.24, rough_max=0.38, normal_strength=0.16)
    bm_nodes = bmesh.new()
    bm_nch = bmesh.new()
    bm_jkv = bmesh.new()
    node_centers = []
    for n_idx, (a, b) in enumerate(nodes_intervals):
        xs = [a + (b - a) * (k / 10.0) for k in range(11)]
        pts = [axon_center(x) for x in xs]
        bm_add_tube(bm_nodes, pts, lambda t, x0=a, x1=b: axon_radius(x0 + (x1 - x0) * t) + 0.009,
                    rings=20, cap_start=False, cap_end=False)
        mid_x = (a + b) * 0.5
        nc = axon_center(mid_x)
        node_centers.append(nc)
        r = axon_radius(mid_x) + 0.009
        for k in range(10):
            ang = 2 * math.pi * k / 10.0
            axis = Vector((0.0, math.cos(ang), math.sin(ang)))
            bm_add_ring_protein(bm_nch, nc + axis * r, axis, 0.020, 0.006, 0.026, subunits=4, bulge=0.14)
        for jx in (a - 0.03, b + 0.03):
            jc = axon_center(jx)
            jr = axon_radius(jx) + 0.010
            for k in range(8):
                ang = 2 * math.pi * (k + 0.5) / 8.0
                if abs(jx - 0.65) < 0.05 and abs(math.sin(ang)) > 0.35 and math.cos(ang) > 0.2:
                    continue
                axis = Vector((0.0, math.cos(ang), math.sin(ang)))
                bm_add_ring_protein(bm_jkv, jc + axis * jr, axis, 0.017, 0.005, 0.022, subunits=4, bulge=0.14)

    create_mesh_object("Nodes_of_Ranvier", bm_nodes, mat_node, "Nodes of Ranvier", "#f2b85e",
                       amp=0.05, freq=12.0, seed=15.0, wave_fn=cell_wave_coord,
                       extras={"node_centers": [round(v, 4) for p in node_centers for v in p],
                               "pin_anchor": [round(v, 4) for v in (node_centers[1] + Vector((0.0, 0.08, 0.04)))]})
    create_mesh_object("Nodal_ion_channels", bm_nch,
                       make_material("MatNodeChannels", "#ffd878", kind="protein", rough_min=0.20, rough_max=0.34, metallic=0.08, normal_strength=0.24),
                       "Nodal voltage-gated Na+ channels", "#ffd878", amp=0.04, freq=14.0, seed=15.5,
                       extras={"pin_anchor": [round(v, 4) for v in (node_centers[1] + Vector((0.0, -0.09, 0.04)))]})
    create_mesh_object("Juxtaparanodal_K_channels", bm_jkv,
                       make_material("MatJuxtaKv", "#3ab7db", kind="protein", rough_min=0.20, rough_max=0.34, metallic=0.08, normal_strength=0.24),
                       "Juxtaparanodal Kv channels", "#3ab7db", amp=0.04, freq=14.0, seed=15.8,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(0.83) + Vector((0.0, 0.09, 0.04)))]})

    # 11. Organic Branched Telodendria + En Passant Varicosities + Cutaway Hero Bouton
    mat_term = make_material("MatTerminals", "#cc8e77", kind="membrane", rough_min=0.26, rough_max=0.42, normal_strength=0.16)
    bm_term = bmesh.new()
    bm_ves = bmesh.new()
    root = axon_center(2.62)
    boutons = [
        (Vector((3.44, 0.14, 0.08)), True),
        (Vector((3.30, 0.62, -0.22)), False),
        (Vector((3.24, -0.48, 0.30)), False),
        (Vector((3.20, -0.62, -0.30)), False),
        (Vector((3.12, 0.36, 0.44)), False),
    ]
    terminal_paths = []
    for idx, (tip, hero_cut) in enumerate(boutons):
        fork = root.lerp(tip, 0.48) + Vector((0.02, 0.08 * (1 if idx % 2 == 0 else -1), 0.03 * (-1 if idx % 3 else 1)))
        pts = catmull_rom([root, fork, tip], samples_per_seg=9)
        bm_add_tube(bm_term, pts, lambda t: (0.048 * (1.0 - 0.48 * t) + 0.017) * (1.0 + 0.22 * math.exp(-((t - 0.58) ** 2) / 0.012)), rings=14)
        if hero_cut:
            bm_add_cutaway_dome(bm_term, tip, (0.175, 0.140, 0.135), thickness=0.020,
                                cut_dir=(0.15, 0.05, 0.985), cut_dot=0.25, u_segs=32, v_segs=20,
                                hex_outer="#cc8e77", hex_inner="#ad715b")
            for v_off in [(-0.048, 0.024, 0.01), (0.024, 0.048, -0.02), (0.058, -0.024, 0.01),
                          (-0.024, -0.046, 0.02), (0.044, 0.012, 0.03), (-0.055, -0.012, -0.02)]:
                bm_add_sphere(bm_ves, tip + Vector(v_off), 0.023, segs=12, rings=8)
        else:
            bm_add_ellipsoid(bm_term, tip, (0.095, 0.078, 0.075), u_segs=18, v_segs=12, noise_amp=0.06, seed=idx + 2.0)
        terminal_paths.append([round(v, 4) for p in pts for v in p])

    create_mesh_object("Axon_terminals", bm_term, mat_term, "Axon terminals (Boutons)", "#cc8e77",
                       amp=0.07, freq=9.0, seed=16.0, wave_fn=cell_wave_coord,
                       extras={"terminal_paths": terminal_paths,
                               "pin_anchor": [round(v, 4) for v in (Vector((3.44, 0.25, 0.12)))]})
    create_mesh_object("Terminal_vesicles", bm_ves,
                       make_material("MatTermVes", "#f7ba59", kind="membrane", rough_min=0.24, rough_max=0.38, normal_strength=0.14),
                       "Synaptic vesicles in terminal", "#f7ba59", amp=0.05, freq=14.0, seed=16.5,
                       extras={"pin_anchor": [round(v, 4) for v in (Vector((3.44, 0.16, 0.10)))]})

    export_glb("neuron-studio-cell.glb")


# ==============================================================================
# SCENE 2: MEMBRANE & HELICAL ION CHANNEL CUTAWAY (neuron-studio-membrane.glb)
# ==============================================================================
def build_membrane_cutaway():
    reset_scene()
    px, lx, nx, kx = -0.94, -0.32, 0.30, 0.94
    protein_holes = [(px, 0.0, 0.24), (lx, 0.0, 0.18), (nx, 0.0, 0.25), (kx, 0.0, 0.23)]

    def inside_protein(x, z):
        return any(
            math.hypot(x - hx, z - hz) < hr
            or (z > -0.02 and abs(x - hx) < hr * 0.96)
            for hx, hz, hr in protein_holes
        )

    # 1. Fluid Liquid-Crystal Bilayer + Cis-Oleoyl Kinks + Cholesterol + ECF Glycocalyx (Zero filler blobs!)
    mat_heads = make_material("MatLipidHeads", "#dfbc87", kind="membrane", rough_min=0.22, rough_max=0.36, normal_strength=0.14)
    mat_tails = make_material("MatLipidTails", "#9a7a4a", kind="lipid_tail", rough_min=0.20, rough_max=0.32, normal_strength=0.12)
    bm_heads = bmesh.new()
    bm_tails = bmesh.new()

    step = 0.075
    row_i = 0
    z = -0.52
    lip_idx = 0
    while z <= 0.40:
        x_off = (step * 0.5) if (row_i % 2) else 0.0
        x = -1.46 + x_off
        while x <= 1.46:
            if not inside_protein(x, z):
                wave_y = 0.018 * math.sin(x * 2.4 + z * 2.1) + 0.007 * math.cos(x * 4.5 - z * 3.1)
                jit_y = 0.006 * math.sin(lip_idx * 1.73)
                rot_a = lip_idx * 2.39996
                ca, sa = math.cos(rot_a), math.sin(rot_a)
                for side in (-1.0, 1.0):
                    hy = side * 0.242 + wave_y + jit_y * side
                    bm_add_ellipsoid(bm_heads, (x, hy, z), (0.039, 0.035, 0.039), u_segs=12, v_segs=8)
                    # Saturated acyl chain
                    pts1 = [
                        (x - ca * 0.012, hy - side * 0.032, z - sa * 0.012),
                        (x - ca * 0.015 + sa * 0.006, hy - side * 0.120, z - sa * 0.015 + ca * 0.006),
                        (x - ca * 0.008, hy - side * 0.214, z - sa * 0.008),
                    ]
                    # Oleoyl cis-double-bond unsaturated chain (~32 deg mid-chain bend)
                    kink = 0.030 * (1.0 if lip_idx % 2 == 0 else -1.0)
                    pts2 = [
                        (x + ca * 0.012, hy - side * 0.032, z + sa * 0.012),
                        (x + ca * 0.018, hy - side * 0.105, z + sa * 0.018),
                        (x + ca * 0.034 + sa * kink * 0.4, hy - side * 0.155, z + sa * 0.028 + kink * 0.35),
                        (x + ca * 0.016, hy - side * 0.214, z + sa * 0.014),
                    ]
                    bm_add_tube(bm_tails, pts1, 0.0082, rings=6, cap_start=False, cap_end=True, hex_tint="#a1804c")
                    bm_add_tube(bm_tails, pts2, 0.0082, rings=6, cap_start=False, cap_end=True, hex_tint="#8d6e3e")
                # Subtle glycocalyx oligosaccharide antennae on outer (ECF) heads
                if lip_idx % 13 == 3 and -0.35 < z < 0.22:
                    hy_top = 0.242 + wave_y + jit_y
                    for gi in range(3):
                        gx = x + 0.014 * gi
                        gy = hy_top + 0.044 + gi * 0.028
                        gz = z + 0.008 * math.sin(gi * 2.0 + lip_idx)
                        bm_add_sphere(bm_heads, (gx, gy, gz), 0.014, segs=8, rings=6, hex_tint="#d4ecd2")
                # Intercalated planar cholesterol steroid core between leaflets
                lip_idx += 1
                if lip_idx % 6 == 0:
                    ch_y = (0.065 if (lip_idx // 6) % 2 == 0 else -0.065) + wave_y
                    bm_add_ellipsoid(bm_tails, (x, ch_y, z + 0.008), (0.022, 0.104, 0.012),
                                     u_segs=10, v_segs=7, rot_euler=(0.06, rot_a * 0.3, 0.08), hex_tint="#cfa95d")
            x += step
        z += step * 0.87
        row_i += 1

    create_mesh_object("Phospholipid_bilayer_heads", bm_heads, mat_heads,
                       "Phospholipid bilayer (Hydrophilic heads)", "#dfbc87", amp=0.05, freq=9.0, seed=1.0,
                       extras={"pin_anchor": [-0.63, 0.26, 0.32]})
    create_mesh_object("Phospholipid_bilayer_tails", bm_tails, mat_tails,
                       "Phospholipid bilayer (Hydrophobic tails & cholesterol)", "#9a7a4a", amp=0.05, freq=12.0, seed=1.4,
                       extras={"pin_anchor": [-0.61, 0.02, 0.32]})

    # 2. Na+/K+ ATPase Pump (px = -0.94): M7-M10 scaffold + A/P/N domains + E1<->E2 morphing transport cradle
    bm = bmesh.new()
    for ang_deg in (40, 145, 220, 320):
        ang = math.radians(ang_deg)
        dir_r = Vector((math.cos(ang), 0.0, math.sin(ang)))
        bm_add_helix_coil(
            bm,
            Vector((px, -0.31, 0.0)) + dir_r * 0.145,
            Vector((px, 0.31, 0.0)) + dir_r * 0.145,
            coil_r=0.016, wire_r=0.022, turns=2.5, steps=20, phase=ang, rings=8, hex_tint="#7363c7"
        )
    # Cytoplasmic P-type ATPase Actuator (A), Phosphorylation (P), and hinged Nucleotide-binding (N) jaw
    bm_add_ellipsoid(bm, (px - 0.11, -0.36, 0.05), (0.082, 0.072, 0.062), u_segs=16, v_segs=10, noise_amp=0.09, seed=2.1, hex_tint="#6a59bd")
    bm_add_ellipsoid(bm, (px + 0.01, -0.34, -0.02), (0.078, 0.068, 0.058), u_segs=14, v_segs=10, noise_amp=0.08, seed=2.3, hex_tint="#8b7ce3")
    bm_add_tube(bm, catmull_rom([(px + 0.03, -0.33, 0.01), (px + 0.10, -0.39, 0.05), (px + 0.15, -0.45, 0.06)], 5),
                lambda t: 0.045 * (0.9 + 0.25 * math.sin(math.pi * t)), rings=10, hex_tint="#7d6dd4")
    bm_add_ellipsoid(bm, (px + 0.14, -0.45, 0.05), (0.086, 0.068, 0.064), u_segs=16, v_segs=10, noise_amp=0.09, seed=2.5, hex_tint="#9c8ef0")
    create_mesh_object("Na_K_ATPase_pump", bm,
                       make_material("MatPump", "#8b7ae0", kind="protein", rough_min=0.22, rough_max=0.36, normal_strength=0.22),
                       "Na+/K+ ATPase pump", "#8b7ae0", amp=0.05, freq=8.0, seed=2.0,
                       extras={"pivot": [px, 0.0, 0.0], "pump_x": px, "atp_pocket": [px + 0.09, -0.38, 0.10],
                               "pin_anchor": [px - 0.12, 0.18, 0.14]})

    def build_pump_cradle(bm_target, e2_state):
        # Twin E1/E2 gating lobes: E1 (0.0) opens downward to ICF; E2 (1.0) opens upward to ECF
        for sign in (-1.0, 1.0):
            top_x = sign * (0.042 + 0.056 * e2_state)
            bot_x = sign * (0.096 - 0.054 * e2_state)
            pts = catmull_rom([
                (bot_x, -0.24, 0.0),
                (sign * 0.052, 0.0, 0.01 * sign),
                (top_x, 0.24, 0.0),
            ], 6)
            bm_add_tube(bm_target, pts, lambda t: 0.030 * (0.85 + 0.30 * math.sin(math.pi * t)), rings=10, hex_tint="#b5a7f5")

    bm_rock, rock_morph = build_dual_morph_coords(build_pump_cradle)
    pump_rocker = create_mesh_object("NaK_pump_rocker", bm_rock,
                                     make_material("MatPumpRocker", "#b5a7f5", kind="protein", rough_min=0.20, rough_max=0.34, normal_strength=0.20),
                                     "Na+/K+ pump conformational domain", "#b5a7f5", amp=0.04, freq=10.0, seed=2.2,
                                     origin_offset=(px, 0.0, 0.0), extras={"pin_anchor": [px, 0.02, 0.05]})
    pump_rocker.location = B((px, 0.0, 0.0))
    apply_morph_target(pump_rocker, "E2_Outward", rock_morph)

    bm = bmesh.new()
    bm_add_ellipsoid(bm, (px + 0.09, -0.38, 0.09), (0.048, 0.032, 0.032), u_segs=16, v_segs=10, noise_amp=0.10, seed=2.5, hex_tint="#f5d76e")
    for po in ((-0.035, 0.008, 0.02), (0.0, 0.016, 0.022), (0.035, 0.008, 0.02)):
        bm_add_sphere(bm, (px + 0.09 + po[0], -0.38 + po[1], 0.09 + po[2]), 0.015, segs=10, rings=8, hex_tint="#fff0a6")
    create_mesh_object("ATP_binding_site", bm,
                       make_material("MatATP", "#f5d76e", kind="protein", rough_min=0.20, rough_max=0.34,
                                     emission_hex="#f5d76e", emission_strength=0.22, normal_strength=0.18),
                       "ATP hydrolysis site", "#f5d76e", amp=0.05, freq=11.0, seed=2.7,
                       extras={"pin_anchor": [px + 0.09, -0.38, 0.12]})

    # 3. K+ Leak Channel (lx = -0.32) — Coiled two-pore domain architecture
    bm = bmesh.new()
    for ang_deg in (30, 150, 210, 330):
        ang = math.radians(ang_deg)
        bm_add_cryo_subunit_verts(bm, (lx, 0.0, 0.0), Vector((math.cos(ang), 0.0, math.sin(ang))), 0.58,
                                  pore_r=0.088, hel_r=0.022, twist_rad=0.52, selectivity_pinch=0.024, loop_bulge=0.024,
                                  hex_pore="#4dc4b0", hex_vsd="#2b9180", hex_s4="#82f2df", hex_filter="#a6fff0", morph_state=0.45)
    create_mesh_object("K_leak_channel", bm,
                       make_material("MatKLeak", "#4dc4b0", kind="protein", rough_min=0.22, rough_max=0.36, normal_strength=0.22),
                       "K+ leak channel", "#4dc4b0", amp=0.05, freq=9.0, seed=3.0,
                       extras={"pore_x": lx, "pin_anchor": [lx - 0.09, 0.18, 0.12]})

    # 4. Voltage-gated Na+ Channel (Nav, nx = +0.30) with S4/S6 Activate morph + coiled cryo-EM subunits + IFMT collar
    def build_nav_mesh(bm_target, m_st):
        for ang_deg in (145, 215, 290, 355):
            ang = math.radians(ang_deg)
            bm_add_cryo_subunit_verts(bm_target, (nx, 0.0, 0.0), Vector((math.cos(ang), 0.0, math.sin(ang))), 0.66,
                                      pore_r=0.118, hel_r=0.026, twist_rad=0.68, selectivity_pinch=0.028,
                                      hex_pore="#f0a848", hex_vsd="#c96b2c", hex_s4="#ffe57f", hex_filter="#fff2bf",
                                      morph_state=m_st)
        bm_add_torus(bm_target, (nx, -0.26, 0.0), (0, 1, 0), 0.145, 0.018, maj_segs=22, min_segs=8, hex_tint="#cc7635")

    bm_nav, nav_morph = build_dual_morph_coords(build_nav_mesh)
    nav_obj = create_mesh_object("Voltage_gated_Na_channel", bm_nav,
                                 make_material("MatNav", "#eba148", kind="protein", rough_min=0.22, rough_max=0.36, normal_strength=0.22),
                                 "Voltage-gated Na+ channel (Nav)", "#eba148", amp=0.05, freq=8.0, seed=4.0,
                                 extras={"pore_x": nx, "pin_anchor": [nx - 0.16, 0.20, 0.14]})
    apply_morph_target(nav_obj, "Activate", nav_morph)

    # Lower S6 bundle-crossing helical collars seated flush inside intracellular base (no floating banana shapes!)
    for side_label, sign in (("L", -1.0), ("R", 1.0)):
        bm = bmesh.new()
        p_pts = catmull_rom([
            (0.0, 0.0, 0.0),
            (-sign * 0.036, -0.012, 0.016),
            (-sign * 0.072, -0.018, 0.004),
        ], 6)
        bm_add_tube(bm, p_pts, lambda t: 0.020 * (0.85 + 0.35 * math.sin(math.pi * t)), rings=10, hex_tint="#ffd278")
        gate = create_mesh_object(f"Nav_activation_gate_{side_label}", bm,
                                  make_material(f"MatNavM{side_label}", "#ffd278", kind="protein", rough_min=0.20, rough_max=0.34, normal_strength=0.18),
                                  "Nav activation gate (m-gate)", "#ffd278", amp=0.04, freq=12.0, seed=4.3,
                                  origin_offset=(nx + sign * 0.088, -0.13, 0.0),
                                  extras={"pin_anchor": [nx + sign * 0.05, -0.14, 0.03]})
        gate.location = B((nx + sign * 0.088, -0.13, 0.0))

    # Structured Domain III-IV IFMT hydrophobic motif hairpin & dock wedge (no clown-nose ball!)
    bm = bmesh.new()
    chain_steps = 18

    def eval_ifmt_chain(plug_frac, t):
        p0 = Vector((0.0, 0.0, 0.0))
        p1_rest = Vector((0.04, -0.10, 0.02))
        p2_rest = Vector((0.10, -0.14, 0.02))
        p3_rest = Vector((0.16, -0.11, 0.01))

        p1_plug = Vector((0.04, -0.05, 0.035))
        p2_plug = Vector((0.10, 0.01, 0.025))
        p3_plug = Vector((0.16, 0.055, 0.00))
        pts = [p0, p1_rest.lerp(p1_plug, plug_frac), p2_rest.lerp(p2_plug, plug_frac), p3_rest.lerp(p3_plug, plug_frac)]
        cr = catmull_rom(pts, 6)
        u = t * (len(cr) - 1)
        idx = min(len(cr) - 2, int(u))
        return cr[idx].lerp(cr[idx + 1], u - idx)

    rest_cpts = [eval_ifmt_chain(0.0, k / (chain_steps - 1)) for k in range(chain_steps)]
    bm_add_tube(bm, rest_cpts, 0.013, rings=10, hex_tint="#c94949")
    chain_vert_count = len(bm.verts)
    tip_rest = rest_cpts[-1] + Vector((0.0, 0.018, 0.0))
    # Multi-lobed hydrophobic IFMT motif hairpin wedge (Ile-Phe-Met-Thr hydrophobic triad)
    bm_add_ellipsoid(bm, tip_rest, (0.044, 0.034, 0.038), u_segs=16, v_segs=10, noise_amp=0.14, seed=4.8, hex_tint="#df5656")
    bm_add_ellipsoid(bm, tip_rest + Vector((0.022, 0.012, 0.014)), (0.024, 0.022, 0.022), u_segs=12, v_segs=8, hex_tint="#f59562")
    bm.verts.ensure_lookup_table()
    rest_local_cos = [Vector((v.co.x, v.co.z, -v.co.y)) for v in bm.verts]

    h_gate = create_mesh_object("Nav_inactivation_gate", bm,
                                make_material("MatNavH", "#e85858", kind="protein", rough_min=0.22, rough_max=0.36, normal_strength=0.22),
                                "Nav inactivation gate (h-gate ball)", "#e85858", amp=0.05, freq=10.0, seed=4.8,
                                snap_anchor=False,
                                extras={"pin_anchor": [nx, -0.37, 0.04], "pin_anchor_morph": [nx, -0.20, 0.04]})
    h_gate.location = B((nx - 0.16, -0.27, 0.0))
    h_gate.shape_key_add(name="Basis", from_mix=False)
    inact_key = h_gate.shape_key_add(name="Inactivate", from_mix=False)

    plug_cpts = [eval_ifmt_chain(1.0, k / (chain_steps - 1)) for k in range(chain_steps)]
    wedge_delta = (plug_cpts[-1] + Vector((0.0, 0.018, 0.0))) - tip_rest
    rings_tube = 10
    for vi in range(len(h_gate.data.vertices)):
        if vi < chain_steps * rings_tube:
            step_i = min(chain_steps - 1, vi // rings_tube)
            delta = plug_cpts[step_i] - rest_cpts[step_i]
            inact_key.data[vi].co = B(rest_local_cos[vi] + delta)
        elif vi < chain_vert_count:
            delta = (plug_cpts[0] - rest_cpts[0]) if vi == chain_vert_count - 2 else (plug_cpts[-1] - rest_cpts[-1])
            inact_key.data[vi].co = B(rest_local_cos[vi] + delta)
        else:
            inact_key.data[vi].co = B(rest_local_cos[vi] + wedge_delta)

    # 5. Voltage-gated K+ Channel (Kv, kx = +0.94) with S4/S6 Activate morph + S6 cuff gates
    def build_kv_mesh(bm_target, n_st):
        for ang_deg in (145, 215, 290, 355):
            ang = math.radians(ang_deg)
            bm_add_cryo_subunit_verts(bm_target, (kx, 0.0, 0.0), Vector((math.cos(ang), 0.0, math.sin(ang))), 0.62,
                                      pore_r=0.112, hel_r=0.025, twist_rad=0.64, selectivity_pinch=0.026,
                                      hex_pore="#45c4eb", hex_vsd="#257da3", hex_s4="#9af2ff", hex_filter="#d1f9ff",
                                      morph_state=n_st)

    bm_kv, kv_morph = build_dual_morph_coords(build_kv_mesh)
    kv_obj = create_mesh_object("Voltage_gated_K_channel", bm_kv,
                                make_material("MatKv", "#3ab7db", kind="protein", rough_min=0.22, rough_max=0.36, normal_strength=0.22),
                                "Voltage-gated K+ channel (Kv)", "#3ab7db", amp=0.05, freq=8.5, seed=5.0,
                                extras={"pore_x": kx, "pin_anchor": [kx + 0.14, 0.18, 0.14]})
    apply_morph_target(kv_obj, "Activate", kv_morph)

    for side_label, sign in (("L", -1.0), ("R", 1.0)):
        bm = bmesh.new()
        p_pts = catmull_rom([(0.0, 0.0, 0.0), (-sign * 0.036, -0.008, 0.018), (-sign * 0.072, 0.008, 0.0)], 6)
        bm_add_tube(bm, p_pts, lambda t: 0.020 * (0.85 + 0.35 * math.sin(math.pi * t)), rings=10, hex_tint="#7ae0fa")
        kv_gate = create_mesh_object(f"Kv_activation_gate_{side_label}", bm,
                                     make_material(f"MatKvG{side_label}", "#7ae0fa", kind="protein", rough_min=0.20, rough_max=0.34, normal_strength=0.18),
                                     "Kv channel activation gate", "#7ae0fa", amp=0.04, freq=12.0, seed=5.3,
                                     origin_offset=(kx + sign * 0.084, -0.21, 0.0),
                                     extras={"pin_anchor": [kx + sign * 0.05, -0.21, 0.03]})
        kv_gate.location = B((kx + sign * 0.084, -0.21, 0.0))

    export_glb("neuron-studio-membrane.glb")


# ==============================================================================
# SCENE 3: TRIPARTITE CHEMICAL SYNAPSE (neuron-studio-synapse.glb)
# ==============================================================================
def build_chemical_synapse():
    reset_scene()

    # 1. Presynaptic Terminal Dome + Continuous Rim Cross-Section Lipids + Active-Zone Double Bilayer
    bm = bmesh.new()
    u_segs = 48
    profile = [(0.92, 0.25), (1.02, 0.42), (1.06, 0.64), (0.94, 0.88),
               (0.68, 1.08), (0.38, 1.24), (0.34, 1.44)]
    outer_rows, inner_rows = [], []
    a0, a1 = math.radians(130), math.radians(410)
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm)
    rgba_shell_o = (*hex_to_linear("#78ad98"), 1.0)
    rgba_shell_i = (*hex_to_linear("#96c7b2"), 1.0)

    for r_val, y_val in profile:
        orow, irow = [], []
        for j in range(u_segs + 1):
            ang = a0 + (a1 - a0) * j / u_segs
            ca, sa = math.cos(ang), math.sin(ang)
            orow.append(bm.verts.new(B((r_val * ca, y_val, r_val * sa))))
            irow.append(bm.verts.new(B(((r_val - 0.068) * ca, y_val, (r_val - 0.068) * sa))))
        outer_rows.append(orow)
        inner_rows.append(irow)
    for i in range(len(profile) - 1):
        v0, v1 = i / (len(profile) - 1), (i + 1) / (len(profile) - 1)
        for j in range(u_segs):
            u0, u1 = j / u_segs, (j + 1) / u_segs
            _new_uv_face(bm, uv_lay, (outer_rows[i][j], outer_rows[i][j + 1], outer_rows[i + 1][j + 1], outer_rows[i + 1][j]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), rgba_shell_o, col_lay)
            _new_uv_face(bm, uv_lay, (inner_rows[i][j], inner_rows[i + 1][j], inner_rows[i + 1][j + 1], inner_rows[i][j + 1]),
                         ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), rgba_shell_i, col_lay)
        _new_uv_face(bm, uv_lay, (outer_rows[i][0], inner_rows[i][0], inner_rows[i + 1][0], outer_rows[i + 1][0]),
                     ((0, v0), (0.2, v0), (0.2, v1), (0, v1)), rgba_shell_o, col_lay)
        _new_uv_face(bm, uv_lay, (outer_rows[i][-1], outer_rows[i + 1][-1], inner_rows[i + 1][-1], inner_rows[i][-1]),
                     ((0, v0), (0, v1), (0.2, v1), (0.2, v0)), rgba_shell_o, col_lay)
    for j in range(u_segs):
        _new_uv_face(bm, uv_lay, (outer_rows[-1][j], outer_rows[-1][j + 1], inner_rows[-1][j + 1], inner_rows[-1][j]),
                     ((0, 0), (1, 0), (1, 0.2), (0, 0.2)), rgba_shell_o, col_lay)

    # Continuous phospholipid head/tail border wrapping up both cutaway edges of the bouton
    for cut_ang in (a0, a1):
        ca, sa = math.cos(cut_ang), math.sin(cut_ang)
        for k in range(18):
            t_p = k / 17.0
            f_idx = t_p * (len(profile) - 2)
            pi = min(len(profile) - 2, int(f_idx))
            pf = f_idx - pi
            r_p = profile[pi][0] * (1.0 - pf) + profile[pi + 1][0] * pf
            y_p = profile[pi][1] * (1.0 - pf) + profile[pi + 1][1] * pf
            if 0.34 < y_p < 1.32:
                p_out = (r_p * ca, y_p, r_p * sa)
                p_in = ((r_p - 0.068) * ca, y_p, (r_p - 0.068) * sa)
                bm_add_sphere(bm, p_out, 0.022, segs=8, rings=6, hex_tint="#dfbe87")
                bm_add_sphere(bm, p_in, 0.020, segs=8, rings=6, hex_tint="#dfbe87")
                bm_add_tube(bm, [p_out, p_in], 0.0065, rings=5, cap_start=False, cap_end=False, hex_tint="#9e7f4e")

    cav_sites = [(-0.52, 0.14), (0.52, 0.14)]
    reuptake_sites = [(-0.78, -0.10), (0.78, -0.10)]
    fusion_site = (0.0, 0.12)
    z = -0.82
    row_idx = 0
    while z <= 0.42:
        x = -0.88 + (0.036 if row_idx % 2 else 0.0)
        while x <= 0.88:
            if math.hypot(x, z) < 0.89 and z < 0.34 + 0.12 * abs(x):
                skip = any(math.hypot(x - hx, z - hz) < 0.15 for hx, hz in cav_sites + reuptake_sites)
                skip = skip or math.hypot(x - fusion_site[0], z - fusion_site[1]) < 0.21
                if not skip:
                    bm_add_sphere(bm, (x, 0.255, z), 0.029, segs=10, rings=7, hex_tint="#dfbe87")
                    bm_add_sphere(bm, (x, 0.375, z), 0.027, segs=10, rings=7, hex_tint="#dfbe87")
                    bm_add_tube(bm, [(x - 0.009, 0.280, z), (x - 0.009, 0.350, z)], 0.0075, rings=5, cap_start=False, cap_end=False, hex_tint="#a18250")
                    bm_add_tube(bm, [(x + 0.011, 0.280, z), (x + 0.016, 0.315, z + 0.008), (x + 0.009, 0.350, z)], 0.0075, rings=5, cap_start=False, cap_end=False, hex_tint="#8d6e3f")
            x += 0.072
        z += 0.066
        row_idx += 1

    create_mesh_object("Presynaptic_terminal", bm,
                       make_material("MatPreTerm", "#8ebfa8", kind="membrane", rough_min=0.26, rough_max=0.42, normal_strength=0.14),
                       "Presynaptic terminal (Axon bouton)", "#8ebfa8", amp=0.05, freq=7.0, seed=1.0,
                       extras={"pin_anchor": [-0.82, 0.62, 0.50]})

    # 2. Cristae Terminal Mitochondrion & Microtubule Rail
    bm = bmesh.new()
    bm_add_cutaway_mitochondrion(bm, (0.48, 0.84, -0.06), (0.21, 0.115, 0.115), (0.22, 0.10, -0.42))
    create_mesh_object("Presynaptic_mitochondrion", bm,
                       make_material("MatSynMito", "#d95d43", kind="organelle", rough_min=0.24, rough_max=0.42, normal_strength=0.28),
                       "Terminal mitochondrion (ATP)", "#d95d43", amp=0.06, freq=12.0, seed=2.0,
                       extras={"pin_anchor": [0.48, 0.85, 0.02]})

    bm = bmesh.new()
    bm_add_tube(bm, catmull_rom([(-0.08, 1.40, -0.18), (-0.05, 1.06, -0.15), (-0.02, 0.72, -0.05), (0.04, 0.54, 0.02)], 6),
                0.021, rings=10)
    bm_add_tube(bm, catmull_rom([(-0.06, 1.12, -0.16), (-0.26, 0.88, -0.14), (-0.42, 0.70, -0.08)], 5),
                0.015, rings=8)
    create_mesh_object("Presynaptic_microtubule", bm,
                       make_material("MatSynMT", "#9cd4c7", kind="myelin", rough_min=0.24, rough_max=0.38, normal_strength=0.20),
                       "Microtubule transport rail", "#9cd4c7", amp=0.04, freq=10.0, seed=2.3,
                       extras={"pin_anchor": [-0.04, 1.02, -0.12]})

    # 3. Coiled Voltage-gated Ca2+ channels
    bm = bmesh.new()
    for cx, cz in cav_sites:
        for ang_deg in (35, 125, 215, 305):
            ang = math.radians(ang_deg)
            bm_add_cryo_subunit_verts(bm, (cx, 0.31, cz), Vector((math.cos(ang), 0.0, math.sin(ang))),
                                      0.25, pore_r=0.062, hel_r=0.014, twist_rad=0.58, selectivity_pinch=0.012, loop_bulge=0.016,
                                      hex_pore="#4aa9ea", hex_vsd="#2b7cb5", hex_s4="#9ee3ff", hex_filter="#c4edff", morph_state=0.7)
    create_mesh_object("Voltage_gated_Ca_channels", bm,
                       make_material("MatCav", "#4aa9ea", kind="protein", rough_min=0.22, rough_max=0.36, normal_strength=0.22),
                       "Voltage-gated Ca2+ channels", "#4aa9ea", amp=0.05, freq=10.0, seed=3.0,
                       extras={"cav_sites": [round(v, 4) for p in cav_sites for v in p],
                               "pin_anchor": [-0.52, 0.34, 0.22]})

    for idx, (cx, cz) in enumerate(cav_sites):
        bm = bmesh.new()
        bm_add_ellipsoid(bm, (0.0, 0.0, 0.0), (0.040, 0.017, 0.040), u_segs=14, v_segs=10)
        g = create_mesh_object(f"Cav_gate_{idx}", bm,
                               make_material(f"MatCavG{idx}", "#89d6ff", kind="protein", rough_min=0.20, rough_max=0.34, normal_strength=0.18),
                               "Ca2+ channel gate", "#89d6ff", amp=0.04, freq=12.0, seed=3.4,
                               origin_offset=(cx, 0.20, cz), extras={"pin_anchor": [cx, 0.20, cz + 0.04]})
        g.location = B((cx, 0.20, cz))

    # 4. Detailed Double-Leaflet Reserve Vesicles + Smooth Omega Morph Vesicle + Prominent 4-Helix SNAREs
    bm = bmesh.new()
    res_ves = [(-0.42, 0.65, -0.06), (-0.18, 0.90, -0.22), (0.24, 0.68, -0.20), (-0.45, 0.96, -0.14)]
    for vx, vy, vz in res_ves:
        bm_add_cutaway_dome(bm, (vx, vy, vz), (0.122, 0.122, 0.122), thickness=0.022,
                            cut_dir=(0.0, 0.0, 1.0), cut_dot=0.28, u_segs=28, v_segs=18,
                            hex_outer="#d69464", hex_inner="#a16039")
        # V-ATPase surface protein crown on vesicle membrane + lipid head rim markers
        bm_add_ring_protein(bm, (vx - 0.08, vy + 0.09, vz - 0.03), (-0.6, 0.7, -0.2), 0.030, 0.010, 0.048, subunits=4, hex_tint="#f2c46b")
        for q_off in ((-0.032, 0.025, 0.01), (0.028, 0.030, -0.01), (-0.015, -0.032, 0.02),
                      (0.035, -0.020, 0.01), (0.002, 0.005, -0.025), (-0.042, -0.005, -0.02)):
            bm_add_sphere(bm, (vx + q_off[0], vy + q_off[1], vz + q_off[2]), 0.018, segs=10, rings=8, hex_tint="#ffa26b")
        bm_add_tube(bm, [(vx, vy + 0.11, vz), (vx * 0.4, vy + 0.14, -0.14)], 0.008, rings=6, hex_tint="#9ad1c4")
    create_mesh_object("Reserve_synaptic_vesicles", bm,
                       make_material("MatVes", "#d69464", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14),
                       "Reserve synaptic vesicles", "#d69464", amp=0.05, freq=9.0, seed=4.0,
                       extras={"pin_anchor": [-0.42, 0.65, 0.06]})

    bm = bmesh.new()
    f_segs, f_rings = 32, 22
    fv_grid = []
    fx, fz = fusion_site
    for i in range(f_rings + 1):
        t = i / f_rings
        row = []
        for j in range(f_segs):
            phi = math.radians(125) + math.radians(290) * j / (f_segs - 1)
            theta = 0.22 + (math.pi - 0.30) * t
            r = 0.130
            px_v = fx + r * math.sin(theta) * math.cos(phi)
            py_v = 0.44 - r * math.cos(theta)
            pz_v = fz + r * math.sin(theta) * math.sin(phi)
            row.append(bm.verts.new(B((px_v, py_v, pz_v))))
        fv_grid.append(row)
    for i in range(f_rings):
        for j in range(f_segs - 1):
            _new_uv_face(bm, uv_lay, (fv_grid[i][j], fv_grid[i][j + 1], fv_grid[i + 1][j + 1], fv_grid[i + 1][j]),
                         ((j / f_segs, i / f_rings), ((j + 1) / f_segs, i / f_rings),
                          ((j + 1) / f_segs, (i + 1) / f_rings), (j / f_segs, (i + 1) / f_rings)))
    fusing = create_mesh_object("Fusing_synaptic_vesicle", bm,
                                make_material("MatFusingVes", "#ebaa6a", kind="membrane", rough_min=0.24, rough_max=0.38, normal_strength=0.14),
                                "Synaptic vesicle (Exocytosis)", "#ebaa6a", amp=0.05, freq=10.0, seed=4.5,
                                snap_anchor=False,
                                extras={"fusion_site": [fx, 0.26, fz],
                                        "pin_anchor": [fx - 0.11, 0.48, fz + 0.08],
                                        "pin_anchor_morph": [fx - 0.13, 0.34, fz + 0.09]})
    fusing.shape_key_add(name="Basis", from_mix=False)
    exo_key = fusing.shape_key_add(name="Exocytosis", from_mix=False)
    for i in range(f_rings + 1):
        t = i / f_rings
        for j in range(f_segs):
            v_idx = i * f_segs + j
            phi = math.radians(125) + math.radians(290) * j / (f_segs - 1)
            neck = 0.13 + 0.09 * ((1.0 - t) ** 2.4)
            py_v = 0.255 + 0.205 * (t ** 0.85)
            px_v = fx + neck * math.cos(phi) * (0.48 + 0.52 * math.sin(min(math.pi, t * math.pi + 0.45)))
            pz_v = fz + neck * math.sin(phi) * (0.48 + 0.52 * math.sin(min(math.pi, t * math.pi + 0.45)))
            exo_key.data[v_idx].co = B((px_v, py_v, pz_v))

    # Exposed Multi-Subunit 4-Helix SNARE Bundles + Bilobed C2AB Synaptotagmin Sensors
    bm = bmesh.new()
    synaptotagmin_sites = []
    snare_colors = ("#e07e6b", "#92d48a", "#6bb87a", "#ebbf65")
    for sx in (-0.16, 0.16):
        for hi, helix_off in enumerate((0.0, 1.57, 3.14, 4.71)):
            pts = [
                (fx + sx + 0.028 * math.cos(k * 0.85 + helix_off),
                 0.27 + 0.19 * (k / 11.0),
                 fz + 0.028 * math.sin(k * 0.85 + helix_off))
                for k in range(12)
            ]
            bm_add_tube(bm, pts, 0.0115, rings=8, hex_tint=snare_colors[hi])
        # Prominent twin C2A / C2B synaptotagmin calcium-sensor domains perched right inside cleft opening
        st_pos = (fx + sx * 1.15, 0.295, fz + 0.045)
        synaptotagmin_sites.extend(round(v, 4) for v in st_pos)
        bm_add_ellipsoid(bm, st_pos, (0.036, 0.030, 0.028), u_segs=14, v_segs=10, hex_tint="#b6f09e")
        bm_add_ellipsoid(bm, (st_pos[0] * 0.88, st_pos[1] - 0.036, st_pos[2] + 0.015), (0.028, 0.026, 0.024), u_segs=12, v_segs=8, hex_tint="#8de08b")
    create_mesh_object("SNARE_complexes", bm,
                       make_material("MatSNARE", "#92d48a", kind="protein", rough_min=0.24, rough_max=0.38, normal_strength=0.20),
                       "SNARE fusion proteins & synaptotagmin", "#92d48a", amp=0.05, freq=12.0, seed=4.9,
                       extras={"synaptotagmin_sites": synaptotagmin_sites,
                               "pin_anchor": [fx + 0.17, 0.34, fz + 0.06]})

    # 5. Reuptake Transporters, ColQ-Stalked Tetrameric Cleft Enzymes & Feathered Astrocytic Leaf
    bm = bmesh.new()
    for rx, rz in reuptake_sites:
        bm_add_ring_protein(bm, (rx, 0.31, rz), (0, 1, 0), 0.104, 0.034, 0.25, subunits=4, bulge=0.18)
    create_mesh_object("Presynaptic_reuptake_transporters", bm,
                       make_material("MatReuptake", "#a387e0", kind="protein", rough_min=0.22, rough_max=0.36, normal_strength=0.22),
                       "Presynaptic reuptake transporters", "#a387e0", amp=0.05, freq=10.0, seed=5.2,
                       extras={"reuptake_sites": [round(v, 4) for p in reuptake_sites for v in p],
                               "pin_anchor": [-0.78, 0.34, -0.02]})

    # Authentic ColQ collagen-stalked 4-subunit tetrameric cleft enzymes (replaces single pink spheres)
    bm = bmesh.new()
    enzyme_pos = [(-0.26, -0.05, 0.15), (0.28, -0.05, 0.12), (-0.12, -0.06, -0.15)]
    for ex, ey, ez in enzyme_pos:
        stalk_pts = catmull_rom([(ex, -0.22, ez), (ex + 0.015, -0.14, ez + 0.01), (ex, ey - 0.01, ez)], 5)
        bm_add_tube(bm, stalk_pts, lambda t: 0.0085 + 0.003 * math.sin(t * 9.0), rings=7, hex_tint="#a66480")
        for sub_ang in (0.0, 1.57, 3.14, 4.71):
            sx_e = ex + 0.026 * math.cos(sub_ang)
            sz_e = ez + 0.026 * math.sin(sub_ang)
            bm_add_ellipsoid(bm, (sx_e, ey + 0.006 * math.sin(sub_ang * 2), sz_e),
                             (0.028, 0.024, 0.026), u_segs=12, v_segs=8, noise_amp=0.14, seed=sub_ang + ex * 5,
                             hex_tint="#e682a4" if sub_ang < 3.0 else "#c76186")
    create_mesh_object("Cleft_enzymes", bm,
                       make_material("MatEnzymes", "#de789a", kind="protein", rough_min=0.24, rough_max=0.40, normal_strength=0.22),
                       "Synaptic cleft degradative enzymes", "#de789a", amp=0.06, freq=12.0, seed=5.8,
                       extras={"enzyme_sites": [round(v, 4) for p in enzyme_pos for v in p],
                               "pin_anchor": [-0.26, -0.04, 0.17]})

    # Organic tapered Perisynaptic Astrocytic Leaf (PAP) cradling right cleft with trimeric EAAT bowls
    bm = bmesh.new()
    astro_pts = catmull_rom([(1.24, -0.56, -0.28), (1.05, -0.20, -0.10), (0.98, 0.05, -0.02),
                             (1.06, 0.30, -0.10), (1.28, 0.60, -0.28)], 9)
    bm_add_ribbon_sheet(bm, astro_pts, lambda t: Vector((0.92, 0.0, 0.38)), half_height=0.24, thickness=0.13,
                        end_taper=0.06, hex_tint="#5daec0")
    bm_add_tube(bm, catmull_rom([(1.08, 0.32, -0.10), (1.18, 0.50, -0.18), (1.30, 0.66, -0.28)], 5),
                lambda t: 0.036 * (1.0 - 0.72 * t) + 0.008, rings=9, hex_tint="#519fb0")
    bm_add_tube(bm, catmull_rom([(1.06, -0.22, -0.10), (1.16, -0.44, -0.18), (1.28, -0.60, -0.28)], 5),
                lambda t: 0.036 * (1.0 - 0.72 * t) + 0.008, rings=9, hex_tint="#519fb0")
    eaat_sites = [(0.92, -0.02, 0.04), (0.93, 0.14, -0.04), (0.92, -0.14, -0.04)]
    for ex, ey, ez in eaat_sites:
        bm_add_ring_protein(bm, (ex, ey, ez), (-1, 0, 0.25), 0.068, 0.020, 0.13, subunits=3, bulge=0.18, hex_tint="#95ecf7")
    create_mesh_object("Astrocytic_process", bm,
                       make_material("MatAstrocyte", "#67b7c4", kind="membrane", rough_min=0.26, rough_max=0.42, normal_strength=0.15),
                       "Astrocytic process (EAAT clearance)", "#67b7c4", amp=0.05, freq=8.0, seed=6.2,
                       extras={"eaat_sites": [round(v, 4) for p in eaat_sites for v in p],
                               "pin_anchor": [1.04, 0.18, 0.02]})

    # 6. Postsynaptic Dendritic Spine Shell + Continuous Rim Cross-Section Lipids
    receptor_sites = [(-0.38, 0.08), (0.02, 0.14), (0.42, 0.06)]
    bm = bmesh.new()
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm)
    rgba_sp_o = (*hex_to_linear("#6fa695"), 1.0)
    rgba_sp_i = (*hex_to_linear("#8fc2b1"), 1.0)
    spine_prof = [(0.94, -0.22), (0.98, -0.34), (0.82, -0.52), (0.50, -0.68), (0.34, -0.86), (0.32, -1.12)]
    s_out, s_in = [], []
    sa0, sa1, su = math.radians(130), math.radians(410), 48
    for r_val, y_val in spine_prof:
        orow, irow = [], []
        for j in range(su + 1):
            ang = sa0 + (sa1 - sa0) * j / su
            ca, sa = math.cos(ang), math.sin(ang)
            orow.append(bm.verts.new(B((r_val * ca, y_val, r_val * sa))))
            irow.append(bm.verts.new(B(((r_val - 0.060) * ca, y_val, (r_val - 0.060) * sa))))
        s_out.append(orow)
        s_in.append(irow)
    for i in range(len(spine_prof) - 1):
        v0, v1 = i / (len(spine_prof) - 1), (i + 1) / (len(spine_prof) - 1)
        for j in range(su):
            u0, u1 = j / su, (j + 1) / su
            _new_uv_face(bm, uv_lay, (s_out[i][j], s_out[i + 1][j], s_out[i + 1][j + 1], s_out[i][j + 1]),
                         ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), rgba_sp_o, col_lay)
            _new_uv_face(bm, uv_lay, (s_in[i][j], s_in[i][j + 1], s_in[i + 1][j + 1], s_in[i + 1][j]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), rgba_sp_i, col_lay)
        _new_uv_face(bm, uv_lay, (s_out[i][0], s_out[i + 1][0], s_in[i + 1][0], s_in[i][0]),
                     ((0, v0), (0, v1), (0.2, v1), (0.2, v0)), rgba_sp_o, col_lay)
        _new_uv_face(bm, uv_lay, (s_out[i][-1], s_in[i][-1], s_in[i + 1][-1], s_out[i + 1][-1]),
                     ((0, v0), (0.2, v0), (0.2, v1), (0, v1)), rgba_sp_o, col_lay)
    for j in range(su):
        _new_uv_face(bm, uv_lay, (s_out[0][j], s_out[0][j + 1], s_in[0][j + 1], s_in[0][j]),
                     ((0, 0), (1, 0), (1, 0.2), (0, 0.2)), rgba_sp_o, col_lay)
        _new_uv_face(bm, uv_lay, (s_out[-1][j], s_in[-1][j], s_in[-1][j + 1], s_out[-1][j + 1]),
                     ((0, 0), (0, 0.2), (1, 0.2), (1, 0)), rgba_sp_o, col_lay)

    for cut_ang in (sa0, sa1):
        ca, sa = math.cos(cut_ang), math.sin(cut_ang)
        for k in range(15):
            t_p = k / 14.0
            f_idx = t_p * (len(spine_prof) - 2)
            pi = min(len(spine_prof) - 2, int(f_idx))
            pf = f_idx - pi
            r_p = spine_prof[pi][0] * (1.0 - pf) + spine_prof[pi + 1][0] * pf
            y_p = spine_prof[pi][1] * (1.0 - pf) + spine_prof[pi + 1][1] * pf
            if -0.95 < y_p < -0.25:
                p_out = (r_p * ca, y_p, r_p * sa)
                p_in = ((r_p - 0.060) * ca, y_p, (r_p - 0.060) * sa)
                bm_add_sphere(bm, p_out, 0.021, segs=8, rings=6, hex_tint="#dfbe87")
                bm_add_sphere(bm, p_in, 0.019, segs=8, rings=6, hex_tint="#dfbe87")
                bm_add_tube(bm, [p_out, p_in], 0.0065, rings=5, cap_start=False, cap_end=False, hex_tint="#9e7f4e")

    z = -0.84
    row_idx = 0
    while z <= 0.42:
        x = -0.88 + (0.036 if row_idx % 2 else 0.0)
        while x <= 0.88:
            if math.hypot(x, z) < 0.90 and z < 0.34 + 0.12 * abs(x):
                if not any(math.hypot(x - rx, z - rz) < 0.155 for rx, rz in receptor_sites):
                    bm_add_sphere(bm, (x, -0.22, z), 0.029, segs=10, rings=7, hex_tint="#dfbe87")
                    bm_add_sphere(bm, (x, -0.34, z), 0.027, segs=10, rings=7, hex_tint="#dfbe87")
                    bm_add_tube(bm, [(x - 0.009, -0.245, z), (x - 0.009, -0.315, z)], 0.0075, rings=5, cap_start=False, cap_end=False, hex_tint="#a18250")
                    bm_add_tube(bm, [(x + 0.011, -0.245, z), (x + 0.016, -0.280, z + 0.008), (x + 0.009, -0.315, z)], 0.0075, rings=5, cap_start=False, cap_end=False, hex_tint="#8d6e3f")
            x += 0.072
        z += 0.066
        row_idx += 1
    create_mesh_object("Postsynaptic_membrane", bm,
                       make_material("MatPostMem", "#7db8a5", kind="membrane", rough_min=0.26, rough_max=0.42, normal_strength=0.14),
                       "Postsynaptic dendritic membrane", "#7db8a5", amp=0.05, freq=8.0, seed=6.0,
                       extras={"pin_anchor": [-0.62, -0.22, 0.34]})

    bm = bmesh.new()
    bm_add_ellipsoid(bm, (0.0, -0.39, 0.04), (0.64, 0.055, 0.44), u_segs=28, v_segs=14, noise_amp=0.14, seed=6.5, hex_tint="#5d7b94")
    for rx, rz in receptor_sites:
        bm_add_tube(bm, [(rx, -0.32, rz), (rx * 0.92, -0.39, rz)], 0.022, rings=8, hex_tint="#8aa8c2")
    for ax in (-0.32, -0.10, 0.12, 0.34):
        bm_add_tube(bm, catmull_rom([(ax, -0.41, 0.02), (ax * 0.65, -0.72, 0.0), (ax * 0.32, -1.06, -0.04)], 5), 0.014, rings=7, hex_tint="#7c9cb8")
    create_mesh_object("Postsynaptic_density", bm,
                       make_material("MatPSD", "#67859e", kind="organelle", rough_min=0.32, rough_max=0.50, normal_strength=0.32),
                       "Postsynaptic density (PSD) & actin scaffold", "#67859e", amp=0.06, freq=12.0, seed=6.7,
                       extras={"pin_anchor": [-0.28, -0.42, 0.34]})

    # 7. Bilobed Clamshell-Closing Receptors (Open morph closes outer LBD petals onto agonist & twists pore iris open!)
    for idx, (rx, rz) in enumerate(receptor_sites):
        def build_receptor_mesh(bm_target, open_st):
            uv_r = _uv_layer(bm_target)
            col_r = _col_layer(bm_target)
            rgba_rec = (*hex_to_linear("#54c99b"), 1.0)
            rgba_cleft = (*hex_to_linear("#a6f5cf"), 1.0)
            sub_segs = 5
            for s in range(sub_segs):
                ang = 2 * math.pi * s / sub_segs + open_st * 0.16
                dir_r = Vector((math.cos(ang), 0.0, math.sin(ang)))
                perp = Vector((-math.sin(ang), 0.0, math.cos(ang)))
                s_ring = []
                for k in range(11):
                    t = k / 10.0
                    y = -0.37 + 0.30 * t
                    # Lower M2 pore dilates strongly (+0.046) while upper clamshell petal closes inward (-0.024) around agonist!
                    clamshell = (0.042 - 0.018 * open_st) * math.exp(-((t - 0.86) ** 2) / 0.022)
                    pore_twist = open_st * 0.046 * (1.0 - max(0.0, (t - 0.65) / 0.35))
                    base_r = 0.056 + clamshell + pore_twist + (0.015 if t > 0.55 else 0.0)
                    p_ring = []
                    p_segs = 12
                    for p_ang in range(p_segs):
                        pa = 2 * math.pi * p_ang / p_segs
                        rad_sub = 0.025 * (1.0 + 0.42 * max(0.0, t - 0.50))
                        local = dir_r * (base_r + rad_sub * math.cos(pa)) + perp * (rad_sub * math.sin(pa)) + Vector((0, y, 0))
                        p_ring.append(bm_target.verts.new(B(local)))
                    s_ring.append(p_ring)
                for k in range(10):
                    face_rgba = rgba_cleft if k >= 7 else rgba_rec
                    for p_ang in range(len(s_ring[0])):
                        pn = (p_ang + 1) % len(s_ring[0])
                        _new_uv_face(bm_target, uv_r, (s_ring[k][p_ang], s_ring[k][pn], s_ring[k + 1][pn], s_ring[k + 1][p_ang]),
                                     ((p_ang / len(s_ring[0]), k / 10), ((p_ang + 1) / len(s_ring[0]), k / 10),
                                      ((p_ang + 1) / len(s_ring[0]), (k + 1) / 10), (p_ang / len(s_ring[0]), (k + 1) / 10)),
                                     face_rgba, col_r)
                _new_uv_face(bm_target, uv_r, tuple(reversed(s_ring[0])), tuple((i / len(s_ring[0]), 0.0) for i in range(len(s_ring[0]))), rgba_rec, col_r)
                _new_uv_face(bm_target, uv_r, tuple(s_ring[-1]), tuple((i / len(s_ring[-1]), 1.0) for i in range(len(s_ring[-1]))), rgba_cleft, col_r)

        bm_rec, rec_morph = build_dual_morph_coords(build_receptor_mesh)
        bs_l = [round(rx - 0.072, 4), -0.102, round(rz + 0.045, 4)]
        bs_r = [round(rx + 0.072, 4), -0.102, round(rz + 0.045, 4)]
        rec = create_mesh_object(f"Ligand_gated_receptor_{idx}", bm_rec,
                                 make_material(f"MatRec{idx}", "#54c99b", kind="protein", rough_min=0.22, rough_max=0.36, normal_strength=0.20),
                                 "Ligand-gated ionotropic receptor", "#54c99b", amp=0.04, freq=10.0, seed=7.0 + idx,
                                 part_id="ligand-gated-receptors",
                                 origin_offset=(rx, 0.0, rz),
                                 extras={"receptor_site": [rx, -0.22, rz],
                                         "binding_sites": bs_l + bs_r,
                                         "pin_anchor": [rx + 0.07, -0.12, rz + 0.07]})
        rec.location = B((rx, 0.0, rz))
        apply_morph_target(rec, "Open", rec_morph)

    export_glb("neuron-studio-synapse.glb")


if __name__ == "__main__":
    build_neuron_cell()
    build_membrane_cutaway()
    build_chemical_synapse()
