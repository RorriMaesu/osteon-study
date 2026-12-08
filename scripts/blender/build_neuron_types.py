"""Build 7 anatomically distinct, UV-mapped, PBR-textured 3D human neuron-type GLBs in Blender 4.5 LTS (Round-2).

Usage:
  blender --background --disable-autoexec --python-exit-code 1 --python scripts/blender/build_neuron_types.py -- <output_dir> [--only name1,name2]

Round-2 Upgrades:
  - True glTF V-axis UVWave compensation (DRG soma bypass < 0.25, Pyramidal/Purkinje Ca2+ > 0.72)
  - Spatial-gradient UVWave.x across every Cell_body_Soma cutaway dome (zero instantaneous wave jump!)
  - Full flagship soma interiors on all 7 types (rough ER + ribosomes, cutaway cristae mitochondria,
    Golgi apparatus, wispy chromatin, and translucent Cytoplasm_gel)
  - Zero collisions or cap poke-throughs:
      * DRG T-junction stem terminates flush on outer soma shell + interlocking Satellite glia + Pacinian 'Compress' morph
      * Bipolar continuous fusiform spindle + cutaway synaptic ribbon bouton + sculpted Müller glia
      * Anaxonic sealed outer neurite roots (zero 12-o'clock gap or 7-o'clock poke-through) + per-branch click targets
      * Pyramidal basal dendrites strictly clear of Oligodendrocyte + separate non-excitable Neighboring_CNS_axon
      * Purkinje Climbing_fiber coils strictly OUTSIDE dendritic trunks (zero skewering!) + smooth bifurcation fillets
      * Interneuron tightly hugging pericellular basket + realistic anchored protoplasmic Astrocyte
      * Autonomic organic Remak Schwann trough + continuous fusiform varicosities + striated Smooth_muscle_effector 'Contract' morph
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
    add_standard_soma_organelles,
    apply_morph_target,
    bm_add_cryoem_metaball,
    bm_add_cutaway_dome,
    bm_add_cutaway_tube_shell,
    bm_add_dendritic_spine,
    bm_add_ellipsoid,
    bm_add_organic_cisterna,
    bm_add_sphere,
    bm_add_tube,
    build_dual_morph_coords,
    catmull_rom,
    create_mesh_object,
    export_glb,
    lerp_hex_srgb,
    make_material,
    reset_scene,
)

ARGS = sys.argv[sys.argv.index("--") + 1:]
if not ARGS:
    raise ValueError("Provide output directory after --")
OUT_DIR = Path(ARGS[0]).resolve()
ONLY = None
for i, a in enumerate(ARGS):
    if a == "--only" and i + 1 < len(ARGS):
        ONLY = {s.strip().lower() for s in ARGS[i + 1].split(",") if s.strip()}


def _flatten_pts(pts):
    return [round(c, 4) for p in pts for c in (p.x, p.y, p.z)]


def _clamp01(v):
    return max(0.0, min(1.0, float(v)))


# ==============================================================================
# 1. PSEUDOUNIPOLAR (UNIPOLAR) — DRG SOMATOSENSORY NEURON
# ==============================================================================
def build_pseudounipolar():
    reset_scene()
    y_ax = -0.38
    soma_c = Vector((0.0, 0.94, 0.0))

    ax_pts = catmull_rom([
        (-2.45, y_ax, 0.0), (-1.90, y_ax, 0.0), (-1.10, y_ax + 0.02, 0.01),
        (0.0, y_ax + 0.03, 0.0), (1.10, y_ax + 0.02, -0.01), (2.35, y_ax, 0.0)
    ], 10)
    # Terminate stem cleanly on OUTER bottom surface of soma (soma_c.y - 0.50 = 0.44, NEVER poking inside hollow cavity!)
    stem_pts = catmull_rom([
        (0.0, y_ax + 0.03, 0.0), (0.03, -0.08, -0.02), (-0.02, 0.18, -0.02), (0.0, 0.435, -0.02)
    ], 8)

    # 1. Cutaneous sensory receptor ending WITH 'Compress' 3D mechanoreceptor morph target!
    def build_pacinian(bm_target, comp_st):
        sx = 1.0 + 0.10 * comp_st
        sy = 1.0 - 0.28 * comp_st  # Mechanical touch compresses concentric lamellae vertically!
        sz = 1.0 - 0.12 * comp_st
        for r_lam, tint in [(0.34, "#7db3a5"), (0.25, "#98cbbd"), (0.17, "#b6e0d4")]:
            bm_add_cutaway_dome(
                bm_target, (-2.80, y_ax, 0.0),
                (r_lam * 1.15 * sx, r_lam * 0.85 * sy, r_lam * 0.85 * sz),
                thickness=0.024, cut_dir=(0.08, 0.06, 1.0), cut_dot=0.22, u_segs=26, v_segs=14,
                hex_outer=tint, hex_inner="#5f8f83", hex_rim="#ccebe1", wave_uv=(0.04, 0.5),
            )
        bm_add_tube(
            bm_target, catmull_rom([(-3.04, y_ax, 0.0), (-2.78, y_ax, 0.0), (-2.44, y_ax, 0.0)], 6),
            lambda t: (0.036 + 0.012 * math.sin(math.pi * t)) * (1.0 + 0.12 * comp_st),
            rings=12, hex_tint="#f0b673", wave_fn_t=lambda t: 0.02 + 0.12 * t,
        )
        for dy, dz in [(0.26, -0.10), (-0.28, -0.08), (0.18, 0.14)]:
            tw = catmull_rom([
                (-2.52, y_ax, 0.0),
                (-2.68, y_ax + dy * 0.6 * sy, dz * 0.5 * sz),
                (-2.85, y_ax + dy * sy, dz * sz),
            ], 5)
            bm_add_tube(bm_target, tw, lambda t: 0.024 * (1.0 - 0.55 * t), rings=8, hex_tint="#f5c282",
                        wave_fn_t=lambda t: 0.02 + 0.10 * (1.0 - t))

    bm_rec, rec_morph = build_dual_morph_coords(build_pacinian)
    rec_obj = create_mesh_object(
        "Sensory_receptor_ending", bm_rec,
        make_material("MatRecEnd", "#8ec4b6", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.30),
        "Cutaneous sensory receptor ending", "#8ec4b6", amp=0.05, freq=7.5, seed=1.0,
        extras={"pin_anchor": [-2.82, y_ax + 0.28, 0.12]},
    )
    apply_morph_target(rec_obj, "Compress", rec_morph)

    # 2. Distal trigger zone
    bm_tz = bmesh.new()
    tz_pts = catmull_rom([(-2.45, y_ax, 0.0), (-2.18, y_ax, 0.0), (-1.92, y_ax, 0.0)], 6)
    bm_add_tube(bm_tz, tz_pts, 0.068, rings=16, hex_tint="#f2b85c", wave_fn_t=lambda t: 0.14 + 0.08 * t)
    for k in range(10):
        ang = k * 2.0 * math.pi / 10.0
        px = -2.32 + (k % 3) * 0.14
        bm_add_sphere(bm_tz, (px, y_ax + 0.068 * math.cos(ang), 0.068 * math.sin(ang)), 0.015, segs=7, rings=5, hex_tint="#ffdd85")
    create_mesh_object(
        "Distal_trigger_zone", bm_tz,
        make_material("MatTrig", "#f2b85c", kind="protein", rough_min=0.26, rough_max=0.42, normal_strength=0.28),
        "Distal trigger zone (high Nav density)", "#f2b85c", amp=0.04, freq=9.0, seed=2.0,
        extras={"pin_anchor": [-2.18, y_ax + 0.07, 0.03]},
    )

    # 3. Peripheral & Central axonal processes
    bm_per = bmesh.new()
    per_pts = [p for p in ax_pts if -1.94 <= p.x <= 0.02]
    bm_add_tube(bm_per, per_pts, 0.062, rings=16, hex_tint="#dca478", wave_fn_t=lambda t: 0.22 + 0.30 * t)
    create_mesh_object(
        "Peripheral_process", bm_per,
        make_material("MatPerAx", "#dca478", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Peripheral axonal process (PNS)", "#dca478", amp=0.045, freq=6.5, seed=3.0,
        extras={"pin_anchor": [-1.45, y_ax + 0.06, 0.04],
                "signal_path": _flatten_pts(ax_pts),
                "stem_path": _flatten_pts(stem_pts)},
    )

    bm_cen = bmesh.new()
    cen_pts = [p for p in ax_pts if p.x >= -0.02]
    bm_add_tube(bm_cen, cen_pts, 0.062, rings=16, hex_tint="#dca478", wave_fn_t=lambda t: 0.52 + 0.34 * t)
    create_mesh_object(
        "Central_process", bm_cen,
        make_material("MatCenAx", "#dca478", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Central axonal process (toward CNS)", "#dca478", amp=0.045, freq=6.5, seed=4.0,
        extras={"pin_anchor": [1.55, y_ax + 0.06, 0.04]},
    )

    # 4. Seamless T-junction stem (cap_start=False, cap_end=False, smooth flares both ends, uv1.y = 0.12..0.16!)
    bm_stem = bmesh.new()
    bm_add_tube(
        bm_stem, stem_pts,
        lambda t: 0.068 + 0.042 * ((1.0 - t) ** 3.2) + 0.062 * (t ** 2.6),
        rings=18, cap_start=False, cap_end=False,
        color_fn=lambda t: lerp_hex_srgb("#dca478", "#d49268", t),
        wave_fn_t=lambda t: (0.52, 0.16 - 0.06 * t),
    )
    create_mesh_object(
        "T_junction_stem", bm_stem,
        make_material("MatStem", "#d99a6c", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "T-junction single fused stem", "#d99a6c", amp=0.045, freq=7.0, seed=5.0,
        extras={"pin_anchor": [0.02, 0.08, 0.07]},
    )

    # 5. Cutaway DRG Soma (uv1.y = 0.08 -> passive bypass attenuation in Three.js!)
    bm_soma = bmesh.new()
    bm_add_cutaway_dome(
        bm_soma, soma_c, (0.54, 0.52, 0.50), thickness=0.054, cut_dir=(0.04, -0.04, 1.0),
        cut_dot=0.26, u_segs=42, v_segs=22,
        hex_outer="#d49268", hex_inner="#b87654", hex_rim="#eab488", wave_uv=(0.52, 0.08),
    )
    create_mesh_object(
        "Cell_body_Soma", bm_soma,
        make_material("MatSoma", "#d49268", kind="membrane", rough_min=0.30, rough_max=0.48, normal_strength=0.30),
        "DRG sensory cell body (soma)", "#d49268", amp=0.055, freq=5.5, seed=6.0,
        extras={"pin_anchor": [soma_c.x - 0.38, soma_c.y + 0.34, 0.22]},
    )
    add_standard_soma_organelles(soma_c, soma_r=0.52, seed=1.3, soma_radii=(0.54, 0.52, 0.50))

    # 6. Interlocking Squamous Satellite Glial Capsule hugging the DRG soma continuously (NO separated jelly beans!)
    bm_sat = bmesh.new()
    sat_spans = [(-0.78, 0.14), (0.04, 1.12), (1.02, 2.12), (2.02, 3.10), (3.00, 3.92)]
    for si, (a0, a1) in enumerate(sat_spans):
        rad_off = 0.578 + (0.010 if si % 2 else 0.0)
        pts = [
            soma_c + Vector((
                math.cos(a0 + (a1 - a0) * k / 10.0) * rad_off,
                math.sin(a0 + (a1 - a0) * k / 10.0) * (rad_off - 0.022),
                -0.12 + 0.05 * math.sin(math.pi * k / 10.0),
            ))
            for k in range(11)
        ]
        bm_add_organic_cisterna(
            bm_sat, pts, lambda _t: Vector((0, 0, 1)),
            half_height=0.14, thickness=0.068, end_taper=0.22,
            hex_tint="#6eb5ad" if si % 2 == 0 else "#62aba3", profile_pts=10,
        )
        am = 0.5 * (a0 + a1)
        bm_add_ellipsoid(
            bm_sat, soma_c + Vector((math.cos(am) * (rad_off + 0.036), math.sin(am) * (rad_off + 0.014), -0.07)),
            (0.068, 0.038, 0.044), u_segs=12, v_segs=8, rot_euler=(0, 0, am + 1.57), hex_tint="#447370",
        )
    create_mesh_object(
        "Satellite_glial_cells", bm_sat,
        make_material("MatSat", "#6eb5ad", kind="organelle", rough_min=0.32, rough_max=0.48, normal_strength=0.32),
        "Satellite glial cells (PNS ganglion capsule)", "#6eb5ad", amp=0.055, freq=8.0, seed=7.0,
        extras={"pin_anchor": [soma_c.x + 0.48, soma_c.y + 0.40, 0.02]},
    )

    # 7. Tapered Myelin Sheath Internodes + Curved Hugging Schwann Cell Saddles (NO floating pills / stair-steps!)
    bm_mye = bmesh.new()
    bm_sch = bmesh.new()
    internodes = [(-1.82, -1.04, False), (-0.86, -0.16, True), (0.16, 0.94, False), (1.12, 1.96, False)]
    for idx_in, (x0, x1, is_cut) in enumerate(internodes):
        seg = [Vector((x0 + (x1 - x0) * k / 16.0, y_ax + 0.025 * math.exp(-((x0 + (x1 - x0) * k / 16.0) ** 2) / 1.5), 0.0)) for k in range(17)]
        add_myelin_internode(bm_mye, seg, r_inner=0.068, r_outer=0.148, cutaway=is_cut)
        s_seg = seg[2:-2]
        bm_add_cutaway_tube_shell(
            bm_sch, s_seg,
            outer_radii=lambda t: 0.160 + 0.024 * math.exp(-((t - 0.5) ** 2) / 0.06),
            inner_radii=0.153, rings=12, arc=0.58 * math.pi,
            ang_center=(math.pi + 0.36 * math.pi) if is_cut else (-0.5 * math.pi),
            cap_start=True, cap_end=True, hex_outer="#6fa8a6", hex_inner="#5a9492",
        )
        mid = seg[len(seg) // 2]
        nuc_off = Vector((0.0, 0.164, -0.052)) if is_cut else Vector((0.0, 0.172, 0.004))
        bm_add_ellipsoid(bm_sch, mid + nuc_off, (0.095, 0.026, 0.036), u_segs=12, v_segs=8, hex_tint="#4a6c82")
    create_mesh_object(
        "Myelin_sheath", bm_mye,
        make_material("MatMyelin", "#8ecde0", kind="myelin", rough_min=0.22, rough_max=0.38, normal_strength=0.28),
        "Myelin sheath (PNS Schwann lamellae)", "#8ecde0", amp=0.045, freq=6.0, seed=8.0,
        extras={"pin_anchor": [-0.52, y_ax + 0.14, 0.06], "internode2_x": [-0.86, -0.16]},
    )
    create_mesh_object(
        "Schwann_cells", bm_sch,
        make_material("MatSchwann", "#6fa8a6", kind="membrane", rough_min=0.30, rough_max=0.46, normal_strength=0.28),
        "Schwann cells", "#6fa8a6", amp=0.045, freq=7.0, seed=9.0,
        extras={"pin_anchor": [0.55, y_ax + 0.17, 0.04]},
    )

    # 8. Nodes of Ranvier
    bm_nod = bmesh.new()
    node_xs = [-0.95, 0.0, 1.03]
    node_centers, node_wave_u = [], []
    for nx in node_xs:
        ny = y_ax + 0.025 * math.exp(-(nx * nx) / 1.5)
        node_centers.append(Vector((nx, ny, 0.0)))
        nu = 0.22 + 0.30 * ((nx + 1.92) / 1.92) if nx <= 0 else 0.52 + 0.34 * (nx / 2.35)
        node_wave_u.append(round(nu, 4))
        bm_add_tube(bm_nod, [(nx - 0.075, ny, 0.0), (nx, ny, 0.0), (nx + 0.075, ny, 0.0)], 0.068, rings=14,
                    hex_tint="#f5be66", wave_fn_t=lambda _t, u=nu: u)
        for k in range(8):
            a = k * 2.0 * math.pi / 8.0
            bm_add_sphere(bm_nod, (nx, ny + 0.070 * math.cos(a), 0.070 * math.sin(a)), 0.013, segs=6, rings=5, hex_tint="#ffe18c")
    create_mesh_object(
        "Nodes_of_Ranvier", bm_nod,
        make_material("MatNodes", "#f5be66", kind="protein", rough_min=0.26, rough_max=0.42, normal_strength=0.26),
        "Nodes of Ranvier", "#f5be66", amp=0.035, freq=10.0, seed=10.0,
        extras={"pin_anchor": [-0.95, y_ax + 0.07, 0.03],
                "node_centers": _flatten_pts(node_centers),
                "node_wave_u": node_wave_u},
    )

    # 9. Central dorsal-horn Axon Terminals
    bm_term = bmesh.new()
    for dy, dz in [(0.42, 0.14), (0.14, -0.24), (-0.18, 0.20), (-0.44, -0.14)]:
        tpts = catmull_rom([(2.32, y_ax, 0.0), (2.64, y_ax + dy * 0.55, dz * 0.55), (2.96, y_ax + dy, dz)], 6)
        bm_add_tube(bm_term, tpts, lambda t: 0.044 * (1.0 - 0.52 * t), rings=10, hex_tint="#e08c67",
                    wave_fn_t=lambda t: 0.86 + 0.12 * t)
        bm_add_ellipsoid(bm_term, tpts[-1], (0.092, 0.068, 0.066), u_segs=14, v_segs=10,
                         hex_tint="#f09c72", wave_uv=(0.98, 0.5))
    create_mesh_object(
        "Axon_terminals", bm_term,
        make_material("MatTerm", "#e6946c", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.28),
        "Central axon terminals (spinal dorsal horn)", "#e6946c", amp=0.045, freq=8.0, seed=11.0,
        extras={"pin_anchor": [2.96, y_ax + 0.42, 0.18]},
    )

    export_glb(OUT_DIR, "neuron-type-pseudounipolar.glb")


# ==============================================================================
# 2. BIPOLAR — RETINAL / OLFACTORY SPECIAL SENSORY NEURON
# ==============================================================================
def build_bipolar():
    reset_scene()
    soma_c = Vector((0.0, 0.0, 0.0))
    sig_pts = catmull_rom([(-2.65, 0.0, 0.0), (-1.40, 0.03, 0.0), (0.0, 0.0, 0.0), (1.35, -0.02, 0.0), (2.60, 0.0, 0.0)], 10)

    # 1. True Fusiform Spindle Cutaway Soma WITH smooth spatial-gradient UVWave.x (0.40 -> 0.60)!
    bm_soma = bmesh.new()
    def spindle_lump(d):
        # Smooth polar elongation tapering gracefully toward the -X / +X poles
        return 1.0 + 0.14 * (abs(d.x) ** 2.2) - 0.06 * (abs(d.y) ** 1.5)
    bm_add_cutaway_dome(
        bm_soma, soma_c, (0.72, 0.46, 0.44), thickness=0.048, cut_dir=(0.0, 0.04, 1.0),
        cut_dot=0.26, u_segs=44, v_segs=22, lump_fn=spindle_lump,
        hex_outer="#d4936a", hex_inner="#b87654", hex_rim="#eab488",
        wave_uv_fn=lambda p: (0.40 + 0.20 * _clamp01((p.x + 0.72) / 1.44), 0.5),
    )
    create_mesh_object(
        "Cell_body_Soma", bm_soma,
        make_material("MatSoma", "#d4936a", kind="membrane", rough_min=0.30, rough_max=0.48, normal_strength=0.30),
        "Fusiform bipolar cell body (soma)", "#d4936a", amp=0.055, freq=5.5, seed=1.0,
        extras={"pin_anchor": [0.0, 0.45, 0.12], "signal_path": _flatten_pts(sig_pts)},
    )
    add_standard_soma_organelles(soma_c, soma_r=0.44, seed=2.4, soma_radii=(0.70, 0.45, 0.43))

    # 2. Smoothly Flared Receptive Dendritic Pole (-X, anchored flush on outer soma pole — zero butt-joint pinch!)
    bm_den = bmesh.new()
    shaft = catmull_rom([(-0.74, 0.0, -0.02), (-1.36, 0.02, -0.01), (-1.98, 0.0, 0.0)], 9)
    bm_add_tube(
        bm_den, shaft, lambda t: 0.165 * ((1.0 - t) ** 1.85) + 0.052, rings=18, cap_start=False,
        color_fn=lambda t: lerp_hex_srgb("#d4936a", "#e6b07e", t),
        wave_fn_t=lambda t: 0.40 - 0.24 * t,
    )
    bm_add_ellipsoid(bm_den, (-2.04, 0.0, 0.0), (0.14, 0.12, 0.12), u_segs=16, v_segs=12,
                     hex_tint="#f0bc82", wave_uv=(0.14, 0.5))
    for k in range(9):
        ang = k * 2.0 * math.pi / 9.0
        ca, sa = math.cos(ang), math.sin(ang)
        cil = catmull_rom([
            (-2.10, 0.05 * ca, 0.05 * sa),
            (-2.34, 0.26 * ca + 0.05 * sa, 0.20 * sa),
            (-2.58 - 0.10 * (k % 2), 0.46 * ca - 0.04 * sa, 0.30 * sa),
            (-2.74 - 0.08 * (k % 2), 0.54 * ca + 0.03 * sa, 0.34 * sa),
        ], 5)
        bm_add_tube(bm_den, cil, lambda t: 0.024 * (1.0 - 0.65 * t), rings=8, hex_tint="#f7cb8f",
                    wave_fn_t=lambda t: 0.14 - 0.12 * t)
    create_mesh_object(
        "Receptive_dendrite", bm_den,
        make_material("MatRecDen", "#e6b07e", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Single receptive dendrite & sensory tuft", "#e6b07e", amp=0.045, freq=7.0, seed=2.0,
        extras={"pin_anchor": [-1.55, 0.08, 0.04]},
    )

    # 3. Smoothly Flared Single Unmyelinated Output Axon (+X)
    bm_ax = bmesh.new()
    ax_p = catmull_rom([(0.74, 0.0, -0.02), (1.38, -0.02, -0.01), (2.12, 0.0, 0.0)], 9)
    bm_add_tube(
        bm_ax, ax_p, lambda t: 0.152 * ((1.0 - t) ** 1.95) + 0.046, rings=18, cap_start=False,
        color_fn=lambda t: lerp_hex_srgb("#d4936a", "#dda16f", t),
        wave_fn_t=lambda t: 0.60 + 0.28 * t,
    )
    create_mesh_object(
        "Bipolar_axon", bm_ax,
        make_material("MatBipAx", "#dda16f", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Single unmyelinated output axon", "#dda16f", amp=0.045, freq=7.0, seed=3.0,
        extras={"pin_anchor": [1.42, 0.06, 0.04]},
    )

    # 4. Output Axon Terminals WITH Iconic Cutaway Retinal Synaptic Ribbon + Tethered Vesicles!
    bm_term = bmesh.new()
    for idx_t, (dy, dz) in enumerate([(0.34, 0.12), (0.04, -0.22), (-0.30, 0.18), (-0.12, -0.04)]):
        tp = catmull_rom([(2.10, 0.0, 0.0), (2.38, dy * 0.58, dz * 0.58), (2.64, dy, dz)], 6)
        if idx_t == 0:
            # Hero cutaway synaptic ribbon bouton!
            neck = tp[:-2]
            bm_add_tube(bm_term, neck, lambda t: 0.038 * (1.0 - 0.30 * t), rings=10, cap_end=False,
                        hex_tint="#e3926b", wave_fn_t=lambda t: 0.88 + 0.08 * t)
            tip = tp[-1]
            bm_add_cutaway_dome(
                bm_term, tip, (0.135, 0.115, 0.110), thickness=0.018, cut_dir=(0.06, 0.04, 1.0),
                cut_dot=0.24, u_segs=24, v_segs=12,
                hex_outer="#f2a278", hex_inner="#b86c48", hex_rim="#f7c09e", wave_uv=(0.98, 0.5),
            )
            # Electron-dense ribbon bar + tethered synaptic vesicles inside the cutaway!
            bm_add_organic_cisterna(
                bm_term, [tip + Vector((0.02, -0.042, -0.01)), tip + Vector((0.03, 0.0, -0.01)), tip + Vector((0.02, 0.042, -0.01))],
                lambda _t: Vector((0, 0, 1)), half_height=0.014, thickness=0.012, end_taper=0.75, hex_tint="#ffe07a", profile_pts=6,
            )
            for vy in (-0.032, 0.0, 0.032):
                for vx in (-0.008, 0.052):
                    bm_add_sphere(bm_term, tip + Vector((vx, vy, 0.008)), 0.014, segs=8, rings=6, hex_tint="#ffb375", wave_uv=(0.98, 0.5))
        else:
            bm_add_tube(bm_term, tp, lambda t: 0.036 * (1.0 - 0.45 * t), rings=10, hex_tint="#e3926b",
                        wave_fn_t=lambda t: 0.88 + 0.10 * t)
            bm_add_ellipsoid(bm_term, tp[-1], (0.082, 0.064, 0.062), u_segs=14, v_segs=10,
                             hex_tint="#f2a278", wave_uv=(0.98, 0.5))
    create_mesh_object(
        "Axon_terminals", bm_term,
        make_material("MatTerm", "#e89870", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.28),
        "Output synaptic terminals (ribbon / bulb)", "#e89870", amp=0.045, freq=8.0, seed=4.0,
        extras={"pin_anchor": [2.64, 0.42, 0.16]},
    )

    # 5. Sculpted Branched Müller / Sustentacular Glial Sheaths (replaces floating smooth sausages!)
    bm_gl = bmesh.new()
    for side in (-1.0, 1.0):
        gpts = catmull_rom([
            (-1.64, side * 0.22, -0.24), (-0.86, side * 0.48, -0.30),
            (0.0, side * 0.54, -0.28), (0.86, side * 0.46, -0.30), (1.64, side * 0.20, -0.24),
        ], 8)
        bm_add_organic_cisterna(
            bm_gl, gpts, lambda _t: Vector((0.0, 0.25 * side, 0.96)),
            half_height=0.095, thickness=0.056, end_taper=0.24, hex_tint="#6eb8c4", profile_pts=10,
        )
        # Fine glial lamellar tendrils cupping the dendrite & axon shafts
        for gx in (-0.95, 0.95):
            tend = catmull_rom([(gx, side * 0.44, -0.28), (gx * 1.05, side * 0.22, -0.18), (gx * 1.10, side * 0.08, -0.06)], 4)
            bm_add_tube(bm_gl, tend, lambda t: 0.026 * (1.0 - 0.60 * t) + 0.008, rings=8, hex_tint="#7dc7d4")
        bm_add_ellipsoid(bm_gl, (0.0, side * 0.54, -0.23), (0.12, 0.052, 0.048), u_segs=12, v_segs=8, hex_tint="#447b8c")
    create_mesh_object(
        "Supporting_glial_sheath", bm_gl,
        make_material("MatSupGlia", "#6eb8c4", kind="organelle", rough_min=0.32, rough_max=0.48, normal_strength=0.32),
        "Supporting glial cells (Müller / sustentacular)", "#6eb8c4", amp=0.05, freq=6.5, seed=5.0,
        extras={"pin_anchor": [0.0, 0.62, -0.22]},
    )

    export_glb(OUT_DIR, "neuron-type-bipolar.glb")


# ==============================================================================
# 3. ANAXONIC — RETINAL AMACRINE / LOCAL MODULATORY NEURON (ZERO AXON)
# ==============================================================================
def build_anaxonic():
    reset_scene()
    soma_c = Vector((0.0, 0.0, 0.0))

    # 1. Compact spherical cutaway Soma with spatial-gradient UVWave.x from upper-left input (148 deg) across soma!
    stim_dir = Vector((math.cos(math.radians(148)), math.sin(math.radians(148)), 0.0))
    bm_soma = bmesh.new()
    bm_add_cutaway_dome(
        bm_soma, soma_c, (0.50, 0.48, 0.46), thickness=0.046, cut_dir=(0.0, 0.04, 1.0),
        cut_dot=0.28, u_segs=42, v_segs=20,
        hex_outer="#d4936a", hex_inner="#b87654", hex_rim="#eab488",
        wave_uv_fn=lambda p: (0.42 + 0.06 * _clamp01(0.5 - p.dot(stim_dir) / 0.96), 0.5),
    )
    create_mesh_object(
        "Cell_body_Soma", bm_soma,
        make_material("MatSoma", "#d4936a", kind="membrane", rough_min=0.30, rough_max=0.48, normal_strength=0.30),
        "Anaxonic cell body (no axon hillock)", "#d4936a", amp=0.055, freq=5.5, seed=1.0,
        extras={"pin_anchor": [0.0, 0.46, 0.14]},
    )
    add_standard_soma_organelles(soma_c, soma_r=0.46, seed=3.1, soma_radii=(0.50, 0.48, 0.46))

    # 2. Symmetric radiating Neurites seated FLUSH on outer soma wall (zero 12-o'clock gap, zero 7-o'clock inner poke!)
    bm_neu = bmesh.new()
    bm_btn = bmesh.new()
    angles_deg = [148, 96, 38, -12, -62, -118, -166]
    branch_paths = []
    excited_path = None
    opposite_path = None

    for idx_b, deg in enumerate(angles_deg):
        rad = math.radians(deg)
        d = Vector((math.cos(rad), math.sin(rad), 0.0))
        perp = Vector((-d.y, d.x, 0.0))
        z_bias = -0.14 if idx_b % 2 == 0 else -0.07
        # Seat root cleanly inside the solid posterior soma wall (z=-0.15 -> ZERO black rim crescent gap AND zero front bowl poke!)
        r_surf = 1.0 / math.hypot(d.x / 0.455, d.y / 0.436)
        p0 = Vector((d.x * r_surf, d.y * r_surf, -0.15))
        p1 = d * 0.96 + perp * 0.11 + Vector((0, 0, z_bias))
        p2 = d * 1.48 - perp * 0.05 + Vector((0, 0, z_bias * 1.15))
        main = catmull_rom([p0, p1, p2], 7)
        if idx_b == 0:
            excited_path = list(reversed(main))
        elif idx_b == 3:
            opposite_path = main
        branch_paths.append(main)

        def _w_main(t, excited=(idx_b == 0)):
            return (0.42 - 0.40 * t) if excited else (0.48 + 0.34 * t)

        bm_add_tube(
            bm_neu, main,
            lambda t: (0.095 * ((1.0 - t) ** 1.45) + 0.028) * (1.0 + 0.32 * math.exp(-t / 0.09)),
            rings=14, cap_start=False,
            color_fn=lambda t: lerp_hex_srgb("#d4936a", "#e4b282", t),
            wave_fn_t=_w_main,
        )
        # Smooth junction bead at Y-fork + dichotomous sub-branches
        fork = main[-1]
        bm_add_sphere(bm_neu, fork, 0.030, segs=8, rings=6, hex_tint="#e4b282", wave_uv=(0.16 if idx_b == 0 else 0.80, 0.5))
        for sign in (-1.0, 1.0):
            tip = fork + (d * 0.62 + perp * (0.38 * sign)) + Vector((0, 0, sign * 0.10 - 0.04))
            sub = catmull_rom([fork, fork.lerp(tip, 0.5) + perp * (0.09 * sign), tip], 5)
            bm_add_tube(bm_neu, sub, lambda t: 0.032 * (1.0 - 0.56 * t) + 0.011, rings=8, cap_start=False,
                        hex_tint="#e4b282",
                        wave_fn_t=lambda t, ex=(idx_b == 0): (0.16 - 0.14 * t) if ex else (0.80 + 0.18 * t))
            for bpt, bu in [(sub[-1], 0.02 if idx_b == 0 else 0.96), (sub[len(sub) // 2], 0.10 if idx_b == 0 else 0.88)]:
                bm_add_ellipsoid(bm_btn, bpt, (0.052, 0.048, 0.046), u_segs=10, v_segs=8,
                                 hex_tint="#f2a472", wave_uv=(bu, 0.5))

    sig_pts = (excited_path or []) + [soma_c] + (opposite_path or [])
    create_mesh_object(
        "Anaxonic_neurites", bm_neu,
        make_material("MatAnaxNeu", "#e2ae7e", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Symmetric dendrite-like neurites (no axon)", "#e2ae7e", amp=0.045, freq=6.5, seed=2.0,
        extras={"pin_anchor": [-1.15, 0.72, -0.06],
                "signal_path": _flatten_pts(sig_pts),
                "branch_paths": [_flatten_pts(bp) for bp in branch_paths]},
    )
    create_mesh_object(
        "Dendrodendritic_boutons", bm_btn,
        make_material("MatDD", "#f2a472", kind="membrane", rough_min=0.26, rough_max=0.44, normal_strength=0.28),
        "Reciprocal dendrodendritic synaptic boutons", "#f2a472", amp=0.045, freq=9.0, seed=3.0,
        extras={"pin_anchor": [1.75, 0.35, -0.06]},
    )

    bm_gl = bmesh.new()
    for a_deg in (68, 198, -50):
        a = math.radians(a_deg)
        gpts = catmull_rom([
            (0.45 * math.cos(a), 0.45 * math.sin(a), -0.44),
            (1.15 * math.cos(a + 0.16), 1.15 * math.sin(a + 0.16), -0.42),
            (1.85 * math.cos(a - 0.08), 1.85 * math.sin(a - 0.08), -0.36),
        ], 6)
        bm_add_tube(bm_gl, gpts, lambda t: 0.044 * math.sin(math.pi * max(0.05, min(0.95, t))) ** 0.5 + 0.014,
                    rings=10, hex_tint="#6eb8c4")
    create_mesh_object(
        "Supporting_glial_sheath", bm_gl,
        make_material("MatSupGlia", "#6eb8c4", kind="organelle", rough_min=0.32, rough_max=0.48, normal_strength=0.30),
        "Perisynaptic retinal / glial processes", "#6eb8c4", amp=0.045, freq=6.0, seed=4.0,
        extras={"pin_anchor": [0.55, 1.18, -0.38]},
    )

    export_glb(OUT_DIR, "neuron-type-anaxonic.glb")


# ==============================================================================
# 4. CORTICAL PYRAMIDAL NEURON (LAYER V UMN + MULTI-ARM CNS OLIGODENDROCYTE)
# ==============================================================================
def build_pyramidal():
    reset_scene()
    soma_c = Vector((-0.35, 0.16, 0.0))

    # 1. Triangular / Conical Pyramidal Cutaway Soma with spatial-gradient UVWave.x (0.28 top -> 0.31 bottom)!
    bm_soma = bmesh.new()
    def pyr_lump(d):
        y_n = d.y
        if y_n > 0.0:
            return 1.0 - 0.24 * (y_n ** 1.3) + 0.14 * (y_n ** 3.0)
        return 1.0 + 0.16 * (abs(y_n) ** 1.1) - 0.12 * max(0.0, -y_n - 0.55)
    bm_add_cutaway_dome(
        bm_soma, soma_c, (0.56, 0.62, 0.50), thickness=0.052, cut_dir=(0.04, 0.02, 1.0),
        cut_dot=0.26, u_segs=42, v_segs=22, lump_fn=pyr_lump,
        hex_outer="#d49268", hex_inner="#b87654", hex_rim="#eab488",
        wave_uv_fn=lambda p: (0.28 + 0.03 * _clamp01((soma_c.y + 0.62 - p.y) / 1.24), 0.5),
    )
    create_mesh_object(
        "Cell_body_Soma", bm_soma,
        make_material("MatSoma", "#d49268", kind="membrane", rough_min=0.30, rough_max=0.48, normal_strength=0.30),
        "Pyramidal cell body (Layer V cortex)", "#d49268", amp=0.055, freq=5.5, seed=1.0,
        extras={"pin_anchor": [soma_c.x - 0.42, soma_c.y - 0.26, 0.24]},
    )
    add_standard_soma_organelles(soma_c + Vector((0.0, -0.05, 0.0)), soma_r=0.47, seed=4.2, soma_radii=(0.54, 0.58, 0.48))

    # 2. Towering Spine-Studded Apical Dendrite + Branched Obliques + Layer I Tuft (uv1.y = 0.90 -> Ca2+ plateau glow!)
    bm_ap = bmesh.new()
    ap_trunk = catmull_rom([
        (soma_c.x, soma_c.y + 0.57, -0.03),
        (soma_c.x - 0.05, soma_c.y + 1.02, -0.02),
        (soma_c.x + 0.04, soma_c.y + 1.44, 0.0),
        (soma_c.x, soma_c.y + 1.74, 0.0),
    ], 7)
    bm_add_tube(
        bm_ap, ap_trunk, lambda t: 0.140 * ((1.0 - t) ** 1.60) + 0.036, rings=14, cap_start=False,
        color_fn=lambda t: lerp_hex_srgb("#d49268", "#e8b482", t),
        wave_fn_t=lambda t: (0.28 - 0.22 * t, 0.90),
    )
    for bi, (frac, side, dz) in enumerate([(0.32, -1.0, -0.08), (0.48, 1.0, 0.10), (0.66, -1.0, 0.08), (0.80, 1.0, -0.10)]):
        idx = int(frac * (len(ap_trunk) - 1))
        p0 = ap_trunk[idx]
        p1 = p0 + Vector((side * 0.48, 0.16, dz))
        p2 = p0 + Vector((side * 0.92, 0.44, dz * 1.4))
        ob = catmull_rom([p0, p1, p2], 5)
        bm_add_tube(bm_ap, ob, lambda t: 0.036 * (1.0 - 0.65 * t) + 0.010, rings=8, cap_start=False, hex_tint="#e8b482",
                    wave_fn_t=lambda t, f=frac: (0.22 - 0.16 * f - 0.05 * t, 0.90))
        ob_fork = catmull_rom([ob[len(ob) // 2], ob[len(ob) // 2] + Vector((side * 0.24, 0.26, -dz)), ob[len(ob) // 2] + Vector((side * 0.42, 0.44, -dz * 1.4))], 4)
        bm_add_tube(bm_ap, ob_fork, lambda t: 0.020 * (1.0 - 0.60 * t) + 0.008, rings=7, cap_start=False, hex_tint="#edc08e",
                    wave_fn_t=lambda t: (0.10, 0.90))
        for sf in (0.38, 0.76):
            sp = ob[int(sf * (len(ob) - 1))]
            bm_add_dendritic_spine(bm_ap, sp, (side * 0.3, 0.9, 0.2), scale=0.88, wave_uv=(0.10, 0.90))
    top = ap_trunk[-1]
    for dx, dy, dz in [(-1.05, 0.36, 0.12), (-0.48, 0.48, -0.16), (0.04, 0.50, 0.14), (0.58, 0.46, -0.14), (1.08, 0.34, 0.10)]:
        tf = catmull_rom([top, top + Vector((dx * 0.50, dy * 0.55, dz * 0.5)), top + Vector((dx, dy, dz))], 5)
        bm_add_tube(bm_ap, tf, lambda t: 0.032 * (1.0 - 0.65 * t) + 0.009, rings=8, cap_start=False, hex_tint="#edc08e",
                    wave_fn_t=lambda t: (0.08 - 0.06 * t, 0.90))
        bm_add_dendritic_spine(bm_ap, tf[len(tf) // 2], (0.0, 0.9, 0.3), scale=0.90, wave_uv=(0.04, 0.90))
    create_mesh_object(
        "Apical_dendrite", bm_ap,
        make_material("MatApical", "#e8b482", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Apical dendrite & Layer I tuft", "#e8b482", amp=0.045, freq=7.0, seed=2.0,
        extras={"pin_anchor": [soma_c.x + 0.05, soma_c.y + 1.35, 0.06],
                "apical_path": _flatten_pts(list(reversed(ap_trunk)))},
    )

    # 3. Skirt of Curved Basal Dendrites — right-side dendrites sweep cleanly ABOVE Oligodendrocyte & neighbor myelin (ZERO collision!)
    bm_bas = bmesh.new()
    basal_dirs = [
        (-0.92, -0.22, -0.16), (-0.76, -0.58, 0.12), (-0.82, -0.42, -0.45),
        (0.96, -0.06, -0.12), (0.90, -0.24, 0.16), (0.86, -0.18, -0.44),
    ]
    for di, raw in enumerate(basal_dirs):
        d = Vector(raw).normalized()
        p0 = soma_c + Vector((math.copysign(0.49, d.x), -0.32, -0.06))
        p1 = p0 + d * 0.48 + Vector((0.0, 0.08, 0.0))
        p2 = p0 + d * (0.98 if d.x > 0 else 1.12) + Vector((0.0, -0.08 if d.x > 0 else -0.18, 0.08 * (1 if di % 2 else -1)))
        bp = catmull_rom([p0, p1, p2], 5)
        bm_add_tube(bm_bas, bp, lambda t: 0.064 * ((1.0 - t) ** 1.35) + 0.013, rings=10, cap_start=False,
                    color_fn=lambda t: lerp_hex_srgb("#d49268", "#e2ad7d", t),
                    wave_fn_t=lambda t: 0.28 - 0.18 * t)
        bm_add_dendritic_spine(bm_bas, bp[len(bp) // 2], (0.0, 0.8, 0.4), scale=0.84, wave_uv=(0.18, 0.5))
    create_mesh_object(
        "Basal_dendrites", bm_bas,
        make_material("MatBasal", "#e0a978", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Basal dendritic skirt", "#e0a978", amp=0.045, freq=7.0, seed=3.0,
        extras={"pin_anchor": [soma_c.x - 1.05, soma_c.y - 0.52, 0.02]},
    )

    # 4. Axon Hillock + AIS cleanly BELOW outer bottom soma wall (soma_c.y - 0.625 -> ZERO yellow cap inside soma bowl!)
    ax_full = catmull_rom([
        (soma_c.x, soma_c.y - 0.625, -0.03),
        (soma_c.x + 0.02, soma_c.y - 0.94, -0.02),
        (soma_c.x + 0.18, soma_c.y - 1.52, 0.0),
        (soma_c.x + 0.74, soma_c.y - 1.98, 0.0),
        (soma_c.x + 1.58, soma_c.y - 2.02, 0.0),
        (soma_c.x + 2.38, soma_c.y - 1.94, 0.0),
    ], 10)
    bm_ais = bmesh.new()
    ais_pts = ax_full[:9]
    bm_add_tube(bm_ais, ais_pts, lambda t: 0.135 * ((1.0 - t) ** 1.85) + 0.054, rings=16, cap_start=False,
                color_fn=lambda t: lerp_hex_srgb("#d49268", "#f0b65c", min(1.0, t * 2.2)),
                wave_fn_t=lambda t: 0.31 + 0.08 * t)
    create_mesh_object(
        "Axon_initial_segment", bm_ais,
        make_material("MatAIS", "#f0b65c", kind="protein", rough_min=0.26, rough_max=0.42, normal_strength=0.26),
        "Axon hillock & initial segment (AIS)", "#f0b65c", amp=0.04, freq=9.0, seed=4.0,
        extras={"pin_anchor": [ais_pts[4].x - 0.06, ais_pts[4].y, 0.06]},
    )

    bm_ax = bmesh.new()
    ax_body = ax_full[8:]
    bm_add_tube(bm_ax, ax_body, 0.054, rings=14, cap_start=False, hex_tint="#dca478",
                wave_fn_t=lambda t: 0.39 + 0.51 * t)
    create_mesh_object(
        "Axon_axolemma", bm_ax,
        make_material("MatAxon", "#dca478", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Corticospinal projection axon (CNS)", "#dca478", amp=0.045, freq=6.0, seed=5.0,
        extras={"pin_anchor": [ax_body[len(ax_body) // 2].x, ax_body[len(ax_body) // 2].y - 0.06, 0.04],
                "signal_path": _flatten_pts(ax_full)},
    )

    # Separate non-excitable Neighboring_CNS_axon mesh (positioned cleanly clear of ALL basal dendrites, never falsely glows in Stage 1!)
    neighbor_ax = [Vector((0.88 + 1.24 * k / 12.0, -1.08 + 0.06 * k / 12.0, -0.22)) for k in range(13)]
    bm_nax = bmesh.new()
    bm_add_tube(bm_nax, neighbor_ax, 0.044, rings=12, hex_tint="#c29a7c")
    create_mesh_object(
        "Neighboring_CNS_axon", bm_nax,
        make_material("MatNeighborAx", "#c29a7c", kind="membrane", rough_min=0.30, rough_max=0.46, normal_strength=0.26),
        "Neighboring CNS axon (shared oligodendrocyte)", "#c29a7c", amp=0.04, freq=6.0, seed=5.5,
        extras={"pin_anchor": [1.45, -1.04, -0.20]},
    )

    # 5. Sculpted CNS OLIGODENDROCYTE (metaball-blended organic cell body + 3 flared arms -> ZERO faceted nucleus or butt-joint seams!)
    bm_mye = bmesh.new()
    bm_oligo = bmesh.new()
    seg1 = ax_body[3:15]
    seg2 = ax_body[19:33]
    add_myelin_internode(bm_mye, seg1, r_inner=0.060, r_outer=0.132, cutaway=True, hex_outer="#89c9de", hex_inner="#b8e7f4")
    add_myelin_internode(bm_mye, seg2, r_inner=0.060, r_outer=0.132, cutaway=False, hex_outer="#89c9de")
    neighbor_pts = neighbor_ax[2:11]
    add_myelin_internode(bm_mye, neighbor_pts, r_inner=0.050, r_outer=0.114, cutaway=False, hex_outer="#7db9cf")

    oligo_c = Vector((1.06, -1.48, -0.14))
    bm_add_cryoem_metaball(bm_oligo, [
        {"pos": oligo_c, "r": 0.22, "kind": "ELLIPSOID", "size": (0.24, 0.19, 0.17)},
        {"pos": oligo_c + Vector((-0.15, 0.05, 0.02)), "r": 0.115},
        {"pos": oligo_c + Vector((0.02, -0.14, 0.03)), "r": 0.115},
        {"pos": oligo_c + Vector((0.12, 0.13, -0.02)), "r": 0.110},
    ], resolution=0.026, smooth_iters=3, hex_tint="#5da3ab")
    for tgt in [seg1[len(seg1) // 2], seg2[len(seg2) // 2], neighbor_pts[len(neighbor_pts) // 2]]:
        arm = catmull_rom([oligo_c, oligo_c.lerp(tgt, 0.45) + Vector((0.0, 0.06, 0.03)), tgt], 6)
        bm_add_tube(bm_oligo, arm, lambda t: 0.056 * ((1.0 - t) ** 1.35) + 0.020 + 0.018 * (t ** 3.0),
                    rings=12, cap_start=False, cap_end=False, hex_tint="#6bb3bb")
    create_mesh_object(
        "Oligodendrocyte", bm_oligo,
        make_material("MatOligo", "#5da3ab", kind="organelle", rough_min=0.30, rough_max=0.48, normal_strength=0.32),
        "Oligodendrocyte (myelinates multiple CNS axons)", "#5da3ab", amp=0.055, freq=8.0, seed=6.0,
        extras={"pin_anchor": [oligo_c.x + 0.16, oligo_c.y + 0.12, 0.04]},
    )
    create_mesh_object(
        "Myelin_sheath", bm_mye,
        make_material("MatMyelin", "#89c9de", kind="myelin", rough_min=0.22, rough_max=0.38, normal_strength=0.28),
        "CNS myelin sheath (oligodendrocyte wraps)", "#89c9de", amp=0.045, freq=6.0, seed=7.0,
        extras={"pin_anchor": [seg1[5].x - 0.12, seg1[5].y, 0.08],
                "internode2_x": [round(seg1[0].x, 4), round(seg1[-1].x, 4)]},
    )

    # 6. Nodes of Ranvier
    bm_nod = bmesh.new()
    n1, n2 = ax_body[17], ax_body[35]
    node_centers = [n1, n2]
    node_wave_u = [round(0.39 + 0.51 * (17 / len(ax_body)), 4), round(0.39 + 0.51 * (35 / len(ax_body)), 4)]
    for nc, nu in zip(node_centers, node_wave_u):
        bm_add_sphere(bm_nod, nc, 0.068, segs=12, rings=8, hex_tint="#f5be66", wave_uv=(nu, 0.5))
    create_mesh_object(
        "Nodes_of_Ranvier", bm_nod,
        make_material("MatNodes", "#f5be66", kind="protein", rough_min=0.26, rough_max=0.42, normal_strength=0.26),
        "Nodes of Ranvier", "#f5be66", amp=0.035, freq=10.0, seed=8.0,
        extras={"pin_anchor": [n1.x, n1.y - 0.06, 0.04],
                "node_centers": _flatten_pts(node_centers),
                "node_wave_u": node_wave_u},
    )

    # 7. Descending Axon Terminals
    bm_term = bmesh.new()
    end_p = ax_full[-1]
    for dy, dz in [(0.32, 0.12), (0.06, -0.22), (-0.26, 0.16), (-0.42, -0.10)]:
        tp = catmull_rom([end_p, end_p + Vector((0.30, dy * 0.55, dz * 0.55)), end_p + Vector((0.60, dy, dz))], 5)
        bm_add_tube(bm_term, tp, lambda t: 0.040 * (1.0 - 0.52 * t), rings=9, hex_tint="#e3926b",
                    wave_fn_t=lambda t: 0.90 + 0.09 * t)
        bm_add_ellipsoid(bm_term, tp[-1], (0.082, 0.062, 0.060), u_segs=12, v_segs=8, hex_tint="#f2a278", wave_uv=(0.99, 0.5))
    create_mesh_object(
        "Axon_terminals", bm_term,
        make_material("MatTerm", "#e89870", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.28),
        "Corticospinal axon terminals", "#e89870", amp=0.045, freq=8.0, seed=9.0,
        extras={"pin_anchor": [end_p.x + 0.58, end_p.y + 0.30, 0.14]},
    )

    export_glb(OUT_DIR, "neuron-type-pyramidal.glb")


# ==============================================================================
# 5. CEREBELLAR PURKINJE NEURON (FLAT 2D-PLANAR CORAL FAN + PARALLEL & CLIMBING)
# ==============================================================================
def build_purkinje():
    reset_scene()
    soma_c = Vector((0.0, -0.58, 0.0))

    # 1. Flask / Pear-Shaped Cutaway Soma with spatial-gradient UVWave.x (0.43 top -> 0.46 bottom)!
    bm_soma = bmesh.new()
    def pear_lump(d):
        return 1.0 - 0.18 * max(0.0, d.y) + 0.12 * max(0.0, -d.y)
    bm_add_cutaway_dome(
        bm_soma, soma_c, (0.48, 0.54, 0.44), thickness=0.048, cut_dir=(0.0, 0.04, 1.0),
        cut_dot=0.26, u_segs=42, v_segs=20, lump_fn=pear_lump,
        hex_outer="#d49268", hex_inner="#b87654", hex_rim="#eab488",
        wave_uv_fn=lambda p: (0.43 + 0.03 * _clamp01((soma_c.y + 0.52 - p.y) / 1.06), 0.5),
    )
    create_mesh_object(
        "Cell_body_Soma", bm_soma,
        make_material("MatSoma", "#d49268", kind="membrane", rough_min=0.30, rough_max=0.48, normal_strength=0.30),
        "Flask-shaped Purkinje cell body", "#d49268", amp=0.055, freq=5.5, seed=1.0,
        extras={"pin_anchor": [-0.36, soma_c.y - 0.18, 0.22]},
    )
    add_standard_soma_organelles(soma_c + Vector((0.0, -0.05, 0.0)), soma_r=0.43, seed=5.1, soma_radii=(0.46, 0.50, 0.42))

    # 2. Iconic Flat 2D-Planar Coral Fan (smooth flared neck + rounded fork fillets -> ZERO rim plug or black fork creases!)
    bm_fan = bmesh.new()
    primary_trunk_samples = []  # (center_pt, radius) for strictly external Climbing_fiber coil!

    def grow_branch(p0, angle_deg, length, radius, depth, max_depth, trace_climb=False):
        rad = math.radians(angle_deg)
        sway = 0.06 * length * math.sin(depth * 1.9 + angle_deg * 0.07)
        p1 = p0 + Vector((math.cos(rad) * length * 0.52 - math.sin(rad) * sway,
                          math.sin(rad) * length * 0.52 + math.cos(rad) * sway,
                          0.014 * math.sin(depth * 2.1 + angle_deg)))
        p2 = p0 + Vector((math.cos(rad) * length, math.sin(rad) * length, 0.012 * math.cos(depth * 1.7 + angle_deg)))
        # Keep primary trunk smoothly easing toward z=0 as it rises out of posterior pear apex
        if depth == 0:
            p1 = Vector((p1.x, p1.y, -0.05))
            p2 = Vector((p2.x, p2.y, 0.0))
        pts = catmull_rom([p0, p1, p2], 5)
        u_far = max(0.02, 0.42 - (depth + 1) * 0.075)
        u_near = max(0.04, 0.42 - depth * 0.075)
        tag_y = 0.90 if depth <= 2 else 0.50

        def _rad_fn(t):
            base = radius * (1.0 - 0.28 * t)
            if depth == 0:
                base *= 1.0 + 0.30 * math.exp(-t / 0.18)  # Smooth organic neck flare anchored into posterior pear wall
            return base

        bm_add_tube(
            bm_fan, pts, _rad_fn, rings=max(7, 14 - depth * 2),
            cap_start=False, cap_end=(depth == max_depth),
            color_fn=lambda t: lerp_hex_srgb("#d49268", "#f0c28c", min(1.0, (depth + t) / (max_depth + 1))),
            wave_fn_t=lambda t: (u_near + (u_far - u_near) * t, tag_y),
        )
        if trace_climb:
            for k, pt in enumerate(pts):
                if k == 0 and len(primary_trunk_samples) > 0:
                    continue
                primary_trunk_samples.append((pt, _rad_fn(k / (len(pts) - 1))))

        # Rounded organic fork node fillet (eliminates black pinched V-seam triangles at bifurcations!)
        if depth < max_depth:
            bm_add_sphere(bm_fan, p2, radius * 0.74, segs=8, rings=6,
                          hex_tint="#e3ab79" if depth <= 1 else "#edc08d", wave_uv=(u_far, tag_y))
        if depth >= 3:
            mid = pts[len(pts) // 2]
            bm_add_dendritic_spine(bm_fan, mid, (-math.sin(rad) * 0.6, math.cos(rad) * 0.6, 0.5),
                                   scale=0.58, hex_tint="#f5cb96", wave_uv=(u_far, 0.5))
        if depth < max_depth:
            spread = 32.0 - depth * 3.5
            len_f = 0.77 if depth < 2 else 0.74
            r_f = 0.68
            grow_branch(p2, angle_deg + spread, length * len_f, radius * r_f, depth + 1, max_depth,
                        trace_climb=(trace_climb and depth == 0))
            grow_branch(p2, angle_deg - spread * 0.92, length * (len_f * 0.96), radius * r_f, depth + 1, max_depth,
                        trace_climb=False)

    # Seat primary trunk cleanly inside the solid posterior-upper pear wall (y=+0.38, z=-0.14 -> ZERO horizontal gap!)
    neck = soma_c + Vector((0.0, 0.38, -0.14))
    grow_branch(neck, 90.0, 0.56, 0.106, 0, 4, trace_climb=True)
    grow_branch(soma_c + Vector((-0.04, 0.60, -0.05)), 138.0, 0.46, 0.068, 1, 4, trace_climb=False)
    grow_branch(soma_c + Vector((0.04, 0.60, -0.05)), 42.0, 0.46, 0.068, 1, 4, trace_climb=False)

    create_mesh_object(
        "Planar_dendritic_arbor", bm_fan,
        make_material("MatPurkFan", "#e8b482", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Flat 2D-planar dendritic arbor (200k+ spines)", "#e8b482", amp=0.045, freq=6.0, seed=2.0,
        extras={"pin_anchor": [-0.95, 1.15, 0.04]},
    )

    # 3. Orthogonal Parallel Fibers piercing straight through the flat Z=0 fan
    bm_pf = bmesh.new()
    for px, py in [(-1.30, 0.88), (-0.86, 1.18), (-0.42, 1.44), (0.04, 1.56), (0.52, 1.40),
                   (0.96, 1.14), (1.32, 0.82), (-0.65, 0.68), (0.08, 0.92), (0.68, 0.66)]:
        ppts = [(px, py, -0.85), (px, py, 0.0), (px, py, 0.85)]
        bm_add_tube(bm_pf, ppts, 0.013, rings=7, hex_tint="#7bc8de", wave_fn_t=lambda _t: 0.12)
        bm_add_sphere(bm_pf, (px, py, 0.0), 0.025, segs=8, rings=6, hex_tint="#aae8fa")
    create_mesh_object(
        "Parallel_fibers", bm_pf,
        make_material("MatParFib", "#7bc8de", kind="membrane", rough_min=0.26, rough_max=0.44, normal_strength=0.24),
        "Parallel fibers (orthogonal granule axons)", "#7bc8de", amp=0.03, freq=8.0, seed=3.0,
        extras={"pin_anchor": [0.52, 1.40, 0.55]},
    )

    # 4. Climbing Fiber computing STRICT EXTERNAL HELIX around primary & secondary dendritic shafts (ZERO trunk skewering!)
    bm_cf = bmesh.new()
    cf_ctrl = [
        Vector((-0.56, -1.28, -0.18)),
        Vector((-0.58, -0.84, -0.22)),
        Vector((-0.54, -0.44, -0.18)),
        Vector((-0.34, -0.18, -0.10)),
    ]
    n_samples = len(primary_trunk_samples)
    for k in range(0, n_samples, max(1, n_samples // 14)):
        pt, tr_r = primary_trunk_samples[k]
        frac = k / max(1, n_samples - 1)
        # Strict external spiral clearance: r_trunk + r_climbing(0.024) + 0.022 safety air gap!
        ext_r = tr_r + 0.046
        ang = math.pi * 0.92 + frac * 4.4 * math.pi  # ~2.2 organic coils up the trunk & left primary limb!
        # Compute local perpendicular frame around trunk axis
        p_prev = primary_trunk_samples[max(0, k - 1)][0]
        p_next = primary_trunk_samples[min(n_samples - 1, k + 1)][0]
        tang = (p_next - p_prev).normalized() if (p_next - p_prev).length > 1e-5 else Vector((0, 1, 0))
        u_vec = tang.cross(Vector((0, 0, 1)))
        if u_vec.length < 1e-4:
            u_vec = Vector((1, 0, 0))
        u_vec.normalize()
        v_vec = tang.cross(u_vec).normalized()
        cf_ctrl.append(pt + (u_vec * math.cos(ang) + v_vec * math.sin(ang)) * ext_r)

    cf_pts = catmull_rom(cf_ctrl, 4)
    bm_add_tube(bm_cf, cf_pts, 0.022, rings=10, hex_tint="#ffb347", wave_fn_t=lambda t: (0.04 + 0.36 * t, 0.90))
    create_mesh_object(
        "Climbing_fiber", bm_cf,
        make_material("MatClimb", "#ffb347", kind="protein", rough_min=0.26, rough_max=0.40, normal_strength=0.26),
        "Climbing fiber (triggers Ca²⁺ Complex Spikes)", "#ffb347", amp=0.04, freq=10.0, seed=4.0,
        extras={"pin_anchor": [cf_pts[len(cf_pts) // 2].x, cf_pts[len(cf_pts) // 2].y, cf_pts[len(cf_pts) // 2].z + 0.04],
                "climbing_path": _flatten_pts(cf_pts)},
    )

    # 5. Single Inhibitory GABAergic Axon starting cleanly BELOW outer soma base!
    ax_pts = catmull_rom([
        (0.0, soma_c.y - 0.56, -0.02),
        (0.08, soma_c.y - 0.90, 0.0),
        (0.46, soma_c.y - 1.24, 0.0),
        (1.25, soma_c.y - 1.30, 0.0),
        (2.04, soma_c.y - 1.26, 0.0),
    ], 9)
    bm_ax = bmesh.new()
    bm_add_tube(bm_ax, ax_pts, lambda t: 0.090 * ((1.0 - t) ** 2.4) + 0.048, rings=14, cap_start=False,
                hex_tint="#98a8e6", wave_fn_t=lambda t: 0.46 + 0.46 * t)
    create_mesh_object(
        "Axon_axolemma", bm_ax,
        make_material("MatPurkAx", "#98a8e6", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Inhibitory GABAergic Purkinje axon", "#98a8e6", amp=0.045, freq=6.0, seed=5.0,
        extras={"pin_anchor": [0.16, soma_c.y - 0.95, 0.05], "signal_path": _flatten_pts(ax_pts)},
    )

    bm_mye = bmesh.new()
    s1, s2 = ax_pts[7:19], ax_pts[22:33]
    add_myelin_internode(bm_mye, s1, 0.055, 0.118, cutaway=True, hex_outer="#89c9de")
    add_myelin_internode(bm_mye, s2, 0.055, 0.118, cutaway=False, hex_outer="#89c9de")
    create_mesh_object(
        "Myelin_sheath", bm_mye,
        make_material("MatMyelin", "#89c9de", kind="myelin", rough_min=0.22, rough_max=0.38, normal_strength=0.28),
        "CNS myelin sheath (oligodendrocyte)", "#89c9de", amp=0.045, freq=6.0, seed=6.0,
        extras={"pin_anchor": [s1[5].x, s1[5].y - 0.10, 0.06],
                "internode2_x": [round(s1[0].x, 4), round(s1[-1].x, 4)]},
    )

    bm_nod = bmesh.new()
    n1 = ax_pts[20]
    bm_add_sphere(bm_nod, n1, 0.060, segs=12, rings=8, hex_tint="#f5be66", wave_uv=(0.72, 0.5))
    create_mesh_object(
        "Nodes_of_Ranvier", bm_nod,
        make_material("MatNodes", "#f5be66", kind="protein", rough_min=0.26, rough_max=0.42, normal_strength=0.26),
        "Node of Ranvier", "#f5be66", amp=0.035, freq=10.0, seed=7.0,
        extras={"pin_anchor": [n1.x, n1.y - 0.06, 0.03],
                "node_centers": _flatten_pts([n1]),
                "node_wave_u": [0.72]},
    )

    bm_term = bmesh.new()
    ep = ax_pts[-1]
    for dy, dz in [(0.26, 0.10), (-0.04, -0.18), (-0.28, 0.12)]:
        tp = catmull_rom([ep, ep + Vector((0.26, dy * 0.5, dz * 0.5)), ep + Vector((0.52, dy, dz))], 5)
        bm_add_tube(bm_term, tp, lambda t: 0.034 * (1.0 - 0.45 * t), rings=9, hex_tint="#889ce6",
                    wave_fn_t=lambda t: 0.92 + 0.07 * t)
        bm_add_ellipsoid(bm_term, tp[-1], (0.075, 0.056, 0.056), u_segs=12, v_segs=8, hex_tint="#9fb2f2", wave_uv=(0.99, 0.5))
    create_mesh_object(
        "Axon_terminals", bm_term,
        make_material("MatTerm", "#8f9fe8", kind="membrane", rough_min=0.28, rough_max=0.44, normal_strength=0.28),
        "GABAergic terminals (to deep cerebellar nuclei)", "#8f9fe8", amp=0.045, freq=8.0, seed=8.0,
        extras={"pin_anchor": [ep.x + 0.50, ep.y + 0.24, 0.12]},
    )

    export_glb(OUT_DIR, "neuron-type-purkinje.glb")


# ==============================================================================
# 6. SPINAL / CORTICAL INTERNEURON (UNMYELINATED LOCAL BASKET CELL + ASTROCYTE)
# ==============================================================================
def build_interneuron():
    reset_scene()
    soma_c = Vector((-1.15, 0.0, 0.0))
    target_c = Vector((1.75, 0.0, 0.0))

    # 1. Stellate Cutaway Soma with smooth spatial-gradient UVWave.x (0.26 left -> 0.30 right)
    bm_soma = bmesh.new()
    bm_add_cutaway_dome(
        bm_soma, soma_c, (0.48, 0.46, 0.44), thickness=0.046, cut_dir=(0.04, 0.04, 1.0),
        cut_dot=0.26, u_segs=42, v_segs=20,
        hex_outer="#d49268", hex_inner="#b87654", hex_rim="#eab488",
        wave_uv_fn=lambda p: (0.26 + 0.04 * _clamp01((p.x - (soma_c.x - 0.48)) / 0.96), 0.5),
    )
    create_mesh_object(
        "Cell_body_Soma", bm_soma,
        make_material("MatSoma", "#d49268", kind="membrane", rough_min=0.30, rough_max=0.48, normal_strength=0.30),
        "Stellate interneuron soma", "#d49268", amp=0.055, freq=5.5, seed=1.0,
        extras={"pin_anchor": [soma_c.x - 0.34, soma_c.y + 0.30, 0.20]},
    )
    add_standard_soma_organelles(soma_c, soma_r=0.44, seed=6.2, soma_radii=(0.48, 0.46, 0.44))

    # 2. Stellate Smooth Dendrites seated flush on outer soma shell
    bm_den = bmesh.new()
    den_dirs = [(-0.95, 0.32, -0.10), (-0.75, 0.72, -0.18), (-0.28, 0.94, -0.14),
                (-0.96, -0.34, 0.10), (-0.70, -0.74, -0.16), (-0.25, -0.92, -0.12)]
    for di, raw in enumerate(den_dirs):
        d = Vector(raw).normalized()
        perp = Vector((-d.y, d.x, 0.0))
        p0 = soma_c + Vector((d.x * 0.47, d.y * 0.45, -0.05))
        p1 = soma_c + d * 0.94 + perp * (0.10 * (1 if di % 2 else -1)) + Vector((0, 0, -0.06))
        p2 = soma_c + d * 1.44 - perp * (0.06 * (1 if di % 2 else -1)) + Vector((0, 0, 0.08 * (1 if di % 2 else -1)))
        dp = catmull_rom([p0, p1, p2], 5)
        bm_add_tube(bm_den, dp, lambda t: 0.072 * ((1.0 - t) ** 1.40) + 0.014, rings=12, cap_start=False,
                    color_fn=lambda t: lerp_hex_srgb("#d49268", "#e2ad7d", t),
                    wave_fn_t=lambda t: 0.26 - 0.22 * t)
        fk = dp[len(dp) // 2]
        ftip = fk + Vector((d.x * 0.44 - d.y * 0.34, d.y * 0.44 + d.x * 0.34, -0.08))
        bm_add_tube(bm_den, catmull_rom([fk, fk.lerp(ftip, 0.5) + perp * 0.06, ftip], 4),
                    lambda t: 0.028 * (1.0 - 0.65 * t) + 0.006, rings=8, cap_start=False,
                    hex_tint="#e2ad7d", wave_fn_t=lambda t: 0.14 - 0.10 * t)
    create_mesh_object(
        "Dendrites", bm_den,
        make_material("MatDen", "#e2ad7d", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Smooth stellate dendrites", "#e2ad7d", amp=0.045, freq=6.5, seed=2.0,
        extras={"pin_anchor": [-2.18, 0.52, -0.04]},
    )

    # 3. Unmyelinated Local Axon + TIGHTLY HUGGING Pericellular Basket Tendrils (ZERO eggbeater air gaps!)
    ax_main = catmull_rom([
        (soma_c.x + 0.47, 0.0, -0.02), (-0.15, 0.04, 0.0), (0.58, -0.02, 0.0), (1.22, 0.0, 0.0)
    ], 8)
    bm_ax = bmesh.new()
    bm_btn = bmesh.new()
    bm_add_tube(bm_ax, ax_main, lambda t: 0.095 * ((1.0 - t) ** 2.2) + 0.040, rings=14, cap_start=False,
                color_fn=lambda t: lerp_hex_srgb("#d49268", "#8ca4e6", min(1.0, t * 1.4)),
                wave_fn_t=lambda t: 0.30 + 0.38 * t)
    # Smooth branching hub right where axon contacts the target soma's left pole
    bm_add_ellipsoid(bm_ax, ax_main[-1], (0.065, 0.060, 0.058), u_segs=10, v_segs=8, hex_tint="#8ca4e6", wave_uv=(0.68, 0.5))

    # 7 sinuous hugging pericellular tendrils pressed flush onto target soma surface (r_target=(0.44,0.44,0.40) + 0.014!)
    basket_paths = []
    for k in range(7):
        ang = (k / 7.0) * 2.0 * math.pi + 0.20
        b_ctrl = [ax_main[-1]]
        for step_k, theta in enumerate([0.38, 0.85, 1.45, 2.02, 2.48]):
            # Spherical coordinates hugging target soma tightly from left (-X) pole around to right!
            sway_a = ang + 0.28 * math.sin(step_k * 1.2 + k)
            dx = -math.cos(theta) * 0.456
            dy = math.sin(theta) * math.sin(sway_a) * 0.456
            dz = math.sin(theta) * math.cos(sway_a) * 0.416
            b_ctrl.append(target_c + Vector((dx, dy, dz)))
        b_pts = catmull_rom(b_ctrl, 5)
        basket_paths.append(b_pts)
        bm_add_tube(bm_ax, b_pts, lambda t: 0.026 * (1.0 - 0.52 * t) + 0.008, rings=9, cap_start=False,
                    hex_tint="#8ca4e6", wave_fn_t=lambda t: 0.68 + 0.24 * t)
        # Flattened axosomatic GABAergic synaptic boutons pressed directly against the target cell membrane!
        for bf, bu in [(0.45, 0.84), (0.76, 0.92), (0.98, 0.98)]:
            bp = b_pts[int(bf * (len(b_pts) - 1))]
            n_out = (bp - target_c).normalized()
            bm_add_ellipsoid(bm_btn, bp - n_out * 0.006, (0.048, 0.044, 0.044), u_segs=10, v_segs=7,
                             hex_tint="#9eb5f5", wave_uv=(bu, 0.5))

    create_mesh_object(
        "Unmyelinated_axon", bm_ax,
        make_material("MatUnmyeAx", "#8ca4e6", kind="membrane", rough_min=0.26, rough_max=0.44, normal_strength=0.28),
        "Unmyelinated local axon (continuous conduction)", "#8ca4e6", amp=0.045, freq=7.0, seed=3.0,
        extras={"pin_anchor": [0.22, 0.06, 0.04],
                "signal_path": _flatten_pts(ax_main + basket_paths[0]),
                "branch_paths": [_flatten_pts(bp) for bp in basket_paths]},
    )
    create_mesh_object(
        "Basket_terminals", bm_btn,
        make_material("MatBasket", "#9eb5f5", kind="membrane", rough_min=0.26, rough_max=0.42, normal_strength=0.26),
        "Pericellular basket terminals (GABA / glycine)", "#9eb5f5", amp=0.045, freq=9.0, seed=4.0,
        extras={"pin_anchor": [1.75, 0.45, 0.14]},
    )

    # 4. Translucent Ghosted Target Neuron Soma
    bm_tgt = bmesh.new()
    bm_add_ellipsoid(bm_tgt, target_c, (0.44, 0.44, 0.40), u_segs=28, v_segs=16, hex_tint="#94aeb8")
    bm_add_tube(bm_tgt, [(target_c.x + 0.40, 0.0, 0.0), (target_c.x + 0.88, 0.0, 0.0)],
                lambda t: 0.13 * (1.0 - 0.62 * t), rings=12, cap_start=False, hex_tint="#94aeb8")
    create_mesh_object(
        "Target_neuron_ghost", bm_tgt,
        make_material("MatTargetGhost", "#94aeb8", kind="membrane", rough_min=0.22, rough_max=0.38, alpha=0.36, normal_strength=0.20),
        "Inhibited target neuron (postsynaptic soma)", "#94aeb8", amp=0.03, freq=5.0, seed=5.0,
        extras={"pin_anchor": [target_c.x + 0.30, 0.26, 0.26]},
    )

    # 5. Realistic Protoplasmic CNS Astrocyte (metaball soma + anchored perisynaptic endfeet contacting axon/basket + wispy filopodial tips!)
    bm_ast = bmesh.new()
    ast_c = Vector((0.36, 0.88, -0.24))
    bm_add_cryoem_metaball(bm_ast, [
        {"pos": ast_c, "r": 0.20, "kind": "ELLIPSOID", "size": (0.21, 0.16, 0.15)},
        {"pos": ast_c + Vector((-0.12, -0.06, 0.02)), "r": 0.105},
        {"pos": ast_c + Vector((0.12, -0.04, 0.02)), "r": 0.105},
        {"pos": ast_c + Vector((0.0, 0.11, -0.02)), "r": 0.095},
    ], resolution=0.024, smooth_iters=3, hex_tint="#64bab2")
    # Two anchored lower perisynaptic processes wrapping DIRECTLY onto the unmyelinated axon & basket margin!
    for tgt_pt, cuff_axis in [(Vector((0.26, 0.05, -0.02)), (1, 0, 0)), (Vector((1.24, 0.16, -0.04)), (0.8, 0.5, 0))]:
        ap = catmull_rom([ast_c + Vector((0, -0.05, 0.01)), ast_c.lerp(tgt_pt, 0.52) + Vector((0.06, 0.02, 0.06)), tgt_pt], 6)
        bm_add_tube(bm_ast, ap, lambda t: 0.044 * ((1.0 - t) ** 1.2) + 0.014 + 0.018 * (t ** 4.0),
                    rings=10, cap_start=False, hex_tint="#78ccc4")
        # Sculpted perisynaptic glial cuff hugging the contact point
        bm_add_ellipsoid(bm_ast, tgt_pt, (0.062, 0.044, 0.048), u_segs=10, v_segs=7, hex_tint="#8cdbd3")
    # Five finely tapering bushy protoplasmic star-processes anchored cleanly into astrocyte soma (ZERO chopped sticks!)
    for adeg, reach in [(18, 0.66), (72, 0.58), (126, 0.64), (178, 0.68), (222, 0.62)]:
        a = math.radians(adeg)
        d = Vector((math.cos(a), math.sin(a), 0.0))
        perp = Vector((-d.y, d.x, 0.0))
        ap = catmull_rom([
            ast_c + d * 0.05,
            ast_c + d * (reach * 0.50) + perp * 0.09 + Vector((0, 0, 0.04)),
            ast_c + d * reach - perp * 0.04 + Vector((0, 0, 0.10)),
        ], 5)
        bm_add_tube(bm_ast, ap, lambda t: 0.040 * ((1.0 - t) ** 1.45) + 0.004, rings=9, cap_start=False, hex_tint="#78ccc4")
        for s_frac, s_sign in ((0.42, 1.0), (0.68, -1.0)):
            fk = ap[int(s_frac * (len(ap) - 1))]
            sub_tip = fk + (d * 0.24 + perp * (0.22 * s_sign)) + Vector((0, 0, 0.04))
            bm_add_tube(bm_ast, catmull_rom([fk, fk.lerp(sub_tip, 0.5) + perp * (0.04 * s_sign), sub_tip], 4),
                        lambda t: 0.018 * ((1.0 - t) ** 1.35) + 0.003, rings=7, cap_start=False, hex_tint="#8cdbd3")
    create_mesh_object(
        "Astrocytic_process", bm_ast,
        make_material("MatAstro", "#64bab2", kind="organelle", rough_min=0.30, rough_max=0.48, normal_strength=0.32),
        "Protoplasmic astrocyte (CNS homeostatic glia)", "#64bab2", amp=0.055, freq=8.0, seed=6.0,
        extras={"pin_anchor": [ast_c.x + 0.12, ast_c.y + 0.12, -0.10]},
    )

    export_glb(OUT_DIR, "neuron-type-interneuron.glb")


# ==============================================================================
# 7. AUTONOMIC POSTGANGLIONIC NEURON (REMAK SCHWANN + FUSIFORM VARICOSITIES + SMOOTH MUSCLE MORPH)
# ==============================================================================
def build_autonomic():
    reset_scene()
    soma_c = Vector((-2.08, 0.08, 0.0))

    # 1. Autonomic Ganglion Cutaway Soma with spatial-gradient UVWave.x (0.22 left -> 0.26 right)
    bm_soma = bmesh.new()
    bm_add_cutaway_dome(
        bm_soma, soma_c, (0.48, 0.46, 0.44), thickness=0.046, cut_dir=(0.04, 0.04, 1.0),
        cut_dot=0.26, u_segs=42, v_segs=20,
        hex_outer="#d49268", hex_inner="#b87654", hex_rim="#eab488",
        wave_uv_fn=lambda p: (0.22 + 0.04 * _clamp01((p.x - (soma_c.x - 0.48)) / 0.96), 0.5),
    )
    create_mesh_object(
        "Cell_body_Soma", bm_soma,
        make_material("MatSoma", "#d49268", kind="membrane", rough_min=0.30, rough_max=0.48, normal_strength=0.30),
        "Autonomic ganglion cell body (postganglionic)", "#d49268", amp=0.055, freq=5.5, seed=1.0,
        extras={"pin_anchor": [soma_c.x - 0.34, soma_c.y + 0.30, 0.20]},
    )
    add_standard_soma_organelles(soma_c, soma_r=0.44, seed=7.3, soma_radii=(0.48, 0.46, 0.44))

    # 2. Short Ganglionic Dendrites seated cleanly on outer soma wall
    bm_den = bmesh.new()
    for raw in [(-0.92, 0.42, -0.10), (-0.64, 0.80, -0.16), (-0.95, -0.32, 0.08), (-0.58, -0.82, -0.14)]:
        d = Vector(raw).normalized()
        dp = catmull_rom([soma_c + Vector((d.x * 0.47, d.y * 0.45, -0.05)), soma_c + d * 0.82, soma_c + d * 1.16], 5)
        bm_add_tube(bm_den, dp, lambda t: 0.064 * ((1.0 - t) ** 1.35) + 0.014, rings=10, cap_start=False,
                    color_fn=lambda t: lerp_hex_srgb("#d49268", "#e2ad7d", t),
                    wave_fn_t=lambda t: 0.22 - 0.20 * t)
    create_mesh_object(
        "Dendrites", bm_den,
        make_material("MatDen", "#e2ad7d", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Ganglionic dendrites (preganglionic input)", "#e2ad7d", amp=0.045, freq=6.5, seed=2.0,
        extras={"pin_anchor": [soma_c.x - 0.85, soma_c.y + 0.42, -0.02]},
    )

    # 3. Continuous Unmyelinated C-Fiber WITH Integrated Smooth Fusiform Varicosity Swellings (NO wooden beads on sticks!)
    ax_pts = catmull_rom([
        (soma_c.x + 0.47, 0.08, -0.02), (-0.95, 0.06, 0.0), (0.05, 0.04, 0.0),
        (0.95, 0.08, 0.02), (1.85, 0.14, 0.04), (2.75, 0.06, 0.02),
    ], 14)
    branch_b = catmull_rom([
        (0.65, 0.06, 0.01), (1.35, -0.20, 0.10), (2.05, -0.30, 0.14), (2.68, -0.24, 0.08),
    ], 10)
    main_var_f = (0.58, 0.69, 0.80, 0.90, 0.99)
    br_var_f = (0.28, 0.54, 0.78, 0.98)

    bm_ax = bmesh.new()
    bm_add_tube(
        bm_ax, ax_pts,
        lambda t: 0.072 * ((1.0 - t) ** 3.2) + 0.036 + sum(0.032 * math.exp(-((t - vf) ** 2) / 0.00055) for vf in main_var_f),
        rings=14, cap_start=False,
        color_fn=lambda t: lerp_hex_srgb("#dfa873", "#f29d66", min(1.0, sum(math.exp(-((t - vf) ** 2) / 0.0008) for vf in main_var_f))),
        wave_fn_t=lambda t: 0.26 + 0.72 * t,
    )
    bm_add_tube(
        bm_ax, branch_b,
        lambda t: 0.032 + sum(0.030 * math.exp(-((t - vf) ** 2) / 0.0014) for vf in br_var_f),
        rings=12, cap_start=False,
        color_fn=lambda t: lerp_hex_srgb("#dfa873", "#f29d66", min(1.0, sum(math.exp(-((t - vf) ** 2) / 0.0018) for vf in br_var_f))),
        wave_fn_t=lambda t: 0.62 + 0.36 * t,
    )
    create_mesh_object(
        "Unmyelinated_axon", bm_ax,
        make_material("MatCFiber", "#dfa873", kind="membrane", rough_min=0.28, rough_max=0.46, normal_strength=0.28),
        "Unmyelinated autonomic C-fiber axon", "#dfa873", amp=0.045, freq=6.0, seed=3.0,
        extras={"pin_anchor": [-1.25, 0.11, 0.04], "signal_path": _flatten_pts(ax_pts)},
    )

    # 4. Organic Tapered Non-Myelinating Remak Schwann Bundle cradling 3 unmyelinated C-fibers (NO rigid split PVC pipe!)
    bm_remak = bmesh.new()
    rem_pts = [Vector((-1.08 + 1.44 * k / 18.0, 0.05 + 0.010 * math.sin(k * 0.5), -0.02)) for k in range(19)]
    bm_add_cutaway_tube_shell(
        bm_remak, rem_pts,
        outer_radii=lambda t: 0.072 + 0.088 * (math.sin(math.pi * max(0.015, min(0.985, t))) ** 0.34) + 0.022 * math.exp(-((t - 0.5) ** 2) / 0.06),
        inner_radii=lambda t: 0.050 + 0.024 * (math.sin(math.pi * max(0.015, min(0.985, t))) ** 0.34),
        rings=20, arc=1.34 * math.pi, ang_center=math.pi,
        hex_outer="#6db5ac", hex_inner="#94d6ce",
    )
    bm_add_ellipsoid(bm_remak, (-0.36, 0.165, -0.045), (0.19, 0.056, 0.082), u_segs=16, v_segs=10, noise_amp=0.06, hex_tint="#5a9e96")
    bm_add_ellipsoid(bm_remak, (-0.36, 0.185, -0.045), (0.095, 0.032, 0.048), u_segs=12, v_segs=8, hex_tint="#3f6678")
    # Two companion unmyelinated C-fibers nestled inside the Remak bundle troughs tapering organically at both ends (zero chopped pipe stubs!)
    rem_ext = [Vector((-1.20 + 1.66 * k / 20.0, 0.05, -0.02)) for k in range(21)]
    for dy, dz in [(-0.054, -0.052), (0.046, -0.058)]:
        bm_add_tube(bm_remak, [p + Vector((0, dy, dz)) for p in rem_ext],
                    lambda t: 0.021 * (math.sin(math.pi * max(0.01, min(0.99, t))) ** 0.34) + 0.002,
                    rings=8, hex_tint="#cca37e")
    create_mesh_object(
        "Remak_Schwann_cell", bm_remak,
        make_material("MatRemak", "#6db5ac", kind="organelle", rough_min=0.30, rough_max=0.48, normal_strength=0.32),
        "Non-myelinating Remak Schwann cell", "#6db5ac", amp=0.05, freq=7.0, seed=4.0,
        extras={"pin_anchor": [-0.36, 0.22, 0.02]},
    )

    # 5. En Passant Varicosities — sculpted active-zone neurotransmitter vesicle clusters seated flush inside fusiform swells!
    bm_var = bmesh.new()
    var_sites, var_u = [], []
    for f in main_var_f:
        p = ax_pts[min(len(ax_pts) - 1, int(f * (len(ax_pts) - 1)))]
        var_sites.append(p)
        u = round(0.26 + 0.72 * f, 4)
        var_u.append(u)
        # Sculpted active-zone window seated flush with fusiform axon swell + docked dense-core vesicles
        bm_add_cutaway_dome(bm_var, p, (0.075, 0.058, 0.058), thickness=0.010, cut_dir=(0.0, 0.0, 1.0),
                            cut_dot=0.32, u_segs=16, v_segs=8,
                            hex_outer="#f29d66", hex_inner="#c46b3d", hex_rim="#ffbd8c", wave_uv=(u, 0.5))
        for vx, vy in ((-0.020, 0.010), (0.018, 0.010), (0.0, -0.016)):
            bm_add_sphere(bm_var, p + Vector((vx, vy, 0.014)), 0.014, segs=7, rings=5, hex_tint="#ffd985", wave_uv=(u, 0.5))
    for f in br_var_f:
        p = branch_b[min(len(branch_b) - 1, int(f * (len(branch_b) - 1)))]
        var_sites.append(p)
        u = round(0.62 + 0.36 * f, 4)
        var_u.append(u)
        bm_add_cutaway_dome(bm_var, p, (0.070, 0.054, 0.054), thickness=0.009, cut_dir=(0.0, 0.0, 1.0),
                            cut_dot=0.32, u_segs=16, v_segs=8,
                            hex_outer="#f29d66", hex_inner="#c46b3d", hex_rim="#ffbd8c", wave_uv=(u, 0.5))
        for vx, vy in ((-0.016, 0.009), (0.016, -0.010)):
            bm_add_sphere(bm_var, p + Vector((vx, vy, 0.012)), 0.013, segs=7, rings=5, hex_tint="#ffd985", wave_uv=(u, 0.5))
    create_mesh_object(
        "En_passant_varicosities", bm_var,
        make_material("MatVaric", "#f29d66", kind="membrane", rough_min=0.26, rough_max=0.42, normal_strength=0.28),
        "En passant axonal varicosities (diffuse NE/ACh)", "#f29d66", amp=0.045, freq=9.0, seed=5.0,
        extras={"pin_anchor": [var_sites[2].x, var_sites[2].y + 0.072, 0.04],
                "varicosity_sites": _flatten_pts(var_sites),
                "varicosity_u": var_u},
    )

    # 6. Striated Multi-Cell Smooth Muscle Tissue Sheet WITH 'Contract' 3D Morph Target!
    def build_smooth_muscle(bm_target, con_st):
        # 5 interlocking visceral smooth muscle spindle cells forming an organic tissue layer
        cells = [
            (0.62, 2.78, -0.48, -0.04),
            (0.84, 2.94, -0.60, 0.14),
            (0.56, 2.68, -0.46, -0.24),
            (0.76, 2.86, -0.66, -0.10),
            (0.92, 2.98, -0.56, 0.30),
        ]
        cx_mid = 1.78
        for ci, (x0, x1, y_m, z_m) in enumerate(cells):
            # Shorten horizontally (x0.82) & thicken belly (x1.22) with subtle corkscrew twist on contraction!
            sx0 = cx_mid + (x0 - cx_mid) * (1.0 - 0.18 * con_st)
            sx1 = cx_mid + (x1 - cx_mid) * (1.0 - 0.18 * con_st)
            y_lift = 0.032 * con_st
            spts = catmull_rom([
                (sx0, y_m + y_lift, z_m),
                (0.5 * (sx0 + sx1), y_m - 0.035 + y_lift + 0.016 * con_st * math.sin(ci), z_m + 0.03),
                (sx1, y_m + y_lift, z_m),
            ], 10)
            bm_add_tube(
                bm_target, spts,
                lambda t: (0.098 * (1.0 + 0.24 * con_st)) * (math.sin(math.pi * t) ** 0.80) + 0.010,
                rings=14, hex_tint="#c7757f" if ci % 2 == 0 else "#b86872",
            )
            mid_c = spts[len(spts) // 2]
            bm_add_ellipsoid(
                bm_target, mid_c + Vector((0.0, 0.024, 0.055)),
                (0.22 * (1.0 - 0.22 * con_st), 0.036 * (1.0 + 0.16 * con_st), 0.038),
                u_segs=12, v_segs=8, hex_tint="#7c4760",
            )

    bm_sm, sm_morph = build_dual_morph_coords(build_smooth_muscle)
    sm_obj = create_mesh_object(
        "Smooth_muscle_effector", bm_sm,
        make_material("MatSmoothM", "#c2727b", kind="muscle", rough_min=0.30, rough_max=0.48, normal_strength=0.36),
        "Visceral smooth muscle effector cells", "#c2727b", amp=0.055, freq=7.5, seed=6.0,
        extras={"pin_anchor": [1.72, -0.50, 0.10]},
    )
    apply_morph_target(sm_obj, "Contract", sm_morph)

    export_glb(OUT_DIR, "neuron-type-autonomic.glb")


BUILDERS = {
    "pseudounipolar": build_pseudounipolar,
    "bipolar": build_bipolar,
    "anaxonic": build_anaxonic,
    "pyramidal": build_pyramidal,
    "purkinje": build_purkinje,
    "interneuron": build_interneuron,
    "autonomic": build_autonomic,
}

if __name__ == "__main__":
    for name, fn in BUILDERS.items():
        if ONLY is None or name in ONLY:
            fn()
