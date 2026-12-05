// Physiological stage data, deterministic membrane kinetics, and anatomical catalog
// for the 3D Neuron Studio (aligned with OpenStax A&P 2e §§12.2, 12.4, 12.5).

export const STUDIO_SCALES = [
  { id: 'cell', label: '1 · Whole Neuron', asset: 'assets/ap2-neuro/neuron-studio-cell.glb', camera: [0.35, 0.72, 6.2], target: [0.15, 0.0, 0.0] },
  { id: 'membrane', label: '2 · Ion Channels', asset: 'assets/ap2-neuro/neuron-studio-membrane.glb', camera: [0.18, 0.52, 3.6], target: [0.0, -0.02, 0.0] },
  { id: 'synapse', label: '3 · Chemical Synapse', asset: 'assets/ap2-neuro/neuron-studio-synapse.glb', camera: [0.16, 0.24, 3.25], target: [0.0, 0.06, 0.0] }
];

export const STUDIO_CONDITIONS = [
  { id: 'normal', label: 'Normal myelinated (Suprathreshold)', summary: 'Excitatory summation exceeds −55 mV at the AIS, firing an all-or-none spike that saltates down the myelinated axon and triggers synaptic release.' },
  { id: 'demyelinated', label: 'Demyelinated internode (Conduction block)', summary: 'Loss of compact myelin in Internode 2 exposes the axolemma. Axial current leaks out across the uninsulated membrane, so Node 2 fails to reach −55 mV.' },
  { id: 'subthreshold', label: 'Subthreshold input (No spike)', summary: 'A weak dendritic EPSP raises the AIS from −70 mV to −61 mV, falling short of threshold (−55 mV). No axonal action potential or synaptic release occurs.' },
  { id: 'inhibitory', label: 'Dominant inhibitory input (GABA / IPSP)', summary: 'Inhibitory synapses open Cl⁻ channels, hyperpolarizing the soma toward −75 mV and shunting excitatory current away from threshold.' }
];

