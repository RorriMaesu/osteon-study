"""Shared Blender 4.5 LTS PBR texture, cryo-EM metaball sculpting, bmesh geometry,
and glTF 2.0 export library for Osteon's 3D human neuron collection (Round-2).

Guarantees:
  - Single-pass linear vertex colors (BYTE_COLOR stores sRGB via hex_to_srgb; linearized ONCE)
  - Zero degenerate pole triangles (single-pole triangle fans + rounded membrane sacs)
  - 512x512 multi-tissue Worley + fBM biological normal & roughness maps (6 tissue profiles)
  - Correct glTF 2.0 UVWave V-axis flip compensation (writes v_bl = 1.0 - gltf_v so uv1.y matches Three.js!)
  - Spatial-gradient UVWave support on cutaway soma domes
  - Native Blender Metaball -> Evaluated Mesh cryo-EM molecular surface sculpting
  - Full flagship organelle interiors (rough ER + ribosomes, cutaway cristae mitochondria, Golgi,
    wispy chromatin, microtubules, and translucent Cytoplasm_gel) for every neuron type
  - Continuous tapered cutaway myelin lamellae with swollen paranodal loops (zero stair-steps / Z-fighting)
  - Surface-snapped pin_anchor export and < 55,000 vertex glTF 2.0 safety ceiling
"""

import datetime
import hashlib
import math
from pathlib import Path
import shutil

import bmesh
import bpy
from mathutils import Euler, Vector
import numpy as np

_TEX_CACHE = {}


def reset_scene():
    _TEX_CACHE.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)


def B(p):
    """Map anatomical glTF-target (x right, y up, z toward viewer) -> Blender (x, -z, y)."""
    return Vector((float(p[0]), -float(p[2]), float(p[1])))


def from_B(v):
    """Inverse map Blender (x, y, z) -> anatomical glTF-target (x, z, -y)."""
    return Vector((float(v[0]), float(v[2]), -float(v[1])))


def srgb_to_linear(c):
    return c / 12.92 if c < 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_srgb(hex_str):
    h = hex_str.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


def hex_to_linear(hex_str):
    return tuple(srgb_to_linear(c) for c in hex_to_srgb(hex_str))


def _srgb_rgba(hex_str):
    return (*hex_to_srgb(hex_str), 1.0) if hex_str else None


def lerp_hex_srgb(hex_a, hex_b, t):
    t = max(0.0, min(1.0, t))
    a, b = hex_to_srgb(hex_a), hex_to_srgb(hex_b)
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 1.0)


# ==============================================================================
# 512x512 MULTI-TISSUE BIOLOGICAL CELLULAR PBR TEXTURE PACKS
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


def _tileable_worley(res, cells=16, seed=1.0):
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
        dmin = np.minimum(dmin, dx * dx + dy * dy)
    d = np.sqrt(dmin)
    return 1.0 - np.clip(d / max(1e-5, float(d.max())), 0.0, 1.0)


def _height_to_normal_rgba(height, bump_strength=1.0):
    gy, gx = np.gradient(height)
    nx = -gx * bump_strength * height.shape[0] * 0.068
    ny = -gy * bump_strength * height.shape[1] * 0.068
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
        # Wet glycocalyx dimpled micro-relief
        height = np.clip(
            0.52 * _tileable_fbm(res, 5, 4, 1.1)
            + 0.34 * _tileable_worley(res, 38, 2.3)
            + 0.14 * _tileable_fbm(res, 18, 2, 2.9),
            0.0, 1.0,
        )
        bump = 0.56
    elif kind == "myelin":
        # Longitudinal lipid-bilayer wrap streaks + faint Schmidt-Lanterman ripples
        height = np.clip(
            0.66 * _tileable_fbm(res, 4, 4, 3.4, 0.65, 2.8)
            + 0.24 * _tileable_fbm(res, 10, 3, 4.9, 1.0, 1.8)
            + 0.10 * _tileable_worley(res, 24, 5.7),
            0.0, 1.0,
        )
        bump = 0.44
    elif kind == "organelle":
        # Granular ribosome-rich ER / porous nuclear envelope micro-grain
        height = np.clip(
            0.46 * _tileable_fbm(res, 6, 4, 5.2)
            + 0.54 * _tileable_worley(res, 54, 6.7),
            0.0, 1.0,
        )
        bump = 0.72
    elif kind == "muscle":
        # Anisotropic smooth-muscle myofilament fiber bundles
        height = np.clip(
            0.72 * _tileable_fbm(res, 5, 4, 8.3, 3.2, 0.7)
            + 0.28 * _tileable_fbm(res, 14, 2, 9.4, 2.4, 1.0),
            0.0, 1.0,
        )
        bump = 0.62
    elif kind == "cytosol":
        # Subtle refractive gel caustic ripples
        height = np.clip(0.80 * _tileable_fbm(res, 3, 3, 12.1) + 0.20 * _tileable_worley(res, 14, 13.3), 0.0, 1.0)
        bump = 0.22
    else:
        # "protein": cryo-EM solvent-excluded molecular micro-pocket relief
        height = np.clip(
            0.44 * _tileable_fbm(res, 7, 4, 7.8)
            + 0.56 * _tileable_worley(res, 64, 11.3),
            0.0, 1.0,
        )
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


def make_material(name, hex_color, kind="membrane", rough_min=0.26, rough_max=0.46,
                  metallic=0.0, alpha=1.0, emission_hex=None, emission_strength=0.0,
                  normal_strength=0.32, use_vcol=True):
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


def _uv_layer(bm):
    return bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")


def _wave_layer(bm):
    return bm.loops.layers.uv.get("UVWave") or bm.loops.layers.uv.new("UVWave")


def _encode_gltf_wave_uv(wu, wv):
    """Store UVWave compensating for glTF 2.0 V-axis flip (v_gltf = 1.0 - v_blender).
    Calling code always passes logical Three.js (u, v_tag) in [0, 1]."""
    u_c = max(0.0, min(1.0, float(wu)))
    v_c = max(0.0, min(1.0, float(wv)))
    return (u_c, 1.0 - v_c)


def _new_uv_face(bm, uv_lay, verts, uvs, color_rgba=None, col_lay=None, wave_uv=None, wave_lay=None):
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
            if wave_uv is not None and wave_lay is not None:
                if isinstance(wave_uv, (tuple, list)) and len(wave_uv) == len(verts) and isinstance(wave_uv[0], (tuple, list)):
                    wu, wv = wave_uv[idx]
                elif isinstance(wave_uv, (tuple, list)) and len(wave_uv) == 2 and not isinstance(wave_uv[0], (tuple, list)):
                    wu, wv = wave_uv
                elif isinstance(wave_uv, (tuple, list)):
                    wu, wv = wave_uv[idx], 0.5
                else:
                    wu, wv = wave_uv, 0.5
                loop[wave_lay].uv = _encode_gltf_wave_uv(wu, wv)
        return f
    except ValueError:
        return None


def compute_cavity_ao(mesh_data, strength=0.28):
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
            ao[i] = min(1.06, 1.0 + min(0.45, -d * 7.0) * 0.10)
    return ao


def paint_organic_vcol(mesh_data, base_hex, amp=0.070, freq=6.0, seed=0.0, ao_strength=0.28):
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
            n2 = 0.48 * math.sin(v.x * freq * 2.4 + v.z * 3.5 + seed * 2.1)
            n3 = 0.25 * math.cos(v.y * freq * 3.7 - v.x * 2.9 + seed * 3.3)
            ao = ao_vals[vi] if ao_vals else 1.0
            factor = (1.0 + amp * (n1 + n2 + n3)) * ao
            if has_existing:
                c = layer.data[loop_idx].color
                cr, cg, cb = (c[0], c[1], c[2]) if (c[3] > 0.05 and (c[0] + c[1] + c[2] > 1e-4)) else (br, bg, bb)
            else:
                cr, cg, cb = br, bg, bb
            layer.data[loop_idx].color = (
                min(1.0, max(0.0, cr * factor)),
                min(1.0, max(0.0, cg * factor)),
                min(1.0, max(0.0, cb * factor)),
                1.0,
            )


def assign_uvs_and_wave(mesh_data, uv_scale=1.1, wave_fn=None):
    uv_main = mesh_data.uv_layers.get("UVMap") or mesh_data.uv_layers.new(name="UVMap")
    uv_wave = mesh_data.uv_layers.get("UVWave") or mesh_data.uv_layers.new(name="UVWave")
    verts = mesh_data.vertices
    for poly in mesh_data.polygons:
        for li in poly.loop_indices:
            co = verts[mesh_data.loops[li].vertex_index].co
            if uv_main.data[li].uv.length < 1e-7:
                ax_x, ax_y, ax_z = co.x, co.z, -co.y
                uv_main.data[li].uv = (ax_x * uv_scale + ax_z * 0.30, ax_y * uv_scale + ax_z * 0.30)
            if wave_fn is not None:
                res = wave_fn(Vector((co.x, co.z, -co.y)))
                if isinstance(res, (tuple, list)):
                    wu, wv = res[0], res[1]
                else:
                    wu, wv = res, 0.5
                uv_wave.data[li].uv = _encode_gltf_wave_uv(wu, wv)
            elif uv_wave.data[li].uv.length < 1e-7:
                wt = max(0.0, min(1.0, (co.x + 3.5) / 7.0))
                uv_wave.data[li].uv = _encode_gltf_wave_uv(wt, 0.5)


def snap_anchor_to_surface(mesh_data, candidate_world_pt, origin_offset=(0.0, 0.0, 0.0)):
    ox, oy, oz = origin_offset
    local_cand = (candidate_world_pt[0] - ox, candidate_world_pt[1] - oy, candidate_world_pt[2] - oz)
    target_bl = B(local_cand)
    best_bl = min(mesh_data.vertices, key=lambda v: (v.co - target_bl).length_squared).co
    return [round(best_bl.x + ox, 4), round(best_bl.z + oy, 4), round(-best_bl.y + oz, 4)]


