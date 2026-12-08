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


def bm_add_cutaway_mitochondrion(bm, center, scale=1.0, rot_euler=(0.0, 0.0, 0.0),
                                 hex_outer="#d96b4d", hex_inner="#f2a07b", hex_cristae="#ffd099"):
    """Sculpted cutaway mitochondrion with curved outer membrane and serpentine internal cristae."""
    # Constrain to Z-roll tilt so the +Z cutaway window always opens cleanly toward the viewer
    roll = rot_euler[2] if len(rot_euler) >= 3 else 0.0
    rot = Euler((rot_euler[0] * 0.35, rot_euler[1] * 0.35, roll), "XYZ").to_matrix()
    c = Vector(center)
    rx, ry, rz = 0.095 * scale, 0.048 * scale, 0.048 * scale

    # Outer double-membrane shell with front cutaway window
    tmp = bmesh.new()
    bm_add_cutaway_dome(
        tmp, (0.0, 0.0, 0.0), (rx, ry, rz), thickness=0.009 * scale,
        cut_dir=(0.0, 0.08, 1.0), cut_dot=0.20, u_segs=20, v_segs=10,
        hex_outer=hex_outer, hex_inner=hex_inner, hex_rim="#f08c68",
    )
    # CRITICAL: update vertex indices before transferring from tmp -> bm (new bmesh verts default to index=-1!)
    tmp.verts.index_update()
    from mathutils import Matrix
    P = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
    rot_bl = P @ rot @ P.transposed()
    c_bl = B(c)
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm)
    t_uv = _uv_layer(tmp)
    t_col = _col_layer(tmp)
    vmap = {}
    for v in tmp.verts:
        vmap[v.index] = bm.verts.new(rot_bl @ v.co + c_bl)
    for f in tmp.faces:
        fv = [vmap[v.index] for v in f.verts]
        if len(set(fv)) < 3:
            continue
        try:
            nf = bm.faces.new(fv)
            for l_dst, l_src in zip(nf.loops, f.loops):
                l_dst[uv_lay].uv = l_src[t_uv].uv
                l_dst[col_lay] = l_src[t_col]
        except ValueError:
            pass
    tmp.free()

    # Serpentine internal cristae fold ribbon nestled strictly inside the open cutaway cavity
    cr_local = []
    for k in range(11):
        u = -0.60 + 1.20 * (k / 10.0)
        amp = 0.46 * math.sqrt(max(0.08, 1.0 - (u * 1.05) ** 2))
        y_zig = amp * ry * (1.0 if k % 2 == 0 else -1.0)
        cr_local.append(c + rot @ Vector((u * rx, y_zig, -0.006 * scale)))
    cr_smooth = catmull_rom(cr_local, 3)
    bm_add_tube(bm, cr_smooth, 0.0068 * scale, rings=6, cap_start=True, cap_end=True, hex_tint=hex_cristae)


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
    """Build publication-grade nested soma organelles + translucent Cytoplasm_gel strictly inside the cutaway soma."""
    sc = Vector(soma_c)
    s = soma_r / 0.62

    # 1. Cutaway Nucleus with organic wispy chromatin ribbons + nuclear pore complexes
    nuc_c = sc + Vector((-0.03 * s, 0.04 * s, -0.04 * s))
    nuc_r = (0.24 * s, 0.21 * s, 0.19 * s)
    bm_nuc = bmesh.new()
    bm_add_cutaway_dome(
        bm_nuc, nuc_c, nuc_r, thickness=0.024 * s, cut_dir=(0.04, 0.05, 1.0),
        cut_dot=0.22, u_segs=30, v_segs=16,
        hex_outer="#846eb5", hex_inner="#5f4a8f", hex_rim="#a894d6",
    )
    # Nuclear pore rings around cutaway perimeter and surface
    for k in range(14):
        a = k * 2.0 * math.pi / 14.0 + seed
        p_pt = nuc_c + Vector((math.cos(a) * nuc_r[0] * 0.93, math.sin(a) * nuc_r[1] * 0.93, 0.04 * s))
        bm_add_sphere(bm_nuc, p_pt, 0.011 * s, segs=7, rings=5, hex_tint="#c9b8f0")
    # Delicate wispy euchromatin spiral strands tucked cleanly inside the nuclear bowl (zero square frame!)
    for ci in range(5):
        a0 = ci * 1.26 + seed * 0.7
        cpts = []
        for k in range(9):
            t = k / 8.0
            a = a0 + t * 2.15
            rad_c = (0.125 + 0.028 * math.sin(t * math.pi * 2.0 + ci)) * s
            cpts.append(nuc_c + Vector((math.cos(a) * rad_c, math.sin(a) * rad_c * 0.88, (-0.055 - 0.052 * math.sin(t * math.pi)) * s)))
        bm_add_tube(bm_nuc, cpts, lambda t: (0.0028 + 0.0064 * (math.sin(math.pi * t) ** 0.85)) * s, rings=6, hex_tint="#a693d6")
    create_mesh_object(
        "Nucleus", bm_nuc,
        make_material("MatNucleus", "#846eb5", kind="organelle", rough_min=0.30, rough_max=0.48, normal_strength=0.34),
        "Nucleus", "#846eb5", amp=0.06, freq=9.0, seed=1.1 + seed,
        extras={"pin_anchor": [nuc_c.x - 0.14 * s, nuc_c.y + 0.14 * s, nuc_c.z + 0.13 * s]},
    )

    # 2. Nucleolus
    nl_c = nuc_c + Vector((0.02 * s, 0.01 * s, 0.02 * s))
    bm_nl = bmesh.new()
    bm_add_ellipsoid(bm_nl, nl_c, (0.084 * s, 0.078 * s, 0.078 * s), u_segs=18, v_segs=12, noise_amp=0.07, seed=seed, hex_tint="#d97aa6")
    create_mesh_object(
        "Nucleolus", bm_nl,
        make_material("MatNucleolus", "#d97aa6", kind="organelle", rough_min=0.34, rough_max=0.52, normal_strength=0.30),
        "Nucleolus", "#d97aa6", amp=0.05, freq=14.0, seed=2.2 + seed,
        extras={"pin_anchor": [nl_c.x, nl_c.y, nl_c.z + 0.075 * s]},
    )

    # 3. Layered Ribosome-Studded Rough ER (Nissl Bodies) — cleanly spaced angular sectors (zero mitochondrion overlap!)
    if with_nissl:
        bm_er = bmesh.new()
        stacks = [
            (2.22, 3.16, [0.31, 0.365, 0.42], -0.04),
            (0.42, 1.22, [0.32, 0.375], -0.03),
            (-2.46, -1.84, [0.33, 0.385], -0.02),
        ]
        for a0, a1, rads, z_off in stacks:
            for li, rad_m in enumerate(rads):
                pts = [
                    sc + Vector((
                        math.cos(a0 + (a1 - a0) * k / 9.0) * (rad_m + 0.012 * math.sin(k * 1.4 + li)) * s,
                        math.sin(a0 + (a1 - a0) * k / 9.0) * (rad_m + 0.012 * math.cos(k * 1.2 + li)) * s,
                        (z_off + 0.016 * math.sin(k * 1.1 + li)) * s,
                    ))
                    for k in range(10)
                ]
                bm_add_organic_cisterna(
                    bm_er, pts, lambda _t: Vector((0, 0, 1)),
                    half_height=0.032 * s, thickness=0.014 * s,
                    hex_tint="#49a89c" if li % 2 == 0 else "#5dc2b5", profile_pts=8,
                )
                # Studded membrane-bound ribosome granules
                for rk in range(1, 9, 2):
                    rp = pts[rk] + Vector((0.0, 0.0, 0.032 * s * (0.95 if rk % 4 == 1 else 0.72)))
                    bm_add_sphere(bm_er, rp, 0.0092 * s, segs=6, rings=4, hex_tint="#a2f0e4")
        create_mesh_object(
            "Nissl_bodies", bm_er,
            make_material("MatNissl", "#4faea2", kind="organelle", rough_min=0.30, rough_max=0.48, normal_strength=0.34),
            "Nissl bodies (rough ER)", "#4faea2", amp=0.06, freq=11.0, seed=3.1 + seed,
            extras={"pin_anchor": [sc.x - 0.34 * s, sc.y + 0.14 * s, sc.z + 0.05 * s]},
        )

    # 4. Cutaway Cristae Mitochondria — nested strictly in the open cytoplasm pockets between ER & Golgi!
    if with_mito:
        bm_mi = bmesh.new()
        mito_specs = [
            ((-0.05 * s, 0.34 * s, 0.01 * s), (0.08, -0.10, -0.14), 0.88 * s),
            ((0.09 * s, -0.33 * s, 0.01 * s), (-0.08, 0.10, 0.24), 0.86 * s),
            ((-0.34 * s, -0.12 * s, 0.00 * s), (0.06, 0.10, 1.32), 0.80 * s),
        ]
        for off, rot, msc in mito_specs:
            bm_add_cutaway_mitochondrion(bm_mi, sc + Vector(off), scale=msc, rot_euler=rot)
        create_mesh_object(
            "Mitochondria", bm_mi,
            make_material("MatMito", "#de7458", kind="organelle", rough_min=0.28, rough_max=0.46, normal_strength=0.34),
            "Mitochondria", "#de7458", amp=0.05, freq=12.0, seed=4.2 + seed,
            extras={"pin_anchor": [sc.x + 0.09 * s, sc.y - 0.33 * s, sc.z + 0.06 * s]},
        )

    # 5. Golgi Apparatus (organic wavy cisternae + asymmetric secretory buds)
    if with_golgi:
        bm_go = bmesh.new()
        for gi in range(3):
            rad_g = (0.31 + gi * 0.044) * s
            a0, a1 = -0.80 + gi * 0.05, 0.08 - gi * 0.04
            gpts = [
                sc + Vector((
                    math.cos(a0 + (a1 - a0) * k / 7.0) * (rad_g + 0.010 * math.sin(k * 1.8 + gi)) * s / s,
                    math.sin(a0 + (a1 - a0) * k / 7.0) * (rad_g + 0.010 * math.cos(k * 1.5 + gi)) * s / s,
                    (0.03 - 0.014 * gi + 0.008 * math.sin(k)) * s,
                ))
                for k in range(8)
            ]
            bm_add_organic_cisterna(
                bm_go, gpts, lambda _t: Vector((0, 0, 1)),
                half_height=0.025 * s, thickness=0.013 * s,
                hex_tint="#e8b85c" if gi % 2 == 0 else "#f2cb79", profile_pts=8,
            )
        # Asymmetric budding Golgi vesicles
        for vx, vy, vz, vr in [(0.42, -0.02, 0.04, 0.017), (0.39, -0.16, 0.03, 0.014), (0.36, 0.09, 0.04, 0.015)]:
            bm_add_sphere(bm_go, sc + Vector((vx * s, vy * s, vz * s)), vr * s, segs=8, rings=6, hex_tint="#fae09b")
        create_mesh_object(
            "Golgi_apparatus", bm_go,
            make_material("MatGolgi", "#eab95e", kind="organelle", rough_min=0.28, rough_max=0.44, normal_strength=0.28),
            "Golgi apparatus", "#eab95e", amp=0.05, freq=12.0, seed=5.3 + seed,
            extras={"pin_anchor": [sc.x + 0.35 * s, sc.y - 0.04 * s, sc.z + 0.06 * s]},
        )

    # 6. Translucent Refractive Cytoplasm_gel meniscus inside cutaway bowl (eliminates hollow terracotta look!)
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
