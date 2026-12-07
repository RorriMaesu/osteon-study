"""Shared Blender 4.5 LTS PBR texture, bmesh geometry, and glTF 2.0 export library
for Osteon's multi-type 3D human neuron collection.

Guarantees:
  - Single-pass linear vertex colors (BYTE_COLOR stores sRGB via hex_to_srgb; linearized ONCE)
  - Zero degenerate pole triangles (single-pole triangle fans + rounded membrane sacs)
  - Compact 256x256 Worley + fBM biological normal & roughness maps (zero zebra stripes)
  - Dual-channel UVWave (uv1.x = geodesic propagation u, uv1.y = compartment/mode tag)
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
# COMPACT 256x256 BIOLOGICAL CELLULAR PBR TEXTURE PACKS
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


def ensure_pbr_texture_pack(kind, rough_min=0.28, rough_max=0.46):
    if kind in _TEX_CACHE:
        return _TEX_CACHE[kind]
    res = 256
    if kind == "membrane":
        height = np.clip(0.68 * _tileable_fbm(res, 4, 3, 1.1) + 0.32 * _tileable_worley(res, 22, 2.3), 0.0, 1.0)
        bump = 0.34
    elif kind == "myelin":
        height = np.clip(0.76 * _tileable_fbm(res, 3, 3, 3.4, 0.7, 2.4) + 0.24 * _tileable_fbm(res, 7, 2, 4.9, 1.0, 1.6), 0.0, 1.0)
        bump = 0.28
    elif kind == "organelle":
        height = np.clip(0.55 * _tileable_fbm(res, 5, 3, 5.2) + 0.45 * _tileable_worley(res, 30, 6.7), 0.0, 1.0)
        bump = 0.50
    else:
        height = np.clip(0.52 * _tileable_fbm(res, 6, 3, 7.8) + 0.48 * _tileable_worley(res, 42, 11.3), 0.0, 1.0)
        bump = 0.48

    norm_rgba = _height_to_normal_rgba(height, bump_strength=bump)
    norm_img = bpy.data.images.new(f"tex_{kind}_norm", res, res, alpha=False)
    norm_img.colorspace_settings.name = "Non-Color"
    norm_img.pixels.foreach_set(norm_rgba.ravel())
    norm_img.pack()

    rough_vals = rough_min + (rough_max - rough_min) * (1.0 - 0.62 * height)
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
                loop[wave_lay].uv = (max(0.0, min(1.0, float(wu))), max(0.0, min(1.0, float(wv))))
        return f
    except ValueError:
        return None


def compute_cavity_ao(mesh_data, strength=0.22):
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
            if wave_fn is not None:
                res = wave_fn(Vector((co.x, co.z, -co.y)))
                if isinstance(res, (tuple, list)):
                    wu, wv = res[0], res[1]
                else:
                    wu, wv = res, 0.5
                uv_wave.data[li].uv = (max(0.0, min(1.0, float(wu))), max(0.0, min(1.0, float(wv))))
            elif uv_wave.data[li].uv.length < 1e-7:
                wt = max(0.0, min(1.0, (co.x + 3.5) / 7.0))
                uv_wave.data[li].uv = (wt, 0.5)


def snap_anchor_to_surface(mesh_data, candidate_world_pt, origin_offset=(0.0, 0.0, 0.0)):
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
                        hex_outer="#d4956b", hex_inner="#ba7a56", hex_rim="#eab488", wave_uv=None):
    c = Vector(center)
    n_cut = Vector(cut_dir).normalized()
    rx, ry, rz = radii
    uv_lay = _uv_layer(bm)
    col_lay = _col_layer(bm)
    wave_lay = _wave_layer(bm) if wave_uv is not None else None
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
            _new_uv_face(bm, uv_lay, (outer_grid[i][j], outer_grid[i][jn], outer_grid[i + 1][jn], outer_grid[i + 1][j]),
                         ((u0, v0), (u1, v0), (u1, v1), (u0, v1)), rgba_o, col_lay, wave_uv, wave_lay)
            _new_uv_face(bm, uv_lay, (inner_grid[i][j], inner_grid[i + 1][j], inner_grid[i + 1][jn], inner_grid[i][jn]),
                         ((u0, v0), (u0, v1), (u1, v1), (u1, v0)), rgba_i, col_lay, wave_uv, wave_lay)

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
        _new_uv_face(bm, uv_lay, (outer_grid[0][j], rim_out[j], rim_out[jn], outer_grid[0][jn]),
                     ((u0, 0.0), (u0, 0.08), (u1, 0.08), (u1, 0.0)), rgba_r, col_lay, wave_uv, wave_lay)
        _new_uv_face(bm, uv_lay, (rim_out[j], rim_in[j], rim_in[jn], rim_out[jn]),
                     ((u0, 0.08), (u0, 0.16), (u1, 0.16), (u1, 0.08)), rgba_r, col_lay, wave_uv, wave_lay)
        _new_uv_face(bm, uv_lay, (rim_in[j], inner_grid[0][j], inner_grid[0][jn], rim_in[jn]),
                     ((u0, 0.16), (u0, 0.24), (u1, 0.24), (u1, 0.16)), rgba_i, col_lay, wave_uv, wave_lay)

    o_pole = bm.verts.new(B(frame_pt(math.pi, 0.0, 1.0)))
    i_pole = bm.verts.new(B(frame_pt(math.pi, 0.0, inner_scale)))
    for j in range(u_segs):
        jn = (j + 1) % u_segs
        u0, u1 = j / u_segs, (j + 1) / u_segs
        _new_uv_face(bm, uv_lay, (outer_grid[-1][j], outer_grid[-1][jn], o_pole),
                     ((u0, 0.96), (u1, 0.96), (0.5 * (u0 + u1), 1.0)), rgba_o, col_lay, wave_uv, wave_lay)
        _new_uv_face(bm, uv_lay, (inner_grid[-1][jn], inner_grid[-1][j], i_pole),
                     ((u1, 0.96), (u0, 0.96), (0.5 * (u0 + u1), 1.0)), rgba_i, col_lay, wave_uv, wave_lay)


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


def bm_add_dendritic_spine(bm, base_pt, out_dir, scale=1.0, hex_tint="#dfaa7b", wave_uv=None):
    d = Vector(out_dir).normalized()
    p0 = Vector(base_pt)
    p1 = p0 + d * (0.048 * scale)
    bm_add_tube(bm, [p0, p0.lerp(p1, 0.5), p1], 0.011 * scale, rings=6, cap_start=False, cap_end=False,
                hex_tint=hex_tint, wave_fn_t=(lambda _t: wave_uv) if wave_uv is not None else None)
    bm_add_ellipsoid(bm, p1 + d * (0.018 * scale), (0.028 * scale, 0.025 * scale, 0.026 * scale),
                     u_segs=8, v_segs=6, hex_tint=hex_tint, wave_uv=wave_uv)


def add_standard_soma_organelles(soma_c, soma_r=0.52, seed=1.0, with_nissl=True, with_mito=True):
    """Build cleanly-nested cutaway Nucleus, Nucleolus, Nissl ER & Mitochondria strictly inside the soma cavity."""
    sc = Vector(soma_c)
    s = soma_r / 0.62

    # Nucleus (cutaway showing chromatin interior + nuclear pores)
    nuc_c = sc + Vector((-0.02 * s, 0.03 * s, -0.02 * s))
    nuc_r = (0.25 * s, 0.22 * s, 0.20 * s)
    bm_nuc = bmesh.new()
    bm_add_cutaway_dome(bm_nuc, nuc_c, nuc_r, thickness=0.024 * s, cut_dir=(0.05, 0.05, 1.0),
                        cut_dot=0.20, u_segs=28, v_segs=14,
                        hex_outer="#8671b3", hex_inner="#6b5696", hex_rim="#a490cf")
    for k in range(10):
        a = k * 2.0 * math.pi / 10.0 + seed
        p_pt = nuc_c + Vector((math.cos(a) * nuc_r[0] * 0.92, math.sin(a) * nuc_r[1] * 0.92, 0.04 * s))
        bm_add_sphere(bm_nuc, p_pt, 0.013 * s, segs=7, rings=5, hex_tint="#bfaee6")
    create_mesh_object("Nucleus", bm_nuc,
                       make_material("MatNucleus", "#8671b3", kind="organelle", rough_min=0.34, rough_max=0.50, normal_strength=0.22),
                       "Nucleus", "#8671b3", amp=0.05, freq=8.0, seed=1.1 + seed,
                       extras={"pin_anchor": [nuc_c.x - 0.13 * s, nuc_c.y + 0.13 * s, nuc_c.z + 0.14 * s]})

    # Nucleolus
    nl_c = nuc_c + Vector((0.02 * s, 0.01 * s, 0.03 * s))
    bm_nl = bmesh.new()
    bm_add_ellipsoid(bm_nl, nl_c, (0.088 * s, 0.082 * s, 0.082 * s), u_segs=16, v_segs=12, noise_amp=0.05, seed=seed, hex_tint="#d47da8")
    create_mesh_object("Nucleolus", bm_nl,
                       make_material("MatNucleolus", "#d47da8", kind="organelle", rough_min=0.36, rough_max=0.52, normal_strength=0.20),
                       "Nucleolus", "#d47da8", amp=0.04, freq=12.0, seed=2.2 + seed,
                       extras={"pin_anchor": [nl_c.x, nl_c.y, nl_c.z + 0.080 * s]})

    if with_nissl:
        bm_er = bmesh.new()
        for a0, a1, rad_m in [(2.15, 3.55, 0.34), (-2.25, -1.05, 0.33), (0.35, 1.35, 0.35)]:
            pts = [sc + Vector((math.cos(a0 + (a1 - a0) * k / 7.0) * rad_m * s,
                                math.sin(a0 + (a1 - a0) * k / 7.0) * rad_m * s,
                                (-0.01 + 0.02 * math.sin(k)) * s))
                   for k in range(8)]
            bm_add_organic_cisterna(bm_er, pts, lambda t: Vector((0, 0, 1)),
                                    half_height=0.046 * s, thickness=0.020 * s, hex_tint="#54b0a4", profile_pts=8)
        create_mesh_object("Nissl_bodies", bm_er,
                           make_material("MatNissl", "#54b0a4", kind="organelle", rough_min=0.34, rough_max=0.50, normal_strength=0.20),
                           "Nissl bodies (rough ER)", "#54b0a4", amp=0.05, freq=10.0, seed=3.1 + seed,
                           extras={"pin_anchor": [sc.x - 0.30 * s, sc.y + 0.12 * s, sc.z + 0.05 * s]})

    if with_mito:
        bm_mi = bmesh.new()
        for off, rot in [((0.23 * s, -0.22 * s, 0.05 * s), (0.2, 0.1, 0.5)),
                         ((-0.21 * s, -0.24 * s, 0.04 * s), (-0.1, 0.2, -0.4))]:
            bm_add_ellipsoid(bm_mi, sc + Vector(off), (0.078 * s, 0.040 * s, 0.042 * s),
                             u_segs=14, v_segs=10, rot_euler=rot, hex_tint="#de785e")
        create_mesh_object("Mitochondria", bm_mi,
                           make_material("MatMito", "#de785e", kind="organelle", rough_min=0.32, rough_max=0.48, normal_strength=0.20),
                           "Mitochondria", "#de785e", amp=0.04, freq=12.0, seed=4.2 + seed,
                           extras={"pin_anchor": [sc.x + 0.23 * s, sc.y - 0.22 * s, sc.z + 0.09 * s]})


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


def add_myelin_internode(bm, pts, r_inner, r_outer, cutaway=False, hex_outer="#8ecde0", hex_inner="#b8e7f4", rings=18):
    """Smooth pillowed myelin sheath segment (intact or thick double-walled terraced cutaway)."""
    n = len(pts)
    if n < 2:
        return
    if not cutaway:
        def rad_fn(t):
            shoulder = math.sin(math.pi * max(0.02, min(0.98, t))) ** 0.26
            return r_inner + (r_outer - r_inner) * shoulder
        bm_add_tube(bm, pts, rad_fn, rings=rings, cap_start=True, cap_end=True, hex_tint=hex_outer)
    else:
        # Three thick double-walled terraced cutaway lamellae exposing concentric compact myelin
        for layer_i in range(3):
            f0 = layer_i / 3.0
            f1 = (layer_i + 0.80) / 3.0
            ri = r_inner + (r_outer - r_inner) * f0
            ro = r_inner + (r_outer - r_inner) * f1
            inset = layer_i * max(1, n // 14)
            sub_pts = pts[inset:max(inset + 2, n - inset)]
            col_o = hex_outer if layer_i == 2 else hex_inner
            bm_add_cutaway_tube_shell(bm, sub_pts, ro, ri, rings=rings, arc=1.34 * math.pi,
                                      ang_center=math.pi, cap_start=True, cap_end=True,
                                      hex_outer=col_o, hex_inner="#d5f2fa")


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