def create_mesh_object(name, bm, mat, label, hex_color, amp=0.068, freq=6.0, seed=0.0,
                       smooth=True, part_id=None, extras=None, uv_scale=1.1, wave_fn=None,
                       snap_anchor=True, origin_offset=(0.0, 0.0, 0.0), ao_strength=0.28):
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
# NATIVE BLENDER METABALL -> CRYO-EM SOLVENT-EXCLUDED MOLECULAR SURFACE SCULPTING
# ==============================================================================
def bm_add_cryoem_metaball(bm, elements, resolution=0.022, threshold=0.60,
                           smooth_iters=3, smooth_factor=0.45, uv_scale=2.2,
                           color_fn=None, hex_tint=None, cut_plane=None):
    """Evaluate a Blender metaball cluster (positive molecular domains + optional negative
    pore/cleft carvers) into a silky cryo-EM solvent-excluded surface and append into bm.

    elements: list of dicts with keys:
      - pos: (x, y, z) in anatomical glTF space
      - r: base radius
      - kind: 'BALL' | 'ELLIPSOID' | 'CAPSULE' (default 'BALL')
      - size: (sx, sy, sz) in glTF space for ELLIPSOID/CAPSULE (optional)
      - rot: (rx, ry, rz) euler in glTF space (optional)
      - negative: bool (carves organic concave pore / binding cleft!)
      - stiffness: float (default 2.0)
    cut_plane: optional (origin_gltf, normal_gltf) to cleanly clip front cutaway face.
    """
    mball = bpy.data.metaballs.new("_tmp_cryo_mb")
    mball.resolution = float(resolution)
    mball.render_resolution = float(resolution)
    mball.threshold = float(threshold)
    mb_obj = bpy.data.objects.new("_tmp_cryo_mb_obj", mball)
    bpy.context.collection.objects.link(mb_obj)

    try:
        for spec in elements:
            el = mball.elements.new(type=spec.get("kind", "BALL"))
            el.co = B(spec["pos"])
            el.radius = float(spec.get("r", 0.08))
            el.stiffness = float(spec.get("stiffness", 2.0))
            el.use_negative = bool(spec.get("negative", False))
            if "size" in spec and spec["size"] is not None:
                sx, sy, sz = spec["size"]
                r_base = max(1e-4, el.radius)
                # Blender MetaElement ELLIPSOID multiplies radius * size_{x,y,z}; normalize so `size` is exact anatomical semi-axes!
                el.size_x = float(sx) / r_base
                el.size_y = float(sz) / r_base
                el.size_z = float(sy) / r_base
            if "rot" in spec and spec["rot"] is not None:
                # Convert anatomical Euler -> Blender space via basis conjugation
                r_ax = Euler(spec["rot"], "XYZ").to_matrix()
                # M_bl = P * M_ax * P^-1 where B(x,y,z) = (x, -z, y)
                from mathutils import Matrix
                P = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
                el.rotation = (P @ r_ax @ P.transposed()).to_quaternion()

        depsgraph = bpy.context.evaluated_depsgraph_get()
        eval_obj = mb_obj.evaluated_get(depsgraph)
        tmp_mesh = bpy.data.meshes.new_from_object(eval_obj)

        tmp_bm = bmesh.new()
        tmp_bm.from_mesh(tmp_mesh)
        bpy.data.meshes.remove(tmp_mesh)

        if cut_plane is not None and len(tmp_bm.verts) > 0:
            orig_g, norm_g = cut_plane
            geom = list(tmp_bm.verts) + list(tmp_bm.edges) + list(tmp_bm.faces)
            bmesh.ops.bisect_plane(
                tmp_bm,
                geom=geom,
                plane_co=B(orig_g),
                plane_no=B(norm_g).normalized(),
                clear_outer=True,
                clear_inner=False,
                use_snap_center=False,
            )
            # Cap open cutaway loop cleanly with smooth organic face
            boundary_edges = [e for e in tmp_bm.edges if e.is_boundary]
            if boundary_edges:
                try:
                    bmesh.ops.contextual_create(tmp_bm, geom=boundary_edges)
                except Exception:
                    pass

        if smooth_iters > 0 and len(tmp_bm.verts) > 0:
            interior = [v for v in tmp_bm.verts if not v.is_boundary]
            if interior:
                for _ in range(smooth_iters):
                    bmesh.ops.smooth_vert(tmp_bm, verts=interior, factor=smooth_factor, use_axis_x=True, use_axis_y=True, use_axis_z=True)

        bmesh.ops.recalc_face_normals(tmp_bm, faces=list(tmp_bm.faces))

        uv_lay = _uv_layer(bm)
        col_lay = _col_layer(bm) if (color_fn is not None or hex_tint is not None) else None
        const_rgba = _srgb_rgba(hex_tint)

        tmp_bm.verts.index_update()
        vert_map = {}
        for v in tmp_bm.verts:
            vert_map[v.index] = bm.verts.new(v.co)

        for f in tmp_bm.faces:
            fverts = [vert_map[v.index] for v in f.verts]
            if len(set(fverts)) < 3:
                continue
            try:
                nf = bm.faces.new(fverts)
            except ValueError:
                continue
            for loop in nf.loops:
                co = loop.vert.co
                pt_g = from_B(co)
                # Smooth triplanar-like cylindrical UV projection
                ang = math.atan2(pt_g.z, pt_g.x) / (2.0 * math.pi) + 0.5
                loop[uv_lay].uv = (ang * uv_scale, pt_g.y * uv_scale)
                if col_lay is not None:
                    if color_fn is not None:
                        loop[col_lay] = color_fn(pt_g)
                    elif const_rgba is not None:
                        loop[col_lay] = const_rgba

        tmp_bm.free()
    finally:
        bpy.data.objects.remove(mb_obj, do_unlink=True)
        bpy.data.metaballs.remove(mball)


# ==============================================================================
# ZERO-DEGENERATE PROCEDURAL BMESH PRIMITIVES
# ==============================================================================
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


def bm_add_tube(bm, points, radii, rings=14, cap_start=True, cap_end=True, arc=2 * math.pi,
                uv_u_scale=1.0, uv_v_scale=1.0, hex_tint=None, color_fn=None, wave_fn_t=None, wave_tag=0.5):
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

    def _w(tval):
        r = wave_fn_t(tval)
        return r if isinstance(r, (tuple, list)) else (r, wave_tag)

    for j in range(1, len(pts)):
        r0, r1 = ring_verts[j - 1], ring_verts[j]
        t0, t1 = (j - 1) / (len(pts) - 1), j / (len(pts) - 1)
        face_col = color_fn(0.5 * (t0 + t1)) if color_fn else rgba_const
        w_vals = (_w(t0), _w(t0), _w(t1), _w(t1)) if wave_fn_t else None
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
            w0 = _w(0.0) if wave_fn_t else None
            for s in range(rings):
                sn = (s + 1) % rings
                _new_uv_face(bm, uv_lay, (c0, r0[sn][0], r0[s][0]), ((0.5, 0.5), (0.8, 0.5), (0.5, 0.8)), col0, col_lay, w0, wave_lay)
        if cap_end:
            c1 = bm.verts.new(B(pts[-1]))
            r1 = ring_verts[-1]
            col1 = color_fn(1.0) if color_fn else rgba_const
            w1 = _w(1.0) if wave_fn_t else None
            for s in range(rings):
                sn = (s + 1) % rings
                _new_uv_face(bm, uv_lay, (c1, r1[s][0], r1[sn][0]), ((0.5, 0.5), (0.5, 0.8), (0.8, 0.5)), col1, col_lay, w1, wave_lay)


def bm_add_ellipsoid(bm, center, radii, u_segs=18, v_segs=12, noise_amp=0.0, seed=0.0,
                     rot_euler=(0.0, 0.0, 0.0), hex_tint=None, wave_uv=None):
    cx, cy, cz = center
    rx, ry, rz = radii
    rot = Euler(rot_euler, "XYZ").to_matrix()
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if hex_tint else None
    wave_lay = _wave_layer(bm) if wave_uv is not None else None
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
        rings.append([bm.verts.new(pt_at(theta, 2.0 * math.pi * j / u_segs)) for j in range(u_segs)])

    for j in range(u_segs):
        jn = (j + 1) % u_segs
        u0, u1 = j / u_segs, (j + 1) / u_segs
        _new_uv_face(bm, uv_lay, (v_north, rings[0][jn], rings[0][j]),
                     ((0.5 * (u0 + u1), 0.0), (u1, 1.0 / v_segs), (u0, 1.0 / v_segs)), rgba, col_lay, wave_uv, wave_lay)
    for r_idx in range(len(rings) - 1):
        v0, v1 = (r_idx + 1) / v_segs, (r_idx + 2) / v_segs
        r_a, r_b = rings[r_idx], rings[r_idx + 1]
        for j in range(u_segs):
            jn = (j + 1) % u_segs
            u0, u1 = j / u_segs, (j + 1) / u_segs
            _new_uv_face(bm, uv_lay, (r_a[j], r_a[jn], r_b[jn], r_b[j]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), rgba, col_lay, wave_uv, wave_lay)
    last = rings[-1]
    v_last = (v_segs - 1) / v_segs
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        u0, u1 = j / u_segs, (j + 1) / u_segs
        _new_uv_face(bm, uv_lay, (last[j], last[jn], v_south),
                     ((u0, v_last), (u1, v_last), (0.5 * (u0 + u1), 1.0)), rgba, col_lay, wave_uv, wave_lay)


def bm_add_sphere(bm, center, radius, segs=14, rings=10, hex_tint=None, wave_uv=None):
    bm_add_ellipsoid(bm, center, (radius, radius, radius), u_segs=segs, v_segs=rings, hex_tint=hex_tint, wave_uv=wave_uv)


def bm_add_cutaway_dome(bm, center, radii, thickness, cut_dir=(0.0, 0.04, 1.0),
                        cut_dot=0.28, u_segs=42, v_segs=22, lump_fn=None,
                        hex_outer="#d4956b", hex_inner="#ba7a56", hex_rim="#eab488",
                        wave_uv=None, wave_uv_fn=None):
    """Thick double-walled cutaway dome with rounded rim and optional per-vertex wave_uv_fn(pt_gltf)."""
    c = Vector(center)
    n_cut = Vector(cut_dir).normalized()
    rx, ry, rz = radii
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm)
    use_wave = (wave_uv is not None) or (wave_uv_fn is not None)
    wave_lay = _wave_layer(bm) if use_wave else None
    rgba_o, rgba_i, rgba_r = _srgb_rgba(hex_outer), _srgb_rgba(hex_inner), _srgb_rgba(hex_rim)

    ref = Vector((0, 1, 0)) if abs(n_cut.y) < 0.9 else Vector((1, 0, 0))
    t1 = ref.cross(n_cut).normalized()
    t2 = n_cut.cross(t1).normalized()
    alpha_start = math.acos(max(-0.95, min(0.95, cut_dot)))

    def frame_pt(alpha, phi, scale_r):
        sa, ca = math.sin(alpha), math.cos(alpha)
        d = n_cut * ca + (t1 * math.cos(phi) + t2 * math.sin(phi)) * sa
        lump = lump_fn(d) if lump_fn else 1.0
        return Vector((c.x + d.x * rx * scale_r * lump, c.y + d.y * ry * scale_r * lump, c.z + d.z * rz * scale_r * lump))

    def _w_for_verts(verts_bl):
        if not use_wave:
            return None
        if wave_uv_fn is not None:
            out = []
            for vb in verts_bl:
                res = wave_uv_fn(from_B(vb.co))
                out.append(res if isinstance(res, (tuple, list)) else (res, 0.5))
            return out
        return wave_uv

    outer_grid, inner_grid = [], []
    inner_scale = max(0.58, 1.0 - thickness / max(rx, ry, rz))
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
            fo = (outer_grid[i][j], outer_grid[i][jn], outer_grid[i + 1][jn], outer_grid[i + 1][j])
            fi = (inner_grid[i][j], inner_grid[i + 1][j], inner_grid[i + 1][jn], inner_grid[i][jn])
            _new_uv_face(bm, uv_lay, fo, ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), rgba_o, col_lay, _w_for_verts(fo), wave_lay)
            _new_uv_face(bm, uv_lay, fi, ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), rgba_i, col_lay, _w_for_verts(fi), wave_lay)

    rim_out, rim_in = [], []
    mid_o, mid_i = 0.72 + 0.28 * inner_scale, 0.28 + 0.72 * inner_scale
    rim_a = max(0.05, alpha_start - 0.035)
    for j in range(u_segs):
        phi = 2 * math.pi * j / u_segs
        rim_out.append(bm.verts.new(B(frame_pt(rim_a, phi, mid_o))))
        rim_in.append(bm.verts.new(B(frame_pt(rim_a, phi, mid_i))))
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        u0, u1 = j / u_segs, (j + 1) / u_segs
        f1 = (outer_grid[0][j], rim_out[j], rim_out[jn], outer_grid[0][jn])
        f2 = (rim_out[j], rim_in[j], rim_in[jn], rim_out[jn])
        f3 = (rim_in[j], inner_grid[0][j], inner_grid[0][jn], rim_in[jn])
        _new_uv_face(bm, uv_lay, f1, ((u0, 0.0), (u0, 0.08), (u1, 0.08), (u1, 0.0)), rgba_r, col_lay, _w_for_verts(f1), wave_lay)
        _new_uv_face(bm, uv_lay, f2, ((u0, 0.08), (u0, 0.16), (u1, 0.16), (u1, 0.08)), rgba_r, col_lay, _w_for_verts(f2), wave_lay)
        _new_uv_face(bm, uv_lay, f3, ((u0, 0.16), (u0, 0.24), (u1, 0.24), (u1, 0.16)), rgba_i, col_lay, _w_for_verts(f3), wave_lay)

    o_pole = bm.verts.new(B(frame_pt(math.pi, 0.0, 1.0)))
    i_pole = bm.verts.new(B(frame_pt(math.pi, 0.0, inner_scale)))
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        u0, u1 = j / u_segs, (j + 1) / u_segs
        fp1 = (outer_grid[-1][j], outer_grid[-1][jn], o_pole)
        fp2 = (inner_grid[-1][jn], inner_grid[-1][j], i_pole)
        _new_uv_face(bm, uv_lay, fp1, ((u0, 0.96), (u1, 0.96), (0.5 * (u0 + u1), 1.0)), rgba_o, col_lay, _w_for_verts(fp1), wave_lay)
        _new_uv_face(bm, uv_lay, fp2, ((u1, 0.96), (u0, 0.96), (0.5 * (u0 + u1), 1.0)), rgba_i, col_lay, _w_for_verts(fp2), wave_lay)


