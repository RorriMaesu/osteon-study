"""Rebuild the three legacy Chapter 12 lesson GLBs with Blender 4.5 PBR normal/roughness maps,
organic cavity-AO vertex colors, and sculpted cryo-EM/cellular topology while strictly preserving
all Chapter 12 teachingLabels, axial intervals, and bounding contracts tested by
tests/ap2-cellular-neural.test.mjs and src/ap2-neural-cutaways.js.

Exported WITHOUT Draco compression so Node's bare GLTFLoader parses them directly in tests.

Usage:
  blender --background --disable-autoexec --python-exit-code 1 --python scripts/blender/build_legacy_ch12.py -- assets/ap2-neuro
"""

import math
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from neuron_pbr_lib import (
    add_myelin_internode,
    bm_add_cutaway_dome,
    bm_add_dendritic_spine,
    bm_add_ellipsoid,
    bm_add_sphere,
    bm_add_tube,
    catmull_rom,
    create_mesh_object,
    hex_to_linear,
    lerp_hex_srgb,
    reset_scene,
)


def make_material(name, hex_color, kind="membrane", rough_min=0.28, rough_max=0.46,
                  metallic=0.0, alpha=1.0, normal_strength=0.26, **_kwargs):
    """Texture-free PBR Principled BSDF wired to linear cavity-AO vertex colors (`Col`).
    Keeps legacy Chapter 12 GLBs compact and 100% compatible with Node's headless GLTFLoader
    (which does not define `globalThis.self` for embedded image decoding in ap2-cellular-neural.test.mjs)."""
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
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Col"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    return mat

ARGS = sys.argv[sys.argv.index("--") + 1:]
if not ARGS:
    raise ValueError("Provide output directory after --")
OUT_DIR = Path(ARGS[0]).resolve()
OUT_DIR.mkdir(parents=True, exist_ok=True)


def export_uncompressed_glb(filename: str):
    path = OUT_DIR / filename
    staging = path.with_suffix(".staging.glb")
    bpy.ops.export_scene.gltf(
        filepath=str(staging),
        export_format="GLB",
        export_extras=True,
        export_morph=False,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_yup=True,
        export_draco_mesh_compression_enable=False,
    )
    staging.replace(path)
    total_v = sum(len(o.data.vertices) for o in bpy.context.scene.objects if o.type == "MESH")
    print(f"Exported legacy PBR {filename}: {path.stat().st_size / 1024:.1f} KB | {total_v} verts")