export const STUDIO_STAGES = [
  {
    id: 'resting',
    num: 1,
    start: 0.00,
    end: 0.125,
    previewAt: 0.04,
    scale: 'cell',
    section: '12.4',
    title: 'Neuron Architecture & Resting Potential (−70 mV)',
    shortTitle: 'Resting state',
    summary: 'At rest, the polarized neuron maintains −70 mV across its membrane while organelles in the soma build channels, mitochondria, and neurotransmitters.',
    mechanism: 'The Na⁺/K⁺ ATPase uses ATP to pump 3 Na⁺ out and 2 K⁺ in, keeping extracellular [Na⁺] high and intracellular [K⁺] high. Resting K⁺ leak channels allow a slight outward K⁺ trickle, polarizing the inner membrane to −70 mV. Switch to “2 · Ion Channels” anytime to watch the pump cycle close up.',
    ions: '3 Na⁺ out · 2 K⁺ in (ATPase) · K⁺ leak maintains −70 mV',
    camera: { pos: [0.22, 0.52, 5.65], target: [0.10, 0.02, 0.0] },
    focusParts: ['Cell_body_Soma', 'Nucleus', 'Nucleolus', 'Nissl_bodies', 'Mitochondria', 'Dendrites', 'Axon_axolemma', 'Myelin_sheath', 'Schwann_cells', 'Nodes_of_Ranvier', 'Axon_terminals'],
    pinParts: ['Dendrites', 'Cell_body_Soma', 'Nucleus', 'Nissl_bodies', 'Axon_hillock', 'Myelin_sheath', 'Schwann_cells', 'Nodes_of_Ranvier', 'Axon_terminals']
  },
  {
    id: 'dendritic-input',
    num: 2,
    start: 0.125,
    end: 0.25,
    previewAt: 0.185,
    scale: 'cell',
    section: '12.2',
    title: 'Dendritic Reception & Graded Potentials',
    shortTitle: 'Dendritic input',
    summary: 'Upstream axon terminals release neurotransmitter onto dendritic spines, opening chemically gated channels that create local graded potentials.',
    mechanism: 'Excitatory inputs open cation channels (Na⁺ influx → local depolarization, EPSP), while inhibitory inputs open Cl⁻ or K⁺ channels (IPSP). Because dendrites lack high densities of voltage-gated Na⁺ channels, these graded currents spread passively and weaken with distance toward the soma.',
    ions: 'Na⁺ influx at excitatory spines (or Cl⁻ influx at inhibitory synapses)',
    camera: { pos: [-2.65, 0.55, 3.15], target: [-2.60, 0.05, 0.0] },
    focusParts: ['Dendrites', 'Upstream_presynaptic_inputs', 'Cell_body_Soma'],
    pinParts: ['Upstream_presynaptic_inputs', 'Dendrites', 'Cell_body_Soma', 'Nucleus', 'Nissl_bodies']
  },
  {
    id: 'summation-ais',
    num: 3,
    start: 0.25,
    end: 0.375,
    previewAt: 0.32,
    scale: 'cell',
    section: '12.5',
    title: 'Integration & Threshold at the Axon Hillock (AIS)',
    shortTitle: 'AIS integration',
    summary: 'Graded EPSPs and IPSPs sum across space and time at the axon hillock and initial segment (AIS), the neuron’s trigger zone.',
    mechanism: 'The AIS packs an extraordinarily dense cluster of voltage-gated Na⁺ channels (Nav). If the algebraic sum of spatial and temporal inputs depolarizes the AIS to −55 mV (threshold), positive-feedback opening of Nav channels ignites an all-or-none action potential.',
    ions: 'Graded electrotonic current converges on Nav cluster at −55 mV',
    camera: { pos: [-1.42, 0.34, 2.25], target: [-1.45, 0.02, 0.0] },
    focusParts: ['Axon_hillock', 'Axon_initial_segment', 'Initial_segment_Na_channels', 'Golgi_apparatus', 'Mitochondria'],
    pinParts: ['Axon_hillock', 'Axon_initial_segment', 'Initial_segment_Na_channels', 'Golgi_apparatus', 'Mitochondria']
  },
  {
    id: 'depolarization',
    num: 4,
    start: 0.375,
    end: 0.50,
    previewAt: 0.445,
    scale: 'membrane',
    section: '12.4',
    title: 'Action Potential: Rapid Depolarization (to +30 mV)',
    shortTitle: 'Depolarization',
    summary: 'At −55 mV, voltage-gated Na⁺ activation gates (m-gates) swing open and Na⁺ surges inward down its electrochemical gradient.',
    mechanism: 'S4 voltage-sensing helices shift outward, opening the Nav m-gate. Rapid Na⁺ influx further depolarizes the membrane, recruiting adjacent Nav channels in a self-reinforcing positive feedback loop until membrane voltage overshoots 0 mV and peaks near +30 mV.',
    ions: 'Massive rapid Na⁺ influx through open Nav pores',
    camera: { pos: [0.35, 0.32, 2.35], target: [0.36, -0.02, 0.0] },
    focusParts: ['Voltage_gated_Na_channel', 'Nav_activation_gate_L', 'Nav_activation_gate_R', 'Nav_inactivation_gate'],
    pinParts: ['Voltage_gated_Na_channel', 'Nav_activation_gate_L', 'Nav_inactivation_gate', 'Voltage_gated_K_channel']
  },
  {
    id: 'repolarization',
    num: 5,
    start: 0.50,
    end: 0.625,
    previewAt: 0.535,
    scale: 'membrane',
    section: '12.4',
    title: 'Repolarization, Undershoot & Refractory Periods',
    shortTitle: 'Repolarization',
    summary: 'Nav inactivation gates plug the Na⁺ pore while delayed voltage-gated K⁺ channels open, driving K⁺ outward to repolarize the membrane.',
    mechanism: 'Near +30 mV, the tethered cytoplasmic h-gate ball swings into the Nav pore, enforcing the absolute refractory period (no second spike can fire, ensuring one-way propagation). Meanwhile, Kv channels open, allowing K⁺ efflux back toward −70 mV and briefly undershooting to −80 mV (afterhyperpolarization / relative refractory period).',
    ions: 'Nav h-gate blocks Na⁺ · Kv opens for rapid K⁺ efflux',
    camera: { pos: [0.68, 0.34, 2.45], target: [0.72, -0.04, 0.0] },
    focusParts: ['Nav_inactivation_gate', 'Voltage_gated_K_channel', 'Kv_activation_gate_L', 'Kv_activation_gate_R'],
    pinParts: ['Nav_inactivation_gate', 'Voltage_gated_K_channel', 'Kv_activation_gate_L', 'Na_K_ATPase_pump']
  },
  {
    id: 'saltatory-conduction',
    num: 6,
    start: 0.625,
    end: 0.75,
    previewAt: 0.695,
    scale: 'cell',
    section: '12.4',
    title: 'Saltatory Conduction Along Myelinated Nodes',
    shortTitle: 'Saltatory conduction',
    summary: 'Insulating myelin sheaths force axial current to spread rapidly underneath each internode and regenerate the spike at successive Nodes of Ranvier.',
    mechanism: 'Multi-lamellar Schwann cell wraps (PNS) or oligodendrocyte wraps (CNS) increase membrane resistance and lower capacitance, preventing current leak across internodes. Local cytoplasmic positive charge races passively down the axon to bring the next exposed Node of Ranvier—packed with Nav channels—to threshold.',
    ions: 'Axial local current flows under myelin → Nav regeneration at each Node',
    camera: { pos: [0.78, 0.56, 3.65], target: [0.78, 0.0, 0.0] },
    focusParts: ['Myelin_sheath', 'Schwann_cells', 'Nodes_of_Ranvier', 'Nodal_ion_channels', 'Axon_axolemma', 'Cytoskeleton_microtubules'],
    pinParts: ['Myelin_sheath', 'Schwann_cells', 'Nodes_of_Ranvier', 'Nodal_ion_channels', 'Axon_axolemma', 'Cytoskeleton_microtubules']
  },
  {
    id: 'exocytosis',
    num: 7,
    start: 0.75,
    end: 0.875,
    previewAt: 0.84,
    scale: 'synapse',
    section: '12.5',
    title: 'Terminal Arrival, Ca²⁺ Influx & Exocytosis',
    shortTitle: 'Synaptic exocytosis',
    summary: 'Depolarization of the axon bouton opens voltage-gated Ca²⁺ channels; inward Ca²⁺ triggers SNARE-mediated vesicle fusion.',
    mechanism: 'When the action potential reaches the presynaptic terminal, voltage-gated Ca²⁺ channels open and extracellular Ca²⁺ flows inward. Ca²⁺ binds vesicular sensor proteins (synaptotagmin), driving SNARE complexes to pull a docked synaptic vesicle into an omega fusion pore, releasing neurotransmitter into the synaptic cleft.',
    ions: 'Ca²⁺ influx triggers vesicle fusion → neurotransmitter exocytosis',
    camera: { pos: [0.06, 0.42, 2.55], target: [0.0, 0.34, 0.0] },
    focusParts: ['Presynaptic_terminal', 'Voltage_gated_Ca_channels', 'Fusing_synaptic_vesicle', 'SNARE_complexes', 'Presynaptic_mitochondrion'],
    pinParts: ['Presynaptic_terminal', 'Voltage_gated_Ca_channels', 'Fusing_synaptic_vesicle', 'SNARE_complexes', 'Reserve_synaptic_vesicles', 'Presynaptic_mitochondrion']
  },
  {
    id: 'postsynaptic-clearance',
    num: 8,
    start: 0.875,
    end: 1.0,
    previewAt: 0.915,
    scale: 'synapse',
    section: '12.5',
    title: 'Postsynaptic Receptor Activation & Signal Reset',
    shortTitle: 'Receptors & clearance',
    summary: 'Neurotransmitter binds external sites on ligand-gated channels to shift postsynaptic voltage, then diffuses or is cleared by reuptake and enzymes.',
    mechanism: 'Transmitter molecules cross the cleft and bind the outer extracellular domains of ionotropic receptors (without entering the postsynaptic cell), twisting open their central ion pores to admit Na⁺ (EPSP) or Cl⁻ (IPSP). Reuptake transporters, cleft degradative enzymes, and diffusion quickly terminate the signal.',
    ions: 'External ligand binding opens pore → Na⁺/Cl⁻ influx → reuptake & cleavage',
    camera: { pos: [0.08, 0.02, 2.55], target: [0.0, -0.10, 0.0] },
    focusParts: ['Ligand_gated_receptor_0', 'Ligand_gated_receptor_1', 'Ligand_gated_receptor_2', 'Postsynaptic_membrane', 'Postsynaptic_density', 'Presynaptic_reuptake_transporters', 'Cleft_enzymes'],
    pinParts: ['Ligand_gated_receptor_1', 'Postsynaptic_density', 'Postsynaptic_membrane', 'Presynaptic_reuptake_transporters', 'Cleft_enzymes']
  }
];