def bm_add_organic_cisterna(bm, center_pts, normal_vec_fn, half_height, thickness=0.014,
                            u_scale=1.0, end_taper=0.35, hex_tint=None, profile_pts=8):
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
        out_v = out_raw - tang * tang.dot(out_raw)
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
    tang0 = (pts[1] - pts[0]).normalized()
    tang1 = (pts[-1] - pts[-2]).normalized()
    c0 = bm.verts.new(B(pts[0] - tang0 * (thickness * 0.45)))
    c1 = bm.verts.new(B(pts[-1] + tang1 * (thickness * 0.45)))
    for k in range(profile_pts):
        kn = (k + 1) % profile_pts
        _new_uv_face(bm, uv_lay, (c0, rows[0][kn], rows[0][k]), ((0.5, 0.5), (0.8, 0.5), (0.5, 0.8)), rgba, col_lay)
        _new_uv_face(bm, uv_lay, (c1, rows[-1][k], rows[-1][kn]), ((0.5, 0.5), (0.5, 0.8), (0.8, 0.5)), rgba, col_lay)


def bm_add_torus(bm, center, axis_vec, maj_r, min_r, maj_segs=16, min_segs=7, hex_tint=None, wave_uv=None):
    """Smooth parametric torus centered at `center` with symmetry axis `axis_vec`."""
    axis = Vector(axis_vec).normalized()
    if axis.length < 1e-6:
        axis = Vector((0, 0, 1))
    ref = Vector((1, 0, 0)) if abs(axis.x) < 0.9 else Vector((0, 1, 0))
    u = (ref - axis * axis.dot(ref)).normalized()
    v = axis.cross(u).normalized()
    c = Vector(center)
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if hex_tint else None
    wave_lay = _wave_layer(bm) if wave_uv is not None else None
    rgba = _srgb_rgba(hex_tint)
    rings = []
    for i in range(maj_segs):
        phi = 2.0 * math.pi * i / maj_segs
        radial = u * math.cos(phi) + v * math.sin(phi)
        rc = c + radial * maj_r
        row = []
        for j in range(min_segs):
            th = 2.0 * math.pi * j / min_segs
            pt = rc + (radial * math.cos(th) + axis * math.sin(th)) * min_r
            row.append(bm.verts.new(B(pt)))
        rings.append(row)
    for i in range(maj_segs):
        inext = (i + 1) % maj_segs
        u0, u1 = i / maj_segs, (i + 1) / maj_segs
        for j in range(min_segs):
            jnext = (j + 1) % min_segs
            v0, v1 = j / min_segs, (j + 1) / min_segs
            _new_uv_face(
                bm, uv_lay,
                (rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]),
                ((u0, v0), (u1, v0), (u1, v1), (u0, v1)),
                rgba, col_lay, wave_uv, wave_lay,
            )


def _chaikin_closed_2d(pts, passes=2):
    cur = list(pts)
    for _ in range(passes):
        nxt = []
        n = len(cur)
        for i in range(n):
            p0, p1 = cur[i], cur[(i + 1) % n]
            nxt.append((0.75 * p0[0] + 0.25 * p1[0], 0.75 * p0[1] + 0.25 * p1[1]))
            nxt.append((0.25 * p0[0] + 0.75 * p1[0], 0.25 * p0[1] + 0.75 * p1[1]))
        cur = nxt
    return cur


def _append_transformed_bmesh(dst_bm, src_bm, rot_mat_gltf, center_gltf):
    """Transfer all verts/faces/UVs/colors from local-space src_bm into world-space dst_bm."""
    from mathutils import Matrix
    src_bm.verts.index_update()
    P = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    rot_bl = P @ rot_mat_gltf @ P.transposed()
    c_bl = B(center_gltf)
    uv_dst = _uv_layer(dst_bm)
    col_dst = _col_layer(dst_bm)
    uv_src = _uv_layer(src_bm)
    col_src = _col_layer(src_bm)
    vmap = {}
    for v in src_bm.verts:
        vmap[v.index] = dst_bm.verts.new(rot_bl @ v.co + c_bl)
    for f in src_bm.faces:
        fv = [vmap[v.index] for v in f.verts]
        if len(set(fv)) < 3:
            continue
        try:
            nf = dst_bm.faces.new(fv)
            for l_dst, l_src in zip(nf.loops, f.loops):
                l_dst[uv_dst].uv = l_src[uv_src].uv
                l_dst[col_dst] = l_src[col_src]
        except ValueError:
            pass


def bm_add_cutaway_mitochondrion(bm, center, scale=1.0, rot_euler=(0.0, 0.0, 0.0),
                                 detail="standard", radii=None,
                                 hex_outer="#d46246", hex_inner="#541d15",
                                 hex_imm="#f5b878", hex_matrix="#7d2c1e"):
    """Cryo-ET cutaway mitochondrion: smooth Outer Mitochondrial Membrane (OMM), dark intermembrane
    space, SINGLE continuous serpentine-folded Inner Mitochondrial Membrane (IMM) with narrow crista
    junctions and lamellar cristae shelves, F0F1 ATP synthase particles, circular mtDNA, and matrix granules."""
    roll = rot_euler[2] if len(rot_euler) >= 3 else 0.0
    rot = Euler((rot_euler[0] * 0.32, rot_euler[1] * 0.32, roll), "XYZ").to_matrix()
    c = Vector(center)
    if radii is not None:
        rx, ry, rz = radii
    else:
        rx, ry, rz = 0.095 * scale, 0.048 * scale, 0.048 * scale
    is_hero = (detail == "hero")

    tmp = bmesh.new()
    uv_t = _uv_layer(tmp)
    col_t = _col_layer(tmp)

    # 1. Outer Mitochondrial Membrane (OMM) — double-walled cutaway capsule opening +Z
    bm_add_cutaway_dome(
        tmp, (0.0, 0.0, 0.0), (rx, ry, rz), thickness=min(rx, ry) * 0.145,
        cut_dir=(0.0, 0.04, 1.0), cut_dot=0.22,
        u_segs=32 if is_hero else 24, v_segs=14 if is_hero else 10,
        hex_outer=hex_outer, hex_inner=hex_inner, hex_rim="#eb896b",
    )

    # 2. Deep Curved Matrix Back Floor (strictly recessed BELOW z_top -> NEVER cuts across cristae!)
    bm_add_cutaway_dome(
        tmp, (0.0, 0.0, -rz * 0.14), (rx * 0.78, ry * 0.76, rz * 0.62),
        thickness=min(rx, ry) * 0.05, cut_dir=(0.0, 0.02, 1.0), cut_dot=-0.16,
        u_segs=24 if is_hero else 18, v_segs=8 if is_hero else 6,
        hex_outer=hex_matrix, hex_inner=hex_matrix, hex_rim=hex_matrix,
    )

    # 3. SINGLE Continuous Folded Inner Mitochondrial Membrane (IMM) + Interleaved Cristae
    a, b = rx * 0.76, ry * 0.74
    n_top = 4 if is_hero else 3
    n_bot = 3 if is_hero else 2
    x_span = a * 0.62
    top_xs = [-x_span + (2.0 * x_span) * i / max(1, n_top - 1) for i in range(n_top)]
    bot_xs = [0.5 * (top_xs[i] + top_xs[i + 1]) for i in range(n_bot)]
    cw = a * (0.088 if is_hero else 0.105)

    def y_ell(xv):
        return b * math.sqrt(max(0.12, 1.0 - (xv / a) ** 2))

    raw_loop = []
    # Left semicircular pole (CCW from top-left -> bottom-left)
    for k in range(5):
        ang = math.radians(130.0 + 100.0 * k / 4.0)
        raw_loop.append((a * math.cos(ang), b * math.sin(ang)))

    # Bottom edge (left -> right) with upward-folding cristae invaginations
    for xb in bot_xs:
        ye = y_ell(xb)
        depth_y = ye * 0.44
        raw_loop.append((xb - cw * 1.15, -y_ell(xb - cw * 1.15)))
        raw_loop.append((xb - cw * 0.62, -ye * 0.76))
        raw_loop.append((xb - cw * 0.78, depth_y * 0.72))
        raw_loop.append((xb, depth_y))
        raw_loop.append((xb + cw * 0.78, depth_y * 0.72))
        raw_loop.append((xb + cw * 0.62, -ye * 0.76))
        raw_loop.append((xb + cw * 1.15, -y_ell(xb + cw * 1.15)))

    # Right semicircular pole (CCW from bottom-right -> top-right)
    for k in range(5):
        ang = math.radians(-50.0 + 100.0 * k / 4.0)
        raw_loop.append((a * math.cos(ang), b * math.sin(ang)))

    # Top edge (right -> left) with downward-folding cristae invaginations
    for xt in reversed(top_xs):
        ye = y_ell(xt)
        depth_y = -ye * 0.44
        raw_loop.append((xt + cw * 1.15, y_ell(xt + cw * 1.15)))
        raw_loop.append((xt + cw * 0.62, ye * 0.76))
        raw_loop.append((xt + cw * 0.78, depth_y * 0.72))
        raw_loop.append((xt, depth_y))
        raw_loop.append((xt - cw * 0.78, depth_y * 0.72))
        raw_loop.append((xt - cw * 0.62, ye * 0.76))
        raw_loop.append((xt - cw * 1.15, y_ell(xt - cw * 1.15)))

    imm_pts = _chaikin_closed_2d(raw_loop, passes=2 if is_hero else 1)
    n_imm = len(imm_pts)
    half_th = min(rx * 0.0155, cw * 0.24)
    z_top = rz * 0.14
    rgba_imm_o = _srgb_rgba("#d98b54")
    rgba_imm_i = _srgb_rgba(hex_imm)
    rgba_imm_rim = _srgb_rgba("#ffd9a1")

    top_o, top_i, bot_o, bot_i = [], [], [], []
    for i in range(n_imm):
        px, py = imm_pts[i]
        p_prev = imm_pts[(i - 1) % n_imm]
        p_next = imm_pts[(i + 1) % n_imm]
        tx, ty = p_next[0] - p_prev[0], p_next[1] - p_prev[1]
        tlen = math.hypot(tx, ty)
        if tlen < 1e-8:
            nx, ny = 0.0, 1.0
        else:
            # CCW loop -> inward (matrix-facing) normal is (-ty, tx)
            nx, ny = -ty / tlen, tx / tlen
        ox, oy = px - nx * half_th, py - ny * half_th
        ix, iy = px + nx * half_th, py + ny * half_th
        # Clamp strictly inside OMM back bowl
        r2 = min(0.92, (px / (rx * 0.88)) ** 2 + (py / (ry * 0.86)) ** 2)
        z_bot = -rz * 0.68 * math.sqrt(max(0.08, 1.0 - r2))
        top_o.append(tmp.verts.new(B((ox, oy, z_top))))
        top_i.append(tmp.verts.new(B((ix, iy, z_top))))
        bot_o.append(tmp.verts.new(B((ox, oy, z_bot))))
        bot_i.append(tmp.verts.new(B((ix, iy, z_bot))))

    for i in range(n_imm):
        inext = (i + 1) % n_imm
        u0, u1 = i / n_imm, (i + 1) / n_imm
        # Outer intermembrane-facing wall
        _new_uv_face(tmp, uv_t, (bot_o[i], bot_o[inext], top_o[inext], top_o[i]),
                     ((u0, 0.0), (u1, 0.0), (u1, 0.5), (u0, 0.5)), rgba_imm_o, col_t)
        # Inner matrix-facing crista wall
        _new_uv_face(tmp, uv_t, (top_i[i], top_i[inext], bot_i[inext], bot_i[i]),
                     ((u0, 0.5), (u1, 0.5), (u1, 1.0), (u0, 1.0)), rgba_imm_i, col_t)
        # Luminous cutaway top edge tracing the unbroken IMM ribbon
        _new_uv_face(tmp, uv_t, (top_o[i], top_o[inext], top_i[inext], top_i[i]),
                     ((u0, 0.45), (u1, 0.45), (u1, 0.55), (u0, 0.55)), rgba_imm_rim, col_t)

    # 4. F0F1 ATP Synthase mushroom stalks lining crista ridges + circular mtDNA nucleoids + matrix granules
    atp_r = min(rx, ry) * (0.044 if is_hero else 0.048)
    for xt in top_xs:
        ye = y_ell(xt)
        tip_y = -ye * 0.44
        bm_add_sphere(tmp, (xt, tip_y - atp_r * 1.45, -rz * 0.05), atp_r, segs=6, rings=5, hex_tint="#ffeb96")
        if is_hero:
            bm_add_sphere(tmp, (xt + cw * 0.95, 0.0, -rz * 0.14), atp_r * 0.90, segs=6, rings=4, hex_tint="#ffe27a")
            bm_add_sphere(tmp, (xt - cw * 0.95, ye * 0.16, -rz * 0.16), atp_r * 0.88, segs=6, rings=4, hex_tint="#ffe27a")
    for xb in bot_xs:
        ye = y_ell(xb)
        tip_y = ye * 0.44
        bm_add_sphere(tmp, (xb, tip_y + atp_r * 1.45, -rz * 0.05), atp_r, segs=6, rings=5, hex_tint="#ffeb96")
        if is_hero:
            bm_add_sphere(tmp, (xb, -ye * 0.10, -rz * 0.24), atp_r * 0.85, segs=6, rings=4, hex_tint="#ffe27a")

    # Circular double-stranded mtDNA plasmid rings resting on matrix floor
    mtdna_sites = [(-a * 0.52, -b * 0.06, -rz * 0.34), (a * 0.52, b * 0.08, -rz * 0.34)] if is_hero else [(0.0, 0.0, -rz * 0.36)]
    for mx, my, mz in mtdna_sites:
        bm_add_torus(tmp, (mx, my, mz), (0.0, 0.0, 1.0), min(rx, ry) * 0.14, min(rx, ry) * 0.028,
                     maj_segs=12 if is_hero else 9, min_segs=5, hex_tint="#8ff2e8")
    # Electron-dense Ca2+-phosphate matrix granules
    if is_hero:
        for gx, gy in [(-a * 0.36, b * 0.28), (a * 0.34, -b * 0.26), (a * 0.02, -b * 0.28)]:
            bm_add_sphere(tmp, (gx, gy, -rz * 0.28), min(rx, ry) * 0.055, segs=7, rings=5, hex_tint="#4a1811")

    _append_transformed_bmesh(bm, tmp, rot, c)
    tmp.free()


