// Physiological stage data, C1-continuous membrane kinetics, neuropharmacology modifiers,
// real-time Hodgkin-Huxley + synaptic compartment ODE solver, and anatomical catalog
// for the 3D Neuron Studio (aligned with OpenStax A&P 2e §§12.2, 12.4, 12.5).

import { CONDUCTION_RACE_SPECS, NEURON_TYPE_PARTS, NEURON_TYPES, getNeuronType, sampleNeuronTypeElectrophysiology } from './neuron-types-data.js';
export { CONDUCTION_RACE_SPECS, NEURON_TYPES, getNeuronType, sampleNeuronTypeElectrophysiology };

export const STUDIO_SCALES = [
  { id: 'cell', label: '1 · Whole Neuron', asset: 'assets/ap2-neuro/neuron-studio-cell.glb', camera: [-0.35, 0.55, 7.65], target: [-0.45, 0.0, 0.0] },
  { id: 'soma', label: '2 · Soma & Organelles', asset: 'assets/ap2-neuro/neuron-studio-soma.glb', camera: [0.22, 0.14, 3.65], target: [0.16, 0.0, -0.04] },
  { id: 'membrane', label: '3 · Ion Channels', asset: 'assets/ap2-neuro/neuron-studio-membrane.glb', camera: [0.06, 0.42, 3.35], target: [0.0, -0.04, 0.0] },
  { id: 'synapse', label: '4 · Chemical Synapse', asset: 'assets/ap2-neuro/neuron-studio-synapse.glb', camera: [0.12, 0.22, 3.15], target: [0.06, 0.06, 0.0] }
];

export const SOMA_PATHWAYS = [
  {
    id: 'all',
    label: 'All Organelles',
    caption: 'Complete neuronal soma ultrastructure: protein synthesis, mitochondrial ATP bioenergetics, cytoskeletal transport, and autophagy.',
    parts: null
  },
  {
    id: 'secretory',
    label: '🧬 Secretory Pathway',
    caption: 'mRNA exits octagonal nuclear pores → Nissl rough ER 80S ribosomes → COPII shuttles → cis/medial/trans Golgi budding → kinesin axonal transport.',
    parts: ['Nucleus', 'Nucleolus', 'Nissl_bodies', 'Golgi_apparatus', 'Free_polyribosomes', 'Cytoskeleton_microtubules']
  },
  {
    id: 'bioenergetics',
    label: '⚡ Bioenergetics & Ca²⁺',
    caption: 'Continuous-IMM mitochondrial cristae (F₀F₁ ATP synthases & mtDNA) generate ATP while Smooth ER MAM contact sites buffer intracellular Ca²⁺.',
    parts: ['Mitochondria', 'Smooth_ER', 'Cell_body_Soma']
  },
  {
    id: 'autophagy',
    label: '♻ Cytoskeleton & Autophagy',
    caption: 'Orthogonal 9×3 centrosome centrioles nucleate microtubules & neurofilaments; retrograde dynein hauls worn MVBs into acidic lysosomes while peroxisomes neutralize ROS.',
    parts: ['Centrosome', 'Cytoskeleton_microtubules', 'Lysosomes', 'Peroxisomes']
  }
];

export const STUDIO_CONDITIONS = [
  { id: 'normal', label: 'Normal myelinated (Suprathreshold)', summary: 'Excitatory summation exceeds −55 mV at the AIS, firing an all-or-none spike that saltates down the myelinated axon and triggers synaptic release.' },
  { id: 'demyelinated', label: 'Demyelinated internode (Conduction block)', summary: 'Loss of compact myelin in Internode 2 exposes juxtaparanodal Kv channels and stripped axolemma. Current leaks radially across the membrane, so Node 2 fails to reach −55 mV.' },
  { id: 'subthreshold', label: 'Subthreshold input (No spike)', summary: 'A weak dendritic EPSP raises the AIS from −70 mV to −61 mV, falling short of threshold (−55 mV). No axonal action potential or synaptic release occurs.' },
  { id: 'inhibitory', label: 'Dominant inhibitory input (GABA / IPSP)', summary: 'Inhibitory GABAergic synapses release GABA onto ionotropic Cl⁻ channels, hyperpolarizing membrane potential toward −76.5 mV and shunting excitatory drive away from threshold.' }
];

export const STUDIO_DRUGS = [
  { id: 'none', label: 'No drug (Physiological)', target: null, badge: 'Physiological', detail: 'Baseline native ion channels, SNAREs, receptors, and cleft clearance.' },
  { id: 'ttx', label: 'TTX (Blocks Nav)', target: 'Voltage_gated_Na_channel', badge: 'Nav Blocked', detail: 'Tetrodotoxin plugs the outer selectivity filter of voltage-gated Na⁺ channels, preventing action potential depolarization and axonal propagation.' },
  { id: 'tea', label: 'TEA (Blocks Kv)', target: 'Voltage_gated_K_channel', badge: 'Kv Blocked', detail: 'Tetraethylammonium blocks delayed-rectifier Kv channels, dramatically broadening the action potential and abolishing the afterhyperpolarization undershoot.' },
  { id: 'ouabain', label: 'Ouabain (Blocks Na⁺/K⁺ ATPase)', target: 'Na_K_ATPase_pump', badge: 'Pump Stalled', detail: 'Cardiac glycoside stalls the Na⁺/K⁺ ATPase in E2-P, causing resting ion gradients to run down and resting Vm to drift depolarized (~−58 mV).' },
  { id: 'botulinum', label: 'Botulinum toxin (Cleaves SNAREs)', target: 'SNARE_complexes', badge: 'SNAREs Cleaved', detail: 'Proteolytic cleavage of SNARE proteins halts vesicle zippering and exocytosis even though depolarization and presynaptic Ca²⁺ entry remain intact.' },
  { id: 'cnqx', label: 'CNQX / Curare (Blocks receptors)', target: 'Ligand_gated_receptor_1', badge: 'Receptors Blocked', detail: 'Competitive antagonist occupies postsynaptic agonist pockets: neurotransmitter still releases into the cleft, but ionotropic pores stay shut (no EPSP).' },
  { id: 'achei', label: 'Neostigmine (Blocks cleft enzymes)', target: 'Cleft_enzymes', badge: 'Enzymes Inhibited', detail: 'Inhibits synaptic cleft degradative enzymes, causing transmitter to linger in the cleft and prolonging postsynaptic receptor activation and depolarization.' }
];