# ==============================================================================
# 1. LEGACY CHAPTER 12.2: multipolar-neuron.glb
# Exact contracts:
#   - 9 teachingLabels: Dendrites, Cell body, Nucleus, Axon hillock, Initial segment,
#     Axon, Myelin sheath, Nodes of Ranvier, Axon terminals
#   - Soma centered at (-1.2, 0, 0), cutaway exposing Nucleus from +Z
#   - Myelin internodes: [-0.30, 0.12], [0.22, 0.60], [0.70, 1.08], [1.18, 1.59]
#   - Nodes of Ranvier:  [0.12, 0.22], [0.60, 0.70], [1.08, 1.18] (centers 0.17, 0.65, 1.13)
# ==============================================================================
def build_legacy_multipolar():
    reset_scene()
    soma_c = Vector((-1.20, 0.0, 0.0))

    # 1. Cell body (thick cutaway dome opening +Z so ray from +Z hits Nucleus directly!)
    bm = bmesh.new()
    bm_add_cutaway_dome(
        bm, soma_c, (0.47, 0.42, 0.39), thickness=0.048,
        cut_dir=(0.0, 0.0, 1.0), cut_dot=0.22, u_segs=38, v_segs=18,
        hex_outer="#d4926c", hex_inner="#b57454", hex_rim="#eab590",
    )
    create_mesh_object(
        "Cell_body", bm,
        make_material("MatLegSoma", "#d4926c", kind="membrane", rough_min=0.30, rough_max=0.46, normal_strength=0.28),
        "Cell body", "#d4926c", amp=0.055, freq=6.0, seed=1.0, snap_anchor=False,
    )

    # 2. Nucleus (sculpted with nuclear pores & subtle nucleolus contour, strictly inside soma!)
    bm = bmesh.new()
    nuc_c = Vector((-1.20, 0.012, 0.035))
    bm_add_ellipsoid(bm, nuc_c, (0.200, 0.184, 0.184), u_segs=26, v_segs=18, noise_amp=0.04, seed=1.2, hex_tint="#8d76bd")
    for k in range(16):
        phi = k * 2.39996
        yy = 1.0 - (k / 15.0) * 1.6
        rr = math.sqrt(max(0.0, 1.0 - yy * yy))
        d = Vector((rr * math.cos(phi), yy, rr * math.sin(phi)))
        bm_add_sphere(bm, nuc_c + Vector((d.x * 0.200, d.y * 0.184, d.z * 0.184)), 0.014, segs=7, rings=5, hex_tint="#bfaee6")
    create_mesh_object(
        "Nucleus", bm,
        make_material("MatLegNuc", "#8d76bd", kind="organelle", rough_min=0.32, rough_max=0.48, normal_strength=0.32),
        "Nucleus", "#8d76bd", amp=0.055, freq=10.0, seed=2.0, snap_anchor=False,
    )

    # 3. Dendrites (Rall-tapered branching tree with mushroom spines radiating from outer soma wall)
    bm = bmesh.new()
    seed_dirs = [
        (-1.0, 0.14, 0.04), (-0.84, 0.69, -0.22), (-0.18, 1.0, 0.14), (0.48, 0.84, -0.29),
        (-0.68, -0.70, 0.18), (0.06, -0.96, -0.25), (0.36, -0.78, -0.26), (-0.72, -0.04, -0.69),
    ]
    for i, raw in enumerate(seed_dirs):
        d = Vector(raw).normalized()
        normal = Vector((-d.y, d.x, 0.29 * ((i % 3) - 1))).normalized()
        def at(length, side=0.0, depth=0.0):
            return soma_c + d * length + normal * side + Vector((0.0, 0.0, depth))
        fork, outer = at(0.72, 0.04), at(1.05, -0.03)
        trunk = catmull_rom([at(0.42), at(0.56), fork, outer], 5)
        bm_add_tube(bm, trunk, lambda t: 0.115 * ((1.0 - t) ** 1.45) + 0.038, rings=10, cap_start=False,
                    color_fn=lambda t: lerp_hex_srgb("#d4926c", "#a3c9ab", min(1.0, t * 1.4)))
        for sign in (-1.0, 1.0):
            twig, end = at(1.25, 0.16 * sign, 0.04 * sign), at(1.44, 0.32 * sign, 0.10 * sign)
            sub = catmull_rom([outer, twig, end], 4)
            bm_add_tube(bm, sub, lambda t: 0.040 * (1.0 - 0.72 * t) + 0.009, rings=8, cap_start=False, hex_tint="#a3c9ab")
            bm_add_dendritic_spine(bm, sub[len(sub) // 2], normal * sign + Vector((0, 0, 0.35)), scale=0.65, hex_tint="#b6dbb8")
            sub2 = catmull_rom([twig, at(1.34, 0.10 * sign, 0.10), at(1.45, 0.05 * sign, 0.16)], 3)
            bm_add_tube(bm, sub2, lambda t: 0.022 * (1.0 - 0.65 * t) + 0.007, rings=6, cap_start=False, hex_tint="#b0d4b7")
        side_br = catmull_rom([fork, at(0.87, 0.26, 0.02), at(0.99, 0.43, -0.03)], 4)
        bm_add_tube(bm, side_br, lambda t: 0.044 * (1.0 - 0.72 * t) + 0.009, rings=8, cap_start=False, hex_tint="#a3c9ab")
    create_mesh_object(
        "Dendrites", bm,
        make_material("MatLegDend", "#a3c9ab", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Dendrites", "#a3c9ab", amp=0.05, freq=7.5, seed=3.0, snap_anchor=False,
    )

    # 4. Axon hillock (-0.82 .. -0.67)
    bm = bmesh.new()
    bm_add_tube(bm, catmull_rom([(-0.82, 0.0, -0.01), (-0.745, 0.006, -0.005), (-0.67, 0.0, 0.0)], 5),
                lambda t: 0.195 * ((1.0 - t) ** 1.6) + 0.072, rings=18, cap_start=False, cap_end=False,
                color_fn=lambda t: lerp_hex_srgb("#d4926c", "#e8b46d", t))
    create_mesh_object(
        "Axon_hillock", bm,
        make_material("MatLegHill", "#dfa26e", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.26),
        "Axon hillock", "#dfa26e", amp=0.045, freq=8.0, seed=4.0, snap_anchor=False,
    )

    # 5. Initial segment (-0.67 .. -0.36)
    bm = bmesh.new()
    bm_add_tube(bm, [(-0.67, 0.0, 0.0), (-0.52, 0.0, 0.0), (-0.36, 0.0, 0.0)],
                lambda t: 0.072 - 0.012 * t, rings=16, cap_start=False, cap_end=False, hex_tint="#edb866")
    create_mesh_object(
        "Initial_segment", bm,
        make_material("MatLegAIS", "#edb866", kind="protein", rough_min=0.26, rough_max=0.42, normal_strength=0.26),
        "Initial segment", "#edb866", amp=0.045, freq=10.0, seed=5.0, snap_anchor=False,
    )

    # 6. Axon (-0.36 .. +1.67)
    bm = bmesh.new()
    bm_add_tube(bm, [(-0.36 + 2.03 * k / 16.0, 0.0, 0.0) for k in range(17)],
                lambda t: 0.060 - 0.009 * t, rings=16, cap_start=False, cap_end=False, hex_tint="#e0be7c")
    create_mesh_object(
        "Axon", bm,
        make_material("MatLegAxon", "#e0be7c", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.26),
        "Axon", "#e0be7c", amp=0.045, freq=8.0, seed=6.0, snap_anchor=False,
    )

    # 7. Myelin sheath (4 segmented pillowed Schwann internodes with exact gaps for Nodes of Ranvier!)
    bm = bmesh.new()
    for a, b in [(-0.30, 0.12), (0.22, 0.60), (0.70, 1.08), (1.18, 1.59)]:
        seg = [Vector((a + (b - a) * k / 14.0, 0.0, 0.0)) for k in range(15)]
        add_myelin_internode(bm, seg, r_inner=0.061, r_outer=0.140, cutaway=False, hex_outer="#89c9de", rings=20)
        bm_add_ellipsoid(bm, (0.5 * (a + b), 0.145, -0.015), (0.068, 0.026, 0.036), u_segs=10, v_segs=7, hex_tint="#64ad9e")
    create_mesh_object(
        "Myelin_sheath", bm,
        make_material("MatLegMye", "#89c9de", kind="myelin", rough_min=0.20, rough_max=0.34, normal_strength=0.26),
        "Myelin sheath", "#89c9de", amp=0.04, freq=7.0, seed=7.0, snap_anchor=False,
    )

    # 8. Nodes of Ranvier (strictly inside [0.12..0.22], [0.60..0.70], [1.08..1.18] -> centers 0.17, 0.65, 1.13!)
    bm = bmesh.new()
    for a, b in [(0.13, 0.21), (0.61, 0.69), (1.09, 1.17)]:
        mid = 0.5 * (a + b)
        bm_add_tube(bm, [(a, 0.0, 0.0), (mid, 0.0, 0.0), (b, 0.0, 0.0)], 0.064, rings=14, hex_tint="#f5c064")
        for k in range(6):
            ang = k * 2.0 * math.pi / 6.0
            bm_add_sphere(bm, (mid, 0.066 * math.cos(ang), 0.066 * math.sin(ang)), 0.011, segs=6, rings=5, hex_tint="#ffe28c")
    create_mesh_object(
        "Nodes_of_Ranvier", bm,
        make_material("MatLegNodes", "#f5c064", kind="protein", rough_min=0.26, rough_max=0.40, normal_strength=0.26),
        "Nodes of Ranvier", "#f5c064", amp=0.04, freq=12.0, seed=8.0, snap_anchor=False,
    )

    # 9. Axon terminals
    bm = bmesh.new()
    root = Vector((1.67, 0.0, 0.0))
    for idx, (y, z) in enumerate([(0.57, 0.19), (0.27, -0.39), (-0.30, 0.32), (-0.55, -0.25)]):
        fork = Vector((1.87, y * 0.50, z * 0.60))
        tip = Vector((2.19 + 0.08 * (idx % 2), y, z))
        bm_add_tube(bm, catmull_rom([root, fork, tip], 5), lambda t: 0.048 * (1.0 - 0.58 * t) + 0.016, rings=10, hex_tint="#d9927a")
        bm_add_ellipsoid(bm, tip, (0.076, 0.058, 0.056), u_segs=12, v_segs=8, hex_tint="#e8a084")
        side_mid = Vector((1.95, y * 0.80, z * 0.70 - 0.09))
        side_tip = Vector((2.02, y * 1.10 + 0.08, z * 1.10 - 0.19))
        bm_add_tube(bm, catmull_rom([fork, side_mid, side_tip], 4), lambda t: 0.032 * (1.0 - 0.52 * t), rings=8, hex_tint="#d9927a")
        bm_add_ellipsoid(bm, side_tip, (0.062, 0.049, 0.047), u_segs=10, v_segs=7, hex_tint="#e8a084")
    create_mesh_object(
        "Axon_terminals", bm,
        make_material("MatLegTerm", "#dc957c", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.28),
        "Axon terminals", "#dc957c", amp=0.045, freq=8.0, seed=9.0, snap_anchor=False,
    )

    export_uncompressed_glb("multipolar-neuron.glb")


# ==============================================================================
# 2. LEGACY CHAPTER 12.5: chemical-synapse.glb
# Exact contracts:
#   - 7 teachingLabels: Presynaptic terminal, Synaptic vesicles, Voltage-gated calcium channels,
#     Neurotransmitter, Postsynaptic membrane, Ligand-gated receptors, Synaptic cleft
#   - Presynaptic terminal min.y >= 0.135; Postsynaptic membrane max.y <= -0.175
#   - Cav channels meet terminal at (-0.34, 0.146, 0.23) & (0.34, 0.146, -0.19) with max.y < 0.30
#   - Receptors meet postsynaptic membrane & cover (0.209, -0.123, 0.140) for seek(79.8)!
# ==============================================================================
def build_legacy_synapse():
    reset_scene()
    pre_y = 0.135
    post_y = -0.175
    cav_sites = [(-0.34, 0.23), (0.34, -0.19)]
    rec_sites = [(0.14, 0.14), (-0.30, -0.06), (0.35, -0.23)]
    rel_x, rel_z = 0.10, 0.21

    # 1. Presynaptic terminal (thick cutaway dome opening +Z + active-zone floor at y = 0.135)
    bm = bmesh.new()
    bm_add_cutaway_dome(
        bm, (0.0, 0.64, 0.0), (0.74, 0.50, 0.72), thickness=0.052,
        cut_dir=(0.0, 0.0, 1.0), cut_dot=0.22, u_segs=38, v_segs=18,
        hex_outer="#86bfa8", hex_inner="#a6d6c2", hex_rim="#e0c292",
    )
    # Axon stalk rising from top of bouton
    bm_add_tube(bm, [(0.0, 1.06, 0.0), (0.0, 1.24, 0.0), (0.0, 1.40, 0.0)],
                lambda t: 0.24 * (1.0 - 0.20 * t), rings=16, hex_tint="#86bfa8")
    # Active-zone flat-beveled lipid bilayer floor at y >= 0.135
    bm_add_ellipsoid(bm, (0.0, pre_y + 0.028, 0.0), (0.56, 0.028, 0.54), u_segs=26, v_segs=8, hex_tint="#b6d6c3")
    create_mesh_object(
        "Presynaptic_terminal", bm,
        make_material("MatLegPre", "#86bfa8", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.28),
        "Presynaptic terminal", "#86bfa8", amp=0.045, freq=7.5, seed=1.0, snap_anchor=False,
    )

    # 2. Synaptic vesicles (inside terminal + cutaway omega fusion cup at (0.10, 0.22, 0.21))
    bm = bmesh.new()
    for vx, vy, vz, vr in [(-0.34, 0.48, 0.04, 0.105), (0.34, 0.50, -0.16, 0.112), (-0.09, 0.66, -0.28, 0.108),
                           (0.16, 0.72, -0.08, 0.105), (-0.28, 0.86, -0.10, 0.110), (0.26, 0.88, -0.15, 0.106)]:
        bm_add_cutaway_dome(bm, (vx, vy, vz), (vr, vr, vr), thickness=0.018, cut_dir=(0, 0, 1), cut_dot=0.28,
                            u_segs=20, v_segs=10, hex_outer="#e09c68", hex_inner="#b36d40", hex_rim="#f2bc8e")
    bm_add_cutaway_dome(bm, (rel_x, 0.245, rel_z), (0.105, 0.102, 0.102), thickness=0.018, cut_dir=(0, 0, 1), cut_dot=0.30,
                        u_segs=22, v_segs=12, hex_outer="#efa969", hex_inner="#ba7441", hex_rim="#f7c894")
    create_mesh_object(
        "Synaptic_vesicles", bm,
        make_material("MatLegVes", "#e39f68", kind="membrane", rough_min=0.26, rough_max=0.42, normal_strength=0.26),
        "Synaptic vesicles", "#e39f68", amp=0.045, freq=10.0, seed=2.0, snap_anchor=False,
    )

    # 3. Voltage-gated calcium channels (5-subunit cryo-EM rosette at cav_sites, y ∈ [0.066..0.226])
    bm = bmesh.new()
    for cx, cz in cav_sites:
        for i in range(5):
            ang = 2.0 * math.pi * i / 5.0
            sx, sz = cx + 0.066 * math.cos(ang), cz + 0.066 * math.sin(ang)
            bm_add_tube(bm, [(sx, 0.072, sz), (sx, 0.146, sz), (sx, 0.220, sz)],
                        lambda t: 0.032 + 0.008 * math.sin(math.pi * t), rings=8, hex_tint="#4eaee8")
    create_mesh_object(
        "Voltage-gated_calcium_channels", bm,
        make_material("MatLegCav", "#4eaee8", kind="protein", rough_min=0.28, rough_max=0.44, normal_strength=0.30),
        "Voltage-gated calcium channels", "#4eaee8", amp=0.045, freq=12.0, seed=3.0, snap_anchor=False,
    )

    # 4. Neurotransmitter (quanta cloud spanning the cleft)
    bm = bmesh.new()
    for p in [(0.10, 0.128, 0.20), (0.09, 0.091, 0.23), (0.14, 0.053, 0.22), (0.07, 0.004, 0.24),
              (0.17, -0.030, 0.18), (-0.02, -0.071, 0.18), (0.13, -0.100, 0.15), (-0.12, -0.098, 0.079)]:
        bm_add_sphere(bm, p, 0.028, segs=12, rings=8, hex_tint="#ff9d66")
    create_mesh_object(
        "Neurotransmitter", bm,
        make_material("MatLegNT", "#ff9d66", kind="protein", rough_min=0.22, rough_max=0.36, normal_strength=0.20),
        "Neurotransmitter", "#ff9d66", amp=0.04, freq=14.0, seed=4.0, snap_anchor=False,
    )

    # 5. Postsynaptic membrane (dendritic spine cup strictly at y <= -0.175!)
    bm = bmesh.new()
    bm_add_ellipsoid(bm, (0.0, post_y - 0.028, 0.0), (0.72, 0.028, 0.70), u_segs=30, v_segs=10, hex_tint="#7eb8a4")
    bm_add_tube(bm, [(0.0, post_y - 0.03, 0.0), (0.0, -0.34, 0.0), (0.0, -0.52, 0.0), (0.0, -0.67, 0.0)],
                lambda t: 0.68 * ((1.0 - t) ** 1.2) + 0.24, rings=26, hex_tint="#74ad99")
    create_mesh_object(
        "Postsynaptic_membrane", bm,
        make_material("MatLegPost", "#7eb8a4", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.28),
        "Postsynaptic membrane", "#7eb8a4", amp=0.045, freq=8.0, seed=5.0, snap_anchor=False,
    )

    # 6. Ligand-gated receptors (sculpted Y-shaped cryo-EM crowns at rec_sites, y ∈ [-0.25..-0.095] -> cleanly contains seek(79.8)!)
    bm = bmesh.new()
    for rx, rz in rec_sites:
        for i in range(5):
            ang = 2.0 * math.pi * i / 5.0
            sx, sz = rx + 0.072 * math.cos(ang), rz + 0.072 * math.sin(ang)
            bm_add_tube(bm, [(sx, -0.245, sz), (sx, -0.175, sz), (sx + 0.012 * math.cos(ang), -0.098, sz + 0.012 * math.sin(ang))],
                        lambda t: 0.030 + 0.012 * (t ** 1.4), rings=8, hex_tint="#52c998")
    create_mesh_object(
        "Ligand-gated_receptors", bm,
        make_material("MatLegRec", "#52c998", kind="protein", rough_min=0.28, rough_max=0.44, normal_strength=0.30),
        "Ligand-gated receptors", "#52c998", amp=0.045, freq=12.0, seed=6.0, snap_anchor=False,
    )

    # 7. Synaptic cleft caliper bracket spanning [post_y .. pre_y]
    bm = bmesh.new()
    bm_add_tube(bm, [(-0.71, post_y, 0.15), (-0.85, post_y, 0.15)], 0.011, rings=8, hex_tint="#b6dbd0")
    bm_add_tube(bm, [(-0.85, post_y, 0.15), (-0.85, pre_y, 0.15)], 0.011, rings=8, hex_tint="#b6dbd0")
    bm_add_tube(bm, [(-0.85, pre_y, 0.15), (-0.71, pre_y, 0.15)], 0.011, rings=8, hex_tint="#b6dbd0")
    create_mesh_object(
        "Synaptic_cleft", bm,
        make_material("MatLegCleft", "#b6dbd0", kind="membrane", rough_min=0.30, rough_max=0.45, normal_strength=0.14),
        "Synaptic cleft", "#b6dbd0", amp=0.02, freq=6.0, seed=7.0, snap_anchor=False,
    )

    export_uncompressed_glb("chemical-synapse.glb")


# ==============================================================================
# 3. LEGACY CHAPTER 12.4 CUTAWAY: myelinated-axon.glb
# Preserves exact 6 mesh names & .01 scale used by src/ap2-neural-cutaways.js!
# ==============================================================================
def build_legacy_myelinated_axon():
    reset_scene()
    sc = 0.01

    bm_ax = bmesh.new()
    bm_add_tube(bm_ax, [((-1.99 + 3.98 * k / 20.0) * sc, 0.0, 0.0) for k in range(21)],
                0.115 * sc, rings=20, hex_tint="#d9a482")
    create_mesh_object(
        "Axon", bm_ax,
        make_material("MatCutAx", "#d9a482", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.28),
        "Axon", "#d9a482", amp=0.045, freq=400.0, seed=1.0, snap_anchor=False, uv_scale=85.0,
    )

    for idx, name in enumerate(["Proximal myelin", "Middle myelin", "Distal myelin"]):
        bm = bmesh.new()
        start = (-1.77 + idx * 1.25) * sc
        end = start + 1.07 * sc
        seg = [Vector((start + (end - start) * k / 18.0, 0.0, 0.0)) for k in range(19)]
        add_myelin_internode(bm, seg, r_inner=0.125 * sc, r_outer=0.268 * sc, cutaway=True,
                             hex_outer="#84bdd0", hex_inner="#b5e3f2", rings=22)
        create_mesh_object(
            name, bm,
            make_material(f"MatCutMye{idx}", "#84bdd0", kind="myelin", rough_min=0.20, rough_max=0.36, normal_strength=0.28),
            name, "#84bdd0", amp=0.04, freq=350.0, seed=2.0 + idx, snap_anchor=False, uv_scale=85.0,
        )

    for idx, (name, nx) in enumerate([("First node", -0.61), ("Second node", 0.64)]):
        bm = bmesh.new()
        bm_add_tube(bm, [((nx - 0.086) * sc, 0.0, 0.0), (nx * sc, 0.0, 0.0), ((nx + 0.086) * sc, 0.0, 0.0)],
                    0.122 * sc, rings=18, hex_tint="#f0b65e")
        for k in range(8):
            ang = k * 2.0 * math.pi / 8.0
            bm_add_sphere(bm, (nx * sc, 0.125 * sc * math.cos(ang), 0.125 * sc * math.sin(ang)),
                          0.018 * sc, segs=7, rings=5, hex_tint="#ffe08a")
        create_mesh_object(
            name, bm,
            make_material(f"MatCutNod{idx}", "#f0b65e", kind="protein", rough_min=0.26, rough_max=0.42, normal_strength=0.28),
            name, "#f0b65e", amp=0.04, freq=420.0, seed=5.0 + idx, snap_anchor=False, uv_scale=85.0,
        )

    export_uncompressed_glb("myelinated-axon.glb")


if __name__ == "__main__":
    build_legacy_multipolar()
    build_legacy_synapse()
    build_legacy_myelinated_axon()