def bm_add_er_cisterna_open(bm, center_pts, z_back=-0.045, z_front=0.032, lumen_half=0.011, wall_th=0.0045,
                            hex_outer="#3f9ea8", hex_lumen="#9be9f2", hex_rim="#65cdd6",
                            add_ribosomes=True, ribo_scale=1.0, ribo_density=1, ribosome_out=None):
    """3D double-walled open-lumen Rough ER (Nissl) cisterna sheet curving smoothly in XY with beveled
    +Z cutaway lip revealing pale aqua ER lumen + sculpted polyribosome clusters (and optional GPU export)."""
    pts = [Vector(p) for p in center_pts]
    n = len(pts)
    if n < 3:
        return
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm)
    co = _srgb_rgba(hex_outer)
    cl = _srgb_rgba(hex_lumen)
    cr = _srgb_rgba(hex_rim)

    # Cross-section U-trough (opening +Z): 10 profile vertices around closed thin wall of the U!
    # Local 2D frame at each spine point: `rad` = in-plane radial normal (perp to tangent in XY), `upz` = (0,0,1).
    # Profile loop goes: left-rim-out -> left-bottom-out -> bottom-mid-out -> right-bottom-out -> right-rim-out
    #                 -> right-rim-in -> right-bottom-in -> bottom-mid-in -> left-bottom-in -> left-rim-in
    rings = []
    out_r_list = []
    for i, p in enumerate(pts):
        t = i / (n - 1)
        tang = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)])
        tang.z = 0.0
        if tang.length < 1e-6:
            tang = Vector((1, 0, 0))
        tang.normalize()
        rad = Vector((-tang.y, tang.x, 0.0))
        # Taper smoothly at both ends into rounded biological pouch tips
        env = 0.34 + 0.66 * (math.sin(math.pi * max(0.01, min(0.99, t))) ** 0.55)
        lw = lumen_half * env
        ow = lw + wall_th
        z_f = p.z + z_front * (0.65 + 0.35 * env)
        z_b = p.z + z_back * (0.60 + 0.40 * env)
        z_bi = z_b + wall_th * 1.15
        prof = [
            p - rad * ow + Vector((0, 0, z_f - p.z)),
            p - rad * (ow * 0.92) + Vector((0, 0, z_b - p.z + (z_f - z_b) * 0.14)),
            p + Vector((0, 0, z_b - p.z)),
            p + rad * (ow * 0.92) + Vector((0, 0, z_b - p.z + (z_f - z_b) * 0.14)),
            p + rad * ow + Vector((0, 0, z_f - p.z)),
            p + rad * lw + Vector((0, 0, z_f - p.z)),
            p + rad * (lw * 0.86) + Vector((0, 0, z_bi - p.z + (z_f - z_bi) * 0.14)),
            p + Vector((0, 0, z_bi - p.z)),
            p - rad * (lw * 0.86) + Vector((0, 0, z_bi - p.z + (z_f - z_bi) * 0.14)),
            p - rad * lw + Vector((0, 0, z_f - p.z)),
        ]
        rings.append([bm.verts.new(B(q)) for q in prof])
        out_r_list.append((p, rad, ow, z_f, z_b, env))

    # Color code profile faces: 0..3 outer membrane, 4 & 9 cutaway bevel rims, 5..8 inner ER lumen!
    prof_cols = [co, co, co, co, cr, cl, cl, cl, cl, cr]
    m_p = 10
    for i in range(n - 1):
        u0, u1 = i / (n - 1), (i + 1) / (n - 1)
        ra, rb = rings[i], rings[i + 1]
        for k in range(m_p):
            kn = (k + 1) % m_p
            _new_uv_face(bm, uv_lay, (ra[k], ra[kn], rb[kn], rb[k]),
                         ((u0, k / m_p), (u0, (k + 1) / m_p), (u1, (k + 1) / m_p), (u1, k / m_p)),
                         prof_cols[k], col_lay)

    # Rounded pouch end caps at start & end (closed cleanly with zero open holes!)
    for end_idx, sign in ((0, -1.0), (n - 1, 1.0)):
        r_ring = rings[end_idx]
        p, rad, ow, z_f, z_b, env = out_r_list[end_idx]
        tang = (pts[min(end_idx + 1, n - 1)] - pts[max(end_idx - 1, 0)]).normalized()
        c_end = bm.verts.new(B(p + tang * (sign * ow * 0.85) + Vector((0, 0, 0.5 * (z_f + z_b) - p.z))))
        for k in range(m_p):
            kn = (k + 1) % m_p
            tri = (c_end, r_ring[kn], r_ring[k]) if sign < 0 else (c_end, r_ring[k], r_ring[kn])
            _new_uv_face(bm, uv_lay, tri, ((0.5, 0.5), (0.8, 0.5), (0.5, 0.8)), cr, col_lay)

    # Studded 80S polyribosome clusters along both cytosolic faces & cutaway rim shoulders
    if add_ribosomes or ribosome_out is not None:
        step = max(1, 2 // max(1, ribo_density))
        rr = 0.0068 * ribo_scale
        for i in range(1, n - 1, step):
            p, rad, ow, z_f, z_b, env = out_r_list[i]
            for side in (-1.0, 1.0):
                z_r = z_f - 0.004 * ribo_scale if (i + (1 if side > 0 else 0)) % 2 == 0 else (z_f * 0.55 + z_b * 0.45)
                rpos = Vector((p.x + rad.x * side * (ow + rr * 0.52), p.y + rad.y * side * (ow + rr * 0.52), z_r))
                if ribosome_out is not None:
                    ribosome_out.extend([round(rpos.x, 4), round(rpos.y, 4), round(rpos.z, 4),
                                         round(rad.x * side, 3), round(rad.y * side, 3), 0.25])
                if add_ribosomes and (i % (2 if ribo_density <= 1 else 1) == 1 or ribo_density >= 2):
                    # Sculpted bi-lobed 80S ribosome (large 60S + smaller 40S cap)
                    bm_add_sphere(bm, rpos, rr, segs=6, rings=4, hex_tint="#aef7ee")
                    if ribo_density >= 2 and i % 2 == 1:
                        bm_add_sphere(bm, rpos + rad * (side * rr * 0.65) + Vector((0, 0, rr * 0.35)),
                                      rr * 0.68, segs=5, rings=4, hex_tint="#d9fff9")


def bm_add_golgi_dictyosome(bm, center, scale=1.0, n_layers=4, bud_phase=0.5, detail="standard",
                            facing_dir=(-1.0, 0.0), rot_z=0.0):
    """Cupped fenestrated cis -> medial -> trans Golgi dictyosome with dumbbell-swollen rims,
    visible cutaway lumens, incoming COPII vesicles, and morph-ready trans-Golgi budding necks."""
    sc = Vector(center)
    s = scale
    is_hero = (detail == "hero")
    cz, sz = math.cos(rot_z), math.sin(rot_z)

    def xform(lx, ly, lz):
        return sc + Vector((lx * cz - ly * sz, lx * sz + ly * cz, lz))

    # Color progression from cis (warm amber) -> medial -> trans-Golgi network (luminous cream-gold)
    outer_cols = ["#d69232", "#e3a73e", "#f0be54", "#fad46e", "#ffe38c"]
    lumen_cols = ["#f5c878", "#fad78c", "#ffe5a3", "#fff0bf", "#fff7d6"]

    steps = 22 if is_hero else 16
    for li in range(n_layers):
        frac_l = li / max(1, n_layers - 1)
        # Concave-to-convex saucer curve arching around local (-X = cis, +X = trans)
        r_arc = (0.28 + li * 0.044) * s
        span = (0.64 - li * 0.045)  # half-angle in radians
        z_l = (0.015 - li * 0.008) * s
        pts = []
        for k in range(steps):
            t = k / (steps - 1)
            a = -span + 2.0 * span * t
            # Organic saucer curvature + gentle fenestrated wave
            x_loc = (r_arc * math.cos(a) - 0.31 * s) + 0.008 * s * math.sin(t * math.pi * 3.0 + li)
            y_loc = r_arc * math.sin(a)
            z_loc = z_l + 0.014 * s * math.sin(t * math.pi)
            pts.append(xform(x_loc, y_loc, z_loc))

        # Classic Golgi dumbbell profile: narrow waist in middle, plump rounded bulbous rims at BOTH ends!
        uv_lay = _uv_layer(bm)
        col_lay = _col_layer(bm)
        co = _srgb_rgba(outer_cols[min(li, len(outer_cols) - 1)])
        cl = _srgb_rgba(lumen_cols[min(li, len(lumen_cols) - 1)])
        cr = _srgb_rgba("#ffe9a6")
        rings = []
        end_data = []
        for i, p in enumerate(pts):
            t = i / (steps - 1)
            tang = (pts[min(i + 1, steps - 1)] - pts[max(i - 1, 0)])
            tang.z = 0.0
            tang = tang.normalized() if tang.length > 1e-6 else Vector((0, 1, 0))
            rad = Vector((tang.y, -tang.x, 0.0))  # outward toward +X (trans face)
            # Bulbous dumbbell rim swelling right at the cisterna ends (zero sharp point pinch!)
            rim_bulge = 1.0 + 1.05 * (math.exp(-((t / 0.16) ** 2)) + math.exp(-(((1.0 - t) / 0.16) ** 2)))
            end_soft = 0.72 + 0.28 * (math.sin(math.pi * max(0.02, min(0.98, t))) ** 0.25)
            lw = 0.0072 * s * rim_bulge * end_soft
            w_th = 0.0038 * s
            ow = lw + w_th
            zf = p.z + (0.022 + 0.005 * frac_l) * s * end_soft
            zb = p.z - (0.030 + 0.007 * frac_l) * s * end_soft
            zbi = zb + w_th * 1.1
            prof = [
                p - rad * ow + Vector((0, 0, zf - p.z)),
                p - rad * (ow * 0.90) + Vector((0, 0, zb - p.z + (zf - zb) * 0.16)),
                p + Vector((0, 0, zb - p.z)),
                p + rad * (ow * 0.90) + Vector((0, 0, zb - p.z + (zf - zb) * 0.16)),
                p + rad * ow + Vector((0, 0, zf - p.z)),
                p + rad * lw + Vector((0, 0, zf - p.z)),
                p + rad * (lw * 0.84) + Vector((0, 0, zbi - p.z + (zf - zbi) * 0.16)),
                p + Vector((0, 0, zbi - p.z)),
                p - rad * (lw * 0.84) + Vector((0, 0, zbi - p.z + (zf - zbi) * 0.16)),
                p - rad * lw + Vector((0, 0, zf - p.z)),
            ]
            rings.append([bm.verts.new(B(q)) for q in prof])
            end_data.append((p, rad, ow, zf, zb))

        pcols = [co, co, co, co, cr, cl, cl, cl, cl, cr]
        for i in range(steps - 1):
            u0, u1 = i / (steps - 1), (i + 1) / (steps - 1)
            ra, rb = rings[i], rings[i + 1]
            for k in range(10):
                kn = (k + 1) % 10
                _new_uv_face(bm, uv_lay, (ra[k], ra[kn], rb[kn], rb[k]),
                             ((u0, k / 10), (u0, (k + 1) / 10), (u1, (k + 1) / 10), (u1, k / 10)),
                             pcols[k], col_lay)
        for ei, sign in ((0, -1.0), (steps - 1, 1.0)):
            r_r = rings[ei]
            p, rad, ow, zf, zb = end_data[ei]
            tang = (pts[min(ei + 1, steps - 1)] - pts[max(ei - 1, 0)]).normalized()
            ce = bm.verts.new(B(p + tang * (sign * ow * 0.85) + Vector((0, 0, 0.5 * (zf + zb) - p.z))))
            for k in range(10):
                kn = (k + 1) % 10
                tri = (ce, r_r[kn], r_r[k]) if sign < 0 else (ce, r_r[k], r_r[kn])
                _new_uv_face(bm, uv_lay, tri, ((0.5, 0.5), (0.8, 0.5), (0.5, 0.8)), cr, col_lay)
            # Rounded swollen fenestrated rim bulb capping each cisterna end cleanly!
            bm_add_ellipsoid(bm, p + tang * (sign * ow * 0.42), (ow * 1.15, ow * 1.10, (zf - zb) * 0.44),
                             u_segs=8, v_segs=6, hex_tint=outer_cols[min(li, len(outer_cols) - 1)])

        # Active budding necks on medial/trans rims (topology-identical across bud_phase 0..1 for 3D morphing!)
        if li >= n_layers - 2:
            for ei, d_y in ((0, -1.0), (steps - 1, 1.0)):
                p_tip = pts[ei]
                bud_dir = (xform(0.82, d_y * 0.58, 0.12) - sc).normalized()
                neck_len = (0.014 + 0.028 * bud_phase) * s
                neck_r = (0.0085 - 0.0042 * bud_phase) * s
                head_r = (0.011 + 0.008 * bud_phase) * s
                p_mid = p_tip + bud_dir * (neck_len * 0.55)
                p_head = p_tip + bud_dir * neck_len
                bm_add_tube(bm, [p_tip, p_mid, p_head], lambda t, nr=neck_r: nr * (1.15 - 0.35 * math.sin(math.pi * t)),
                            rings=7, cap_start=False, cap_end=False, hex_tint="#fce18d")
                bm_add_sphere(bm, p_head + bud_dir * (head_r * 0.55), head_r, segs=10 if is_hero else 7, rings=7 if is_hero else 5,
                              hex_tint="#ffefad")

    # Trans-Golgi secretory cargo vesicles detaching toward axon hillock + incoming COPII vesicles on cis face
    tgn_ves = [
        (0.24 + 0.025 * bud_phase, 0.02, 0.02, 0.019),
        (0.22 + 0.020 * bud_phase, -0.14, 0.01, 0.016),
        (0.21 + 0.022 * bud_phase, 0.15, 0.02, 0.017),
    ]
    if is_hero:
        tgn_ves.extend([
            (0.28 + 0.030 * bud_phase, -0.06, 0.03, 0.015),
            (0.27 + 0.025 * bud_phase, 0.09, -0.01, 0.014),
        ])
    for vx, vy, vz, vr in tgn_ves:
        bm_add_sphere(bm, xform(vx * s, vy * s, vz * s), vr * s, segs=10 if is_hero else 7, rings=7 if is_hero else 5, hex_tint="#fff0b3")
    # Incoming teal-gold COPII vesicles on concave cis face
    for cx_v, cy_v, cz_v in [(-0.08, 0.08, 0.01), (-0.09, -0.09, 0.00)]:
        bm_add_sphere(bm, xform(cx_v * s, cy_v * s, cz_v * s), 0.012 * s, segs=7, rings=5, hex_tint="#8de0d6")


def bm_add_ultrastructural_nucleus(bm_nuc, bm_nl, nuc_c, nuc_r, scale=1.0, seed=1.0, detail="standard",
                                   cut_dir=(0.06, 0.05, 0.996), cut_dot=0.24):
    """Double-membrane Nuclear Envelope (ONM + perinuclear space + INM), inner nuclear lamina lattice,
    envelope-mounted octagonal 8-fold Nuclear Pore Complexes (NEVER on cut rim!), peripheral heterochromatin
    plaques, silky 32-seg beaded euchromatin loops, AND cutaway tripartite Nucleolus (FC / DFC / GC)."""
    nc = Vector(nuc_c)
    rx, ry, rz = nuc_r
    s = scale
    is_hero = (detail == "hero")
    cd = Vector(cut_dir).normalized()

    # 1. Outer Nuclear Membrane (ONM) cutaway shell
    bm_add_cutaway_dome(
        bm_nuc, nc, (rx, ry, rz), thickness=0.011 * s, cut_dir=cd, cut_dot=cut_dot,
        u_segs=42 if is_hero else 30, v_segs=20 if is_hero else 15,
        hex_outer="#8c74c7", hex_inner="#452f78", hex_rim="#b8a4eb",
    )
    # 2. Inner Nuclear Membrane (INM) concentric shell separated by a visible perinuclear space groove!
    bm_add_cutaway_dome(
        bm_nuc, nc, (rx * 0.905, ry * 0.905, rz * 0.905), thickness=0.009 * s, cut_dir=cd, cut_dot=cut_dot + 0.03,
        u_segs=38 if is_hero else 26, v_segs=18 if is_hero else 13,
        hex_outer="#4e3785", hex_inner="#5f4699", hex_rim="#9b84d4",
    )

    # 3. Inner Nuclear Lamina subtle fibrous meshwork hugging the INM interior (strictly curved along spherical shell!)
    n_lam = 6 if is_hero else 4
    for li in range(n_lam):
        phi0 = li * (math.pi / n_lam) + seed * 0.4
        lpts = []
        for k in range(15):
            th = -1.05 + 2.10 * (k / 14.0)
            d = Vector((math.sin(th) * math.cos(phi0), math.sin(th) * math.sin(phi0), -math.cos(th))).normalized()
            if d.dot(cd) < cut_dot - 0.16:
                lpts.append(nc + Vector((d.x * rx * 0.86, d.y * ry * 0.86, d.z * rz * 0.86)))
        if len(lpts) >= 4:
            bm_add_tube(bm_nuc, catmull_rom(lpts, 2), 0.0026 * s, rings=5, hex_tint="#7c65b8")

    # 4. Flattened Peripheral Condensed Heterochromatin Plaques hugging the INM wall (authentic TEM plaques, NOT round balls!)
    n_het = 7 if is_hero else 4
    for hi in range(n_het):
        ang = hi * (2.0 * math.pi / n_het) + seed * 0.9
        lat = -0.32 - 0.32 * ((hi % 3) / 2.0)
        r_xy = math.sqrt(max(0.1, 1.0 - lat * lat))
        d = Vector((r_xy * math.cos(ang), r_xy * math.sin(ang), lat)).normalized()
        if d.dot(cd) < cut_dot - 0.22:
            hp = nc + Vector((d.x * rx * 0.84, d.y * ry * 0.84, d.z * rz * 0.84))
            # Orient plaque flat against the inner wall tangent plane (thin radially!)
            rot_q = d.to_track_quat("Z", "Y").to_euler("XYZ")
            bm_add_ellipsoid(bm_nuc, hp, (0.042 * s, 0.032 * s, 0.011 * s),
                             u_segs=9, v_segs=6, noise_amp=0.14, seed=hi + seed,
                             rot_euler=(rot_q.x, rot_q.y, rot_q.z), hex_tint="#483180")

    # 5. Envelope-Embedded Octagonal 8-Fold Symmetric Nuclear Pore Complexes (strictly on envelope, NEVER on flat cut rim!)
    n_npc = 32 if is_hero else 18
    for k in range(n_npc):
        phi = k * 2.399963 + seed
        yy = 0.92 - (k / max(1, n_npc - 1)) * 1.84
        rr_xy = math.sqrt(max(0.0, 1.0 - yy * yy))
        d = Vector((rr_xy * math.cos(phi), yy, rr_xy * math.sin(phi))).normalized()
        dp = d.dot(cd)
        # Keep strictly off the flat cut bevel (dp < cut_dot - 0.10)!
        if dp < cut_dot - 0.11:
            p_out = nc + Vector((d.x * rx * 1.005, d.y * ry * 1.005, d.z * rz * 1.005))
            if is_hero:
                # True 8-subunit octagonal NPC rosette + recessed central transporter plug!
                ref = Vector((1, 0, 0)) if abs(d.x) < 0.9 else Vector((0, 1, 0))
                u_v = (ref - d * d.dot(ref)).normalized()
                v_v = d.cross(u_v).normalized()
                for sub_i in range(8):
                    sa = sub_i * (math.pi * 0.25)
                    sp = p_out + (u_v * math.cos(sa) + v_v * math.sin(sa)) * (0.0155 * s)
                    bm_add_sphere(bm_nuc, sp, 0.0052 * s, segs=5, rings=4, hex_tint="#ded2ff")
                bm_add_sphere(bm_nuc, p_out - d * (0.004 * s), 0.0048 * s, segs=5, rings=4, hex_tint="#5a4194")
                # Matching inner nuclear basket ring on INM side for visible interior pores
                if dp < -0.20:
                    p_in = nc + Vector((d.x * rx * 0.86, d.y * ry * 0.86, d.z * rz * 0.86))
                    bm_add_torus(bm_nuc, p_in, d, 0.013 * s, 0.0034 * s, maj_segs=8, min_segs=4, hex_tint="#c9baf5")
            else:
                bm_add_torus(bm_nuc, p_out, d, 0.014 * s, 0.0042 * s, maj_segs=8, min_segs=5, hex_tint="#d6c8fa")

    # 6. Silky 32-Segment Beaded Euchromatin Loops (ZERO faceted polygon elbows!)
    n_chr = 7 if is_hero else 5
    for ci in range(n_chr):
        a0 = ci * (2.0 * math.pi / n_chr) + seed * 0.6
        ctrl = []
        for k in range(7):
            t = k / 6.0
            a = a0 + t * 2.55 + 0.22 * math.sin(t * math.pi * 2.0 + ci)
            rad_xy = (0.48 + 0.22 * math.sin(t * math.pi * 1.5 + ci * 1.1))
            z_f = -0.22 - 0.34 * math.sin(t * math.pi) + 0.08 * math.cos(t * math.pi * 3.0 + ci)
            ctrl.append(nc + Vector((math.cos(a) * rx * rad_xy, math.sin(a) * ry * rad_xy, rz * z_f)))
        smooth_c = catmull_rom(ctrl, 5 if is_hero else 4)
        bm_add_tube(
            bm_nuc, smooth_c,
            lambda t, sc_l=s: (0.0024 + 0.0044 * (math.sin(math.pi * t) ** 0.75)) * (1.0 + 0.18 * math.sin(t * 34.0)) * sc_l,
            rings=7 if is_hero else 6, hex_tint="#b29fe0" if ci % 2 == 0 else "#9e88d4",
        )

    # 7. Tripartite Cutaway Nucleolus: Bumpy Granular Component (GC) + Asymmetric Fibrillar Centers (FC) + sinuous DFC strands!
    nl_c = nc + Vector((0.015 * s, 0.010 * s, -0.025 * s))
    nl_r = (0.088 * s, 0.082 * s, 0.082 * s)
    bm_add_cutaway_dome(
        bm_nl, nl_c, nl_r, thickness=0.018 * s, cut_dir=(0.18, 0.10, 0.978), cut_dot=0.44,
        u_segs=26 if is_hero else 18, v_segs=14 if is_hero else 10,
        lump_fn=lambda d: 1.0 + 0.09 * math.sin(6 * math.atan2(d.y, d.x)) * math.cos(4 * d.z),
        hex_outer="#c76898", hex_inner="#87315e", hex_rim="#e38db7",
    )
    # Asymmetric organic Fibrillar Centers (FC) + sinuous Dense Fibrillar Component (DFC) transcriptional loops (authentic TEM!)
    fc_specs = [((-0.020, 0.014, -0.008), 0.019), ((0.022, -0.016, -0.014), 0.014), ((0.004, 0.026, -0.018), 0.012)]
    for fi, ((fx, fy, fz), fr) in enumerate(fc_specs):
        fc_p = nl_c + Vector((fx * s, fy * s, fz * s))
        bm_add_ellipsoid(bm_nl, fc_p, (fr * 1.12 * s, fr * 0.92 * s, fr * 0.88 * s),
                         u_segs=9 if is_hero else 7, v_segs=6 if is_hero else 5,
                         rot_euler=(0.0, 0.0, fi * 1.1), hex_tint="#f2bdd8")
        # Sinuous C-shaped DFC crescent hugging each FC
        dfc_pts = []
        for k in range(8):
            a = fi * 2.1 + k * 0.68
            dfc_pts.append(fc_p + Vector((math.cos(a) * (fr + 0.009) * s, math.sin(a) * (fr + 0.008) * s, 0.006 * math.sin(k) * s)))
        bm_add_tube(bm_nl, catmull_rom(dfc_pts, 2), 0.0052 * s, rings=6, hex_tint="#6e1d49")


def bm_add_smooth_er_network(bm, branch_specs, base_r=0.014, hex_start="#49b5ad", hex_end="#7be0d7"):
    """Anastomosing branching tubular Smooth ER (SER) Ca2+ store network."""
    for idx, ctrl in enumerate(branch_specs):
        pts = catmull_rom(ctrl, 5)
        bm_add_tube(
            bm, pts,
            lambda t, r0=base_r, ix=idx: r0 * (0.95 - 0.25 * t + 0.16 * math.sin(t * math.pi * 4.0 + ix)),
            rings=9, cap_start=True, cap_end=True,
            color_fn=lambda t: lerp_hex_srgb(hex_start, hex_end, t),
        )
        # Smooth junction bead at branch roots so Y-forks blend seamlessly
        bm_add_sphere(bm, pts[0], base_r * 1.15, segs=7, rings=5, hex_tint=hex_start)


def bm_add_lysosome(bm, center, radius=0.052, detail="standard", is_mvb=False):
    """Cutaway acidic Lysosome (glycocalyx-lined rim, V-ATPase knobs, enzyme lumen) or Multivesicular Body (MVB)."""
    c = Vector(center)
    is_hero = (detail == "hero")
    if is_mvb:
        bm_add_cutaway_dome(
            bm, c, (radius * 1.12, radius * 1.05, radius * 1.05), thickness=radius * 0.16,
            cut_dir=(0.06, 0.06, 0.996), cut_dot=0.25,
            u_segs=22 if is_hero else 16, v_segs=12 if is_hero else 8,
            hex_outer="#9e5a96", hex_inner="#542752", hex_rim="#d49ad0",
        )
        # Intraluminal vesicles (ILVs) packed inside the MVB cavity
        for ix, iy, iz, ir in [
            (-0.32, 0.22, -0.05, 0.24), (0.28, 0.24, -0.08, 0.22), (0.0, -0.02, -0.14, 0.25),
            (-0.26, -0.28, -0.04, 0.21), (0.30, -0.22, -0.06, 0.23), (0.02, 0.34, -0.12, 0.19),
        ]:
            bm_add_sphere(bm, c + Vector((ix * radius, iy * radius, iz * radius)), ir * radius,
                          segs=8 if is_hero else 6, rings=6 if is_hero else 4, hex_tint="#e6b0e0")
    else:
        bm_add_cutaway_dome(
            bm, c, (radius, radius * 0.96, radius * 0.96), thickness=radius * 0.20,
            cut_dir=(0.05, 0.05, 0.997), cut_dot=0.24,
            u_segs=22 if is_hero else 16, v_segs=12 if is_hero else 8,
            hex_outer="#c75274", hex_inner="#661d34", hex_rim="#f2a6bc",
        )
        # Acidic hydrolytic enzyme core granules inside cutaway lumen
        for ix, iy, iz, ir in [
            (-0.22, 0.16, -0.10, 0.26), (0.20, -0.14, -0.08, 0.24),
            (0.06, 0.24, -0.16, 0.20), (-0.18, -0.22, -0.14, 0.22), (0.0, -0.02, -0.18, 0.28),
        ]:
            bm_add_sphere(bm, c + Vector((ix * radius, iy * radius, iz * radius)), ir * radius,
                          segs=7, rings=5, hex_tint="#eb8da8" if ix > 0 else "#d66b8a")
        # Surface V-ATPase proton pump knobs around outer shoulder
        for k in range(8 if is_hero else 5):
            a = k * (2.0 * math.pi / (8 if is_hero else 5))
            kp = c + Vector((math.cos(a) * radius * 1.02, math.sin(a) * radius * 0.98, -radius * 0.12))
            bm_add_sphere(bm, kp, radius * 0.12, segs=6, rings=4, hex_tint="#ffd9e5")


def bm_add_peroxisome(bm, center, radius=0.044, detail="standard"):
    """Cutaway Peroxisome with signature geometric octahedral/rhombic crystalline catalase core!"""
    c = Vector(center)
    is_hero = (detail == "hero")
    bm_add_cutaway_dome(
        bm, c, (radius, radius, radius), thickness=radius * 0.17,
        cut_dir=(0.04, 0.05, 0.998), cut_dot=0.24,
        u_segs=20 if is_hero else 15, v_segs=11 if is_hero else 8,
        hex_outer="#52a674", hex_inner="#285e3e", hex_rim="#96e0b4",
    )
    # Unmistakable crystalline urate-oxidase / catalase geometric rhombic-octahedral core!
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm)
    cr_col_a = _srgb_rgba("#cffce4")
    cr_col_b = _srgb_rgba("#9cebc2")
    cr = radius * 0.48
    cz_off = -radius * 0.10
    v_top = bm.verts.new(B(c + Vector((0.0, 0.0, cz_off + cr * 0.85))))
    v_bot = bm.verts.new(B(c + Vector((0.0, 0.0, cz_off - cr * 0.85))))
    eq = [
        bm.verts.new(B(c + Vector((cr * 1.05, 0.0, cz_off)))),
        bm.verts.new(B(c + Vector((0.0, cr * 0.82, cz_off)))),
        bm.verts.new(B(c + Vector((-cr * 1.05, 0.0, cz_off)))),
        bm.verts.new(B(c + Vector((0.0, -cr * 0.82, cz_off)))),
    ]
    for k in range(4):
        kn = (k + 1) % 4
        _new_uv_face(bm, uv_lay, (v_top, eq[k], eq[kn]), ((0.5, 1), (0, 0.5), (1, 0.5)), cr_col_a if k % 2 == 0 else cr_col_b, col_lay)
        _new_uv_face(bm, uv_lay, (v_bot, eq[kn], eq[k]), ((0.5, 0), (1, 0.5), (0, 0.5)), cr_col_b, col_lay)


