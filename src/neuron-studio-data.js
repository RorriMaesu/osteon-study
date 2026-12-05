// Physiological stage data, C1-continuous membrane kinetics, and anatomical catalog
// for the 3D Neuron Studio (aligned with OpenStax A&P 2e §§12.2, 12.4, 12.5).

export const STUDIO_SCALES = [
  { id: 'cell', label: '1 · Whole Neuron', asset: 'assets/ap2-neuro/neuron-studio-cell.glb', camera: [0.35, 0.72, 6.2], target: [0.15, 0.0, 0.0] },
  { id: 'membrane', label: '2 · Ion Channels', asset: 'assets/ap2-neuro/neuron-studio-membrane.glb', camera: [0.18, 0.52, 3.6], target: [0.0, -0.02, 0.0] },
  { id: 'synapse', label: '3 · Chemical Synapse', asset: 'assets/ap2-neuro/neuron-studio-synapse.glb', camera: [0.16, 0.24, 3.35], target: [0.06, 0.06, 0.0] }
];

export const STUDIO_CONDITIONS = [
  { id: 'normal', label: 'Normal myelinated (Suprathreshold)', summary: 'Excitatory summation exceeds −55 mV at the AIS, firing an all-or-none spike that saltates down the myelinated axon and triggers synaptic release.' },
  { id: 'demyelinated', label: 'Demyelinated internode (Conduction block)', summary: 'Loss of compact myelin in Internode 2 exposes juxtaparanodal Kv channels and stripped axolemma. Current leaks radially across the membrane, so Node 2 fails to reach −55 mV.' },
  { id: 'subthreshold', label: 'Subthreshold input (No spike)', summary: 'A weak dendritic EPSP raises the AIS from −70 mV to −61 mV, falling short of threshold (−55 mV). No axonal action potential or synaptic release occurs.' },
  { id: 'inhibitory', label: 'Dominant inhibitory input (GABA / IPSP)', summary: 'Inhibitory GABAergic synapses release GABA onto ionotropic Cl⁻ channels, hyperpolarizing membrane potential toward −76.5 mV and shunting excitatory drive away from threshold.' }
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
    title: 'Neuron Architecture & Resting Potential (−70 mV)',
    shortTitle: 'Resting state',
    summary: 'At rest, the polarized neuron maintains −70 mV across its membrane while organelles in the soma build channels, mitochondria, and neurotransmitters.',
    mechanism: 'The Na⁺/K⁺ ATPase alternates between E1 and E2 conformations using ATP to pump 3 Na⁺ out and 2 K⁺ in, keeping extracellular [Na⁺] high and intracellular [K⁺] high. Resting K⁺ leak channels pull membrane potential near −70 mV.',
    ions: '3 Na⁺ out · 2 K⁺ in (E1/E2 ATPase) · K⁺ leak maintains −70 mV',
    camera: { pos: [0.22, 0.52, 5.65], target: [0.10, 0.02, 0.0] },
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
    title: 'Dendritic Reception & Graded Potentials',
    shortTitle: 'Dendritic input',
    summary: 'Upstream axon terminals release neurotransmitter onto dendritic spines, opening chemically gated channels that generate centripetal graded potentials.',
    mechanism: 'Excitatory inputs open cation channels (Na⁺ influx → local EPSP), while inhibitory inputs open Cl⁻ channels (IPSP). Because dendrites lack high densities of voltage-gated Na⁺ channels, these graded currents spread decrementally along each branch toward the soma.',
    ions: 'Na⁺ influx along dendritic branches (or Cl⁻ influx at inhibitory synapses)',
    camera: { pos: [-2.65, 0.55, 3.15], target: [-2.60, 0.05, 0.0] },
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
    title: 'Integration & Threshold at the Axon Hillock (AIS)',
    shortTitle: 'AIS integration',
    summary: 'Graded EPSPs and IPSPs sum across space and time at the axon hillock and initial segment (AIS), the neuron’s trigger zone.',
    mechanism: 'The AIS packs an extraordinarily dense cluster of voltage-gated Na⁺ channels (Nav). When spatial and temporal inputs depolarize the AIS to −55 mV (threshold), positive-feedback opening of Nav channels ignites an all-or-none action potential.',
    ions: 'Graded electrotonic current converges on AIS Nav cluster at −55 mV',
    camera: { pos: [-1.42, 0.34, 2.25], target: [-1.45, 0.02, 0.0] },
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
    title: 'Action Potential: Rapid Depolarization (to +30 mV)',
    shortTitle: 'Depolarization',
    summary: 'At −55 mV, voltage-gated Na⁺ activation gates (m-gates) twist open and Na⁺ surges inward down its electrochemical gradient.',
    mechanism: 'S1–S4 voltage-sensing helices shift outward, widening the S6 helical bundle-crossing m-gate. Rapid Na⁺ influx further depolarizes the bilayer, recruiting neighboring Nav channels in positive feedback until Vm overshoots 0 mV toward +30 mV.',
    ions: 'Massive rapid Na⁺ influx through open Nav selectivity pores',
    camera: { pos: [0.22, 0.30, 2.38], target: [0.20, -0.04, 0.0] },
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
    title: 'Repolarization, Undershoot & Gradient Reset',
    shortTitle: 'Repolarization',
    summary: 'The Nav inactivation gate plugs the intracellular pore while delayed Kv channels drive K⁺ efflux and the Na⁺/K⁺ ATPase restores resting gradients.',
    mechanism: 'Near +30 mV, the Domain III–IV IFMT h-gate peptide docks into the splayed inner Nav vestibule (absolute refractory period). Delayed Kv S4/S6 gates open for brisk K⁺ efflux to −80 mV while E1/E2 Na⁺/K⁺ ATPase cycles restore resting ion gradients.',
    ions: 'Nav h-gate plugs pore · Kv K⁺ efflux · E1/E2 pump resets gradient',
    camera: { pos: [0.04, 0.34, 2.86], target: [0.00, -0.06, 0.0] },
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
    title: 'Saltatory Conduction Along Myelinated Nodes',
    shortTitle: 'Saltatory conduction',
    summary: 'Insulating myelin lamellae force axial current to race down the axoplasm and regenerate spikes selectively at exposed Nodes of Ranvier.',
    mechanism: 'Multi-lamellar Schwann cell wraps (PNS) or oligodendrocyte wraps (CNS) boost membrane resistance and cut capacitance, tucking Kv channels beneath paranodal loops while concentrating Nav at bare Nodes of Ranvier. Toggle Demyelinated mode to see radial current leak fail at Node 2.',
    ions: 'Axial axoplasmic current leaps under myelin → nodal Nav regeneration',
    camera: { pos: [0.78, 0.56, 3.65], target: [0.78, 0.0, 0.0] },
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
    title: 'Terminal Arrival, Ca²⁺ Influx & Exocytosis',
    shortTitle: 'Synaptic exocytosis',
    summary: 'Depolarization of the axon bouton opens voltage-gated Ca²⁺ channels; Ca²⁺ binding to synaptotagmin triggers SNARE zippering and vesicle fusion.',
    mechanism: 'As the action potential arrives, voltage-gated Ca²⁺ channels admit extracellular Ca²⁺. Binding onto synaptotagmin sensors pulls 4-helix SNARE bundles taut around a docked vesicle, opening a downward omega fusion pore that pours transmitter into the synaptic cleft.',
    ions: 'Ca²⁺ binds synaptotagmin → SNAREs cinch → omega pore exocytosis',
    camera: { pos: [0.14, 0.42, 2.72], target: [0.06, 0.34, 0.0] },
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
    title: 'Postsynaptic Receptor Docking & Signal Reset',
    shortTitle: 'Receptors & clearance',
    summary: 'Transmitter locks into extracellular receptor binding pockets to shift postsynaptic Vm, then clears via reuptake, astrocytic EAATs, and enzymes.',
    mechanism: 'Agonist binding in outer clamshell pockets twists open ionotropic pores (never entering the spine) to admit Na⁺ (EPSP) or Cl⁻ (GABA IPSP), anchored over the actin-linked PSD. Presynaptic reuptake, astrocytic EAAT uptake, and basal-lamina cleft enzymes quickly reset the cleft.',
    ions: 'Agonist docking → postsynaptic Na⁺/Cl⁻ flux → 3-way clearance',
    camera: { pos: [0.16, 0.02, 2.75], target: [0.08, -0.10, 0.0] },
    focusParts: ['Ligand_gated_receptor_0', 'Ligand_gated_receptor_1', 'Ligand_gated_receptor_2', 'Postsynaptic_membrane', 'Postsynaptic_density', 'Presynaptic_reuptake_transporters', 'Cleft_enzymes', 'Astrocytic_process'],
    pinParts: ['Ligand_gated_receptor_1', 'Postsynaptic_density', 'Postsynaptic_membrane', 'Presynaptic_reuptake_transporters', 'Cleft_enzymes', 'Astrocytic_process']
  }
];

