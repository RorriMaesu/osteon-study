// Registry of all major human neuron structural & functional types for 3D Neuron Studio.
// Each entry pairs an anatomically distinct Blender 4.5 GLB with its companion glia,
// tailored conduction shader mode, and biophysically accurate voltage waveform.

const clamp01 = x => Math.max(0, Math.min(1, x));
const gauss = (x, mu, sig) => Math.exp(-0.5 * ((x - mu) / sig) ** 2);

export const NEURON_TYPE_PARTS = {
  // Pseudounipolar DRG
  Sensory_receptor_ending: {
    title: 'Cutaneous sensory receptor ending',
    role: 'synapse',
    section: '12.3',
    detail: 'Mechanosensitive or free nerve ending in skin/tissue where physical stimulus energy is transduced into a graded generator potential.'
  },
  Distal_trigger_zone: {
    title: 'Distal trigger zone',
    role: 'channel',
    section: '12.3',
    detail: 'Dense voltage-gated Na⁺ channel zone immediately adjacent to the sensory ending—the true spike initiation site far from the DRG soma.'
  },
  Peripheral_process: {
    title: 'Peripheral axonal process',
    role: 'structure',
    section: '12.2',
    detail: 'Myelinated PNS afferent branch conducting action potentials from the peripheral sensory ending toward the dorsal root ganglion.'
  },
  T_junction_stem: {
    title: 'T-junction single stem',
    role: 'structure',
    section: '12.2',
    detail: 'Single fused process leaving the DRG soma and splitting into peripheral and central branches; incoming spikes sprint straight past the T-junction.'
  },
  Central_process: {
    title: 'Central axonal process',
    role: 'structure',
    section: '12.2',
    detail: 'Continuation of the single sensory axon entering the spinal dorsal root to synapse inside the CNS dorsal horn.'
  },
  Satellite_glial_cells: {
    title: 'Satellite glial cells',
    role: 'glia',
    section: '12.2',
    detail: 'Flattened PNS glial cells forming a supportive, ion-buffering capsule around sensory neuron somas in dorsal root and cranial ganglia.'
  },

  // Bipolar
  Receptive_dendrite: {
    title: 'Single receptive dendrite',
    role: 'structure',
    section: '12.2',
    detail: 'Single polar receptive shaft ending in a sensory tuft or dendritic knob (retinal photoreceptor contact or olfactory cilia).'
  },
  Bipolar_axon: {
    title: 'Single unmyelinated output axon',
    role: 'structure',
    section: '12.2',
    detail: 'Opposite-pole output process carrying graded potentials (retinal bipolar cells) or action potentials (olfactory/spiral ganglion cells).'
  },
  Supporting_glial_sheath: {
    title: 'Supporting glial cells (Müller / sustentacular)',
    role: 'glia',
    section: '14.1',
    detail: 'Columnar or radial glial cells providing metabolic, structural, and K⁺ buffering support around special sensory neurons.'
  },

  // Anaxonic
  Anaxonic_neurites: {
    title: 'Symmetric dendrite-like neurites',
    role: 'structure',
    section: '12.2',
    detail: 'Multiple radiating, morphologically indistinguishable processes with no axon hillock or true axon—classic hallmark of anaxonic neurons.'
  },
  Dendrodendritic_boutons: {
    title: 'Reciprocal dendrodendritic boutons',
    role: 'synapse',
    section: '12.5',
    detail: 'Local varicose release/reception sites allowing anaxonic neurons (such as retinal amacrine cells) to mediate lateral inhibition via graded potentials.'
  },

  // Cortical Pyramidal
  Apical_dendrite: {
    title: 'Apical dendrite & Layer I tuft',
    role: 'structure',
    section: '13.2',
    detail: 'Tall vertical spine-studded shaft rising from the apex of the pyramidal soma to superficial cortical Layer I; supports dendritic Ca²⁺ plateaus.'
  },
  Basal_dendrites: {
    title: 'Basal dendritic skirt',
    role: 'structure',
    section: '13.2',
    detail: 'Radiating dendritic branches emerging from the base of the pyramidal soma to collect local cortical synaptic input.'
  },
  Oligodendrocyte: {
    title: 'Oligodendrocyte (CNS myelinating glia)',
    role: 'glia',
    section: '12.2',
    detail: 'Single CNS glial cell extending multiple cytoplasmic arms to wrap myelin internodes on several neighboring axons simultaneously.'
  },

  // Cerebellar Purkinje
  Planar_dendritic_arbor: {
    title: 'Flat 2D-planar dendritic arbor',
    role: 'structure',
    section: '13.2',
    detail: 'Spectacular coral-like dendritic tree flattened into a single thin plane (rotate 90° to view!), integrating up to 200,000 excitatory synapses.'
  },
  Parallel_fibers: {
    title: 'Parallel fibers (granule axons)',
    role: 'synapse',
    section: '13.2',
    detail: 'Cerebellar granule cell axons running orthogonally through the flat Purkinje fan like telephone wires, driving tonic Simple Spikes.'
  },
  Climbing_fiber: {
    title: 'Climbing fiber (inferior olive)',
    role: 'synapse',
    section: '13.2',
    detail: 'Single powerful olivary axon twining up the Purkinje soma neck and primary trunks; one impulse triggers a massive Ca²⁺ Complex Spike.'
  },

  // Local Interneuron
  Unmyelinated_axon: {
    title: 'Unmyelinated axon (continuous conduction)',
    role: 'structure',
    section: '12.4',
    detail: 'Exposed axolemma lacking myelin sheaths; action potentials propagate continuously segment-by-segment without saltatory leaps.'
  },
  Basket_terminals: {
    title: 'Pericellular basket terminals',
    role: 'synapse',
    section: '12.3',
    detail: 'Dense cage of GABAergic or glycinergic boutons enveloping a target neuron’s soma to exert potent local somatic inhibition.'
  },
  Target_neuron_ghost: {
    title: 'Postsynaptic target neuron',
    role: 'structure',
    section: '12.3',
    detail: 'Translucent neighboring motor or projection neuron soma receiving rapid inhibitory shunting from the interneuron’s basket terminals.'
  },

  // Autonomic Postganglionic
  Remak_Schwann_cell: {
    title: 'Non-myelinating Remak Schwann cell',
    role: 'glia',
    section: '12.2',
    detail: 'PNS Schwann cell cradling multiple thin unmyelinated C-fiber axons inside longitudinal cytoplasmic troughs without spiral compact myelin.'
  },
  En_passant_varicosities: {
    title: 'En passant axonal varicosities',
    role: 'synapse',
    section: '15.1',
    detail: 'Beaded “string-of-pearls” swellings along an autonomic postganglionic axon that release norepinephrine or acetylcholine diffusely over target tissue.'
  },
  Smooth_muscle_effector: {
    title: 'Visceral smooth muscle effector',
    role: 'structure',
    section: '15.1',
    detail: 'Fusiform smooth muscle cells receiving diffuse autonomic transmitter from passing axonal varicosities rather than a discrete motor end-plate.'
  },
  Cytoplasm_gel: {
    title: 'Cytoplasm (cytosol gel)',
    role: 'organelle',
    section: '12.2',
    detail: 'Aqueous potassium-rich intracellular matrix suspending Nissl rough ER, mitochondria, Golgi cisternae, and cytoskeletal tracks.'
  },
  Neighboring_CNS_axon: {
    title: 'Neighboring CNS axon (shared oligodendrocyte)',
    role: 'structure',
    section: '12.2',
    detail: 'Separate adjacent CNS axon insulated by another cytoplasmic arm of the same oligodendrocyte—demonstrating multi-axon CNS myelination.'
  }
};

