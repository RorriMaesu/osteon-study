"""Build 7 anatomically distinct, UV-mapped, PBR-textured 3D human neuron-type GLBs in Blender 4.5 LTS.

Usage:
  blender --background --disable-autoexec --python-exit-code 1 --python scripts/blender/build_neuron_types.py -- <output_dir> [--only name1,name2]

Models generated:
  1. neuron-type-pseudounipolar.glb  -- DRG Somatosensory (T-junction bypass + Satellite cells + cutaneous receptor)
  2. neuron-type-bipolar.glb         -- Retinal / Olfactory Bipolar (fusiform soma, 2 opposite poles, graded/spiking)
  3. neuron-type-anaxonic.glb        -- Retinal Amacrine (symmetric neurites, zero axon, dendrodendritic boutons)
  4. neuron-type-pyramidal.glb       -- Layer V Cortical Pyramidal (apical tuft, basal skirt, CNS Oligodendrocyte)
  5. neuron-type-purkinje.glb        -- Cerebellar Purkinje (flat 2D-planar coral fan, parallel & climbing fibers)
  6. neuron-type-interneuron.glb     -- Spinal/Cortical Basket Interneuron (unmyelinated continuous conduction + Astrocyte)
  7. neuron-type-autonomic.glb       -- Autonomic Postganglionic C-Fiber (Remak Schwann + en passant varicosities)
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
    bm_add_cutaway_dome,
    bm_add_cutaway_tube_shell,
    bm_add_dendritic_spine,
    bm_add_ellipsoid,
    bm_add_organic_cisterna,
    bm_add_sphere,
    bm_add_tube,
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


# ==============================================================================
# 1. PSEUDOUNIPOLAR (UNIPOLAR) — DRG SOMATOSENSORY NEURON
# ==============================================================================
def build_pseudounipolar():
    reset_scene()
    y_ax = -0.38
    soma_c = Vector((0.0, 0.94, 0.0))

    # Main continuous peripheral -> T-junction -> central axon path (x = -2.45 .. +2.35)
    ax_pts = catmull_rom([
        (-2.45, y_ax, 0.0), (-1.90, y_ax, 0.0), (-1.10, y_ax + 0.02, 0.01),
        (0.0, y_ax + 0.03, 0.0), (1.10, y_ax + 0.02, -0.01), (2.35, y_ax, 0.0)
    ], 10)
    stem_pts = catmull_rom([
        (0.0, y_ax + 0.03, 0.0), (0.04, -0.06, -0.02), (-0.03, 0.22, -0.02), (0.0, 0.50, 0.0)
    ], 7)

    # 1. Cutaneous sensory receptor ending (cutaway Pacinian/Meissner capsule + sensory neurites)
    bm_rec = bmesh.new()
    # Concentric cutaway mechanoreceptor capsule lamellae on far left
    for r_lam, tint in [(0.34, "#7db3a5"), (0.25, "#98cbbd"), (0.17, "#b6e0d4")]:
        bm_add_cutaway_dome(bm_rec, (-2.80, y_ax, 0.0), (r_lam * 1.15, r_lam * 0.85, r_lam * 0.85),
                            thickness=0.024, cut_dir=(0.08, 0.06, 1.0), cut_dot=0.22, u_segs=26, v_segs=14,
                            hex_outer=tint, hex_inner="#5f8f83", hex_rim="#ccebe1", wave_uv=(0.04, 0.5))
    # Sensory neurite core & bare receptor twigs inside & beside capsule
    bm_add_tube(bm_rec, catmull_rom([(-3.04, y_ax, 0.0), (-2.78, y_ax, 0.0), (-2.44, y_ax, 0.0)], 6),
                lambda t: 0.036 + 0.012 * math.sin(math.pi * t), rings=12, hex_tint="#f0b673",
                wave_fn_t=lambda t: 0.02 + 0.12 * t)
    for dy, dz in [(0.26, -0.10), (-0.28, -0.08), (0.18, 0.14)]:
        tw = catmull_rom([(-2.52, y_ax, 0.0), (-2.68, y_ax + dy * 0.6, dz * 0.5), (-2.85, y_ax + dy, dz)], 5)
        bm_add_tube(bm_rec, tw, lambda t: 0.024 * (1.0 - 0.55 * t), rings=8, hex_tint="#f5c282",
                    wave_fn_t=lambda t: 0.02 + 0.10 * (1.0 - t))
    create_mesh_object("Sensory_receptor_ending", bm_rec,
                       make_material("MatRecEnd", "#8ec4b6", kind="membrane", rough_min=0.30, rough_max=0.46, normal_strength=0.20),
                       "Cutaneous sensory receptor ending", "#8ec4b6", amp=0.04, freq=7.0, seed=1.0,
                       extras={"pin_anchor": [-2.82, y_ax + 0.28, 0.12]})

    # 2. Distal trigger zone (spike initiation site far from soma!)
    bm_tz = bmesh.new()
    tz_pts = catmull_rom([(-2.45, y_ax, 0.0), (-2.18, y_ax, 0.0), (-1.92, y_ax, 0.0)], 6)
    bm_add_tube(bm_tz, tz_pts, 0.068, rings=16, hex_tint="#f2b85c",
                wave_fn_t=lambda t: 0.14 + 0.08 * t)
    for k in range(10):
        ang = k * 2.0 * math.pi / 10.0
        px = -2.32 + (k % 3) * 0.14
        bm_add_sphere(bm_tz, (px, y_ax + 0.068 * math.cos(ang), 0.068 * math.sin(ang)), 0.015, segs=7, rings=5, hex_tint="#ffdd85")
    create_mesh_object("Distal_trigger_zone", bm_tz,
                       make_material("MatTrig", "#f2b85c", kind="protein", rough_min=0.28, rough_max=0.42, normal_strength=0.18),
                       "Distal trigger zone (high Nav density)", "#f2b85c", amp=0.04, freq=9.0, seed=2.0,
                       extras={"pin_anchor": [-2.18, y_ax + 0.07, 0.03]})

    # 3. Peripheral process (-1.92 .. 0.0) & Central process (0.0 .. +2.35)
    bm_per = bmesh.new()
    per_pts = [p for p in ax_pts if p.x >= -1.94 and p.x <= 0.02]
    bm_add_tube(bm_per, per_pts, 0.062, rings=16, hex_tint="#dca478",
                wave_fn_t=lambda t: 0.22 + 0.30 * t)
    create_mesh_object("Peripheral_process", bm_per,
                       make_material("MatPerAx", "#dca478", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Peripheral axonal process (PNS)", "#dca478", amp=0.04, freq=6.0, seed=3.0,
                       extras={"pin_anchor": [-1.45, y_ax + 0.06, 0.04],
                               "signal_path": _flatten_pts(ax_pts),
                               "stem_path": _flatten_pts(stem_pts)})

    bm_cen = bmesh.new()
    cen_pts = [p for p in ax_pts if p.x >= -0.02]
    bm_add_tube(bm_cen, cen_pts, 0.062, rings=16, hex_tint="#dca478",
                wave_fn_t=lambda t: 0.52 + 0.34 * t)
    create_mesh_object("Central_process", bm_cen,
                       make_material("MatCenAx", "#dca478", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Central axonal process (toward CNS)", "#dca478", amp=0.04, freq=6.0, seed=4.0,
                       extras={"pin_anchor": [1.55, y_ax + 0.06, 0.04]})

    # 4. T-junction stem (tagged uv1.y = 0.12 so spike bypasses soma cleanly!)
    bm_stem = bmesh.new()
    bm_add_tube(bm_stem, stem_pts, lambda t: 0.072 + 0.045 * (t ** 2.0), rings=16, hex_tint="#d99a6c",
                wave_fn_t=lambda t: (0.52, 0.12 + 0.04 * (1.0 - t)))
    # Smooth T-junction flare collar
    bm_add_ellipsoid(bm_stem, (0.0, y_ax + 0.04, 0.0), (0.11, 0.085, 0.082), u_segs=14, v_segs=10,
                     hex_tint="#e6ac7a", wave_uv=(0.52, 0.45))
    create_mesh_object("T_junction_stem", bm_stem,
                       make_material("MatStem", "#d99a6c", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "T-junction single fused stem", "#d99a6c", amp=0.04, freq=7.0, seed=5.0,
                       extras={"pin_anchor": [0.02, 0.08, 0.07]})

    # 5. Cutaway spherical DRG Soma (offset above T-junction; uv1.y = 0.08 -> passive bypass only)
    bm_soma = bmesh.new()
    bm_add_cutaway_dome(bm_soma, soma_c, (0.54, 0.52, 0.50), thickness=0.055, cut_dir=(0.04, -0.04, 1.0),
                        cut_dot=0.26, u_segs=42, v_segs=22,
                        hex_outer="#d49268", hex_inner="#b87654", hex_rim="#eab488", wave_uv=(0.52, 0.08))
    create_mesh_object("Cell_body_Soma", bm_soma,
                       make_material("MatSoma", "#d49268", kind="membrane", rough_min=0.32, rough_max=0.48),
                       "DRG sensory cell body (soma)", "#d49268", amp=0.05, freq=5.0, seed=6.0,
                       extras={"pin_anchor": [soma_c.x - 0.38, soma_c.y + 0.34, 0.22]})
    add_standard_soma_organelles(soma_c, soma_r=0.52, seed=1.3)

    # 6. Satellite glial cells forming a smooth curved capsule hugging the DRG soma!
    bm_sat = bmesh.new()
    for a0, a1 in [(0.15, 1.15), (1.28, 2.28), (2.42, 3.32), (-0.65, 0.02), (3.44, 4.02)]:
        pts = [soma_c + Vector((math.cos(a0 + (a1 - a0) * k / 7.0) * 0.58,
                                math.sin(a0 + (a1 - a0) * k / 7.0) * 0.56,
                                -0.10 + 0.04 * math.sin(math.pi * k / 7.0)))
               for k in range(8)]
        bm_add_organic_cisterna(bm_sat, pts, lambda _t: Vector((0, 0, 1)),
                                half_height=0.085, thickness=0.068, end_taper=0.32,
                                hex_tint="#6eb5ad", profile_pts=10)
        am = 0.5 * (a0 + a1)
        bm_add_ellipsoid(bm_sat, soma_c + Vector((math.cos(am) * 0.62, math.sin(am) * 0.60, -0.06)),
                         (0.062, 0.042, 0.042), u_segs=10, v_segs=7, rot_euler=(0, 0, am + 1.57), hex_tint="#447370")
    create_mesh_object("Satellite_glial_cells", bm_sat,
                       make_material("MatSat", "#6eb5ad", kind="organelle", rough_min=0.34, rough_max=0.50, normal_strength=0.22),
                       "Satellite glial cells (PNS ganglion capsule)", "#6eb5ad", amp=0.05, freq=8.0, seed=7.0,
                       extras={"pin_anchor": [soma_c.x + 0.48, soma_c.y + 0.40, 0.02]})

    # 7. Myelin sheath internodes + Schwann cells along peripheral & central branches
    bm_mye = bmesh.new()
    bm_sch = bmesh.new()
    internodes = [(-1.82, -1.04, False), (-0.86, -0.16, True), (0.16, 0.94, False), (1.12, 1.96, False)]
    for idx_in, (x0, x1, is_cut) in enumerate(internodes):
        seg = [Vector((x0 + (x1 - x0) * k / 14.0, y_ax + 0.025 * math.exp(-((x0 + (x1 - x0) * k / 14.0) ** 2) / 1.5), 0.0)) for k in range(15)]
        add_myelin_internode(bm_mye, seg, r_inner=0.068, r_outer=0.148, cutaway=is_cut)
        mid = seg[len(seg) // 2]
        bm_add_ellipsoid(bm_sch, mid + Vector((0.0, 0.145, -0.04 if is_cut else 0.0)), (0.14, 0.048, 0.068),
                         u_segs=14, v_segs=10, hex_tint="#6fa8a6")
        bm_add_ellipsoid(bm_sch, mid + Vector((0.0, 0.162, -0.04 if is_cut else 0.0)), (0.07, 0.028, 0.042),
                         u_segs=10, v_segs=7, hex_tint="#4a6c82")
    create_mesh_object("Myelin_sheath", bm_mye,
                       make_material("MatMyelin", "#8ecde0", kind="myelin", rough_min=0.22, rough_max=0.38, normal_strength=0.16),
                       "Myelin sheath (PNS Schwann lamellae)", "#8ecde0", amp=0.04, freq=6.0, seed=8.0,
                       extras={"pin_anchor": [-0.52, y_ax + 0.14, 0.06]})
    create_mesh_object("Schwann_cells", bm_sch,
                       make_material("MatSchwann", "#6fa8a6", kind="membrane", rough_min=0.32, rough_max=0.46),
                       "Schwann cells", "#6fa8a6", amp=0.04, freq=7.0, seed=9.0,
                       extras={"pin_anchor": [0.55, y_ax + 0.17, 0.04]})

    # 8. Nodes of Ranvier (including the nodal gap right at the T-junction!)
    bm_nod = bmesh.new()
    node_xs = [-0.95, 0.0, 1.03]
    node_centers = []
    node_wave_u = []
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
    create_mesh_object("Nodes_of_Ranvier", bm_nod,
                       make_material("MatNodes", "#f5be66", kind="protein", rough_min=0.26, rough_max=0.42),
                       "Nodes of Ranvier", "#f5be66", amp=0.03, freq=10.0, seed=10.0,
                       extras={"pin_anchor": [-0.95, y_ax + 0.07, 0.03],
                               "node_centers": _flatten_pts(node_centers),
                               "node_wave_u": node_wave_u})

    # 9. Central dorsal-horn Axon Terminals
    bm_term = bmesh.new()
    for dy, dz in [(0.42, 0.14), (0.14, -0.24), (-0.18, 0.20), (-0.44, -0.14)]:
        tpts = catmull_rom([(2.32, y_ax, 0.0), (2.64, y_ax + dy * 0.55, dz * 0.55), (2.96, y_ax + dy, dz)], 6)
        bm_add_tube(bm_term, tpts, lambda t: 0.044 * (1.0 - 0.52 * t), rings=10, hex_tint="#e08c67",
                    wave_fn_t=lambda t: 0.86 + 0.12 * t)
        bm_add_ellipsoid(bm_term, tpts[-1], (0.092, 0.068, 0.066), u_segs=14, v_segs=10,
                         hex_tint="#f09c72", wave_uv=(0.98, 0.5))
    create_mesh_object("Axon_terminals", bm_term,
                       make_material("MatTerm", "#e6946c", kind="membrane", rough_min=0.28, rough_max=0.44),
                       "Central axon terminals (spinal dorsal horn)", "#e6946c", amp=0.04, freq=8.0, seed=11.0,
                       extras={"pin_anchor": [2.96, y_ax + 0.42, 0.18]})

    export_glb(OUT_DIR, "neuron-type-pseudounipolar.glb")


# ==============================================================================
# 2. BIPOLAR — RETINAL / OLFACTORY SPECIAL SENSORY NEURON
# ==============================================================================
def build_bipolar():
    reset_scene()
    soma_c = Vector((0.0, 0.0, 0.0))
    sig_pts = catmull_rom([(-2.65, 0.0, 0.0), (-1.40, 0.03, 0.0), (0.0, 0.0, 0.0), (1.35, -0.02, 0.0), (2.60, 0.0, 0.0)], 10)

    # 1. Fusiform cutaway spindle Soma (centered strictly between 2 opposite polar processes)
    bm_soma = bmesh.new()
    bm_add_cutaway_dome(bm_soma, soma_c, (0.72, 0.46, 0.44), thickness=0.048, cut_dir=(0.0, 0.04, 1.0),
                        cut_dot=0.26, u_segs=42, v_segs=22,
                        hex_outer="#d4936a", hex_inner="#b87654", hex_rim="#eab488", wave_uv=(0.50, 0.5))
    create_mesh_object("Cell_body_Soma", bm_soma,
                       make_material("MatSoma", "#d4936a", kind="membrane", rough_min=0.32, rough_max=0.48),
                       "Fusiform bipolar cell body (soma)", "#d4936a", amp=0.05, freq=5.5, seed=1.0,
                       extras={"pin_anchor": [0.0, 0.45, 0.12], "signal_path": _flatten_pts(sig_pts)})
    add_standard_soma_organelles(soma_c, soma_r=0.44, seed=2.4)

    # 2. Single Receptive Dendritic Pole (-X) + sensory knob & wavy sensory cilia tuft
    bm_den = bmesh.new()
    shaft = catmull_rom([(-0.69, 0.0, 0.0), (-1.32, 0.02, 0.0), (-1.98, 0.0, 0.0)], 8)
    bm_add_tube(bm_den, shaft, lambda t: 0.125 * ((1.0 - t) ** 1.45) + 0.054, rings=16,
                color_fn=lambda t: lerp_hex_srgb("#d4936a", "#e6b07e", t),
                wave_fn_t=lambda t: 0.40 - 0.24 * t)
    bm_add_ellipsoid(bm_den, (-2.04, 0.0, 0.0), (0.14, 0.12, 0.12), u_segs=16, v_segs=12,
                     hex_tint="#f0bc82", wave_uv=(0.14, 0.5))
    for k in range(9):
        ang = k * 2.0 * math.pi / 9.0
        ca, sa = math.cos(ang), math.sin(ang)
        cil = catmull_rom([
            (-2.10, 0.05 * ca, 0.05 * sa),
            (-2.34, 0.26 * ca + 0.05 * sa, 0.20 * sa),
            (-2.58 - 0.10 * (k % 2), 0.46 * ca - 0.04 * sa, 0.30 * sa),
            (-2.74 - 0.08 * (k % 2), 0.54 * ca + 0.03 * sa, 0.34 * sa)
        ], 5)
        bm_add_tube(bm_den, cil, lambda t: 0.024 * (1.0 - 0.65 * t), rings=8, hex_tint="#f7cb8f",
                    wave_fn_t=lambda t: 0.14 - 0.12 * t)
    create_mesh_object("Receptive_dendrite", bm_den,
                       make_material("MatRecDen", "#e6b07e", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Single receptive dendrite & sensory tuft", "#e6b07e", amp=0.04, freq=7.0, seed=2.0,
                       extras={"pin_anchor": [-1.55, 0.08, 0.04]})

    # 3. Single Unmyelinated Output Axon (+X)
    bm_ax = bmesh.new()
    ax_p = catmull_rom([(0.69, 0.0, 0.0), (1.38, -0.02, 0.0), (2.12, 0.0, 0.0)], 8)
    bm_add_tube(bm_ax, ax_p, lambda t: 0.105 * ((1.0 - t) ** 1.7) + 0.046, rings=16,
                color_fn=lambda t: lerp_hex_srgb("#d4936a", "#dda16f", t),
                wave_fn_t=lambda t: 0.60 + 0.28 * t)
    create_mesh_object("Bipolar_axon", bm_ax,
                       make_material("MatBipAx", "#dda16f", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Single unmyelinated output axon", "#dda16f", amp=0.04, freq=7.0, seed=3.0,
                       extras={"pin_anchor": [1.42, 0.06, 0.04]})

    # 4. Output Axon Terminals (ribbon-style retinal / olfactory bulb boutons)
    bm_term = bmesh.new()
    for dy, dz in [(0.34, 0.14), (0.04, -0.22), (-0.30, 0.18), (-0.12, -0.04)]:
        tp = catmull_rom([(2.10, 0.0, 0.0), (2.38, dy * 0.58, dz * 0.58), (2.64, dy, dz)], 6)
        bm_add_tube(bm_term, tp, lambda t: 0.036 * (1.0 - 0.45 * t), rings=10, hex_tint="#e3926b",
                    wave_fn_t=lambda t: 0.88 + 0.10 * t)
        bm_add_ellipsoid(bm_term, tp[-1], (0.082, 0.064, 0.062), u_segs=14, v_segs=10,
                         hex_tint="#f2a278", wave_uv=(0.98, 0.5))
    create_mesh_object("Axon_terminals", bm_term,
                       make_material("MatTerm", "#e89870", kind="membrane", rough_min=0.28, rough_max=0.44),
                       "Output synaptic terminals (ribbon / bulb)", "#e89870", amp=0.04, freq=8.0, seed=4.0,
                       extras={"pin_anchor": [2.64, 0.34, 0.16]})

    # 5. Supporting glial cells (organic Müller / sustentacular cradling cells flanking the bipolar soma)
    bm_gl = bmesh.new()
    for side in (-1.0, 1.0):
        gpts = catmull_rom([
            (-1.52, side * 0.30, -0.28), (-0.82, side * 0.48, -0.34),
            (0.0, side * 0.58, -0.32), (0.82, side * 0.46, -0.34), (1.52, side * 0.28, -0.28)
        ], 7)
        bm_add_tube(bm_gl, gpts, lambda t: 0.068 + 0.072 * math.sin(math.pi * t) ** 0.75, rings=14,
                    hex_tint="#6eb8c4")
        bm_add_ellipsoid(bm_gl, (0.0, side * 0.58, -0.24), (0.14, 0.068, 0.062), u_segs=12, v_segs=8, hex_tint="#447b8c")
    create_mesh_object("Supporting_glial_sheath", bm_gl,
                       make_material("MatSupGlia", "#6eb8c4", kind="organelle", rough_min=0.34, rough_max=0.50),
                       "Supporting glial cells (Müller / sustentacular)", "#6eb8c4", amp=0.04, freq=6.0, seed=5.0,
                       extras={"pin_anchor": [0.0, 0.64, -0.22]})

    export_glb(OUT_DIR, "neuron-type-bipolar.glb")


# ==============================================================================
# 3. ANAXONIC — RETINAL AMACRINE / LOCAL MODULATORY NEURON (ZERO AXON)
# ==============================================================================
def build_anaxonic():
    reset_scene()
    soma_c = Vector((0.0, 0.0, 0.0))

    # 1. Compact spherical cutaway Soma (zero axon hillock!)
    bm_soma = bmesh.new()
    bm_add_cutaway_dome(bm_soma, soma_c, (0.50, 0.48, 0.46), thickness=0.046, cut_dir=(0.0, 0.04, 1.0),
                        cut_dot=0.28, u_segs=40, v_segs=20,
                        hex_outer="#d4936a", hex_inner="#b87654", hex_rim="#eab488", wave_uv=(0.45, 0.5))
    create_mesh_object("Cell_body_Soma", bm_soma,
                       make_material("MatSoma", "#d4936a", kind="membrane", rough_min=0.32, rough_max=0.48),
                       "Anaxonic cell body (no axon hillock)", "#d4936a", amp=0.05, freq=5.5, seed=1.0,
                       extras={"pin_anchor": [0.0, 0.46, 0.14]})
    add_standard_soma_organelles(soma_c, soma_r=0.46, seed=3.1)

    # 2. Symmetric radiating dendrite-like Neurites (7 identical radial trees, ZERO axon!)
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
        z_bias = -0.14 if idx_b % 2 == 0 else -0.06
        p0 = d * 0.46 + Vector((0, 0, -0.05))
        p1 = d * 0.96 + perp * 0.11 + Vector((0, 0, z_bias))
        p2 = d * 1.48 - perp * 0.05 + Vector((0, 0, z_bias * 1.15))
        main = catmull_rom([p0, p1, p2], 6)
        if idx_b == 0:
            excited_path = list(reversed(main))
        elif idx_b == 3:
            opposite_path = main
        branch_paths.append(main)

        def _w_main(t, excited=(idx_b == 0)):
            return (0.44 - 0.42 * t) if excited else (0.48 + 0.34 * t)

        bm_add_tube(bm_neu, main, lambda t: 0.088 * ((1.0 - t) ** 1.35) + 0.028, rings=12,
                    color_fn=lambda t: lerp_hex_srgb("#d4936a", "#e4b282", t),
                    wave_fn_t=_w_main)
        # Clean dichotomous Y-forks strictly from the branch tip main[-1] (zero stub overhang!)
        for sign in (-1.0, 1.0):
            fork = main[-1]
            tip = fork + (d * 0.62 + perp * (0.38 * sign)) + Vector((0, 0, sign * 0.10 - 0.04))
            sub = catmull_rom([fork, fork.lerp(tip, 0.5) + perp * (0.09 * sign), tip], 5)
            bm_add_tube(bm_neu, sub, lambda t: 0.032 * (1.0 - 0.56 * t) + 0.011, rings=8,
                        hex_tint="#e4b282",
                        wave_fn_t=lambda t, ex=(idx_b == 0): (0.16 - 0.14 * t) if ex else (0.80 + 0.18 * t))
            for bpt, bu in [(sub[-1], 0.02 if idx_b == 0 else 0.96), (sub[len(sub) // 2], 0.10 if idx_b == 0 else 0.88)]:
                bm_add_ellipsoid(bm_btn, bpt, (0.052, 0.048, 0.046), u_segs=10, v_segs=8,
                                 hex_tint="#f2a472", wave_uv=(bu, 0.5))

    sig_pts = (excited_path or []) + [soma_c] + (opposite_path or [])
    create_mesh_object("Anaxonic_neurites", bm_neu,
                       make_material("MatAnaxNeu", "#e2ae7e", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Symmetric dendrite-like neurites (no axon)", "#e2ae7e", amp=0.04, freq=6.5, seed=2.0,
                       extras={"pin_anchor": [-1.15, 0.72, -0.06],
                               "signal_path": _flatten_pts(sig_pts),
                               "branch_paths": [_flatten_pts(bp) for bp in branch_paths]})
    create_mesh_object("Dendrodendritic_boutons", bm_btn,
                       make_material("MatDD", "#f2a472", kind="membrane", rough_min=0.28, rough_max=0.44),
                       "Reciprocal dendrodendritic synaptic boutons", "#f2a472", amp=0.04, freq=9.0, seed=3.0,
                       extras={"pin_anchor": [1.75, 0.35, -0.06]})

    # 3. Delicate perisynaptic retinal Müller glial filaments behind the radial arbor (opaque, organic!)
    bm_gl = bmesh.new()
    for a_deg in (68, 198, -50):
        a = math.radians(a_deg)
        gpts = catmull_rom([
            (0.45 * math.cos(a), 0.45 * math.sin(a), -0.44),
            (1.15 * math.cos(a + 0.16), 1.15 * math.sin(a + 0.16), -0.42),
            (1.85 * math.cos(a - 0.08), 1.85 * math.sin(a - 0.08), -0.36)
        ], 6)
        bm_add_tube(bm_gl, gpts, lambda t: 0.044 * math.sin(math.pi * max(0.05, min(0.95, t))) ** 0.5 + 0.014,
                    rings=10, hex_tint="#6eb8c4")
    create_mesh_object("Supporting_glial_sheath", bm_gl,
                       make_material("MatSupGlia", "#6eb8c4", kind="organelle", rough_min=0.34, rough_max=0.50),
                       "Perisynaptic retinal / glial processes", "#6eb8c4", amp=0.04, freq=6.0, seed=4.0,
                       extras={"pin_anchor": [0.55, 1.18, -0.38]})

    export_glb(OUT_DIR, "neuron-type-anaxonic.glb")


# ==============================================================================
# 4. CORTICAL PYRAMIDAL NEURON (LAYER V UMN + MULTI-ARM CNS OLIGODENDROCYTE)
# ==============================================================================
def build_pyramidal():
    reset_scene()
    soma_c = Vector((-0.35, 0.12, 0.0))

    # 1. Triangular / Conical Pyramidal Cutaway Soma!
    bm_soma = bmesh.new()
    def pyr_lump(d):
        # Taper sharply toward +Y apex, broaden flat triangular base toward -Y
        y_n = d.y
        if y_n > 0.0:
            return 1.0 - 0.24 * (y_n ** 1.3) + 0.14 * (y_n ** 3.0)
        return 1.0 + 0.16 * (abs(y_n) ** 1.1) - 0.12 * max(0.0, -y_n - 0.55)
    bm_add_cutaway_dome(bm_soma, soma_c, (0.56, 0.62, 0.50), thickness=0.052, cut_dir=(0.04, 0.02, 1.0),
                        cut_dot=0.26, u_segs=42, v_segs=22, lump_fn=pyr_lump,
                        hex_outer="#d49268", hex_inner="#b87654", hex_rim="#eab488", wave_uv=(0.30, 0.5))
    create_mesh_object("Cell_body_Soma", bm_soma,
                       make_material("MatSoma", "#d49268", kind="membrane", rough_min=0.32, rough_max=0.48),
                       "Pyramidal cell body (Layer V cortex)", "#d49268", amp=0.05, freq=5.5, seed=1.0,
                       extras={"pin_anchor": [soma_c.x - 0.42, soma_c.y - 0.26, 0.24]})
    add_standard_soma_organelles(soma_c + Vector((0.0, -0.04, 0.0)), soma_r=0.48, seed=4.2)

    # 2. Towering Organically-Curved Spine-Studded Apical Dendrite + Branched Obliques + Layer I Tuft!
    bm_ap = bmesh.new()
    ap_trunk = catmull_rom([
        (soma_c.x, soma_c.y + 0.54, -0.02),
        (soma_c.x - 0.05, soma_c.y + 1.00, -0.02),
        (soma_c.x + 0.04, soma_c.y + 1.42, 0.0),
        (soma_c.x, soma_c.y + 1.72, 0.0)
    ], 7)
    bm_add_tube(bm_ap, ap_trunk, lambda t: 0.135 * ((1.0 - t) ** 1.55) + 0.036, rings=14,
                color_fn=lambda t: lerp_hex_srgb("#d49268", "#e8b482", t),
                wave_fn_t=lambda t: (0.28 - 0.22 * t, 0.90))
    for bi, (frac, side, dz) in enumerate([(0.32, -1.0, -0.08), (0.48, 1.0, 0.10), (0.66, -1.0, 0.08), (0.80, 1.0, -0.10)]):
        idx = int(frac * (len(ap_trunk) - 1))
        p0 = ap_trunk[idx]
        p1 = p0 + Vector((side * 0.48, 0.16, dz))
        p2 = p0 + Vector((side * 0.92, 0.44, dz * 1.4))
        ob = catmull_rom([p0, p1, p2], 5)
        bm_add_tube(bm_ap, ob, lambda t: 0.034 * (1.0 - 0.65 * t) + 0.010, rings=8, hex_tint="#e8b482",
                    wave_fn_t=lambda t, f=frac: (0.22 - 0.16 * f - 0.05 * t, 0.90))
        # Secondary organic fork off each oblique branch
        ob_fork = catmull_rom([ob[len(ob) // 2], ob[len(ob) // 2] + Vector((side * 0.24, 0.26, -dz)), ob[len(ob) // 2] + Vector((side * 0.42, 0.44, -dz * 1.4))], 4)
        bm_add_tube(bm_ap, ob_fork, lambda t: 0.020 * (1.0 - 0.60 * t) + 0.008, rings=7, hex_tint="#edc08e",
                    wave_fn_t=lambda t: (0.10, 0.90))
        for sf in (0.38, 0.76):
            sp = ob[int(sf * (len(ob) - 1))]
            bm_add_dendritic_spine(bm_ap, sp, (side * 0.3, 0.9, 0.2), scale=0.88, wave_uv=(0.10, 0.90))
    # Lush Layer I Apical Tuft crown
    top = ap_trunk[-1]
    for dx, dy, dz in [(-1.05, 0.36, 0.12), (-0.48, 0.48, -0.16), (0.04, 0.50, 0.14), (0.58, 0.46, -0.14), (1.08, 0.34, 0.10)]:
        tf = catmull_rom([top, top + Vector((dx * 0.50, dy * 0.55, dz * 0.5)), top + Vector((dx, dy, dz))], 5)
        bm_add_tube(bm_ap, tf, lambda t: 0.032 * (1.0 - 0.65 * t) + 0.009, rings=8, hex_tint="#edc08e",
                    wave_fn_t=lambda t: (0.08 - 0.06 * t, 0.90))
        bm_add_dendritic_spine(bm_ap, tf[len(tf) // 2], (0.0, 0.9, 0.3), scale=0.90, wave_uv=(0.04, 0.90))
    create_mesh_object("Apical_dendrite", bm_ap,
                       make_material("MatApical", "#e8b482", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Apical dendrite & Layer I tuft", "#e8b482", amp=0.04, freq=7.0, seed=2.0,
                       extras={"pin_anchor": [soma_c.x + 0.05, soma_c.y + 1.35, 0.06],
                               "apical_path": _flatten_pts(list(reversed(ap_trunk)))})

    # 3. Skirt of Curved Basal Dendrites radiating strictly from outer base corners
    bm_bas = bmesh.new()
    basal_dirs = [(-0.92, -0.22, -0.16), (-0.76, -0.58, 0.12), (-0.82, -0.42, -0.45),
                  (0.88, -0.20, -0.14), (0.72, -0.54, 0.14), (0.78, -0.38, -0.42)]
    for di, raw in enumerate(basal_dirs):
        d = Vector(raw).normalized()
        p0 = soma_c + Vector((math.copysign(0.46, d.x), -0.34, -0.06))
        p1 = p0 + d * 0.55 + Vector((0.0, 0.08, 0.0))
        p2 = p0 + d * 1.12 + Vector((0.0, -0.18, 0.08 * (1 if di % 2 else -1)))
        bp = catmull_rom([p0, p1, p2], 5)
        bm_add_tube(bm_bas, bp, lambda t: 0.062 * ((1.0 - t) ** 1.3) + 0.013, rings=10,
                    color_fn=lambda t: lerp_hex_srgb("#d49268", "#e2ad7d", t),
                    wave_fn_t=lambda t: 0.28 - 0.18 * t)
        bm_add_dendritic_spine(bm_bas, bp[len(bp) // 2], (0.0, 0.8, 0.4), scale=0.82, wave_uv=(0.18, 0.5))
    create_mesh_object("Basal_dendrites", bm_bas,
                       make_material("MatBasal", "#e0a978", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Basal dendritic skirt", "#e0a978", amp=0.04, freq=7.0, seed=3.0,
                       extras={"pin_anchor": [soma_c.x - 1.05, soma_c.y - 0.52, 0.02]})

    # 4. Axon Hillock + AIS cleanly BELOW soma inner wall (zero yellow cone intrusion!)
    ax_full = catmull_rom([
        (soma_c.x, soma_c.y - 0.58, 0.0),
        (soma_c.x + 0.02, soma_c.y - 0.90, 0.0),
        (soma_c.x + 0.18, soma_c.y - 1.48, 0.0),
        (soma_c.x + 0.74, soma_c.y - 1.94, 0.0),
        (soma_c.x + 1.56, soma_c.y - 1.98, 0.0),
        (soma_c.x + 2.34, soma_c.y - 1.90, 0.0),
    ], 10)
    bm_ais = bmesh.new()
    ais_pts = ax_full[:9]
    bm_add_tube(bm_ais, ais_pts, lambda t: 0.130 * ((1.0 - t) ** 1.8) + 0.054, rings=14, hex_tint="#f0b65c",
                wave_fn_t=lambda t: 0.31 + 0.08 * t)
    create_mesh_object("Axon_initial_segment", bm_ais,
                       make_material("MatAIS", "#f0b65c", kind="protein", rough_min=0.28, rough_max=0.42),
                       "Axon hillock & initial segment (AIS)", "#f0b65c", amp=0.04, freq=9.0, seed=4.0,
                       extras={"pin_anchor": [ais_pts[4].x - 0.06, ais_pts[4].y, 0.06]})

    bm_ax = bmesh.new()
    ax_body = ax_full[8:]
    bm_add_tube(bm_ax, ax_body, 0.054, rings=14, hex_tint="#dca478",
                wave_fn_t=lambda t: 0.39 + 0.51 * t)
    # Visible neighboring CNS axon running through the oligodendrocyte's 3rd myelin sheath!
    neighbor_ax = [Vector((0.62 + 1.24 * k / 12.0, -0.78 + 0.08 * k / 12.0, -0.22)) for k in range(13)]
    bm_add_tube(bm_ax, neighbor_ax, 0.044, rings=10, hex_tint="#c29a7c", wave_fn_t=lambda _t: 0.0)
    create_mesh_object("Axon_axolemma", bm_ax,
                       make_material("MatAxon", "#dca478", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Corticospinal projection axon (CNS)", "#dca478", amp=0.04, freq=6.0, seed=5.0,
                       extras={"pin_anchor": [ax_body[len(ax_body) // 2].x, ax_body[len(ax_body) // 2].y - 0.06, 0.04],
                               "signal_path": _flatten_pts(ax_full)})

    # 5. SIGNATURE CNS OLIGODENDROCYTE wrapping MULTIPLE internodes (+ neighboring CNS axon!)
    bm_mye = bmesh.new()
    bm_oligo = bmesh.new()
    seg1 = ax_body[3:15]
    seg2 = ax_body[19:33]
    add_myelin_internode(bm_mye, seg1, r_inner=0.060, r_outer=0.132, cutaway=True, hex_outer="#89c9de", hex_inner="#b8e7f4")
    add_myelin_internode(bm_mye, seg2, r_inner=0.060, r_outer=0.132, cutaway=False, hex_outer="#89c9de")
    neighbor_pts = neighbor_ax[2:11]
    add_myelin_internode(bm_mye, neighbor_pts, r_inner=0.050, r_outer=0.114, cutaway=False, hex_outer="#7db9cf")

    oligo_c = Vector((0.88, -1.32, -0.14))
    bm_add_ellipsoid(bm_oligo, oligo_c, (0.24, 0.19, 0.18), u_segs=18, v_segs=12, noise_amp=0.08, hex_tint="#5da3ab")
    bm_add_ellipsoid(bm_oligo, oligo_c + Vector((0.0, 0.02, 0.10)), (0.11, 0.09, 0.08), u_segs=12, v_segs=8, hex_tint="#3e6878")
    # 3 radiating oligodendrocyte cytoplasmic arms contacting all 3 myelin sheaths!
    for tgt in [seg1[len(seg1) // 2], seg2[len(seg2) // 2], neighbor_pts[len(neighbor_pts) // 2]]:
        arm = catmull_rom([oligo_c, oligo_c.lerp(tgt, 0.5) + Vector((0.0, 0.08, 0.04)), tgt], 6)
        bm_add_tube(bm_oligo, arm, lambda t: 0.046 * (1.0 - 0.52 * t) + 0.018, rings=10, hex_tint="#6bb3bb")
    create_mesh_object("Oligodendrocyte", bm_oligo,
                       make_material("MatOligo", "#5da3ab", kind="organelle", rough_min=0.32, rough_max=0.48),
                       "Oligodendrocyte (myelinates multiple CNS axons)", "#5da3ab", amp=0.05, freq=8.0, seed=6.0,
                       extras={"pin_anchor": [oligo_c.x + 0.16, oligo_c.y + 0.14, 0.04]})
    create_mesh_object("Myelin_sheath", bm_mye,
                       make_material("MatMyelin", "#89c9de", kind="myelin", rough_min=0.22, rough_max=0.38, normal_strength=0.16),
                       "CNS myelin sheath (oligodendrocyte wraps)", "#89c9de", amp=0.04, freq=6.0, seed=7.0,
                       extras={"pin_anchor": [seg1[5].x - 0.12, seg1[5].y, 0.08]})

    # 6. Nodes of Ranvier along CNS projection axon
    bm_nod = bmesh.new()
    n1 = ax_body[17]
    n2 = ax_body[35]
    node_centers = [n1, n2]
    node_wave_u = [round(0.39 + 0.51 * (17 / len(ax_body)), 4), round(0.39 + 0.51 * (35 / len(ax_body)), 4)]
    for nc, nu in zip(node_centers, node_wave_u):
        bm_add_sphere(bm_nod, nc, 0.068, segs=12, rings=8, hex_tint="#f5be66", wave_uv=(nu, 0.5))
    create_mesh_object("Nodes_of_Ranvier", bm_nod,
                       make_material("MatNodes", "#f5be66", kind="protein", rough_min=0.26, rough_max=0.42),
                       "Nodes of Ranvier", "#f5be66", amp=0.03, freq=10.0, seed=8.0,
                       extras={"pin_anchor": [n1.x, n1.y - 0.06, 0.04],
                               "node_centers": _flatten_pts(node_centers),
                               "node_wave_u": node_wave_u})

    # 7. Descending Axon Terminals
    bm_term = bmesh.new()
    end_p = ax_full[-1]
    for dy, dz in [(0.32, 0.12), (0.06, -0.22), (-0.26, 0.16), (-0.42, -0.10)]:
        tp = catmull_rom([end_p, end_p + Vector((0.30, dy * 0.55, dz * 0.55)), end_p + Vector((0.60, dy, dz))], 5)
        bm_add_tube(bm_term, tp, lambda t: 0.040 * (1.0 - 0.52 * t), rings=9, hex_tint="#e3926b",
                    wave_fn_t=lambda t: 0.90 + 0.09 * t)
        bm_add_ellipsoid(bm_term, tp[-1], (0.082, 0.062, 0.060), u_segs=12, v_segs=8, hex_tint="#f2a278", wave_uv=(0.99, 0.5))
    create_mesh_object("Axon_terminals", bm_term,
                       make_material("MatTerm", "#e89870", kind="membrane", rough_min=0.28, rough_max=0.44),
                       "Corticospinal axon terminals", "#e89870", amp=0.04, freq=8.0, seed=9.0,
                       extras={"pin_anchor": [end_p.x + 0.58, end_p.y + 0.30, 0.14]})

    export_glb(OUT_DIR, "neuron-type-pyramidal.glb")


# ==============================================================================
# 5. CEREBELLAR PURKINJE NEURON (FLAT 2D-PLANAR CORAL FAN + PARALLEL & CLIMBING)
# ==============================================================================
def build_purkinje():
    reset_scene()
    soma_c = Vector((0.0, -0.58, 0.0))

    # 1. Flask / Pear-Shaped Cutaway Soma
    bm_soma = bmesh.new()
    def pear_lump(d):
        return 1.0 - 0.18 * max(0.0, d.y) + 0.12 * max(0.0, -d.y)
    bm_add_cutaway_dome(bm_soma, soma_c, (0.48, 0.54, 0.44), thickness=0.048, cut_dir=(0.0, 0.04, 1.0),
                        cut_dot=0.26, u_segs=40, v_segs=20, lump_fn=pear_lump,
                        hex_outer="#d49268", hex_inner="#b87654", hex_rim="#eab488", wave_uv=(0.44, 0.5))
    create_mesh_object("Cell_body_Soma", bm_soma,
                       make_material("MatSoma", "#d49268", kind="membrane", rough_min=0.32, rough_max=0.48),
                       "Flask-shaped Purkinje cell body", "#d49268", amp=0.05, freq=5.5, seed=1.0,
                       extras={"pin_anchor": [-0.36, soma_c.y - 0.18, 0.22]})
    add_standard_soma_organelles(soma_c + Vector((0.0, -0.04, 0.0)), soma_r=0.44, seed=5.1)

    # 2. Iconic Flat 2D-Planar Coral-Like Dendritic Fan (|z| <= 0.09 across entire 4.0-unit canopy!)
    bm_fan = bmesh.new()
    primary_climb_path = []

    def grow_branch(p0, angle_deg, length, radius, depth, max_depth):
        rad = math.radians(angle_deg)
        sway = 0.06 * length * math.sin(depth * 1.9 + angle_deg * 0.07)
        p1 = p0 + Vector((math.cos(rad) * length * 0.52 - math.sin(rad) * sway,
                          math.sin(rad) * length * 0.52 + math.cos(rad) * sway,
                          0.016 * math.sin(depth * 2.1 + angle_deg)))
        p2 = p0 + Vector((math.cos(rad) * length, math.sin(rad) * length, 0.014 * math.cos(depth * 1.7 + angle_deg)))
        pts = catmull_rom([p0, p1, p2], 4)
        u_far = max(0.02, 0.42 - (depth + 1) * 0.075)
        u_near = max(0.04, 0.42 - depth * 0.075)
        tag_y = 0.90 if depth <= 2 else 0.50
        bm_add_tube(bm_fan, pts, lambda t: radius * (1.0 - 0.28 * t), rings=max(6, 12 - depth * 2),
                    cap_start=False, cap_end=(depth == max_depth),
                    color_fn=lambda t: lerp_hex_srgb("#d49268", "#f0c28c", min(1.0, (depth + t) / (max_depth + 1))),
                    wave_fn_t=lambda t: (u_near + (u_far - u_near) * t, tag_y))
        if depth == 0:
            primary_climb_path.extend(pts)
        elif depth == 1 and angle_deg > 90:
            primary_climb_path.extend(pts)
        if depth >= 3:
            mid = pts[len(pts) // 2]
            bm_add_sphere(bm_fan, mid + Vector((-math.sin(rad) * 0.026, math.cos(rad) * 0.026, 0.022)),
                          0.015, segs=6, rings=5, hex_tint="#f5cb96", wave_uv=(u_far, 0.5))
        if depth < max_depth:
            spread = 32.0 - depth * 3.5
            len_f = 0.77 if depth < 2 else 0.74
            r_f = 0.68
            grow_branch(p2, angle_deg + spread, length * len_f, radius * r_f, depth + 1, max_depth)
            grow_branch(p2, angle_deg - spread * 0.92, length * (len_f * 0.96), radius * r_f, depth + 1, max_depth)

    neck = soma_c + Vector((0.0, 0.44, -0.02))
    bm_add_ellipsoid(bm_fan, neck, (0.145, 0.10, 0.125), u_segs=14, v_segs=10, hex_tint="#d49268", wave_uv=(0.43, 0.90))
    grow_branch(neck, 90.0, 0.50, 0.115, 0, 4)
    grow_branch(neck + Vector((-0.05, 0.18, 0.0)), 136.0, 0.48, 0.072, 1, 4)
    grow_branch(neck + Vector((0.05, 0.18, 0.0)), 44.0, 0.48, 0.072, 1, 4)

    create_mesh_object("Planar_dendritic_arbor", bm_fan,
                       make_material("MatPurkFan", "#e8b482", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Flat 2D-planar dendritic arbor (200k+ spines)", "#e8b482", amp=0.04, freq=6.0, seed=2.0,
                       extras={"pin_anchor": [-0.95, 1.15, 0.04]})

    # 3. Orthogonal Parallel Fibers piercing straight through the flat Z=0 fan (10 granule axons!)
    bm_pf = bmesh.new()
    for px, py in [(-1.30, 0.88), (-0.86, 1.18), (-0.42, 1.44), (0.04, 1.56), (0.52, 1.40),
                   (0.96, 1.14), (1.32, 0.82), (-0.65, 0.68), (0.08, 0.92), (0.68, 0.66)]:
        ppts = [(px, py, -0.85), (px, py, 0.0), (px, py, 0.85)]
        bm_add_tube(bm_pf, ppts, 0.013, rings=7, hex_tint="#7bc8de", wave_fn_t=lambda _t: 0.12)
        bm_add_sphere(bm_pf, (px, py, 0.0), 0.025, segs=8, rings=6, hex_tint="#aae8fa")
    create_mesh_object("Parallel_fibers", bm_pf,
                       make_material("MatParFib", "#7bc8de", kind="membrane", rough_min=0.28, rough_max=0.44),
                       "Parallel fibers (orthogonal granule axons)", "#7bc8de", amp=0.03, freq=8.0, seed=3.0,
                       extras={"pin_anchor": [0.52, 1.40, 0.55]})

    # 4. Climbing Fiber routing cleanly OUTSIDE the back-left soma wall before twining up primary trunks!
    bm_cf = bmesh.new()
    cf_pts = catmull_rom([
        (-0.58, -1.28, -0.18), (-0.62, -0.82, -0.24), (-0.56, -0.40, -0.22),
        (-0.34, -0.10, -0.16), (-0.12, 0.08, 0.06), (0.10, 0.28, -0.06),
        (-0.14, 0.50, 0.07), (-0.26, 0.78, -0.05), (-0.44, 1.04, 0.05)
    ], 5)
    bm_add_tube(bm_cf, cf_pts, 0.024, rings=8, hex_tint="#ffb347", wave_fn_t=lambda t: (0.04 + 0.36 * t, 0.90))
    create_mesh_object("Climbing_fiber", bm_cf,
                       make_material("MatClimb", "#ffb347", kind="protein", rough_min=0.26, rough_max=0.40),
                       "Climbing fiber (triggers Ca²⁺ Complex Spikes)", "#ffb347", amp=0.04, freq=10.0, seed=4.0,
                       extras={"pin_anchor": [-0.12, 0.08, 0.08], "climbing_path": _flatten_pts(cf_pts)})

    # 5. Single Inhibitory GABAergic Axon starting cleanly BELOW inner soma floor!
    ax_pts = catmull_rom([
        (0.0, soma_c.y - 0.54, 0.0),
        (0.08, soma_c.y - 0.88, 0.0),
        (0.46, soma_c.y - 1.24, 0.0),
        (1.25, soma_c.y - 1.30, 0.0),
        (2.04, soma_c.y - 1.26, 0.0),
    ], 9)
    bm_ax = bmesh.new()
    bm_add_tube(bm_ax, ax_pts, lambda t: 0.085 * ((1.0 - t) ** 2.4) + 0.048, rings=14, hex_tint="#98a8e6",
                wave_fn_t=lambda t: 0.46 + 0.46 * t)
    create_mesh_object("Axon_axolemma", bm_ax,
                       make_material("MatPurkAx", "#98a8e6", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Inhibitory GABAergic Purkinje axon", "#98a8e6", amp=0.04, freq=6.0, seed=5.0,
                       extras={"pin_anchor": [0.16, soma_c.y - 0.95, 0.05], "signal_path": _flatten_pts(ax_pts)})

    bm_mye = bmesh.new()
    s1, s2 = ax_pts[7:19], ax_pts[22:33]
    add_myelin_internode(bm_mye, s1, 0.055, 0.118, cutaway=True, hex_outer="#89c9de")
    add_myelin_internode(bm_mye, s2, 0.055, 0.118, cutaway=False, hex_outer="#89c9de")
    create_mesh_object("Myelin_sheath", bm_mye,
                       make_material("MatMyelin", "#89c9de", kind="myelin", rough_min=0.22, rough_max=0.38),
                       "CNS myelin sheath (oligodendrocyte)", "#89c9de", amp=0.04, freq=6.0, seed=6.0,
                       extras={"pin_anchor": [s1[5].x, s1[5].y - 0.10, 0.06]})

    bm_nod = bmesh.new()
    n1 = ax_pts[20]
    bm_add_sphere(bm_nod, n1, 0.060, segs=12, rings=8, hex_tint="#f5be66", wave_uv=(0.72, 0.5))
    create_mesh_object("Nodes_of_Ranvier", bm_nod,
                       make_material("MatNodes", "#f5be66", kind="protein", rough_min=0.26, rough_max=0.42),
                       "Node of Ranvier", "#f5be66", amp=0.03, freq=10.0, seed=7.0,
                       extras={"pin_anchor": [n1.x, n1.y - 0.06, 0.03],
                               "node_centers": _flatten_pts([n1]),
                               "node_wave_u": [0.72]})

    bm_term = bmesh.new()
    ep = ax_pts[-1]
    for dy, dz in [(0.26, 0.10), (-0.04, -0.18), (-0.28, 0.12)]:
        tp = catmull_rom([ep, ep + Vector((0.26, dy * 0.5, dz * 0.5)), ep + Vector((0.52, dy, dz))], 5)
        bm_add_tube(bm_term, tp, lambda t: 0.034 * (1.0 - 0.45 * t), rings=9, hex_tint="#889ce6",
                    wave_fn_t=lambda t: 0.92 + 0.07 * t)
        bm_add_ellipsoid(bm_term, tp[-1], (0.075, 0.056, 0.056), u_segs=12, v_segs=8, hex_tint="#9fb2f2", wave_uv=(0.99, 0.5))
    create_mesh_object("Axon_terminals", bm_term,
                       make_material("MatTerm", "#8f9fe8", kind="membrane", rough_min=0.28, rough_max=0.44),
                       "GABAergic terminals (to deep cerebellar nuclei)", "#8f9fe8", amp=0.04, freq=8.0, seed=8.0,
                       extras={"pin_anchor": [ep.x + 0.50, ep.y + 0.24, 0.12]})

    export_glb(OUT_DIR, "neuron-type-purkinje.glb")


# ==============================================================================
# 6. SPINAL / CORTICAL INTERNEURON (UNMYELINATED LOCAL BASKET CELL + ASTROCYTE)
# ==============================================================================
def build_interneuron():
    reset_scene()
    soma_c = Vector((-1.15, 0.0, 0.0))
    target_c = Vector((1.75, 0.0, 0.0))

    # 1. Stellate Cutaway Soma
    bm_soma = bmesh.new()
    bm_add_cutaway_dome(bm_soma, soma_c, (0.48, 0.46, 0.44), thickness=0.046, cut_dir=(0.04, 0.04, 1.0),
                        cut_dot=0.26, u_segs=40, v_segs=20,
                        hex_outer="#d49268", hex_inner="#b87654", hex_rim="#eab488", wave_uv=(0.28, 0.5))
    create_mesh_object("Cell_body_Soma", bm_soma,
                       make_material("MatSoma", "#d49268", kind="membrane", rough_min=0.32, rough_max=0.48),
                       "Stellate interneuron soma", "#d49268", amp=0.05, freq=5.5, seed=1.0,
                       extras={"pin_anchor": [soma_c.x - 0.34, soma_c.y + 0.30, 0.20]})
    add_standard_soma_organelles(soma_c, soma_r=0.44, seed=6.2)

    # 2. Organically-Curved Stellate Smooth Dendrites radiating strictly from outer soma wall
    bm_den = bmesh.new()
    den_dirs = [(-0.95, 0.32, -0.10), (-0.75, 0.72, -0.18), (-0.28, 0.94, -0.14),
                (-0.96, -0.34, 0.10), (-0.70, -0.74, -0.16), (-0.25, -0.92, -0.12)]
    for di, raw in enumerate(den_dirs):
        d = Vector(raw).normalized()
        perp = Vector((-d.y, d.x, 0.0))
        p0 = soma_c + d * 0.45 + Vector((0, 0, -0.04))
        p1 = soma_c + d * 0.94 + perp * (0.10 * (1 if di % 2 else -1)) + Vector((0, 0, -0.06))
        p2 = soma_c + d * 1.44 - perp * (0.06 * (1 if di % 2 else -1)) + Vector((0, 0, 0.08 * (1 if di % 2 else -1)))
        dp = catmull_rom([p0, p1, p2], 5)
        bm_add_tube(bm_den, dp, lambda t: 0.066 * ((1.0 - t) ** 1.35) + 0.014, rings=10,
                    color_fn=lambda t: lerp_hex_srgb("#d49268", "#e2ad7d", t),
                    wave_fn_t=lambda t: 0.26 - 0.22 * t)
        fk = dp[len(dp) // 2]
        ftip = fk + Vector((d.x * 0.44 - d.y * 0.34, d.y * 0.44 + d.x * 0.34, -0.08))
        bm_add_tube(bm_den, catmull_rom([fk, fk.lerp(ftip, 0.5) + perp * 0.06, ftip], 4), lambda t: 0.028 * (1.0 - 0.65 * t),
                    rings=8, hex_tint="#e2ad7d", wave_fn_t=lambda t: 0.14 - 0.10 * t)
    create_mesh_object("Dendrites", bm_den,
                       make_material("MatDen", "#e2ad7d", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Smooth stellate dendrites", "#e2ad7d", amp=0.04, freq=6.5, seed=2.0,
                       extras={"pin_anchor": [-2.18, 0.52, -0.04]})

    # 3. Unmyelinated Heavily-Branched Local Axon (NO MYELIN -> Continuous Conduction!)
    ax_main = catmull_rom([
        (soma_c.x + 0.46, 0.0, 0.0), (-0.15, 0.04, 0.0), (0.58, -0.02, 0.0), (1.16, 0.0, 0.0)
    ], 8)
    bm_ax = bmesh.new()
    bm_btn = bmesh.new()
    bm_add_tube(bm_ax, ax_main, lambda t: 0.092 * ((1.0 - t) ** 2.2) + 0.042, rings=14,
                color_fn=lambda t: lerp_hex_srgb("#d49268", "#8ca4e6", min(1.0, t * 1.4)),
                wave_fn_t=lambda t: 0.30 + 0.38 * t)

    # 6 curved pericellular "basket" branches wrapping around the ghosted target soma!
    basket_paths = []
    for k in range(6):
        ang = (k / 6.0) * 2.0 * math.pi + 0.25
        y_off = 0.52 * math.sin(ang)
        z_off = 0.46 * math.cos(ang)
        b_pts = catmull_rom([
            ax_main[-1],
            Vector((1.42, y_off * 0.85, z_off * 0.72)),
            Vector((1.80, y_off * 1.02, z_off * 0.96)),
            Vector((2.14, y_off * 0.58, z_off * 0.62)),
        ], 6)
        basket_paths.append(b_pts)
        bm_add_tube(bm_ax, b_pts, lambda t: 0.032 * (1.0 - 0.38 * t), rings=9, hex_tint="#8ca4e6",
                    wave_fn_t=lambda t: 0.68 + 0.24 * t)
        for bf, bu in [(0.62, 0.90), (0.98, 0.98)]:
            bp = b_pts[int(bf * (len(b_pts) - 1))]
            bm_add_ellipsoid(bm_btn, bp, (0.062, 0.052, 0.052), u_segs=10, v_segs=8,
                             hex_tint="#9eb5f5", wave_uv=(bu, 0.5))

    create_mesh_object("Unmyelinated_axon", bm_ax,
                       make_material("MatUnmyeAx", "#8ca4e6", kind="membrane", rough_min=0.28, rough_max=0.44),
                       "Unmyelinated local axon (continuous conduction)", "#8ca4e6", amp=0.04, freq=7.0, seed=3.0,
                       extras={"pin_anchor": [0.22, 0.06, 0.04],
                               "signal_path": _flatten_pts(ax_main + basket_paths[0]),
                               "branch_paths": [_flatten_pts(bp) for bp in basket_paths]})
    create_mesh_object("Basket_terminals", bm_btn,
                       make_material("MatBasket", "#9eb5f5", kind="membrane", rough_min=0.26, rough_max=0.42),
                       "Pericellular basket terminals (GABA / glycine)", "#9eb5f5", amp=0.04, freq=9.0, seed=4.0,
                       extras={"pin_anchor": [1.80, 0.52, 0.24]})

    # 4. Translucent Ghosted Target Neuron Soma nestled inside the basket!
    bm_tgt = bmesh.new()
    bm_add_ellipsoid(bm_tgt, target_c, (0.44, 0.44, 0.40), u_segs=26, v_segs=16, hex_tint="#94aeb8")
    bm_add_tube(bm_tgt, [(target_c.x + 0.38, 0.0, 0.0), (target_c.x + 0.85, 0.0, 0.0)],
                lambda t: 0.14 * (1.0 - 0.60 * t), rings=12, hex_tint="#94aeb8")
    create_mesh_object("Target_neuron_ghost", bm_tgt,
                       make_material("MatTargetGhost", "#94aeb8", kind="membrane", rough_min=0.25, rough_max=0.40, alpha=0.38),
                       "Inhibited target neuron (postsynaptic soma)", "#94aeb8", amp=0.03, freq=5.0, seed=5.0,
                       extras={"pin_anchor": [target_c.x + 0.30, 0.26, 0.26]})

    # 5. Organic Opaque Protoplasmic CNS Astrocyte with curved branching arms & perisynaptic endfeet!
    bm_ast = bmesh.new()
    ast_c = Vector((0.32, 0.86, -0.26))
    bm_add_ellipsoid(bm_ast, ast_c, (0.20, 0.16, 0.15), u_segs=18, v_segs=12, noise_amp=0.08, hex_tint="#64bab2")
    bm_add_ellipsoid(bm_ast, ast_c + Vector((0.0, 0.02, 0.09)), (0.09, 0.075, 0.065), u_segs=12, v_segs=8, hex_tint="#3f787a")
    for adeg, reach in [(25, 0.65), (82, 0.56), (142, 0.62), (205, 0.68), (262, 0.78), (318, 0.72)]:
        a = math.radians(adeg)
        d = Vector((math.cos(a), math.sin(a), 0.0))
        perp = Vector((-d.y, d.x, 0.0))
        ap = catmull_rom([ast_c + d * 0.14, ast_c + d * (reach * 0.52) + perp * 0.09 + Vector((0, 0, 0.06)),
                          ast_c + d * reach - perp * 0.04 + Vector((0, 0, 0.14))], 5)
        bm_add_tube(bm_ast, ap, lambda t: 0.042 * ((1.0 - t) ** 1.3) + 0.011, rings=9, hex_tint="#78ccc4")
        # Fine secondary branch + flattened endfoot on lower arms reaching toward the circuit!
        fk = ap[len(ap) // 2]
        sub_tip = fk + (d * 0.28 + perp * 0.22) + Vector((0, 0, 0.06))
        bm_add_tube(bm_ast, catmull_rom([fk, fk.lerp(sub_tip, 0.5), sub_tip], 4),
                    lambda t: 0.022 * (1.0 - 0.55 * t) + 0.007, rings=7, hex_tint="#8cdbd3")
        if adeg in (262, 318):
            bm_add_ellipsoid(bm_ast, ap[-1], (0.065, 0.032, 0.052), u_segs=10, v_segs=7, hex_tint="#8cdbd3")
    create_mesh_object("Astrocytic_process", bm_ast,
                       make_material("MatAstro", "#64bab2", kind="organelle", rough_min=0.34, rough_max=0.50),
                       "Protoplasmic astrocyte (CNS homeostatic glia)", "#64bab2", amp=0.05, freq=8.0, seed=6.0,
                       extras={"pin_anchor": [ast_c.x + 0.12, ast_c.y + 0.14, -0.12]})

    export_glb(OUT_DIR, "neuron-type-interneuron.glb")


# ==============================================================================
# 7. AUTONOMIC POSTGANGLIONIC NEURON (REMAK SCHWANN + EN PASSANT VARICOSITIES)
# ==============================================================================
def build_autonomic():
    reset_scene()
    soma_c = Vector((-2.08, 0.08, 0.0))

    # 1. Autonomic Ganglion Multipolar Cutaway Soma
    bm_soma = bmesh.new()
    bm_add_cutaway_dome(bm_soma, soma_c, (0.48, 0.46, 0.44), thickness=0.046, cut_dir=(0.04, 0.04, 1.0),
                        cut_dot=0.26, u_segs=40, v_segs=20,
                        hex_outer="#d49268", hex_inner="#b87654", hex_rim="#eab488", wave_uv=(0.24, 0.5))
    create_mesh_object("Cell_body_Soma", bm_soma,
                       make_material("MatSoma", "#d49268", kind="membrane", rough_min=0.32, rough_max=0.48),
                       "Autonomic ganglion cell body (postganglionic)", "#d49268", amp=0.05, freq=5.5, seed=1.0,
                       extras={"pin_anchor": [soma_c.x - 0.34, soma_c.y + 0.30, 0.20]})
    add_standard_soma_organelles(soma_c, soma_r=0.44, seed=7.3)

    # 2. Short Ganglionic Dendrites seated cleanly on outer soma wall
    bm_den = bmesh.new()
    for raw in [(-0.92, 0.42, -0.10), (-0.64, 0.80, -0.16), (-0.95, -0.32, 0.08), (-0.58, -0.82, -0.14)]:
        d = Vector(raw).normalized()
        dp = catmull_rom([soma_c + d * 0.46 + Vector((0, 0, -0.04)), soma_c + d * 0.82, soma_c + d * 1.16], 5)
        bm_add_tube(bm_den, dp, lambda t: 0.058 * ((1.0 - t) ** 1.3) + 0.014, rings=10,
                    color_fn=lambda t: lerp_hex_srgb("#d49268", "#e2ad7d", t),
                    wave_fn_t=lambda t: 0.22 - 0.20 * t)
    create_mesh_object("Dendrites", bm_den,
                       make_material("MatDen", "#e2ad7d", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Ganglionic dendrites (preganglionic input)", "#e2ad7d", amp=0.04, freq=6.5, seed=2.0,
                       extras={"pin_anchor": [soma_c.x - 0.85, soma_c.y + 0.42, -0.02]})

    # 3. Unmyelinated C-Fiber Axon + Branched Varicose Terminal Shaft
    ax_pts = catmull_rom([
        (soma_c.x + 0.46, 0.08, 0.0), (-0.95, 0.06, 0.0), (0.05, 0.04, 0.0),
        (0.95, 0.08, 0.02), (1.85, 0.14, 0.04), (2.75, 0.06, 0.02)
    ], 10)
    branch_b = catmull_rom([
        (0.65, 0.06, 0.01), (1.35, -0.22, 0.12), (2.05, -0.34, 0.16), (2.68, -0.28, 0.10)
    ], 7)
    bm_ax = bmesh.new()
    bm_add_tube(bm_ax, ax_pts, lambda t: 0.072 * ((1.0 - t) ** 3.0) + 0.036, rings=12, hex_tint="#dfa873",
                wave_fn_t=lambda t: 0.26 + 0.72 * t)
    bm_add_tube(bm_ax, branch_b, 0.032, rings=10, hex_tint="#dfa873",
                wave_fn_t=lambda t: 0.62 + 0.36 * t)
    create_mesh_object("Unmyelinated_axon", bm_ax,
                       make_material("MatCFiber", "#dfa873", kind="membrane", rough_min=0.30, rough_max=0.46),
                       "Unmyelinated autonomic C-fiber axon", "#dfa873", amp=0.04, freq=6.0, seed=3.0,
                       extras={"pin_anchor": [-1.25, 0.11, 0.04], "signal_path": _flatten_pts(ax_pts)})

    # 4. Non-Myelinating Remak Schwann Cell (cradling C-fiber + 2 companion unmyelinated fibers — NO spiral myelin!)
    bm_remak = bmesh.new()
    rem_pts = [Vector((-1.05 + 1.38 * k / 14.0, 0.05, -0.02)) for k in range(15)]
    bm_add_cutaway_tube_shell(bm_remak, rem_pts, outer_radii=0.145, inner_radii=0.068, rings=18,
                              arc=1.35 * math.pi, ang_center=math.pi, hex_outer="#6db5ac", hex_inner="#92d4cc")
    # Remak Schwann cell nucleus bulging cleanly on top
    bm_add_ellipsoid(bm_remak, (-0.36, 0.18, -0.04), (0.19, 0.062, 0.088), u_segs=16, v_segs=10, hex_tint="#5a9e96")
    bm_add_ellipsoid(bm_remak, (-0.36, 0.20, -0.04), (0.095, 0.035, 0.052), u_segs=10, v_segs=7, hex_tint="#3f6678")
    # Two subtle companion unmyelinated fibers nestled in the same Remak Schwann trough
    for dy, dz in [(-0.048, -0.042), (0.042, -0.052)]:
        bm_add_tube(bm_remak, [p + Vector((0, dy, dz)) for p in rem_pts], 0.022, rings=8, hex_tint="#c79e79")
    create_mesh_object("Remak_Schwann_cell", bm_remak,
                       make_material("MatRemak", "#6db5ac", kind="organelle", rough_min=0.32, rough_max=0.48),
                       "Non-myelinating Remak Schwann cell", "#6db5ac", amp=0.04, freq=7.0, seed=4.0,
                       extras={"pin_anchor": [-0.36, 0.22, 0.02]})

    # 5. String-of-Pearls En Passant Varicosities along both distal branches!
    bm_var = bmesh.new()
    var_sites = []
    var_u = []
    for f in (0.58, 0.69, 0.80, 0.90, 0.99):
        p = ax_pts[min(len(ax_pts) - 1, int(f * (len(ax_pts) - 1)))]
        var_sites.append(p)
        u = round(0.26 + 0.72 * f, 4)
        var_u.append(u)
        bm_add_ellipsoid(bm_var, p, (0.082, 0.064, 0.064), u_segs=14, v_segs=10, hex_tint="#f29d66", wave_uv=(u, 0.5))
    for f in (0.28, 0.54, 0.78, 0.98):
        p = branch_b[min(len(branch_b) - 1, int(f * (len(branch_b) - 1)))]
        var_sites.append(p)
        u = round(0.62 + 0.36 * f, 4)
        var_u.append(u)
        bm_add_ellipsoid(bm_var, p, (0.076, 0.060, 0.060), u_segs=14, v_segs=10, hex_tint="#f29d66", wave_uv=(u, 0.5))
    create_mesh_object("En_passant_varicosities", bm_var,
                       make_material("MatVaric", "#f29d66", kind="membrane", rough_min=0.26, rough_max=0.42),
                       "En passant axonal varicosities (diffuse NE/ACh)", "#f29d66", amp=0.04, freq=9.0, seed=5.0,
                       extras={"pin_anchor": [var_sites[2].x, var_sites[2].y + 0.065, 0.04],
                               "varicosity_sites": _flatten_pts(var_sites),
                               "varicosity_u": var_u})

    # 6. Authentic Fusiform Smooth Muscle Effector Spindles (tapered pointed tips + cigar-shaped central nuclei!)
    bm_sm = bmesh.new()
    for y_m, z_m in [(-0.48, -0.04), (-0.62, 0.14), (-0.46, -0.24)]:
        spts = catmull_rom([(0.65, y_m, z_m), (1.72, y_m - 0.04, z_m + 0.04), (2.82, y_m, z_m)], 10)
        bm_add_tube(bm_sm, spts, lambda t: 0.105 * (math.sin(math.pi * t) ** 0.85) + 0.008,
                    rings=14, hex_tint="#bf757c")
        bm_add_ellipsoid(bm_sm, (1.72, y_m - 0.01, z_m + 0.07), (0.24, 0.040, 0.042), u_segs=12, v_segs=8, hex_tint="#7c4760")
    create_mesh_object("Smooth_muscle_effector", bm_sm,
                       make_material("MatSmoothM", "#bf757c", kind="membrane", rough_min=0.34, rough_max=0.50),
                       "Visceral smooth muscle effector cells", "#bf757c", amp=0.04, freq=6.0, seed=6.0,
                       extras={"pin_anchor": [1.72, -0.50, 0.08]})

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
