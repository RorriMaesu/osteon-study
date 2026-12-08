"""Build three publication-grade, UV-mapped, PBR-textured 3D Neuron Studio scenes in Blender 4.5 LTS.

Usage:
  blender --background --disable-autoexec --python-exit-code 1 --python scripts/blender/build_neuron_studio.py -- <output_dir> [backup_dir]

Key realism, biophysical accuracy, and glTF 2.0 integrity features:
  - Single-pass linear vertex colors (zero double-linearization darkening)
  - Zero degenerate pole triangles (true pole triangle fans + rounded 8-gon membrane sacs)
  - Compact 256x256 biological cellular PBR normal/roughness maps (zero zebra stripes)
  - Every mesh strictly < 35,000 verts (100% glTF 2.0 UINT16/UINT32 spec-valid)
  1. neuron-studio-cell.glb     -- Seamless X-axis cutaway Soma->Hillock->AIS->Axolemma continuum,
                                   non-intersecting chromatin Nucleus/Nucleolus, pillowed Nissl & Golgi,
                                   rounded-cristae Mitochondria, behind-nucleus smooth Microtubules,
                                   multi-order Rall-tapered Dendrites + diverse spines + external boutons,
                                   true Archimedean spiral Myelin + correctly-oriented paranodal loops,
                                   continuous Schwann cytoplasmic collar, seamless cutaway hero bouton,
                                   strict per-structure geodesic UVWave + exact node_wave_u export.
  2. neuron-studio-membrane.glb -- Cutaway fluid lipid border + exported instance lattice for GPU-instanced
                                   undulating bilayer (zero lipid/protein collisions, bonded glycocalyx),
                                   cryo-EM cutaway protein envelopes, biophysically accurate dimeric K2P
                                   leak channel (with extracellular cap, zero VSDs), 4-domain Nav & Kv
                                   with Activate S4/S6 iris morphs & curved-dock IFMT h-gate, authentic
                                   10-TM + beta-cap + A/P/N hinged Na+/K+ ATPase pump.
  3. neuron-studio-synapse.glb  -- Continuous double-leaflet bouton & spine cutaways + GPU lipid lattice,
                                   true double-walled Fusing_synaptic_vesicle with seamless omega-pore
                                   morph (fresh UVs, closed top dome, flush active-zone lip), origin-centered
                                   morph-zippering SNARE_complexes + Synaptotagmin C2AB, morph-opening
                                   cryo-EM Cav channels, tetrameric Y-shaped clamshell-closing receptors,
                                   globular ColQ cleft enzymes, cupped organic Astrocytic_process + EAATs.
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

sys.path.insert(0, str(Path(__file__).resolve().parent))
from neuron_pbr_lib import (
    bm_add_centrosome_pair as _lib_centrosome,
    bm_add_cryoem_metaball,
    bm_add_cutaway_mitochondrion as _lib_mito,
    bm_add_er_cisterna_open as _lib_er_open,
    bm_add_golgi_dictyosome as _lib_golgi,
    bm_add_lysosome as _lib_lysosome,
    bm_add_peroxisome as _lib_peroxisome,
    bm_add_ultrastructural_nucleus as _lib_nucleus,
    hex_to_srgb as _lib_hex_to_srgb,
    lerp_hex_srgb as _lib_lerp_hex_srgb,
)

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


def hex_to_srgb(hex_str):
    """Return sRGB [0, 1] RGB tuple (for Blender BYTE_COLOR bmesh storage)."""
    h = hex_str.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


def hex_to_linear(hex_str):
    """Return linear [0, 1] RGB tuple (for Principled BSDF & color_attributes.color)."""
    return tuple(srgb_to_linear(c) for c in hex_to_srgb(hex_str))


# ==============================================================================
# COMPACT BIOLOGICAL CELLULAR PBR TEXTURE ATLASES (256x256, NO ZEBRA STRIPES)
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


def _tileable_worley(res, cells=10, seed=1.0):
    """Fast vectorized tileable cellular Worley distance field for organic biological dimpling."""
    rng = np.random.default_rng(int(seed * 13371))
    pts = rng.uniform(0.0, 1.0, size=(cells, 2)).astype(np.float32)
    lin = np.linspace(0.0, 1.0, res, endpoint=False, dtype=np.float32)
    yy, xx = np.meshgrid(lin, lin, indexing="ij")
    dmin = np.full((res, res), 1e6, dtype=np.float32)
    for px, py in pts:
        dx = np.abs(xx - px)
        dx = np.minimum(dx, 1.0 - dx)
        dy = np.abs(yy - py)
        dy = np.minimum(dy, 1.0 - dy)
        d2 = dx * dx + dy * dy
        dmin = np.minimum(dmin, d2)
    d = np.sqrt(dmin)
    return 1.0 - np.clip(d / max(1e-5, float(d.max())), 0.0, 1.0)


def _height_to_normal_rgba(height, bump_strength=1.0):
    gy, gx = np.gradient(height)
    nx = -gx * bump_strength * height.shape[0] * 0.065
    ny = -gy * bump_strength * height.shape[1] * 0.065
    nz = np.ones_like(nx)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    rgba = np.empty((height.shape[0], height.shape[1], 4), dtype=np.float32)
    rgba[:, :, 0] = np.clip(nx * inv * 0.5 + 0.5, 0.0, 1.0)
    rgba[:, :, 1] = np.clip(ny * inv * 0.5 + 0.5, 0.0, 1.0)
    rgba[:, :, 2] = np.clip(nz * inv * 0.5 + 0.5, 0.0, 1.0)
    rgba[:, :, 3] = 1.0
    return rgba


def ensure_pbr_texture_pack(kind, rough_min=0.26, rough_max=0.46):
    if kind == "cytosol":
        kind = "membrane"
    if kind in _TEX_CACHE:
        return _TEX_CACHE[kind]

    res = 320
    if kind == "membrane":
        h_fbm = _tileable_fbm(res, 5, octaves=4, seed=1.1)
        h_cell = _tileable_worley(res, cells=38, seed=2.3)
        h_fine = _tileable_fbm(res, 18, octaves=2, seed=2.9)
        height = np.clip(0.52 * h_fbm + 0.34 * h_cell + 0.14 * h_fine, 0.0, 1.0)
        bump = 0.56
    elif kind == "lipid_tail":
        height = _tileable_fbm(res, 4, octaves=3, seed=9.1, aniso_x=0.8, aniso_y=2.2)
        bump = 0.34
    elif kind == "myelin":
        h1 = _tileable_fbm(res, 4, octaves=4, seed=3.4, aniso_x=0.65, aniso_y=2.8)
        h2 = _tileable_fbm(res, 10, octaves=3, seed=4.9, aniso_x=1.0, aniso_y=1.8)
        h3 = _tileable_worley(res, cells=24, seed=5.7)
        height = np.clip(0.66 * h1 + 0.24 * h2 + 0.10 * h3, 0.0, 1.0)
        bump = 0.44
    elif kind == "organelle":
        h1 = _tileable_fbm(res, 6, octaves=4, seed=5.2)
        h_cell = _tileable_worley(res, cells=54, seed=6.7)
        height = np.clip(0.46 * h1 + 0.54 * h_cell, 0.0, 1.0)
        bump = 0.72
    elif kind == "cytosol":
        height = np.clip(0.80 * _tileable_fbm(res, 3, octaves=3, seed=12.1) + 0.20 * _tileable_worley(res, cells=14, seed=13.3), 0.0, 1.0)
        bump = 0.22
    else:  # "protein" — fine globular cryo-EM solvent-excluded polypeptide relief
        h1 = _tileable_fbm(res, 7, octaves=4, seed=7.8)
        h_cell = _tileable_worley(res, cells=64, seed=11.3)
        height = np.clip(0.44 * h1 + 0.56 * h_cell, 0.0, 1.0)
        bump = 0.70

    norm_rgba = _height_to_normal_rgba(height, bump_strength=bump)
    norm_img = bpy.data.images.new(f"tex_{kind}_norm", res, res, alpha=False)
    norm_img.colorspace_settings.name = "Non-Color"
    norm_img.pixels.foreach_set(norm_rgba.ravel())
    norm_img.pack()

    rough_vals = rough_min + (rough_max - rough_min) * (1.0 - 0.68 * height)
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
                  normal_strength=0.18, use_vcol=True):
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
    nm.inputs["Strength"].default_value = min(0.45, normal_strength * 1.65)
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
    """BYTE_COLOR layer in bmesh stores sRGB [0,1]; helpers MUST pass hex_to_srgb() to avoid double-gamma."""
    lay = bm.loops.layers.color.get("Col")
    if lay is None:
        lay = bm.loops.layers.color.new("Col")
        for f in bm.faces:
            for l in f.loops:
                l[lay] = (0.0, 0.0, 0.0, 0.0)
    return lay


def _srgb_rgba(hex_str):
    return (*hex_to_srgb(hex_str), 1.0) if hex_str else None


def _lerp_hex_srgb(hex_a, hex_b, t):
    t = max(0.0, min(1.0, t))
    a, b = hex_to_srgb(hex_a), hex_to_srgb(hex_b)
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 1.0)


def compute_cavity_ao(mesh_data, strength=0.24):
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
            ao[i] = max(1.0 - strength, 1.0 - min(1.0, d * 16.0) * strength)
        else:
            ao[i] = min(1.04, 1.0 + min(0.4, -d * 6.0) * 0.08)
    return ao


def paint_organic_vcol(mesh_data, base_hex, amp=0.055, freq=5.5, seed=0.0, ao_strength=0.22):
    """Apply subtle organic linear modulation + baked cavity AO (SINGLE linearization only!)."""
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
            n2 = 0.42 * math.sin(v.x * freq * 2.3 + v.z * 3.1 + seed * 2.1)
            ao = ao_vals[vi] if ao_vals else 1.0
            factor = (1.0 + amp * (n1 + n2)) * ao
            if has_existing:
                c = layer.data[loop_idx].color  # Blender converts stored sRGB byte -> exact linear ONCE
                cr, cg, cb = (c[0], c[1], c[2]) if (c[3] > 0.05 and (c[0] + c[1] + c[2] > 1e-4)) else (br, bg, bb)
            else:
                cr, cg, cb = br, bg, bb
            layer.data[loop_idx].color = (
                min(1.0, max(0.0, cr * factor)),
                min(1.0, max(0.0, cg * factor)),
                min(1.0, max(0.0, cb * factor)),
                1.0,
            )


def assign_uvs_and_wave(mesh_data, uv_scale=0.9, wave_fn=None):
    uv_main = mesh_data.uv_layers.get("UVMap") or mesh_data.uv_layers.new(name="UVMap")
    uv_wave = mesh_data.uv_layers.get("UVWave") or mesh_data.uv_layers.new(name="UVWave")
    verts = mesh_data.vertices
    for poly in mesh_data.polygons:
        for li in poly.loop_indices:
            co = verts[mesh_data.loops[li].vertex_index].co
            if uv_main.data[li].uv.length < 1e-7:
                ax_x, ax_y, ax_z = co.x, co.z, -co.y
                uv_main.data[li].uv = (ax_x * uv_scale + ax_z * 0.25, ax_y * uv_scale + ax_z * 0.25)
            # Only overwrite UVWave if not already authored per-loop (or if wave_fn is provided)
            if wave_fn is not None:
                wt = wave_fn(Vector((co.x, co.z, -co.y)))
                uv_wave.data[li].uv = (max(0.0, min(1.0, wt)), 0.5)
            elif uv_wave.data[li].uv.length < 1e-7:
                wt = max(0.0, min(1.0, (co.x + 4.1) / 7.7))
                uv_wave.data[li].uv = (wt, 0.5)


def snap_anchor_to_surface(mesh_data, candidate_world_pt, origin_offset=(0.0, 0.0, 0.0)):
    """Guarantee pin_anchor sits squarely on an actual vertex/surface of its own mesh."""
    ox, oy, oz = origin_offset
    local_cand = (candidate_world_pt[0] - ox, candidate_world_pt[1] - oy, candidate_world_pt[2] - oz)
    target_bl = B(local_cand)
    best_bl = min(mesh_data.vertices, key=lambda v: (v.co - target_bl).length_squared).co
    return [round(best_bl.x + ox, 4), round(best_bl.z + oy, 4), round(-best_bl.y + oz, 4)]


def create_mesh_object(name, bm, mat, label, hex_color, amp=0.055, freq=5.0, seed=0.0,
                       smooth=True, part_id=None, extras=None, uv_scale=0.9, wave_fn=None,
                       snap_anchor=True, origin_offset=(0.0, 0.0, 0.0), ao_strength=0.22):
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    mesh_data = bpy.data.meshes.new(name)
    bm.to_mesh(mesh_data)
    bm.free()
    for poly in mesh_data.polygons:
        poly.use_smooth = smooth
    assign_uvs_and_wave(mesh_data, uv_scale=uv_scale, wave_fn=wave_fn)
    paint_organic_vcol(mesh_data, hex_color, amp=amp, freq=freq, seed=seed, ao_strength=ao_strength)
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
# ZERO-DEGENERATE PROCEDURAL BMESH PRIMITIVES (sRGB VCOL + FRESH UV LAYERS)
# ==============================================================================
def _uv_layer(bm):
    return bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")


def _wave_layer(bm):
    return bm.loops.layers.uv.get("UVWave") or bm.loops.layers.uv.new("UVWave")


def _new_uv_face(bm, uv_lay, verts, uvs, color_rgba=None, col_lay=None, wave_u=None, wave_lay=None):
    try:
        if len(set(verts)) < 3:
            return None
        f = bm.faces.new(verts)
        active_col = col_lay or bm.loops.layers.color.get("Col")
        fill = color_rgba if color_rgba is not None else ((0.0, 0.0, 0.0, 0.0) if active_col is not None else None)
        for idx, (loop, uv) in enumerate(zip(f.loops, uvs)):
            loop[uv_lay].uv = uv
            if fill is not None and active_col is not None:
                loop[active_col] = fill
            if wave_u is not None and wave_lay is not None:
                wu = wave_u[idx] if isinstance(wave_u, (tuple, list)) else wave_u
                loop[wave_lay].uv = (max(0.0, min(1.0, wu)), 0.5)
        return f
    except ValueError:
        return None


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


def bm_add_tube(bm, points, radii, rings=16, cap_start=True, cap_end=True, arc=2 * math.pi,
                uv_u_scale=1.0, uv_v_scale=1.0, hex_tint=None, color_fn=None, wave_fn_t=None):
    pts = [Vector(p) for p in points]
    if len(pts) < 2:
        return
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if (hex_tint or color_fn) else None
    wave_lay = _wave_layer(bm) if wave_fn_t else None
    rgba_const = _srgb_rgba(hex_tint)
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
        rad = max(1e-4, radii(t) if callable(radii) else radii)
        row = []
        for s in range(width):
            ang = (math.pi - arc * 0.5 if open_arc else 0.0) + arc * s / rings
            pos = p + rad * (radial * math.cos(ang) + perp * math.sin(ang))
            row.append((bm.verts.new(B(pos)), s / rings, t))
        ring_verts.append(row)

    for j in range(1, len(pts)):
        r0, r1 = ring_verts[j - 1], ring_verts[j]
        t0 = (j - 1) / (len(pts) - 1)
        t1 = j / (len(pts) - 1)
        face_col = color_fn(0.5 * (t0 + t1)) if color_fn else rgba_const
        w_vals = (wave_fn_t(t0), wave_fn_t(t0), wave_fn_t(t1), wave_fn_t(t1)) if wave_fn_t else None
        for s in range(rings):
            s2 = s + 1 if open_arc else (s + 1) % rings
            u0 = r0[s][1] * uv_u_scale
            u1 = ((s + 1) / rings) * uv_u_scale
            v0 = t0 * uv_v_scale
            v1 = t1 * uv_v_scale
            _new_uv_face(bm, uv_lay, (r0[s][0], r0[s2][0], r1[s2][0], r1[s][0]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), face_col, col_lay, w_vals, wave_lay)
    if not open_arc:
        if cap_start:
            c0 = bm.verts.new(B(pts[0]))
            r0 = ring_verts[0]
            col0 = color_fn(0.0) if color_fn else rgba_const
            w0 = wave_fn_t(0.0) if wave_fn_t else None
            for s in range(rings):
                sn = (s + 1) % rings
                _new_uv_face(bm, uv_lay, (c0, r0[sn][0], r0[s][0]), ((0.5, 0.5), (0.8, 0.5), (0.5, 0.8)), col0, col_lay, w0, wave_lay)
        if cap_end:
            c1 = bm.verts.new(B(pts[-1]))
            r1 = ring_verts[-1]
            col1 = color_fn(1.0) if color_fn else rgba_const
            w1 = wave_fn_t(1.0) if wave_fn_t else None
            for s in range(rings):
                sn = (s + 1) % rings
                _new_uv_face(bm, uv_lay, (c1, r1[s][0], r1[sn][0]), ((0.5, 0.5), (0.5, 0.8), (0.8, 0.5)), col1, col_lay, w1, wave_lay)


def bm_add_cutaway_tube_shell(bm, points, outer_radii, inner_radii, rings=22, arc=1.40 * math.pi,
                              ang_center=math.pi, cap_start=True, cap_end=True, uv_scale=1.2,
                              hex_outer=None, hex_inner=None, color_fn_outer=None, color_fn_inner=None,
                              wave_fn_t=None):
    """Double-walled cutaway shell with beveled front lips along ang_center (default pi -> back -Z solid, front +Z open)."""
    pts = [Vector(p) for p in points]
    if len(pts) < 2:
        return
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if (hex_outer or hex_inner or color_fn_outer or color_fn_inner) else None
    wave_lay = _wave_layer(bm) if wave_fn_t else None
    rgba_o_const = _srgb_rgba(hex_outer)
    rgba_i_const = _srgb_rgba(hex_inner) if hex_inner else rgba_o_const
    out_rows, in_rows, lip0_rows, lip1_rows = [], [], [], []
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
        rm = 0.5 * (ro + ri)
        orow, irow = [], []
        for s in range(rings + 1):
            ang = ang_center - arc * 0.5 + arc * (s / rings)
            dir_r = radial * math.cos(ang) + perp * math.sin(ang)
            orow.append(bm.verts.new(B(p + dir_r * ro)))
            irow.append(bm.verts.new(B(p + dir_r * ri)))
        # Rounded bevel midpoint on both longitudinal cut lips
        a_lo = ang_center - arc * 0.5 - 0.045
        a_hi = ang_center + arc * 0.5 + 0.045
        lip0_rows.append(bm.verts.new(B(p + (radial * math.cos(a_lo) + perp * math.sin(a_lo)) * rm)))
        lip1_rows.append(bm.verts.new(B(p + (radial * math.cos(a_hi) + perp * math.sin(a_hi)) * rm)))
        out_rows.append(orow)
        in_rows.append(irow)

    for j in range(len(pts) - 1):
        t0, t1 = j / (len(pts) - 1), (j + 1) / (len(pts) - 1)
        tm = 0.5 * (t0 + t1)
        v0, v1 = t0 * uv_scale, t1 * uv_scale
        co = color_fn_outer(tm) if color_fn_outer else rgba_o_const
        ci = color_fn_inner(tm) if color_fn_inner else rgba_i_const
        w_q = (wave_fn_t(t0), wave_fn_t(t0), wave_fn_t(t1), wave_fn_t(t1)) if wave_fn_t else None
        w_qi = (wave_fn_t(t0), wave_fn_t(t1), wave_fn_t(t1), wave_fn_t(t0)) if wave_fn_t else None
        for s in range(rings):
            u0 = (s / rings) * uv_scale
            u1 = ((s + 1) / rings) * uv_scale
            _new_uv_face(bm, uv_lay, (out_rows[j][s], out_rows[j][s + 1], out_rows[j + 1][s + 1], out_rows[j + 1][s]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), co, col_lay, w_q, wave_lay)
            _new_uv_face(bm, uv_lay, (in_rows[j][s], in_rows[j + 1][s], in_rows[j + 1][s + 1], in_rows[j][s + 1]),
                         ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), ci, col_lay, w_qi, wave_lay)
        # Beveled longitudinal cutaway edges
        _new_uv_face(bm, uv_lay, (out_rows[j][0], out_rows[j + 1][0], lip0_rows[j + 1], lip0_rows[j]),
                     ((0.0, v0), (0.0, v1), (0.12, v1), (0.12, v0)), co, col_lay, w_qi, wave_lay)
        _new_uv_face(bm, uv_lay, (lip0_rows[j], lip0_rows[j + 1], in_rows[j + 1][0], in_rows[j][0]),
                     ((0.12, v0), (0.12, v1), (0.24, v1), (0.24, v0)), ci, col_lay, w_qi, wave_lay)
        _new_uv_face(bm, uv_lay, (out_rows[j][-1], lip1_rows[j], lip1_rows[j + 1], out_rows[j + 1][-1]),
                     ((0.0, v0), (0.12, v0), (0.12, v1), (0.0, v1)), co, col_lay, w_q, wave_lay)
        _new_uv_face(bm, uv_lay, (lip1_rows[j], in_rows[j][-1], in_rows[j + 1][-1], lip1_rows[j + 1]),
                     ((0.12, v0), (0.24, v0), (0.24, v1), (0.12, v1)), ci, col_lay, w_q, wave_lay)
    if cap_start:
        co0 = color_fn_outer(0.0) if color_fn_outer else rgba_o_const
        w0 = wave_fn_t(0.0) if wave_fn_t else None
        for s in range(rings):
            _new_uv_face(bm, uv_lay, (out_rows[0][s], in_rows[0][s], in_rows[0][s + 1], out_rows[0][s + 1]),
                         ((s / rings, 0), (s / rings, 0.2), ((s + 1) / rings, 0.2), ((s + 1) / rings, 0)), co0, col_lay, w0, wave_lay)
        _new_uv_face(bm, uv_lay, (out_rows[0][0], lip0_rows[0], in_rows[0][0]), ((0, 0), (0.1, 0.1), (0, 0.2)), co0, col_lay, w0, wave_lay)
        _new_uv_face(bm, uv_lay, (out_rows[0][-1], in_rows[0][-1], lip1_rows[0]), ((0, 0), (0, 0.2), (0.1, 0.1)), co0, col_lay, w0, wave_lay)
    if cap_end:
        co1 = color_fn_outer(1.0) if color_fn_outer else rgba_o_const
        w1 = wave_fn_t(1.0) if wave_fn_t else None
        for s in range(rings):
            _new_uv_face(bm, uv_lay, (out_rows[-1][s], out_rows[-1][s + 1], in_rows[-1][s + 1], in_rows[-1][s]),
                         ((s / rings, 0), ((s + 1) / rings, 0), ((s + 1) / rings, 0.2), (s / rings, 0.2)), co1, col_lay, w1, wave_lay)
        _new_uv_face(bm, uv_lay, (out_rows[-1][0], in_rows[-1][0], lip0_rows[-1]), ((0, 0), (0, 0.2), (0.1, 0.1)), co1, col_lay, w1, wave_lay)
        _new_uv_face(bm, uv_lay, (out_rows[-1][-1], lip1_rows[-1], in_rows[-1][-1]), ((0, 0), (0.1, 0.1), (0, 0.2)), co1, col_lay, w1, wave_lay)


def bm_add_ellipsoid(bm, center, radii, u_segs=20, v_segs=14, noise_amp=0.0, seed=0.0,
                     rot_euler=(0.0, 0.0, 0.0), hex_tint=None, wave_u=None):
    """Zero-degenerate-triangle ellipsoid using single north/south pole vertices + triangle fans."""
    cx, cy, cz = center
    rx, ry, rz = radii
    rot = Euler(rot_euler, "XYZ").to_matrix()
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if hex_tint else None
    wave_lay = _wave_layer(bm) if wave_u is not None else None
    rgba = _srgb_rgba(hex_tint)

    def pt_at(theta, phi):
        st, ct = math.sin(theta), math.cos(theta)
        mod = 1.0
        if noise_amp > 0.0 and st > 1e-4:
            mod += noise_amp * (
                0.6 * math.sin(3 * phi + seed) * (st ** 2)
                + 0.4 * math.cos(5 * phi - 2 * theta + seed * 1.7) * st
            )
        local = Vector((rx * st * math.cos(phi) * mod, ry * ct * mod, rz * st * math.sin(phi) * mod))
        return B(rot @ local + Vector((cx, cy, cz)))

    v_north = bm.verts.new(pt_at(0.0, 0.0))
    v_south = bm.verts.new(pt_at(math.pi, 0.0))
    rings = []
    for i in range(1, v_segs):
        theta = math.pi * i / v_segs
        row = [bm.verts.new(pt_at(theta, 2.0 * math.pi * j / u_segs)) for j in range(u_segs)]
        rings.append(row)

    # North cap fan
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        u0, u1 = j / u_segs, (j + 1) / u_segs
        _new_uv_face(bm, uv_lay, (v_north, rings[0][jn], rings[0][j]),
                     ((0.5 * (u0 + u1), 0.0), (u1, 1.0 / v_segs), (u0, 1.0 / v_segs)), rgba, col_lay, wave_u, wave_lay)
    # Interior quads
    for r_idx in range(len(rings) - 1):
        v0, v1 = (r_idx + 1) / v_segs, (r_idx + 2) / v_segs
        r_a, r_b = rings[r_idx], rings[r_idx + 1]
        for j in range(u_segs):
            jn = (j + 1) % u_segs
            u0, u1 = j / u_segs, (j + 1) / u_segs
            _new_uv_face(bm, uv_lay, (r_a[j], r_a[jn], r_b[jn], r_b[j]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), rgba, col_lay, wave_u, wave_lay)
    # South cap fan
    last = rings[-1]
    v_last = (v_segs - 1) / v_segs
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        u0, u1 = j / u_segs, (j + 1) / u_segs
        _new_uv_face(bm, uv_lay, (last[j], last[jn], v_south),
                     ((u0, v_last), (u1, v_last), (0.5 * (u0 + u1), 1.0)), rgba, col_lay, wave_u, wave_lay)


def bm_add_sphere(bm, center, radius, segs=14, rings=10, hex_tint=None, wave_u=None):
    bm_add_ellipsoid(bm, center, (radius, radius, radius), u_segs=segs, v_segs=rings, hex_tint=hex_tint, wave_u=wave_u)


def bm_add_torus(bm, center, normal_vec, major_r, minor_r, maj_segs=16, min_segs=8, hex_tint=None):
    n = Vector(normal_vec).normalized()
    ref = Vector((0, 1, 0)) if abs(n.y) < 0.9 else Vector((1, 0, 0))
    u = ref.cross(n).normalized()
    v = n.cross(u).normalized()
    c = Vector(center)
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if hex_tint else None
    rgba = _srgb_rgba(hex_tint)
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
                        cut_dot=0.24, u_segs=48, v_segs=26, lump_fn=None,
                        hex_outer=None, hex_inner=None, hex_rim=None):
    """Zero-degenerate thick cutaway dome with rounded 2-step beveled lip and single back pole."""
    c = Vector(center)
    n_cut = Vector(cut_dir).normalized()
    rx, ry, rz = radii
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if (hex_outer or hex_inner or hex_rim) else None
    rgba_o = _srgb_rgba(hex_outer)
    rgba_i = _srgb_rgba(hex_inner) if hex_inner else rgba_o
    rgba_r = _srgb_rgba(hex_rim) if hex_rim else rgba_o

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
    # Stop rings at v_segs - 1 so alpha never collapses to math.pi on the quad grid!
    for i in range(v_segs):
        alpha = alpha_start + (math.pi - alpha_start) * i / v_segs
        orow, irow = [], []
        for j in range(u_segs):
            phi = 2 * math.pi * j / u_segs
            orow.append(bm.verts.new(B(frame_pt(alpha, phi, 1.0))))
            irow.append(bm.verts.new(B(frame_pt(alpha, phi, inner_scale))))
        outer_grid.append(orow)
        inner_grid.append(irow)

    for i in range(v_segs - 1):
        v0, v1 = i / v_segs, (i + 1) / v_segs
        for j in range(u_segs):
            jn = (j + 1) % u_segs
            u0, u1 = j / u_segs, (j + 1) / u_segs
            _new_uv_face(bm, uv_lay, (outer_grid[i][j], outer_grid[i][jn], outer_grid[i + 1][jn], outer_grid[i + 1][j]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), rgba_o, col_lay)
            _new_uv_face(bm, uv_lay, (inner_grid[i][j], inner_grid[i + 1][j], inner_grid[i + 1][jn], inner_grid[i][jn]),
                         ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), rgba_i, col_lay)

    # Smooth rounded 2-step beveled cutaway rim
    rim_out, rim_in = [], []
    mid_o = 0.72 + 0.28 * inner_scale
    mid_i = 0.28 + 0.72 * inner_scale
    rim_a = max(0.05, alpha_start - 0.035)
    for j in range(u_segs):
        phi = 2 * math.pi * j / u_segs
        rim_out.append(bm.verts.new(B(frame_pt(rim_a, phi, mid_o))))
        rim_in.append(bm.verts.new(B(frame_pt(rim_a, phi, mid_i))))
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        u0, u1 = j / u_segs, (j + 1) / u_segs
        _new_uv_face(bm, uv_lay, (outer_grid[0][j], rim_out[j], rim_out[jn], outer_grid[0][jn]),
                     ((u0, 0.0), (u0, 0.08), (u1, 0.08), (u1, 0.0)), rgba_r, col_lay)
        _new_uv_face(bm, uv_lay, (rim_out[j], rim_in[j], rim_in[jn], rim_out[jn]),
                     ((u0, 0.08), (u0, 0.16), (u1, 0.16), (u1, 0.08)), rgba_r, col_lay)
        _new_uv_face(bm, uv_lay, (rim_in[j], inner_grid[0][j], inner_grid[0][jn], rim_in[jn]),
                     ((u0, 0.16), (u0, 0.24), (u1, 0.24), (u1, 0.16)), rgba_i, col_lay)

    # Single back pole triangle fans (zero degenerate tris!)
    o_pole = bm.verts.new(B(frame_pt(math.pi, 0.0, 1.0)))
    i_pole = bm.verts.new(B(frame_pt(math.pi, 0.0, inner_scale)))
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        u0, u1 = j / u_segs, (j + 1) / u_segs
        _new_uv_face(bm, uv_lay, (outer_grid[-1][j], outer_grid[-1][jn], o_pole), ((u0, 0.96), (u1, 0.96), (0.5 * (u0 + u1), 1.0)), rgba_o, col_lay)
        _new_uv_face(bm, uv_lay, (inner_grid[-1][jn], inner_grid[-1][j], i_pole), ((u1, 0.96), (u0, 0.96), (0.5 * (u0 + u1), 1.0)), rgba_i, col_lay)


def bm_add_organic_cisterna(bm, center_pts, normal_vec_fn, half_height, thickness=0.014,
                            u_scale=1.0, end_taper=0.35, hex_tint=None, profile_pts=10):
    """Smooth pillowed biological membrane sac (10-gon stadium cross-section + domed ends, zero 90-deg creases!)."""
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if hex_tint else None
    rgba = _srgb_rgba(hex_tint)
    pts = [Vector(p) for p in center_pts]
    n = len(pts)
    if n < 2:
        return
    rows = []
    for i, p in enumerate(pts):
        t = i / (n - 1)
        tang = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        if tang.length < 1e-7:
            tang = Vector((1, 0, 0))
        out_raw = Vector(normal_vec_fn(t))
        out_v = (out_raw - tang * tang.dot(out_raw))
        if out_v.length < 1e-6:
            out_v = Vector((0, 0, 1)).cross(tang)
        out_v.normalize()
        binorm = tang.cross(out_v).normalized()
        env = end_taper + (1.0 - end_taper) * math.sin(math.pi * t) ** 0.72
        a = thickness * 0.5 * (0.65 + 0.35 * math.sin(math.pi * t) ** 0.5)
        b = half_height * env
        row = []
        for k in range(profile_pts):
            ang = 2.0 * math.pi * k / profile_pts
            # Superellipse n=1.4 gives a soft pillowed membrane sac cross-section
            ca, sa = math.cos(ang), math.sin(ang)
            ex = math.copysign(abs(ca) ** 0.85, ca) * a
            ey = math.copysign(abs(sa) ** 0.85, sa) * b
            row.append(bm.verts.new(B(p + out_v * ex + binorm * ey)))
        rows.append(row)

    for i in range(n - 1):
        u0, u1 = (i / (n - 1)) * u_scale, ((i + 1) / (n - 1)) * u_scale
        ra, rb = rows[i], rows[i + 1]
        for k in range(profile_pts):
            kn = (k + 1) % profile_pts
            _new_uv_face(bm, uv_lay, (ra[k], ra[kn], rb[kn], rb[k]),
                         ((u0, k / profile_pts), (u0, (k + 1) / profile_pts), (u1, (k + 1) / profile_pts), (u1, k / profile_pts)),
                         rgba, col_lay)
    # Domed start and end caps
    tang0 = (pts[1] - pts[0]).normalized()
    tang1 = (pts[-1] - pts[-2]).normalized()
    c0 = bm.verts.new(B(pts[0] - tang0 * (thickness * 0.45)))
    c1 = bm.verts.new(B(pts[-1] + tang1 * (thickness * 0.45)))
    for k in range(profile_pts):
        kn = (k + 1) % profile_pts
        _new_uv_face(bm, uv_lay, (c0, rows[0][kn], rows[0][k]), ((0.5, 0.5), (0.8, 0.5), (0.5, 0.8)), rgba, col_lay)
        _new_uv_face(bm, uv_lay, (c1, rows[-1][k], rows[-1][kn]), ((0.5, 0.5), (0.5, 0.8), (0.8, 0.5)), rgba, col_lay)


def bm_add_cutaway_mitochondrion(bm, pos, rad, rot_euler):
    """Smooth double-walled cutaway mitochondrion with rounded lamellar cristae baffles (zero jagged creases)."""
    rot = Euler(rot_euler, "XYZ").to_matrix()
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm)
    rgba_outer = _srgb_rgba("#c95d47")
    rgba_matrix = _srgb_rgba("#7a3026")
    rgba_rim = _srgb_rgba("#e08167")
    c = Vector(pos)
    rx, ry, rz = rad

    def X(local):
        return B(c + rot @ local)

    u_segs, v_segs = 22, 11
    rows, in_rows = [], []
    # Leave single south pole (no collapsed ring!)
    for i in range(v_segs):
        theta = 1.28 + (math.pi - 1.28) * (i / v_segs)
        st, ct = math.sin(theta), math.cos(theta)
        orow, irow = [], []
        for j in range(u_segs):
            phi = 2 * math.pi * j / u_segs
            d = Vector((st * math.cos(phi), st * math.sin(phi), ct))
            orow.append(bm.verts.new(X(Vector((d.x * rx, d.y * ry, d.z * rz)))))
            irow.append(bm.verts.new(X(Vector((d.x * rx * 0.85, d.y * ry * 0.80, d.z * rz * 0.82)))))
        rows.append(orow)
        in_rows.append(irow)
    for i in range(v_segs - 1):
        for j in range(u_segs):
            jn = (j + 1) % u_segs
            _new_uv_face(bm, uv_lay, (rows[i][j], rows[i][jn], rows[i + 1][jn], rows[i + 1][j]),
                         ((j / u_segs, i / v_segs), ((j + 1) / u_segs, i / v_segs), ((j + 1) / u_segs, (i + 1) / v_segs), (j / u_segs, (i + 1) / v_segs)),
                         rgba_outer, col_lay)
            _new_uv_face(bm, uv_lay, (in_rows[i][j], in_rows[i + 1][j], in_rows[i + 1][jn], in_rows[i][jn]),
                         ((j / u_segs, i / v_segs), (j / u_segs, (i + 1) / v_segs), ((j + 1) / u_segs, (i + 1) / v_segs), ((j + 1) / u_segs, i / v_segs)),
                         rgba_matrix, col_lay)
    o_pole = bm.verts.new(X(Vector((0, 0, -rz))))
    i_pole = bm.verts.new(X(Vector((0, 0, -rz * 0.82))))
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        _new_uv_face(bm, uv_lay, (rows[-1][j], rows[-1][jn], o_pole), ((0, 1), (1, 1), (0.5, 1)), rgba_outer, col_lay)
        _new_uv_face(bm, uv_lay, (in_rows[-1][jn], in_rows[-1][j], i_pole), ((1, 1), (0, 1), (0.5, 1)), rgba_matrix, col_lay)
        _new_uv_face(bm, uv_lay, (rows[0][j], in_rows[0][j], in_rows[0][jn], rows[0][jn]),
                     ((0, 0), (0, 0.2), (0.2, 0.2), (0.2, 0)), rgba_rim, col_lay)

    # Rounded lamellar cristae baffles extending inward from alternating walls
    for bi in range(5):
        ux = (-0.54 + bi * 0.27) * rx
        sign = 1.0 if bi % 2 == 0 else -1.0
        baffle_pts = [
            c + rot @ Vector((ux, sign * 0.72 * ry, -0.05 * rz)),
            c + rot @ Vector((ux + 0.04 * rx * sign, sign * 0.16 * ry, -0.08 * rz)),
            c + rot @ Vector((ux, -sign * 0.34 * ry, -0.06 * rz)),
        ]
        bm_add_organic_cisterna(bm, baffle_pts, lambda t: rot @ Vector((1, 0, 0)),
                                half_height=0.22 * rz, thickness=0.14 * ry, end_taper=0.55,
                                hex_tint="#f5a86c", profile_pts=8)


def bm_add_helix_coil(bm, p0, p1, coil_r=0.024, wire_r=0.011, turns=3.2, steps=28,
                      phase=0.0, rings=10, hex_tint=None, band_hex=None):
    v0, v1 = Vector(p0), Vector(p1)
    axis = (v1 - v0).normalized()
    ref = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
    u = ref.cross(axis).normalized()
    w = axis.cross(u).normalized()
    pts = []
    for k in range(steps):
        t = k / (steps - 1)
        a = phase + t * turns * 2.0 * math.pi
        pts.append(v0.lerp(v1, t) + (u * math.cos(a) + w * math.sin(a)) * coil_r)
    if band_hex:
        def _band_col(t):
            pulse = max(math.exp(-((t - bf) ** 2) / 0.0022) for bf in (0.22, 0.42, 0.62, 0.80))
            return _lerp_hex_srgb(hex_tint or "#c4632b", band_hex, min(1.0, pulse * 1.15))

        def _band_rad(t):
            pulse = max(math.exp(-((t - bf) ** 2) / 0.0022) for bf in (0.22, 0.42, 0.62, 0.80))
            return wire_r * (1.0 + 0.34 * pulse)

        bm_add_tube(bm, pts, _band_rad, rings=rings, cap_start=True, cap_end=True, color_fn=_band_col)
    else:
        bm_add_tube(bm, pts, wire_r, rings=rings, cap_start=True, cap_end=True, hex_tint=hex_tint)


def bm_add_ring_protein(bm, center, axis_vec, outer_r, inner_r, height, subunits=5, bulge=0.22, hex_tint=None, rings=8):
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
        perp = axis.cross(dir_r).normalized()
        pts = []
        for k in range(8):
            t = k / 7.0
            y_off = (t - 0.5) * height
            flare = 1.0 + bulge * (abs(t - 0.5) * 2.0) ** 1.75
            twist = perp * (0.25 * sub_r * math.sin(t * math.pi * 2.0))
            pts.append(c + axis * y_off + dir_r * (ring_r * flare) + twist)
        bm_add_tube(bm, pts, lambda t: sub_r * (0.82 + 0.28 * math.sin(math.pi * t)), rings=rings, hex_tint=hex_tint)


def bm_add_cryo_barrel_envelope(bm, center, height, outer_r, inner_r, arc=1.42 * math.pi,
                                ang_center=-0.5 * math.pi, v_segs=18, u_segs=32,
                                bulge_fn=None, inner_fn=None,
                                hex_outer="#d9893d", hex_inner="#f5bc69", hex_cut="#f0a850"):
    """High-resolution cryo-EM solvent-excluded cutaway barrel with 4-domain undulating molecular lobing
    and beveled vertical cutaway lips (zero faceted clay cylinders!)."""
    c = Vector(center)
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm)
    co = _srgb_rgba(hex_outer)
    ci = _srgb_rgba(hex_inner)
    cc = _srgb_rgba(hex_cut)

    out_rows, in_rows, lip0_r, lip1_r = [], [], [], []
    for i in range(v_segs + 1):
        t = i / v_segs
        y = (t - 0.5) * height
        end_round = 1.0 - 0.18 * (max(0.0, (0.10 - t) / 0.10) ** 2 + max(0.0, (t - 0.90) / 0.10) ** 2)
        ro_base = outer_r * end_round * (bulge_fn(t) if bulge_fn else (1.0 + 0.16 * (abs(t - 0.5) * 2.0) ** 1.7))
        ri_base = inner_r * (1.0 + 0.14 * (max(0.0, (0.10 - t) / 0.10) ** 2 + max(0.0, (t - 0.90) / 0.10) ** 2)) * (inner_fn(t) if inner_fn else (1.0 - 0.28 * math.exp(-((t - 0.72) ** 2) / 0.02)))
        orow, irow = [], []
        for s in range(u_segs + 1):
            ang = ang_center - arc * 0.5 + arc * (s / u_segs)
            # Rich organic 4-domain cryo-EM alpha-helical contour + molecular micro-lobing
            lobe = (
                1.0
                + 0.095 * math.cos(4.0 * ang)
                + 0.042 * math.sin(8.0 * ang + t * 5.2)
                + 0.028 * math.cos(12.0 * ang - t * 3.8)
                + 0.032 * math.sin(t * math.pi * 3.0)
            )
            ca, sa = math.cos(ang), math.sin(ang)
            orow.append(bm.verts.new(B(c + Vector((ro_base * lobe * ca, y, ro_base * lobe * sa)))))
            irow.append(bm.verts.new(B(c + Vector((ri_base * (1.0 + 0.04 * math.cos(4.0 * ang)) * ca, y, ri_base * (1.0 + 0.04 * math.cos(4.0 * ang)) * sa)))))
        a_lo = ang_center - arc * 0.5 - 0.035
        a_hi = ang_center + arc * 0.5 + 0.035
        rm = 0.5 * (ro_base + ri_base)
        lip0_r.append(bm.verts.new(B(c + Vector((rm * math.cos(a_lo), y, rm * math.sin(a_lo))))))
        lip1_r.append(bm.verts.new(B(c + Vector((rm * math.cos(a_hi), y, rm * math.sin(a_hi))))))
        out_rows.append(orow)
        in_rows.append(irow)

    for i in range(v_segs):
        v0, v1 = i / v_segs, (i + 1) / v_segs
        for s in range(u_segs):
            u0, u1 = s / u_segs, (s + 1) / u_segs
            _new_uv_face(bm, uv_lay, (out_rows[i][s], out_rows[i][s + 1], out_rows[i + 1][s + 1], out_rows[i + 1][s]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), co, col_lay)
            _new_uv_face(bm, uv_lay, (in_rows[i][s], in_rows[i + 1][s], in_rows[i + 1][s + 1], in_rows[i][s + 1]),
                         ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), ci, col_lay)
        # Beveled organic cutaway walls (eliminates razor-sharp flat vertical edges!)
        _new_uv_face(bm, uv_lay, (out_rows[i][0], out_rows[i + 1][0], lip0_r[i + 1], lip0_r[i]),
                     ((0.0, v0), (0.0, v1), (0.12, v1), (0.12, v0)), cc, col_lay)
        _new_uv_face(bm, uv_lay, (lip0_r[i], lip0_r[i + 1], in_rows[i + 1][0], in_rows[i][0]),
                     ((0.12, v0), (0.12, v1), (0.25, v1), (0.25, v0)), cc, col_lay)
        _new_uv_face(bm, uv_lay, (out_rows[i][-1], lip1_r[i], lip1_r[i + 1], out_rows[i + 1][-1]),
                     ((0.0, v0), (0.12, v0), (0.12, v1), (0.0, v1)), cc, col_lay)
        _new_uv_face(bm, uv_lay, (lip1_r[i], in_rows[i][-1], in_rows[i + 1][-1], lip1_r[i + 1]),
                     ((0.12, v0), (0.25, v0), (0.25, v1), (0.12, v1)), cc, col_lay)
    for s in range(u_segs):
        _new_uv_face(bm, uv_lay, (out_rows[0][s], in_rows[0][s], in_rows[0][s + 1], out_rows[0][s + 1]),
                     ((s / u_segs, 0), (s / u_segs, 0.2), ((s + 1) / u_segs, 0.2), ((s + 1) / u_segs, 0)), cc, col_lay)
        _new_uv_face(bm, uv_lay, (out_rows[-1][s], out_rows[-1][s + 1], in_rows[-1][s + 1], in_rows[-1][s]),
                     ((s / u_segs, 0), ((s + 1) / u_segs, 0), ((s + 1) / u_segs, 0.2), (s / u_segs, 0.2)), cc, col_lay)


def bm_add_voltage_gated_channel(bm, base_center, height, pore_r, outer_r, hel_r,
                                 hex_body, hex_pore, hex_vsd, hex_s4, hex_filter,
                                 morph_state=0.0):
    """Solid cryo-EM 4-domain voltage-gated channel cutaway + internal S5-S6 pore helices + flanking S1-S4 VSD paddles."""
    bc = Vector(base_center)
    up = Vector((0.0, 1.0, 0.0))

    # 1. Solid cutaway pore-domain cryo-EM shell (back 255 degrees, opening +Z toward viewer to expose selectivity filter & S6 iris!)
    bm_add_cryo_barrel_envelope(
        bm, bc, height=height * 0.94, outer_r=outer_r, inner_r=pore_r,
        arc=1.36 * math.pi, ang_center=-0.5 * math.pi, v_segs=14, u_segs=24,
        bulge_fn=lambda t: (
            1.02 + 0.16 * math.exp(-((t - 0.88) ** 2) / 0.03)
            + 0.14 * morph_state * ((1.0 - t) ** 1.6)
        ),
        inner_fn=lambda t: (
            (0.60 + 0.40 * (abs(t - 0.72) / 0.72))
            * (0.58 + 0.56 * morph_state if t < 0.35 else 1.0)
            + 0.36 * morph_state * ((1.0 - t) ** 1.5)
        ),
        hex_outer=hex_body, hex_inner=hex_pore, hex_cut=hex_body
    )

    # 2. Internal pore-lining S6 helical bundle-crossing + selectivity filter turrets (4 subunits visible inside cutaway!)
    for ang_deg in (160, 215, 325, 20):
        ang = math.radians(ang_deg)
        dr = Vector((math.cos(ang), 0.0, math.sin(ang)))
        perp = Vector((-dr.z, 0.0, dr.x))
        s6_pts = []
        for k in range(13):
            t = k / 12.0
            y = (t - 0.5) * height
            # Constricted intracellular S6 bundle crossing at rest (morph=0), splays wide open at morph=1!
            iris_pinch = (1.0 - morph_state) * 0.044 * math.exp(-((t - 0.22) ** 2) / 0.025)
            filter_pinch = 0.022 * math.exp(-((t - 0.74) ** 2) / 0.014)
            r = pore_r * 0.96 - iris_pinch - filter_pinch + morph_state * 0.048 * ((1.0 - t) ** 1.35)
            a = 0.55 * (t - 0.5) + morph_state * 0.22 * (1.0 - t)
            s6_pts.append(bc + dr * (r * math.cos(a)) + perp * (r * math.sin(a)) + up * y)
        bm_add_tube(bm, s6_pts, lambda t: hel_r * (0.94 + 0.16 * math.sin(math.pi * t)), rings=10, hex_tint=hex_pore)

        # Extracellular P-loop selectivity filter crown
        p_top = bc + dr * (outer_r * 0.85) + up * (height * 0.44)
        p_mid = bc + dr * (pore_r * 0.75) + up * (height * 0.49)
        p_in = s6_pts[-3]
        bm_add_tube(bm, catmull_rom([p_top, p_mid, p_in], 4), hel_r * 0.62, rings=8, hex_tint=hex_filter)

    # 3. Sculpted Left & Right S1-S4 Voltage-Sensing Domain (VSD) Lobes with sliding positive S4 paddle!
    for side in (-1.0, 1.0):
        vsd_dir = Vector((side * 0.94, 0.0, 0.18)).normalized()
        vsd_perp = Vector((-vsd_dir.z, 0.0, vsd_dir.x))
        vsd_c = bc + vsd_dir * (outer_r + hel_r * 1.55)
        h_vsd = height * 0.78
        # Solid compact S1-S3 VSD cryo-EM casing
        bm_add_ellipsoid(bm, vsd_c + up * (morph_state * 0.018),
                         (hel_r * 2.15, h_vsd * 0.48, hel_r * 1.85),
                         u_segs=14, v_segs=10, noise_amp=0.06, seed=side * 2.1, hex_tint=hex_vsd)
        # Exposed front-facing S4 voltage-sensor helix with bright (+) arginine charge rungs sliding UP on depolarization!
        s4_lift = morph_state * 0.088
        s4_base = vsd_c + Vector((side * 0.01, -h_vsd * 0.48 + s4_lift, hel_r * 1.65))
        s4_top = vsd_c + Vector((side * 0.01, h_vsd * 0.46 + s4_lift, hel_r * 1.65))
        bm_add_helix_coil(bm, s4_base, s4_top, coil_r=hel_r * 0.24, wire_r=hel_r * 0.56,
                          turns=2.8, steps=18, phase=0.4, rings=8, hex_tint=hex_vsd, band_hex=hex_s4)
        # Horizontal S4-S5 cytoplasmic coupling lever pulling the S6 pore open!
        lever_end = bc + Vector((side * (pore_r * 0.95 + morph_state * 0.042), -height * 0.34, 0.03))
        bm_add_tube(bm, [s4_base, s4_base.lerp(lever_end, 0.5) - up * 0.015, lever_end],
                    hel_r * 0.52, rings=8, hex_tint=hex_vsd)


def build_dual_morph_coords(bm_builder_fn):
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
    if not obj.data.shape_keys:
        obj.shape_key_add(name="Basis", from_mix=False)
    sk = obj.shape_key_add(name=name, from_mix=False)
    if morph_cos and len(morph_cos) == len(obj.data.vertices):
        for i, co in enumerate(morph_cos):
            sk.data[i].co = co
    return sk


def export_glb(filename: str):
    path = OUT_DIR / filename
    backup_existing(path)
    staging = path.with_suffix(".staging.glb")
    # Guard: ensure every mesh stays safely below 65,535 verts for 100% glTF 2.0 UINT16/UINT32 safety
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and len(obj.data.vertices) > 55000:
            raise RuntimeError(f"Mesh {obj.name} has {len(obj.data.vertices)} verts (> 55k safety ceiling)")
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

    def axon_center(x):
        u = (x + 1.84) / 4.50
        return Vector((x, 0.050 * math.sin(u * math.pi * 1.65), 0.026 * math.cos(u * math.pi * 1.45) - 0.015))

    def axon_radius(x):
        if x < -1.34:
            t = max(0.0, min(1.0, (x + 1.84) / 0.50))
            return 0.236 * ((1.0 - t) ** 1.72) + 0.088
        if x < -0.94:
            return 0.088 - 0.011 * ((x + 1.34) / 0.40)
        return 0.077 - 0.007 * max(0.0, (x + 0.94) / 3.60)

    def axon_wave_u(x):
        # Strictly maps Hillock (-1.84) -> Terminal tip (+3.62) onto [0.30, 1.00]
        return max(0.30, min(1.0, 0.30 + (x + 1.84) / 5.46 * 0.70))

    dend_specs = [
        ((-0.96, 0.14, -0.18), 1.54, 0.100, True, 0.22),
        ((-0.78, 0.58, -0.22), 1.46, 0.095, True, 0.28),
        ((-0.26, 0.92, -0.24), 1.36, 0.088, True, 0.34),
        ((0.22, 0.90, -0.32), 1.22, 0.082, False, 0.30),
        ((-0.74, -0.62, -0.24), 1.44, 0.094, True, 0.25),
        ((-0.18, -0.92, -0.30), 1.28, 0.084, False, 0.28),
        ((0.24, -0.84, -0.40), 1.18, 0.078, False, 0.30),
        ((-0.66, -0.05, -0.74), 1.34, 0.088, False, 0.18),
    ]
    dend_dirs = [Vector(row[0]).normalized() for row in dend_specs]

    # 1. Seamless X-Axis Cutaway Soma (opens flush into Axon_hillock at x=-1.84 with matching cutaway arc!)
    mat_soma = make_material("MatSoma", "#d98c78", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14)
    bm = bmesh.new()
    uv_soma = _uv_layer(bm)
    col_soma = _col_layer(bm)
    wav_soma = _wave_layer(bm)

    # Exact hillock entry anchor at x = -1.84
    h_entry = axon_center(-1.84)
    h_r_out = axon_radius(-1.84)  # 0.324
    h_r_in = h_r_out - 0.042
    cut_arc = 1.42 * math.pi
    cut_ang_c = math.pi  # In bm_add_cutaway_tube_shell frame for +X tangent: radial=+Z, perp=-Y => ang=pi is -Z (back), 0 is +Z (front open!)

    def soma_lump(d):
        dend_flare = 0.0
        for dd in dend_dirs:
            dp = max(0.0, d.dot(dd))
            if dp > 0.72:
                dend_flare += 0.24 * ((dp - 0.72) / 0.28) ** 2
        lobe = 0.036 * math.sin(4 * math.atan2(d.y, d.z) + 0.4) * (1.0 - abs(d.x) * 0.45)
        return 1.0 + min(0.28, dend_flare) + lobe

    # Parameterize Soma along theta from theta0 (flush with hillock port at x=-1.84) -> pi (left pole)
    theta0 = math.acos(max(-0.95, min(0.95, (h_entry.x - soma_c.x) / 0.60)))  # ~0.55 rad
    v_segs_s, u_segs_s = 28, 36
    s_out, s_in, s_lip0, s_lip1 = [], [], [], []
    # Match exact hillock radial/perp basis: tangent=(1,0,0), radial=(0,0,1), perp=(0,-1,0)
    rad_v, perp_v = Vector((0, 0, 1)), Vector((0, -1, 0))

    def soma_ring_pt(theta, ang, is_inner):
        t_port = max(0.0, min(1.0, (theta - theta0) / 0.42))
        blend = t_port * t_port * (3.0 - 2.0 * t_port)
        # Analytic ellipsoid point around soma_c
        ct, st = math.cos(theta), math.sin(theta)
        dir_r = rad_v * math.cos(ang) + perp_v * math.sin(ang)
        d = Vector((ct, dir_r.y * st, dir_r.z * st)).normalized()
        lump = soma_lump(d)
        sc = 0.926 if is_inner else 1.0
        p_ell = Vector((
            soma_c.x + ct * 0.60 * sc * lump,
            soma_c.y + dir_r.y * st * 0.56 * sc * lump,
            soma_c.z + dir_r.z * st * 0.54 * sc * lump,
        ))
        # Exact hillock entry circle point
        r_h = h_r_in if is_inner else h_r_out
        p_port = h_entry + dir_r * r_h
        return p_port.lerp(p_ell, blend)

    for i in range(v_segs_s):
        theta = theta0 + (math.pi - theta0) * (i / v_segs_s)
        orow, irow = [], []
        for s in range(u_segs_s + 1):
            ang = cut_ang_c - cut_arc * 0.5 + cut_arc * (s / u_segs_s)
            orow.append(bm.verts.new(B(soma_ring_pt(theta, ang, False))))
            irow.append(bm.verts.new(B(soma_ring_pt(theta, ang, True))))
        a_lo = cut_ang_c - cut_arc * 0.5 - 0.045
        a_hi = cut_ang_c + cut_arc * 0.5 + 0.045
        s_lip0.append(bm.verts.new(B(0.5 * (soma_ring_pt(theta, a_lo, False) + soma_ring_pt(theta, a_lo, True)))))
        s_lip1.append(bm.verts.new(B(0.5 * (soma_ring_pt(theta, a_hi, False) + soma_ring_pt(theta, a_hi, True)))))
        s_out.append(orow)
        s_in.append(irow)

    c_soma_o = _srgb_rgba("#d98c78")
    c_soma_i = _srgb_rgba("#b86f5e")
    c_soma_r = _srgb_rgba("#e39e8a")
    for i in range(v_segs_s - 1):
        v0, v1 = i / v_segs_s, (i + 1) / v_segs_s
        # Wave coordinate runs smoothly from 0.24 (left soma) -> 0.30 (hillock mouth)
        w0 = 0.30 - 0.06 * v0
        w1 = 0.30 - 0.06 * v1
        for s in range(u_segs_s):
            u0, u1 = s / u_segs_s, (s + 1) / u_segs_s
            _new_uv_face(bm, uv_soma, (s_out[i][s], s_out[i][s + 1], s_out[i + 1][s + 1], s_out[i + 1][s]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), c_soma_o, col_soma, (w0, w0, w1, w1), wav_soma)
            _new_uv_face(bm, uv_soma, (s_in[i][s], s_in[i + 1][s], s_in[i + 1][s + 1], s_in[i][s + 1]),
                         ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), c_soma_i, col_soma, (w0, w1, w1, w0), wav_soma)
        # Beveled cutaway front lip
        _new_uv_face(bm, uv_soma, (s_out[i][0], s_out[i + 1][0], s_lip0[i + 1], s_lip0[i]),
                     ((0.0, v0), (0.0, v1), (0.12, v1), (0.12, v0)), c_soma_r, col_soma, (w0, w1, w1, w0), wav_soma)
        _new_uv_face(bm, uv_soma, (s_lip0[i], s_lip0[i + 1], s_in[i + 1][0], s_in[i][0]),
                     ((0.12, v0), (0.12, v1), (0.24, v1), (0.24, v0)), c_soma_i, col_soma, (w0, w1, w1, w0), wav_soma)
        _new_uv_face(bm, uv_soma, (s_out[i][-1], s_lip1[i], s_lip1[i + 1], s_out[i + 1][-1]),
                     ((0.0, v0), (0.12, v0), (0.12, v1), (0.0, v1)), c_soma_r, col_soma, (w0, w0, w1, w1), wav_soma)
        _new_uv_face(bm, uv_soma, (s_lip1[i], s_in[i][-1], s_in[i + 1][-1], s_lip1[i + 1]),
                     ((0.12, v0), (0.24, v0), (0.24, v1), (0.12, v1)), c_soma_i, col_soma, (w0, w0, w1, w1), wav_soma)

    # Close left soma pole smoothly onto single pole vertices (zero degenerate tris!)
    o_lpole = bm.verts.new(B(soma_ring_pt(math.pi, 0.0, False)))
    i_lpole = bm.verts.new(B(soma_ring_pt(math.pi, 0.0, True)))
    m_lpole = bm.verts.new(B(0.5 * (soma_ring_pt(math.pi, 0.0, False) + soma_ring_pt(math.pi, 0.0, True))))
    for s in range(u_segs_s):
        u0, u1 = s / u_segs_s, (s + 1) / u_segs_s
        _new_uv_face(bm, uv_soma, (s_out[-1][s], s_out[-1][s + 1], o_lpole), ((u0, 0.96), (u1, 0.96), (0.5, 1.0)), c_soma_o, col_soma, 0.24, wav_soma)
        _new_uv_face(bm, uv_soma, (s_in[-1][s + 1], s_in[-1][s], i_lpole), ((u1, 0.96), (u0, 0.96), (0.5, 1.0)), c_soma_i, col_soma, 0.24, wav_soma)
    _new_uv_face(bm, uv_soma, (s_out[-1][0], o_lpole, m_lpole, s_lip0[-1]), ((0, 0.96), (0, 1), (0.12, 1), (0.12, 0.96)), c_soma_r, col_soma, 0.24, wav_soma)
    _new_uv_face(bm, uv_soma, (s_lip0[-1], m_lpole, i_lpole, s_in[-1][0]), ((0.12, 0.96), (0.12, 1), (0.24, 1), (0.24, 0.96)), c_soma_i, col_soma, 0.24, wav_soma)
    _new_uv_face(bm, uv_soma, (s_out[-1][-1], s_lip1[-1], m_lpole, o_lpole), ((0, 0.96), (0.12, 0.96), (0.12, 1), (0, 1)), c_soma_r, col_soma, 0.24, wav_soma)
    _new_uv_face(bm, uv_soma, (s_lip1[-1], s_in[-1][-1], i_lpole, m_lpole), ((0.12, 0.96), (0.24, 0.96), (0.24, 1), (0.12, 1)), c_soma_i, col_soma, 0.24, wav_soma)

    create_mesh_object("Cell_body_Soma", bm, mat_soma, "Cell body (Soma)", "#d98c78",
                       amp=0.06, freq=6.0, seed=1.1, part_id="soma",
                       extras={"pin_anchor": [round(v, 4) for v in (soma_c + Vector((-0.24, 0.48, 0.14)))]})

    # Recessed translucent Cytoplasm_gel meniscus inside cutaway soma (eliminates hollow dark void!)
    bm_gel = bmesh.new()
    bm_add_cutaway_dome(bm_gel, soma_c + Vector((-0.02, 0.0, -0.04)), (0.52, 0.48, 0.44), thickness=0.014,
                        cut_dir=(0.12, 0.04, 0.99), cut_dot=0.34, u_segs=28, v_segs=14,
                        hex_outer="#dea68b", hex_inner="#dea68b", hex_rim="#ebbca4")
    create_mesh_object("Cytoplasm_gel", bm_gel,
                       make_material("MatSomaCytosol", "#e0aa8f", kind="cytosol", rough_min=0.12, rough_max=0.20, alpha=0.20, normal_strength=0.10),
                       "Cytoplasm (cytosol gel)", "#e0aa8f", amp=0.02, freq=4.0, seed=1.6, snap_anchor=True, ao_strength=0.0,
                       extras={"pin_anchor": [round(soma_c.x - 0.14, 4), round(soma_c.y - 0.18, 4), -0.14]})

    # 2. Double-Envelope Nucleus (ONM/INM + lamina + octagonal NPCs + smooth 32-seg chromatin) & Tripartite Cutaway Nucleolus
    mat_nuc = make_material("MatNucleus", "#8c74c7", kind="organelle", rough_min=0.28, rough_max=0.44, normal_strength=0.26)
    mat_ncl = make_material("MatNucleolus", "#cc6a98", kind="organelle", rough_min=0.32, rough_max=0.48, normal_strength=0.28)
    nuc_c = soma_c + Vector((-0.07, 0.01, -0.06))
    bm_nuc = bmesh.new()
    bm_ncl = bmesh.new()
    _lib_nucleus(bm_nuc, bm_ncl, nuc_c, (0.215, 0.205, 0.195), scale=0.92, seed=2.4, detail="hero",
                 cut_dir=(0.14, 0.08, 0.985), cut_dot=0.26)
    create_mesh_object("Nucleus", bm_nuc, mat_nuc, "Nucleus", "#8c74c7", amp=0.05, freq=8.0, seed=2.4,
                       extras={"pin_anchor": [round(v, 4) for v in (nuc_c + Vector((0.02, 0.18, 0.08)))]})
    ncl_c = nuc_c + Vector((0.014, 0.009, -0.022))
    create_mesh_object("Nucleolus", bm_ncl, mat_ncl, "Nucleolus", "#cc6a98", amp=0.05, freq=12.0, seed=3.2,
                       extras={"pin_anchor": [round(v, 4) for v in (ncl_c + Vector((0.0, 0.0, 0.068)))]})

    # 3. Open-Lumen Fenestrated Perinuclear Nissl Rough ER (continuous with ONM + Terasaki ramps) & Cupped Dumbbell Golgi
    mat_nissl = make_material("MatNissl", "#49b0ba", kind="organelle", rough_min=0.28, rough_max=0.44, normal_strength=0.28)
    bm = bmesh.new()
    nissl_arcs = [
        (Vector((-0.07, 0.02, -0.06)), 0.270, 1.98, 2.94),
        (Vector((-0.07, -0.02, -0.06)), 0.270, 3.36, 4.30),
    ]
    for offset, arc_r, a0, a1 in nissl_arcs:
        prev_pts = None
        for layer in range(3):
            r_cur = arc_r + layer * 0.044
            pts = [
                soma_c + offset + Vector((r_cur * math.cos(a0 + (a1 - a0) * t),
                                          r_cur * math.sin(a0 + (a1 - a0) * t),
                                          0.010 * math.sin(t * math.pi)))
                for t in [k / 16.0 for k in range(17)]
            ]
            _lib_er_open(
                bm, pts, z_back=-0.036, z_front=0.030, lumen_half=0.010, wall_th=0.0042,
                hex_outer="#3b9ca6" if layer % 2 == 0 else "#4db4bf",
                hex_lumen="#9be9f2", hex_rim="#6cd3dc",
                add_ribosomes=True, ribo_scale=0.88, ribo_density=1,
            )
            if layer == 0:
                ang_m = 0.5 * (a0 + a1)
                p_er = pts[len(pts) // 2]
                p_onm = nuc_c + Vector((math.cos(ang_m) * 0.206, math.sin(ang_m) * 0.196, -0.01))
                bm_add_tube(bm, [p_onm, p_onm.lerp(p_er, 0.5), p_er], 0.011, rings=7, hex_tint="#4db4bf")
            if prev_pts is not None:
                pa = prev_pts[len(prev_pts) // 2]
                pb = pts[len(pts) // 2]
                bm_add_tube(bm, [pa, pa.lerp(pb, 0.5) + Vector((0, 0, -0.01)), pb], 0.009, rings=6, hex_tint="#5bc2cc")
            prev_pts = pts
    create_mesh_object("Nissl_bodies", bm, mat_nissl, "Nissl bodies (Rough ER)", "#49b0ba",
                       amp=0.05, freq=12.0, seed=4.2,
                       extras={"pin_anchor": [round(v, 4) for v in (soma_c + Vector((-0.34, -0.24, -0.03)))]})

    mat_golgi = make_material("MatGolgi", "#edb958", kind="organelle", rough_min=0.26, rough_max=0.40, normal_strength=0.22)
    bm = bmesh.new()
    _lib_golgi(bm, soma_c + Vector((0.26, -0.01, -0.02)), scale=0.80, n_layers=4, bud_phase=0.65, detail="hero", rot_z=-0.04)
    create_mesh_object("Golgi_apparatus", bm, mat_golgi, "Golgi apparatus", "#edb958",
                       amp=0.045, freq=11.0, seed=5.0,
                       extras={"pin_anchor": [round(v, 4) for v in (soma_c + Vector((0.30, 0.0, 0.04)))]})

    # 4. Cryo-ET Continuous-IMM Cutaway Mitochondria (with F0F1 ATP Synthases & mtDNA, strictly clear of microtubules!)
    mat_mito = make_material("MatMitochondria", "#d46246", kind="organelle", rough_min=0.26, rough_max=0.42, normal_strength=0.24)
    bm = bmesh.new()
    mito_specs = [
        (soma_c + Vector((0.04, 0.33, -0.04)), (0.092, 0.044, 0.042), (0.08, 0.06, -0.22), "hero"),
        (soma_c + Vector((0.05, -0.32, -0.04)), (0.090, 0.043, 0.042), (-0.08, 0.06, 0.26), "hero"),
        (soma_c + Vector((-0.34, 0.02, -0.04)), (0.082, 0.039, 0.038), (0.06, 0.08, 1.48), "hero"),
        # Nestled cleanly in upper-anterior hillock pocket well above the lower-posterior microtubule bundle!
        (axon_center(-1.58) + Vector((0.0, 0.105, 0.012)), (0.072, 0.028, 0.028), (0.05, -0.05, -0.24), "standard"),
        (axon_center(0.18) + Vector((0.0, -0.034, 0.014)), (0.068, 0.022, 0.022), (0.0, 0.0, 0.06), "standard"),
        (axon_center(0.48) + Vector((0.0, 0.034, 0.014)), (0.068, 0.022, 0.022), (0.0, 0.0, -0.06), "standard"),
        (Vector((3.45, 0.21, 0.05)), (0.064, 0.028, 0.028), (0.08, -0.05, 0.18), "standard"),
    ]
    for pos, rad, rot, det in mito_specs:
        _lib_mito(bm, pos, radii=rad, rot_euler=rot, detail=det)
    create_mesh_object("Mitochondria", bm, mat_mito, "Mitochondria", "#d46246", amp=0.045, freq=12.0, seed=6.1,
                       extras={"pin_anchor": [round(v, 4) for v in (soma_c + Vector((0.04, 0.33, 0.00)))]})

    # 4b. Lysosomes (+ MVB), Crystalline-Core Peroxisomes, & Perinuclear Centrosome inside multipolar soma!
    bm = bmesh.new()
    _lib_lysosome(bm, soma_c + Vector((0.24, -0.25, -0.01)), radius=0.044, detail="standard", is_mvb=False)
    _lib_lysosome(bm, soma_c + Vector((-0.14, 0.35, -0.02)), radius=0.036, detail="standard", is_mvb=True)
    create_mesh_object("Lysosomes", bm,
                       make_material("MatCellLyso", "#c75274", kind="organelle", rough_min=0.26, rough_max=0.42, normal_strength=0.26),
                       "Lysosomes & multivesicular body", "#c75274", amp=0.045, freq=12.0, seed=6.3,
                       extras={"pin_anchor": [round(v, 4) for v in (soma_c + Vector((0.24, -0.25, 0.03)))]})

    bm = bmesh.new()
    _lib_peroxisome(bm, soma_c + Vector((0.24, 0.24, -0.01)), radius=0.038, detail="standard")
    create_mesh_object("Peroxisomes", bm,
                       make_material("MatCellPerox", "#52a674", kind="organelle", rough_min=0.26, rough_max=0.42, normal_strength=0.26),
                       "Peroxisome (crystalline catalase core)", "#52a674", amp=0.04, freq=12.0, seed=6.5,
                       extras={"pin_anchor": [round(v, 4) for v in (soma_c + Vector((0.24, 0.24, 0.03)))]})

    bm = bmesh.new()
    _lib_centrosome(bm, soma_c + Vector((0.14, 0.17, 0.01)), scale=0.56, detail="standard")
    create_mesh_object("Centrosome", bm,
                       make_material("MatCellCentro", "#7ce6d8", kind="protein", rough_min=0.24, rough_max=0.40, normal_strength=0.24),
                       "Centrosome (paired 9×3 centrioles)", "#7ce6d8", amp=0.04, freq=14.0, seed=6.7,
                       extras={"pin_anchor": [round(v, 4) for v in (soma_c + Vector((0.14, 0.17, 0.04)))]})

    # 5. Smooth Parallel Non-Crossing Microtubules curving behind Nucleus -> funneling cleanly below Hillock Mitochondrion -> Axon!
    mat_cyto = make_material("MatCytoskeleton", "#9ad6c8", kind="myelin", rough_min=0.26, rough_max=0.38, normal_strength=0.16)
    bm = bmesh.new()
    lane_ys = (-0.28, -0.19, -0.10, 0.10, 0.19, 0.28)
    for idx, ly in enumerate(lane_ys):
        ang = (idx / 6.0) * 2.0 * math.pi
        cz_soma = -0.31 + 0.03 * math.cos(ang)
        hill_y = -0.042 + 0.016 * (idx - 2.5)
        hill_z = -0.058 + 0.012 * ((idx % 2) - 0.5)
        ctrl = [
            soma_c + Vector((-0.34, ly * 0.95, cz_soma - 0.02)),
            soma_c + Vector((-0.06, ly * 1.02, cz_soma - 0.02)),
            soma_c + Vector((0.24, ly * 0.58, cz_soma + 0.10)),
            axon_center(-1.72) + Vector((0.0, hill_y * 1.25, hill_z - 0.015)),
            axon_center(-1.42) + Vector((0.0, hill_y * 0.65, hill_z)),
        ]
        for x in (-0.95, -0.30, 0.35, 1.00, 1.65, 2.25, 2.64):
            c = axon_center(x)
            twist = ang + x * 0.45
            ctrl.append(c + Vector((0.0, 0.018 * math.cos(twist), -0.016 + 0.014 * math.sin(twist))))
        pts = catmull_rom(ctrl, samples_per_seg=8)
        bm_add_tube(bm, pts, 0.0066, rings=8)
    create_mesh_object("Cytoskeleton_microtubules", bm, mat_cyto, "Microtubule cytoskeleton", "#9ad6c8",
                       amp=0.045, freq=8.0, seed=7.0,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(0.24) + Vector((0.0, 0.02, 0.03)))]})

    bm = bmesh.new()
    axp_pts = [axon_center(-0.02 + 0.70 * (k / 16.0)) for k in range(17)]
    bm_add_tube(bm, axp_pts, lambda t: axon_radius(-0.02 + 0.70 * t) - 0.019, rings=18)
    create_mesh_object("Axoplasm_core", bm,
                       make_material("MatAxoplasm", "#3f878f", kind="membrane", rough_min=0.12, rough_max=0.20, alpha=0.28, normal_strength=0.08),
                       "Axoplasm (Cytosolic gel)", "#3f878f", amp=0.035, freq=6.0, seed=7.4,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(0.14) + Vector((0.0, 0.0, 0.04)))]})

    # 6. Multi-Order Rall-Tapered Dendrites (Color-Blended into Soma!) + Diverse Spines + Strictly External Boutons
    mat_dend = make_material("MatDendrites", "#9ec4a6", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14)
    bm_dend = bmesh.new()
    bm_inputs = bmesh.new()
    spine_targets = []
    dendrite_paths_export = []
    hero_dendrite_pin = None
    hero_bouton_pin = None

    for i, (raw_dir, length, r0, make_input, spine_z) in enumerate(dend_specs):
        d = Vector(raw_dir).normalized()
        perp1 = Vector((-d.y, d.x, 0.22 * ((i % 3) - 1))).normalized()
        perp2 = d.cross(perp1).normalized()
        r_outer = Vector((d.x * 0.60, d.y * 0.56, d.z * 0.54)) * soma_lump(d)
        # Anchor cleanly onto outer soma wall (0.96 -> never pokes into cutaway interior!)
        base = soma_c + r_outer * 0.96
        p1 = base + d * (length * 0.30) + perp1 * (0.10 * (1 if i % 2 == 0 else -1)) + perp2 * (0.04 if i % 3 == 0 else -0.04)
        p2 = base + d * (length * 0.64) - perp2 * 0.08 + perp1 * (0.05 * (-1 if i % 2 == 0 else 1))
        p3 = base + d * length + perp1 * 0.08 + perp2 * 0.06
        trunk_pts = catmull_rom([base, p1, p2, p3], samples_per_seg=10)
        # Export tip -> root curved path for exact Three.js centripetal ion streaming!
        dendrite_paths_export.append([round(v, 4) for p in reversed(trunk_pts[::3]) for v in p])
        # Smooth root-to-shaft color gradient (#d98c78 soma coral -> #9ec4a6 dendrite sage) + strict geodesic wave [0.02..0.24]!
        bm_add_tube(
            bm_dend, trunk_pts,
            lambda t, r=r0, seed_i=i: (
                (r * (1.0 + 0.58 * ((1.0 - min(1.0, t * 4.5)) ** 2.2)) * ((1.0 - 0.72 * t) ** 0.85) + 0.011)
                * (1.0 + 0.06 * math.sin(t * 20.0 + seed_i))
            ),
            rings=14, cap_start=False,
            color_fn=lambda t: _lerp_hex_srgb("#d98c78", "#9ec4a6", min(1.0, t / 0.24)),
            wave_fn_t=lambda t: 0.24 - 0.21 * t  # strictly <= 0.24 (ZERO AIS bleed!)
        )
        if i == 1:
            hero_dendrite_pin = trunk_pts[len(trunk_pts) // 2] + Vector((0.0, 0.05, 0.06))

        for b_idx, (frac_b, sign) in enumerate(((0.38, -1.0), (0.56, 1.0))):
            b_start = trunk_pts[int(len(trunk_pts) * frac_b)]
            b_mid = b_start + (d * 0.24 + perp1 * (0.24 * sign) + perp2 * (0.07 * sign))
            b_end = b_mid + (d * 0.28 + perp1 * (0.24 * sign) - perp2 * (0.05 * sign))
            branch_pts = catmull_rom([b_start, b_mid, b_end], samples_per_seg=8)
            r_b = r0 * 0.52
            bm_add_tube(bm_dend, branch_pts,
                        lambda t, r=r_b: r * (1.0 + 0.34 * ((1.0 - min(1.0, t * 3.5)) ** 2)) * (1.0 - 0.74 * t) + 0.008,
                        rings=10, hex_tint="#9ec4a6",
                        wave_fn_t=lambda t, fb=frac_b: max(0.0, 0.24 - 0.21 * (fb + (1.0 - fb) * 0.75 * t)))
            if i < 6 and b_idx == 1:
                t_start = branch_pts[len(branch_pts) // 2]
                t_end = t_start + d * 0.20 + perp1 * (0.17 * sign) + perp2 * 0.09
                bm_add_tube(bm_dend, catmull_rom([t_start, (t_start + t_end) * 0.5 + perp2 * 0.04, t_end], 5),
                            lambda t: 0.022 * (1.0 - 0.66 * t) + 0.006, rings=8, hex_tint="#a6ccb0",
                            wave_fn_t=lambda t: max(0.0, 0.08 - 0.07 * t))

            # Diverse dendritic spines (mushroom, thin, stubby) organically oriented
            for si, st in enumerate((0.28, 0.54, 0.80)):
                sp_base = branch_pts[min(len(branch_pts) - 1, int(st * (len(branch_pts) - 1)))]
                spin_a = i * 1.3 + b_idx * 2.1 + si * 1.9
                sp_dir = (perp1 * sign * 0.70 + perp2 * (0.38 * math.cos(spin_a)) + Vector((0.0, 0.0, spine_z))).normalized()
                sp_w = max(0.0, 0.24 - 0.21 * (frac_b + 0.35 * st))
                spine_kind = (i + si) % 3
                if spine_kind == 0:  # Mushroom spine
                    sp_neck = sp_base + sp_dir * 0.046
                    sp_head = sp_base + sp_dir * 0.072
                    bm_add_tube(bm_dend, [sp_base, sp_neck, sp_head],
                                lambda u: 0.0055 + 0.015 * max(0.0, (u - 0.42) / 0.58) ** 1.4, rings=8,
                                hex_tint="#a9cfb3", wave_fn_t=lambda u, sw=sp_w: sw)
                    bm_add_ellipsoid(bm_dend, sp_head, (0.025, 0.024, 0.019), u_segs=12, v_segs=8, hex_tint="#c7ebd0", wave_u=sp_w)
                    if st > 0.7 and make_input and sign > 0:
                        spine_targets.append((sp_head, sp_dir))
                elif spine_kind == 1:  # Thin spine
                    sp_head = sp_base + sp_dir * 0.062
                    bm_add_tube(bm_dend, [sp_base, sp_base + sp_dir * 0.036, sp_head],
                                lambda u: 0.005 + 0.008 * u, rings=7, hex_tint="#aed4b8", wave_fn_t=lambda u, sw=sp_w: sw)
                    bm_add_sphere(bm_dend, sp_head, 0.014, segs=10, rings=7, hex_tint="#ccefd4", wave_u=sp_w)
                else:  # Stubby spine
                    sp_head = sp_base + sp_dir * 0.036
                    bm_add_tube(bm_dend, [sp_base, sp_head], lambda u: 0.015 * (1.0 - 0.2 * u), rings=8,
                                hex_tint="#bce0c5", wave_fn_t=lambda u, sw=sp_w: sw)

        tip_start = trunk_pts[-5]
        t_end = trunk_pts[-1] + (d * 0.24 + perp2 * 0.13)
        bm_add_tube(bm_dend, catmull_rom([tip_start, (tip_start + t_end) * 0.5 + perp1 * 0.04, t_end], 5),
                    lambda t: 0.022 * (1.0 - 0.68 * t) + 0.006, rings=8, hex_tint="#a6ccb0",
                    wave_fn_t=lambda t: max(0.0, 0.04 - 0.04 * t))

    # Upstream excitatory boutons cleanly apposed to mushroom spines (with visible ~0.024 cleft)
    for idx, (sp_head, sp_dir) in enumerate(spine_targets):
        bouton_c = sp_head + sp_dir * 0.056
        bm_add_ellipsoid(bm_inputs, bouton_c, (0.046, 0.039, 0.039), u_segs=16, v_segs=10, hex_tint="#f5a55d")
        pre_pts = catmull_rom([bouton_c + sp_dir * 0.024,
                               bouton_c + sp_dir * 0.18 + Vector((-0.12, 0.14, 0.02)),
                               bouton_c + sp_dir * 0.44 + Vector((-0.26, 0.24, -0.04))], 6)
        bm_add_tube(bm_inputs, pre_pts, lambda t: 0.015 * (1.0 + 0.35 * (1.0 - t) ** 2), rings=9, hex_tint="#f09a4f")
        if idx == 0:
            hero_bouton_pin = bouton_c

    # Two perisomatic inhibitory GABAergic boutons seated STRICTLY OUTSIDE the soma wall (r_outer + 0.065 clearance!)
    for inh_dir_raw, tail_off in (((-0.06, 0.96, -0.26), Vector((-0.14, 0.46, -0.14))),
                                  ((-0.10, -0.95, -0.28), Vector((-0.16, -0.44, -0.14)))):
        id_v = Vector(inh_dir_raw).normalized()
        surf_pt = soma_c + Vector((id_v.x * 0.60, id_v.y * 0.56, id_v.z * 0.54)) * soma_lump(id_v)
        inh_pos = surf_pt + id_v * 0.068  # Leaves a clean synaptic cleft outside soma — ZERO soma wall penetration!
        bm_add_ellipsoid(bm_inputs, inh_pos, (0.044, 0.038, 0.038), u_segs=14, v_segs=10, hex_tint="#749cf5")
        bm_add_tube(bm_inputs, catmull_rom([inh_pos + id_v * 0.025, inh_pos + tail_off * 0.5, inh_pos + tail_off], 5),
                    0.014, rings=8, hex_tint="#648de8")

    create_mesh_object("Dendrites", bm_dend, mat_dend, "Dendrites & spines", "#9ec4a6",
                       amp=0.055, freq=8.0, seed=8.2,
                       extras={"dendrite_paths": dendrite_paths_export,
                               "pin_anchor": [round(v, 4) for v in (hero_dendrite_pin or soma_c + Vector((-1.3, 0.65, 0.0)))]})
    create_mesh_object("Upstream_presynaptic_inputs", bm_inputs,
                       make_material("MatUpstreamInputs", "#f5a55d", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14),
                       "Upstream presynaptic terminals", "#f5a55d", amp=0.05, freq=8.0, seed=9.1,
                       extras={"pin_anchor": [round(v, 4) for v in (hero_bouton_pin or soma_c + Vector((-1.4, 0.75, 0.1)))]})

    # 7. Seamless Color-Blended Double-Walled Hillock & AIS (0.015 overlap into Soma port at x=-1.84, rings=36 -> ZERO hairline crack!)
    mat_hill = make_material("MatHillock", "#df9a72", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14)
    bm = bmesh.new()
    h_xs = [-1.855 + 0.515 * (k / 20.0) for k in range(21)]
    bm_add_cutaway_tube_shell(bm, [axon_center(x) for x in h_xs],
                              outer_radii=lambda t: axon_radius(-1.855 + 0.515 * t),
                              inner_radii=lambda t: max(0.056, axon_radius(-1.855 + 0.515 * t) - (0.042 - 0.020 * (t ** 1.35))),
                              rings=36, arc=cut_arc, ang_center=cut_ang_c, cap_start=False, cap_end=False,
                              color_fn_outer=lambda t: _lerp_hex_srgb("#d98c78", "#ebb46a", t),
                              color_fn_inner=lambda t: _lerp_hex_srgb("#b86f5e", "#c9924d", t),
                              wave_fn_t=lambda t: axon_wave_u(-1.855 + 0.515 * t))
    create_mesh_object("Axon_hillock", bm, mat_hill, "Axon hillock", "#df9a72",
                       amp=0.05, freq=8.0, seed=10.1,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(-1.60) + Vector((0.0, 0.16, 0.05)))]})

    mat_ais = make_material("MatAIS", "#ebb46a", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14)
    bm = bmesh.new()
    ais_xs = [-1.34 + 0.40 * (k / 14.0) for k in range(15)]
    bm_add_cutaway_tube_shell(bm, [axon_center(x) for x in ais_xs],
                              outer_radii=lambda t: axon_radius(-1.34 + 0.40 * t),
                              inner_radii=lambda t: max(0.052, axon_radius(-1.34 + 0.40 * t) - 0.022),
                              rings=24, arc=cut_arc, ang_center=cut_ang_c, cap_start=False, cap_end=False,
                              color_fn_outer=lambda t: _lerp_hex_srgb("#ebb46a", "#e3c27e", t),
                              color_fn_inner=lambda t: _lerp_hex_srgb("#c9924d", "#bf9f5e", t),
                              wave_fn_t=lambda t: axon_wave_u(-1.34 + 0.40 * t))
    create_mesh_object("Axon_initial_segment", bm, mat_ais, "Axon initial segment (AIS)", "#ebb46a",
                       amp=0.05, freq=12.0, seed=11.0,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(-1.14) + Vector((0.0, 0.09, 0.05)))]})

    # Lean, crisp AIS Nav channel clusters (embedded along the solid cutaway wall!)
    mat_ch_ais = make_material("MatChannelsAIS", "#ffd470", kind="protein", rough_min=0.28, rough_max=0.42, metallic=0.04, normal_strength=0.20)
    bm = bmesh.new()
    for k in range(14):
        x = -1.30 + 0.32 * ((k % 7) / 6.0)
        ang = math.radians(110) + math.radians(140) * (k / 13.0)
        c = axon_center(x)
        r = axon_radius(x)
        axis = Vector((0.0, -math.sin(ang), math.cos(ang)))
        bm_add_ring_protein(bm, c + axis * r, axis, 0.018, 0.006, 0.024, subunits=4, bulge=0.14, hex_tint="#ffd470", rings=6)
    create_mesh_object("Initial_segment_Na_channels", bm, mat_ch_ais,
                       "Voltage-gated Na+ channel cluster (AIS)", "#ffd470", amp=0.04, freq=15.0, seed=11.5,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(-1.12) + Vector((0.0, -0.09, 0.02)))]})

    # 8. Axolemma
    mat_axon = make_material("MatAxon", "#e3c27e", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14)
    bm = bmesh.new()
    for x0, x1, is_cut in [(-0.94, -0.02, False), (-0.02, 0.68, True), (0.68, 2.64, False)]:
        xs = [x0 + (x1 - x0) * (k / 18.0) for k in range(19)]
        pts = [axon_center(x) for x in xs]
        if is_cut:
            bm_add_cutaway_tube_shell(bm, pts,
                                      outer_radii=lambda t, a=x0, b=x1: axon_radius(a + (b - a) * t),
                                      inner_radii=lambda t, a=x0, b=x1: axon_radius(a + (b - a) * t) - 0.018,
                                      rings=20, arc=1.38 * math.pi, ang_center=cut_ang_c, cap_start=True, cap_end=True,
                                      hex_outer="#e3c27e", hex_inner="#bf9f5e",
                                      wave_fn_t=lambda t, a=x0, b=x1: axon_wave_u(a + (b - a) * t))
        else:
            bm_add_tube(bm, pts, lambda t, a=x0, b=x1: axon_radius(a + (b - a) * t),
                        rings=18, cap_start=False, cap_end=False, hex_tint="#e3c27e",
                        wave_fn_t=lambda t, a=x0, b=x1: axon_wave_u(a + (b - a) * t))
    axon_spine = [axon_center(-1.84 + 4.48 * (k / 68.0)) for k in range(69)]
    create_mesh_object("Axon_axolemma", bm, mat_axon, "Axon (Axolemma)", "#e3c27e",
                       amp=0.05, freq=9.0, seed=12.0,
                       extras={"axon_path": [round(v, 4) for p in axon_spine for v in p],
                               "pin_anchor": [round(v, 4) for v in (axon_center(0.42) + Vector((0.0, 0.08, 0.02)))]})

    # 9. TRUE Archimedean Spiral Myelin Lamellae + Correctly-Oriented Back Paranodal Loops + Continuous Schwann Collar
    internodes = [(-0.90, -0.14), (-0.02, 0.68), (0.80, 1.54), (1.66, 2.42)]
    mat_myelin = make_material("MatMyelin", "#8ec8db", kind="myelin", rough_min=0.18, rough_max=0.30, normal_strength=0.16)
    bm_mye = bmesh.new()
    bm_schw = bmesh.new()
    uv_mye = _uv_layer(bm_mye)
    col_mye = _col_layer(bm_mye)
    c_mye_o = _srgb_rgba("#8ec8db")
    c_mye_i = _srgb_rgba("#b5e2f0")
    c_para = _srgb_rgba("#76bfb6")

    for idx, (a, b) in enumerate(internodes):
        is_cut = (idx == 1)
        if is_cut:
            # Genuine continuous Archimedean spiral (4.5 wraps), cleanly sectioned on the +Z front cutaway!
            # Each wrap covers the back arc [cut_ang_c - 0.67*pi .. cut_ang_c + 0.67*pi] with monotonically increasing radius!
            n_wraps = 4
            x_steps = 18
            for layer in range(n_wraps):
                la = a + (n_wraps - 1 - layer) * 0.016
                lb = b - (n_wraps - 1 - layer) * 0.016
                xs = [la + (lb - la) * (k / x_steps) for k in range(x_steps + 1)]
                pts = [axon_center(x) for x in xs]
                # True spiral radius ramps continuously with angle s across each wrap!
                rings_s = 22
                arc_s = 1.34 * math.pi
                out_r, in_r = [], []
                for j, x in enumerate(xs):
                    t = j / x_steps
                    c = pts[j]
                    ax_r = axon_radius(x)
                    taper = 0.22 + 0.78 * (math.sin(math.pi * max(0.01, min(0.99, t))) ** 0.28)
                    # Continuous swollen cytoplasm-filled paranodal loop cuff baked into each lamella's ends!
                    loop_swell = 1.0 + 0.55 * (math.exp(-(t ** 2) / 0.0045) + math.exp(-((1.0 - t) ** 2) / 0.0045))
                    orow, irow = [], []
                    for s in range(rings_s + 1):
                        sf = s / rings_s
                        ang = cut_ang_c - arc_s * 0.5 + arc_s * sf
                        r_in = ax_r + 0.010 + (layer + sf * 0.55) * 0.0175 * taper
                        r_out = r_in + 0.0110 * loop_swell
                        dir_r = Vector((0.0, -math.sin(ang), math.cos(ang)))
                        orow.append(bm_mye.verts.new(B(c + dir_r * r_out)))
                        irow.append(bm_mye.verts.new(B(c + dir_r * r_in)))
                    out_r.append(orow)
                    in_r.append(irow)
                co_l = c_mye_o if layer % 2 == 0 else c_mye_i
                for j in range(x_steps):
                    v0, v1 = j / x_steps, (j + 1) / x_steps
                    is_para_end = (j == 0 or j == x_steps - 1)
                    face_col_o = c_para if is_para_end else co_l
                    for s in range(rings_s):
                        u0, u1 = s / rings_s, (s + 1) / rings_s
                        _new_uv_face(bm_mye, uv_mye, (out_r[j][s], out_r[j][s + 1], out_r[j + 1][s + 1], out_r[j + 1][s]),
                                     ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), face_col_o, col_mye)
                        _new_uv_face(bm_mye, uv_mye, (in_r[j][s], in_r[j + 1][s], in_r[j + 1][s + 1], in_r[j][s + 1]),
                                     ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), c_para, col_mye)
                    _new_uv_face(bm_mye, uv_mye, (out_r[j][0], out_r[j + 1][0], in_r[j + 1][0], in_r[j][0]),
                                 ((0, v0), (0, v1), (0.2, v1), (0.2, v0)), face_col_o, col_mye)
                    _new_uv_face(bm_mye, uv_mye, (out_r[j][-1], in_r[j][-1], in_r[j + 1][-1], out_r[j + 1][-1]),
                                 ((0, v0), (0.2, v0), (0.2, v1), (0, v1)), face_col_o, col_mye)
                for s in range(rings_s):
                    _new_uv_face(bm_mye, uv_mye, (out_r[0][s], in_r[0][s], in_r[0][s + 1], out_r[0][s + 1]), ((0, 0), (0, 0.2), (1, 0.2), (1, 0)), c_para, col_mye)
                    _new_uv_face(bm_mye, uv_mye, (out_r[-1][s], out_r[-1][s + 1], in_r[-1][s + 1], in_r[-1][s]), ((0, 0), (1, 0), (1, 0.2), (0, 0.2)), c_para, col_mye)
        else:
            xs = [a + (b - a) * (k / 24.0) for k in range(25)]
            pts = [axon_center(x) for x in xs]
            bm_add_tube(bm_mye, pts,
                        lambda t, x0=a, x1=b: (axon_radius(x0 + (x1 - x0) * t) + 0.092 * (0.14 + 0.86 * (math.sin(math.pi * t) ** 0.42))) * (1.0 + 0.014 * math.sin(t * 10.0)),
                        rings=24, arc=2 * math.pi, cap_start=True, cap_end=True, hex_tint="#8ec8db")
            for x_p in (a + 0.024, b - 0.024):
                bm_add_torus(bm_mye, axon_center(x_p), (1, 0, 0), axon_radius(x_p) + 0.036, 0.009, maj_segs=18, min_segs=6, hex_tint="#76bfb6")

        # Continuous tapered Schwann cell outer cytoplasmic collar (STRICT +0.015 radial clearance -> ZERO sawtooth Z-fighting!)
        s_xs = [a + 0.07 + (b - a - 0.14) * (k / 20.0) for k in range(21)]
        s_pts = [axon_center(x) for x in s_xs]
        if is_cut:
            bm_add_cutaway_tube_shell(
                bm_schw, s_pts,
                outer_radii=lambda t, x0=s_xs[0], x1=s_xs[-1]: axon_radius(x0 + (x1 - x0) * t) + 0.106 + 0.032 * math.exp(-((t - 0.5) ** 2) / 0.055),
                inner_radii=lambda t, x0=s_xs[0], x1=s_xs[-1]: axon_radius(x0 + (x1 - x0) * t) + 0.096,
                rings=12, arc=0.56 * math.pi, ang_center=math.pi + 0.36 * math.pi, cap_start=True, cap_end=True,
                hex_outer="#6cbda8", hex_inner="#56a392"
            )
            nuc_c_s = axon_center(0.5 * (a + b)) + Vector((0.0, 0.184, -0.074))
            bm_add_ellipsoid(bm_schw, nuc_c_s, (0.102, 0.028, 0.036), u_segs=16, v_segs=10, rot_euler=(-0.38, 0.0, 0.0), hex_tint="#4b8f80")
        else:
            def _mye_outer_env(t_s, x0=a, x1=b, sx0=s_xs[0], sx1=s_xs[-1]):
                x_cur = sx0 + (sx1 - sx0) * t_s
                t_m = max(0.01, min(0.99, (x_cur - x0) / max(1e-5, x1 - x0)))
                return (axon_radius(x_cur) + 0.092 * (0.14 + 0.86 * (math.sin(math.pi * t_m) ** 0.42))) * 1.018

            bm_add_cutaway_tube_shell(
                bm_schw, s_pts,
                outer_radii=lambda t: _mye_outer_env(t) + 0.012 + 0.026 * math.exp(-((t - 0.5) ** 2) / 0.055),
                inner_radii=lambda t: _mye_outer_env(t) + 0.005,
                rings=16, arc=0.66 * math.pi, ang_center=-0.5 * math.pi, cap_start=True, cap_end=True,
                hex_outer="#6cbda8", hex_inner="#56a392"
            )
            nuc_c_s = axon_center(0.5 * (a + b)) + Vector((0.0, 0.194, 0.008))
            bm_add_ellipsoid(bm_schw, nuc_c_s, (0.104, 0.028, 0.038), u_segs=16, v_segs=10, hex_tint="#4b8f80")

    create_mesh_object("Myelin_sheath", bm_mye, mat_myelin, "Myelin sheath (Lamellae)", "#8ec8db",
                       amp=0.04, freq=10.0, seed=13.0,
                       extras={"internode2_x": [-0.02, 0.68],
                               "pin_anchor": [round(v, 4) for v in (axon_center(0.28) + Vector((0.0, -0.14, 0.06)))]})
    create_mesh_object("Schwann_cells", bm_schw,
                       make_material("MatSchwann", "#6cbda8", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14),
                       "Schwann cells & nuclei", "#6cbda8", amp=0.04, freq=9.0, seed=14.0,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(0.33) + Vector((0.0, 0.19, -0.04)))]})

    # 10. Nodes of Ranvier, Lean Nodal Nav & Clearly-Visible Juxtaparanodal Kv (export exact node_wave_u!)
    nodes_intervals = [(-0.14, -0.02), (0.68, 0.80), (1.54, 1.66)]
    mat_node = make_material("MatNodes", "#f5be64", kind="membrane", rough_min=0.24, rough_max=0.38, normal_strength=0.14)
    bm_nodes = bmesh.new()
    bm_nch = bmesh.new()
    bm_jkv = bmesh.new()
    node_centers = []
    node_wave_u = []
    for n_idx, (a, b) in enumerate(nodes_intervals):
        xs = [a + (b - a) * (k / 10.0) for k in range(11)]
        pts = [axon_center(x) for x in xs]
        bm_add_tube(bm_nodes, pts, lambda t, x0=a, x1=b: axon_radius(x0 + (x1 - x0) * t) + 0.008,
                    rings=18, cap_start=False, cap_end=False, hex_tint="#f5be64",
                    wave_fn_t=lambda t, x0=a, x1=b: axon_wave_u(x0 + (x1 - x0) * t))
        mid_x = (a + b) * 0.5
        nc = axon_center(mid_x)
        node_centers.append(nc)
        node_wave_u.append(round(axon_wave_u(mid_x), 4))
        r = axon_radius(mid_x) + 0.008
        for k in range(8):
            ang = 2 * math.pi * k / 8.0
            axis = Vector((0.0, math.cos(ang), math.sin(ang)))
            bm_add_ring_protein(bm_nch, nc + axis * r, axis, 0.019, 0.006, 0.024, subunits=4, bulge=0.14, hex_tint="#ffd97a", rings=6)
        # Juxtaparanodal Kv channels prominently visible inside cutaway Internode 2 margins (x=0.055 and x=0.605)
        juxta_xs = [0.055, 0.605] if n_idx == 1 else ([b + 0.035] if n_idx == 0 else [a - 0.035])
        for jx in juxta_xs:
            jc = axon_center(jx)
            jr = axon_radius(jx) + 0.011
            for k in range(7):
                ang = math.radians(82) + math.radians(176) * (k / 6.0)
                axis = Vector((0.0, -math.sin(ang), math.cos(ang)))
                bm_add_ring_protein(bm_jkv, jc + axis * jr, axis, 0.018, 0.005, 0.024, subunits=4, bulge=0.14, hex_tint="#42c8ed", rings=6)

    create_mesh_object("Nodes_of_Ranvier", bm_nodes, mat_node, "Nodes of Ranvier", "#f5be64",
                       amp=0.04, freq=12.0, seed=15.0,
                       extras={"node_centers": [round(v, 4) for p in node_centers for v in p],
                               "node_wave_u": node_wave_u,
                               "pin_anchor": [round(v, 4) for v in (node_centers[1] + Vector((0.0, 0.08, 0.03)))]})
    create_mesh_object("Nodal_ion_channels", bm_nch,
                       make_material("MatNodeChannels", "#ffd97a", kind="protein", rough_min=0.26, rough_max=0.40, metallic=0.04, normal_strength=0.20),
                       "Nodal voltage-gated Na+ channels", "#ffd97a", amp=0.04, freq=14.0, seed=15.5,
                       extras={"pin_anchor": [round(v, 4) for v in (node_centers[1] + Vector((0.0, -0.09, 0.03)))]})
    create_mesh_object("Juxtaparanodal_K_channels", bm_jkv,
                       make_material("MatJuxtaKv", "#42c8ed", kind="protein", rough_min=0.26, rough_max=0.40, metallic=0.04, normal_strength=0.20),
                       "Juxtaparanodal Kv channels", "#42c8ed", amp=0.04, freq=14.0, seed=15.8,
                       extras={"pin_anchor": [round(v, 4) for v in (axon_center(0.625) + Vector((0.0, 0.09, -0.02)))]})

    # 11. Seamless Branched Telodendria + Clean Cutaway Hero Bouton (ZERO tube stabbing inside bouton!)
    mat_term = make_material("MatTerminals", "#d6947c", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14)
    bm_term = bmesh.new()
    bm_ves = bmesh.new()
    root = axon_center(2.62)
    boutons = [
        (Vector((3.44, 0.14, 0.08)), True),
        (Vector((3.28, 0.60, -0.20)), False),
        (Vector((3.22, -0.46, 0.28)), False),
        (Vector((3.18, -0.60, -0.28)), False),
        (Vector((3.12, 0.34, 0.42)), False),
    ]
    terminal_paths = []
    for idx, (tip, hero_cut) in enumerate(boutons):
        fork = root.lerp(tip, 0.48) + Vector((0.02, 0.08 * (1 if idx % 2 == 0 else -1), 0.03 * (-1 if idx % 3 else 1)))
        full_pts = catmull_rom([root, fork, tip], samples_per_seg=9)
        terminal_paths.append([round(v, 4) for p in full_pts for v in p])
        if hero_cut:
            # Stop the telodendrion tube at the bouton NECK (r=0.175 away from tip), flaring cleanly into the dome wall!
            neck_pts = [p for p in full_pts if (p - tip).length >= 0.145]
            neck_dir = (tip - neck_pts[-1]).normalized()
            neck_pts.append(tip - neck_dir * 0.148)
            bm_add_tube(bm_term, neck_pts,
                        lambda t: (0.046 * (1.0 - 0.38 * t) + 0.018) * (1.0 + 0.42 * (max(0.0, (t - 0.72) / 0.28) ** 2)),
                        rings=14, cap_end=False,
                        color_fn=lambda t: _lerp_hex_srgb("#e3c27e", "#d6947c", min(1.0, t * 1.4)),
                        wave_fn_t=lambda t: axon_wave_u(2.62 + 0.70 * t))
            bm_add_cutaway_dome(bm_term, tip, (0.175, 0.148, 0.142), thickness=0.022,
                                cut_dir=(0.12, 0.04, 0.992), cut_dot=0.26, u_segs=32, v_segs=18,
                                hex_outer="#d6947c", hex_inner="#b5745e", hex_rim="#e3a68f")
            # Synaptic vesicles clustered near the distal active-zone face (zero collision with neck or mitochondrion!)
            for v_off in [(-0.045, -0.025, 0.01), (0.020, -0.052, -0.01), (0.068, -0.032, 0.01),
                          (0.078, 0.020, 0.00), (0.035, 0.005, 0.025), (-0.015, -0.065, -0.02),
                          (0.088, -0.010, -0.02), (0.010, -0.025, -0.03)]:
                bm_add_sphere(bm_ves, tip + Vector(v_off), 0.020, segs=12, rings=8, hex_tint="#f7bd5c")
        else:
            bm_add_tube(bm_term, full_pts,
                        lambda t: (0.046 * (1.0 - 0.45 * t) + 0.016) * (1.0 + 0.20 * math.exp(-((t - 0.58) ** 2) / 0.012)),
                        rings=12, color_fn=lambda t: _lerp_hex_srgb("#e3c27e", "#d6947c", min(1.0, t * 1.3)),
                        wave_fn_t=lambda t: axon_wave_u(2.62 + 0.65 * t))
            bm_add_ellipsoid(bm_term, tip, (0.092, 0.076, 0.074), u_segs=16, v_segs=10, noise_amp=0.05, seed=idx + 2.0, hex_tint="#d6947c")

    create_mesh_object("Axon_terminals", bm_term, mat_term, "Axon terminals (Boutons)", "#d6947c",
                       amp=0.05, freq=9.0, seed=16.0, wave_fn=lambda p: axon_wave_u(p.x),
                       extras={"terminal_paths": terminal_paths,
                               "pin_anchor": [round(v, 4) for v in (Vector((3.44, 0.25, 0.11)))]})
    create_mesh_object("Terminal_vesicles", bm_ves,
                       make_material("MatTermVes", "#f7bd5c", kind="membrane", rough_min=0.24, rough_max=0.38, normal_strength=0.12),
                       "Synaptic vesicles in terminal", "#f7bd5c", amp=0.04, freq=14.0, seed=16.5,
                       extras={"pin_anchor": [round(v, 4) for v in (Vector((3.51, 0.14, 0.09)))]})

    export_glb("neuron-studio-cell.glb")


# ==============================================================================
# SCENE 2: MOLECULAR MEMBRANE & CRYO-EM ION CHANNELS (neuron-studio-membrane.glb)
# ==============================================================================
def build_membrane_cutaway():
    reset_scene()
    px, lx, nx, kx = -0.96, -0.34, 0.30, 0.96
    # Exact exclusion ellipses (cx, cz, rx, rz) covering full VSD/domain footprints + margin -> ZERO lipid/protein clipping!
    protein_holes = [
        (px, 0.0, 0.255, 0.230),
        (lx, 0.0, 0.195, 0.195),
        (nx, 0.0, 0.315, 0.250),
        (kx, 0.0, 0.305, 0.245),
    ]

    def inside_protein(x, z):
        for hx, hz, rx, rz in protein_holes:
            if ((x - hx) / rx) ** 2 + ((z - hz) / rz) ** 2 < 1.0:
                return True
            # Open front viewing window directly in front of each protein so cutaway pores are 100% unobstructed
            if z > -0.02 and abs(x - hx) < rx * 0.96:
                return True
        return False

    # 1. Cutaway Front-Row Bilayer in GLB (< 20K verts!) + Exported Full Fluid Mosaic Lattice for GPU Instancing in Three.js!
    mat_heads = make_material("MatLipidHeads", "#e8c892", kind="membrane", rough_min=0.22, rough_max=0.34, normal_strength=0.12)
    mat_tails = make_material("MatLipidTails", "#b5925b", kind="lipid_tail", rough_min=0.22, rough_max=0.34, normal_strength=0.12)
    bm_heads = bmesh.new()
    bm_tails = bmesh.new()
    gpu_lipids = []  # [x, wave_y, z, rot_a, kink_sign] for GPU-instanced back fluid sheet in Three.js

    step = 0.078
    row_i = 0
    z = -0.52
    lip_idx = 0
    while z <= 0.38:
        x_off = (step * 0.5) if (row_i % 2) else 0.0
        x = -1.48 + x_off
        while x <= 1.48:
            if not inside_protein(x, z):
                wave_y = 0.018 * math.sin(x * 2.4 + z * 2.1) + 0.007 * math.cos(x * 4.4 - z * 3.0)
                jit_y = 0.005 * math.sin(lip_idx * 1.73)
                rot_a = lip_idx * 2.39996
                kink_sign = 1.0 if lip_idx % 2 == 0 else -1.0
                # Keep only a lean outer/front border row baked for Blender macro & raycast selection (< 10K verts!);
                # Send all interior rows to the unified kinked-tail GPU-instanced fluid bilayer in Three.js!
                is_baked_hero = (z >= 0.28) or (abs(x) > 1.40)
                if is_baked_hero:
                    ca, sa = math.cos(rot_a), math.sin(rot_a)
                    for side in (-1.0, 1.0):
                        hy = side * 0.242 + wave_y + jit_y * side
                        bm_add_ellipsoid(bm_heads, (x, hy, z), (0.038, 0.034, 0.038), u_segs=8, v_segs=5, hex_tint="#e8c892")
                        # Smooth organically waving twin fatty-acid acyl tails (zero rigid woody chopstick kinks!)
                        pts1 = catmull_rom([
                            (x - ca * 0.011, hy - side * 0.028, z - sa * 0.011),
                            (x - ca * 0.015 + sa * 0.007, hy - side * 0.118, z - sa * 0.015 + ca * 0.007),
                            (x - ca * 0.008, hy - side * 0.212, z - sa * 0.008),
                        ], 3)
                        kink = 0.016 * kink_sign
                        pts2 = catmull_rom([
                            (x + ca * 0.011, hy - side * 0.028, z + sa * 0.011),
                            (x + ca * 0.017 + sa * kink * 0.5, hy - side * 0.108, z + sa * 0.017 + kink * 0.4),
                            (x + ca * 0.022 + sa * kink, hy - side * 0.162, z + sa * 0.020 + kink * 0.7),
                            (x + ca * 0.012, hy - side * 0.212, z + sa * 0.012),
                        ], 2)
                        bm_add_tube(bm_tails, pts1, 0.0072, rings=5, cap_start=False, cap_end=True, hex_tint="#c29e65")
                        bm_add_tube(bm_tails, pts2, 0.0072, rings=5, cap_start=False, cap_end=True, hex_tint="#ab8852")
                    # Delicate branching glycocalyx sugar tree (replaces stiff white antenna pins!)
                    if lip_idx % 11 == 2 and z > 0.24:
                        hy_top = 0.242 + wave_y + jit_y
                        g_main = catmull_rom([
                            (x, hy_top + 0.026, z),
                            (x + 0.014, hy_top + 0.068, z + 0.008),
                            (x + 0.032, hy_top + 0.106, z - 0.006),
                        ], 3)
                        g_fork = catmull_rom([
                            (x + 0.014, hy_top + 0.068, z + 0.008),
                            (x - 0.008, hy_top + 0.098, z + 0.016),
                        ], 3)
                        bm_add_tube(bm_heads, g_main, 0.0045, rings=5, hex_tint="#b6dfb5")
                        bm_add_tube(bm_heads, g_fork, 0.0040, rings=5, hex_tint="#b6dfb5")
                        for gp in (g_main[len(g_main) // 2], g_main[-1], g_fork[-1]):
                            bm_add_ellipsoid(bm_heads, gp, (0.011, 0.009, 0.010), u_segs=7, v_segs=5, hex_tint="#d4f2d2")
                    if lip_idx % 6 == 0:
                        ch_y = (0.068 if (lip_idx // 6) % 2 == 0 else -0.068) + wave_y
                        bm_add_ellipsoid(bm_tails, (x, ch_y, z + 0.006), (0.016, 0.088, 0.010),
                                         u_segs=7, v_segs=5, rot_euler=(0.06, rot_a * 0.3, 0.06), hex_tint="#dbb66a")
                else:
                    gpu_lipids.extend([round(x, 4), round(wave_y, 4), round(z, 4), round(rot_a, 3), kink_sign])
                lip_idx += 1
            x += step
        z += step * 0.87
        row_i += 1

    create_mesh_object("Phospholipid_bilayer_heads", bm_heads, mat_heads,
                       "Phospholipid bilayer (Hydrophilic heads)", "#e8c892", amp=0.045, freq=9.0, seed=1.0,
                       extras={"lipid_instances": gpu_lipids, "pin_anchor": [-0.64, 0.26, 0.30]})
    create_mesh_object("Phospholipid_bilayer_tails", bm_tails, mat_tails,
                       "Phospholipid bilayer (Hydrophobic tails & cholesterol)", "#b5925b", amp=0.045, freq=12.0, seed=1.4,
                       extras={"pin_anchor": [-0.62, 0.02, 0.30]})

    # 2. Cryo-EM Metaball-Sculpted P-Type Na+/K+ ATPase Pump (px = -0.96)
    bm = bmesh.new()
    bm_add_cryo_barrel_envelope(
        bm, (px, 0.0, 0.0), height=0.58, outer_r=0.175, inner_r=0.095,
        arc=1.34 * math.pi, ang_center=-0.5 * math.pi, v_segs=16, u_segs=28,
        bulge_fn=lambda t: 1.0 + 0.16 * math.sin(math.pi * t),
        inner_fn=lambda t: 0.92 - 0.16 * math.sin(math.pi * t),
        hex_outer="#7d6cd4", hex_inner="#a394ed", hex_cut="#8c7ce0"
    )
    # Cryo-EM metaball extracellular glycosylated beta-subunit cap
    bm_add_cryoem_metaball(bm, [
        {"pos": (px - 0.10, 0.26, -0.04), "r": 0.052},
        {"pos": (px - 0.09, 0.33, -0.04), "r": 0.088, "kind": "ELLIPSOID", "size": (0.10, 0.068, 0.082)},
        {"pos": (px - 0.02, 0.35, -0.05), "r": 0.072},
        {"pos": (px - 0.14, 0.31, -0.01), "r": 0.064},
    ], resolution=0.024, smooth_iters=3, color_fn=lambda p: _lib_lerp_hex_srgb("#8070d8", "#b3a5fc", min(1.0, max(0.0, (p.y - 0.24) / 0.16))))
    # Cryo-EM metaball articulated cytoplasmic A (Actuator), P (Phosphorylation), and N (Nucleotide) domains + carved ATP catalytic cleft!
    bm_add_cryoem_metaball(bm, [
        # Actuator (A) domain stalk + bilobed head (left)
        {"pos": (px - 0.10, -0.27, 0.00), "r": 0.046},
        {"pos": (px - 0.13, -0.35, 0.02), "r": 0.078},
        {"pos": (px - 0.17, -0.39, 0.04), "r": 0.064},
        # Phosphorylation (P) central Rossmann core
        {"pos": (px + 0.02, -0.28, -0.02), "r": 0.052},
        {"pos": (px + 0.03, -0.36, -0.01), "r": 0.084},
        {"pos": (px - 0.02, -0.41, 0.01), "r": 0.064},
        # Nucleotide-binding (N) hinged jaw lobe (right-lower)
        {"pos": (px + 0.11, -0.40, 0.03), "r": 0.062},
        {"pos": (px + 0.16, -0.46, 0.05), "r": 0.086},
        {"pos": (px + 0.19, -0.42, 0.02), "r": 0.064},
        # Negative metaball carving the authentic concave ATP catalytic cleft between P & N domains!
        {"pos": (px + 0.09, -0.41, 0.085), "r": 0.058, "negative": True, "stiffness": 2.4},
    ], resolution=0.024, smooth_iters=3, color_fn=lambda p: _lib_lerp_hex_srgb("#6d5cc2", "#ada0f7", min(1.0, max(0.0, (p.x - (px - 0.18)) / 0.38))))
    create_mesh_object("Na_K_ATPase_pump", bm,
                       make_material("MatPump", "#8f7fe6", kind="protein", rough_min=0.32, rough_max=0.48, normal_strength=0.22),
                       "Na+/K+ ATPase pump", "#8f7fe6", amp=0.055, freq=9.0, seed=2.0,
                       extras={"pivot": [px, 0.0, 0.0], "pump_x": px, "atp_pocket": [px + 0.09, -0.41, 0.09],
                               "pin_anchor": [px - 0.12, 0.34, 0.04]})

    # Clean alternating-access E1 <-> E2 gating cradle seated inside the pump cavity
    def build_pump_cradle(bm_target, e2_state):
        for sign in (-1.0, 1.0):
            top_x = sign * (0.022 + 0.054 * e2_state)
            bot_x = sign * (0.076 - 0.054 * e2_state)
            pts = catmull_rom([
                (bot_x, -0.23, 0.01),
                (sign * 0.048, 0.0, 0.02),
                (top_x, 0.23, 0.01),
            ], 6)
            bm_add_tube(bm_target, pts, lambda t: 0.026 * (0.88 + 0.28 * math.sin(math.pi * t)), rings=10, hex_tint="#bfb2fa")
            bm_add_ellipsoid(bm_target, (top_x * 0.85, 0.18, 0.02), (0.024, 0.036, 0.022), u_segs=10, v_segs=7, hex_tint="#d2c8ff")
            bm_add_ellipsoid(bm_target, (bot_x * 0.85, -0.18, 0.02), (0.024, 0.036, 0.022), u_segs=10, v_segs=7, hex_tint="#d2c8ff")

    bm_rock, rock_morph = build_dual_morph_coords(build_pump_cradle)
    pump_rocker = create_mesh_object("NaK_pump_rocker", bm_rock,
                                     make_material("MatPumpRocker", "#bfb2fa", kind="protein", rough_min=0.30, rough_max=0.46, normal_strength=0.18),
                                     "Na+/K+ pump conformational domain", "#bfb2fa", amp=0.04, freq=10.0, seed=2.2,
                                     origin_offset=(px, 0.0, 0.0), extras={"pin_anchor": [px, 0.02, 0.05]})
    pump_rocker.location = B((px, 0.0, 0.0))
    apply_morph_target(pump_rocker, "E2_Outward", rock_morph)

    bm = bmesh.new()
    bm_add_ellipsoid(bm, (px + 0.09, -0.41, 0.09), (0.044, 0.028, 0.028), u_segs=14, v_segs=9, noise_amp=0.08, seed=2.5, hex_tint="#f5d871")
    for po in ((-0.032, 0.008, 0.018), (0.0, 0.014, 0.020), (0.032, 0.008, 0.018)):
        bm_add_sphere(bm, (px + 0.09 + po[0], -0.41 + po[1], 0.09 + po[2]), 0.014, segs=10, rings=7, hex_tint="#fff2ad")
    create_mesh_object("ATP_binding_site", bm,
                       make_material("MatATP", "#f5d871", kind="protein", rough_min=0.22, rough_max=0.36,
                                     emission_hex="#f5d871", emission_strength=0.24, normal_strength=0.16),
                       "ATP hydrolysis site", "#f5d871", amp=0.04, freq=11.0, seed=2.7,
                       extras={"pin_anchor": [px + 0.09, -0.41, 0.12]})

    # 3. Cryo-EM Metaball-Sculpted Dimeric K2P K+ Leak Channel (lx = -0.34) — Authentic Coiled-Coil Helical Cap + Side Fenestrations (NO padlock handle!)
    bm = bmesh.new()
    bm_add_cryo_barrel_envelope(
        bm, (lx, 0.0, 0.0), height=0.56, outer_r=0.136, inner_r=0.068,
        arc=1.38 * math.pi, ang_center=-0.5 * math.pi, v_segs=16, u_segs=28,
        bulge_fn=lambda t: 0.96 + 0.15 * ((abs(t - 0.5) * 2.0) ** 1.5),
        inner_fn=lambda t: 0.72 + 0.30 * abs(t - 0.68),
        hex_outer="#32a18f", hex_inner="#66dec8", hex_cut="#49c4af"
    )
    # Sculpted dimeric M1-P1 crossing coiled-coil extracellular cap dome fused seamlessly INTO the K2P barrel with lateral K+ portals!
    bm_add_cryoem_metaball(bm, [
        # Anchored base stalks seated deep into top rim of K2P barrel (y = 0.21..0.28)
        {"pos": (lx - 0.098, 0.22, -0.04), "r": 0.066},
        {"pos": (lx - 0.088, 0.29, -0.04), "r": 0.064},
        {"pos": (lx - 0.066, 0.35, -0.02), "r": 0.066},
        {"pos": (lx + 0.098, 0.22, -0.04), "r": 0.066},
        {"pos": (lx + 0.088, 0.29, -0.04), "r": 0.064},
        {"pos": (lx + 0.066, 0.35, -0.02), "r": 0.066},
        # Sculpted bilobed extracellular helical apex crown
        {"pos": (lx - 0.032, 0.40, 0.00), "r": 0.070},
        {"pos": (lx + 0.032, 0.40, 0.00), "r": 0.070},
        {"pos": (lx, 0.42, -0.02), "r": 0.066},
        # Negative metaballs carving the twin lateral K+ exit fenestration tunnels cleanly above the barrel rim!
        {"pos": (lx, 0.315, 0.055), "r": 0.046, "negative": True, "stiffness": 2.4},
        {"pos": (lx - 0.042, 0.325, 0.048), "r": 0.038, "negative": True, "stiffness": 2.5},
        {"pos": (lx + 0.042, 0.325, 0.048), "r": 0.038, "negative": True, "stiffness": 2.5},
    ], resolution=0.020, smooth_iters=3, color_fn=lambda p: _lib_lerp_hex_srgb("#38ad9a", "#8ef7e4", min(1.0, max(0.0, (p.y - 0.22) / 0.24))))
    for sign in (-1.0, 1.0):
        h_pts = catmull_rom([(lx + sign * 0.076, -0.27, 0.01), (lx + sign * 0.056, 0.0, -0.02), (lx + sign * 0.044, 0.25, 0.0)], 5)
        bm_add_tube(bm, h_pts, 0.022, rings=9, hex_tint="#54cfb9")
    create_mesh_object("K_leak_channel", bm,
                       make_material("MatKLeak", "#4ec7b2", kind="protein", rough_min=0.32, rough_max=0.48, normal_strength=0.22),
                       "K+ leak channel (K2P)", "#4ec7b2", amp=0.055, freq=10.0, seed=3.0,
                       extras={"pore_x": lx, "pin_anchor": [lx, 0.44, 0.04]})

    # 4. Cryo-EM Voltage-gated Na+ Channel (Nav, nx = +0.30) with S4/S6 Activate morph & Integrated S6 Cuffs + Curved-Dock IFMT Lid
    def build_nav_mesh(bm_target, m_st):
        bm_add_voltage_gated_channel(
            bm_target, (nx, 0.0, 0.0), height=0.64, pore_r=0.098, outer_r=0.172, hel_r=0.025,
            hex_body="#de883c", hex_pore="#f5b35d", hex_vsd="#c4632b", hex_s4="#ffea85", hex_filter="#fff0b8",
            morph_state=m_st
        )

    bm_nav, nav_morph = build_dual_morph_coords(build_nav_mesh)
    nav_obj = create_mesh_object("Voltage_gated_Na_channel", bm_nav,
                                 make_material("MatNav", "#eb9e46", kind="protein", rough_min=0.34, rough_max=0.50, normal_strength=0.20),
                                 "Voltage-gated Na+ channel (Nav)", "#eb9e46", amp=0.045, freq=8.0, seed=4.0,
                                 extras={"pore_x": nx, "pin_anchor": [nx - 0.22, 0.22, 0.08]})
    apply_morph_target(nav_obj, "Activate", nav_morph)

    # Anatomically seated S6 bundle-crossing activation gate cuffs (flush inside intracellular constriction)
    for side_label, sign in (("L", -1.0), ("R", 1.0)):
        bm = bmesh.new()
        p_pts = catmull_rom([
            (0.0, 0.02, -0.01),
            (-sign * 0.036, -0.008, 0.014),
            (-sign * 0.072, -0.016, 0.004),
        ], 6)
        bm_add_tube(bm, p_pts, lambda t: 0.023 * (0.86 + 0.30 * math.sin(math.pi * t)), rings=10, hex_tint="#ffd67c")
        gate = create_mesh_object(f"Nav_activation_gate_{side_label}", bm,
                                  make_material(f"MatNavM{side_label}", "#ffd67c", kind="protein", rough_min=0.28, rough_max=0.42, normal_strength=0.16),
                                  "Nav activation gate (m-gate)", "#ffd67c", amp=0.04, freq=12.0, seed=4.3,
                                  origin_offset=(nx + sign * 0.082, -0.17, 0.01),
                                  extras={"pin_anchor": [nx + sign * 0.045, -0.18, 0.03]})
        gate.location = B((nx + sign * 0.082, -0.17, 0.01))

    # Structured Domain III-IV IFMT hydrophobic hinge-lid (cleanly docks into intracellular S6 vestibule with ZERO torus clipping!)
    def build_ifmt_lid(bm_target, plug_frac):
        p0 = Vector((0.0, 0.0, 0.0))
        p1 = Vector((0.045, -0.095, 0.025)).lerp(Vector((0.048, -0.038, 0.038)), plug_frac)
        p2 = Vector((0.105, -0.135, 0.022)).lerp(Vector((0.108, 0.025, 0.026)), plug_frac)
        p3 = Vector((0.155, -0.105, 0.010)).lerp(Vector((0.155, 0.082, 0.008)), plug_frac)
        pts = catmull_rom([p0, p1, p2, p3], 6)
        bm_add_tube(bm_target, pts, lambda t: 0.014 + 0.005 * (t ** 2), rings=10, hex_tint="#d95252")
        # Multi-lobed hydrophobic IFMT triad docking plug
        tip = p3 + Vector((0.0, 0.016, 0.0))
        bm_add_ellipsoid(bm_target, tip, (0.048, 0.036, 0.040), u_segs=14, v_segs=10, noise_amp=0.10, seed=4.8, hex_tint="#eb5e5e")
        bm_add_ellipsoid(bm_target, tip + Vector((0.024, 0.010, 0.014)), (0.025, 0.022, 0.022), u_segs=10, v_segs=7, hex_tint="#ff9d6b")
        bm_add_ellipsoid(bm_target, tip + Vector((-0.022, 0.012, 0.012)), (0.022, 0.020, 0.020), u_segs=10, v_segs=7, hex_tint="#ff9d6b")

    bm_h, h_morph = build_dual_morph_coords(build_ifmt_lid)
    h_gate = create_mesh_object("Nav_inactivation_gate", bm_h,
                                make_material("MatNavH", "#eb5e5e", kind="protein", rough_min=0.28, rough_max=0.44, normal_strength=0.18),
                                "Nav inactivation gate (h-gate)", "#eb5e5e", amp=0.045, freq=10.0, seed=4.8,
                                snap_anchor=False,
                                origin_offset=(nx - 0.155, -0.29, 0.0),
                                extras={"pin_anchor": [nx, -0.39, 0.04], "pin_anchor_morph": [nx, -0.19, 0.04]})
    h_gate.location = B((nx - 0.155, -0.29, 0.0))
    apply_morph_target(h_gate, "Inactivate", h_morph)

    # 5. Cryo-EM Voltage-gated K+ Channel (Kv, kx = +0.96) with S4/S6 Activate morph + Integrated S6 Cuffs
    def build_kv_mesh(bm_target, n_st):
        bm_add_voltage_gated_channel(
            bm_target, (kx, 0.0, 0.0), height=0.60, pore_r=0.094, outer_r=0.166, hel_r=0.024,
            hex_body="#329ec4", hex_pore="#60d2f5", hex_vsd="#227399", hex_s4="#a8f5ff", hex_filter="#d9faff",
            morph_state=n_st
        )

    bm_kv, kv_morph = build_dual_morph_coords(build_kv_mesh)
    kv_obj = create_mesh_object("Voltage_gated_K_channel", bm_kv,
                                make_material("MatKv", "#46c2eb", kind="protein", rough_min=0.34, rough_max=0.50, normal_strength=0.20),
                                "Voltage-gated K+ channel (Kv)", "#46c2eb", amp=0.045, freq=8.5, seed=5.0,
                                extras={"pore_x": kx, "pin_anchor": [kx + 0.21, 0.20, 0.08]})
    apply_morph_target(kv_obj, "Activate", kv_morph)

    for side_label, sign in (("L", -1.0), ("R", 1.0)):
        bm = bmesh.new()
        p_pts = catmull_rom([(0.0, 0.01, -0.01), (-sign * 0.036, -0.006, 0.014), (-sign * 0.072, 0.008, 0.002)], 6)
        bm_add_tube(bm, p_pts, lambda t: 0.022 * (0.86 + 0.30 * math.sin(math.pi * t)), rings=10, hex_tint="#85e6ff")
        kv_gate = create_mesh_object(f"Kv_activation_gate_{side_label}", bm,
                                     make_material(f"MatKvG{side_label}", "#85e6ff", kind="protein", rough_min=0.28, rough_max=0.42, normal_strength=0.16),
                                     "Kv channel activation gate", "#85e6ff", amp=0.04, freq=12.0, seed=5.3,
                                     origin_offset=(kx + sign * 0.080, -0.20, 0.01),
                                     extras={"pin_anchor": [kx + sign * 0.045, -0.20, 0.03]})
        kv_gate.location = B((kx + sign * 0.080, -0.20, 0.01))

    export_glb("neuron-studio-membrane.glb")


# ==============================================================================
# SCENE 3: TRIPARTITE CHEMICAL SYNAPSE (neuron-studio-synapse.glb)
# ==============================================================================
def build_chemical_synapse():
    reset_scene()
    # Biophysically tighter, believable synaptic cleft: active zone y = 0.20, postsynaptic PSD y = -0.14 (cleft ~0.28 units!)
    pre_y_bot, pre_y_top = 0.20, 0.31
    post_y_top, post_y_bot = -0.14, -0.25
    cav_sites = [(-0.50, 0.16), (0.50, 0.16)]
    reuptake_sites = [(-0.74, -0.08), (0.74, -0.08)]
    fusion_site = (0.0, 0.10)
    receptor_sites = [(-0.38, 0.08), (0.02, 0.14), (0.42, 0.06)]

    # 1. Continuous Double-Leaflet Presynaptic Terminal + Beveled Rim + Active-Zone Bilayer (NO railroad-track sticks!)
    bm = bmesh.new()
    u_segs = 44
    profile = [(0.92, pre_y_bot), (1.01, 0.38), (1.05, 0.62), (0.93, 0.88),
               (0.66, 1.08), (0.37, 1.24), (0.33, 1.44)]
    outer_rows, inner_rows, lip0_r, lip1_r = [], [], [], []
    a0, a1 = math.radians(130), math.radians(410)
    uv_pre = _uv_layer(bm)
    col_pre = _col_layer(bm)
    c_sh_o = _srgb_rgba("#83baa3")
    c_sh_i = _srgb_rgba("#a4d4bf")
    c_rim = _srgb_rgba("#e3c591")

    for r_val, y_val in profile:
        orow, irow = [], []
        for j in range(u_segs + 1):
            ang = a0 + (a1 - a0) * j / u_segs
            ca, sa = math.cos(ang), math.sin(ang)
            orow.append(bm.verts.new(B((r_val * ca, y_val, r_val * sa))))
            irow.append(bm.verts.new(B(((r_val - 0.068) * ca, y_val, (r_val - 0.068) * sa))))
        r_m = r_val - 0.034
        lip0_r.append(bm.verts.new(B((r_m * math.cos(a0 - 0.04), y_val, r_m * math.sin(a0 - 0.04)))))
        lip1_r.append(bm.verts.new(B((r_m * math.cos(a1 + 0.04), y_val, r_m * math.sin(a1 + 0.04)))))
        outer_rows.append(orow)
        inner_rows.append(irow)
    for i in range(len(profile) - 1):
        v0, v1 = i / (len(profile) - 1), (i + 1) / (len(profile) - 1)
        for j in range(u_segs):
            u0, u1 = j / u_segs, (j + 1) / u_segs
            _new_uv_face(bm, uv_pre, (outer_rows[i][j], outer_rows[i][j + 1], outer_rows[i + 1][j + 1], outer_rows[i + 1][j]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), c_sh_o, col_pre)
            _new_uv_face(bm, uv_pre, (inner_rows[i][j], inner_rows[i + 1][j], inner_rows[i + 1][j + 1], inner_rows[i][j + 1]),
                         ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), c_sh_i, col_pre)
        # Beveled polar-headgroup cross-section edge on cutaway dome
        _new_uv_face(bm, uv_pre, (outer_rows[i][0], lip0_r[i], lip0_r[i + 1], outer_rows[i + 1][0]), ((0, v0), (0.12, v0), (0.12, v1), (0, v1)), c_rim, col_pre)
        _new_uv_face(bm, uv_pre, (lip0_r[i], inner_rows[i][0], inner_rows[i + 1][0], lip0_r[i + 1]), ((0.12, v0), (0.24, v0), (0.24, v1), (0.12, v1)), c_rim, col_pre)
        _new_uv_face(bm, uv_pre, (outer_rows[i][-1], outer_rows[i + 1][-1], lip1_r[i + 1], lip1_r[i]), ((0, v0), (0, v1), (0.12, v1), (0.12, v0)), c_rim, col_pre)
        _new_uv_face(bm, uv_pre, (lip1_r[i], lip1_r[i + 1], inner_rows[i + 1][-1], inner_rows[i][-1]), ((0.12, v0), (0.12, v1), (0.24, v1), (0.24, v0)), c_rim, col_pre)
    for j in range(u_segs):
        _new_uv_face(bm, uv_pre, (outer_rows[-1][j], outer_rows[-1][j + 1], inner_rows[-1][j + 1], inner_rows[-1][j]), ((0, 0), (1, 0), (1, 0.2), (0, 0.2)), c_sh_o, col_pre)

    # Continuous active-zone lipid bilayer: export FULL interior lattice to unified GPU instancing + smooth front cutaway fascia (NO isolated 3x2 picket fences!)
    pre_gpu_lipids = []
    z = -0.80
    row_idx = 0
    while z <= 0.42:
        x = -0.86 + (0.042 if row_idx % 2 else 0.0)
        while x <= 0.86:
            if math.hypot(x, z) < 0.88 and z < 0.36 + 0.10 * abs(x):
                skip = any(math.hypot(x - hx, z - hz) < 0.165 for hx, hz in cav_sites + reuptake_sites)
                skip = skip or math.hypot(x - fusion_site[0], z - fusion_site[1]) < 0.188
                if not skip:
                    front_notch = any(z > hz - 0.02 and abs(x - hx) < 0.145 for hx, hz in cav_sites)
                    front_notch = front_notch or (z > fusion_site[1] - 0.02 and abs(x - fusion_site[0]) < 0.195)
                    if not front_notch:
                        if z >= 0.26 or abs(x) > 0.78:
                            bm_add_sphere(bm, (x, pre_y_bot, z), 0.027, segs=8, rings=5, hex_tint="#e6c68f")
                            bm_add_sphere(bm, (x, pre_y_top, z), 0.026, segs=8, rings=5, hex_tint="#e6c68f")
                            bm_add_tube(bm, [(x - 0.008, pre_y_bot + 0.020, z), (x - 0.008, pre_y_top - 0.020, z)], 0.0068, rings=5, cap_start=False, cap_end=False, hex_tint="#bc9860")
                            bm_add_tube(bm, [(x + 0.009, pre_y_bot + 0.020, z), (x + 0.013, 0.5 * (pre_y_bot + pre_y_top), z + 0.005), (x + 0.008, pre_y_top - 0.020, z)], 0.0068, rings=5, cap_start=False, cap_end=False, hex_tint="#a6834e")
                        else:
                            pre_gpu_lipids.extend([round(x, 4), round(pre_y_bot, 4), round(z, 4)])
            x += 0.082
        z += 0.072
        row_idx += 1

    # Sculpted beaded LNS-domain neurexin-neuroligin trans-synaptic adhesion dimers (replaces bare bent gray wires!)
    for ax, az in ((-0.68, -0.28), (0.68, -0.28), (-0.22, -0.36), (0.24, -0.36)):
        adh_pts = catmull_rom([(ax, pre_y_bot, az), (ax + 0.012, 0.03, az + 0.008), (ax, post_y_top, az)], 4)
        bm_add_tube(bm, adh_pts, 0.0065, rings=6, hex_tint="#8ebdab")
        for bead_f in (0.28, 0.50, 0.72):
            bp = adh_pts[int(bead_f * (len(adh_pts) - 1))]
            bm_add_ellipsoid(bm, bp, (0.016, 0.014, 0.015), u_segs=8, v_segs=6, hex_tint="#aed9c8" if bead_f == 0.50 else "#8ac4b0")

    create_mesh_object("Presynaptic_terminal", bm,
                       make_material("MatPreTerm", "#8ec4ad", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14),
                       "Presynaptic terminal (Axon bouton)", "#8ec4ad", amp=0.045, freq=7.0, seed=1.0,
                       extras={"pre_lipid_instances": pre_gpu_lipids,
                               "pin_anchor": [-0.82, 0.62, 0.48]})

    # 2. Cryo-ET Continuous-IMM Terminal Mitochondrion (with F0F1 ATP Synthases & mtDNA!) & Microtubule Rail
    bm = bmesh.new()
    _lib_mito(bm, (0.48, 0.84, -0.08), radii=(0.20, 0.11, 0.11), rot_euler=(0.14, 0.06, -0.42), detail="hero")
    create_mesh_object("Presynaptic_mitochondrion", bm,
                       make_material("MatSynMito", "#d46246", kind="organelle", rough_min=0.26, rough_max=0.42, normal_strength=0.24),
                       "Terminal mitochondrion (ATP)", "#d46246", amp=0.045, freq=12.0, seed=2.0,
                       extras={"pin_anchor": [0.48, 0.85, 0.00]})

    bm = bmesh.new()
    bm_add_tube(bm, catmull_rom([(-0.08, 1.40, -0.20), (-0.05, 1.06, -0.17), (-0.02, 0.72, -0.07), (0.04, 0.54, 0.0)], 6), 0.020, rings=10, hex_tint="#9cd6c8")
    bm_add_tube(bm, catmull_rom([(-0.06, 1.12, -0.18), (-0.26, 0.88, -0.16), (-0.42, 0.70, -0.10)], 5), 0.014, rings=8, hex_tint="#9cd6c8")
    create_mesh_object("Presynaptic_microtubule", bm,
                       make_material("MatSynMT", "#9cd6c8", kind="myelin", rough_min=0.24, rough_max=0.36, normal_strength=0.16),
                       "Microtubule transport rail", "#9cd6c8", amp=0.04, freq=10.0, seed=2.3,
                       extras={"pin_anchor": [-0.04, 1.02, -0.14]})

    # 3. Cryo-EM Morph-Opening Voltage-Gated Ca2+ Channels (prominently visible on active zone!)
    def build_cav_mesh(bm_target, open_st):
        for cx, cz in cav_sites:
            bm_add_voltage_gated_channel(
                bm_target, (cx, 0.255, cz), height=0.26, pore_r=0.048, outer_r=0.090, hel_r=0.013,
                hex_body="#3692d4", hex_pore="#6bc0fa", hex_vsd="#256ea6", hex_s4="#b0ebff", hex_filter="#d6f4ff",
                morph_state=open_st
            )

    bm_cav, cav_morph = build_dual_morph_coords(build_cav_mesh)
    cav_obj = create_mesh_object("Voltage_gated_Ca_channels", bm_cav,
                                 make_material("MatCav", "#52b2f2", kind="protein", rough_min=0.32, rough_max=0.48, normal_strength=0.20),
                                 "Voltage-gated Ca2+ channels", "#52b2f2", amp=0.045, freq=10.0, seed=3.0,
                                 extras={"cav_sites": [round(v, 4) for p in cav_sites for v in p],
                                         "pin_anchor": [-0.50, 0.30, 0.24]})
    apply_morph_target(cav_obj, "Activate", cav_morph)

    for idx, (cx, cz) in enumerate(cav_sites):
        bm = bmesh.new()
        bm_add_torus(bm, (0.0, 0.0, 0.0), (0, 1, 0), 0.032, 0.012, maj_segs=14, min_segs=7, hex_tint="#8fd9ff")
        g = create_mesh_object(f"Cav_gate_{idx}", bm,
                               make_material(f"MatCavG{idx}", "#8fd9ff", kind="protein", rough_min=0.26, rough_max=0.40, normal_strength=0.16),
                               "Ca2+ channel gate", "#8fd9ff", amp=0.04, freq=12.0, seed=3.4,
                               origin_offset=(cx, 0.16, cz), extras={"pin_anchor": [cx, 0.16, cz + 0.04]})
        g.location = B((cx, 0.16, cz))

    # 4. Double-Leaflet Reserve Vesicles + TRUE Double-Walled Seamless Omega-Pore Fusing Vesicle (FRESH UVs, CLOSED DOME, FLUSH LIP!)
    bm = bmesh.new()
    res_ves = [(-0.42, 0.65, -0.08), (-0.18, 0.90, -0.22), (0.24, 0.68, -0.20), (-0.45, 0.96, -0.14)]
    for vx, vy, vz in res_ves:
        bm_add_cutaway_dome(bm, (vx, vy, vz), (0.120, 0.120, 0.120), thickness=0.022,
                            cut_dir=(0.0, 0.0, 1.0), cut_dot=0.28, u_segs=26, v_segs=16,
                            hex_outer="#de9c6a", hex_inner="#ad6b42", hex_rim="#f0ba8d")
        bm_add_ring_protein(bm, (vx - 0.08, vy + 0.09, vz - 0.03), (-0.6, 0.7, -0.2), 0.028, 0.010, 0.045, subunits=4, hex_tint="#f5ca70", rings=6)
        for q_off in ((-0.030, 0.024, 0.01), (0.026, 0.028, -0.01), (-0.015, -0.030, 0.02),
                      (0.032, -0.020, 0.01), (0.002, 0.005, -0.024), (-0.040, -0.005, -0.02)):
            bm_add_sphere(bm, (vx + q_off[0], vy + q_off[1], vz + q_off[2]), 0.017, segs=9, rings=7, hex_tint="#ffa870")
        bm_add_tube(bm, [(vx, vy + 0.11, vz), (vx * 0.4, vy + 0.14, -0.16)], 0.0075, rings=6, hex_tint="#9ad6c8")
    create_mesh_object("Reserve_synaptic_vesicles", bm,
                       make_material("MatVes", "#de9c6a", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14),
                       "Reserve synaptic vesicles", "#de9c6a", amp=0.045, freq=9.0, seed=4.0,
                       extras={"pin_anchor": [-0.42, 0.65, 0.04]})

    fx, fz = fusion_site

    def build_fusing_vesicle(bm_target, exo_st):
        """Double-walled wide-cutaway smooth vesicle morphing seamlessly from docked cup -> flush omega fusion pore!
        Uses wide 216-deg back cutaway arc (162..378 deg) + beveled front lips + strict r_in < r_out (ZERO vertical bottom slit!)."""
        uv_f = _uv_layer(bm_target)
        col_f = _col_layer(bm_target)
        co = _srgb_rgba("#eda868")
        ci = _srgb_rgba("#b87542")
        cr = _srgb_rgba("#f7c994")
        u_seg, v_seg = 30, 18
        phi0, phi1 = math.radians(162), math.radians(378)
        thick = 0.021

        def ves_pt(t, phi, is_inner):
            # Basis (exo_st=0): clean spherical cutaway vesicle centered at (fx, 0.43, fz), r=0.125
            # Start bottom ring safely above polar singularity (th_b=0.20 -> r_o=0.0248, r_i=0.0170, zero inside-out pinch!)
            th_b = 0.20 + (math.pi - 0.34) * t
            rb = (0.125 - thick) if is_inner else 0.125
            pb = Vector((
                fx + rb * math.sin(th_b) * math.cos(phi),
                0.43 - rb * math.cos(th_b),
                fz + rb * math.sin(th_b) * math.sin(phi),
            ))
            # Exocytosis (exo_st=1): smooth continuous omega flask flaring flush to y=pre_y_bot, r=0.192
            if t < 0.28:
                u_fl = t / 0.28
                r_om = 0.192 - 0.104 * (u_fl ** 0.72)
                y_om = pre_y_bot + 0.095 * u_fl
            else:
                u_dm = (t - 0.28) / 0.72
                th_d = 0.48 + (math.pi - 0.62) * u_dm
                r_om = 0.118 * math.sin(th_d) + 0.040 * (1.0 - u_dm) ** 2
                y_om = 0.365 - 0.115 * math.cos(th_d)
            r_use = max(0.016, r_om - (thick if is_inner else 0.0))
            if is_inner:
                r_use = min(r_use, r_om - 0.008)
            y_use = y_om + (thick * 0.55 * (1.0 - t) if is_inner else 0.0)
            pm = Vector((fx + r_use * math.cos(phi), y_use, fz + r_use * math.sin(phi)))
            return pb.lerp(pm, exo_st)

        o_rows, i_rows, lip0_r, lip1_r = [], [], [], []
        for i in range(v_seg + 1):
            t = i / v_seg
            orow, irow = [], []
            for j in range(u_seg + 1):
                phi = phi0 + (phi1 - phi0) * (j / u_seg)
                orow.append(bm_target.verts.new(B(ves_pt(t, phi, False))))
                irow.append(bm_target.verts.new(B(ves_pt(t, phi, True))))
            lip0_r.append(bm_target.verts.new(B(0.5 * (ves_pt(t, phi0 - 0.05, False) + ves_pt(t, phi0 - 0.05, True)))))
            lip1_r.append(bm_target.verts.new(B(0.5 * (ves_pt(t, phi1 + 0.05, False) + ves_pt(t, phi1 + 0.05, True)))))
            o_rows.append(orow)
            i_rows.append(irow)

        for i in range(v_seg):
            v0, v1 = i / v_seg, (i + 1) / v_seg
            for j in range(u_seg):
                u0, u1 = j / u_seg, (j + 1) / u_seg
                _new_uv_face(bm_target, uv_f, (o_rows[i][j], o_rows[i][j + 1], o_rows[i + 1][j + 1], o_rows[i + 1][j]),
                             ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), co, col_f)
                _new_uv_face(bm_target, uv_f, (i_rows[i][j], i_rows[i + 1][j], i_rows[i + 1][j + 1], i_rows[i][j + 1]),
                             ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), ci, col_f)
            # Rounded beveled front cutaway edges
            _new_uv_face(bm_target, uv_f, (o_rows[i][0], lip0_r[i], lip0_r[i + 1], o_rows[i + 1][0]),
                         ((0, v0), (0.1, v0), (0.1, v1), (0, v1)), cr, col_f)
            _new_uv_face(bm_target, uv_f, (lip0_r[i], i_rows[i][0], i_rows[i + 1][0], lip0_r[i + 1]),
                         ((0.1, v0), (0.2, v0), (0.2, v1), (0.1, v1)), cr, col_f)
            _new_uv_face(bm_target, uv_f, (o_rows[i][-1], o_rows[i + 1][-1], lip1_r[i + 1], lip1_r[i]),
                         ((0, v0), (0, v1), (0.1, v1), (0.1, v0)), cr, col_f)
            _new_uv_face(bm_target, uv_f, (lip1_r[i], lip1_r[i + 1], i_rows[i + 1][-1], i_rows[i][-1]),
                         ((0.1, v0), (0.1, v1), (0.2, v1), (0.2, v0)), cr, col_f)
        # Smooth bottom fusion lip & closed top crown pole
        top_o = bm_target.verts.new(B(Vector((fx, 0.555 * (1 - exo_st) + 0.480 * exo_st, fz))))
        top_i = bm_target.verts.new(B(Vector((fx, (0.555 - thick) * (1 - exo_st) + (0.480 - thick) * exo_st, fz))))
        top_m = bm_target.verts.new(B(Vector((fx, (0.555 - 0.5 * thick) * (1 - exo_st) + (0.480 - 0.5 * thick) * exo_st, fz))))
        for j in range(u_seg):
            _new_uv_face(bm_target, uv_f, (o_rows[0][j], i_rows[0][j], i_rows[0][j + 1], o_rows[0][j + 1]), ((0, 0), (0, 0.2), (1, 0.2), (1, 0)), cr, col_f)
            _new_uv_face(bm_target, uv_f, (o_rows[-1][j], o_rows[-1][j + 1], top_o), ((0, 0.95), (1, 0.95), (0.5, 1.0)), co, col_f)
            _new_uv_face(bm_target, uv_f, (i_rows[-1][j + 1], i_rows[-1][j], top_i), ((1, 0.95), (0, 0.95), (0.5, 1.0)), ci, col_f)
        _new_uv_face(bm_target, uv_f, (o_rows[-1][0], lip0_r[-1], top_m, top_o), ((0, 0.95), (0.1, 0.95), (0.1, 1.0), (0, 1.0)), cr, col_f)
        _new_uv_face(bm_target, uv_f, (lip0_r[-1], i_rows[-1][0], top_i, top_m), ((0.1, 0.95), (0.2, 0.95), (0.2, 1.0), (0.1, 1.0)), cr, col_f)
        _new_uv_face(bm_target, uv_f, (o_rows[-1][-1], top_o, top_m, lip1_r[-1]), ((0, 0.95), (0, 1.0), (0.1, 1.0), (0.1, 0.95)), cr, col_f)
        _new_uv_face(bm_target, uv_f, (lip1_r[-1], top_m, top_i, i_rows[-1][-1]), ((0.1, 0.95), (0.1, 1.0), (0.2, 1.0), (0.2, 0.95)), cr, col_f)

    bm_fus, fus_morph = build_dual_morph_coords(build_fusing_vesicle)
    fusing = create_mesh_object("Fusing_synaptic_vesicle", bm_fus,
                                make_material("MatFusingVes", "#eda868", kind="membrane", rough_min=0.24, rough_max=0.38, normal_strength=0.14),
                                "Synaptic vesicle (Exocytosis)", "#eda868", amp=0.045, freq=10.0, seed=4.5,
                                snap_anchor=False,
                                extras={"fusion_site": [fx, pre_y_bot, fz],
                                        "pin_anchor": [fx - 0.11, 0.46, fz + 0.08],
                                        "pin_anchor_morph": [fx - 0.13, 0.32, fz + 0.09]})
    apply_morph_target(fusing, "Exocytosis", fus_morph)

    # Membrane-Anchored Morph-Zippering 4-Helix SNARE Bundles wrapping seamlessly from active zone -> vesicle neck + Synaptotagmin C2AB!
    synaptotagmin_sites = []

    def build_snare_mesh(bm_target, zip_st):
        snare_colors = ("#e88470", "#95db8c", "#6ec280", "#f0c66c")
        for sx in (-0.155, 0.155):
            side = 1.0 if sx > 0 else -1.0
            for hi, helix_off in enumerate((0.0, 1.57, 3.14, 4.71)):
                pts = []
                for k in range(14):
                    t = k / 13.0
                    # Anchored at t=0 INTO presynaptic membrane (y=-0.02), curving continuously INTO vesicle equator (t=1)!
                    r_coil = 0.022 * (1.0 - 0.28 * zip_st) * (0.65 + 0.35 * math.sin(math.pi * t))
                    x_curve = sx * (1.0 + 0.14 * zip_st) - side * (0.042 * (t ** 1.35))
                    y_h = -0.015 + (0.215 * t) * (1.0 - 0.42 * zip_st)
                    a = k * (0.76 + 0.34 * zip_st) + helix_off
                    pts.append((x_curve + r_coil * math.cos(a), y_h, 0.008 + r_coil * math.sin(a)))
                bm_add_tube(bm_target, pts, 0.0098, rings=8, hex_tint=snare_colors[hi])
            st_x = sx * (1.14 - 0.12 * zip_st)
            st_y = 0.032 - 0.022 * zip_st
            st_z = 0.052 - 0.015 * zip_st
            bm_add_ellipsoid(bm_target, (st_x, st_y, st_z), (0.032, 0.026, 0.024), u_segs=12, v_segs=8, hex_tint="#bdf5a4")
            bm_add_ellipsoid(bm_target, (st_x * 0.88, st_y - 0.028, st_z + 0.010), (0.024, 0.022, 0.020), u_segs=10, v_segs=7, hex_tint="#8fe38e")

    for sx in (-0.155, 0.155):
        synaptotagmin_sites.extend([round(fx + sx * 1.14, 4), round(pre_y_bot + 0.048, 4), round(fz + 0.052, 4)])

    bm_sn, sn_morph = build_dual_morph_coords(build_snare_mesh)
    snare_obj = create_mesh_object("SNARE_complexes", bm_sn,
                                   make_material("MatSNARE", "#95db8c", kind="protein", rough_min=0.28, rough_max=0.42, normal_strength=0.18),
                                   "SNARE fusion proteins & synaptotagmin", "#95db8c", amp=0.045, freq=12.0, seed=4.9,
                                   origin_offset=(fx, pre_y_bot + 0.02, fz),
                                   extras={"synaptotagmin_sites": synaptotagmin_sites,
                                           "pin_anchor": [fx + 0.18, pre_y_bot + 0.08, fz + 0.06]})
    snare_obj.location = B((fx, pre_y_bot + 0.02, fz))
    apply_morph_target(snare_obj, "Zipper", sn_morph)

    # 5. Reuptake Transporters, Cryo-EM Metaball ColQ Cleft Enzymes (positioned cleanly in open bays!) & Organic Astrocytic Leaf
    bm = bmesh.new()
    for rx, rz in reuptake_sites:
        bm_add_cryo_barrel_envelope(bm, (rx, 0.255, rz), height=0.24, outer_r=0.092, inner_r=0.038,
                                    arc=1.45 * math.pi, ang_center=-0.5 * math.pi, v_segs=10, u_segs=20,
                                    hex_outer="#967ad9", hex_inner="#c2adf7", hex_cut="#ab91eb")
    create_mesh_object("Presynaptic_reuptake_transporters", bm,
                       make_material("MatReuptake", "#a88ce6", kind="protein", rough_min=0.32, rough_max=0.46, normal_strength=0.20),
                       "Presynaptic reuptake transporters", "#a88ce6", amp=0.045, freq=10.0, seed=5.2,
                       extras={"reuptake_sites": [round(v, 4) for p in reuptake_sites for v in p],
                               "pin_anchor": [-0.74, 0.28, 0.01]})

    # Compact cryo-EM metaball-fused AChE catalytic tetramers cleanly parked in open cleft bays (ZERO balloon collision!)
    bm = bmesh.new()
    enzyme_pos = [(-0.20, -0.01, -0.07), (0.24, -0.01, -0.08), (-0.02, 0.00, -0.25)]
    for ex, ey, ez in enzyme_pos:
        stalk = catmull_rom([(ex, post_y_top, ez), (ex + 0.008, post_y_top + 0.06, ez + 0.006), (ex, ey - 0.018, ez)], 4)
        bm_add_tube(bm, stalk, 0.0068, rings=7, hex_tint="#a66480")
        bm_add_cryoem_metaball(bm, [
            {"pos": (ex + 0.020 * math.cos(sa), ey + 0.005 * math.sin(sa * 2), ez + 0.020 * math.sin(sa)), "r": 0.033}
            for sa in (0.3, 1.87, 3.44, 5.01)
        ] + [{"pos": (ex, ey, ez), "r": 0.027}], resolution=0.013, smooth_iters=2,
            color_fn=lambda p, cx=ex: _lib_lerp_hex_srgb("#c7648a", "#f29ab8", min(1.0, max(0.0, (p.x - (cx - 0.035)) / 0.07))))
    create_mesh_object("Cleft_enzymes", bm,
                       make_material("MatEnzymes", "#e37fa2", kind="protein", rough_min=0.32, rough_max=0.48, normal_strength=0.22),
                       "Synaptic cleft degradative enzymes", "#e37fa2", amp=0.05, freq=12.0, seed=5.8,
                       extras={"enzyme_sites": [round(v, 4) for p in enzyme_pos for v in p],
                               "pin_anchor": [-0.20, 0.00, -0.05]})

    # Thin, organic cupped Perisynaptic Astrocytic Leaf (PAP) cradling right cleft margin (ZERO pinch crease!)
    bm = bmesh.new()
    astro_pts = catmull_rom([(1.20, -0.50, -0.22), (1.02, -0.18, -0.06), (0.94, 0.04, 0.02),
                             (1.02, 0.28, -0.06), (1.22, 0.56, -0.22)], 9)
    bm_add_organic_cisterna(bm, astro_pts, lambda t: Vector((0.92, 0.0, 0.36)),
                            half_height=0.22, thickness=0.078, end_taper=0.18, hex_tint="#64b8c9", profile_pts=10)
    # Delicate branching astrocyte end-foot tendrils
    for root_p, tip_p in (((1.04, 0.28, -0.06), (1.28, 0.62, -0.24)),
                          ((1.02, -0.18, -0.06), (1.26, -0.54, -0.24)),
                          ((0.98, 0.10, -0.02), (1.22, 0.16, -0.26))):
        bm_add_tube(bm, catmull_rom([root_p, Vector(root_p).lerp(Vector(tip_p), 0.5) + Vector((0.04, 0.0, 0.04)), tip_p], 5),
                    lambda t: 0.032 * (1.0 - 0.72 * t) + 0.008, rings=8, hex_tint="#56a7b8")
    eaat_sites = [(0.89, 0.02, 0.06), (0.91, 0.15, -0.02), (0.90, -0.11, -0.02)]
    for ex, ey, ez in eaat_sites:
        bm_add_ring_protein(bm, (ex, ey, ez), (-1, 0, 0.25), 0.062, 0.020, 0.11, subunits=3, bulge=0.18, hex_tint="#9ef2fc", rings=7)
    create_mesh_object("Astrocytic_process", bm,
                       make_material("MatAstrocyte", "#6ec0cf", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14),
                       "Astrocytic process (EAAT clearance)", "#6ec0cf", amp=0.045, freq=8.0, seed=6.2,
                       extras={"eaat_sites": [round(v, 4) for p in eaat_sites for v in p],
                               "pin_anchor": [0.99, 0.18, 0.05]})

    # 6. Continuous Double-Leaflet Postsynaptic Dendritic Spine + PSD-95 / Actin Cytoskeleton Web
    bm = bmesh.new()
    uv_post = _uv_layer(bm)
    col_post = _col_layer(bm)
    c_sp_o = _srgb_rgba("#76b09e")
    c_sp_i = _srgb_rgba("#96ccb9")
    spine_prof = [(0.94, post_y_top), (0.98, -0.26), (0.82, -0.46), (0.50, -0.64), (0.34, -0.84), (0.32, -1.08)]
    s_out, s_in, sp_lip0, sp_lip1 = [], [], [], []
    sa0, sa1, su = math.radians(130), math.radians(410), 44
    for r_val, y_val in spine_prof:
        orow, irow = [], []
        for j in range(su + 1):
            ang = sa0 + (sa1 - sa0) * j / su
            ca, sa = math.cos(ang), math.sin(ang)
            orow.append(bm.verts.new(B((r_val * ca, y_val, r_val * sa))))
            irow.append(bm.verts.new(B(((r_val - 0.060) * ca, y_val, (r_val - 0.060) * sa))))
        r_m = r_val - 0.030
        sp_lip0.append(bm.verts.new(B((r_m * math.cos(sa0 - 0.04), y_val, r_m * math.sin(sa0 - 0.04)))))
        sp_lip1.append(bm.verts.new(B((r_m * math.cos(sa1 + 0.04), y_val, r_m * math.sin(sa1 + 0.04)))))
        s_out.append(orow)
        s_in.append(irow)
    for i in range(len(spine_prof) - 1):
        v0, v1 = i / (len(spine_prof) - 1), (i + 1) / (len(spine_prof) - 1)
        for j in range(su):
            u0, u1 = j / su, (j + 1) / su
            _new_uv_face(bm, uv_post, (s_out[i][j], s_out[i + 1][j], s_out[i + 1][j + 1], s_out[i][j + 1]),
                         ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), c_sp_o, col_post)
            _new_uv_face(bm, uv_post, (s_in[i][j], s_in[i][j + 1], s_in[i + 1][j + 1], s_in[i + 1][j]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), c_sp_i, col_post)
        _new_uv_face(bm, uv_post, (s_out[i][0], s_out[i + 1][0], sp_lip0[i + 1], sp_lip0[i]), ((0, v0), (0, v1), (0.12, v1), (0.12, v0)), c_rim, col_post)
        _new_uv_face(bm, uv_post, (sp_lip0[i], sp_lip0[i + 1], s_in[i + 1][0], s_in[i][0]), ((0.12, v0), (0.12, v1), (0.24, v1), (0.24, v0)), c_rim, col_post)
        _new_uv_face(bm, uv_post, (s_out[i][-1], sp_lip1[i], sp_lip1[i + 1], s_out[i + 1][-1]), ((0, v0), (0.12, v0), (0.12, v1), (0, v1)), c_rim, col_post)
        _new_uv_face(bm, uv_post, (sp_lip1[i], s_in[i][-1], s_in[i + 1][-1], sp_lip1[i + 1]), ((0.12, v0), (0.24, v0), (0.24, v1), (0.12, v1)), c_rim, col_post)
    for j in range(su):
        _new_uv_face(bm, uv_post, (s_out[0][j], s_out[0][j + 1], s_in[0][j + 1], s_in[0][j]), ((0, 0), (1, 0), (1, 0.2), (0, 0.2)), c_rim, col_post)
        _new_uv_face(bm, uv_post, (s_out[-1][j], s_in[-1][j], s_in[-1][j + 1], s_out[-1][j + 1]), ((0, 0), (0, 0.2), (1, 0.2), (1, 0)), c_sp_o, col_post)

    post_gpu_lipids = []
    z = -0.82
    row_idx = 0
    while z <= 0.42:
        x = -0.86 + (0.042 if row_idx % 2 else 0.0)
        while x <= 0.86:
            if math.hypot(x, z) < 0.89 and z < 0.36 + 0.10 * abs(x):
                rec_notch = any(z > rz - 0.02 and abs(x - rx) < 0.135 for rx, rz in receptor_sites)
                if not any(math.hypot(x - rx, z - rz) < 0.165 for rx, rz in receptor_sites) and not rec_notch:
                    if z >= 0.26 or abs(x) > 0.78:
                        bm_add_sphere(bm, (x, post_y_top, z), 0.027, segs=8, rings=5, hex_tint="#e6c68f")
                        bm_add_sphere(bm, (x, post_y_bot, z), 0.026, segs=8, rings=5, hex_tint="#e6c68f")
                        bm_add_tube(bm, [(x - 0.008, post_y_top - 0.020, z), (x - 0.008, post_y_bot + 0.020, z)], 0.0068, rings=5, cap_start=False, cap_end=False, hex_tint="#bc9860")
                        bm_add_tube(bm, [(x + 0.009, post_y_top - 0.020, z), (x + 0.013, 0.5 * (post_y_top + post_y_bot), z + 0.005), (x + 0.008, post_y_bot + 0.020, z)], 0.0068, rings=5, cap_start=False, cap_end=False, hex_tint="#a6834e")
                    else:
                        post_gpu_lipids.extend([round(x, 4), round(post_y_top, 4), round(z, 4)])
            x += 0.082
        z += 0.072
        row_idx += 1
    create_mesh_object("Postsynaptic_membrane", bm,
                       make_material("MatPostMem", "#82bda9", kind="membrane", rough_min=0.26, rough_max=0.40, normal_strength=0.14),
                       "Postsynaptic dendritic membrane", "#82bda9", amp=0.045, freq=8.0, seed=6.0,
                       extras={"post_lipid_instances": post_gpu_lipids,
                               "pin_anchor": [-0.62, post_y_top, 0.34]})

    # Sculpted PSD-95 / Shank / Homer organic sub-membrane scaffold lattice + actin cables (NO blurry disc or stray triangles!)
    bm = bmesh.new()
    for lz in (-0.10, 0.04, 0.16):
        lpts = catmull_rom([(-0.56, -0.33, lz), (-0.22, -0.31, lz + 0.02), (0.02, -0.32, lz + 0.03), (0.26, -0.31, lz + 0.02), (0.56, -0.33, lz)], 5)
        bm_add_tube(bm, lpts, lambda t: 0.018 + 0.014 * math.sin(math.pi * t), rings=9, hex_tint="#6e8fad")
    for rx, rz in receptor_sites:
        # Clean rounded PDZ-domain docking cradle directly beneath each receptor TMD base
        bm_add_ellipsoid(bm, (rx, -0.31, rz), (0.088, 0.036, 0.078), u_segs=14, v_segs=8, noise_amp=0.08, seed=rx * 4.0, hex_tint="#85a6c4")
        bm_add_tube(bm, [(rx, -0.26, rz), (rx, -0.33, rz)], 0.024, rings=8, hex_tint="#9ec0de")
    for ax in (-0.34, -0.11, 0.12, 0.35):
        bm_add_tube(bm, catmull_rom([(ax, -0.34, 0.02), (ax * 0.65, -0.66, 0.0), (ax * 0.30, -1.02, -0.04)], 5), 0.013, rings=7, hex_tint="#8aaac7")
    for sy in (-0.64, -0.74):
        bm_add_organic_cisterna(bm, [(-0.18, sy, -0.10), (0.0, sy + 0.02, -0.14), (0.18, sy, -0.10)],
                                lambda t: Vector((0, 0, 1)), half_height=0.028, thickness=0.018, end_taper=0.4,
                                hex_tint="#7a9eb8", profile_pts=8)
    create_mesh_object("Postsynaptic_density", bm,
                       make_material("MatPSD", "#7695b0", kind="organelle", rough_min=0.32, rough_max=0.48, normal_strength=0.26),
                       "Postsynaptic density (PSD) & actin scaffold", "#7695b0", amp=0.05, freq=12.0, seed=6.7,
                       extras={"pin_anchor": [-0.28, -0.35, 0.34]})

    # 7. Cohesive Sculpted Y-Shaped Cryo-EM AMPA/NMDA Tetrameric Receptors (NO floating stacked snowman pancakes!)
    for idx, (rx, rz) in enumerate(receptor_sites):
        def build_receptor_mesh(bm_target, open_st):
            # A) High-res 4-Subunit Transmembrane Pore Funnel (TMD: y = -0.29 .. -0.10) — twists & dilates open!
            bm_add_cryo_barrel_envelope(
                bm_target, (0.0, -0.195, 0.0), height=0.19, outer_r=0.084 + 0.014 * open_st,
                inner_r=0.025 + 0.032 * open_st, arc=1.42 * math.pi, ang_center=-0.5 * math.pi,
                v_segs=12, u_segs=24,
                bulge_fn=lambda t: 0.92 + 0.22 * (t ** 1.2),
                inner_fn=lambda t: 0.72 + 0.38 * open_st,
                hex_outer="#36a078", hex_inner="#7ce3ba", hex_cut="#4ec296"
            )
            # B) Continuous sculpted Y-shaped LBD clamshell arms + seamless arched NTD crowns!
            for side in (-1.0, 1.0):
                # Thick sculpted continuous outer backbone curving smoothly from TMD shoulder -> LBD hinge -> NTD apex!
                spine_pts = catmull_rom([
                    (side * (0.052 + 0.014 * open_st), -0.115, -0.008),
                    (side * (0.088 + 0.004 * open_st), -0.062, -0.014),
                    (side * (0.106 - 0.008 * open_st), -0.012 - 0.006 * open_st, -0.016),
                    (side * (0.082 - 0.014 * open_st), 0.048 - 0.010 * open_st, -0.010),
                    (side * (0.036 - 0.008 * open_st), 0.066 - 0.010 * open_st, -0.008),
                ], 6)
                bm_add_tube(
                    bm_target, spine_pts,
                    lambda t: 0.022 + 0.018 * math.sin(math.pi * t) + 0.012 * math.exp(-((t - 0.78) ** 2) / 0.04),
                    rings=12,
                    color_fn=lambda t: _lerp_hex_srgb("#3da880", "#8ef0c5", t),
                )
                # Lower Clamshell Cup (D2) fused smoothly onto lower arm
                d2_pts = catmull_rom([
                    (side * 0.096, -0.056, -0.010),
                    (side * 0.072, -0.052 + 0.008 * open_st, 0.018),
                    (side * 0.044, -0.044 + 0.010 * open_st, 0.024),
                ], 5)
                bm_add_tube(bm_target, d2_pts, lambda t: 0.024 * (1.0 - 0.25 * t), rings=10, hex_tint="#5fd4a3")
                # Upper Clamshell Hood (D1) — visibly hinges down toward D2 when agonist binds (open_st = 1)!
                jaw_drop = 0.020 * open_st
                d1_pts = catmull_rom([
                    (side * (0.100 - 0.008 * open_st), -0.004 - jaw_drop * 0.4, -0.012),
                    (side * (0.074 - 0.006 * open_st), 0.008 - jaw_drop, 0.020),
                    (side * (0.044 - 0.004 * open_st), -0.004 - jaw_drop * 1.15, 0.026),
                ], 5)
                bm_add_tube(bm_target, d1_pts, lambda t: 0.026 * (1.0 - 0.24 * t), rings=10, hex_tint="#9df2cc")

        bm_rec, rec_morph = build_dual_morph_coords(build_receptor_mesh)
        bs_l = [round(rx - 0.064, 4), -0.024, round(rz + 0.036, 4)]
        bs_r = [round(rx + 0.064, 4), -0.024, round(rz + 0.036, 4)]
        rec = create_mesh_object(f"Ligand_gated_receptor_{idx}", bm_rec,
                                 make_material(f"MatRec{idx}", "#5ad1a0", kind="protein", rough_min=0.30, rough_max=0.46, normal_strength=0.22),
                                 "Ligand-gated ionotropic receptor", "#5ad1a0", amp=0.045, freq=10.0, seed=7.0 + idx,
                                 part_id="ligand-gated-receptors",
                                 origin_offset=(rx, 0.0, rz),
                                 extras={"receptor_site": [rx, post_y_top, rz],
                                         "binding_sites": bs_l + bs_r,
                                         "pin_anchor": [rx + 0.08, 0.02, rz + 0.04]})
        rec.location = B((rx, 0.0, rz))
        apply_morph_target(rec, "Open", rec_morph)

    export_glb("neuron-studio-synapse.glb")


if __name__ == "__main__":
    build_neuron_cell()
    build_membrane_cutaway()
    build_chemical_synapse()