export const CONDUCTION_RACE_SPECS = [
  { id: 'multipolar', label: 'α-Motor (Aα Myelinated)', speedMs: 100, color: '#ffc85c', note: '100 m/s · Thick myelin, 15 µm' },
  { id: 'pseudounipolar', label: 'DRG Touch (Aβ Myelinated)', speedMs: 60, color: '#f5b864', note: '60 m/s · T-junction bypass' },
  { id: 'pyramidal', label: 'Pyramidal (CNS Oligo)', speedMs: 55, color: '#f0a65c', note: '55 m/s · Corticospinal tract' },
  { id: 'purkinje', label: 'Purkinje (CNS Myelinated)', speedMs: 30, color: '#a8b8ff', note: '30 m/s · Cerebellar output' },
  { id: 'interneuron', label: 'Basket Interneuron (Unmyel.)', speedMs: 2.0, color: '#7fa4ff', note: '2.0 m/s · Continuous local' },
  { id: 'autonomic', label: 'Autonomic C-Fiber (Remak)', speedMs: 0.8, color: '#ff9066', note: '0.8 m/s · Unmyelinated C-fiber' },
  { id: 'bipolar', label: 'Retinal Bipolar (Graded)', speedMs: 0, graded: true, color: '#4de3d2', note: 'Electrotonic · Analog (no AP)' }
];