export const STUDIO_STAGES = [
  {
    id: 'resting',
    num: 1,
    start: 0.00,
    end: 0.08,
    previewAt: 0.04,
    scale: 'cell',
    section: '12.4',
    probeSite: 'Soma / AIS Probe',
    title: 'Neuron Architecture & Resting Potential (−70 mV)',
    shortTitle: 'Resting state',
    summary: 'At rest, the polarized neuron maintains −70 mV across its membrane while organelles in the soma build channels, mitochondria, and neurotransmitters.',
    mechanism: 'The Na⁺/K⁺ ATPase alternates between E1 and E2 conformations using ATP to pump 3 Na⁺ out and 2 K⁺ in, keeping extracellular [Na⁺] high and intracellular [K⁺] high. Resting K2P leak channels pull membrane potential near −70 mV.',
    ions: '3 Na⁺ out · 2 K⁺ in (E1/E2 ATPase) · K2P leak maintains −70 mV',
    camera: { pos: [-0.35, 0.55, 7.65], target: [-0.45, 0.0, 0.0] },
    focusParts: ['Cell_body_Soma', 'Nucleus', 'Nucleolus', 'Nissl_bodies', 'Mitochondria', 'Dendrites', 'Axon_axolemma', 'Myelin_sheath', 'Schwann_cells', 'Nodes_of_Ranvier', 'Axon_terminals'],
    pinParts: ['Dendrites', 'Cell_body_Soma', 'Nucleus', 'Nissl_bodies', 'Axon_hillock', 'Myelin_sheath', 'Schwann_cells', 'Nodes_of_Ranvier', 'Axon_terminals']
  },
  {
    id: 'dendritic-input',
    num: 2,
    start: 0.08,
    end: 0.22,
    previewAt: 0.16,
    scale: 'cell',
    section: '12.2',
    probeSite: 'Dendritic / Soma Probe',
    title: 'Dendritic Reception & Graded Potentials',
    shortTitle: 'Dendritic input',
    summary: 'Upstream axon terminals release neurotransmitter onto dendritic spines, opening chemically gated channels that generate centripetal graded potentials.',
    mechanism: 'Excitatory inputs open cation channels (Na⁺ influx → local EPSP), while inhibitory inputs open Cl⁻ channels (IPSP). Because dendrites lack high densities of voltage-gated Na⁺ channels, these graded currents spread decrementally along each branch toward the soma.',
    ions: 'Na⁺ influx along dendritic branches (or Cl⁻ influx at inhibitory synapses)',
    camera: { pos: [-2.75, 0.45, 3.65], target: [-2.68, 0.04, 0.0] },
    focusParts: ['Dendrites', 'Upstream_presynaptic_inputs', 'Cell_body_Soma'],
    pinParts: ['Upstream_presynaptic_inputs', 'Dendrites', 'Cell_body_Soma', 'Nucleus', 'Nissl_bodies']
  },
  {
    id: 'summation-ais',
    num: 3,
    start: 0.22,
    end: 0.34,
    previewAt: 0.295,
    scale: 'cell',
    section: '12.5',
    probeSite: 'AIS Trigger Zone Probe',
    title: 'Integration & Threshold at the Axon Hillock (AIS)',
    shortTitle: 'AIS integration',
    summary: 'Graded EPSPs and IPSPs sum across space and time at the axon hillock and initial segment (AIS), the neuron’s trigger zone.',
    mechanism: 'The AIS packs an extraordinarily dense cluster of voltage-gated Na⁺ channels (Nav). When spatial and temporal inputs depolarize the AIS to −55 mV (threshold), positive-feedback opening of Nav channels ignites an all-or-none action potential.',
    ions: 'Graded electrotonic current converges on AIS Nav cluster at −55 mV',
    camera: { pos: [-1.45, 0.30, 2.35], target: [-1.50, 0.02, 0.0] },
    focusParts: ['Axon_hillock', 'Axon_initial_segment', 'Initial_segment_Na_channels', 'Golgi_apparatus', 'Mitochondria'],
    pinParts: ['Axon_hillock', 'Axon_initial_segment', 'Initial_segment_Na_channels', 'Golgi_apparatus', 'Mitochondria']
  },
  {
    id: 'depolarization',
    num: 4,
    start: 0.34,
    end: 0.47,
    previewAt: 0.435,
    scale: 'membrane',
    section: '12.4',
    probeSite: 'Axolemma Patch-Clamp',
    title: 'Action Potential: Rapid Depolarization (to +30 mV)',
    shortTitle: 'Depolarization',
    summary: 'At −55 mV, voltage-gated Na⁺ activation gates (m-gates) twist open and Na⁺ surges inward down its electrochemical gradient.',
    mechanism: 'S1–S4 voltage-sensing helices shift outward, widening the S6 helical bundle-crossing m-gate. Rapid Na⁺ influx further depolarizes the bilayer, recruiting neighboring Nav channels in positive feedback until Vm overshoots 0 mV toward +30 mV.',
    ions: 'Massive rapid Na⁺ influx through open Nav selectivity pores',
    camera: { pos: [0.24, 0.26, 2.35], target: [0.24, -0.04, 0.0] },
    focusParts: ['Voltage_gated_Na_channel', 'Nav_activation_gate_L', 'Nav_activation_gate_R', 'Nav_inactivation_gate'],
    pinParts: ['Voltage_gated_Na_channel', 'Nav_activation_gate_L', 'Nav_inactivation_gate', 'Voltage_gated_K_channel']
  },
  {
    id: 'repolarization',
    num: 5,
    start: 0.47,
    end: 0.60,
    previewAt: 0.525,
    scale: 'membrane',
    section: '12.4',
    probeSite: 'Axolemma Patch-Clamp',
    title: 'Repolarization, Undershoot & Gradient Reset',
    shortTitle: 'Repolarization',
    summary: 'The Nav inactivation gate plugs the intracellular pore while delayed Kv channels drive K⁺ efflux and the Na⁺/K⁺ ATPase restores resting gradients.',
    mechanism: 'Near +30 mV, the Domain III–IV IFMT h-gate peptide docks into the splayed inner Nav vestibule (absolute refractory period). Delayed Kv S4/S6 gates open for brisk K⁺ efflux to −80 mV while E1/E2 Na⁺/K⁺ ATPase cycles restore resting ion gradients.',
    ions: 'Nav h-gate plugs pore · Kv K⁺ efflux · E1/E2 pump resets gradient',
    camera: { pos: [0.02, 0.30, 2.95], target: [0.00, -0.06, 0.0] },
    focusParts: ['Nav_inactivation_gate', 'Voltage_gated_K_channel', 'Kv_activation_gate_L', 'Kv_activation_gate_R', 'Na_K_ATPase_pump'],
    pinParts: ['Na_K_ATPase_pump', 'Nav_inactivation_gate', 'Voltage_gated_K_channel', 'Kv_activation_gate_L']
  },
  {
    id: 'saltatory-conduction',
    num: 6,
    start: 0.60,
    end: 0.74,
    previewAt: 0.68,
    scale: 'cell',
    section: '12.4',
    probeSite: 'Nodes 1 → 3 Propagating',
    title: 'Saltatory Conduction Along Myelinated Nodes',
    shortTitle: 'Saltatory conduction',
    summary: 'Insulating myelin lamellae force axial current to race down the axoplasm and regenerate spikes selectively at exposed Nodes of Ranvier.',
    mechanism: 'Multi-lamellar Schwann cell wraps (PNS) or oligodendrocyte wraps (CNS) boost membrane resistance and cut capacitance, tucking Kv channels beneath paranodal loops while concentrating Nav at bare Nodes of Ranvier. Toggle Demyelinated mode or peel Internode 2 myelin to see radial current leak block Node 2.',
    ions: 'Axial axoplasmic current leaps under myelin → nodal Nav regeneration',
    camera: { pos: [0.68, 0.48, 3.45], target: [0.68, 0.0, 0.0] },
    focusParts: ['Myelin_sheath', 'Schwann_cells', 'Nodes_of_Ranvier', 'Nodal_ion_channels', 'Juxtaparanodal_K_channels', 'Axon_axolemma', 'Axoplasm_core', 'Cytoskeleton_microtubules'],
    pinParts: ['Myelin_sheath', 'Schwann_cells', 'Nodes_of_Ranvier', 'Nodal_ion_channels', 'Juxtaparanodal_K_channels', 'Cytoskeleton_microtubules']
  },
  {
    id: 'exocytosis',
    num: 7,
    start: 0.74,
    end: 0.87,
    previewAt: 0.815,
    scale: 'synapse',
    section: '12.5',
    probeSite: 'Presynaptic Bouton Probe',
    title: 'Terminal Arrival, Ca²⁺ Influx & Exocytosis',
    shortTitle: 'Synaptic exocytosis',
    summary: 'Depolarization of the axon bouton opens voltage-gated Ca²⁺ channels; Ca²⁺ binding to synaptotagmin triggers SNARE zippering and vesicle fusion.',
    mechanism: 'As the action potential arrives, voltage-gated Ca²⁺ channels admit extracellular Ca²⁺. Binding onto synaptotagmin sensors zippers 4-helix SNARE bundles inward around a docked vesicle, opening a continuous omega fusion pore that pours transmitter into the synaptic cleft.',
    ions: 'Ca²⁺ binds synaptotagmin → SNAREs zipper → omega pore exocytosis',
    camera: { pos: [0.10, 0.34, 2.55], target: [0.04, 0.28, 0.0] },
    focusParts: ['Presynaptic_terminal', 'Voltage_gated_Ca_channels', 'Fusing_synaptic_vesicle', 'SNARE_complexes', 'Presynaptic_mitochondrion'],
    pinParts: ['Presynaptic_terminal', 'Voltage_gated_Ca_channels', 'Fusing_synaptic_vesicle', 'SNARE_complexes', 'Reserve_synaptic_vesicles', 'Presynaptic_mitochondrion']
  },
  {
    id: 'postsynaptic-clearance',
    num: 8,
    start: 0.87,
    end: 1.0,
    previewAt: 0.925,
    scale: 'synapse',
    section: '12.5',
    probeSite: 'Postsynaptic Spine Probe',
    title: 'Postsynaptic Receptor Docking & Signal Reset',
    shortTitle: 'Receptors & clearance',
    summary: 'Transmitter locks into extracellular clamshell binding pockets to shift postsynaptic Vm, then clears via reuptake, astrocytic EAATs, and enzymes.',
    mechanism: 'Agonist binding snaps outer clamshell domains closed to twist open ionotropic pores (never entering the spine) to admit Na⁺ (EPSP) or Cl⁻ (GABA IPSP), anchored over the actin-linked PSD. Presynaptic reuptake, astrocytic EAAT uptake, and ColQ-tethered cleft enzymes rapidly reset the cleft.',
    ions: 'Clamshell agonist docking → postsynaptic Na⁺/Cl⁻ flux → 3-way clearance',
    camera: { pos: [0.12, 0.02, 2.58], target: [0.06, -0.06, 0.0] },
    focusParts: ['Ligand_gated_receptor_0', 'Ligand_gated_receptor_1', 'Ligand_gated_receptor_2', 'Postsynaptic_membrane', 'Postsynaptic_density', 'Presynaptic_reuptake_transporters', 'Cleft_enzymes', 'Astrocytic_process'],
    pinParts: ['Ligand_gated_receptor_1', 'Postsynaptic_density', 'Postsynaptic_membrane', 'Presynaptic_reuptake_transporters', 'Cleft_enzymes', 'Astrocytic_process']
  }
];