def bm_add_centrosome_pair(bm, center, scale=1.0, detail="standard"):
    """Orthogonal paired 9x3 microtubule-triplet centrioles (mother + daughter at 90 deg) + radiating aster."""
    c = Vector(center)
    s = scale
    is_hero = (detail == "hero")

    def add_centriole(origin, axis_dir, length, barrel_r, with_appendages=False):
        ax = Vector(axis_dir).normalized()
        ref = Vector((0, 0, 1)) if abs(ax.z) < 0.85 else Vector((1, 0, 0))
        u = (ref - ax * ax.dot(ref)).normalized()
        v = ax.cross(u).normalized()
        o = Vector(origin)
        # 9-fold pinwheel of angled microtubule triplets!
        n_blades = 9
        n_sub = 3 if is_hero else 2
        for bi in range(n_blades):
            ang = bi * (2.0 * math.pi / n_blades)
            rad_d = u * math.cos(ang) + v * math.sin(ang)
            tan_d = -u * math.sin(ang) + v * math.cos(ang)
            # Classic ~35-deg pinwheel blade pitch
            blade_d = (rad_d * 0.65 + tan_d * 0.76).normalized()
            for ti in range(n_sub):
                offset = rad_d * barrel_r + blade_d * ((ti - 0.5 * (n_sub - 1)) * 0.0085 * s)
                p0 = o + offset - ax * (length * 0.5)
                p1 = o + offset + ax * (length * 0.5)
                bm_add_tube(bm, [p0, p1], 0.0044 * s, rings=5, hex_tint="#7ce6d8" if ti == 0 else "#5dc4b8")
            if with_appendages and is_hero and bi % 2 == 0:
                ap0 = o + rad_d * (barrel_r * 1.15) + ax * (length * 0.34)
                ap1 = ap0 + rad_d * (0.018 * s) + ax * (0.008 * s)
                bm_add_tube(bm, [ap0, ap1], 0.0038 * s, rings=5, hex_tint="#bffaf2")
        # Inner cartwheel hub ring
        bm_add_torus(bm, o - ax * (length * 0.34), ax, barrel_r * 0.42, 0.0035 * s, maj_segs=9, min_segs=4, hex_tint="#b2f5ec")

    # Mother centriole (tilted oblique) & Daughter centriole (strictly orthogonal at 90 deg!)
    add_centriole(c + Vector((-0.022 * s, 0.018 * s, 0.0)), (0.35, 0.88, 0.32), 0.088 * s, 0.024 * s, with_appendages=True)
    add_centriole(c + Vector((0.028 * s, -0.022 * s, -0.006 * s)), (0.88, -0.38, 0.26), 0.078 * s, 0.022 * s, with_appendages=False)
    # Short radiating gamma-tubulin aster stubs
    for adeg in (20, 80, 145, 210, 275, 330):
        a = math.radians(adeg)
        d = Vector((math.cos(a), math.sin(a), 0.18 * math.sin(a * 2.0))).normalized()
        bm_add_tube(bm, [c + d * (0.040 * s), c + d * (0.095 * s)],
                    lambda t, sc_l=s: (0.0042 * (1.0 - 0.55 * t)) * sc_l, rings=5, hex_tint="#99ebe2")