export const NEURON_TYPES = [
  {
    id: 'multipolar',
    name: 'Multipolar · Spinal α-Motor Neuron',
    shortName: 'α-Motor (Multipolar)',
    structuralClass: 'Multipolar',
    functionalClass: 'Somatic efferent (motor)',
    processes: '1 long axon + many branched dendrites',
    triggerZone: 'Axon initial segment (AIS)',
    signalType: 'Saltatory action potentials (myelinated)',
    conductionSpeed: '70–120 m/s (Type Aα)',
    glia: 'Myelinating Schwann cells (PNS)',
    locations: 'Spinal ventral horn → skeletal muscle NMJ',
    section: '12.2',
    asset: 'assets/ap2-neuro/neuron-studio-cell.glb',
    shaderMode: 'saltatory',
    usesFullStudioStory: true,
    camera: [-0.35, 0.55, 7.65],
    target: [-0.45, 0.0, 0.0],
    summary: 'Flagship multi-scale multipolar motor neuron with full 8-stage story, cryo-EM channels, chemical synapse, live Hodgkin–Huxley ODE lab, and pharmacology.'
  },
  {
    id: 'pseudounipolar',
    name: 'Pseudounipolar · DRG Somatosensory Neuron',
    shortName: 'DRG Sensory (Pseudounipolar)',
    structuralClass: 'Pseudounipolar',
    functionalClass: 'Somatic afferent (sensory)',
    processes: '1 fused T-stem → peripheral + central branches',
    triggerZone: 'Distal peripheral ending (far from soma!)',
    signalType: 'Saltatory AP bypassing the soma at T-junction',
    conductionSpeed: '35–75 m/s (Type Aβ touch)',
    glia: 'Satellite cells (soma) + Schwann cells (axon)',
    locations: 'Dorsal root ganglia (DRG) & cranial sensory ganglia',
    section: '12.2',
    asset: 'assets/ap2-neuro/neuron-type-pseudounipolar.glb',
    shaderMode: 'bypass_t_junction',
    camera: [0.0, 0.45, 7.55],
    target: [0.0, 0.22, 0.0],
    pinParts: ['Sensory_receptor_ending', 'Distal_trigger_zone', 'T_junction_stem', 'Satellite_glial_cells', 'Myelin_sheath', 'Axon_terminals'],
    summary: 'A single stem emerges from the ganglion soma and bifurcates into peripheral and central branches. Action potentials originate at the distal receptor and sprint straight past the T-junction into the spinal cord, bypassing the cell body.',
    stages: [
      { id: 'transduction', num: 1, title: 'Peripheral Mechanotransduction', shortTitle: 'Receptor Transduction', start: 0.0, end: 0.25, previewAt: 0.12, probeSite: 'Cutaneous Receptor', ions: 'Mechanical stretch → Na⁺/Ca²⁺ generator potential', summary: 'Physical pressure deforms the lamellar cutaneous ending, opening stretch-gated cation channels to produce a local graded generator potential.', focusParts: ['Sensory_receptor_ending'] },
      { id: 'distal-spike', num: 2, title: 'Spike Initiation at Distal Trigger Zone', shortTitle: 'Distal Trigger Zone', start: 0.25, end: 0.50, previewAt: 0.36, probeSite: 'Distal Trigger Zone', ions: 'Threshold (−55 mV) → explosive Nav influx far from soma', summary: 'Unlike multipolar neurons, threshold is reached right beside the skin receptor—centimeters or a meter away from the dorsal root ganglion soma.', focusParts: ['Distal_trigger_zone', 'Peripheral_process'] },
      { id: 't-bypass', num: 3, title: 'T-Junction Soma Bypass (Saltatory)', shortTitle: 'T-Junction Bypass', start: 0.50, end: 0.78, previewAt: 0.62, probeSite: 'T-Junction Node', ions: 'AP sprints straight across T-junction (soma sits off-route)', summary: 'The action potential regenerates at the T-junction node and rockets directly into the central branch while only faint passive current rises toward the satellite-wrapped soma.', focusParts: ['T_junction_stem', 'Satellite_glial_cells', 'Nodes_of_Ranvier'] },
      { id: 'central-synapse', num: 4, title: 'Central Dorsal-Horn Delivery', shortTitle: 'CNS Dorsal Horn', start: 0.78, end: 1.0, previewAt: 0.89, probeSite: 'Central Terminals', ions: 'Ca²⁺ influx → glutamate release into spinal cord', summary: 'The afferent impulse enters the spinal cord via the dorsal root and excites spinal interneurons and ascending sensory pathways.', focusParts: ['Central_process', 'Axon_terminals'] }
    ]
  },
  {
    id: 'bipolar',
    name: 'Bipolar · Retinal & Olfactory Neuron',
    shortName: 'Retinal / Olfactory (Bipolar)',
    structuralClass: 'Bipolar',
    functionalClass: 'Special sensory relay',
    processes: '2 opposite processes (1 dendrite, 1 axon)',
    triggerZone: 'None in retina (graded) · Axon base in olfaction',
    signalType: 'Graded analog potentials (retina) or slow spikes (olfaction)',
    conductionSpeed: 'Electrotonic graded / 0.5–2 m/s unmyelinated',
    glia: 'Müller glia (retina) / Sustentacular cells (olfactory)',
    locations: 'Retina, olfactory epithelium, inner-ear spiral & vestibular ganglia',
    section: '12.2',
    asset: 'assets/ap2-neuro/neuron-type-bipolar.glb',
    shaderMode: 'graded_decay',
    subModes: [
      { id: 'retinal-graded', label: 'Retinal Bipolar (Graded Analog — No Spike)', shaderMode: 'graded_decay' },
      { id: 'olfactory-spiking', label: 'Olfactory Receptor (Unmyelinated Spike)', shaderMode: 'continuous' }
    ],
    camera: [0.0, 0.35, 6.75],
    target: [0.0, 0.0, 0.0],
    pinParts: ['Receptive_dendrite', 'Cell_body_Soma', 'Supporting_glial_sheath', 'Bipolar_axon', 'Axon_terminals'],
    summary: 'A fusiform soma sits directly between one receptive pole and one output pole. Retinal bipolar cells signal continuously via smooth graded potentials without ever firing action potentials, whereas olfactory bipolar neurons fire slow unmyelinated spikes.',
    stages: [
      { id: 'pole-input', num: 1, title: 'Receptive Pole Activation', shortTitle: 'Receptive Pole', start: 0.0, end: 0.28, previewAt: 0.14, probeSite: 'Receptive Dendrite', ions: 'Photoreceptor glutamate change or odorant cAMP → cation flux', summary: 'Sensory input enters exclusively through the single apical receptive dendrite and sensory cilia/tuft.', focusParts: ['Receptive_dendrite'] },
      { id: 'soma-pass', num: 2, title: 'Conduction Across the Fusiform Soma', shortTitle: 'Fusiform Soma', start: 0.28, end: 0.56, previewAt: 0.42, probeSite: 'Bipolar Soma', ions: 'Electrotonic spread directly through central cell body', summary: 'Because the soma sits directly inline between the two poles, current sweeps smoothly across the cell body nestled between supporting glial cells.', focusParts: ['Cell_body_Soma', 'Supporting_glial_sheath'] },
      { id: 'output-shaft', num: 3, title: 'Unmyelinated Output Process', shortTitle: 'Output Process', start: 0.56, end: 0.80, previewAt: 0.68, probeSite: 'Bipolar Axon', ions: 'Graded modulation (retina) or continuous AP (olfactory)', summary: 'Toggle between Retinal Graded mode (smooth analog voltage shift, zero spikes) and Olfactory Spiking mode (propagating unmyelinated spike).', focusParts: ['Bipolar_axon'] },
      { id: 'ribbon-release', num: 4, title: 'Tonic / Synaptic Output Delivery', shortTitle: 'Output Terminals', start: 0.80, end: 1.0, previewAt: 0.90, probeSite: 'Output Terminals', ions: 'Proportional Ca²⁺ entry → graded or phasic glutamate release', summary: 'Output terminals modulate retinal ganglion cells or olfactory bulb mitral cells in proportion to stimulus intensity.', focusParts: ['Axon_terminals'] }
    ]
  },
  {
    id: 'anaxonic',
    name: 'Anaxonic · Retinal Amacrine Cell',
    shortName: 'Amacrine (Anaxonic)',
    structuralClass: 'Anaxonic',
    functionalClass: 'Local graded modulator / interneuron',
    processes: 'Many symmetric neurites (NO identifiable axon)',
    triggerZone: 'None (purely local graded electrotonic spread)',
    signalType: 'Bidirectional passive cable-decay potentials (no AP)',
    conductionSpeed: 'Passive electrotonic spread (short-range µm)',
    glia: 'Perisynaptic Müller / astrocytic processes',
    locations: 'Retina (amacrine cells), olfactory bulb (granule cells), CNS',
    section: '12.2',
    asset: 'assets/ap2-neuro/neuron-type-anaxonic.glb',
    shaderMode: 'graded_decay',
    camera: [0.0, 0.28, 6.10],
    target: [0.0, 0.0, 0.0],
    pinParts: ['Anaxonic_neurites', 'Cell_body_Soma', 'Dendrodendritic_boutons', 'Supporting_glial_sheath'],
    summary: 'Anaxonic neurons have no recognizable axon and do not generate classical action potentials. Instead, local graded potentials decrement exponentially across symmetric neurites to drive reciprocal dendrodendritic modulation.',
    stages: [
      { id: 'local-input', num: 1, title: 'Local Neurite Depolarization', shortTitle: 'Local Input', start: 0.0, end: 0.28, previewAt: 0.14, probeSite: 'Excited Neurite Tip', ions: 'Local excitatory synapse → graded depolarization (−54 mV)', summary: 'Input arrives on one peripheral neurite, creating a localized graded potential with no axon hillock or threshold spike.', focusParts: ['Anaxonic_neurites'] },
      { id: 'cable-decay', num: 2, title: 'Exponential Passive Cable Spread', shortTitle: 'Cable Decay (λ)', start: 0.28, end: 0.56, previewAt: 0.42, probeSite: 'Anaxonic Soma', ions: 'Passive current attenuates exponentially: V(x) = V₀ e^(−x/λ)', summary: 'Without regenerative Nav amplification, voltage amplitude visibly fades as current spreads across the central soma.', focusParts: ['Cell_body_Soma', 'Anaxonic_neurites'] },
      { id: 'radial-mod', num: 3, title: 'Bidirectional Dendrodendritic Spread', shortTitle: 'Bidirectional Spread', start: 0.56, end: 0.80, previewAt: 0.68, probeSite: 'Sibling Neurites', ions: 'Every neurite serves as BOTH input and local output', summary: 'Because neurites lack axonal polarity, graded current radiates out into neighboring branches to sharpen visual contrast and lateral inhibition.', focusParts: ['Dendrodendritic_boutons'] },
      { id: 'lateral-inhib', num: 4, title: 'Local Inhibitory Feedback', shortTitle: 'Lateral Inhibition', start: 0.80, end: 1.0, previewAt: 0.90, probeSite: 'Reciprocal Bouton', ions: 'Graded GABA/glycine release onto neighboring retinal bipolar cells', summary: 'Reciprocal boutons release inhibitory transmitter proportionally to local depolarization, then smoothly relax back to rest.', focusParts: ['Dendrodendritic_boutons', 'Supporting_glial_sheath'] }
    ]
  },
  {
    id: 'pyramidal',
    name: 'Multipolar · Cortical Pyramidal Neuron (UMN)',
    shortName: 'Pyramidal (CNS Cortex)',
    structuralClass: 'Multipolar',
    functionalClass: 'CNS excitatory projection (Upper Motor Neuron)',
    processes: '1 tall apical dendrite + basal skirt + 1 long CNS axon',
    triggerZone: 'Basal axon initial segment (AIS) + apical Ca²⁺ zone',
    signalType: 'Apical Ca²⁺ plateau + fast CNS saltatory AP',
    conductionSpeed: '50–70 m/s (corticospinal tract)',
    glia: 'Oligodendrocyte (wraps MULTIPLE CNS axons!)',
    locations: 'Cerebral cortex (Layer V primary motor Betz cells) & hippocampus',
    section: '13.2',
    asset: 'assets/ap2-neuro/neuron-type-pyramidal.glb',
    shaderMode: 'complex_spike',
    camera: [0.40, 0.25, 8.35],
    target: [0.35, 0.12, 0.0],
    pinParts: ['Apical_dendrite', 'Basal_dendrites', 'Cell_body_Soma', 'Axon_initial_segment', 'Oligodendrocyte', 'Myelin_sheath'],
    summary: 'The flagship excitatory projection neuron of the cerebral cortex. Its triangular soma integrates top-down feedback at the Layer I apical tuft with local basal inputs, projecting down a CNS axon myelinated by a multi-arm oligodendrocyte.',
    stages: [
      { id: 'apical-plateau', num: 1, title: 'Layer I Apical Tuft & Ca²⁺ Plateau', shortTitle: 'Apical Tuft Input', start: 0.0, end: 0.28, previewAt: 0.14, probeSite: 'Apical Dendrite', ions: 'Top-down cortical glutamate → dendritic Ca²⁺ plateau potential', summary: 'Long-range cortical feedback arrives on dense spines across the tall apical tuft, boosting distant synaptic signals toward the soma.', focusParts: ['Apical_dendrite'] },
      { id: 'basal-sum', num: 2, title: 'Basal Skirt Convergence & AIS Threshold', shortTitle: 'Basal AIS Integration', start: 0.28, end: 0.54, previewAt: 0.42, probeSite: 'Basal AIS', ions: 'Apical + basal EPSPs sum at triangular base → Nav upstroke', summary: 'Combined apical and basal currents drive the basal axon initial segment across −55 mV to fire a corticospinal action potential.', focusParts: ['Basal_dendrites', 'Axon_initial_segment'] },
      { id: 'oligo-saltatory', num: 3, title: 'CNS Saltatory Conduction (Oligodendrocyte)', shortTitle: 'Oligodendrocyte Myelin', start: 0.54, end: 0.82, previewAt: 0.68, probeSite: 'CNS Node of Ranvier', ions: 'One oligodendrocyte insulates MULTIPLE CNS axons simultaneously', summary: 'Compare with PNS Schwann cells: this single oligodendrocyte sends separate arms to wrap two internodes here AND a neighboring CNS axon!', focusParts: ['Oligodendrocyte', 'Myelin_sheath', 'Nodes_of_Ranvier'] },
      { id: 'corticospinal', num: 4, title: 'Corticospinal Glutamatergic Output', shortTitle: 'Corticospinal Output', start: 0.82, end: 1.0, previewAt: 0.90, probeSite: 'Cortical Terminals', ions: 'Excitatory glutamate onto spinal lower motor neurons', summary: 'Voluntary motor commands descend into brainstem and spinal ventral horn motor pools.', focusParts: ['Axon_terminals'] }
    ]
  },
  {
    id: 'purkinje',
    name: 'Multipolar · Cerebellar Purkinje Neuron',
    shortName: 'Purkinje (Cerebellum)',
    structuralClass: 'Multipolar',
    functionalClass: 'CNS inhibitory projection (cerebellar output)',
    processes: 'Flat 2D-planar coral arbor + 1 GABAergic axon',
    triggerZone: 'Axon initial segment (+ dendritic Ca²⁺ Complex Spikes)',
    signalType: 'Tonic Simple Spikes & Climbing-Fiber Complex Spikes',
    conductionSpeed: '20–40 m/s (CNS myelinated)',
    glia: 'Oligodendrocyte + Bergmann radial glia',
    locations: 'Cerebellar cortex (sole output to deep cerebellar nuclei)',
    section: '13.2',
    asset: 'assets/ap2-neuro/neuron-type-purkinje.glb',
    shaderMode: 'complex_spike',
    subModes: [
      { id: 'complex-spike', label: 'Climbing Fiber Burst (Ca²⁺ Complex Spike)', shaderMode: 'complex_spike' },
      { id: 'simple-spike', label: 'Parallel Fibers (Tonic Simple Spikes)', shaderMode: 'saltatory' }
    ],
    camera: [0.15, 0.25, 7.65],
    target: [0.15, 0.05, 0.0],
    pinParts: ['Planar_dendritic_arbor', 'Parallel_fibers', 'Climbing_fiber', 'Cell_body_Soma', 'Axon_axolemma', 'Axon_terminals'],
    summary: 'Rotate this model 90° to see its astonishing razor-thin 2D planar coral arbor—pierced orthogonally by parallel fibers and wrapped by a climbing fiber. (Distinct from cardiac Purkinje fibers, which are specialized heart muscle cells!)',
    stages: [
      { id: 'parallel-grid', num: 1, title: 'Orthogonal Parallel-Fiber Trellis', shortTitle: 'Parallel Fibers', start: 0.0, end: 0.28, previewAt: 0.14, probeSite: 'Planar Dendrite Fan', ions: '100,000+ perpendicular granule axons modulate tonic firing', summary: 'Parallel fibers pierce straight through the flat Z=0 dendritic plane like telephone wires, supplying finely graded motor-context signals.', focusParts: ['Parallel_fibers', 'Planar_dendritic_arbor'] },
      { id: 'climbing-burst', num: 2, title: 'Climbing-Fiber Ca²⁺ Complex Spike', shortTitle: 'Complex Spike', start: 0.28, end: 0.56, previewAt: 0.42, probeSite: 'Primary Dendritic Trunk', ions: 'All-or-none dendritic Ca²⁺ burst + spikelet train (motor error signal)', summary: 'A single impulse from the twining inferior-olive climbing fiber triggers an explosive dendritic Ca²⁺ Complex Spike used for motor learning.', focusParts: ['Climbing_fiber', 'Planar_dendritic_arbor'] },
      { id: 'pear-soma', num: 3, title: 'Flask Soma & Inhibitory Axon Output', shortTitle: 'GABAergic Axon', start: 0.56, end: 0.82, previewAt: 0.68, probeSite: 'Purkinje Axon', ions: 'High-frequency spikes descend CNS-myelinated inhibitory axon', summary: 'Every Purkinje neuron is strictly inhibitory (GABAergic), sculpting the exact timing and smoothness of coordinated movement.', focusParts: ['Cell_body_Soma', 'Axon_axolemma', 'Myelin_sheath'] },
      { id: 'deep-nuclei', num: 4, title: 'Inhibition of Deep Cerebellar Nuclei', shortTitle: 'Deep Nuclear Target', start: 0.82, end: 1.0, previewAt: 0.90, probeSite: 'Purkinje Terminals', ions: 'GABA release onto deep cerebellar nuclei', summary: 'Purkinje terminals provide the sole output of the entire cerebellar cortex, fine-tuning posture, balance, and precision reach.', focusParts: ['Axon_terminals'] }
    ]
  },
  {
    id: 'interneuron',
    name: 'Multipolar · Local Basket Interneuron',
    shortName: 'Interneuron (Unmyelinated)',
    structuralClass: 'Multipolar',
    functionalClass: 'CNS local circuit integrator / inhibitor',
    processes: 'Short stellate dendrites + short unmyelinated basket axon',
    triggerZone: 'Axon initial segment (AIS)',
    signalType: 'Continuous unmyelinated action potential',
    conductionSpeed: '1–5 m/s (short-range local CNS)',
    glia: 'Protoplasmic Astrocyte (CNS)',
    locations: 'Spinal gray matter (withdrawal reflex) & cerebral/cerebellar cortex',
    section: '12.3',
    asset: 'assets/ap2-neuro/neuron-type-interneuron.glb',
    shaderMode: 'continuous',
    camera: [0.05, 0.35, 6.40],
    target: [0.05, 0.08, 0.0],
    pinParts: ['Dendrites', 'Cell_body_Soma', 'Unmyelinated_axon', 'Astrocytic_process', 'Basket_terminals', 'Target_neuron_ghost'],
    summary: 'Over 99% of human neurons are local CNS interneurons. Because its axon spans only micrometers to millimeters, it lacks myelin and conducts action potentials continuously down branching basket terminals to inhibit a neighboring soma.',
    stages: [
      { id: 'stellate-in', num: 1, title: 'Rapid Sensory / Cortical Convergence', shortTitle: 'Stellate Input', start: 0.0, end: 0.25, previewAt: 0.12, probeSite: 'Stellate Dendrites', ions: 'Excitatory sensory/cortical EPSPs converge on compact soma', summary: 'Short smooth dendrites rapidly funnel incoming synaptic excitation to the stellate soma with minimal cable delay.', focusParts: ['Dendrites', 'Cell_body_Soma'] },
      { id: 'continuous-wave', num: 2, title: 'Continuous (Unmyelinated) Conduction', shortTitle: 'Continuous Wave', start: 0.25, end: 0.58, previewAt: 0.42, probeSite: 'Unmyelinated Axon', ions: 'Adjacent membrane patches fire sequentially—zero myelin skips!', summary: 'Compare directly with saltatory conduction (§12.4): voltage-gated Na⁺ channels open continuously along every micrometer of exposed axolemma, followed closely by a blue refractory K⁺ wake.', focusParts: ['Unmyelinated_axon', 'Astrocytic_process'] },
      { id: 'basket-fanout', num: 3, title: 'Pericellular Basket Distribution', shortTitle: 'Basket Arbor', start: 0.58, end: 0.82, previewAt: 0.70, probeSite: 'Basket Terminals', ions: 'Action potential invades all 6 pericellular collaterals simultaneously', summary: 'The unmyelinated axon branches into a tight basket cage hugging the target neuron’s cell body near its spike trigger zone.', focusParts: ['Basket_terminals'] },
      { id: 'somatic-shunt', num: 4, title: 'Somatic GABA / Glycine Inhibition', shortTitle: 'Target Inhibition', start: 0.82, end: 1.0, previewAt: 0.91, probeSite: 'Target Neuron Soma', ions: 'Cl⁻ influx shunts excitatory current on target neuron', summary: 'Delivering inhibition directly onto the target soma gives the local interneuron decisive veto power over whether the target fires.', focusParts: ['Basket_terminals', 'Target_neuron_ghost'] }
    ]
  },
  {
    id: 'autonomic',
    name: 'Multipolar · Autonomic Varicose C-Fiber',
    shortName: 'Autonomic C-Fiber (ANS)',
    structuralClass: 'Multipolar',
    functionalClass: 'Autonomic postganglionic efferent (visceral)',
    processes: 'Ganglionic dendrites + unmyelinated varicose C-fiber',
    triggerZone: 'Axon initial segment (ganglion)',
    signalType: 'Slow continuous AP + sequential en passant release',
    conductionSpeed: '0.5–2 m/s (Type C unmyelinated)',
    glia: 'Non-myelinating Remak Schwann cell (PNS)',
    locations: 'Sympathetic / parasympathetic ganglia → smooth muscle, heart & glands',
    section: '15.1',
    asset: 'assets/ap2-neuro/neuron-type-autonomic.glb',
    shaderMode: 'continuous',
    camera: [0.10, 0.35, 6.75],
    target: [0.10, -0.05, 0.0],
    pinParts: ['Cell_body_Soma', 'Remak_Schwann_cell', 'Unmyelinated_axon', 'En_passant_varicosities', 'Smooth_muscle_effector'],
    summary: 'Postganglionic autonomic neurons send thin unmyelinated C-fibers cradled inside non-myelinating Remak Schwann cells. Instead of one neuromuscular junction, a beaded chain of en passant varicosities releases NE or ACh across broad sheets of smooth muscle.',
    stages: [
      { id: 'ganglion-exc', num: 1, title: 'Autonomic Ganglion Activation', shortTitle: 'Ganglion Input', start: 0.0, end: 0.24, previewAt: 0.12, probeSite: 'Ganglion Soma', ions: 'Preganglionic ACh (nicotinic) → ganglionic EPSP & spike', summary: 'Nicotinic excitation from a preganglionic fiber brings the autonomic ganglion neuron to threshold.', focusParts: ['Dendrites', 'Cell_body_Soma'] },
      { id: 'remak-c', num: 2, title: 'Slow C-Fiber Inside Remak Schwann Trough', shortTitle: 'Remak C-Fiber', start: 0.24, end: 0.56, previewAt: 0.40, probeSite: 'Remak C-Fiber', ions: 'Continuous conduction (0.5–2 m/s) without compact myelin', summary: 'A single non-myelinating Remak Schwann cell cradles multiple unmyelinated axons in separate troughs—providing protection without saltatory speed.', focusParts: ['Remak_Schwann_cell', 'Unmyelinated_axon'] },
      { id: 'en-passant', num: 3, title: 'Sequential En Passant Varicosity Firing', shortTitle: 'En Passant Release', start: 0.56, end: 0.84, previewAt: 0.70, probeSite: 'Axonal Varicosities', ions: 'Sequential Ca²⁺ influx → diffuse NE / ACh clouds along shaft', summary: 'As the slow continuous wave rolls down the beaded terminal shaft, each swelling puffs neurotransmitter into the broad neuroeffector junction.', focusParts: ['En_passant_varicosities'] },
      { id: 'visceral-resp', num: 4, title: 'Smooth Muscle Visceral Modulation', shortTitle: 'Smooth Muscle', start: 0.84, end: 1.0, previewAt: 0.92, probeSite: 'Smooth Muscle Sheet', ions: 'Metabotropic adrenergic / muscarinic GPCR modulation', summary: 'Diffusing transmitter acts on GPCRs across many coupled smooth muscle cells simultaneously to adjust tone, peristalsis, or vessel diameter.', focusParts: ['Smooth_muscle_effector', 'En_passant_varicosities'] }
    ]
  }
];