export const STUDIO_PARTS = {
  // Scene 1: neuron-studio-cell.glb
  Cell_body_Soma: { title: 'Cell body (Soma)', role: 'organelle', section: '12.2', detail: 'Metabolic hub housing the nucleus and organelles, lined by cortical F-actin and tapering into the Nissl-free axon hillock.' },
  Nucleus: { title: 'Nucleus', role: 'organelle', section: '12.2', detail: 'Double nuclear envelope (ONM, perinuclear space, INM) lined by nuclear lamina, studded with octagonal 8-fold nuclear pore complexes, peripheral heterochromatin, and euchromatin.' },
  Nucleolus: { title: 'Nucleolus', role: 'organelle', section: '12.2', detail: 'Tripartite ribosome factory—Fibrillar Centers (FC), Dense Fibrillar Component (DFC), and Granular Component (GC)—assembling rRNA for intense neuronal protein synthesis.' },
  Nissl_bodies: { title: 'Nissl bodies (Rough ER)', role: 'organelle', section: '12.2', detail: 'Fenestrated open-lumen rough ER sheets continuous with the outer nuclear envelope and studded with 80S polyribosomes; strictly absent from the axon hillock.' },
  Smooth_ER: { title: 'Smooth ER (SER)', role: 'organelle', section: '12.2', detail: 'Anastomosing tubular Ca²⁺-sequestering reticulum continuous with rough ER, forming mitochondria-associated membranes (MAMs) and extending into the axon hillock.' },
  Golgi_apparatus: { title: 'Golgi apparatus', role: 'organelle', section: '12.2', detail: 'Cupped cis → medial → trans fenestrated dictyosome receiving COPII vesicles from ER and budding coated secretory vesicles onto microtubules for fast axonal transport.' },
  Mitochondria: { title: 'Mitochondria', role: 'organelle', section: '12.2', detail: 'Smooth outer membrane enclosing a continuous serpentine-folded inner membrane (cristae), F₀F₁ ATP synthases, circular mtDNA, and matrix granules generating ATP for Na⁺/K⁺ pumps.' },
  Lysosomes: { title: 'Lysosomes & MVB', role: 'organelle', section: '12.2', detail: 'Acidic V-ATPase-studded degradative organelles and multivesicular bodies (MVBs) digesting worn retrograde axonal proteins and damaged mitochondria (mitophagy).' },
  Peroxisomes: { title: 'Peroxisomes', role: 'organelle', section: '12.2', detail: 'Oxidative microbodies containing a geometric crystalline catalase/urate-oxidase core that detoxifies reactive oxygen species (H₂O₂) and synthesizes myelin plasmalogens.' },
  Centrosome: { title: 'Centrosome (MTOC)', role: 'organelle', section: '12.2', detail: 'Paired orthogonal 9×3 microtubule-triplet centrioles (mother & daughter) organizing the perinuclear microtubule cytoskeleton and Golgi positioning.' },
  Free_polyribosomes: { title: 'Free polyribosomes', role: 'organelle', section: '12.2', detail: 'Spiral rosettes of cytosolic 80S ribosomes translating mRNA into soluble cytoplasmic proteins such as tubulin, neurofilament subunits, and glycolytic enzymes.' },
  Cytoskeleton_microtubules: { title: 'Microtubules & neurofilaments', role: 'organelle', section: '12.2', detail: 'Polarized microtubule tracks guiding kinesin (anterograde) and dynein (retrograde) motors alongside cross-linked neurofilaments that maintain axonal caliber.' },
  Axoplasm_core: { title: 'Axoplasm (Cytosolic gel)', role: 'organelle', section: '12.4', detail: 'Conductive intracellular fluid matrix filling the axon through which local depolarizing ionic currents sweep rapidly between nodes.' },
  Dendrites: { title: 'Dendrites & spines', role: 'structure', section: '12.2', detail: 'Branched receptive processes studded with mushroom, thin, and stubby spines that receive inputs and conduct decremental graded potentials.' },
  Upstream_presynaptic_inputs: { title: 'Upstream presynaptic terminals', role: 'synapse', section: '12.5', detail: 'Excitatory axospinous (glutamate) and perisomatic inhibitory (GABA) axon boutons from neighboring neurons.' },
  Axon_hillock: { title: 'Axon hillock', role: 'structure', section: '12.2', detail: 'Tapered cone where the soma smoothly narrows into the axon and graded inputs funnel toward the trigger zone.' },
  Axon_initial_segment: { title: 'Axon initial segment (AIS)', role: 'membrane', section: '12.4', detail: 'Unmyelinated trigger zone with the lowest threshold (−55 mV) where action potentials initiate.' },
  Initial_segment_Na_channels: { title: 'AIS Nav channel cluster', role: 'channel', section: '12.4', detail: 'High-density voltage-gated Na⁺ channels concentrated in the AIS to ignite the all-or-none spike.' },
  Axon_axolemma: { title: 'Axon (Axolemma)', role: 'membrane', section: '12.4', detail: 'Excitable plasma membrane conducting action potentials from the AIS to the terminal boutons.' },
  Myelin_sheath: { title: 'Myelin sheath (Lamellae)', role: 'glia', section: '12.2', detail: 'Concentric spiraled lipid-rich membrane wraps terminating in paranodal loops to prevent current leakage across internodes.' },
  Schwann_cells: { title: 'Schwann cells & nuclei', role: 'glia', section: '12.2', detail: 'PNS glial cells—each wraps one internode segment with an outer cytoplasmic collar (whereas CNS oligodendrocytes wrap multiple axons).' },
  Nodes_of_Ranvier: { title: 'Nodes of Ranvier', role: 'membrane', section: '12.4', detail: 'Exposed axonal gaps between myelin internodes where action potentials regenerate during saltatory conduction.' },
  Nodal_ion_channels: { title: 'Nodal Nav channels', role: 'channel', section: '12.4', detail: 'Dense voltage-gated Na⁺ channel clusters concentrated at bare Nodes of Ranvier to renew the +30 mV spike.' },
  Juxtaparanodal_K_channels: { title: 'Juxtaparanodal Kv channels', role: 'channel', section: '12.4', detail: 'Delayed-rectifier K⁺ channels clustered beneath paranodal myelin margins; exposed during demyelination, increasing radial current leak.' },
  Axon_terminals: { title: 'Axon terminals (Boutons)', role: 'synapse', section: '12.5', detail: 'Distal telodendria swelling into synaptic boutons that convert electrical spikes into chemical release.' },
  Terminal_vesicles: { title: 'Terminal synaptic vesicles', role: 'synapse', section: '12.5', detail: 'Membrane-bound sacs storing concentrated neurotransmitter molecules ready for Ca²⁺-triggered exocytosis.' },

  // Scene 2: neuron-studio-membrane.glb
  Phospholipid_bilayer_heads: { title: 'Phospholipid bilayer', role: 'membrane', section: '12.4', detail: 'Fluid mosaic amphipathic polar headgroups separating extracellular Na⁺-rich fluid from intracellular K⁺-rich cytosol as an electrical capacitor.' },
  Phospholipid_bilayer_tails: { title: 'Hydrophobic lipid core', role: 'membrane', section: '12.4', detail: 'Nonpolar kinked acyl chains & intercalated cholesterol block free ion diffusion, forcing transport strictly through channels and pumps.' },
  Na_K_ATPase_pump: { title: 'Na⁺/K⁺ ATPase pump', role: 'channel', section: '12.4', detail: 'P-type active transporter (10-TM + β-cap + A/P/N domains) alternating E1/E2 states to pump 3 Na⁺ out and 2 K⁺ in per ATP hydrolyzed.' },
  NaK_pump_rocker: { title: 'Pump E1/E2 transport cradle', role: 'channel', section: '12.4', detail: 'Conformational core alternating between cytoplasmic (3 Na⁺ + ATP) and extracellular (2 K⁺) access states.' },
  ATP_binding_site: { title: 'ATP hydrolysis site', role: 'organelle', section: '12.4', detail: 'Cytoplasmic catalytic cleft where Mg²⁺-ATP phosphorylation (ATP → ADP + Pi) drives uphill E1 → E2 ion translocation.' },
  K_leak_channel: { title: 'K⁺ leak channel (K2P)', role: 'channel', section: '12.4', detail: 'Dimeric, non-voltage-gated two-pore K⁺ channel with an extracellular helical cap; continuously open at rest to pull Vm near −70 mV.' },
  Voltage_gated_Na_channel: { title: 'Voltage-gated Na⁺ channel (Nav)', role: 'channel', section: '12.4', detail: 'S1–S4 positive arginine voltage-sensing paddles slide outward at −55 mV, widening the S5–S6 pore to drive rapid depolarization.' },
  Nav_activation_gate_L: { title: 'Nav activation gate (m-gate)', role: 'channel', section: '12.4', detail: 'S6 bundle-crossing activation cuff that opens briskly at threshold (−55 mV) to admit Na⁺.' },
  Nav_activation_gate_R: { title: 'Nav activation gate (m-gate)', role: 'channel', section: '12.4', detail: 'Paired S6 activation cuff that swings open to widen the intracellular Na⁺ pore.' },
  Nav_inactivation_gate: { title: 'Nav inactivation gate (h-gate)', role: 'channel', section: '12.4', detail: 'Cytoplasmic Domain III–IV IFMT latch that docks into the inner pore at +30 mV, enforcing the absolute refractory period.' },
  Voltage_gated_K_channel: { title: 'Voltage-gated K⁺ channel (Kv)', role: 'channel', section: '12.4', detail: 'Delayed-rectifier K⁺ channel whose S4 voltage sensors open the pore near peak depolarization to repolarize the axon.' },
  Kv_activation_gate_L: { title: 'Kv activation gate', role: 'channel', section: '12.4', detail: 'Slow-opening and slow-closing intracellular gate producing repolarization and afterhyperpolarization.' },
  Kv_activation_gate_R: { title: 'Kv activation gate', role: 'channel', section: '12.4', detail: 'Paired delayed-rectifier gate contributing to the relative refractory undershoot.' },

  // Scene 3: neuron-studio-synapse.glb
  Presynaptic_terminal: { title: 'Presynaptic terminal', role: 'synapse', section: '12.5', detail: 'Sending axon bouton whose double-leaflet active zone coordinates voltage-gated Ca²⁺ entry, trans-synaptic adhesion, and vesicle fusion.' },
  Presynaptic_mitochondrion: { title: 'Terminal mitochondrion', role: 'organelle', section: '12.5', detail: 'Cristae ATP factory powering neurotransmitter packaging, vesicle priming, and reuptake transporters.' },
  Presynaptic_microtubule: { title: 'Microtubule rail', role: 'organelle', section: '12.5', detail: 'Delivers newly synthesized synaptic vesicle precursors down the axon to the bouton.' },
  Voltage_gated_Ca_channels: { title: 'Voltage-gated Ca²⁺ channels', role: 'channel', section: '12.5', detail: 'Depolarization opens these active-zone pores, admitting extracellular Ca²⁺ directly onto adjacent synaptotagmin sensors.' },
  Cav_gate_0: { title: 'Ca²⁺ channel gate', role: 'channel', section: '12.5', detail: 'Voltage-gated S6 pore cuff regulating Ca²⁺ entry into the presynaptic active zone.' },
  Cav_gate_1: { title: 'Ca²⁺ channel gate', role: 'channel', section: '12.5', detail: 'Voltage-gated S6 pore cuff regulating Ca²⁺ entry into the presynaptic active zone.' },
  Reserve_synaptic_vesicles: { title: 'Reserve synaptic vesicles', role: 'synapse', section: '12.5', detail: 'Tethered double-leaflet cargo vesicles packed with neurotransmitter ready to replenish active release sites.' },
  Fusing_synaptic_vesicle: { title: 'Fusing synaptic vesicle', role: 'synapse', section: '12.5', detail: 'Ca²⁺-activated double-leaflet vesicle merging seamlessly with the active zone into an omega pore to pour transmitter into the cleft.' },
  SNARE_complexes: { title: 'SNARE protein complexes', role: 'synapse', section: '12.5', detail: '4-helix coiled bundles and bilobed synaptotagmin C2AB Ca²⁺ sensors that zipper horizontally to fuse vesicle and bouton bilayers.' },
  Presynaptic_reuptake_transporters: { title: 'Reuptake transporters', role: 'channel', section: '12.5', detail: 'Clear neurotransmitter back into the presynaptic terminal to terminate the signal and recycle transmitter.' },
  Cleft_enzymes: { title: 'Cleft degradative enzymes', role: 'synapse', section: '12.5', detail: 'ColQ-stalked tetrameric enzymes anchored in the cleft matrix (such as acetylcholinesterase) that rapidly cleave unbound transmitter.' },
  Astrocytic_process: { title: 'Astrocytic process (EAAT clearance)', role: 'glia', section: '12.5', detail: 'Thin cupped perisynaptic astrocyte leaflet wrapping the cleft edge with inward-facing trimeric EAAT transporters.' },
  Postsynaptic_membrane: { title: 'Postsynaptic membrane', role: 'membrane', section: '12.5', detail: 'Dendritic spine receiving bilayer bearing Y-shaped ionotropic receptors that generate an EPSP or IPSP.' },
  Postsynaptic_density: { title: 'Postsynaptic density (PSD)', role: 'organelle', section: '12.5', detail: 'Filamentous PSD-95, actin cytoskeleton, and spine apparatus anchoring receptors directly opposite the active zone.' },
  Ligand_gated_receptor_0: { title: 'Ligand-gated ionotropic receptor', role: 'channel', section: '12.5', detail: 'Agonist docking snaps outer clamshell domains shut to twist open the transmembrane pore without transmitter entering the cell.' },
  Ligand_gated_receptor_1: { title: 'Ligand-gated ionotropic receptor', role: 'channel', section: '12.5', detail: 'Agonist binding opens the pore, admitting Na⁺ (excitatory EPSP) or Cl⁻ (inhibitory GABA IPSP).' },
  Ligand_gated_receptor_2: { title: 'Ligand-gated ionotropic receptor', role: 'channel', section: '12.5', detail: 'Ionotropic receptor complex whose conductance state determines the postsynaptic potential shift.' },

  // Human Neuron Type Gallery parts (Pseudounipolar, Bipolar, Anaxonic, Pyramidal, Purkinje, Interneuron, Autonomic)
  ...NEURON_TYPE_PARTS
};