export const STUDIO_PARTS = {
  // Scene 1: neuron-studio-cell.glb
  Cell_body_Soma: { title: 'Cell body (Soma)', role: 'organelle', section: '12.2', detail: 'Metabolic hub housing the nucleus and organelles. Integrates incoming dendritic graded potentials across its membrane.' },
  Nucleus: { title: 'Nucleus', role: 'organelle', section: '12.2', detail: 'Contains chromosomal DNA and directs synthesis of ion channels, enzymes, and neuropeptides.' },
  Nucleolus: { title: 'Nucleolus', role: 'organelle', section: '12.2', detail: 'Assembles ribosomal RNA subunits that power high protein synthesis in the soma.' },
  Nissl_bodies: { title: 'Nissl bodies (Rough ER)', role: 'organelle', section: '12.2', detail: 'Stacked rough endoplasmic reticulum and polyribosomes producing membrane proteins; absent from the axon hillock.' },
  Golgi_apparatus: { title: 'Golgi apparatus', role: 'organelle', section: '12.2', detail: 'Modifies and packages neurotransmitter enzymes and vesicle membrane proteins for fast axonal transport.' },
  Mitochondria: { title: 'Mitochondria', role: 'organelle', section: '12.2', detail: 'Generate ATP required by Na⁺/K⁺ ATPase pumps, axonal motors, and synaptic vesicle recycling.' },
  Cytoskeleton_microtubules: { title: 'Microtubule cytoskeleton', role: 'organelle', section: '12.2', detail: 'Polarized tracks along which kinesin and dynein motors haul organelles and synaptic vesicles down the axon.' },
  Dendrites: { title: 'Dendrites & spines', role: 'structure', section: '12.2', detail: 'Branched receptive processes studded with spines that receive synaptic inputs and conduct decremental graded potentials.' },
  Upstream_presynaptic_inputs: { title: 'Upstream presynaptic terminals', role: 'synapse', section: '12.5', detail: 'Axon boutons from neighboring neurons releasing excitatory (glutamate) or inhibitory (GABA) neurotransmitters.' },
  Axon_hillock: { title: 'Axon hillock', role: 'structure', section: '12.2', detail: 'Tapered cone where the soma transitions into the axon and graded inputs funnel toward the trigger zone.' },
  Axon_initial_segment: { title: 'Axon initial segment (AIS)', role: 'membrane', section: '12.4', detail: 'Unmyelinated trigger zone with the lowest threshold (−55 mV) where action potentials initiate.' },
  Initial_segment_Na_channels: { title: 'AIS Nav channel cluster', role: 'channel', section: '12.4', detail: 'High-density voltage-gated Na⁺ channels concentrated in the AIS to ignite the all-or-none spike.' },
  Axon_axolemma: { title: 'Axon (Axolemma)', role: 'membrane', section: '12.4', detail: 'Excitable plasma membrane conducting action potentials from the AIS to the terminal boutons.' },
  Myelin_sheath: { title: 'Myelin sheath (Lamellae)', role: 'glia', section: '12.2', detail: 'Concentric lipid-rich membrane layers insulating internodes to speed passive current spread and prevent leakage.' },
  Schwann_cells: { title: 'Schwann cells & nuclei', role: 'glia', section: '12.2', detail: 'PNS glial cells—each wraps a single internode segment (whereas CNS oligodendrocytes wrap multiple axons).' },
  Nodes_of_Ranvier: { title: 'Nodes of Ranvier', role: 'membrane', section: '12.4', detail: 'Exposed axonal gaps between myelin internodes where action potentials regenerate during saltatory conduction.' },
  Nodal_ion_channels: { title: 'Nodal Nav / Kv channels', role: 'channel', section: '12.4', detail: 'Dense voltage-gated Na⁺ and K⁺ channel clusters renewing the full +30 mV spike at every node.' },
  Axon_terminals: { title: 'Axon terminals (Boutons)', role: 'synapse', section: '12.5', detail: 'Distal telodendria swelling into synaptic boutons that convert electrical spikes into chemical release.' },
  Terminal_vesicles: { title: 'Terminal synaptic vesicles', role: 'synapse', section: '12.5', detail: 'Membrane-bound sacs storing concentrated neurotransmitter molecules ready for Ca²⁺-triggered exocytosis.' },

  // Scene 2: neuron-studio-membrane.glb
  Phospholipid_bilayer_heads: { title: 'Phospholipid bilayer', role: 'membrane', section: '12.4', detail: 'Amphipathic lipid barrier separating extracellular Na⁺-rich fluid from intracellular K⁺-rich cytosol, acting as an electrical capacitor.' },
  Phospholipid_bilayer_tails: { title: 'Hydrophobic lipid core', role: 'membrane', section: '12.4', detail: 'Nonpolar fatty-acid tails block free ion diffusion, forcing ions to cross only through specific protein channels.' },
  Na_K_ATPase_pump: { title: 'Na⁺/K⁺ ATPase pump', role: 'channel', section: '12.4', detail: 'Active electrogenic transporter pumping 3 Na⁺ out and 2 K⁺ in per ATP hydrolyzed to sustain resting gradients.' },
  NaK_pump_rocker: { title: 'Pump E1/E2 transport cradle', role: 'channel', section: '12.4', detail: 'Conformational core alternating between cytoplasmic (3 Na⁺) and extracellular (2 K⁺) access states.' },
  ATP_binding_site: { title: 'ATP hydrolysis site', role: 'organelle', section: '12.4', detail: 'Phosphorylation by ATP powers uphill ion transport against resting concentration gradients.' },
  K_leak_channel: { title: 'K⁺ leak channel', role: 'channel', section: '12.4', detail: 'Nongated K⁺-selective pore continuously open at rest, pulling resting Vm close to K⁺ equilibrium (−70 mV).' },
  Voltage_gated_Na_channel: { title: 'Voltage-gated Na⁺ channel (Nav)', role: 'channel', section: '12.4', detail: 'Voltage-sensing S4 paddles trigger rapid channel opening at −55 mV to drive the action potential upstroke.' },
  Nav_activation_gate_L: { title: 'Nav activation gate (m-gate)', role: 'channel', section: '12.4', detail: 'Voltage-driven pore gate that opens briskly at threshold (−55 mV) to admit Na⁺.' },
  Nav_activation_gate_R: { title: 'Nav activation gate (m-gate)', role: 'channel', section: '12.4', detail: 'Paired activation leaflet that swings outward to widen the Na⁺ selectivity pore.' },
  Nav_inactivation_gate: { title: 'Nav inactivation gate (h-gate)', role: 'channel', section: '12.4', detail: 'Intracellular ball-and-chain peptide that plugs the pore at +30 mV, creating the absolute refractory period.' },
  Voltage_gated_K_channel: { title: 'Voltage-gated K⁺ channel (Kv)', role: 'channel', section: '12.4', detail: 'Delayed-rectifier K⁺ channel opening near peak depolarization to repolarize the axon.' },
  Kv_activation_gate_L: { title: 'Kv activation gate', role: 'channel', section: '12.4', detail: 'Slow-opening and slow-closing intracellular gate producing repolarization and afterhyperpolarization.' },
  Kv_activation_gate_R: { title: 'Kv activation gate', role: 'channel', section: '12.4', detail: 'Paired delayed-rectifier gate contributing to the relative refractory undershoot.' },

  // Scene 3: neuron-studio-synapse.glb
  Presynaptic_terminal: { title: 'Presynaptic terminal', role: 'synapse', section: '12.5', detail: 'Sending axon bouton whose active zone coordinates voltage-gated Ca²⁺ entry and vesicle fusion.' },
  Presynaptic_mitochondrion: { title: 'Terminal mitochondrion', role: 'organelle', section: '12.5', detail: 'Supplies ATP for neurotransmitter packaging, vesicle priming, and reuptake transporters.' },
  Presynaptic_microtubule: { title: 'Microtubule rail', role: 'organelle', section: '12.5', detail: 'Delivers newly synthesized synaptic vesicle precursors down the axon to the bouton.' },
  Voltage_gated_Ca_channels: { title: 'Voltage-gated Ca²⁺ channels', role: 'channel', section: '12.5', detail: 'Depolarization opens these active-zone pores, admitting extracellular Ca²⁺ to trigger exocytosis.' },
  Cav_gate_0: { title: 'Ca²⁺ channel gate', role: 'channel', section: '12.5', detail: 'Voltage-gated pore gate regulating Ca²⁺ entry into the presynaptic active zone.' },
  Cav_gate_1: { title: 'Ca²⁺ channel gate', role: 'channel', section: '12.5', detail: 'Voltage-gated pore gate regulating Ca²⁺ entry into the presynaptic active zone.' },
  Reserve_synaptic_vesicles: { title: 'Reserve synaptic vesicles', role: 'synapse', section: '12.5', detail: 'Pool of vesicles tethered near the active zone ready to replenish docked release sites.' },
  Fusing_synaptic_vesicle: { title: 'Fusing synaptic vesicle', role: 'synapse', section: '12.5', detail: 'Ca²⁺-activated vesicle merging with the presynaptic membrane into an omega pore to release transmitter.' },
  SNARE_complexes: { title: 'SNARE protein complexes', role: 'synapse', section: '12.5', detail: 'Zippering helical proteins (synaptobrevin, syntaxin, SNAP-25) that force vesicle and terminal bilayers to fuse.' },
  Presynaptic_reuptake_transporters: { title: 'Reuptake transporters', role: 'channel', section: '12.5', detail: 'Clear neurotransmitter back into the presynaptic terminal to terminate the synaptic signal and recycle transmitter.' },
  Cleft_enzymes: { title: 'Cleft degradative enzymes', role: 'synapse', section: '12.5', detail: 'Extracellular enzymes (such as acetylcholinesterase) that rapidly break down unbound neurotransmitter.' },
  Postsynaptic_membrane: { title: 'Postsynaptic membrane', role: 'membrane', section: '12.5', detail: 'Dendritic spine receiving membrane bearing receptors and ion channels that generate an EPSP or IPSP.' },
  Postsynaptic_density: { title: 'Postsynaptic density (PSD)', role: 'organelle', section: '12.5', detail: 'Protein scaffold anchoring neurotransmitter receptors directly opposite the presynaptic active zone.' },
  Ligand_gated_receptor_0: { title: 'Ligand-gated ionotropic receptor', role: 'channel', section: '12.5', detail: 'External ligand binding twists open the central ion pore without transmitter entering the receiving cell.' },
  Ligand_gated_receptor_1: { title: 'Ligand-gated ionotropic receptor', role: 'channel', section: '12.5', detail: 'External ligand binding opens the pore, admitting Na⁺ (excitatory EPSP) or Cl⁻ (inhibitory IPSP).' },
  Ligand_gated_receptor_2: { title: 'Ligand-gated ionotropic receptor', role: 'channel', section: '12.5', detail: 'Ionotropic receptor complex whose conductance state sets the postsynaptic membrane potential shift.' }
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
 * Deterministic physiological curves synchronized to normalized timeline t in [0, 1].
 * Voltage values (mV) map linearly across [-85, +35] for oscilloscope accuracy.
 */
export function sampleElectrophysiology(t, condition = 'normal') {
  const u = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  const stageIdx = stageIndexAt(u);
  const stage = STUDIO_STAGES[stageIdx];
  const local = (u - stage.start) / (stage.end - stage.start);

  // Baseline membrane potential & conductance fractions in [0, 1]
  let vm = -70;
  let gNa = 0.02;
  let gK = 0.08;
  let gCa = 0.0;
  let mGate = 0.0;
  let hGate = 0.0; // 0 = open/unblocked, 1 = plugged/inactivated
  let nGate = 0.0;
  let pumpCycle = (u * 12) % 1;
  let vesicleFusion = 0.0;
  let receptorOpen = 0.0;
  let aisVoltage = -70;
  let nodeVoltages = [-70, -70, -70];
  let terminalVoltage = -70;

  if (condition === 'inhibitory') {
    const ipsp = -6.5 * (smoothstep(0.14, 0.24, u) * (1 - smoothstep(0.38, 0.65, u)));
    vm = -70 + ipsp;
    aisVoltage = vm;
    receptorOpen = 0.65 * smoothstep(0.86, 0.92, u) * (1 - smoothstep(0.95, 1.0, u));
    return {
      u, stageIdx, stage, local, vm, aisVoltage, nodeVoltages, terminalVoltage,
      gNa: 0.01, gK: 0.14, gCa: 0.0, mGate: 0.0, hGate: 0.0, nGate: 0.05,
      pumpCycle, vesicleFusion: 0, receptorOpen, firesSpike: false, reachesNode2: false
    };
  }

  if (condition === 'subthreshold') {
    const epsp = 9.0 * gauss(u, 0.30, 0.075);
    vm = -70 + epsp;
    aisVoltage = vm;
    gNa = 0.05 * gauss(u, 0.30, 0.06);
    mGate = 0.18 * gauss(u, 0.30, 0.06);
    return {
      u, stageIdx, stage, local, vm, aisVoltage, nodeVoltages, terminalVoltage,
      gNa, gK: 0.08, gCa: 0.0, mGate, hGate: 0.0, nGate: 0.0,
      pumpCycle, vesicleFusion: 0, receptorOpen: 0, firesSpike: false, reachesNode2: false
    };
  }

  // Normal or Demyelinated: AIS reaches threshold (-55 mV) and fires +30 mV spike
  const dendRise = 15 * smoothstep(0.14, 0.33, u);
  const upstroke = 85 * smoothstep(0.35, 0.455, u);
  const repolarize = -110 * smoothstep(0.465, 0.575, u);
  const recovery = 10 * smoothstep(0.585, 0.68, u);

  if (u < 0.66) {
    vm = -70 + dendRise + upstroke + repolarize + recovery;
  } else {
    // Downstream axonal spike trace during Stage 6 (Saltatory conduction) or terminal
    const nodeSpike = condition === 'demyelinated'
      ? 100 * gauss(u, 0.655, 0.016) + 12 * gauss(u, 0.695, 0.020) // Node 1 fires, Node 2 fails below threshold (-58 mV)!
      : 100 * gauss(u, 0.655, 0.015) + 100 * gauss(u, 0.695, 0.015) + 100 * gauss(u, 0.735, 0.015) + 92 * gauss(u, 0.775, 0.018);
    const afterDip = -10 * gauss(u, 0.68, 0.018) - (condition === 'demyelinated' ? 0 : 10 * gauss(u, 0.72, 0.018));
    vm = -70 + nodeSpike + afterDip;
  }

  // Conductances & Gate kinematics around Stage 4–5 Action Potential
  gNa = Math.min(1, 0.02 + 0.98 * gauss(u, 0.435, 0.032) + (u > 0.62 ? 0.55 * gauss(u, 0.655, 0.014) : 0));
  gK = Math.min(1, 0.08 + 0.90 * gauss(u, 0.525, 0.042));
  mGate = smoothstep(0.355, 0.415, u) * (1 - smoothstep(0.51, 0.56, u));
  hGate = smoothstep(0.455, 0.495, u) * (1 - smoothstep(0.585, 0.635, u));
  nGate = smoothstep(0.465, 0.525, u) * (1 - smoothstep(0.59, 0.67, u));

  aisVoltage = -70 + 100 * gauss(u, 0.36, 0.045);
  nodeVoltages = [
    -70 + 100 * gauss(u, 0.65, 0.022),
    condition === 'demyelinated' ? -70 + 12 * gauss(u, 0.69, 0.025) : -70 + 100 * gauss(u, 0.695, 0.022),
    condition === 'demyelinated' ? -70 : -70 + 100 * gauss(u, 0.735, 0.022)
  ];

  const reachesTerminal = condition === 'normal';
  terminalVoltage = reachesTerminal ? -70 + 96 * gauss(u, 0.775, 0.03) : -70;
  gCa = reachesTerminal ? smoothstep(0.76, 0.795, u) * (1 - smoothstep(0.84, 0.89, u)) : 0;
  vesicleFusion = reachesTerminal ? smoothstep(0.805, 0.855, u) * (1 - smoothstep(0.955, 0.995, u) * 0.7) : 0;
  receptorOpen = reachesTerminal ? smoothstep(0.875, 0.915, u) * (1 - smoothstep(0.96, 1.0, u)) : 0;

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
    reachesNode2: condition === 'normal'
  };
}