export const STUDIO_PARTS = {
  // Scene 1: neuron-studio-cell.glb
  Cell_body_Soma: { title: 'Cell body (Soma)', role: 'organelle', section: '12.2', detail: 'Metabolic hub housing the nucleus and organelles. Integrates incoming dendritic graded potentials across its membrane.' },
  Nucleus: { title: 'Nucleus', role: 'organelle', section: '12.2', detail: 'Double-enveloped organelle studded with nuclear pore complexes directing synthesis of ion channels and enzymes.' },
  Nucleolus: { title: 'Nucleolus', role: 'organelle', section: '12.2', detail: 'Assembles ribosomal RNA subunits that power high protein synthesis in the soma.' },
  Nissl_bodies: { title: 'Nissl bodies (Rough ER)', role: 'organelle', section: '12.2', detail: 'Stacked rough endoplasmic reticulum and polyribosomes producing membrane proteins; absent from the axon hillock.' },
  Golgi_apparatus: { title: 'Golgi apparatus', role: 'organelle', section: '12.2', detail: 'Modifies and packages neurotransmitter enzymes and vesicle membrane proteins for fast axonal transport.' },
  Mitochondria: { title: 'Mitochondria', role: 'organelle', section: '12.2', detail: 'Inner folded cristae generate ATP required by Na⁺/K⁺ ATPase pumps, axonal kinesin motors, and vesicle recycling.' },
  Cytoskeleton_microtubules: { title: 'Microtubule cytoskeleton', role: 'organelle', section: '12.2', detail: 'Polarized tracks along which kinesin and dynein motors haul organelles and synaptic vesicles down the axon.' },
  Axoplasm_core: { title: 'Axoplasm (Cytosolic gel)', role: 'organelle', section: '12.4', detail: 'Conductive intracellular fluid matrix filling the axon through which local depolarizing ionic currents sweep rapidly between nodes.' },
  Dendrites: { title: 'Dendrites & spines', role: 'structure', section: '12.2', detail: 'Branched receptive processes studded with mushroom spines that receive inputs and conduct decremental graded potentials.' },
  Upstream_presynaptic_inputs: { title: 'Upstream presynaptic terminals', role: 'synapse', section: '12.5', detail: 'Axon boutons from neighboring neurons releasing excitatory (glutamate) or inhibitory (GABA) neurotransmitters.' },
  Axon_hillock: { title: 'Axon hillock', role: 'structure', section: '12.2', detail: 'Tapered cone where the soma transitions into the axon and graded inputs funnel toward the trigger zone.' },
  Axon_initial_segment: { title: 'Axon initial segment (AIS)', role: 'membrane', section: '12.4', detail: 'Unmyelinated trigger zone with the lowest threshold (−55 mV) where action potentials initiate.' },
  Initial_segment_Na_channels: { title: 'AIS Nav channel cluster', role: 'channel', section: '12.4', detail: 'High-density voltage-gated Na⁺ channels concentrated in the AIS to ignite the all-or-none spike.' },
  Axon_axolemma: { title: 'Axon (Axolemma)', role: 'membrane', section: '12.4', detail: 'Excitable plasma membrane conducting action potentials from the AIS to the terminal boutons.' },
  Myelin_sheath: { title: 'Myelin sheath (Lamellae)', role: 'glia', section: '12.2', detail: 'Concentric lipid-rich membrane layers terminating in paranodal loops to prevent current leakage across internodes.' },
  Schwann_cells: { title: 'Schwann cells & nuclei', role: 'glia', section: '12.2', detail: 'PNS glial cells—each wraps one internode segment (whereas CNS oligodendrocytes wrap multiple axons).' },
  Nodes_of_Ranvier: { title: 'Nodes of Ranvier', role: 'membrane', section: '12.4', detail: 'Exposed axonal gaps between myelin internodes where action potentials regenerate during saltatory conduction.' },
  Nodal_ion_channels: { title: 'Nodal Nav channels', role: 'channel', section: '12.4', detail: 'Dense voltage-gated Na⁺ channel clusters concentrated at bare Nodes of Ranvier to renew the +30 mV spike.' },
  Juxtaparanodal_K_channels: { title: 'Juxtaparanodal Kv channels', role: 'channel', section: '12.4', detail: 'Delayed-rectifier K⁺ channels clustered beneath paranodal myelin margins; exposed during demyelination, increasing current leak.' },
  Axon_terminals: { title: 'Axon terminals (Boutons)', role: 'synapse', section: '12.5', detail: 'Distal telodendria swelling into synaptic boutons that convert electrical spikes into chemical release.' },
  Terminal_vesicles: { title: 'Terminal synaptic vesicles', role: 'synapse', section: '12.5', detail: 'Membrane-bound sacs storing concentrated neurotransmitter molecules ready for Ca²⁺-triggered exocytosis.' },

  // Scene 2: neuron-studio-membrane.glb
  Phospholipid_bilayer_heads: { title: 'Phospholipid bilayer', role: 'membrane', section: '12.4', detail: 'Amphipathic polar headgroups separating extracellular Na⁺-rich fluid from intracellular K⁺-rich cytosol as an electrical capacitor.' },
  Phospholipid_bilayer_tails: { title: 'Hydrophobic lipid core', role: 'membrane', section: '12.4', detail: 'Nonpolar fatty-acid tails & intercalated cholesterol block free ion diffusion, forcing transport strictly through channels and pumps.' },
  Na_K_ATPase_pump: { title: 'Na⁺/K⁺ ATPase pump', role: 'channel', section: '12.4', detail: 'Active electrogenic transporter alternating E1/E2 conformations to pump 3 Na⁺ out and 2 K⁺ in per ATP hydrolyzed.' },
  NaK_pump_rocker: { title: 'Pump E1/E2 transport cradle', role: 'channel', section: '12.4', detail: 'Conformational core alternating between cytoplasmic (3 Na⁺ + ATP) and extracellular (2 K⁺) access states.' },
  ATP_binding_site: { title: 'ATP hydrolysis site', role: 'organelle', section: '12.4', detail: 'Cytoplasmic catalytic pocket where ATP phosphorylation drives uphill E1 → E2 ion translocation.' },
  K_leak_channel: { title: 'K⁺ leak channel', role: 'channel', section: '12.4', detail: 'Nongated K⁺-selective pore continuously open at rest, pulling resting Vm close to K⁺ equilibrium (−70 mV).' },
  Voltage_gated_Na_channel: { title: 'Voltage-gated Na⁺ channel (Nav)', role: 'channel', section: '12.4', detail: 'S1–S4 voltage-sensing paddles shift at −55 mV to open the S5–S6 selectivity pore and drive rapid depolarization.' },
  Nav_activation_gate_L: { title: 'Nav activation gate (m-gate)', role: 'channel', section: '12.4', detail: 'S6 bundle-crossing activation cuff that opens briskly at threshold (−55 mV) to admit Na⁺.' },
  Nav_activation_gate_R: { title: 'Nav activation gate (m-gate)', role: 'channel', section: '12.4', detail: 'Paired S6 activation cuff that swings open to widen the intracellular Na⁺ pore.' },
  Nav_inactivation_gate: { title: 'Nav inactivation gate (h-gate)', role: 'channel', section: '12.4', detail: 'Cytoplasmic IFMT ball-and-chain peptide that docks into the inner pore at +30 mV, enforcing the absolute refractory period.' },
  Voltage_gated_K_channel: { title: 'Voltage-gated K⁺ channel (Kv)', role: 'channel', section: '12.4', detail: 'Delayed-rectifier K⁺ channel opening near peak depolarization to repolarize the axon.' },
  Kv_activation_gate_L: { title: 'Kv activation gate', role: 'channel', section: '12.4', detail: 'Slow-opening and slow-closing intracellular gate producing repolarization and afterhyperpolarization.' },
  Kv_activation_gate_R: { title: 'Kv activation gate', role: 'channel', section: '12.4', detail: 'Paired delayed-rectifier gate contributing to the relative refractory undershoot.' },

  // Scene 3: neuron-studio-synapse.glb
  Presynaptic_terminal: { title: 'Presynaptic terminal', role: 'synapse', section: '12.5', detail: 'Sending axon bouton whose double-leaflet active zone coordinates voltage-gated Ca²⁺ entry and vesicle fusion.' },
  Presynaptic_mitochondrion: { title: 'Terminal mitochondrion', role: 'organelle', section: '12.5', detail: 'Cristae ATP factory powering neurotransmitter packaging, vesicle priming, and reuptake transporters.' },
  Presynaptic_microtubule: { title: 'Microtubule rail', role: 'organelle', section: '12.5', detail: 'Delivers newly synthesized synaptic vesicle precursors down the axon to the bouton.' },
  Voltage_gated_Ca_channels: { title: 'Voltage-gated Ca²⁺ channels', role: 'channel', section: '12.5', detail: 'Depolarization opens these active-zone pores, admitting extracellular Ca²⁺ to trigger exocytosis.' },
  Cav_gate_0: { title: 'Ca²⁺ channel gate', role: 'channel', section: '12.5', detail: 'Voltage-gated pore gate regulating Ca²⁺ entry into the presynaptic active zone.' },
  Cav_gate_1: { title: 'Ca²⁺ channel gate', role: 'channel', section: '12.5', detail: 'Voltage-gated pore gate regulating Ca²⁺ entry into the presynaptic active zone.' },
  Reserve_synaptic_vesicles: { title: 'Reserve synaptic vesicles', role: 'synapse', section: '12.5', detail: 'Tethered cargo vesicles packed with neurotransmitter ready to replenish active release sites.' },
  Fusing_synaptic_vesicle: { title: 'Fusing synaptic vesicle', role: 'synapse', section: '12.5', detail: 'Ca²⁺-activated vesicle merging with the active zone into an omega pore to pour transmitter into the cleft.' },
  SNARE_complexes: { title: 'SNARE protein complexes', role: 'synapse', section: '12.5', detail: '4-helix coiled bundles and synaptotagmin Ca²⁺ sensors that zipper inward to fuse vesicle and bouton bilayers.' },
  Presynaptic_reuptake_transporters: { title: 'Reuptake transporters', role: 'channel', section: '12.5', detail: 'Clear neurotransmitter back into the presynaptic terminal to terminate the signal and recycle transmitter.' },
  Cleft_enzymes: { title: 'Cleft degradative enzymes', role: 'synapse', section: '12.5', detail: 'Extracellular enzymes anchored in the basal lamina (such as acetylcholinesterase) that rapidly cleave unbound transmitter.' },
  Astrocytic_process: { title: 'Astrocytic process (EAAT clearance)', role: 'glia', section: '12.5', detail: 'Cupped perisynaptic astrocyte wrapping the cleft edge with inward-facing EAAT transporters that clear spillover transmitter.' },
  Postsynaptic_membrane: { title: 'Postsynaptic membrane', role: 'membrane', section: '12.5', detail: 'Dendritic spine receiving bilayer bearing ionotropic receptors and channels that generate an EPSP or IPSP.' },
  Postsynaptic_density: { title: 'Postsynaptic density (PSD)', role: 'organelle', section: '12.5', detail: 'Filamentous PSD-95 & actin scaffold anchoring neurotransmitter receptors directly opposite the active zone.' },
  Ligand_gated_receptor_0: { title: 'Ligand-gated ionotropic receptor', role: 'channel', section: '12.5', detail: 'Agonist docking inside outer clamshell pockets twists open the central pore without transmitter entering the cell.' },
  Ligand_gated_receptor_1: { title: 'Ligand-gated ionotropic receptor', role: 'channel', section: '12.5', detail: 'Agonist binding opens the pore, admitting Na⁺ (excitatory EPSP) or Cl⁻ (inhibitory GABA IPSP).' },
  Ligand_gated_receptor_2: { title: 'Ligand-gated ionotropic receptor', role: 'channel', section: '12.5', detail: 'Ionotropic receptor complex whose conductance state determines the postsynaptic potential shift.' }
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
 * C1-continuous physiological curves synchronized to normalized timeline t in [0, 1].
 * Voltage (mV) scales linearly across [-85, +35], eliminating piecewise jumps.
 */
export function sampleElectrophysiology(t, condition = 'normal') {
  const u = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  const stageIdx = stageIndexAt(u);
  const stage = STUDIO_STAGES[stageIdx];
  const local = (u - stage.start) / (stage.end - stage.start);

  let vm = -70;
  let gNa = 0.02;
  let gK = 0.08;
  let gCa = 0.0;
  let mGate = 0.0;
  let hGate = 0.0; // 0 = unblocked, 1 = plugged inside pore
  let nGate = 0.0;
  let pumpCycle = (u * 8) % 1;
  let vesicleFusion = 0.0;
  let receptorOpen = 0.0;
  let aisVoltage = -70;
  let nodeVoltages = [-70, -70, -70];
  let terminalVoltage = -70;
  const isPostsynaptic = stageIdx === 7;

  if (condition === 'inhibitory') {
    const somaIpsp = -6.5 * smoothstep(0.10, 0.22, u) * (1 - smoothstep(0.42, 0.62, u));
    const synGabaCa = smoothstep(0.75, 0.79, u) * (1 - smoothstep(0.84, 0.89, u));
    const synGabaFuse = smoothstep(0.795, 0.845, u) * (1 - smoothstep(0.950, 0.995, u) * 0.96);
    const synClOpen = 0.85 * smoothstep(0.875, 0.915, u) * (1 - smoothstep(0.96, 1.0, u));
    const postIpsp = -6.5 * gauss(u, 0.928, 0.030) * smoothstep(0.870, 0.895, u);
    vm = -70 + somaIpsp + postIpsp;
    aisVoltage = -70 + somaIpsp;
    terminalVoltage = -70 + 82 * gauss(u, 0.768, 0.022);
    return {
      u, stageIdx, stage, local, vm, aisVoltage, nodeVoltages, terminalVoltage,
      gNa: 0.01, gK: 0.14, gCa: synGabaCa, mGate: 0.0, hGate: 0.0, nGate: 0.05,
      pumpCycle, vesicleFusion: synGabaFuse, receptorOpen: synClOpen,
      firesSpike: false, synapticRelease: true, reachesNode2: false, isPostsynaptic
    };
  }

  if (condition === 'subthreshold') {
    const epsp = 9.0 * gauss(u, 0.28, 0.08);
    vm = -70 + epsp;
    aisVoltage = vm;
    gNa = 0.05 * gauss(u, 0.28, 0.06);
    mGate = 0.18 * gauss(u, 0.28, 0.06);
    return {
      u, stageIdx, stage, local, vm, aisVoltage, nodeVoltages, terminalVoltage,
      gNa, gK: 0.08, gCa: 0.0, mGate, hGate: 0.0, nGate: 0.0,
      pumpCycle, vesicleFusion: 0, receptorOpen: 0,
      firesSpike: false, synapticRelease: false, reachesNode2: false, isPostsynaptic
    };
  }

  // Smooth additive C1 action potential + continuous axonal saltatory propagation + Stage 8 postsynaptic EPSP:
  // 1) AIS EPSP ramp -> decays smoothly inside peak so -70 baseline recovers cleanly
  const dendRamp = 15.0 * smoothstep(0.10, 0.33, u) * (1.0 - smoothstep(0.39, 0.49, u));
  // 2) Main Action Potential (Stages 4-5): peaks at +30.0 mV (u ~ 0.442) and undershoots to -81.0 mV (u ~ 0.562)
  const mainSpike = 93.0 * gauss(u, 0.442, 0.030) - 11.2 * gauss(u, 0.562, 0.029);
  // 3) Saltatory conduction spikes across Node 1 (0.646), Node 2 (0.690), Node 3 (0.734), and Bouton (0.772)
  const demyel = condition === 'demyelinated';
  const nodeSpikes = (
    100.0 * gauss(u, 0.646, 0.013) - 10.0 * gauss(u, 0.666, 0.009)
    + (demyel ? 12.0 * gauss(u, 0.690, 0.015) : 100.0 * gauss(u, 0.690, 0.013) - 10.0 * gauss(u, 0.710, 0.009))
    + (demyel ? 0.0 : 100.0 * gauss(u, 0.734, 0.013) - 9.0 * gauss(u, 0.752, 0.009))
    + (demyel ? 0.0 : 94.0 * gauss(u, 0.772, 0.014))
  );
  // 4) Postsynaptic spine EPSP (-70 -> -54 mV) generated in Stage 8 (0.87 -> 1.00)
  const postEpsp = demyel ? 0.0 : 16.0 * gauss(u, 0.928, 0.032) * smoothstep(0.872, 0.892, u);

  vm = -70.0 + dendRamp + mainSpike + nodeSpikes + postEpsp;

  gNa = Math.min(1, 0.02 + 0.98 * gauss(u, 0.442, 0.030) + 0.52 * gauss(u, 0.646, 0.013) + (demyel ? 0 : 0.48 * gauss(u, 0.690, 0.013)));
  gK = Math.min(1, 0.08 + 0.90 * gauss(u, 0.515, 0.036));
  mGate = smoothstep(0.34, 0.405, u) * (1 - smoothstep(0.495, 0.55, u));
  hGate = smoothstep(0.445, 0.485, u) * (1 - smoothstep(0.57, 0.615, u));
  nGate = smoothstep(0.46, 0.515, u) * (1 - smoothstep(0.575, 0.635, u));

  aisVoltage = -70 + 100 * gauss(u, 0.345, 0.042);
  nodeVoltages = [
    -70 + 100 * gauss(u, 0.646, 0.019),
    demyel ? -70 + 12 * gauss(u, 0.690, 0.020) : -70 + 100 * gauss(u, 0.690, 0.019),
    demyel ? -70 : -70 + 100 * gauss(u, 0.734, 0.019)
  ];

  const reachesTerminal = condition === 'normal';
  terminalVoltage = reachesTerminal ? -70 + 94 * gauss(u, 0.772, 0.022) : -70;
  gCa = reachesTerminal ? smoothstep(0.75, 0.788, u) * (1 - smoothstep(0.84, 0.885, u)) : 0;
  vesicleFusion = reachesTerminal ? smoothstep(0.798, 0.848, u) * (1 - smoothstep(0.950, 0.995, u) * 0.96) : 0;
  receptorOpen = reachesTerminal ? smoothstep(0.882, 0.918, u) * (1 - smoothstep(0.96, 1.0, u)) : 0;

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
    synapticRelease: reachesTerminal,
    reachesNode2: condition === 'normal',
    isPostsynaptic
  };
}