export function stageIndexAt(t) {
  const clamped = Math.max(0, Math.min(0.999999, Number.isFinite(t) ? t : 0));
  for (let i = 0; i < STUDIO_STAGES.length; i++) {
    if (clamped >= STUDIO_STAGES[i].start && clamped < STUDIO_STAGES[i].end) return i;
  }
  return STUDIO_STAGES.length - 1;
}

const smoothstep = (e0, e1, x) => {
  const u = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)));
  return u * u * (3 - 2 * u);
};

const gauss = (x, mu, sigma) => Math.exp(-0.5 * ((x - mu) / sigma) ** 2);

/**
 * C1-continuous physiological curves synchronized to normalized timeline t in [0, 1],
 * with optional neuropharmacology drug modifier and myelinPeel override (0..1).
 */
export function sampleElectrophysiology(t, condition = 'normal', opts = {}) {
  const drug = typeof opts === 'string' ? opts : (opts?.drug || 'none');
  const myelinPeel = typeof opts === 'object' && typeof opts?.myelinPeel === 'number'
    ? opts.myelinPeel
    : (condition === 'demyelinated' ? 1.0 : 0.0);

  const u = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  const stageIdx = stageIndexAt(u);
  const stage = STUDIO_STAGES[stageIdx];
  const local = (u - stage.start) / (stage.end - stage.start);
  const isPostsynaptic = stageIdx === 7;
  const probeSite = stage.probeSite;

  const restOffset = drug === 'ouabain' ? 11.5 : 0.0; // Ouabain depolarizes resting baseline toward ~-58.5 mV
  const baseRest = -70.0 + restOffset;
  let vm = baseRest;
  let gNa = 0.02;
  let gK = 0.08;
  let gCa = 0.0;
  let mGate = 0.0;
  let hGate = 0.0; // 0 = unblocked, 1 = plugged inside pore
  let nGate = 0.0;
  let pumpCycle = drug === 'ouabain' ? 0.5 : (u * 8) % 1;
  let vesicleFusion = 0.0;
  let receptorOpen = 0.0;
  let aisVoltage = baseRest;
  let nodeVoltages = [baseRest, baseRest, baseRest];
  let terminalVoltage = baseRest;

  if (condition === 'inhibitory') {
    const somaIpsp = -6.5 * smoothstep(0.10, 0.22, u) * (1 - smoothstep(0.42, 0.62, u));
    const synGabaCa = drug === 'ttx' ? 0.0 : smoothstep(0.75, 0.79, u) * (1 - smoothstep(0.84, 0.89, u));
    const canFuse = drug !== 'ttx' && drug !== 'botulinum';
    const synGabaFuse = canFuse ? smoothstep(0.795, 0.845, u) * (1 - smoothstep(0.950, 0.995, u) * 0.96) : 0.0;
    const clearDecay = drug === 'achei' ? 0.25 : 1.0;
    const synClOpen = (canFuse && drug !== 'cnqx')
      ? 0.85 * smoothstep(0.875, 0.915, u) * (1 - clearDecay * smoothstep(0.96, 1.0, u))
      : 0.0;
    const postIpsp = (canFuse && drug !== 'cnqx')
      ? -6.5 * gauss(u, 0.928, drug === 'achei' ? 0.055 : 0.030) * smoothstep(0.870, 0.895, u)
      : 0.0;
    vm = baseRest + somaIpsp + postIpsp;
    aisVoltage = baseRest + somaIpsp;
    terminalVoltage = drug === 'ttx' ? baseRest : (baseRest + 82 * gauss(u, 0.768, 0.022));
    return {
      u, stageIdx, stage, local, vm, aisVoltage, nodeVoltages, terminalVoltage,
      gNa: 0.01, gK: 0.14, gCa: synGabaCa, mGate: 0.0, hGate: 0.0, nGate: 0.05,
      pumpCycle, vesicleFusion: synGabaFuse, receptorOpen: synClOpen,
      firesSpike: false, synapticRelease: canFuse, reachesNode2: false, isPostsynaptic, probeSite, drug, myelinPeel
    };
  }

  if (condition === 'subthreshold' || drug === 'ttx') {
    const epsp = (drug === 'ttx' ? 14.0 : 9.0) * gauss(u, 0.28, 0.08);
    vm = baseRest + epsp;
    aisVoltage = vm;
    gNa = drug === 'ttx' ? 0.0 : 0.05 * gauss(u, 0.28, 0.06);
    mGate = drug === 'ttx' ? 0.25 * smoothstep(0.34, 0.42, u) * (1 - smoothstep(0.48, 0.56, u)) : 0.18 * gauss(u, 0.28, 0.06);
    return {
      u, stageIdx, stage, local, vm, aisVoltage, nodeVoltages, terminalVoltage,
      gNa, gK: 0.08, gCa: 0.0, mGate, hGate: 0.0, nGate: 0.0,
      pumpCycle, vesicleFusion: 0, receptorOpen: 0,
      firesSpike: false, synapticRelease: false, reachesNode2: false, isPostsynaptic, probeSite, drug, myelinPeel
    };
  }

  // Smooth additive C1 action potential + saltatory nodal spikes + Stage 8 postsynaptic EPSP
  const demyelBlocked = condition === 'demyelinated' || myelinPeel >= 0.72;
  const teaMode = drug === 'tea';
  const dendRamp = 15.0 * smoothstep(0.10, 0.33, u) * (1.0 - smoothstep(0.39, 0.49, u));
  // TEA dramatically broadens the spike plateau and removes afterhyperpolarization
  const mainSpike = teaMode
    ? 93.0 * gauss(u, 0.455, 0.048) + 28.0 * gauss(u, 0.535, 0.038)
    : 93.0 * gauss(u, 0.442, 0.030) - 11.2 * gauss(u, 0.562, 0.029);

  const node2Amp = demyelBlocked ? 12.0 : 100.0 * (1 - 0.12 * myelinPeel);
  const nodeSpikes = (
    100.0 * gauss(u, 0.646, 0.013) - (teaMode ? 0 : 10.0 * gauss(u, 0.666, 0.009))
    + node2Amp * gauss(u, 0.690, demyelBlocked ? 0.015 : 0.013) - (demyelBlocked || teaMode ? 0 : 10.0 * gauss(u, 0.710, 0.009))
    + (demyelBlocked ? 0.0 : 100.0 * gauss(u, 0.734, 0.013) - (teaMode ? 0 : 9.0 * gauss(u, 0.752, 0.009)))
    + (demyelBlocked ? 0.0 : 94.0 * gauss(u, 0.772, 0.014))
  );

  const reachesTerminal = !demyelBlocked;
  const canFuse = reachesTerminal && drug !== 'botulinum';
  const canBind = canFuse && drug !== 'cnqx';
  const achei = drug === 'achei';

  const postEpsp = canBind
    ? (achei ? 19.5 : 16.0) * gauss(u, achei ? 0.945 : 0.928, achei ? 0.058 : 0.032) * smoothstep(0.872, 0.892, u)
    : 0.0;

  vm = Math.min(34.0, baseRest + dendRamp + mainSpike + nodeSpikes + postEpsp);

  // Full conductance coverage across AIS, Membrane (Stages 4-5), ALL 3 Nodes, and Bouton!
  gNa = Math.min(1,
    0.02
    + 0.98 * gauss(u, 0.442, 0.030)
    + 0.85 * gauss(u, 0.646, 0.013)
    + (demyelBlocked ? 0.08 * gauss(u, 0.690, 0.015) : 0.85 * gauss(u, 0.690, 0.013) + 0.85 * gauss(u, 0.734, 0.013) + 0.72 * gauss(u, 0.772, 0.014))
  );
  const kScale = teaMode ? 0.14 : 1.0;
  gK = Math.min(1,
    0.08
    + kScale * (
      0.90 * gauss(u, 0.515, 0.036)
      + 0.68 * gauss(u, 0.662, 0.012)
      + (demyelBlocked ? 0.35 * gauss(u, 0.685, 0.022) : 0.68 * gauss(u, 0.706, 0.012) + 0.68 * gauss(u, 0.749, 0.012) + 0.52 * gauss(u, 0.788, 0.013))
    )
  );
  mGate = smoothstep(0.34, 0.405, u) * (1 - smoothstep(0.495, 0.55, u));
  hGate = smoothstep(0.445, 0.485, u) * (1 - smoothstep(0.57, 0.615, u));
  nGate = (teaMode ? 0.18 : 1.0) * smoothstep(0.46, 0.515, u) * (1 - smoothstep(0.575, 0.635, u));

  aisVoltage = baseRest + 100 * gauss(u, 0.345, 0.042);
  nodeVoltages = [
    baseRest + 100 * gauss(u, 0.646, 0.019),
    demyelBlocked ? baseRest + 12 * gauss(u, 0.690, 0.020) : baseRest + 100 * gauss(u, 0.690, 0.019),
    demyelBlocked ? baseRest : baseRest + 100 * gauss(u, 0.734, 0.019)
  ];

  terminalVoltage = reachesTerminal ? baseRest + 94 * gauss(u, 0.772, 0.022) : baseRest;
  gCa = reachesTerminal ? smoothstep(0.75, 0.788, u) * (1 - smoothstep(0.84, 0.885, u)) : 0;
  vesicleFusion = canFuse ? smoothstep(0.798, 0.848, u) * (1 - smoothstep(0.950, 0.995, u) * 0.96) : 0;
  receptorOpen = canBind
    ? smoothstep(0.882, 0.918, u) * (1 - (achei ? 0.18 : 1.0) * smoothstep(0.96, 1.0, u))
    : 0;

  return {
    u,
    stageIdx,
    stage,
    local,
    vm,
    aisVoltage,
    nodeVoltages,
    terminalVoltage,
    gNa,
    gK,
    gCa,
    mGate,
    hGate,
    nGate,
    pumpCycle,
    vesicleFusion,
    receptorOpen,
    firesSpike: true,
    synapticRelease: canFuse,
    reachesNode2: !demyelBlocked,
    isPostsynaptic,
    probeSite,
    drug,
    myelinPeel
  };
}

