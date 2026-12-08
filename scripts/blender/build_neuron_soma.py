"""Build the dedicated Hero Neuronal Soma & Organelle Ultrastructure GLB:
  assets/ap2-neuro/neuron-studio-soma.glb

High-resolution (~42-48K vert) Cryo-ET / Electron Microscopy cutaway neuronal soma
featuring 13 individually selectable, pinnable, isolatable, and explodable organelles:
  1. Cell_body_Soma (cutaway double-leaflet soma + Nissl-free Axon Hillock + cortical F-actin)
  2. Cytoplasm_gel (translucent refractive cytosolic meniscus)
  3. Nucleus (double nuclear envelope + perinuclear space + nuclear lamina + 32 octagonal 8-fold NPCs
              + peripheral heterochromatin plaques + 32-segment beaded euchromatin loops)
  4. Nucleolus (cutaway tripartite ultrastructure: Fibrillar Centers + DFC rings + bumpy Granular cortex)
  5. Nissl_bodies (fenestrated open-lumen Rough ER sheets continuous with ONM + Terasaki ramps + 80S ribosomes)
  6. Smooth_ER (anastomosing tubular Ca2+ reticulum bridging Rough ER, MAMs, and Axon Hillock)
  7. Golgi_apparatus (5-layer cupped cis/medial/trans dictyosome + dumbbell rims + 'Bud' 3D morph target)
  8. Mitochondria (5 hero Cryo-ET continuous-IMM cutaway mitochondria + F0F1 ATP synthases + mtDNA)
  9. Lysosomes (3 cutaway acidic lysosomes with V-ATPase knobs + 1 cutaway Multivesicular Body)
 10. Peroxisomes (3 cutaway oxidative microbodies with geometric crystalline catalase cores)
 11. Centrosome (orthogonal paired 9x3 microtubule-triplet centrioles + radiating MTOC aster)
 12. Free_polyribosomes (curved cytosolic mRNA filaments threaded with 80S polyribosome rosettes)
 13. Cytoskeleton_microtubules (polarized somatic microtubules + interwoven neurofilaments)

Exports rich telemetry & GPU-instancing extras:
  - ribosome_instances (360+ bi-lobed 80S ribosome positions + normals)
  - mrna_paths, copii_paths, secretory_paths, autophagy_paths, atp_sites, mam_sites

Usage:
  blender --background --disable-autoexec --python-exit-code 1 --python scripts/blender/build_neuron_soma.py -- assets/ap2-neuro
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
    B,
    apply_morph_target,
    bm_add_centrosome_pair,
    bm_add_cutaway_dome,
    bm_add_cutaway_mitochondrion,
    bm_add_cutaway_tube_shell,
    bm_add_ellipsoid,
    bm_add_er_cisterna_open,
    bm_add_free_polyribosomes,
    bm_add_golgi_dictyosome,
    bm_add_lysosome,
    bm_add_peroxisome,
    bm_add_smooth_er_network,
    bm_add_sphere,
    bm_add_tube,
    bm_add_ultrastructural_nucleus,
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
OUT_DIR.mkdir(parents=True, exist_ok=True)


def _flatten_pts(pts):
    return [round(v, 4) for p in pts for v in (p.x, p.y, p.z)]


def build_hero_soma():
    reset_scene()
    soma_c = Vector((0.0, 0.0, 0.0))
    rx_s, ry_s, rz_s = 1.18, 1.08, 0.94

    # 1. Seamless Cutaway Soma + Nissl-Free Axon Hillock Funnel + Proximal Dendrite Roots + Cortical F-Actin
    bm_soma = bmesh.new()
    dend_roots = [
        Vector((-0.95, 0.30, -0.22)).normalized(),
        Vector((-0.72, 0.72, -0.26)).normalized(),
        Vector((-0.18, 0.96, -0.28)).normalized(),
        Vector((-0.82, -0.60, -0.24)).normalized(),
        Vector((-0.24, -0.94, -0.28)).normalized(),
    ]

    def soma_lump(d):
        flare = 0.0
        for dd in dend_roots:
            dp = max(0.0, d.dot(dd))
            if dp > 0.75:
                flare += 0.16 * ((dp - 0.75) / 0.25) ** 2
        # Smooth organic funnel bulge toward the right (+X) axon hillock mouth
        if d.x > 0.65:
            flare += 0.12 * ((d.x - 0.65) / 0.35) ** 1.6
        return 1.0 + min(0.22, flare) + 0.025 * math.sin(4.0 * math.atan2(d.y, d.z))

    # Build thick cutaway bowl opening +Z
    bm_add_cutaway_dome(
        bm_soma, soma_c, (rx_s, ry_s, rz_s), thickness=0.072,
        cut_dir=(0.04, 0.03, 0.998), cut_dot=0.22, u_segs=52, v_segs=26,
        lump_fn=soma_lump,
        hex_outer="#d98c78", hex_inner="#a66252", hex_rim="#eba894",
    )

    # Seamless Axon Hillock cutaway funnel extending +X (x = 0.94 -> 1.92) — visibly FREE of Nissl bodies!
    hill_pts = [Vector((0.92 + 1.00 * k / 18.0, 0.03 * math.sin(k * 0.25), -0.08 + 0.02 * math.cos(k * 0.2))) for k in range(19)]
    bm_add_cutaway_tube_shell(
        bm_soma, hill_pts,
        outer_radii=lambda t: 0.44 * ((1.0 - t) ** 1.65) + 0.17,
        inner_radii=lambda t: max(0.115, (0.44 * ((1.0 - t) ** 1.65) + 0.17) - (0.062 - 0.020 * t)),
        rings=28, arc=1.36 * math.pi, ang_center=math.pi, cap_start=False, cap_end=True,
        hex_outer="#e09a74", hex_inner="#b37158",
    )

    # Flared proximal dendritic trunk stumps emerging cleanly off outer posterior-left soma shell (zero inner bowl poke!)
    for di, dd in enumerate(dend_roots):
        p0 = Vector((dd.x * rx_s * 0.99, dd.y * ry_s * 0.99, dd.z * rz_s * 0.99 - 0.14))
        p1 = p0 + dd * 0.42
        p2 = p0 + dd * 0.78 + Vector((0.0, 0.08 * (1 if di % 2 == 0 else -1), -0.06))
        bm_add_tube(bm_soma, catmull_rom([p0, p1, p2], 5),
                    lambda t: 0.145 * ((1.0 - t) ** 1.55) + 0.048, rings=12, cap_start=False,
                    color_fn=lambda t: lerp_hex_srgb("#d98c78", "#a8cca8", t))

    # Sub-membrane Cortical F-Actin delicate filamentous rim hugging the inner soma cortex
    for ai in range(6):
        ang0 = ai * 1.04 + 0.2
        apts = []
        for k in range(11):
            a = ang0 + k * 0.11
            z_a = -0.34 - 0.22 * math.sin(k * 0.6 + ai)
            r_xy = math.sqrt(max(0.15, 1.0 - (z_a / rz_s) ** 2))
            apts.append(Vector((math.cos(a) * rx_s * 0.91 * r_xy, math.sin(a) * ry_s * 0.91 * r_xy, z_a)))
        bm_add_tube(bm_soma, catmull_rom(apts, 2), 0.008, rings=5, hex_tint="#f2b8a2")

    create_mesh_object(
        "Cell_body_Soma", bm_soma,
        make_material("MatHeroSoma", "#d98c78", kind="membrane", rough_min=0.26, rough_max=0.42, normal_strength=0.26),
        "Cell body (Soma) & Nissl-free axon hillock", "#d98c78", amp=0.055, freq=4.5, seed=1.0,
        extras={"pin_anchor": [-0.72, 0.84, 0.24]},
    )

    # 2. Translucent Refractive Cytoplasm_gel meniscus
    bm_gel = bmesh.new()
    bm_add_cutaway_dome(
        bm_gel, Vector((-0.02, 0.0, -0.08)), (rx_s * 0.88, ry_s * 0.88, rz_s * 0.84),
        thickness=0.020, cut_dir=(0.04, 0.03, 0.998), cut_dot=0.38, u_segs=32, v_segs=14,
        hex_outer="#dea68b", hex_inner="#dea68b", hex_rim="#f0c5ad",
    )
    create_mesh_object(
        "Cytoplasm_gel", bm_gel,
        make_material("MatHeroCytosol", "#e0ae8f", kind="cytosol", rough_min=0.10, rough_max=0.18, alpha=0.16, normal_strength=0.10),
        "Cytoplasm (cytosol gel)", "#e0ae8f", amp=0.02, freq=3.5, seed=1.5,
        snap_anchor=True, ao_strength=0.0,
        extras={"pin_anchor": [-0.36, -0.32, -0.22]},
    )

    # 3 & 4. Hero Double-Envelope Nucleus (ONM + perinuclear space + INM + lamina + 32 octagonal NPCs
    #         + heterochromatin + 32-seg beaded euchromatin) & Cutaway Tripartite Nucleolus (FC / DFC / GC)
    nuc_c = Vector((-0.18, 0.04, -0.14))
    nuc_r = (0.43, 0.39, 0.36)
    bm_nuc = bmesh.new()
    bm_nl = bmesh.new()
    bm_add_ultrastructural_nucleus(bm_nuc, bm_nl, nuc_c, nuc_r, scale=1.92, seed=2.2, detail="hero",
                                   cut_dir=(0.08, 0.05, 0.995), cut_dot=0.26)
    mrna_paths = [
        _flatten_pts(catmull_rom([
            nuc_c + Vector((0.0, 0.0, 0.04)),
            nuc_c + Vector((-0.34, 0.24, 0.08)),
            Vector((-0.68, 0.42, 0.06)),
        ], 5)),
        _flatten_pts(catmull_rom([
            nuc_c + Vector((0.0, 0.0, 0.04)),
            nuc_c + Vector((-0.36, -0.22, 0.08)),
            Vector((-0.68, -0.40, 0.06)),
        ], 5)),
        _flatten_pts(catmull_rom([
            nuc_c + Vector((0.0, 0.0, 0.04)),
            nuc_c + Vector((0.30, 0.26, 0.08)),
            Vector((0.26, 0.56, 0.04)),
        ], 5)),
    ]
    create_mesh_object(
        "Nucleus", bm_nuc,
        make_material("MatHeroNucleus", "#8c74c7", kind="organelle", rough_min=0.28, rough_max=0.44, normal_strength=0.30),
        "Nucleus (double envelope, lamina & 8-fold NPCs)", "#8c74c7", amp=0.05, freq=7.5, seed=2.0,
        extras={"pin_anchor": [nuc_c.x - 0.26, nuc_c.y + 0.28, nuc_c.z + 0.24], "mrna_paths": mrna_paths},
    )
    nl_c = nuc_c + Vector((0.03, 0.02, -0.05))
    create_mesh_object(
        "Nucleolus", bm_nl,
        make_material("MatHeroNucleolus", "#cc6a98", kind="organelle", rough_min=0.32, rough_max=0.48, normal_strength=0.28),
        "Nucleolus (tripartite FC · DFC · GC)", "#cc6a98", amp=0.05, freq=12.0, seed=2.6,
        extras={"pin_anchor": [nl_c.x, nl_c.y, nl_c.z + 0.14]},
    )

    # 5. Hero Open-Lumen Fenestrated Rough ER (Nissl Bodies) + Perinuclear Nuclear-Envelope Continuity
    #    + Inter-Cisternal Terasaki Ramps + 360+ GPU-Instanced Bi-Lobed 80S Ribosome Anchors!
    bm_er = bmesh.new()
    ribosome_instances = []
    er_stacks = [
        # Upper-left perinuclear stack (3 broad sweeping fenestrated sheets)
        (2.08, 3.12, [0.55, 0.67, 0.79], -0.10),
        # Lower-left perinuclear stack (3 sheets)
        (-2.96, -1.94, [0.55, 0.67, 0.79], -0.10),
        # Upper-right perinuclear stack feeding COPII vesicles to cis-Golgi (cleanly clear of Top Mito & Centrosome!)
        (0.74, 1.24, [0.54, 0.65], -0.08),
    ]
    for st_idx, (a0, a1, rads, z_off) in enumerate(er_stacks):
        prev_pts = None
        for li, rad_m in enumerate(rads):
            pts = [
                nuc_c + Vector((
                    math.cos(a0 + (a1 - a0) * k / 21.0) * (rad_m + 0.018 * math.sin(k * 0.7 + li)),
                    math.sin(a0 + (a1 - a0) * k / 21.0) * (rad_m + 0.016 * math.cos(k * 0.6 + li)),
                    z_off - nuc_c.z + 0.020 * math.sin(k * 0.4 + li),
                ))
                for k in range(22)
            ]
            bm_add_er_cisterna_open(
                bm_er, pts, z_back=-0.095, z_front=0.075,
                lumen_half=0.020, wall_th=0.0085,
                hex_outer="#3b9ca6" if li % 2 == 0 else "#4db4bf",
                hex_lumen="#a2edf5", hex_rim="#6cd3dc",
                add_ribosomes=True, ribo_scale=1.65, ribo_density=2,
                ribosome_out=ribosome_instances,
            )
            # Continuous membrane bridge directly into the Outer Nuclear Envelope on innermost cisterna!
            if li == 0:
                for bf in (0.35, 0.68):
                    ang_b = a0 + (a1 - a0) * bf
                    p_er = pts[int(bf * (len(pts) - 1))]
                    p_onm = nuc_c + Vector((math.cos(ang_b) * nuc_r[0] * 0.96, math.sin(ang_b) * nuc_r[1] * 0.96, p_er.z - 0.02))
                    bm_add_tube(bm_er, [p_onm, p_onm.lerp(p_er, 0.5), p_er], 0.022, rings=8, hex_tint="#4db4bf")
            # Inter-cisternal Terasaki helicoidal ramps linking consecutive sheets!
            if prev_pts is not None:
                for rf in (0.30, 0.72):
                    pa = prev_pts[int(rf * (len(prev_pts) - 1))]
                    pb = pts[int(rf * (len(pts) - 1))]
                    bm_add_tube(bm_er, [pa, pa.lerp(pb, 0.5) + Vector((0, 0, -0.025)), pb], 0.018, rings=7, hex_tint="#5bc2cc")
            prev_pts = pts

    create_mesh_object(
        "Nissl_bodies", bm_er,
        make_material("MatHeroNissl", "#49b0ba", kind="organelle", rough_min=0.28, rough_max=0.44, normal_strength=0.30),
        "Nissl bodies (fenestrated rough ER & 80S ribosomes)", "#49b0ba", amp=0.05, freq=9.0, seed=3.0,
        extras={"pin_anchor": [-0.82, 0.44, 0.06], "ribosome_instances": ribosome_instances},
    )

    # 6. Anastomosing Tubular Smooth ER (SER) Ca2+ Reticulum (continuous from Rough ER -> MAMs -> Axon Hillock!)
    bm_ser = bmesh.new()
    ser_branches = [
        # Upper-right branch emerging from Rough ER Stack 3 -> wrapping near upper-right mitochondrion -> hillock!
        [Vector((0.28, 0.34, -0.10)), Vector((0.52, 0.46, -0.08)), Vector((0.86, 0.32, -0.10)), Vector((1.22, 0.22, -0.09)), Vector((1.62, 0.14, -0.08))],
        # Anastomosing fork toward Golgi / upper MAM
        [Vector((0.52, 0.46, -0.08)), Vector((0.62, 0.56, -0.06)), Vector((0.82, 0.54, -0.08)), Vector((0.96, 0.40, -0.10))],
        # Lower-right SER branch looping around lower mitochondrion into lower hillock
        [Vector((0.02, -0.58, -0.12)), Vector((0.36, -0.56, -0.10)), Vector((0.76, -0.34, -0.12)), Vector((1.16, -0.18, -0.10)), Vector((1.58, -0.10, -0.08))],
        # Cross-bridge creating a true tubular reticulum loop
        [Vector((0.86, 0.32, -0.10)), Vector((0.94, 0.06, -0.14)), Vector((0.86, -0.22, -0.12)), Vector((0.76, -0.34, -0.12))],
    ]
    bm_add_smooth_er_network(bm_ser, ser_branches, base_r=0.022, hex_start="#49b5ad", hex_end="#80e6dc")
    mam_sites = [Vector((0.76, 0.44, -0.06)), Vector((0.24, -0.62, -0.08))]
    create_mesh_object(
        "Smooth_ER", bm_ser,
        make_material("MatHeroSER", "#56c2b9", kind="organelle", rough_min=0.24, rough_max=0.40, normal_strength=0.24),
        "Smooth ER (tubular Ca²⁺ store & MAMs)", "#56c2b9", amp=0.045, freq=10.0, seed=3.6,
        extras={"pin_anchor": [0.96, 0.28, -0.08], "mam_sites": _flatten_pts(mam_sites)},
    )

    # 7. Hero 5-Layer Cupped Fenestrated cis -> medial -> trans Golgi Dictyosome WITH 'Bud' 3D Morph Target!
    golgi_c = Vector((0.52, -0.04, -0.04))

    def build_golgi_morph(bm_target, bud_st):
        bm_add_golgi_dictyosome(bm_target, golgi_c, scale=1.55, n_layers=5, bud_phase=bud_st, detail="hero", rot_z=-0.08)

    bm_go, go_morph = build_dual_morph_coords(build_golgi_morph)
    copii_paths = [
        _flatten_pts(catmull_rom([Vector((0.28, 0.30, -0.02)), Vector((0.36, 0.16, 0.02)), Vector((0.44, 0.06, 0.02))], 5)),
        _flatten_pts(catmull_rom([Vector((0.20, 0.36, -0.02)), Vector((0.32, 0.24, 0.03)), Vector((0.44, 0.18, 0.02))], 5)),
    ]
    secretory_paths = [
        _flatten_pts(catmull_rom([Vector((0.80, 0.12, 0.02)), Vector((1.12, 0.08, 0.00)), Vector((1.48, 0.04, -0.03)), Vector((1.88, 0.02, -0.06))], 6)),
        _flatten_pts(catmull_rom([Vector((0.82, -0.14, 0.02)), Vector((1.14, -0.10, -0.01)), Vector((1.50, -0.05, -0.04)), Vector((1.88, -0.03, -0.06))], 6)),
    ]
    golgi_obj = create_mesh_object(
        "Golgi_apparatus", bm_go,
        make_material("MatHeroGolgi", "#edb952", kind="organelle", rough_min=0.24, rough_max=0.40, normal_strength=0.26),
        "Golgi apparatus (cis · medial · trans dictyosome)", "#edb952", amp=0.045, freq=10.0, seed=4.0,
        extras={"pin_anchor": [0.64, -0.02, 0.08], "copii_paths": copii_paths, "secretory_paths": secretory_paths},
    )
    apply_morph_target(golgi_obj, "Bud", go_morph)

    # 8. Five Hero Cryo-ET Continuous-IMM Cutaway Mitochondria (with F0F1 ATP Synthases, mtDNA & Matrix Granules!)
    bm_mi = bmesh.new()
    mito_specs = [
        (Vector((-0.18, 0.78, -0.04)), (0.215, 0.104, 0.100), (0.06, -0.08, -0.08)),
        (Vector((0.18, -0.72, -0.04)), (0.215, 0.104, 0.100), (-0.06, 0.08, 0.22)),
        (Vector((-0.92, -0.02, -0.06)), (0.185, 0.090, 0.088), (0.08, 0.10, 1.50)),
        (Vector((0.78, 0.44, -0.05)), (0.185, 0.088, 0.086), (0.06, -0.08, -0.52)),
        (Vector((1.38, 0.16, -0.04)), (0.165, 0.076, 0.074), (0.04, -0.06, -0.18)),
    ]
    atp_sites = []
    for pos, rad, rot in mito_specs:
        bm_add_cutaway_mitochondrion(bm_mi, pos, radii=rad, rot_euler=rot, detail="hero")
        atp_sites.append(pos)
    create_mesh_object(
        "Mitochondria", bm_mi,
        make_material("MatHeroMito", "#d46246", kind="organelle", rough_min=0.24, rough_max=0.40, normal_strength=0.30),
        "Mitochondria (continuous IMM cristae · F₀F₁ · mtDNA)", "#d46246", amp=0.045, freq=11.0, seed=5.0,
        extras={"pin_anchor": [-0.18, 0.78, 0.04], "atp_sites": _flatten_pts(atp_sites)},
    )

    # 9. Cutaway Acidic Lysosomes (with V-ATPase knobs) + Cutaway Multivesicular Body (MVB) — strictly in OPEN bays!
    bm_ly = bmesh.new()
    bm_add_lysosome(bm_ly, Vector((0.62, -0.56, -0.02)), radius=0.098, detail="hero", is_mvb=False)
    bm_add_lysosome(bm_ly, Vector((-0.20, -0.74, -0.03)), radius=0.082, detail="hero", is_mvb=False)
    bm_add_lysosome(bm_ly, Vector((0.96, -0.34, -0.02)), radius=0.092, detail="hero", is_mvb=True)
    autophagy_paths = [
        _flatten_pts(catmull_rom([
            Vector((1.88, -0.14, -0.06)),
            Vector((1.44, -0.22, -0.04)),
            Vector((0.96, -0.34, -0.01)),
            Vector((0.62, -0.56, 0.00)),
        ], 6)),
    ]
    create_mesh_object(
        "Lysosomes", bm_ly,
        make_material("MatHeroLyso", "#c75274", kind="organelle", rough_min=0.24, rough_max=0.40, normal_strength=0.28),
        "Lysosomes & multivesicular body (autophagy)", "#c75274", amp=0.045, freq=11.0, seed=6.0,
        extras={"pin_anchor": [0.62, -0.56, 0.06], "autophagy_paths": autophagy_paths},
    )

    # 10. Cutaway Peroxisomes with Signature Geometric Crystalline Catalase Core — strictly in OPEN bays!
    bm_px = bmesh.new()
    bm_add_peroxisome(bm_px, Vector((0.46, 0.68, -0.02)), radius=0.084, detail="hero")
    bm_add_peroxisome(bm_px, Vector((-0.52, 0.74, -0.03)), radius=0.076, detail="hero")
    bm_add_peroxisome(bm_px, Vector((0.44, -0.82, -0.03)), radius=0.074, detail="hero")
    create_mesh_object(
        "Peroxisomes", bm_px,
        make_material("MatHeroPerox", "#52a674", kind="organelle", rough_min=0.24, rough_max=0.40, normal_strength=0.26),
        "Peroxisomes (crystalline catalase core)", "#52a674", amp=0.04, freq=12.0, seed=7.0,
        extras={"pin_anchor": [0.46, 0.68, 0.04]},
    )

    # 11. Centrosome (Paired Orthogonal 9x3 Microtubule-Triplet Centrioles nestled cleanly in perinuclear cleft!)
    bm_cen = bmesh.new()
    cen_c = Vector((0.26, 0.24, 0.03))
    bm_add_centrosome_pair(bm_cen, cen_c, scale=1.22, detail="hero")
    create_mesh_object(
        "Centrosome", bm_cen,
        make_material("MatHeroCentro", "#7ce6d8", kind="protein", rough_min=0.22, rough_max=0.38, normal_strength=0.26),
        "Centrosome (paired 9×3 centrioles · MTOC)", "#7ce6d8", amp=0.04, freq=13.0, seed=8.0,
        extras={"pin_anchor": [cen_c.x, cen_c.y, cen_c.z + 0.07]},
    )

    # 12. Free Cytosolic Polyribosome Rosettes (curved mRNA + spiral 80S ribosomes strictly in open bays!)
    bm_poly = bmesh.new()
    poly_centers = [
        (-0.08, -0.50, -0.01),
        (0.18, 0.74, -0.01),
        (0.32, -0.44, -0.01),
        (0.92, 0.14, -0.01),
        (0.24, -0.26, -0.01),
        (-0.34, 0.54, -0.01),
    ]
    bm_add_free_polyribosomes(bm_poly, poly_centers, scale=1.60)
    create_mesh_object(
        "Free_polyribosomes", bm_poly,
        make_material("MatHeroPoly", "#88ebd8", kind="protein", rough_min=0.24, rough_max=0.40, normal_strength=0.26),
        "Free polyribosomes (cytosolic protein synthesis)", "#88ebd8", amp=0.04, freq=14.0, seed=9.0,
        extras={"pin_anchor": [-0.08, -0.50, 0.02]},
    )

    # 13. Polarized Somatic Microtubule Tracks (from Centrosome -> behind Nucleus/Golgi -> Axon Hillock) + Neurofilaments!
    bm_mt = bmesh.new()
    mt_lanes = [
        # Upper arc sweeping from left soma behind nucleus -> centrosome -> upper hillock
        [(-0.76, 0.46, -0.46), (-0.18, 0.52, -0.48), (0.36, 0.34, -0.34), (0.98, 0.16, -0.22), (1.46, 0.07, -0.14), (1.92, 0.05, -0.10)],
        [(-0.84, 0.22, -0.54), (-0.16, 0.28, -0.56), (0.48, 0.18, -0.38), (1.02, 0.08, -0.22), (1.48, 0.03, -0.14), (1.92, 0.01, -0.10)],
        [(-0.82, -0.04, -0.56), (-0.16, -0.02, -0.58), (0.50, -0.02, -0.38), (1.04, -0.02, -0.22), (1.50, -0.02, -0.14), (1.92, -0.02, -0.10)],
        [(-0.78, -0.30, -0.52), (-0.14, -0.32, -0.54), (0.48, -0.22, -0.36), (1.02, -0.10, -0.22), (1.48, -0.06, -0.14), (1.92, -0.06, -0.10)],
        [(-0.66, -0.52, -0.44), (-0.06, -0.56, -0.46), (0.52, -0.40, -0.32), (1.04, -0.18, -0.20), (1.48, -0.10, -0.13), (1.92, -0.09, -0.10)],
        # Dedicated Centrosome-nucleated radiating microtubule entering hillock
        [cen_c + Vector((0.0, 0.0, -0.05)), Vector((0.68, 0.26, -0.24)), Vector((1.12, 0.12, -0.18)), Vector((1.56, 0.06, -0.12)), Vector((1.92, 0.04, -0.09))],
    ]
    for lane in mt_lanes:
        bm_add_tube(bm_mt, catmull_rom(lane, 6), 0.0135, rings=9, hex_tint="#96d9cc")
    # Finer interwoven neurofilament intermediate-filament bundles providing axonal caliber scaffolding
    for nfi, dy in enumerate((-0.14, -0.05, 0.05, 0.14)):
        nf_ctrl = [
            Vector((-0.62, dy * 2.4, -0.42)),
            Vector((0.10, dy * 2.0 + 0.05 * math.sin(nfi), -0.44)),
            Vector((0.84, dy * 1.1, -0.26)),
            Vector((1.42, dy * 0.65, -0.16)),
            Vector((1.90, dy * 0.55, -0.11)),
        ]
        bm_add_tube(bm_mt, catmull_rom(nf_ctrl, 5), 0.0072, rings=6, hex_tint="#7eb8d6")
    create_mesh_object(
        "Cytoskeleton_microtubules", bm_mt,
        make_material("MatHeroMT", "#96d9cc", kind="myelin", rough_min=0.22, rough_max=0.36, normal_strength=0.22),
        "Microtubules & neurofilaments (axonal transport)", "#96d9cc", amp=0.04, freq=8.0, seed=10.0,
        extras={"pin_anchor": [1.24, -0.04, -0.18]},
    )

    export_glb(OUT_DIR, "neuron-studio-soma.glb")


if __name__ == "__main__":
    build_hero_soma()