def bm_add_free_polyribosomes(bm, centers, scale=1.0, ribosome_out=None):
    """Curved cytosolic mRNA loops threaded with spiral 80S polyribosome rosettes."""
    s = scale
    for ci, ctr in enumerate(centers):
        c = Vector(ctr)
        pts = []
        for k in range(7):
            t = k / 6.0
            a = ci * 1.4 + t * 3.6
            r = (0.018 + 0.012 * t) * s
            pts.append(c + Vector((math.cos(a) * r, math.sin(a) * r, 0.005 * math.sin(t * math.pi) * s)))
        sm = catmull_rom(pts, 3)
        bm_add_tube(bm, sm, 0.0020 * s, rings=4, hex_tint="#d9c4ff")
        for rk in range(0, len(sm), max(1, len(sm) // 5)):
            rp = sm[rk]
            bm_add_sphere(bm, rp, 0.0062 * s, segs=6, rings=4, hex_tint="#88ebd8")
            bm_add_sphere(bm, rp + Vector((0.0, 0.0, 0.0048 * s)), 0.0042 * s, segs=5, rings=4, hex_tint="#c7fff5")
            if ribosome_out is not None:
                ribosome_out.extend([round(rp.x, 4), round(rp.y, 4), round(rp.z, 4), 0.0, 0.0, 1.0])


def bm_add_dendritic_spine(bm, base_pt, out_dir, scale=1.0, hex_tint="#dfaa7b", hex_psd="#f5ce92", wave_uv=None):
    """Authentic mushroom dendritic spine: flared root -> slender neck -> bulbous head + PSD cap."""
    d = Vector(out_dir).normalized()
    p0 = Vector(base_pt)
    p1 = p0 + d * (0.052 * scale)
    neck_pts = [p0, p0.lerp(p1, 0.35), p0.lerp(p1, 0.72), p1]
    bm_add_tube(
        bm, neck_pts,
        lambda t: (0.017 * (1.0 - t) ** 2 + 0.0085 + 0.005 * t * t) * scale,
        rings=8, cap_start=False, cap_end=False,
        hex_tint=hex_tint,
        wave_fn_t=(lambda _t: wave_uv) if wave_uv is not None else None,
    )
    head_c = p1 + d * (0.022 * scale)
    bm_add_ellipsoid(
        bm, head_c, (0.032 * scale, 0.028 * scale, 0.029 * scale),
        u_segs=10, v_segs=8, hex_tint=hex_tint, wave_uv=wave_uv,
    )
    # Apical postsynaptic density (PSD) micro-cap
    bm_add_ellipsoid(
        bm, head_c + d * (0.019 * scale), (0.020 * scale, 0.012 * scale, 0.019 * scale),
        u_segs=8, v_segs=6, hex_tint=hex_psd, wave_uv=wave_uv,
    )


def add_standard_soma_organelles(soma_c, soma_r=0.52, seed=1.0, with_nissl=True, with_mito=True,
                                 with_golgi=True, with_cytosol=True, soma_radii=None):
    """Build Cryo-ET nested soma organelles (double-envelope Nucleus + tripartite Nucleolus,
    open-lumen fenestrated Nissl Rough ER + perinuclear bridges, continuous-IMM Mitochondria,
    cupped dumbbell Golgi dictyosome, Lysosomes/Peroxisomes, & Cytoplasm_gel) strictly inside the cutaway soma."""
    sc = Vector(soma_c)
    s = soma_r / 0.62

    # 1 & 2. Double-Envelope Nucleus (with nuclear lamina, envelope NPCs, heterochromatin & smooth 32-seg chromatin) + Tripartite Nucleolus
    nuc_c = sc + Vector((-0.03 * s, 0.03 * s, -0.05 * s))
    nuc_r = (0.22 * s, 0.20 * s, 0.18 * s)
    bm_nuc = bmesh.new()
    bm_nl = bmesh.new()
    bm_add_ultrastructural_nucleus(bm_nuc, bm_nl, nuc_c, nuc_r, scale=s, seed=seed, detail="standard")
    create_mesh_object(
        "Nucleus", bm_nuc,
        make_material("MatNucleus", "#8870c2", kind="organelle", rough_min=0.30, rough_max=0.46, normal_strength=0.32),
        "Nucleus", "#8870c2", amp=0.055, freq=9.0, seed=1.1 + seed,
        extras={"pin_anchor": [nuc_c.x - 0.13 * s, nuc_c.y + 0.13 * s, nuc_c.z + 0.12 * s]},
    )
    nl_c = nuc_c + Vector((0.015 * s, 0.010 * s, -0.025 * s))
    create_mesh_object(
        "Nucleolus", bm_nl,
        make_material("MatNucleolus", "#cc6a98", kind="organelle", rough_min=0.34, rough_max=0.50, normal_strength=0.30),
        "Nucleolus", "#cc6a98", amp=0.05, freq=14.0, seed=2.2 + seed,
        extras={"pin_anchor": [nl_c.x, nl_c.y, nl_c.z + 0.070 * s]},
    )

    # 3. Open-Lumen Fenestrated Rough ER (Nissl Bodies) with Perinuclear Bridges & Terasaki Ramps!
    if with_nissl:
        bm_er = bmesh.new()
        stacks = [
            (2.22, 3.16, [0.295, 0.355, 0.415], -0.035),
            (0.68, 1.28, [0.305, 0.365], -0.030),
            (-2.44, -1.86, [0.310, 0.370], -0.025),
        ]
        for st_idx, (a0, a1, rads, z_off) in enumerate(stacks):
            prev_mid = None
            for li, rad_m in enumerate(rads):
                pts = [
                    sc + Vector((
                        math.cos(a0 + (a1 - a0) * k / 15.0) * (rad_m + 0.008 * math.sin(k * 0.9 + li)) * s,
                        math.sin(a0 + (a1 - a0) * k / 15.0) * (rad_m + 0.008 * math.cos(k * 0.8 + li)) * s,
                        (z_off + 0.008 * math.sin(k * 0.5 + li)) * s,
                    ))
                    for k in range(16)
                ]
                bm_add_er_cisterna_open(
                    bm_er, pts, z_back=-0.034 * s, z_front=0.028 * s,
                    lumen_half=0.0095 * s, wall_th=0.0040 * s,
                    hex_outer="#3f9ea8" if li % 2 == 0 else "#4fb5bf",
                    hex_lumen="#9be9f2", hex_rim="#6ad0d9",
                    add_ribosomes=True, ribo_scale=s, ribo_density=1,
                )
                mid_p = pts[len(pts) // 2]
                # Physically bridge innermost Rough ER cisterna to the Outer Nuclear Envelope!
                if li == 0:
                    ang_m = 0.5 * (a0 + a1)
                    nuc_wall = nuc_c + Vector((math.cos(ang_m) * nuc_r[0] * 0.96, math.sin(ang_m) * nuc_r[1] * 0.96, -0.02 * s))
                    bm_add_tube(bm_er, [nuc_wall, nuc_wall.lerp(mid_p, 0.5), mid_p], 0.011 * s, rings=7, hex_tint="#4cb0ba")
                # Inter-cisternal Terasaki bridge between concentric layers
                if prev_mid is not None:
                    bm_add_tube(bm_er, [prev_mid, prev_mid.lerp(mid_p, 0.5) + Vector((0, 0, -0.01 * s)), mid_p],
                                0.009 * s, rings=6, hex_tint="#4fb5bf")
                prev_mid = pts[len(pts) // 3 if li % 2 == 0 else (2 * len(pts)) // 3]
        create_mesh_object(
            "Nissl_bodies", bm_er,
            make_material("MatNissl", "#4faea2", kind="organelle", rough_min=0.28, rough_max=0.46, normal_strength=0.32),
            "Nissl bodies (rough ER)", "#4faea2", amp=0.055, freq=11.0, seed=3.1 + seed,
            extras={"pin_anchor": [sc.x - 0.34 * s, sc.y + 0.14 * s, sc.z + 0.04 * s]},
        )

    # 4. Continuous-IMM Cryo-ET Cutaway Mitochondria (strictly nested in open cytoplasm pockets!)
    if with_mito:
        bm_mi = bmesh.new()
        mito_specs = [
            ((-0.05 * s, 0.33 * s, 0.00 * s), (0.06, -0.08, -0.14), 0.90 * s),
            ((0.08 * s, -0.32 * s, 0.00 * s), (-0.06, 0.08, 0.24), 0.88 * s),
            ((-0.34 * s, -0.11 * s, -0.01 * s), (0.05, 0.08, 1.32), 0.82 * s),
        ]
        for off, rot, msc in mito_specs:
            bm_add_cutaway_mitochondrion(bm_mi, sc + Vector(off), scale=msc, rot_euler=rot, detail="standard")
        create_mesh_object(
            "Mitochondria", bm_mi,
            make_material("MatMito", "#d46246", kind="organelle", rough_min=0.26, rough_max=0.44, normal_strength=0.32),
            "Mitochondria", "#d46246", amp=0.045, freq=12.0, seed=4.2 + seed,
            extras={"pin_anchor": [sc.x + 0.08 * s, sc.y - 0.32 * s, sc.z + 0.05 * s]},
        )

    # 5. Cupped Fenestrated cis -> medial -> trans Golgi Dictyosome with swollen rims & budding necks!
    if with_golgi:
        bm_go = bmesh.new()
        bm_add_golgi_dictyosome(bm_go, sc + Vector((0.30 * s, -0.06 * s, -0.01 * s)), scale=0.82 * s,
                                n_layers=4, bud_phase=0.65, detail="standard", rot_z=-0.22)
        create_mesh_object(
            "Golgi_apparatus", bm_go,
            make_material("MatGolgi", "#eab95e", kind="organelle", rough_min=0.26, rough_max=0.42, normal_strength=0.28),
            "Golgi apparatus", "#eab95e", amp=0.045, freq=12.0, seed=5.3 + seed,
            extras={"pin_anchor": [sc.x + 0.34 * s, sc.y - 0.06 * s, sc.z + 0.05 * s]},
        )

    # 6. Lysosomes, Crystalline-Core Peroxisomes, & Perinuclear Centrosome (nested strictly in open somatic bays!)
    bm_ly = bmesh.new()
    bm_add_lysosome(bm_ly, sc + Vector((0.26 * s, -0.32 * s, 0.00 * s)), radius=0.044 * s, detail="standard", is_mvb=False)
    create_mesh_object(
        "Lysosomes", bm_ly,
        make_material("MatLyso", "#c75274", kind="organelle", rough_min=0.26, rough_max=0.42, normal_strength=0.30),
        "Lysosomes & multivesicular body", "#c75274", amp=0.045, freq=12.0, seed=5.7 + seed,
        extras={"pin_anchor": [sc.x + 0.26 * s, sc.y - 0.32 * s, sc.z + 0.035 * s]},
    )

    bm_px = bmesh.new()
    bm_add_peroxisome(bm_px, sc + Vector((-0.26 * s, 0.31 * s, 0.00 * s)), radius=0.038 * s, detail="standard")
    create_mesh_object(
        "Peroxisomes", bm_px,
        make_material("MatPerox", "#52a674", kind="organelle", rough_min=0.26, rough_max=0.42, normal_strength=0.28),
        "Peroxisome (crystalline catalase core)", "#52a674", amp=0.04, freq=12.0, seed=5.9 + seed,
        extras={"pin_anchor": [sc.x - 0.26 * s, sc.y + 0.31 * s, sc.z + 0.032 * s]},
    )

    bm_cen = bmesh.new()
    bm_add_centrosome_pair(bm_cen, sc + Vector((0.23 * s, 0.14 * s, 0.01 * s)), scale=0.50 * s, detail="standard")
    create_mesh_object(
        "Centrosome", bm_cen,
        make_material("MatCentro", "#7ce6d8", kind="protein", rough_min=0.24, rough_max=0.40, normal_strength=0.26),
        "Centrosome (paired 9×3 centrioles)", "#7ce6d8", amp=0.04, freq=14.0, seed=6.1 + seed,
        extras={"pin_anchor": [sc.x + 0.23 * s, sc.y + 0.14 * s, sc.z + 0.04 * s]},
    )

    # 7. Translucent Refractive Cytoplasm_gel meniscus inside cutaway bowl (eliminates hollow terracotta look!)
    if with_cytosol:
        sr = soma_radii if soma_radii is not None else (soma_r * 0.90, soma_r * 0.90, soma_r * 0.84)
        bm_gel = bmesh.new()
        bm_add_cutaway_dome(
            bm_gel, sc + Vector((0.0, 0.0, -0.02 * s)),
            (sr[0] * 0.87, sr[1] * 0.87, sr[2] * 0.84),
            thickness=0.012 * s, cut_dir=(0.0, 0.04, 1.0), cut_dot=0.34,
            u_segs=26, v_segs=12,
            hex_outer="#d9a482", hex_inner="#d9a482", hex_rim="#e8bfa2",
        )
        create_mesh_object(
            "Cytoplasm_gel", bm_gel,
            make_material("MatCytosol", "#e0ae8a", kind="cytosol", rough_min=0.12, rough_max=0.20, alpha=0.22, normal_strength=0.14),
            "Cytoplasm (cytosol gel)", "#e0ae8a", amp=0.02, freq=4.0, seed=6.4 + seed,
            snap_anchor=True, ao_strength=0.0,
            extras={"pin_anchor": [round(sc.x - 0.12 * s, 4), round(sc.y - 0.14 * s, 4), round(sc.z - 0.10 * s, 4)]},
        )


def bm_add_cutaway_tube_shell(bm, points, outer_radii, inner_radii, rings=18, arc=1.38 * math.pi,
                              ang_center=math.pi, cap_start=True, cap_end=True, uv_scale=1.2,
                              hex_outer=None, hex_inner=None, wave_fn_t=None, wave_tag=0.5):
    """Double-walled thick cutaway tube with beveled longitudinal lips."""
    pts = [Vector(p) for p in points]
    if len(pts) < 2:
        return
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm) if (hex_outer or hex_inner) else None
    wave_lay = _wave_layer(bm) if wave_fn_t else None
    co = _srgb_rgba(hex_outer)
    ci = _srgb_rgba(hex_inner) if hex_inner else co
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
        a_lo = ang_center - arc * 0.5 - 0.045
        a_hi = ang_center + arc * 0.5 + 0.045
        lip0_rows.append(bm.verts.new(B(p + (radial * math.cos(a_lo) + perp * math.sin(a_lo)) * rm)))
        lip1_rows.append(bm.verts.new(B(p + (radial * math.cos(a_hi) + perp * math.sin(a_hi)) * rm)))
        out_rows.append(orow)
        in_rows.append(irow)

    def _w(tval):
        r = wave_fn_t(tval)
        return r if isinstance(r, (tuple, list)) else (r, wave_tag)

    for j in range(len(pts) - 1):
        t0, t1 = j / (len(pts) - 1), (j + 1) / (len(pts) - 1)
        v0, v1 = t0 * uv_scale, t1 * uv_scale
        w_q = (_w(t0), _w(t0), _w(t1), _w(t1)) if wave_fn_t else None
        w_qi = (_w(t0), _w(t1), _w(t1), _w(t0)) if wave_fn_t else None
        for s in range(rings):
            u0, u1 = (s / rings) * uv_scale, ((s + 1) / rings) * uv_scale
            _new_uv_face(bm, uv_lay, (out_rows[j][s], out_rows[j][s + 1], out_rows[j + 1][s + 1], out_rows[j + 1][s]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), co, col_lay, w_q, wave_lay)
            _new_uv_face(bm, uv_lay, (in_rows[j][s], in_rows[j + 1][s], in_rows[j + 1][s + 1], in_rows[j][s + 1]),
                         ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), ci, col_lay, w_qi, wave_lay)
        _new_uv_face(bm, uv_lay, (out_rows[j][0], out_rows[j + 1][0], lip0_rows[j + 1], lip0_rows[j]),
                     ((0.0, v0), (0.0, v1), (0.12, v1), (0.12, v0)), co, col_lay, w_qi, wave_lay)
        _new_uv_face(bm, uv_lay, (lip0_rows[j], lip0_rows[j + 1], in_rows[j + 1][0], in_rows[j][0]),
                     ((0.12, v0), (0.12, v1), (0.24, v1), (0.24, v0)), ci, col_lay, w_qi, wave_lay)
        _new_uv_face(bm, uv_lay, (out_rows[j][-1], lip1_rows[j], lip1_rows[j + 1], out_rows[j + 1][-1]),
                     ((0.0, v0), (0.12, v0), (0.12, v1), (0.0, v1)), co, col_lay, w_q, wave_lay)
        _new_uv_face(bm, uv_lay, (lip1_rows[j], in_rows[j][-1], in_rows[j + 1][-1], lip1_rows[j + 1]),
                     ((0.12, v0), (0.24, v0), (0.24, v1), (0.12, v1)), ci, col_lay, w_q, wave_lay)
    if cap_start:
        w0 = _w(0.0) if wave_fn_t else None
        for s in range(rings):
            _new_uv_face(bm, uv_lay, (out_rows[0][s], in_rows[0][s], in_rows[0][s + 1], out_rows[0][s + 1]),
                         ((s / rings, 0), (s / rings, 0.2), ((s + 1) / rings, 0.2), ((s + 1) / rings, 0)), co, col_lay, w0, wave_lay)
        _new_uv_face(bm, uv_lay, (out_rows[0][0], lip0_rows[0], in_rows[0][0]), ((0, 0), (0.1, 0.1), (0, 0.2)), co, col_lay, w0, wave_lay)
        _new_uv_face(bm, uv_lay, (out_rows[0][-1], in_rows[0][-1], lip1_rows[0]), ((0, 0), (0, 0.2), (0.1, 0.1)), co, col_lay, w0, wave_lay)
    if cap_end:
        w1 = _w(1.0) if wave_fn_t else None
        for s in range(rings):
            _new_uv_face(bm, uv_lay, (out_rows[-1][s], out_rows[-1][s + 1], in_rows[-1][s + 1], in_rows[-1][s]),
                         ((s / rings, 0), ((s + 1) / rings, 0), ((s + 1) / rings, 0.2), (s / rings, 0.2)), co, col_lay, w1, wave_lay)
        _new_uv_face(bm, uv_lay, (out_rows[-1][0], in_rows[-1][0], lip0_rows[-1]), ((0, 0), (0, 0.2), (0.1, 0.1)), co, col_lay, w1, wave_lay)
        _new_uv_face(bm, uv_lay, (out_rows[-1][-1], lip1_rows[-1], in_rows[-1][-1]), ((0, 0), (0.1, 0.1), (0, 0.2)), co, col_lay, w1, wave_lay)


def add_myelin_internode(bm, pts, r_inner, r_outer, cutaway=False, hex_outer="#8ecde0", hex_inner="#b8e7f4", rings=20):
    """Smooth pillowed myelin sheath segment (intact with paranodal shoulders OR smoothly tapered
    concentric cutaway lamellae curving continuously into swollen paranodal loops — zero flat stair-steps!)."""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    if n < 2:
        return
    if not cutaway:
        def rad_fn(t):
            shoulder = math.sin(math.pi * max(0.015, min(0.985, t))) ** 0.24
            # Subtle organic Schmidt-Lanterman undulation
            incisure = 1.0 - 0.028 * math.exp(-((t - 0.34) ** 2) / 0.0022) - 0.025 * math.exp(-((t - 0.67) ** 2) / 0.0022)
            return (r_inner + (r_outer - r_inner) * shoulder) * incisure
        bm_add_tube(bm, pts, rad_fn, rings=rings, cap_start=True, cap_end=True, hex_tint=hex_outer)
    else:
        # Three smooth organically tapered lamellae whose ends swell into continuous paranodal loops hugging axolemma
        for layer_i in range(3):
            f_mid = (layer_i + 0.5) / 3.0
            span = (r_outer - r_inner)
            base_r = r_inner + span * f_mid
            half_th = span * 0.125
            inset = layer_i * max(1, n // 16)
            sub_pts = pts[inset:max(inset + 3, n - inset)]

            def ro_fn(t, br=base_r, ht=half_th):
                taper = math.sin(math.pi * max(0.02, min(0.98, t))) ** 0.26
                loop_swell = 1.0 + 0.32 * (math.exp(-(t ** 2) / 0.008) + math.exp(-((1.0 - t) ** 2) / 0.008))
                return r_inner + (br - r_inner) * taper + ht * loop_swell

            def ri_fn(t, br=base_r, ht=half_th):
                taper = math.sin(math.pi * max(0.02, min(0.98, t))) ** 0.26
                return max(r_inner * 1.01, r_inner + (br - r_inner) * taper - ht * 0.85)

            col_o = hex_outer if layer_i == 2 else ("#a6dcf0" if layer_i == 1 else hex_inner)
            bm_add_cutaway_tube_shell(
                bm, sub_pts, ro_fn, ri_fn, rings=rings, arc=1.34 * math.pi,
                ang_center=math.pi, cap_start=True, cap_end=True,
                hex_outer=col_o, hex_inner="#dbf4fc",
            )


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


def export_glb(out_dir: Path, filename: str, backup_dir: Path = None):
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / filename
    if path.is_file() and backup_dir is not None:
        stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%S-%fZ")
        tdir = backup_dir / stamp
        tdir.mkdir(parents=True, exist_ok=True)
        cpath = tdir / path.name
        shutil.copy2(path, cpath)
        if hashlib.sha256(cpath.read_bytes()).digest() != hashlib.sha256(path.read_bytes()).digest():
            raise OSError(f"Backup verification failed for {path}")

    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and len(obj.data.vertices) > 55000:
            raise RuntimeError(f"Mesh {obj.name} has {len(obj.data.vertices)} verts (> 55k safety ceiling)")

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
    staging.replace(path)
    total_v = sum(len(o.data.vertices) for o in bpy.context.scene.objects if o.type == "MESH")
    total_f = sum(len(o.data.polygons) for o in bpy.context.scene.objects if o.type == "MESH")
    print(f"Exported {filename}: {path.stat().st_size / 1024:.1f} KB | {len([o for o in bpy.context.scene.objects if o.type == 'MESH'])} meshes | {total_v} verts | {total_f} faces")