/**
 * Real-time Hodgkin-Huxley + Synaptic Compartment ODE solver for interactive Experiment Lab mode.
 * Calibrated around V_rest = -70 mV, threshold ~ -55 mV, peak ~ +30 mV, undershoot ~ -80 mV.
 */
export function createHodgkinHuxleyLab() {
  const V_SHIFT = 65.0; // Shifts classic squid HH (-65 mV rest) cleanly to mammalian -70 mV
  const alphaM = v => { const d = 25 - v; return Math.abs(d) < 1e-4 ? 1.0 : (0.1 * d) / (Math.exp(d / 10) - 1); };
  const betaM = v => 4.0 * Math.exp(-v / 18);
  const alphaH = v => 0.07 * Math.exp(-v / 20);
  const betaH = v => 1.0 / (Math.exp((30 - v) / 10) + 1);
  const alphaN = v => { const d = 10 - v; return Math.abs(d) < 1e-4 ? 0.1 : (0.01 * d) / (Math.exp(d / 10) - 1); };
  const betaN = v => 0.125 * Math.exp(-v / 80);

  let vRel = 0.0; // Relative to -70 mV resting potential
  let m = alphaM(0) / (alphaM(0) + betaM(0));
  let h = alphaH(0) / (alphaH(0) + betaH(0)); // HH open fraction (1 = unblocked, 0 = plugged!)
  let n = alphaN(0) / (alphaN(0) + betaN(0));

  let iClamp = 0.0;
  let iSyn = 0.0;
  let drug = 'none';
  let myelinPeel = 0.0;
  let simMs = 0.0;
  let pendingPulses = []; // { atMs, amp }
  let activeWaves = [];   // propagating spikes along axon: { u: 0.35..1.0, alive: true, blocked: false }
  let gCa = 0.0;
  let vesicleFusion = 0.0;
  let receptorOpen = 0.0;
  let postVm = -70.0;
  let lastSpikeMs = -999;
  const history = new Array(160).fill(-70.0);

  function reset() {
    vRel = 0.0;
    m = alphaM(0) / (alphaM(0) + betaM(0));
    h = alphaH(0) / (alphaH(0) + betaH(0));
    n = alphaN(0) / (alphaN(0) + betaN(0));
    iSyn = 0.0;
    pendingPulses = [];
    activeWaves = [];
    gCa = 0.0;
    vesicleFusion = 0.0;
    receptorOpen = 0.0;
    postVm = -70.0;
    lastSpikeMs = -999;
    history.fill(-70.0);
  }

  function step(dtRealSec) {
    // 1 real second = ~14 simulated milliseconds (readable slow-motion biophysics!)
    const totalMs = Math.min(1.2, Math.max(0, dtRealSec * 14.0));
    const subDt = 0.025;
    const steps = Math.max(1, Math.round(totalMs / subDt));
    const hDt = totalMs / steps;

    const gNaBar = drug === 'ttx' ? 0.0 : 120.0;
    const gKBar = drug === 'tea' ? 4.5 : 36.0;
    const gL = 0.3;
    const eNa = 115.0; // +45 mV absolute -> overshoot ~+30 mV
    const eK = -12.0;  // -82 mV absolute -> undershoot ~-80 mV
    const eL = drug === 'ouabain' ? 22.0 : 10.613;

    for (let s = 0; s < steps; s++) {
      simMs += hDt;
      // Drain scheduled synaptic pulses (e.g. pulse train)
      for (let i = pendingPulses.length - 1; i >= 0; i--) {
        if (simMs >= pendingPulses[i].atMs) {
          iSyn += pendingPulses[i].amp;
          pendingPulses.splice(i, 1);
        }
      }
      // Exponential synaptic current decay (tau ~ 2.4 ms)
      iSyn *= Math.exp(-hDt / 2.4);

      const am = alphaM(vRel), bm = betaM(vRel);
      const ah = alphaH(vRel), bh = betaH(vRel);
      const an = alphaN(vRel), bn = betaN(vRel);

      const iNa = gNaBar * (m ** 3) * h * (vRel - eNa);
      const iK = gKBar * (n ** 4) * (vRel - eK);
      const iL = gL * (vRel - eL);
      const dv = (iClamp + iSyn - iNa - iK - iL);

      vRel = Math.max(-25, Math.min(115, vRel + dv * hDt));
      m = Math.max(0, Math.min(1, m + (am * (1 - m) - bm * m) * hDt));
      h = Math.max(0, Math.min(1, h + (ah * (1 - h) - bh * h) * hDt));
      n = Math.max(0, Math.min(1, n + (an * (1 - n) - bn * n) * hDt));

      // Detect threshold crossing -> launch propagating axonal action potential wave!
      if (vRel > 45.0 && simMs - lastSpikeMs > 4.5) {
        lastSpikeMs = simMs;
        activeWaves.push({ u: 0.36, blocked: false });
      }
    }

    // Advance axonal waves (conduction slows as myelinPeel rises, blocks at Internode 2 if peel >= 0.72!)
    const speedU = (0.36 - 0.16 * myelinPeel) * dtRealSec;
    let terminalHit = false;
    for (let i = activeWaves.length - 1; i >= 0; i--) {
      const w = activeWaves[i];
      w.u += speedU;
      if (myelinPeel >= 0.72 && w.u >= 0.56) {
        w.blocked = true;
        if (w.u >= 0.62) activeWaves.splice(i, 1);
        continue;
      }
      if (w.u >= 0.94) {
        terminalHit = true;
        activeWaves.splice(i, 1);
      }
    }

    // Synaptic cascade coupled to arriving axonal spikes
    if (terminalHit) gCa = Math.min(1.0, gCa + 0.95);
    gCa = Math.max(0, gCa - dtRealSec * 0.75);
    if (gCa > 0.25 && drug !== 'botulinum') {
      vesicleFusion = Math.min(1.0, vesicleFusion + dtRealSec * 1.8 * gCa);
    } else {
      vesicleFusion = Math.max(0, vesicleFusion - dtRealSec * 0.55);
    }
    const clearRate = drug === 'achei' ? 0.18 : 0.72;
    if (vesicleFusion > 0.35 && drug !== 'cnqx') {
      receptorOpen = Math.min(1.0, receptorOpen + dtRealSec * 2.2 * vesicleFusion);
    } else {
      receptorOpen = Math.max(0, receptorOpen - dtRealSec * clearRate);
    }
    const targetPost = -70.0 + 18.0 * receptorOpen;
    postVm += (targetPost - postVm) * Math.min(1, dtRealSec * 5.0);

    const vmAbs = Math.max(-85, Math.min(35, -70.0 + vRel));
    history.push(vmAbs);
    if (history.length > 160) history.shift();

    const gNaNorm = Math.min(1, (gNaBar * (m ** 3) * h) / 42.0);
    const gKNorm = Math.min(1, (gKBar * (n ** 4)) / 18.0);
    const refractoryState = h < 0.22 ? 'Absolute refractory' : (vRel < -2.5 || n > 0.45 ? 'Relative refractory' : 'Excitable');

    return {
      vm: vmAbs,
      postVm,
      gNa: gNaNorm,
      gK: gKNorm,
      gCa,
      mGate: Math.min(1, m ** 2),
      hGate: Math.max(0, Math.min(1, 1.0 - h)), // Convert HH open fraction -> Studio plugged fraction!
      nGate: Math.min(1, Math.max(0, (n - 0.30) / 0.48)),
      vesicleFusion,
      receptorOpen,
      pumpCycle: drug === 'ouabain' ? 0.5 : (simMs * 0.03) % 1,
      waveFrontU: activeWaves.length ? activeWaves[0].u : -1,
      waveBlocked: activeWaves.length ? activeWaves[0].blocked : false,
      activeWaves,
      firesSpike: activeWaves.length > 0 || vRel > 20,
      synapticRelease: drug !== 'botulinum' && (vesicleFusion > 0.05 || gCa > 0.15),
      reachesNode2: myelinPeel < 0.72,
      refractoryState,
      history,
      drug,
      myelinPeel,
      iClamp,
      probeSite: 'Live HH Patch-Clamp'
    };
  }

  return {
    step,
    reset,
    injectEpsp(amp = 14.0) { iSyn += amp; },
    injectIpsp(amp = -14.0) { iSyn += amp; },
    firePulseTrain(count = 3, intervalMs = 2.6, amp = 9.5) {
      for (let i = 0; i < count; i++) pendingPulses.push({ atMs: simMs + i * intervalMs, amp });
    },
    setCurrentClamp(val) { iClamp = Number(val) || 0; },
    setDrug(d) { drug = d || 'none'; },
    setMyelinPeel(p) { myelinPeel = Math.max(0, Math.min(1, Number(p) || 0)); },
    getHistory() { return history; }
  };
}