export function getNeuronType(id) {
  return NEURON_TYPES.find(t => t.id === id) || NEURON_TYPES[0];
}

// Smooth biophysical electrophysiology sampler for the 7 specialized neuron types
// Now supports universal pharmacology (TTX, TEA, Ouabain, Botulinum) + demyelination/myelinPeel + condition!
export function sampleNeuronTypeElectrophysiology(typeId, rawU, subModeIdx = 0, opts = {}) {
  const u = clamp01(rawU);
  const type = getNeuronType(typeId);
  const stages = type.stages || [];
  let stageIdx = 0;
  for (let i = 0; i < stages.length; i++) {
    if (u >= stages[i].start && (u < stages[i].end || i === stages.length - 1)) {
      stageIdx = i;
      break;
    }
  }
  const stage = stages[stageIdx] || { num: 1, title: type.name, shortTitle: type.shortName, probeSite: 'Membrane Vm', ions: type.signalType, summary: type.summary, focusParts: [] };
  const sub = type.subModes?.[subModeIdx] || null;
  const shaderMode = sub?.shaderMode || type.shaderMode;

  const drug = typeof opts === 'string' ? opts : (opts?.drug || 'none');
  const condition = opts?.condition || 'normal';
  const myelinPeel = typeof opts?.myelinPeel === 'number' ? opts.myelinPeel : (condition === 'demyelinated' ? 1.0 : 0.0);
  const isMyelinatedType = typeId === 'pseudounipolar' || typeId === 'pyramidal' || typeId === 'purkinje';
  const demyelBlocked = isMyelinatedType && (condition === 'demyelinated' || myelinPeel >= 0.72);
  const restOffset = drug === 'ouabain' ? 11.5 : 0.0;
  const teaMode = drug === 'tea';
  const isGradedMode = shaderMode === 'graded_decay';
  const ttxBlocked = drug === 'ttx' && !isGradedMode;
  const subBlocked = (condition === 'subthreshold' || condition === 'inhibitory') && !isGradedMode;

  let vm = -70.0 + restOffset;
  let gNa = 0.02;
  let gK = 0.14;
  let gCa = 0.0;
  let waveU = u;
  let waveWidth = 0.075;
  let waveStrength = 0.0;
  let hyperU = -1.0;
  let hyperStrength = 0.0;
  let leakU = typeId === 'pseudounipolar' ? 0.39 : typeId === 'pyramidal' ? 0.50 : 0.58;
  let leakStrength = 0.0;
  let tagGlow = 0.0;
  let isGraded = isGradedMode;
  let firesSpike = !isGradedMode && !ttxBlocked && !subBlocked;
  let pacinianCompress = 0.0;
  let muscleContract = 0.0;
  let drugEffectNote = '';

  if (drug === 'ttx' && isGradedMode) {
    drugEffectNote = 'TTX spares this neuron: graded electrotonic potentials do not require voltage-gated Nav channels!';
  } else if (ttxBlocked) {
    drugEffectNote = 'TTX plugs Nav selectivity filters: initial receptor/dendritic graded depolarization still forms, but all-or-none action potentials are abolished.';
  } else if (demyelBlocked) {
    drugEffectNote = 'Internode demyelination strips compact myelin, causing radial current leak and conduction block before distal nodes.';
  } else if (!isMyelinatedType && (condition === 'demyelinated' || myelinPeel >= 0.5)) {
    drugEffectNote = 'Demyelination has no effect here: this neuron type is naturally unmyelinated.';
  } else if (teaMode && !isGradedMode) {
    drugEffectNote = 'TEA blocks delayed-rectifier Kv channels, broadening spike repolarization and abolishing the afterhyperpolarization wake.';
  } else if (drug === 'ouabain') {
    drugEffectNote = 'Ouabain stalls Na⁺/K⁺ ATPase pumps, shifting resting membrane potential depolarized (+11.5 mV).';
  } else if (drug === 'botulinum') {
    drugEffectNote = 'Botulinum cleaves terminal SNAREs: electrical conduction reaches the terminal, but vesicular release & effector response are silenced.';
  }

  if (isGradedMode) {
    // Purely graded analog electrotonic potential (Retinal Bipolar or Anaxonic Amacrine) — SPARED by TTX!
    const isBipolar = typeId === 'bipolar';
    const baseRest = (isBipolar ? -52.0 : -62.0) + restOffset;
    const inhibSign = condition === 'inhibitory' ? -0.65 : (condition === 'subthreshold' ? 0.45 : 1.0);
    const peakAmp = (isBipolar ? 22.0 : 14.0) * inhibSign;
    const env = Math.sin(Math.PI * clamp01((u - 0.04) / 0.90)) ** 1.2;
    vm = baseRest + peakAmp * env;
    gNa = inhibSign > 0 ? (0.08 + 0.36 * env * inhibSign) : 0.02;
    gK = 0.22 + 0.16 * env;
    gCa = (drug === 'botulinum' || inhibSign < 0) ? 0.0 : (isBipolar ? 0.55 * gauss(u, 0.86, 0.12) : 0.45 * gauss(u, 0.80, 0.14));
    waveU = 0.04 + 0.90 * u;
    waveWidth = 0.18;
    waveStrength = (1.15 * Math.exp(-u * (isBipolar ? 0.45 : 1.05))) * (0.35 + 0.65 * env) * Math.abs(inhibSign);
  } else if (ttxBlocked || subBlocked) {
    // Local graded receptor / dendritic potential ONLY — stalls before axonal propagation!
    const isInhib = condition === 'inhibitory';
    const amp = isInhib ? -6.5 : (ttxBlocked ? 13.5 : 8.5);
    vm = -70.0 + restOffset + amp * gauss(u, 0.20, 0.09);
    gNa = 0.02;
    gK = 0.14;
    gCa = 0.0;
    waveU = Math.min(0.24, 0.02 + 0.30 * u);
    waveWidth = 0.10;
    waveStrength = 0.65 * gauss(u, 0.20, 0.12);
    if (typeId === 'pseudounipolar') pacinianCompress = clamp01(gauss(u, 0.14, 0.08));
  } else if (typeId === 'pseudounipolar') {
    pacinianCompress = clamp01(gauss(u, 0.14, 0.08));
    const gen = 16.0 * gauss(u, 0.18, 0.08);
    const sp1 = 102.0 * gauss(u, 0.36, teaMode ? 0.048 : 0.032) - (teaMode ? 0 : 10.0 * gauss(u, 0.43, 0.035));
    const sp2 = demyelBlocked ? 10.0 * gauss(u, 0.52, 0.030) : (98.0 * gauss(u, 0.62, teaMode ? 0.045 : 0.030) - (teaMode ? 0 : 9.0 * gauss(u, 0.69, 0.032)));
    const sp3 = demyelBlocked ? 0.0 : (95.0 * gauss(u, 0.86, teaMode ? 0.045 : 0.032) - (teaMode ? 0 : 8.0 * gauss(u, 0.93, 0.035)));
    vm = -70.0 + restOffset + gen + sp1 + sp2 + sp3;
    gNa = clamp01(0.02 + 0.96 * Math.max(gauss(u, 0.35, 0.024), demyelBlocked ? 0 : gauss(u, 0.61, 0.024), demyelBlocked ? 0 : gauss(u, 0.85, 0.024)));
    gK = clamp01(0.14 + (teaMode ? 0.15 : 0.82) * Math.max(gauss(u, 0.41, 0.030), demyelBlocked ? 0.25 * gauss(u, 0.50, 0.035) : gauss(u, 0.67, 0.030), demyelBlocked ? 0 : gauss(u, 0.91, 0.032)));
    gCa = (demyelBlocked || drug === 'botulinum') ? 0.0 : clamp01(0.85 * gauss(u, 0.92, 0.06));
    const maxU = demyelBlocked ? 0.46 : 0.98;
    waveU = Math.min(maxU, 0.02 + 0.96 * u);
    waveWidth = u < 0.24 ? 0.10 : 0.056;
    waveStrength = u < 0.24 ? 0.78 : (demyelBlocked && u > 0.46 ? Math.max(0.15, 1.30 - (u - 0.46) * 2.6) : 1.38);
    hyperU = waveU - 0.10;
    hyperStrength = (u > 0.26 && !teaMode) ? 0.66 : 0.0;
    leakStrength = (demyelBlocked && u > 0.36) ? 1.15 : 0.0;
  } else if (typeId === 'purkinje' && shaderMode === 'complex_spike') {
    const pre = 8.0 * gauss(u, 0.14, 0.07);
    const lead = 104.0 * gauss(u, 0.36, teaMode ? 0.040 : 0.026);
    const s1 = 58.0 * gauss(u, 0.43, 0.020);
    const s2 = 46.0 * gauss(u, 0.49, 0.020);
    const s3 = 36.0 * gauss(u, 0.55, 0.022);
    const out = demyelBlocked ? 10.0 * gauss(u, 0.64, 0.03) : (94.0 * gauss(u, 0.74, teaMode ? 0.048 : 0.034) - (teaMode ? 0 : 11.0 * gauss(u, 0.84, 0.045)));
    vm = -68.0 + restOffset + pre + lead + s1 + s2 + s3 + out;
    gNa = clamp01(0.04 + 0.94 * Math.max(gauss(u, 0.35, 0.022), demyelBlocked ? 0 : gauss(u, 0.73, 0.028)));
    gCa = clamp01(0.96 * gauss(u, 0.46, 0.095) + (demyelBlocked ? 0 : 0.75 * gauss(u, 0.90, 0.06)));
    gK = clamp01(0.16 + (teaMode ? 0.16 : 0.80) * Math.max(gauss(u, 0.58, 0.04), demyelBlocked ? 0 : gauss(u, 0.82, 0.04)));
    waveU = Math.min(demyelBlocked ? 0.62 : 0.98, 0.04 + 0.94 * u);
    waveWidth = 0.070;
    waveStrength = demyelBlocked && u > 0.62 ? 0.25 : 1.25;
    hyperU = waveU - 0.11;
    hyperStrength = (u > 0.40 && !teaMode) ? 0.62 : 0.0;
    leakStrength = (demyelBlocked && u > 0.54) ? 1.15 : 0.0;
    tagGlow = clamp01(1.35 * gauss(u, 0.44, 0.12));
  } else if (typeId === 'pyramidal') {
    const plateau = 20.0 * gauss(u, 0.16, 0.09);
    const ais = 102.0 * gauss(u, 0.42, teaMode ? 0.046 : 0.032) - (teaMode ? 0 : 10.0 * gauss(u, 0.50, 0.036));
    const node = demyelBlocked ? 10.0 * gauss(u, 0.58, 0.03) : (98.0 * gauss(u, 0.69, teaMode ? 0.046 : 0.032) - (teaMode ? 0 : 9.0 * gauss(u, 0.77, 0.036)));
    const term = demyelBlocked ? 0.0 : 90.0 * gauss(u, 0.90, 0.034);
    vm = -70.0 + restOffset + plateau + ais + node + term;
    gNa = clamp01(0.02 + 0.96 * Math.max(gauss(u, 0.41, 0.026), demyelBlocked ? 0 : gauss(u, 0.68, 0.026), demyelBlocked ? 0 : gauss(u, 0.89, 0.028)));
    gK = clamp01(0.14 + (teaMode ? 0.16 : 0.82) * Math.max(gauss(u, 0.48, 0.032), demyelBlocked ? 0 : gauss(u, 0.75, 0.032)));
    gCa = clamp01(0.75 * gauss(u, 0.16, 0.09) + (demyelBlocked ? 0 : 0.82 * gauss(u, 0.93, 0.05)));
    waveU = Math.min(demyelBlocked ? 0.56 : 0.98, 0.04 + 0.94 * u);
    waveWidth = 0.060;
    waveStrength = demyelBlocked && u > 0.56 ? 0.25 : 1.32;
    hyperU = waveU - 0.10;
    hyperStrength = (u > 0.34 && !teaMode) ? 0.64 : 0.0;
    leakStrength = (demyelBlocked && u > 0.48) ? 1.15 : 0.0;
    tagGlow = clamp01(1.10 * gauss(u, 0.16, 0.10));
  } else {
    // Continuous unmyelinated conduction (Interneuron, Autonomic C-fiber, Olfactory Bipolar, or Purkinje Simple Spikes)
    const epsp = 15.0 * gauss(u, 0.15, 0.075);
    const spA = 96.0 * gauss(u, 0.36, teaMode ? 0.052 : 0.038) - (teaMode ? 0 : 10.0 * gauss(u, 0.45, 0.042));
    const spB = 96.0 * gauss(u, 0.64, teaMode ? 0.052 : 0.038) - (teaMode ? 0 : 10.0 * gauss(u, 0.73, 0.042));
    const spC = 92.0 * gauss(u, 0.88, teaMode ? 0.052 : 0.038);
    vm = -70.0 + restOffset + epsp + spA + spB + spC;
    gNa = clamp01(0.02 + 0.95 * Math.max(gauss(u, 0.35, 0.030), gauss(u, 0.63, 0.030), gauss(u, 0.87, 0.030)));
    gK = clamp01(0.14 + (teaMode ? 0.16 : 0.82) * Math.max(gauss(u, 0.43, 0.035), gauss(u, 0.71, 0.035), gauss(u, 0.94, 0.035)));
    gCa = drug === 'botulinum' ? 0.0 : clamp01(typeId === 'autonomic'
      ? 0.85 * Math.max(gauss(u, 0.66, 0.05), gauss(u, 0.76, 0.05), gauss(u, 0.86, 0.05), gauss(u, 0.94, 0.05))
      : 0.84 * gauss(u, 0.91, 0.055));
    waveU = 0.04 + 0.94 * u;
    waveWidth = 0.054;
    waveStrength = u < 0.20 ? 0.78 : 1.36;
    hyperU = waveU - 0.095;
    hyperStrength = (u > 0.24 && !teaMode) ? 0.72 : 0.0;
    if (typeId === 'autonomic' && drug !== 'botulinum' && drug !== 'cnqx') {
      muscleContract = clamp01(Math.max(0, (u - 0.64) / 0.28) * (1.0 - Math.max(0, (u - 0.94) / 0.06) * 0.45));
    }
  }

  return {
    u,
    vm,
    gNa,
    gK,
    gCa,
    waveU,
    waveWidth,
    waveStrength,
    hyperU,
    hyperStrength,
    leakU,
    leakStrength,
    tagGlow,
    shaderMode,
    isGraded,
    firesSpike,
    demyelBlocked,
    ttxBlocked,
    pacinianCompress,
    muscleContract,
    drug,
    condition,
    drugEffectNote,
    probeSite: stage.probeSite,
    stageIdx,
    stage
  };
}
