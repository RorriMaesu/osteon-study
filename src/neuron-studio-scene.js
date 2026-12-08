import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { organAssetUrl } from './organ-asset-url.js';
import {
  SOMA_PATHWAYS, STUDIO_PARTS, STUDIO_SCALES, STUDIO_STAGES,
  getNeuronType, sampleElectrophysiology, sampleNeuronTypeElectrophysiology
} from './neuron-studio-data.js';

// Calibrated dark-field scientific microscopy PMREM light-studio (replaces sterile white-box RoomEnvironment!)
function createMicroscopyEnvScene() {
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x0b171c);
  const makePanel = (color, intensity, w, h, pos, look) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
    );
    m.position.set(...pos);
    m.lookAt(...look);
    env.add(m);
  };
  // Warm scientific key softbox (upper front-right)
  makePanel(0xfff1dc, 2.2, 6.5, 4.5, [5.5, 6.0, 5.5], [0, 0, 0]);
  // Cool cryo-EM cyan rim strip (rear-left)
  makePanel(0x7be8ff, 2.0, 7.5, 3.2, [-6.5, 3.2, -5.0], [0, 0, 0]);
  // Subtle overhead microscopy condenser ring glow
  makePanel(0xd8f4ff, 1.15, 5.0, 5.0, [0.0, 7.5, 0.5], [0, 0, 0]);
  // Warm organic tissue bounce floor
  makePanel(0x28454d, 0.85, 10.0, 10.0, [0.0, -5.5, 0.5], [0, 0, 0]);
  return env;
}

const ROLE_COLORS = {
  organelle: '#9dd6c8',
  structure: '#a8d9a2',
  membrane: '#f0c078',
  channel: '#69c9ef',
  glia: '#89c4dc',
  synapse: '#f59f75'
};

const MEMBRANE_WAVE_NAMES = new Set([
  'Dendrites', 'Cell_body_Soma', 'Axon_hillock', 'Axon_initial_segment',
  'Axon_axolemma', 'Nodes_of_Ranvier', 'Axon_terminals',
  // Specialized human neuron-type excitable membranes
  'Sensory_receptor_ending', 'Distal_trigger_zone', 'Peripheral_process',
  'Central_process', 'T_junction_stem', 'Receptive_dendrite', 'Bipolar_axon',
  'Anaxonic_neurites', 'Dendrodendritic_boutons', 'Apical_dendrite',
  'Basal_dendrites', 'Planar_dendritic_arbor', 'Climbing_fiber',
  'Unmyelinated_axon', 'Basket_terminals', 'En_passant_varicosities'
]);

const PROTEIN_NAMES = new Set([
  'Initial_segment_Na_channels', 'Nodal_ion_channels', 'Juxtaparanodal_K_channels',
  'Na_K_ATPase_pump', 'NaK_pump_rocker', 'K_leak_channel', 'Voltage_gated_Na_channel',
  'Nav_activation_gate_L', 'Nav_activation_gate_R', 'Nav_inactivation_gate',
  'Voltage_gated_K_channel', 'Kv_activation_gate_L', 'Kv_activation_gate_R',
  'Voltage_gated_Ca_channels', 'Cav_gate_0', 'Cav_gate_1', 'SNARE_complexes',
  'Presynaptic_reuptake_transporters', 'Cleft_enzymes',
  'Ligand_gated_receptor_0', 'Ligand_gated_receptor_1', 'Ligand_gated_receptor_2'
]);

const EXPLODE_OFFSETS = {
  // Cell & Soma Organelle scale
  Nucleus: [0, 0.10, 0.34],
  Nucleolus: [0, 0.12, 0.56],
  Nissl_bodies: [-0.30, 0.0, 0.22],
  Smooth_ER: [0.22, 0.08, 0.12],
  Golgi_apparatus: [0.28, 0.0, 0.28],
  Mitochondria: [0.0, 0.22, 0.20],
  Lysosomes: [0.24, -0.24, 0.22],
  Peroxisomes: [-0.18, 0.26, 0.22],
  Centrosome: [0.16, 0.22, 0.34],
  Free_polyribosomes: [0.0, -0.18, 0.30],
  Cytoskeleton_microtubules: [0.0, 0.0, -0.24],
  Cytoplasm_gel: [0.0, 0.0, -0.16],
  Myelin_sheath: [0.0, 0.14, -0.14],
  Schwann_cells: [0.0, 0.34, -0.16],
  Satellite_glial_cells: [0.0, 0.24, -0.22],
  Supporting_glial_sheath: [0.0, 0.0, -0.32],
  Oligodendrocyte: [0.24, 0.12, -0.24],
  Parallel_fibers: [0.0, 0.22, 0.24],
  Climbing_fiber: [-0.24, 0.0, 0.14],
  Target_neuron_ghost: [0.34, 0.0, 0.0],
  Remak_Schwann_cell: [0.0, 0.22, -0.22],
  Smooth_muscle_effector: [0.0, -0.26, 0.0],
  // Membrane scale
  Na_K_ATPase_pump: [-0.14, 0.06, 0.0],
  NaK_pump_rocker: [-0.14, 0.06, 0.22],
  ATP_binding_site: [-0.14, -0.14, 0.16],
  K_leak_channel: [-0.05, 0.08, 0.0],
  Voltage_gated_Na_channel: [0.05, 0.08, 0.0],
  Nav_activation_gate_L: [0.05, 0.08, 0.16],
  Nav_activation_gate_R: [0.05, 0.08, 0.16],
  Nav_inactivation_gate: [0.05, -0.12, 0.16],
  Voltage_gated_K_channel: [0.14, 0.08, 0.0],
  Kv_activation_gate_L: [0.14, 0.08, 0.16],
  Kv_activation_gate_R: [0.14, 0.08, 0.16],
  // Synapse scale
  Presynaptic_terminal: [0.0, 0.22, 0.0],
  Presynaptic_mitochondrion: [0.14, 0.32, 0.10],
  Presynaptic_microtubule: [-0.08, 0.30, -0.06],
  Reserve_synaptic_vesicles: [-0.10, 0.32, 0.08],
  Fusing_synaptic_vesicle: [0.0, 0.22, 0.14],
  SNARE_complexes: [0.0, 0.22, 0.20],
  Voltage_gated_Ca_channels: [0.0, 0.22, 0.12],
  Cav_gate_0: [0.0, 0.22, 0.12],
  Cav_gate_1: [0.0, 0.22, 0.12],
  Presynaptic_reuptake_transporters: [0.0, 0.22, 0.08],
  Astrocytic_process: [0.28, 0.0, 0.06],
  Postsynaptic_membrane: [0.0, -0.22, 0.0],
  Postsynaptic_density: [0.0, -0.34, 0.08],
  Ligand_gated_receptor_0: [0.0, -0.16, 0.06],
  Ligand_gated_receptor_1: [0.0, -0.16, 0.08],
  Ligand_gated_receptor_2: [0.0, -0.16, 0.06]
};

function makeInstancedPool(scene, count, radius, colorHex, emissiveHex, capsuleLen = 0, emissiveIntensity = 1.15) {
  const geom = capsuleLen > 0
    ? new THREE.CapsuleGeometry(radius, capsuleLen, 6, 10)
    : new THREE.SphereGeometry(radius, 14, 10);
  if (capsuleLen > 0) geom.rotateZ(Math.PI * 0.5);
  const mat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity,
    roughness: 0.20,
    metalness: 0.02,
    clearcoat: 0.45,
    clearcoatRoughness: 0.18
  });
  const mesh = new THREE.InstancedMesh(geom, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  scene.add(mesh);
  return { mesh, geom, mat, count };
}

function disposeGroup(root) {
  const resources = new Set();
  root.traverse(obj => {
    if (obj.geometry) resources.add(obj.geometry);
    for (const mat of [].concat(obj.material || [])) {
      for (const val of Object.values(mat)) if (val?.isTexture) resources.add(val);
      resources.add(mat);
    }
  });
  for (const r of resources) r.dispose();
}

export function mountNeuronStudioScene(viewport, callbacks = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(39, 1, 0.01, 100);
  camera.position.set(-0.35, 0.55, 7.65);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true;

  // Gentle biological dark-field depth fog
  scene.fog = new THREE.FogExp2(0x0c191e, 0.022);

  // Interactive coronal Z cross-section slicing plane (off by default at z = +10)
  const slicePlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 10.0);
  let sliceDepth = 1.0; // 1.0 = no clip, 0.0 = deep rear slice

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = createMicroscopyEnvScene();
  const envRT = pmrem.fromScene(envScene, 0.045);
  disposeGroup(envScene);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.62;

  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Interactive 3D Neuron Studio canvas. Drag to orbit, scroll to zoom, click a structure to inspect.');
  viewport.append(canvas);

  // Calibrated dark-teal microscopy radial studio backdrop (preserves backdrop through EffectComposer + Axoplasm transmission)
  let bgTexture = null;
  if (typeof document !== 'undefined') {
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = 512;
    bgCanvas.height = 512;
    const bctx = bgCanvas.getContext('2d');
    if (bctx) {
      const grad = bctx.createRadialGradient(246, 225, 18, 256, 256, 330);
      grad.addColorStop(0.0, '#1f373e');
      grad.addColorStop(0.68, '#101e23');
      grad.addColorStop(1.0, '#0a1418');
      bctx.fillStyle = grad;
      bctx.fillRect(0, 0, 512, 512);
      bgTexture = new THREE.CanvasTexture(bgCanvas);
      bgTexture.colorSpace = THREE.SRGBColorSpace;
      scene.background = bgTexture;
    }
  }

  // Selective bloom post-processing with WebGL2 4x MSAA HalfFloat target (high threshold so only AP glow, ions, and ATP sparks bloom gently!)
  let composer = null;
  let bloomPass = null;
  try {
    const initW = viewport.clientWidth || 800;
    const initH = viewport.clientHeight || 600;
    const composerRT = new THREE.WebGLRenderTarget(initW, initH, {
      type: THREE.HalfFloatType,
      samples: renderer.capabilities.isWebGL2 ? 4 : 0
    });
    composer = new EffectComposer(renderer, composerRT);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.28, 0.42, 0.94);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  } catch {
    composer = null;
  }

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.085;
  controls.minDistance = 0.45;
  controls.maxDistance = 16.0;

  // Calibrated biological microscopy lighting rig with soft contact shadows
  const hemi = new THREE.HemisphereLight(0xedf6ff, 0x162930, 0.88);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xfff5e8, 1.65);
  keyLight.position.set(3.2, 4.8, 5.4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.00045;
  keyLight.shadow.normalBias = 0.015;
  keyLight.shadow.radius = 3.0;
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x7be0f5, 1.10);
  rimLight.position.set(-4.2, 2.4, -3.6);
  scene.add(rimLight);
  const bounceLight = new THREE.DirectionalLight(0xf7cdb0, 0.48);
  bounceLight.position.set(0.0, -3.8, 2.2);
  scene.add(bounceLight);
  const camLight = new THREE.DirectionalLight(0xffffff, 0.30);
  camLight.position.set(0.2, 0.35, 1.0);
  camera.add(camLight);
  scene.add(camera);

  function fitShadowFrustum(scaleId) {
    const ext = scaleId === 'cell' ? 5.2 : scaleId === 'soma' ? 2.6 : 2.2;
    keyLight.shadow.camera.left = -ext;
    keyLight.shadow.camera.right = ext;
    keyLight.shadow.camera.top = ext * 0.72;
    keyLight.shadow.camera.bottom = -ext * 0.72;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.camera.updateProjectionMatrix();
  }
  fitShadowFrustum('cell');

  // Subtle radial dissolve veil for smooth cross-scale transitions during continuous playback
  const scaleVeil = document.createElement('div');
  scaleVeil.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2;opacity:0;transition:opacity 240ms ease;background:radial-gradient(circle at center,rgba(14,24,30,0.45),rgba(7,12,16,0.90));';
  viewport.append(scaleVeil);

  // Lightweight hover tooltip pill
  const hoverTip = document.createElement('div');
  hoverTip.className = 'ns-hover-tip';
  hoverTip.hidden = true;
  viewport.append(hoverTip);

  // Pin overlay container
  const pinOverlay = document.createElement('div');
  pinOverlay.className = 'ns-pin-layer';
  viewport.append(pinOverlay);

  const models = new Map();
  const meshMaps = new Map();
  const basePositions = new Map(); // scaleId -> Map(meshName -> Vector3)
  const scaleExtras = new Map();
  const fluidBilayers = new Map(); // scaleId -> { group, heads, tails, entries, mode }
  const ribosomeClouds = new Map(); // scaleId -> { group, parentName }

  const waveUniforms = {
    uWaveU: { value: -1.0 },
    uWaveWidth: { value: 0.080 },
    uWaveStrength: { value: 0.0 },
    uWaveColor: { value: new THREE.Color('#ffbe52') },
    uHyperU: { value: -1.0 },
    uHyperStrength: { value: 0.0 },
    uHyperColor: { value: new THREE.Color('#6a8cff') },
    uLeakU: { value: 0.56 },
    uLeakStrength: { value: 0.0 },
    uBypassStem: { value: 0.0 },
    uTagGlow: { value: 0.0 }
  };

  // Selective Internode-2 demyelination / myelin peel shader uniform
  const myelinPeelUniforms = {
    uMyelinPeel: { value: 0.0 },
    uInternodeMinX: { value: -0.02 },
    uInternodeMaxX: { value: 0.68 }
  };

  // Organic Debye electrostatic charge-layer halo in Scene 2 (replaces rigid flat PlaneGeometry slabs!)
  const polarityGroup = new THREE.Group();
  const debyeGeom = new THREE.SphereGeometry(0.014, 8, 6);
  const icfGlowMat = new THREE.MeshBasicMaterial({ color: 0x4e8cff, transparent: true, opacity: 0.42, depthWrite: false });
  const ecfGlowMat = new THREE.MeshBasicMaterial({ color: 0xffc052, transparent: true, opacity: 0.34, depthWrite: false });
  const icfDebye = new THREE.InstancedMesh(debyeGeom, icfGlowMat, 36);
  const ecfDebye = new THREE.InstancedMesh(debyeGeom, ecfGlowMat, 36);
  icfDebye.frustumCulled = false;
  ecfDebye.frustumCulled = false;
  polarityGroup.add(icfDebye, ecfDebye);
  polarityGroup.visible = false;
  scene.add(polarityGroup);

  // Interactive 3D click-to-stimulate expanding ripple ring
  const stimRingGeom = new THREE.RingGeometry(0.04, 0.075, 28);
  const stimRingMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false });
  const stimRing = new THREE.Mesh(stimRingGeom, stimRingMat);
  stimRing.visible = false;
  stimRing.renderOrder = 6;
  scene.add(stimRing);
  let stimRippleAge = 99.0;
  let stimulateMode = false;
  let activeStimBranch = -1; // For Anaxonic direct-on-branch radial click stimulation!

  // Pharmacology 3D drug blocker markers (vivid magenta-violet docking plugs!)
  const drugGroup = new THREE.Group();
  const drugMat = new THREE.MeshPhysicalMaterial({
    color: 0xe84dff, emissive: 0xc229ff, emissiveIntensity: 1.35,
    roughness: 0.22, metalness: 0.05, clearcoat: 0.5
  });
  const drugPlugs = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.048, 1), drugMat);
    m.visible = false;
    drugGroup.add(m);
    return m;
  });
  scene.add(drugGroup);

  // Particle pools per scale
  const pools = {};
  const particleRoot = new THREE.Group();
  scene.add(particleRoot);
  pools.cell = {
    root: new THREE.Group(),
    na: makeInstancedPool(scene, 76, 0.021, 0xffc85c, 0xffa024, 0, 1.25),
    k: makeInstancedPool(scene, 52, 0.019, 0x4de3d2, 0x19b8a8, 0, 1.15),
    pulse: makeInstancedPool(scene, 40, 0.016, 0xffe88c, 0xffb433, 0.064, 1.45),
    vesicle: makeInstancedPool(scene, 12, 0.019, 0x9cf0d8, 0x35c2a0, 0, 0.55),
    retro: makeInstancedPool(scene, 8, 0.017, 0xc3a8ff, 0x7c5ee0, 0, 0.50)
  };
  pools.cell.vesicle.mesh.renderOrder = 1;
  pools.cell.retro.mesh.renderOrder = 1;

  pools.membrane = {
    root: new THREE.Group(),
    na: makeInstancedPool(scene, 76, 0.027, 0xffc85c, 0xff9b1a, 0, 1.20),
    k: makeInstancedPool(scene, 76, 0.027, 0x45e3d3, 0x15b8a8, 0, 1.15),
    atp: makeInstancedPool(scene, 4, 0.028, 0xfff08a, 0xffd23d, 0, 1.35),
    adp: makeInstancedPool(scene, 4, 0.021, 0xffaa5c, 0xff7b24, 0, 1.15),
    pi: makeInstancedPool(scene, 4, 0.016, 0x94ff9e, 0x3ef058, 0, 1.45)
  };

  pools.synapse = {
    root: new THREE.Group(),
    ca: makeInstancedPool(scene, 40, 0.021, 0x5cc4ff, 0x2694ff, 0, 1.30),
    nt: makeInstancedPool(scene, 64, 0.019, 0xff9b66, 0xff6d38, 0, 1.10),
    frag: makeInstancedPool(scene, 32, 0.012, 0xffb8a0, 0xe86b99, 0, 1.05),
    post: makeInstancedPool(scene, 48, 0.021, 0xffd069, 0xffa02e, 0, 1.25)
  };

  // Dedicated live metabolic transport pools for Scale 2 (Soma & Organelles)
  pools.soma = {
    root: new THREE.Group(),
    mrna: makeInstancedPool(scene, 18, 0.016, 0xdfd0ff, 0xa87eff, 0.036, 1.25),
    copii: makeInstancedPool(scene, 14, 0.018, 0x7ef2e4, 0x2ad6c3, 0, 1.10),
    secretory: makeInstancedPool(scene, 18, 0.024, 0xffe48f, 0xffb838, 0, 1.15),
    atp: makeInstancedPool(scene, 36, 0.016, 0xfff08a, 0xffc838, 0, 1.40),
    caMam: makeInstancedPool(scene, 14, 0.015, 0x6cd8ff, 0x2aa8ff, 0, 1.25),
    dynein: makeInstancedPool(scene, 14, 0.022, 0xd9a8ff, 0x9c62f5, 0, 1.05)
  };

  for (const p of Object.values(pools)) {
    for (const key of Object.keys(p)) {
      if (p[key]?.mesh) {
        p[key].mesh.visible = false;
        p.root.add(p[key].mesh);
      }
    }
    particleRoot.add(p.root);
  }

  let activeScale = 'cell';
  let activeSomaPathway = 'all';
  let activeNeuronType = 'multipolar';
  let neuronSubMode = 0;
  let blindTypeMode = false;
  let activeTime = 0;
  let activeCondition = 'normal';
  let activeDrug = 'none';
  let myelinPeel = 0.0;
  let cutawayOpacity = 1.0;
  let explodeAmount = 0.0;
  let quizTarget = null;
  let labState = null; // When non-null, live Hodgkin-Huxley sandbox drives the 3D scene!
  let isPlaying = false;
  let playSpeed = 1;
  let simTime = 0.0;
  let ambientClock = 0.0;
  let lastLoopMs = 0;
  let veilTimer = 0;
  let labelMode = 'stage';
  let selectedPart = null;
  let hoveredPart = null;
  let isolatedPart = null;
  let autoFollow = true;
  let userMoved = false;
  let disposed = false;
  let rafId = 0;
  let lastOccludeCheck = 0;
  let cachedHudBoxes = [];
  let hudBoxesDirty = true;

  const camTargetGoal = new THREE.Vector3(-0.45, 0.0, 0.0);
  const camPosGoal = new THREE.Vector3(-0.35, 0.55, 7.65);
  let cameraMoving = false;

  // Pre-allocated scratch math objects (zero 60 FPS GC churn!)
  const dummy = new THREE.Object3D();
  const pinRay = new THREE.Raycaster();
  const hoverRay = new THREE.Raycaster();
  const pickRay = new THREE.Raycaster();
  const scratchTmp = new THREE.Vector3();
  const scratchWorld = new THREE.Vector3();
  const scratchToward = new THREE.Vector3();
  const scratchDivePos = new THREE.Vector3();
  const scratchDiveTgt = new THREE.Vector3();
  const scratchNdc = new THREE.Vector2();
  const scratchTan = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const unitX = new THREE.Vector3(1, 0, 0);
  const restLeakBase = [
    new THREE.Vector3(-2.35, 0.35, 0.12),
    new THREE.Vector3(-2.55, -0.32, 0.10),
    new THREE.Vector3(-1.14, 0.0, 0.0)
  ];
  const atpFallback = new THREE.Vector3(-0.87, -0.41, 0.09);
  const memGoldCol = new THREE.Color(0xffb84d);
  const memBlueCol = new THREE.Color(0x5294ff);

  const decoder = new DRACOLoader().setDecoderPath(new URL('vendor/draco/', document.baseURI).href).setWorkerLimit(1);
  const loader = new GLTFLoader().setDRACOLoader(decoder);

  const pins = new Map();
  const anchorCache = new Map();

  const activeKey = () => (activeScale === 'cell' && activeNeuronType !== 'multipolar') ? `type:${activeNeuronType}` : activeScale;

  const SUBSURFACE_TISSUES = new Map([
    ['Mitochondria', [0xf7a472, 0.22]],
    ['Presynaptic_mitochondrion', [0xf7a472, 0.22]],
    ['Nissl_bodies', [0x8ee5d8, 0.20]],
    ['Smooth_ER', [0x80e6dc, 0.20]],
    ['Golgi_apparatus', [0xf5d487, 0.20]],
    ['Lysosomes', [0xf28ea8, 0.22]],
    ['Peroxisomes', [0x80e8b2, 0.22]],
    ['Nucleus', [0xb59ef0, 0.16]],
    ['Nucleolus', [0xf094bd, 0.20]],
    ['Centrosome', [0x9cf7ec, 0.20]],
    ['Free_polyribosomes', [0xa8fff0, 0.20]],
    ['Myelin_sheath', [0xa8e4f5, 0.18]],
    ['Schwann_cells', [0x8edbd0, 0.16]],
    ['Satellite_glial_cells', [0x8edbd0, 0.18]],
    ['Oligodendrocyte', [0x86dce6, 0.18]],
    ['Remak_Schwann_cell', [0x8edbd0, 0.18]],
    ['Supporting_glial_sheath', [0x8ee2ed, 0.18]],
    ['Smooth_muscle_effector', [0xf29a9e, 0.16]],
    ['Astrocytic_process', [0x8ee2ed, 0.22]],
    ['Phospholipid_bilayer_heads', [0xffe0a8, 0.16]],
    ['Presynaptic_terminal', [0xb5e6cf, 0.16]],
    ['Postsynaptic_membrane', [0xa8dec7, 0.16]],
    ['Fusing_synaptic_vesicle', [0xffcc8a, 0.22]],
    ['Reserve_synaptic_vesicles', [0xf7b988, 0.18]]
  ]);

  function injectSubsurfaceScatter(mat, tintHex, strength) {
    const tint = new THREE.Color(tintHex);
    mat.onBeforeCompile = shader => {
      shader.uniforms.uSssColor = { value: tint };
      shader.uniforms.uSssStrength = { value: strength };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uSssColor;\nuniform float uSssStrength;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float viewDotNS = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
          float sssWrapNS = pow(1.0 - viewDotNS, 1.8) * (0.45 + 0.55 * viewDotNS);
          totalEmissiveRadiance += diffuseColor.rgb * uSssColor * sssWrapNS * uSssStrength;`);
    };
    mat.customProgramCacheKey = () => `osteon-neuron-sss-v2-${tintHex.toString(16)}`;
  }

  function injectMyelinPeelShader(mat) {
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, myelinPeelUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMyeLocal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMyeLocal = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vMyeLocal;
          uniform float uMyelinPeel;
          uniform float uInternodeMinX;
          uniform float uInternodeMaxX;`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          float inSeg2 = step(uInternodeMinX - 0.02, vMyeLocal.x) * step(vMyeLocal.x, uInternodeMaxX + 0.02);
          float peelEdge = 0.0;
          if (inSeg2 > 0.5 && uMyelinPeel > 0.01) {
            float segU = clamp((vMyeLocal.x - uInternodeMinX) / max(0.01, uInternodeMaxX - uInternodeMinX), 0.0, 1.0);
            float centerDist = abs(segU - 0.5) * 2.0;
            float organicNoise = 0.14 * sin(vMyeLocal.x * 24.0 + vMyeLocal.y * 19.0) * cos(vMyeLocal.z * 21.0);
            float thresh = uMyelinPeel * 1.18 - 0.08 + organicNoise;
            if (centerDist < thresh - 0.07) discard;
            peelEdge = smoothstep(thresh + 0.06, thresh - 0.06, centerDist);
          }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float viewDotM = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
          float sssM = pow(1.0 - viewDotM, 1.8) * (0.45 + 0.55 * viewDotM);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.66, 0.89, 0.96) * sssM * 0.18;
          totalEmissiveRadiance += vec3(1.0, 0.45, 0.22) * peelEdge * 0.95;`);
    };
    mat.customProgramCacheKey = () => 'osteon-neuron-myelin-peel-v1';
  }

  function injectMembraneWaveShader(mat) {
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, waveUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\nvarying float vWaveU;\nvarying float vWaveTag;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaveU = uv1.x;\nvWaveTag = uv1.y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vWaveU;
          varying float vWaveTag;
          uniform float uWaveU;
          uniform float uWaveWidth;
          uniform float uWaveStrength;
          uniform vec3 uWaveColor;
          uniform float uHyperU;
          uniform float uHyperStrength;
          uniform vec3 uHyperColor;
          uniform float uLeakU;
          uniform float uLeakStrength;
          uniform float uBypassStem;
          uniform float uTagGlow;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float viewDotW = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
          float fresnel = pow(1.0 - viewDotW, 2.2);
          float sssWrap = pow(1.0 - viewDotW, 1.7) * (0.45 + 0.55 * viewDotW);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.95, 0.80, 0.65) * sssWrap * 0.15;
          float bypassGain = mix(1.0, vWaveTag < 0.25 ? 0.22 : 1.0, uBypassStem);
          float dWave = abs(vWaveU - uWaveU);
          float wFactor = exp(-0.5 * (dWave * dWave) / max(0.0004, uWaveWidth * uWaveWidth)) * uWaveStrength * bypassGain;
          float dHyper = abs(vWaveU - uHyperU);
          float hFactor = exp(-0.5 * (dHyper * dHyper) / 0.0022) * uHyperStrength * bypassGain;
          float dLeak = abs(vWaveU - uLeakU);
          float lFactor = exp(-0.5 * (dLeak * dLeak) / 0.0020) * uLeakStrength;
          float tagFactor = smoothstep(0.72, 0.88, vWaveTag) * uTagGlow;
          totalEmissiveRadiance += uWaveColor * wFactor * (0.72 + 0.95 * fresnel);
          totalEmissiveRadiance += uHyperColor * hFactor * (0.48 + 0.65 * fresnel);
          totalEmissiveRadiance += vec3(1.0, 0.44, 0.20) * lFactor * 0.85;
          totalEmissiveRadiance += vec3(1.0, 0.72, 0.26) * tagFactor * (0.65 + 0.85 * fresnel);`);
    };
    mat.customProgramCacheKey = () => 'osteon-neuron-wave-v5';
  }

  function toBiologicalPhysicalMat(srcMat, obj, scaleId) {
    const isCellLike = scaleId === 'cell' || scaleId.startsWith('type:');
    const isAxoplasm = obj.name === 'Axoplasm_core' || obj.name === 'Cytoplasm_gel';
    const isGhostTarget = obj.name === 'Target_neuron_ghost';
    const isParallelFibers = obj.name === 'Parallel_fibers';
    const isMyelin = isCellLike && obj.name === 'Myelin_sheath';
    const isAstro = obj.name === 'Astrocytic_process' && scaleId === 'synapse';
    const isProtein = PROTEIN_NAMES.has(obj.name);
    const isOrganelle = obj.name === 'Nissl_bodies' || obj.name === 'Smooth_ER' || obj.name === 'Golgi_apparatus'
      || obj.name === 'Mitochondria' || obj.name === 'Presynaptic_mitochondrion'
      || obj.name === 'Lysosomes' || obj.name === 'Peroxisomes' || obj.name === 'Nucleus' || obj.name === 'Nucleolus';
    const transparent = isAxoplasm || isAstro || isGhostTarget || isParallelFibers ? true : Boolean(srcMat.transparent);
    const opacity = obj.name === 'Cytoplasm_gel' ? 0.22 : isAxoplasm ? 0.34 : isGhostTarget ? 0.34 : isParallelFibers ? 0.78 : isAstro ? 0.88 : (srcMat.opacity ?? 1.0);
    const pbr = new THREE.MeshPhysicalMaterial({
      color: srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      map: srcMat.map || null,
      normalMap: srcMat.normalMap || null,
      normalScale: srcMat.normalScale ? srcMat.normalScale.clone() : new THREE.Vector2(1.0, 1.0),
      roughnessMap: srcMat.roughnessMap || null,
      roughness: (isAxoplasm || isGhostTarget) ? 0.12 : isProtein ? 0.42 : (srcMat.roughness ?? 0.34),
      metalness: srcMat.metalness ?? 0.0,
      metalnessMap: srcMat.metalnessMap || null,
      emissive: srcMat.emissive ? srcMat.emissive.clone() : new THREE.Color(0),
      emissiveIntensity: srcMat.emissiveIntensity ?? 1.0,
      transparent,
      opacity,
      depthWrite: !transparent || opacity >= 0.86,
      vertexColors: Boolean(obj.geometry.getAttribute('color')),
      side: isMyelin ? THREE.DoubleSide : THREE.FrontSide,
      clearcoat: isMyelin ? 0.38 : (isAxoplasm || isGhostTarget) ? 0.50 : isProtein ? 0.06 : 0.16,
      clearcoatRoughness: isMyelin ? 0.18 : 0.26,
      iridescence: isMyelin ? 0.34 : 0.0,
      iridescenceIOR: 1.38,
      sheen: isProtein ? 0.30 : isOrganelle ? 0.24 : 0.0,
      sheenColor: new THREE.Color(0xe6f2ee),
      transmission: obj.name === 'Cytoplasm_gel' ? 0.50 : isAxoplasm ? 0.58 : isGhostTarget ? 0.48 : 0.0,
      ior: (isAxoplasm || isGhostTarget) ? 1.35 : 1.45,
      thickness: (isAxoplasm || isGhostTarget) ? 0.22 : 0.0,
      clippingPlanes: [slicePlane],
      clipShadows: true
    });
    if (isAxoplasm || isGhostTarget) {
      obj.renderOrder = 2;
      obj.castShadow = false;
      obj.receiveShadow = false;
    } else {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
    pbr.userData.baseOpacity = pbr.opacity;
    pbr.userData.baseTransparent = pbr.transparent;
    pbr.userData.baseEmissive = pbr.emissive.clone();
    pbr.userData.baseEmissiveIntensity = pbr.emissiveIntensity;
    if (isCellLike && MEMBRANE_WAVE_NAMES.has(obj.name)) {
      injectMembraneWaveShader(pbr);
    } else if (isCellLike && obj.name === 'Myelin_sheath') {
      injectMyelinPeelShader(pbr);
    } else {
      const sssSpec = SUBSURFACE_TISSUES.get(obj.name);
      if (sssSpec) injectSubsurfaceScatter(pbr, sssSpec[0], sssSpec[1]);
    }
    return pbr;
  }

  // Unified GPU-instanced undulating fluid mosaic phospholipids with gently-curved cis-unsaturated acyl tails,
  // matching PBR shading, transmembrane voltage headgroup tinting, and Exploded View coupling!
  function buildFluidBilayer(scaleId, entries, mode) {
    if (!entries || !entries.length) return null;
    const stride = mode === 'membrane' ? 5 : 3;
    const count = Math.floor(entries.length / stride);
    if (!count) return null;
    const group = new THREE.Group();
    const isMem = mode === 'membrane';
    const headGeom = new THREE.SphereGeometry(isMem ? 0.036 : 0.027, 10, 7);
    const tailLen = isMem ? 0.185 : 0.078;
    // Gently sinuous organic cis-unsaturated fatty-acid tail curve (matches baked front border tails!)
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, tailLen * 0.5, 0),
      new THREE.Vector3(isMem ? 0.008 : 0.004, tailLen * 0.12, isMem ? 0.005 : 0.002),
      new THREE.Vector3(isMem ? -0.006 : -0.003, -tailLen * 0.22, isMem ? -0.004 : -0.002),
      new THREE.Vector3(0, -tailLen * 0.5, 0)
    ]);
    const tailGeom = new THREE.TubeGeometry(tailCurve, 6, isMem ? 0.0072 : 0.0065, 5, false);
    const ecfHeadMat = new THREE.MeshPhysicalMaterial({
      color: 0xe8c892, roughness: 0.28, metalness: 0.0, clearcoat: 0.16,
      clippingPlanes: [slicePlane]
    });
    const icfHeadMat = new THREE.MeshPhysicalMaterial({
      color: 0xe8c892, roughness: 0.28, metalness: 0.0, clearcoat: 0.16,
      clippingPlanes: [slicePlane]
    });
    const tailMat = new THREE.MeshPhysicalMaterial({
      color: 0xb6935a, roughness: 0.34, metalness: 0.0,
      clippingPlanes: [slicePlane]
    });
    const headsTop = new THREE.InstancedMesh(headGeom, ecfHeadMat, count);
    const headsBot = new THREE.InstancedMesh(headGeom, icfHeadMat, count);
    const tails = new THREE.InstancedMesh(tailGeom, tailMat, count * 2);
    headsTop.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    headsBot.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    tails.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    headsTop.receiveShadow = true;
    headsBot.receiveShadow = true;
    group.add(headsTop, headsBot, tails);
    const parentName = mode === 'synapse-pre' ? 'Presynaptic_terminal' : mode === 'synapse-post' ? 'Postsynaptic_membrane' : null;
    return { group, headsTop, headsBot, tails, ecfHeadMat, icfHeadMat, entries, count, stride, mode, parentName };
  }

  function animateFluidBilayer(fb, clockSec) {
    if (!fb) return;
    const { headsTop, headsBot, tails, entries, count, stride, mode } = fb;
    let ti = 0;
    for (let i = 0; i < count; i++) {
      const o = i * stride;
      const x = entries[o];
      const baseY = entries[o + 1];
      const z = entries[o + 2];
      const rot = stride === 5 ? entries[o + 3] : (i * 2.39996);
      const ripple = 0.011 * Math.sin(x * 3.1 + z * 2.5 + clockSec * 1.8) + 0.005 * Math.cos(x * 5.2 - clockSec * 1.3);
      if (mode === 'membrane') {
        const yTop = 0.242 + baseY + ripple;
        const yBot = -0.242 + baseY + ripple;
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 0.90, 1);
        dummy.position.set(x, yTop, z); dummy.updateMatrix(); headsTop.setMatrixAt(i, dummy.matrix);
        dummy.position.set(x, yBot, z); dummy.updateMatrix(); headsBot.setMatrixAt(i, dummy.matrix);
        dummy.scale.set(1, 1, 1);
        const tilt = 0.08 * Math.sin(clockSec * 1.6 + i);
        dummy.rotation.set(tilt, rot, tilt * 0.7);
        dummy.position.set(x - 0.009, yTop - 0.118, z); dummy.updateMatrix(); tails.setMatrixAt(ti++, dummy.matrix);
        dummy.rotation.set(-tilt, rot + 1.8, -tilt * 0.7);
        dummy.position.set(x + 0.009, yBot + 0.118, z); dummy.updateMatrix(); tails.setMatrixAt(ti++, dummy.matrix);
      } else {
        const dir = baseY >= 0 ? 1 : -1;
        const yA = baseY + ripple * 0.65;
        const yB = baseY + dir * 0.11 + ripple * 0.65;
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.position.set(x, yA, z); dummy.updateMatrix(); headsTop.setMatrixAt(i, dummy.matrix);
        dummy.position.set(x, yB, z); dummy.updateMatrix(); headsBot.setMatrixAt(i, dummy.matrix);
        dummy.rotation.set(0.06 * Math.sin(clockSec * 1.5 + i), rot, 0);
        dummy.position.set(x - 0.007, 0.5 * (yA + yB), z); dummy.updateMatrix(); tails.setMatrixAt(ti++, dummy.matrix);
        dummy.rotation.set(-0.06 * Math.sin(clockSec * 1.5 + i), rot + 2.0, 0);
        dummy.position.set(x + 0.007, 0.5 * (yA + yB), z); dummy.updateMatrix(); tails.setMatrixAt(ti++, dummy.matrix);
      }
    }
    headsTop.instanceMatrix.needsUpdate = true;
    headsBot.instanceMatrix.needsUpdate = true;
    tails.instanceMatrix.needsUpdate = true;
  }

  // GPU-instanced bi-lobed 80S Ribosome cloud (60S large subunit + 40S small cap) anchored onto Rough ER membranes!
  function buildRibosomeCloud(entries) {
    if (!entries || entries.length < 6) return null;
    const count = Math.floor(entries.length / 6);
    const group = new THREE.Group();
    const geom60 = new THREE.SphereGeometry(0.0115, 7, 5);
    const geom40 = new THREE.SphereGeometry(0.0082, 6, 4);
    const mat60 = new THREE.MeshPhysicalMaterial({
      color: 0x9ef5ea, roughness: 0.30, metalness: 0.0, sheen: 0.25, sheenColor: new THREE.Color(0xe6fffb),
      clippingPlanes: [slicePlane], clipShadows: true
    });
    const mat40 = new THREE.MeshPhysicalMaterial({
      color: 0xd9fff8, roughness: 0.26, metalness: 0.0,
      clippingPlanes: [slicePlane], clipShadows: true
    });
    const inst60 = new THREE.InstancedMesh(geom60, mat60, count);
    const inst40 = new THREE.InstancedMesh(geom40, mat40, count);
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const nrm = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const o = i * 6;
      pos.set(entries[o], entries[o + 1], entries[o + 2]);
      nrm.set(entries[o + 3], entries[o + 4], entries[o + 5]).normalize();
      m.makeTranslation(pos.x, pos.y, pos.z);
      inst60.setMatrixAt(i, m);
      m.makeTranslation(pos.x + nrm.x * 0.009, pos.y + nrm.y * 0.009, pos.z + nrm.z * 0.007 + 0.004);
      inst40.setMatrixAt(i, m);
    }
    inst60.instanceMatrix.needsUpdate = true;
    inst40.instanceMatrix.needsUpdate = true;
    group.add(inst60, inst40);
    return { group, parentName: 'Nissl_bodies', inst60, inst40, geom60, geom40, mat60, mat40 };
  }

  function prepareLoadedScene(scaleId, gltfScene) {
    gltfScene.updateMatrixWorld(true);
    const byName = new Map();
    const basePos = new Map();
    const extras = {};
    const anchors = new Map();
    const frontDir = new THREE.Vector3(0.15, 0.18, 1).normalize();
    const ray = new THREE.Raycaster();
    const fluidList = [];

    gltfScene.traverse(obj => {
      if (!obj.isMesh) return;
      byName.set(obj.name, obj);
      basePos.set(obj.name, obj.position.clone());
      if (obj.userData.axon_path) extras.axonPath = chunkVec3(obj.userData.axon_path);
      if (obj.userData.signal_path) extras.signalPath = chunkVec3(obj.userData.signal_path);
      if (obj.userData.stem_path) extras.stemPath = chunkVec3(obj.userData.stem_path);
      if (obj.userData.branch_paths) extras.branchPaths = obj.userData.branch_paths.map(chunkVec3);
      if (obj.userData.apical_path) extras.apicalPath = chunkVec3(obj.userData.apical_path);
      if (obj.userData.climbing_path) extras.climbingPath = chunkVec3(obj.userData.climbing_path);
      if (obj.userData.varicosity_sites) extras.varicositySites = chunkVec3(obj.userData.varicosity_sites);
      if (obj.userData.varicosity_u) extras.varicosityU = obj.userData.varicosity_u;
      if (obj.userData.dendrite_paths) extras.dendritePaths = obj.userData.dendrite_paths.map(chunkVec3);
      if (obj.userData.node_centers) extras.nodeCenters = chunkVec3(obj.userData.node_centers);
      if (obj.userData.node_wave_u) extras.nodeWaveU = obj.userData.node_wave_u;
      if (obj.userData.internode2_x) {
        extras.internode2X = obj.userData.internode2_x;
        myelinPeelUniforms.uInternodeMinX.value = obj.userData.internode2_x[0];
        myelinPeelUniforms.uInternodeMaxX.value = obj.userData.internode2_x[1];
      }
      if (obj.userData.terminal_paths) extras.terminalPaths = obj.userData.terminal_paths.map(chunkVec3);
      if (obj.userData.cav_sites) extras.cavSites = chunkVec2(obj.userData.cav_sites);
      if (obj.userData.reuptake_sites) extras.reuptakeSites = chunkVec2(obj.userData.reuptake_sites);
      if (obj.userData.enzyme_sites) extras.enzymeSites = chunkVec3(obj.userData.enzyme_sites);
      if (obj.userData.eaat_sites) extras.eaatSites = chunkVec3(obj.userData.eaat_sites);
      if (obj.userData.synaptotagmin_sites) extras.synaptotagminSites = chunkVec3(obj.userData.synaptotagmin_sites);
      if (typeof obj.userData.pump_x === 'number') extras.pumpX = obj.userData.pump_x;
      if (obj.userData.atp_pocket) extras.atpPocket = new THREE.Vector3(...obj.userData.atp_pocket);
      if (typeof obj.userData.pore_x === 'number') {
        if (obj.name === 'K_leak_channel') extras.kLeakX = obj.userData.pore_x;
        else if (obj.name === 'Voltage_gated_Na_channel') extras.navX = obj.userData.pore_x;
        else if (obj.name === 'Voltage_gated_K_channel') extras.kvX = obj.userData.pore_x;
      }
      if (obj.userData.receptor_site) {
        extras.receptorSites ||= [];
        extras.receptorSites.push(new THREE.Vector3(...obj.userData.receptor_site));
      }
      if (obj.userData.binding_sites) {
        extras.bindingSites ||= [];
        extras.bindingSites.push(...chunkVec3(obj.userData.binding_sites));
      }
      if (obj.userData.fusion_site) extras.fusionSite = new THREE.Vector3(...obj.userData.fusion_site);

      if (obj.userData.mrna_paths) extras.mrnaPaths = obj.userData.mrna_paths.map(chunkVec3);
      if (obj.userData.copii_paths) extras.copiiPaths = obj.userData.copii_paths.map(chunkVec3);
      if (obj.userData.secretory_paths) extras.secretoryPaths = obj.userData.secretory_paths.map(chunkVec3);
      if (obj.userData.autophagy_paths) extras.autophagyPaths = obj.userData.autophagy_paths.map(chunkVec3);
      if (obj.userData.atp_sites) extras.atpSites = chunkVec3(obj.userData.atp_sites);
      if (obj.userData.mam_sites) extras.mamSites = chunkVec3(obj.userData.mam_sites);
      if (obj.userData.ribosome_instances?.length) {
        const rc = buildRibosomeCloud(obj.userData.ribosome_instances);
        if (rc) {
          gltfScene.add(rc.group);
          ribosomeClouds.set(scaleId, rc);
        }
      }
      if (obj.userData.lipid_instances?.length) {
        const fb = buildFluidBilayer(scaleId, obj.userData.lipid_instances, 'membrane');
        if (fb) fluidList.push(fb);
      }
      if (obj.userData.pre_lipid_instances?.length) {
        const fb = buildFluidBilayer(scaleId, obj.userData.pre_lipid_instances, 'synapse-pre');
        if (fb) fluidList.push(fb);
      }
      if (obj.userData.post_lipid_instances?.length) {
        const fb = buildFluidBilayer(scaleId, obj.userData.post_lipid_instances, 'synapse-post');
        if (fb) fluidList.push(fb);
      }

      const mats = [].concat(obj.material).map(m => toBiologicalPhysicalMat(m, obj, scaleId));
      obj.material = Array.isArray(obj.material) ? mats : mats[0];

      if (STUDIO_PARTS[obj.name]) {
        let local;
        if (Array.isArray(obj.userData.pin_anchor) && obj.userData.pin_anchor.length === 3) {
          local = obj.worldToLocal(new THREE.Vector3(...obj.userData.pin_anchor));
        } else {
          const box = new THREE.Box3().setFromObject(obj);
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          const probeOrigin = center.clone().addScaledVector(frontDir, Math.max(size.length(), 0.5) * 1.4);
          ray.set(probeOrigin, center.clone().sub(probeOrigin).normalize());
          const hit = ray.intersectObject(obj, false)[0];
          local = obj.worldToLocal(hit ? hit.point.clone() : center.clone());
        }
        let localMorph = null;
        if (Array.isArray(obj.userData.pin_anchor_morph) && obj.userData.pin_anchor_morph.length === 3) {
          localMorph = obj.worldToLocal(new THREE.Vector3(...obj.userData.pin_anchor_morph));
        }
        anchors.set(obj.name, { mesh: obj, local, localMorph });
      }
    });

    for (const fb of fluidList) gltfScene.add(fb.group);
    fluidBilayers.set(scaleId, fluidList);

    gltfScene.visible = false;
    scene.add(gltfScene);
    models.set(scaleId, gltfScene);
    meshMaps.set(scaleId, byName);
    basePositions.set(scaleId, basePos);
    scaleExtras.set(scaleId, extras);
    anchorCache.set(scaleId, anchors);
    return gltfScene;
  }

  function chunkVec3(arr) {
    const out = [];
    for (let i = 0; i < arr.length; i += 3) out.push(new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2]));
    return out;
  }
  function chunkVec2(arr) {
    const out = [];
    for (let i = 0; i < arr.length; i += 2) out.push([arr[i], arr[i + 1]]);
    return out;
  }

  const loadingPromises = new Map();
  async function ensureScale(scaleKey) {
    if (models.has(scaleKey)) return models.get(scaleKey);
    if (!loadingPromises.has(scaleKey)) {
      const assetPath = scaleKey.startsWith('type:')
        ? getNeuronType(scaleKey.slice(5)).asset
        : STUDIO_SCALES.find(s => s.id === scaleKey)?.asset;
      if (!assetPath) return null;
      const promise = loader.loadAsync(organAssetUrl(assetPath)).then(gltf => {
        if (disposed) {
          disposeGroup(gltf.scene);
          return null;
        }
        return prepareLoadedScene(scaleKey, gltf.scene);
      });
      loadingPromises.set(scaleKey, promise);
    }
    return loadingPromises.get(scaleKey);
  }

  function setActiveScale(scaleId, withVeil = false) {
    const prevKey = activeKey();
    activeScale = scaleId;
    const nextKey = activeKey();
    if (withVeil && prevKey !== nextKey && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      clearTimeout(veilTimer);
      scaleVeil.style.transition = 'none';
      scaleVeil.style.opacity = '0.80';
      veilTimer = setTimeout(() => {
        scaleVeil.style.transition = 'opacity 260ms ease';
        scaleVeil.style.opacity = '0';
      }, 24);
    }
    fitShadowFrustum(scaleId);
    const ex = scaleExtras.get(nextKey);
    if (ex?.internode2X) {
      myelinPeelUniforms.uInternodeMinX.value = ex.internode2X[0];
      myelinPeelUniforms.uInternodeMaxX.value = ex.internode2X[1];
    }
    for (const [id, group] of models) group.visible = (id === nextKey);
    for (const [id, pool] of Object.entries(pools)) pool.root.visible = (id === scaleId);
    polarityGroup.visible = scaleId === 'membrane';
    rebuildPins();
    applySelectionStyling();
  }

  function rebuildPins() {
    pinOverlay.replaceChildren();
    pins.clear();
    hudBoxesDirty = true;
    const anchors = anchorCache.get(activeKey());
    if (!anchors) return;
    for (const [name, anchor] of anchors) {
      const info = STUDIO_PARTS[name];
      if (!info) continue;
      if (/_R$|_1$|_0$|_2$/.test(name) && name !== 'Ligand_gated_receptor_1' && name !== selectedPart) continue;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'ns-pin';
      el.style.setProperty('--ns-role', ROLE_COLORS[info.role] || '#c3dfcc');
      const leader = document.createElement('i');
      leader.className = 'ns-pin-leader';
      const tag = document.createElement('span');
      tag.className = 'ns-pin-tag';
      tag.textContent = info.title;
      el.append(leader, tag);
      el.onclick = ev => {
        ev.stopPropagation();
        selectPart(name);
      };
      pinOverlay.append(el);
      pins.set(name, { el, leader, tag, anchor, occluded: false, w: 0, h: 0 });
    }
  }

  function applySelectionStyling() {
    const key = activeKey();
    const meshes = meshMaps.get(key);
    if (!meshes) return;
    const isSpecialized = key.startsWith('type:');
    const isSomaScale = key === 'soma';
    const somaPath = isSomaScale ? (SOMA_PATHWAYS.find(p => p.id === activeSomaPathway) || SOMA_PATHWAYS[0]) : null;
    const stage = isSpecialized
      ? sampleNeuronTypeElectrophysiology(activeNeuronType, activeTime, neuronSubMode, { drug: activeDrug, condition: activeCondition, myelinPeel }).stage
      : STUDIO_STAGES[sampleElectrophysiology(activeTime, activeCondition, { drug: activeDrug, myelinPeel }).stageIdx];
    const focusSet = isSomaScale
      ? new Set(somaPath?.parts || [])
      : new Set(stage?.focusParts || []);
    const somaDimOthers = isSomaScale && Boolean(somaPath?.parts) && !selectedPart && !quizTarget;
    const isOuterShell = name => name === 'Cell_body_Soma' || name === 'Presynaptic_terminal' || name === 'Postsynaptic_membrane' || name === 'Schwann_cells' || name === 'Satellite_glial_cells';

    for (const [name, mesh] of meshes) {
      const isSelected = name === selectedPart;
      const isHovered = name === hoveredPart && !isSelected;
      const isQuizHit = Boolean(quizTarget) && name === quizTarget;
      const isIsolated = Boolean(isolatedPart);
      mesh.visible = isIsolated ? name === isolatedPart : true;

      const inStageFocus = !quizTarget && focusSet.has(name);
      for (const mat of [].concat(mesh.material)) {
        if (quizTarget) {
          if (isQuizHit) {
            mat.emissive.set('#ffcf54');
            mat.emissiveIntensity = 0.72;
          } else {
            mat.emissive.setHex(0);
            mat.emissiveIntensity = 0.0;
          }
        } else if (isSelected) {
          mat.emissive.set('#ffc563');
          mat.emissiveIntensity = 0.56;
        } else if (isHovered) {
          mat.emissive.set('#7be0c8');
          mat.emissiveIntensity = 0.30;
        } else if (inStageFocus && !selectedPart) {
          mat.emissive.set(isSomaScale ? '#368a76' : '#2c6658');
          mat.emissiveIntensity = isSomaScale ? 0.24 : 0.20;
        } else {
          mat.emissive.copy(mat.userData.baseEmissive);
          mat.emissiveIntensity = mat.userData.baseEmissiveIntensity;
        }

        // Transparency rules: quiz neutral dim, selection ghosting, Soma pathway filter, cutaway X-ray slider
        if (selectedPart && !isSelected && !isIsolated) {
          mat.transparent = true;
          mat.opacity = 0.30;
        } else if (quizTarget && !isQuizHit) {
          mat.transparent = true;
          mat.opacity = Math.min(mat.userData.baseOpacity, 0.55);
        } else if (somaDimOthers && !inStageFocus && name !== 'Cytoplasm_gel') {
          mat.transparent = true;
          mat.opacity = name === 'Cell_body_Soma' ? 0.22 : 0.26;
        } else if (cutawayOpacity < 0.99 && isOuterShell(name)) {
          mat.transparent = true;
          mat.opacity = Math.min(mat.userData.baseOpacity, cutawayOpacity);
        } else {
          mat.transparent = mat.userData.baseTransparent;
          mat.opacity = mat.userData.baseOpacity;
        }
        mat.depthWrite = !mat.transparent || mat.opacity >= 0.85;
      }
    }
    const rc = ribosomeClouds.get(key);
    if (rc) {
      const nisslMesh = meshes.get('Nissl_bodies');
      rc.group.visible = nisslMesh ? nisslMesh.visible : true;
    }
  }

  function setIon(poolMesh, idx, x, y, z, scale = 1.0, quat = null) {
    dummy.position.set(x, y, z);
    if (quat) dummy.quaternion.copy(quat);
    else dummy.quaternion.identity();
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    poolMesh.setMatrixAt(idx, dummy.matrix);
  }

  function samplePath(pts, frac) {
    if (!pts || pts.length < 2) return scratchTmp.set(0, 0, 0);
    const u = Math.max(0, Math.min(1, frac)) * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(u));
    return scratchTmp.copy(pts[i]).lerp(pts[i + 1], u - i);
  }

  function samplePathQuat(pts, frac) {
    if (!pts || pts.length < 2) return scratchQuat.identity();
    const u = Math.max(0, Math.min(1, frac)) * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(u));
    scratchTan.subVectors(pts[i + 1], pts[i]);
    if (scratchTan.lengthSq() < 1e-8) return scratchQuat.identity();
    return scratchQuat.setFromUnitVectors(unitX, scratchTan.normalize());
  }

  function updateDrugMarkers(scaleId, extras, clockSec) {
    for (const p of drugPlugs) p.visible = false;
    if (activeDrug === 'none') return;
    const pulse = 0.92 + 0.16 * Math.sin(clockSec * 5.0);
    const place = (i, x, y, z, sc = 1.0) => {
      const p = drugPlugs[i];
      if (!p) return;
      p.visible = true;
      p.position.set(x, y, z);
      p.rotation.set(clockSec * 0.8, clockSec * 1.1, 0);
      p.scale.setScalar(sc * pulse);
    };
    if (scaleId === 'membrane') {
      if (activeDrug === 'ttx') place(0, extras.navX ?? 0.30, 0.30, 0.04, 1.35);
      else if (activeDrug === 'tea') place(0, extras.kvX ?? 0.96, 0.28, 0.04, 1.35);
      else if (activeDrug === 'ouabain') place(0, (extras.pumpX ?? -0.96) + 0.02, 0.32, 0.06, 1.45);
    } else if (scaleId === 'synapse') {
      if (activeDrug === 'botulinum') {
        const sts = extras.synaptotagminSites || [];
        sts.slice(0, 2).forEach((s, i) => place(i, s.x, s.y + 0.06, s.z + 0.04, 1.1));
      } else if (activeDrug === 'cnqx') {
        const bs = extras.bindingSites || [];
        bs.slice(0, 6).forEach((b, i) => place(i, b.x, b.y + 0.01, b.z + 0.02, 0.72));
      } else if (activeDrug === 'achei') {
        const ez = extras.enzymeSites || [];
        ez.slice(0, 3).forEach((e, i) => place(i, e.x, e.y + 0.03, e.z + 0.03, 0.95));
      }
    } else if (scaleId === 'cell' && activeDrug === 'ttx') {
      place(0, -1.14, 0.08, 0.06, 1.25);
      (extras.nodeCenters || []).slice(0, 3).forEach((nc, i) => place(i + 1, nc.x, nc.y + 0.08, nc.z + 0.05, 1.0));
    }
  }

  function applyExplode(scaleId) {
    const meshes = meshMaps.get(scaleId);
    const bases = basePositions.get(scaleId);
    if (!meshes || !bases) return;
    for (const [name, mesh] of meshes) {
      const bp = bases.get(name);
      if (!bp) continue;
      const off = EXPLODE_OFFSETS[name];
      if (off && explodeAmount > 0.001) {
        mesh.position.set(bp.x + off[0] * explodeAmount, bp.y + off[1] * explodeAmount, bp.z + off[2] * explodeAmount);
      } else {
        mesh.position.copy(bp);
      }
    }
    // Keep GPU-instanced fluid bilayer sheets locked to their parent membrane during Exploded View!
    const fbs = fluidBilayers.get(scaleId);
    if (fbs) {
      for (const fb of fbs) {
        if (fb.parentName) {
          const off = EXPLODE_OFFSETS[fb.parentName];
          if (off && explodeAmount > 0.001) {
            fb.group.position.set(off[0] * explodeAmount, off[1] * explodeAmount, off[2] * explodeAmount);
          } else {
            fb.group.position.set(0, 0, 0);
          }
        }
      }
    }
    const rc = ribosomeClouds.get(scaleId);
    if (rc) {
      const off = EXPLODE_OFFSETS[rc.parentName];
      if (off && explodeAmount > 0.001) {
        rc.group.position.set(off[0] * explodeAmount, off[1] * explodeAmount, off[2] * explodeAmount);
      } else {
        rc.group.position.set(0, 0, 0);
      }
    }
  }
  function updateSimulation(t, cond, clockSec) {
    activeTime = t;
    activeCondition = cond;
    const effectivePeel = Math.max(myelinPeel, cond === 'demyelinated' ? 1.0 : 0.0);
    myelinPeelUniforms.uMyelinPeel.value = effectivePeel;

    // Specialized human neuron types (Pseudounipolar, Bipolar, Anaxonic, Pyramidal, Purkinje, Interneuron, Autonomic)
    const key = activeKey();
    if (key.startsWith('type:')) {
      const meshes = meshMaps.get(key);
      if (!meshes) return;
      applyExplode(key);
      const extras = scaleExtras.get(key) || {};
      const motionClock = isPlaying ? clockSec : (clockSec + ambientClock * 0.22);
      const tState = sampleNeuronTypeElectrophysiology(activeNeuronType, t, neuronSubMode, {
        drug: activeDrug,
        condition: cond,
        myelinPeel: effectivePeel
      });

      // Place 3D magenta drug plugs on specialized spiking neurons (zero plugs when TTX spares graded Bipolar/Anaxonic!)
      for (const p of drugPlugs) p.visible = false;
      if (activeDrug !== 'none') {
        const pulse = 0.92 + 0.16 * Math.sin(ambientClock * 5.0);
        const placePlug = (i, x, y, z, sc = 1.0) => {
          const p = drugPlugs[i];
          if (!p) return;
          p.visible = true;
          p.position.set(x, y, z);
          p.rotation.set(ambientClock * 0.8, ambientClock * 1.1, 0);
          p.scale.setScalar(sc * pulse);
        };
        if (activeDrug === 'ttx' && !tState.isGraded) {
          if (extras.nodeCenters?.length) {
            extras.nodeCenters.slice(0, 3).forEach((nc, idx) => placePlug(idx, nc.x, nc.y + 0.08, nc.z + 0.06, 1.05));
          } else if (extras.signalPath?.length) {
            const p0 = samplePath(extras.signalPath, 0.30);
            placePlug(0, p0.x, p0.y + 0.08, p0.z + 0.06, 1.15);
          }
        } else if (activeDrug === 'botulinum') {
          if (extras.varicositySites?.length) {
            extras.varicositySites.slice(0, 3).forEach((vs, idx) => placePlug(idx, vs.x, vs.y + 0.07, vs.z + 0.06, 0.90));
          } else if (extras.signalPath?.length) {
            const pe = extras.signalPath[extras.signalPath.length - 1];
            placePlug(0, pe.x, pe.y + 0.08, pe.z + 0.06, 1.15);
          }
        }
      }

      // Specialized 3D structural morph targets (DRG Pacinian compression + Autonomic smooth muscle contraction!)
      const pacMesh = meshes.get('Sensory_receptor_ending');
      if (pacMesh?.morphTargetInfluences) pacMesh.morphTargetInfluences[0] = tState.pacinianCompress || 0.0;
      const smMesh = meshes.get('Smooth_muscle_effector');
      if (smMesh?.morphTargetInfluences) smMesh.morphTargetInfluences[0] = tState.muscleContract || 0.0;

      waveUniforms.uWaveU.value = tState.waveU;
      waveUniforms.uWaveWidth.value = tState.waveWidth;
      waveUniforms.uWaveStrength.value = tState.waveStrength;
      waveUniforms.uWaveColor.value.set(cond === 'inhibitory' ? '#5e95ff' : tState.isGraded ? '#6ef2d6' : '#ffcb59');
      waveUniforms.uHyperU.value = tState.hyperU;
      waveUniforms.uHyperStrength.value = tState.hyperStrength;
      waveUniforms.uLeakU.value = tState.leakU ?? 0.50;
      waveUniforms.uLeakStrength.value = tState.leakStrength || 0.0;
      waveUniforms.uBypassStem.value = tState.shaderMode === 'bypass_t_junction' ? 1.0 : 0.0;
      waveUniforms.uTagGlow.value = tState.tagGlow || 0.0;

      const cellPool = pools.cell;
      cellPool.na.mesh.visible = true;
      cellPool.k.mesh.visible = true;
      cellPool.pulse.mesh.visible = true;
      cellPool.vesicle.mesh.visible = true;
      cellPool.retro.mesh.visible = false;

      let naCount = 0, kCount = 0, pulseCount = 0, vesCount = 0;
      const sigPath = extras.signalPath || [];
      const branchPaths = extras.branchPaths || [];
      const nodeCenters = extras.nodeCenters || [];
      const nodeWaveU = extras.nodeWaveU || [];
      const apicalPath = extras.apicalPath || [];
      const climbingPath = extras.climbingPath || [];
      const varSites = extras.varicositySites || [];
      const varU = extras.varicosityU || [];

      if (sigPath.length && (tState.isGraded || tState.firesSpike)) {
        const count = tState.isGraded ? 20 : 30;
        const maxFrac = tState.demyelBlocked ? 0.48 : 1.0;
        for (let i = 0; i < count; i++) {
          const frac = ((motionClock * (activeNeuronType === 'autonomic' ? 0.34 : 0.62) + i / count) % 1) * maxFrac;
          const p = samplePath(sigPath, frac);
          const qTan = samplePathQuat(sigPath, frac);
          const nearWave = Math.exp(-((frac - tState.waveU) ** 2) / (tState.isGraded ? 0.032 : 0.008));
          const decay = activeNeuronType === 'anaxonic' ? Math.exp(-frac * 1.15) : 1.0;
          const sc = (0.28 + 0.96 * nearWave) * decay;
          if (tState.isGraded) setIon(cellPool.k.mesh, kCount++, p.x, p.y, p.z + 0.04, sc);
          else setIon(cellPool.pulse.mesh, pulseCount++, p.x, p.y, p.z + 0.03, sc, qTan);
        }
      }

      // Radial demyelination leak bursts on demyelinated DRG / Pyramidal / Purkinje!
      if (tState.demyelBlocked && sigPath.length && tState.leakStrength > 0.1) {
        for (let i = 0; i < 12; i++) {
          const fLeak = (motionClock * 0.95 + i / 12) % 1;
          const p = samplePath(sigPath, 0.42 + (i / 11) * 0.12);
          const ang = i * 2.39996 + motionClock * 0.7;
          const rad = 0.07 + 0.30 * fLeak;
          const sc = Math.sin(Math.PI * fLeak) * 0.92;
          if (kCount < cellPool.k.count) setIon(cellPool.k.mesh, kCount++, p.x, p.y + Math.cos(ang) * rad, p.z + Math.sin(ang) * rad, sc);
        }
      }

      // Bidirectional anaxonic radial spread (respects clicked activeStimBranch!) OR interneuron basket fanout
      if (branchPaths.length && (tState.isGraded || tState.firesSpike)) {
        const isAnax = activeNeuronType === 'anaxonic';
        const stimIdx = (isAnax && activeStimBranch >= 0 && activeStimBranch < branchPaths.length) ? activeStimBranch : 0;
        for (let b = 0; b < branchPaths.length; b++) {
          const bp = branchPaths[b];
          for (let j = 0; j < 3; j++) {
            const frac = (motionClock * (isAnax ? 0.42 : 0.72) + (b * 0.17 + j * 0.33)) % 1;
            const rev = isAnax && b === stimIdx;
            const p = samplePath(bp, rev ? 1.0 - frac : frac);
            const qTan = samplePathQuat(bp, rev ? 1.0 - frac : frac);
            const sc = isAnax ? ((rev ? 1.05 : 0.72) * Math.exp(-frac * (rev ? 0.55 : 1.45)) * Math.sin(Math.PI * frac)) : (0.78 * Math.sin(Math.PI * frac));
            if (isAnax && kCount < cellPool.k.count) setIon(cellPool.k.mesh, kCount++, p.x, p.y, p.z + 0.04, sc);
            else if (!isAnax && pulseCount < cellPool.pulse.count) setIon(cellPool.pulse.mesh, pulseCount++, p.x, p.y, p.z + 0.03, sc, qTan);
          }
        }
      }

      if (apicalPath.length && tState.tagGlow > 0.05) {
        for (let i = 0; i < 12; i++) {
          if (naCount >= cellPool.na.count) break;
          const frac = (motionClock * 0.55 + i / 12) % 1;
          const p = samplePath(apicalPath, frac);
          setIon(cellPool.na.mesh, naCount++, p.x + 0.03 * Math.sin(i), p.y, p.z + 0.05, Math.sin(Math.PI * frac) * tState.tagGlow * 0.95);
        }
      }

      if (climbingPath.length && tState.tagGlow > 0.05) {
        for (let i = 0; i < 14; i++) {
          if (naCount >= cellPool.na.count) break;
          const frac = (motionClock * 0.85 + i / 14) % 1;
          const p = samplePath(climbingPath, frac);
          setIon(cellPool.na.mesh, naCount++, p.x, p.y, p.z + 0.04, Math.sin(Math.PI * frac) * tState.tagGlow * 1.05);
        }
      }

      if (tState.firesSpike) {
        nodeCenters.forEach((nc, idx) => {
          if (tState.demyelBlocked && idx > 0) return;
          const nu = nodeWaveU[idx] ?? 0.55;
          const prox = 0.25 + 0.95 * Math.exp(-((tState.waveU - nu) ** 2) / 0.005);
          for (let j = 0; j < 6; j++) {
            if (naCount >= cellPool.na.count) break;
            const ang = (j / 6) * Math.PI * 2 + motionClock * 1.9;
            const r = 0.20 * (1 - ((motionClock * 1.1 + j / 6) % 1));
            setIon(cellPool.na.mesh, naCount++, nc.x, nc.y + Math.cos(ang) * r, nc.z + Math.sin(ang) * r, 0.85 * prox);
          }
        });
      }

      if (varSites.length && tState.firesSpike && activeDrug !== 'botulinum') {
        for (let vi = 0; vi < varSites.length; vi++) {
          const site = varSites[vi];
          const vu = varU[vi] ?? 0.7;
          const release = Math.exp(-((tState.waveU - vu) ** 2) / 0.012);
          if (release < 0.08) continue;
          for (let j = 0; j < 3; j++) {
            if (vesCount >= cellPool.vesicle.count) break;
            const f = (motionClock * 0.85 + vi * 0.13 + j * 0.33) % 1;
            const ang = vi * 1.7 + j * 2.1;
            setIon(cellPool.vesicle.mesh, vesCount++,
              site.x + 0.16 * f * Math.cos(ang),
              site.y - 0.32 * f,
              site.z + 0.12 * f * Math.sin(ang),
              Math.sin(Math.PI * f) * release * 1.05);
          }
        }
      }

      for (let i = naCount; i < cellPool.na.count; i++) setIon(cellPool.na.mesh, i, 0, 0, 0, 0);
      for (let i = kCount; i < cellPool.k.count; i++) setIon(cellPool.k.mesh, i, 0, 0, 0, 0);
      for (let i = pulseCount; i < cellPool.pulse.count; i++) setIon(cellPool.pulse.mesh, i, 0, 0, 0, 0);
      for (let i = vesCount; i < cellPool.vesicle.count; i++) setIon(cellPool.vesicle.mesh, i, 0, 0, 0, 0);
      cellPool.na.mesh.instanceMatrix.needsUpdate = true;
      cellPool.k.mesh.instanceMatrix.needsUpdate = true;
      cellPool.pulse.mesh.instanceMatrix.needsUpdate = true;
      cellPool.vesicle.mesh.instanceMatrix.needsUpdate = true;
      return;
    }

    waveUniforms.uBypassStem.value = 0.0;
    waveUniforms.uTagGlow.value = 0.0;

    const storyState = sampleElectrophysiology(t, cond, { drug: activeDrug, myelinPeel: effectivePeel });
    const state = labState ? {
      ...storyState,
      ...labState,
      stageIdx: activeScale === 'cell' ? (labState.firesSpike ? 5 : 2) : activeScale === 'membrane' ? (labState.mGate > 0.25 ? 3 : 4) : (labState.receptorOpen > 0.15 ? 7 : 6),
      local: 0.5,
      stage: storyState.stage
    } : storyState;

    const targetScale = state.stage.scale;
    if (!labState && models.has(targetScale) && activeScale !== targetScale && autoFollow) {
      setActiveScale(targetScale, isPlaying);
      callbacks.onScaleChange?.(targetScale);
    }

    // Smooth microscopic approach dive before cross-scale transitions during guided playback
    if (!labState && isPlaying && autoFollow && !userMoved && !cameraMoving) {
      if (state.stageIdx === 2 && state.local > 0.80) {
        const dive = (state.local - 0.80) / 0.20;
        scratchDivePos.set(-1.42, 0.20, THREE.MathUtils.lerp(2.35, 1.45, dive));
        scratchDiveTgt.set(-1.48, 0.01, 0.0);
        camera.position.lerp(scratchDivePos, 0.08);
        controls.target.lerp(scratchDiveTgt, 0.08);
      } else if (state.stageIdx === 5 && state.reachesNode2 && state.local > 0.80) {
        const dive = (state.local - 0.80) / 0.20;
        scratchDivePos.set(THREE.MathUtils.lerp(0.68, 2.85, dive), THREE.MathUtils.lerp(0.48, 0.20, dive), THREE.MathUtils.lerp(3.45, 1.55, dive));
        scratchDiveTgt.set(THREE.MathUtils.lerp(0.68, 3.36, dive), 0.10, 0.08);
        camera.position.lerp(scratchDivePos, 0.08);
        controls.target.lerp(scratchDiveTgt, 0.08);
      }
    }

    const meshes = meshMaps.get(activeScale);
    if (!meshes) return;
    applyExplode(activeScale);

    // Animate GPU-instanced fluid bilayer thermal ripple
    const fbs = fluidBilayers.get(activeScale);
    if (fbs) {
      for (const fb of fbs) animateFluidBilayer(fb, ambientClock);
    }

    const extras = scaleExtras.get(activeScale) || {};
    updateDrugMarkers(activeScale, extras, ambientClock);

    const motionClock = isPlaying || labState ? clockSec : (clockSec + ambientClock * 0.18);

    // 1. CELL SCALE ANIMATION
    if (activeScale === 'cell') {
      const axonPath = extras.axonPath || [];
      const dendPaths = extras.dendritePaths || [];
      const nodeCenters = extras.nodeCenters || [];
      const nodeWaveU = extras.nodeWaveU || [0.522, 0.625, 0.735];
      const termPaths = extras.terminalPaths || [];
      const cellPool = pools.cell;
      cellPool.na.mesh.visible = true;
      cellPool.k.mesh.visible = true;
      cellPool.pulse.mesh.visible = true;
      cellPool.vesicle.mesh.visible = true;
      cellPool.retro.mesh.visible = true;

      const upInputs = meshes.get('Upstream_presynaptic_inputs');
      const nodalNavMesh = meshes.get('Nodal_ion_channels');
      const juxtaKvMesh = meshes.get('Juxtaparanodal_K_channels');
      const stageFocusSet = new Set(storyState.stage?.focusParts || []);
      const setConductanceGlow = (mesh, name, hex, intensity) => {
        if (!mesh || selectedPart || quizTarget) return;
        for (const mat of [].concat(mesh.material)) {
          if (intensity > 0.01) {
            mat.emissive.set(hex);
            mat.emissiveIntensity = intensity;
          } else if (stageFocusSet.has(name)) {
            mat.emissive.set('#2c6658');
            mat.emissiveIntensity = 0.20;
          } else {
            mat.emissive.copy(mat.userData.baseEmissive);
            mat.emissiveIntensity = mat.userData.baseEmissiveIntensity;
          }
        }
      };

      const isBlocked = !state.reachesNode2;
      if (labState) {
        // Live Hodgkin-Huxley sandbox wave propagation!
        if (labState.waveFrontU > 0) {
          waveUniforms.uWaveU.value = labState.waveFrontU;
          waveUniforms.uWaveWidth.value = 0.055;
          waveUniforms.uWaveStrength.value = labState.waveBlocked ? 0.45 : 1.35;
          waveUniforms.uWaveColor.value.set('#ffcb59');
          waveUniforms.uHyperU.value = labState.waveFrontU - 0.09;
          waveUniforms.uHyperStrength.value = 0.62;
          waveUniforms.uLeakU.value = 0.56;
          waveUniforms.uLeakStrength.value = labState.waveBlocked ? 1.1 : 0;
        } else {
          const depol = (labState.vm + 70) / 100;
          waveUniforms.uWaveU.value = 0.34;
          waveUniforms.uWaveWidth.value = 0.14;
          waveUniforms.uWaveStrength.value = Math.abs(depol) * 0.95;
          waveUniforms.uWaveColor.value.set(depol < -0.02 ? '#5e95ff' : '#ffbe52');
          waveUniforms.uHyperStrength.value = 0;
          waveUniforms.uLeakStrength.value = 0;
        }
      } else if (state.stageIdx === 1) {
        // Centripetal graded potential wave sweeping strictly along dendrites [0.02 -> 0.25] (zero AIS bleed!)
        const p = state.local;
        waveUniforms.uWaveU.value = 0.02 + 0.23 * p;
        waveUniforms.uWaveWidth.value = 0.085;
        waveUniforms.uWaveStrength.value = cond === 'inhibitory' ? 0.72 : 0.95 * (1 - 0.25 * p);
        waveUniforms.uWaveColor.value.set(cond === 'inhibitory' ? '#5e95ff' : '#ffba49');
        waveUniforms.uHyperStrength.value = 0;
        waveUniforms.uLeakStrength.value = 0;
        setConductanceGlow(upInputs, 'Upstream_presynaptic_inputs', cond === 'inhibitory' ? '#5c9bff' : '#ffb44d', 0.26 + 0.40 * (0.5 + 0.5 * Math.sin(motionClock * 5.0)));
      } else if (state.stageIdx === 2) {
        const p = state.local;
        waveUniforms.uWaveU.value = 0.25 + 0.14 * p;
        waveUniforms.uWaveWidth.value = 0.080;
        waveUniforms.uWaveStrength.value = (cond === 'subthreshold' || activeDrug === 'ttx') ? 0.42 * (1 - p) : cond === 'inhibitory' ? 0.50 : 0.55 + 0.92 * p;
        waveUniforms.uWaveColor.value.set(cond === 'inhibitory' ? '#5e95ff' : '#ffd257');
        waveUniforms.uHyperStrength.value = 0;
        waveUniforms.uLeakStrength.value = 0;
      } else if (state.stageIdx === 5) {
        // True saltatory propagation: leaps swiftly between exact exported nodeWaveU positions and pauses briefly at each Node!
        const p = state.local;
        const maxU = !state.firesSpike ? 0.40 : isBlocked ? (nodeWaveU[1] - 0.03) : 0.96;
        const rawU = 0.40 + (maxU - 0.40) * p;
        // Attract wavefront gently toward actual nodes for unmistakable saltatory leap-and-regenerate cadence
        let nodePull = 0;
        for (const nu of nodeWaveU) {
          const d = rawU - nu;
          nodePull -= d * 0.36 * Math.exp(-(d * d) / 0.0018);
        }
        const wu = Math.max(0.39, Math.min(maxU, rawU + nodePull));
        waveUniforms.uWaveU.value = wu;
        waveUniforms.uWaveWidth.value = 0.052;
        waveUniforms.uWaveStrength.value = !state.firesSpike ? 0 : (isBlocked && p > 0.38 ? Math.max(0.18, 1.25 - (p - 0.38) * 2.4) : 1.35);
        waveUniforms.uWaveColor.value.set('#ffcb59');
        waveUniforms.uHyperU.value = wu - 0.095;
        waveUniforms.uHyperStrength.value = !state.firesSpike || activeDrug === 'tea' ? 0 : 0.68;
        waveUniforms.uLeakU.value = 0.57;
        waveUniforms.uLeakStrength.value = isBlocked && p > 0.22 ? 1.05 : 0;

        let navFlash = 0.0, kvFlash = 0.0;
        if (state.firesSpike) {
          for (const nu of nodeWaveU) {
            if (isBlocked && nu > nodeWaveU[0] + 0.05) continue;
            navFlash = Math.max(navFlash, 1.15 * Math.exp(-((wu - nu) ** 2) / 0.0016));
            kvFlash = Math.max(kvFlash, 0.90 * Math.exp(-((wu - (nu + 0.045)) ** 2) / 0.0022));
          }
          if (isBlocked && p > 0.22) kvFlash = Math.max(kvFlash, 0.85);
        }
        setConductanceGlow(nodalNavMesh, 'Nodal_ion_channels', '#ffd454', navFlash);
        setConductanceGlow(juxtaKvMesh, 'Juxtaparanodal_K_channels', '#45e3ff', kvFlash);
      } else {
        waveUniforms.uWaveStrength.value = Math.max(0, (state.vm + 70) / 100) * 0.65;
        waveUniforms.uWaveU.value = state.stageIdx < 3 ? 0.30 : 0.92;
        waveUniforms.uHyperStrength.value = 0;
        waveUniforms.uLeakStrength.value = 0;
      }
      if (state.stageIdx !== 1 && !labState) setConductanceGlow(upInputs, 'Upstream_presynaptic_inputs', '#000000', 0);
      if (state.stageIdx !== 5 && !labState) {
        setConductanceGlow(nodalNavMesh, 'Nodal_ion_channels', '#000000', 0);
        setConductanceGlow(juxtaKvMesh, 'Juxtaparanodal_K_channels', '#000000', 0);
      }

      // Bidirectional axonal transport along curved microtubules (anterograde kinesin + retrograde dynein!)
      let vesCount = 0, retroCount = 0;
      if (axonPath.length) {
        for (let i = 0; i < cellPool.vesicle.count; i++) {
          const frac = (motionClock * 0.09 + i / cellPool.vesicle.count) % 1;
          const p = samplePath(axonPath, frac);
          const ang = i * 2.1;
          setIon(cellPool.vesicle.mesh, vesCount++, p.x, p.y + 0.020 * Math.cos(ang), p.z + 0.018 * Math.sin(ang), 0.72 * Math.sin(Math.PI * frac));
        }
        for (let i = 0; i < cellPool.retro.count; i++) {
          const frac = 1.0 - ((motionClock * 0.065 + i / cellPool.retro.count) % 1);
          const p = samplePath(axonPath, frac);
          const ang = i * 2.6 + 1.1;
          setIon(cellPool.retro.mesh, retroCount++, p.x, p.y - 0.020 * Math.cos(ang), p.z - 0.018 * Math.sin(ang), 0.65 * Math.sin(Math.PI * frac));
        }
      }

      let naCount = 0, kCount = 0, pulseCount = 0;
      // Resting state: gentle K+ leak exclusively at unmyelinated Soma / AIS / Nodes (never through intact myelin!)
      if (state.stageIdx === 0 && !labState) {
        const leakTotal = restLeakBase.length + nodeCenters.length;
        for (let i = 0; i < 14; i++) {
          const idx = i % leakTotal;
          const spot = idx < restLeakBase.length ? restLeakBase[idx] : nodeCenters[idx - restLeakBase.length];
          const f = (motionClock * 0.38 + i / 14) % 1;
          const ang = i * 2.4;
          const r = 0.06 + 0.14 * f;
          setIon(cellPool.k.mesh, kCount++, spot.x + 0.04 * Math.sin(i), spot.y + Math.cos(ang) * r, spot.z + Math.sin(ang) * r, Math.sin(Math.PI * f) * 0.72);
        }
      }
      // Dendritic graded potentials streaming STRICTLY ALONG actual curved Blender dendrite_paths!
      if ((state.stageIdx === 1 || state.stageIdx === 2) && dendPaths.length) {
        for (let i = 0; i < 28; i++) {
          const path = dendPaths[i % dendPaths.length];
          const phase = (motionClock * 0.58 + i / 28) % 1;
          const p = samplePath(path, phase);
          const s = (cond === 'subthreshold' ? 0.68 : 1.0) * Math.sin(Math.PI * phase);
          if (cond === 'inhibitory') setIon(cellPool.k.mesh, kCount++, p.x, p.y, p.z + 0.03, s);
          else setIon(cellPool.na.mesh, naCount++, p.x, p.y, p.z + 0.03, s);
        }
      }
      // Saltatory axonal axial current + synchronized nodal Na+ influx & K+ efflux + demyelination radial leak
      if ((state.stageIdx === 5 || (labState && labState.waveFrontU > 0)) && state.firesSpike && axonPath.length) {
        const maxFrac = isBlocked ? 0.44 : 1.0;
        const activePulses = isBlocked ? 22 : cellPool.pulse.count;
        for (let i = 0; i < activePulses; i++) {
          const frac = ((motionClock * 0.78 + i / activePulses) % 1) * maxFrac;
          const p = samplePath(axonPath, frac);
          const qTan = samplePathQuat(axonPath, frac);
          const uAx = 0.30 + frac * 0.60;
          const nearActive = Math.exp(-((uAx - waveUniforms.uWaveU.value) ** 2) / 0.0055);
          setIon(cellPool.pulse.mesh, pulseCount++, p.x, p.y, p.z + 0.015, 0.42 + 1.05 * nearActive, qTan);
        }
        if (isBlocked && (labState ? labState.waveBlocked : state.local > 0.20)) {
          for (let i = 0; i < 14; i++) {
            const fLeak = (motionClock * 0.95 + i / 14) % 1;
            const segFrac = 0.37 + (i / 13) * 0.14;
            const p = samplePath(axonPath, segFrac);
            const ang = (i * 2.39996) + motionClock * 0.7;
            const rad = 0.07 + 0.34 * fLeak;
            const sc = Math.sin(Math.PI * fLeak) * 0.95;
            if (pulseCount < cellPool.pulse.count) {
              setIon(cellPool.pulse.mesh, pulseCount++, p.x, p.y + Math.cos(ang) * rad, p.z + Math.sin(ang) * rad, sc);
            }
            if (kCount < cellPool.k.count) {
              setIon(cellPool.k.mesh, kCount++, p.x + 0.02, p.y + Math.cos(ang + 1.1) * rad * 1.1, p.z + Math.sin(ang + 1.1) * rad * 1.1, sc * 0.90);
            }
          }
        }
        // Synchronized Nodal Na+ influx bursts at active Nodes of Ranvier
        nodeCenters.forEach((nc, idx) => {
          if (isBlocked && idx > 0) return;
          const nu = nodeWaveU[idx] ?? 0.55;
          const proximity = 0.35 + 0.85 * Math.exp(-((waveUniforms.uWaveU.value - nu) ** 2) / 0.004);
          for (let j = 0; j < 7; j++) {
            if (naCount >= cellPool.na.count) break;
            const ang = (j / 7) * Math.PI * 2 + motionClock * 1.9;
            const r = 0.22 * (1 - ((motionClock * 1.15 + j / 7) % 1));
            setIon(cellPool.na.mesh, naCount++, nc.x, nc.y + Math.cos(ang) * r, nc.z + Math.sin(ang) * r, 0.88 * proximity);
          }
        });
        if (!isBlocked && termPaths.length) {
          termPaths.slice(0, 4).forEach((tp, ti) => {
            if (naCount >= cellPool.na.count) return;
            const f = (motionClock * 1.1 + ti * 0.25) % 1;
            const p = samplePath(tp, f);
            setIon(cellPool.na.mesh, naCount++, p.x, p.y, p.z, 0.92);
          });
        }
      }

      for (let i = naCount; i < cellPool.na.count; i++) setIon(cellPool.na.mesh, i, 0, 0, 0, 0);
      for (let i = kCount; i < cellPool.k.count; i++) setIon(cellPool.k.mesh, i, 0, 0, 0, 0);
      for (let i = pulseCount; i < cellPool.pulse.count; i++) setIon(cellPool.pulse.mesh, i, 0, 0, 0, 0);
      for (let i = vesCount; i < cellPool.vesicle.count; i++) setIon(cellPool.vesicle.mesh, i, 0, 0, 0, 0);
      for (let i = retroCount; i < cellPool.retro.count; i++) setIon(cellPool.retro.mesh, i, 0, 0, 0, 0);
      cellPool.na.mesh.instanceMatrix.needsUpdate = true;
      cellPool.k.mesh.instanceMatrix.needsUpdate = true;
      cellPool.pulse.mesh.instanceMatrix.needsUpdate = true;
      cellPool.vesicle.mesh.instanceMatrix.needsUpdate = true;
      cellPool.retro.mesh.instanceMatrix.needsUpdate = true;
    }

    // 1b. HERO SOMA & ORGANELLES ULTRASTRUCTURE METABOLIC ANIMATION
    if (activeScale === 'soma') {
      const sPool = pools.soma;
      const showSec = activeSomaPathway === 'all' || activeSomaPathway === 'secretory';
      const showBio = activeSomaPathway === 'all' || activeSomaPathway === 'bioenergetics';
      const showAuto = activeSomaPathway === 'all' || activeSomaPathway === 'autophagy';
      sPool.mrna.mesh.visible = showSec;
      sPool.copii.mesh.visible = showSec;
      sPool.secretory.mesh.visible = showSec;
      sPool.atp.mesh.visible = showBio;
      sPool.caMam.mesh.visible = showBio;
      sPool.dynein.mesh.visible = showAuto;

      // Animate trans-Golgi coated secretory vesicle budding morph ('Bud') continuously!
      const golgiMesh = meshes.get('Golgi_apparatus');
      if (golgiMesh?.morphTargetInfluences?.length) {
        golgiMesh.morphTargetInfluences[0] = 0.5 - 0.5 * Math.cos(ambientClock * 2.1);
      }
      // Subtle oxidative phosphorylation breathing glow on Cryo-ET Mitochondria
      const mitoMesh = meshes.get('Mitochondria');
      if (mitoMesh && !selectedPart && !quizTarget && showBio) {
        const pulse = 0.06 + 0.12 * (0.5 + 0.5 * Math.sin(ambientClock * 3.0)) * (activeDrug === 'ouabain' ? 0.35 : 1.0);
        for (const mat of [].concat(mitoMesh.material)) {
          mat.emissive.set('#ff8e47');
          mat.emissiveIntensity = pulse;
        }
      }

      const mClock = ambientClock;
      const mrnaPaths = extras.mrnaPaths || [];
      const copiiPaths = extras.copiiPaths || [];
      const secPaths = extras.secretoryPaths || [];
      const autoPaths = extras.autophagyPaths || [];
      const atpSites = extras.atpSites || [];
      const mamSites = extras.mamSites || [];

      let iMrna = 0, iCop = 0, iSec = 0, iAtp = 0, iCa = 0, iDyn = 0;
      if (showSec && mrnaPaths.length) {
        for (let i = 0; i < 12; i++) {
          const path = mrnaPaths[i % mrnaPaths.length];
          const f = (mClock * 0.24 + i / 12) % 1;
          const p = samplePath(path, f);
          const qTan = samplePathQuat(path, f);
          setIon(sPool.mrna.mesh, iMrna++, p.x, p.y, p.z + 0.03, Math.sin(Math.PI * f) * 0.95, qTan);
        }
      }
      if (showSec && copiiPaths.length) {
        for (let i = 0; i < 10; i++) {
          const path = copiiPaths[i % copiiPaths.length];
          const f = (mClock * 0.36 + i / 10) % 1;
          const p = samplePath(path, f);
          setIon(sPool.copii.mesh, iCop++, p.x, p.y, p.z + 0.03, Math.sin(Math.PI * f) * 0.95);
        }
      }
      if (showSec && secPaths.length) {
        for (let i = 0; i < 12; i++) {
          const path = secPaths[i % secPaths.length];
          const f = (mClock * 0.28 + i / 12) % 1;
          const p = samplePath(path, f);
          setIon(sPool.secretory.mesh, iSec++, p.x, p.y, p.z + 0.03, Math.sin(Math.PI * f) * 1.05);
        }
      }
      if (showBio && atpSites.length) {
        const atpRate = activeDrug === 'ouabain' ? 0.16 : 0.42;
        for (let i = 0; i < 30; i++) {
          const site = atpSites[i % atpSites.length];
          const f = (mClock * atpRate + i / 30) % 1;
          const ang = i * 2.39996 + mClock * 0.4;
          const rad = 0.04 + 0.28 * f;
          setIon(sPool.atp.mesh, iAtp++, site.x + Math.cos(ang) * rad, site.y + Math.sin(ang) * rad, site.z + 0.06 + 0.06 * Math.sin(Math.PI * f), Math.sin(Math.PI * f) * 0.92);
        }
      }
      if (showBio && mamSites.length) {
        for (let i = 0; i < 10; i++) {
          const site = mamSites[i % mamSites.length];
          const f = (mClock * 0.55 + i / 10) % 1;
          const ang = i * 1.9 + mClock * 1.2;
          setIon(sPool.caMam.mesh, iCa++, site.x + 0.09 * Math.cos(ang) * f, site.y + 0.09 * Math.sin(ang) * f, site.z + 0.05, Math.sin(Math.PI * f) * 0.88);
        }
      }
      if (showAuto && autoPaths.length) {
        for (let i = 0; i < 10; i++) {
          const path = autoPaths[i % autoPaths.length];
          const f = (mClock * 0.26 + i / 10) % 1;
          const p = samplePath(path, f);
          setIon(sPool.dynein.mesh, iDyn++, p.x, p.y, p.z + 0.03, Math.sin(Math.PI * f) * 1.02);
        }
      }

      for (let i = iMrna; i < sPool.mrna.count; i++) setIon(sPool.mrna.mesh, i, 0, 0, 0, 0);
      for (let i = iCop; i < sPool.copii.count; i++) setIon(sPool.copii.mesh, i, 0, 0, 0, 0);
      for (let i = iSec; i < sPool.secretory.count; i++) setIon(sPool.secretory.mesh, i, 0, 0, 0, 0);
      for (let i = iAtp; i < sPool.atp.count; i++) setIon(sPool.atp.mesh, i, 0, 0, 0, 0);
      for (let i = iCa; i < sPool.caMam.count; i++) setIon(sPool.caMam.mesh, i, 0, 0, 0, 0);
      for (let i = iDyn; i < sPool.dynein.count; i++) setIon(sPool.dynein.mesh, i, 0, 0, 0, 0);
      sPool.mrna.mesh.instanceMatrix.needsUpdate = true;
      sPool.copii.mesh.instanceMatrix.needsUpdate = true;
      sPool.secretory.mesh.instanceMatrix.needsUpdate = true;
      sPool.atp.mesh.instanceMatrix.needsUpdate = true;
      sPool.caMam.mesh.instanceMatrix.needsUpdate = true;
      sPool.dynein.mesh.instanceMatrix.needsUpdate = true;
    }

    // 2. MEMBRANE / CRYO-EM ION CHANNEL SCALE ANIMATION
    if (activeScale === 'membrane') {
      const px = extras.pumpX ?? -0.96;
      const lx = extras.kLeakX ?? -0.34;
      const nx = extras.navX ?? 0.30;
      const kx = extras.kvX ?? 0.96;
      const atpP = extras.atpPocket || atpFallback;

      const mPool = pools.membrane;
      mPool.na.mesh.visible = true;
      mPool.k.mesh.visible = true;
      mPool.atp.mesh.visible = true;
      mPool.adp.mesh.visible = true;
      mPool.pi.mesh.visible = true;

      // Live organic transmembrane Debye electrostatic charge layer + inner/outer leaflet voltage tinting!
      const depolFrac = Math.max(0, Math.min(1, (state.vm + 75) / 105));
      icfGlowMat.color.setHex(0x4e8cff).lerp(memGoldCol, depolFrac);
      icfGlowMat.opacity = 0.28 + 0.32 * Math.abs(depolFrac - 0.5) * 2.0;
      ecfGlowMat.color.setHex(0xffc052).lerp(memBlueCol, depolFrac);
      ecfGlowMat.opacity = 0.24 + 0.28 * Math.abs(depolFrac - 0.5) * 2.0;
      const memBilayer = fluidBilayers.get('membrane')?.[0];
      if (memBilayer?.icfHeadMat) {
        memBilayer.icfHeadMat.emissive.copy(icfGlowMat.color);
        memBilayer.icfHeadMat.emissiveIntensity = 0.05 + 0.14 * Math.abs(depolFrac - 0.5) * 2.0;
        memBilayer.ecfHeadMat.emissive.copy(ecfGlowMat.color);
        memBilayer.ecfHeadMat.emissiveIntensity = 0.04 + 0.10 * Math.abs(depolFrac - 0.5) * 2.0;
      }
      for (let i = 0; i < 36; i++) {
        const dx = -1.38 + (i / 35) * 2.76;
        const dz = -0.34 + ((i * 0.43) % 0.62);
        const bob = 0.018 * Math.sin(ambientClock * 2.2 + i * 0.9);
        const sc = 0.72 + 0.35 * Math.sin(ambientClock * 3.0 + i);
        setIon(icfDebye, i, dx, -0.315 + bob, dz, sc);
        setIon(ecfDebye, i, dx, 0.325 - bob, dz, sc);
      }
      icfDebye.instanceMatrix.needsUpdate = true;
      ecfDebye.instanceMatrix.needsUpdate = true;

      // Clean Post-Albers E1 <-> E2 Na+/K+ ATPase morph (NO sideways Z-rotation clipping! Stalls under Ouabain!)
      const pumpActive = activeDrug !== 'ouabain';
      const pumpCycle = pumpActive ? ((motionClock * 0.40) % 1) : 0.48;
      const e2State = 0.5 - 0.5 * Math.cos(pumpCycle * Math.PI * 2);
      const rocker = meshes.get('NaK_pump_rocker');
      if (rocker?.morphTargetInfluences) {
        rocker.morphTargetInfluences[0] = e2State;
        rocker.rotation.z = 0;
      }

      // Voltage-gated Nav S4 upward slide + S6 iris splay morph + integrated lower S6 cuffs
      const navMesh = meshes.get('Voltage_gated_Na_channel');
      if (navMesh?.morphTargetInfluences) navMesh.morphTargetInfluences[0] = state.mGate;
      const navL = meshes.get('Nav_activation_gate_L');
      const navR = meshes.get('Nav_activation_gate_R');
      if (navL) { navL.rotation.z = -0.66 * state.mGate; navL.rotation.y = 0.44 * state.mGate; }
      if (navR) { navR.rotation.z = 0.66 * state.mGate; navR.rotation.y = -0.44 * state.mGate; }

      const navH = meshes.get('Nav_inactivation_gate');
      if (navH?.morphTargetInfluences) {
        navH.morphTargetInfluences[0] = Math.max(0, Math.min(1, state.hGate + (state.hGate < 0.05 ? 0.02 * Math.sin(ambientClock * 3.2) : 0)));
      }

      // Voltage-gated Kv S4/S6 iris morph + delayed S6 cuffs
      const kvMesh = meshes.get('Voltage_gated_K_channel');
      if (kvMesh?.morphTargetInfluences) kvMesh.morphTargetInfluences[0] = state.nGate;
      const kvL = meshes.get('Kv_activation_gate_L');
      const kvR = meshes.get('Kv_activation_gate_R');
      if (kvL) { kvL.rotation.z = -0.66 * state.nGate; kvL.rotation.y = 0.42 * state.nGate; }
      if (kvR) { kvR.rotation.z = 0.66 * state.nGate; kvR.rotation.y = -0.42 * state.nGate; }

      let naI = 0, kI = 0, atpI = 0, adpI = 0, piI = 0;
      // Ambient ECF Na+ (top) with smooth Brownian drift
      for (let i = 0; i < 24; i++) {
        const x = -1.42 + ((i * 0.61 + ambientClock * 0.09) % 2.84);
        const y = 0.56 + 0.22 * Math.sin(i * 1.9 + ambientClock * 1.1);
        const z = -0.35 + 0.65 * ((i * 0.37) % 1);
        setIon(mPool.na.mesh, naI++, x, y, z, 0.70);
      }
      // Alternating 3 Na+ pumped UP during E1 -> E2 (halted when Ouabain stalls pump!)
      for (let i = 0; i < 3; i++) {
        const pShift = (pumpCycle + i * 0.032) % 1;
        let ny = -0.52, ns = 0;
        if (pShift < 0.28) {
          const u = pShift / 0.28;
          ny = THREE.MathUtils.lerp(-0.52, -0.06, u);
          ns = 0.88 * Math.sin(Math.min(1, u * 1.4) * Math.PI * 0.5);
        } else if (pShift < 0.56) {
          const u = (pShift - 0.28) / 0.28;
          ny = THREE.MathUtils.lerp(-0.06, 0.24, u);
          ns = 1.0;
        } else if (pShift < 0.84) {
          const u = (pShift - 0.56) / 0.28;
          ny = THREE.MathUtils.lerp(0.24, 0.58, u);
          ns = (1.0 - u) * 0.95;
        }
        setIon(mPool.na.mesh, naI++, px + (i - 1) * 0.028, ny, 0.028 + 0.014 * (i % 2), ns);
      }
      // Massive E-field accelerated Na+ influx through open Nav (blocked by TTX!)
      const naConduct = activeDrug === 'ttx' ? 0 : Math.max(0, state.mGate * (1 - state.hGate * 0.92));
      if (naConduct > 0.06) {
        for (let i = 0; i < 28; i++) {
          const fRaw = (motionClock * 1.45 + i / 28 + ((i * 13) % 7) * 0.02) % 1;
          const f = Math.min(1, fRaw + 0.07 * Math.sin(fRaw * Math.PI * 2));
          const inFilter = Math.exp(-((f - 0.34) ** 2) / 0.035);
          const radialSpread = (1 - 0.78 * inFilter) * 0.048;
          const ang = i * 2.39996 + f * 3.5;
          setIon(mPool.na.mesh, naI++, nx + radialSpread * Math.cos(ang), 0.50 - 1.08 * f, radialSpread * Math.sin(ang), (0.50 + 0.65 * naConduct) * Math.sin(Math.PI * fRaw));
        }
      }

      // Ambient ICF K+ (bottom)
      for (let i = 0; i < 24; i++) {
        const x = -1.42 + ((i * 0.57 - ambientClock * 0.08 + 2.84) % 2.84);
        const y = -0.58 - 0.22 * Math.cos(i * 2.1 + ambientClock);
        const z = -0.35 + 0.65 * ((i * 0.43) % 1);
        setIon(mPool.k.mesh, kI++, x, y, z, 0.70);
      }
      // Alternating 2 K+ imported DOWN during E2 -> E1
      for (let i = 0; i < 2; i++) {
        const kShift = (pumpCycle + i * 0.036) % 1;
        let ky = 0.56, ks = 0;
        if (kShift >= 0.46 && kShift < 0.72) {
          const u = (kShift - 0.46) / 0.26;
          ky = THREE.MathUtils.lerp(0.56, 0.12, u);
          ks = 0.90 * Math.sin(Math.min(1, u * 1.4) * Math.PI * 0.5);
        } else if (kShift >= 0.72) {
          const u = (kShift - 0.72) / 0.28;
          ky = THREE.MathUtils.lerp(0.12, -0.54, u);
          ks = Math.sin((1 - u * 0.8) * Math.PI * 0.5) * 1.0;
        }
        setIon(mPool.k.mesh, kI++, px + (i === 0 ? -0.026 : 0.026), ky, -0.01, ks);
      }
      // Steady constitutive K+ leak outward through K2P dimer exiting laterally beneath extracellular helical cap!
      for (let i = 0; i < 6; i++) {
        const f = (motionClock * 0.48 + i / 6) % 1;
        const sideDir = i % 2 === 0 ? -1 : 1;
        const exitSpread = f > 0.74 ? sideDir * ((f - 0.74) / 0.26) * 0.14 : 0.012 * Math.sin(i + f * 3);
        const y = f > 0.74 ? THREE.MathUtils.lerp(0.28, 0.40, (f - 0.74) / 0.26) : THREE.MathUtils.lerp(-0.44, 0.28, f / 0.74);
        setIon(mPool.k.mesh, kI++, lx + exitSpread, y, 0.02, Math.sin(Math.PI * f) * 0.85);
      }
      // Delayed-rectifier Kv K+ efflux (suppressed by TEA!)
      const kvConduct = activeDrug === 'tea' ? state.nGate * 0.15 : state.nGate;
      if (kvConduct > 0.06) {
        for (let i = 0; i < 26; i++) {
          const fRaw = (motionClock * 1.35 + i / 26 + ((i * 11) % 5) * 0.025) % 1;
          const f = Math.min(1, fRaw + 0.07 * Math.sin(fRaw * Math.PI * 2));
          const inFilter = Math.exp(-((f - 0.65) ** 2) / 0.035);
          const radialSpread = (1 - 0.75 * inFilter) * 0.048;
          const ang = i * 2.39996 - f * 3.0;
          setIon(mPool.k.mesh, kI++, kx + radialSpread * Math.cos(ang), -0.48 + 1.04 * f, radialSpread * Math.sin(ang), (0.50 + 0.65 * kvConduct) * Math.sin(Math.PI * fRaw));
        }
      }

      // Authentic ATP -> ADP + Pi cleavage at Na+/K+ ATPase catalytic site!
      if (pumpCycle < 0.34) {
        // ATP approaches and docks into P/N cleft
        const u = pumpCycle / 0.34;
        setIon(mPool.atp.mesh, atpI++, atpP.x + 0.03 * (1 - u), THREE.MathUtils.lerp(atpP.y - 0.24, atpP.y, u), atpP.z + 0.02 * (1 - u), 0.70 + 0.40 * u);
      } else if (pumpCycle < 0.74) {
        // Hydrolysis! ADP departs downward-right while glowing Pi remains covalently bound on P-domain!
        const u = (pumpCycle - 0.34) / 0.40;
        setIon(mPool.adp.mesh, adpI++, atpP.x + 0.16 * u, atpP.y - 0.26 * u, atpP.z + 0.04 * u, (1 - u * 0.85) * 0.95);
        setIon(mPool.pi.mesh, piI++, atpP.x - 0.03, atpP.y + 0.03, atpP.z + 0.02, 0.90 + 0.25 * Math.sin(u * Math.PI * 3));
      } else {
        // Dephosphorylation! Pi detaches and drifts away as E2 returns to E1
        const u = (pumpCycle - 0.74) / 0.26;
        setIon(mPool.pi.mesh, piI++, atpP.x - 0.03 - 0.10 * u, atpP.y + 0.03 - 0.22 * u, atpP.z + 0.02, (1 - u) * 0.90);
      }

      for (let i = naI; i < mPool.na.count; i++) setIon(mPool.na.mesh, i, 0, 0, 0, 0);
      for (let i = kI; i < mPool.k.count; i++) setIon(mPool.k.mesh, i, 0, 0, 0, 0);
      for (let i = atpI; i < mPool.atp.count; i++) setIon(mPool.atp.mesh, i, 0, 0, 0, 0);
      for (let i = adpI; i < mPool.adp.count; i++) setIon(mPool.adp.mesh, i, 0, 0, 0, 0);
      for (let i = piI; i < mPool.pi.count; i++) setIon(mPool.pi.mesh, i, 0, 0, 0, 0);
      mPool.na.mesh.instanceMatrix.needsUpdate = true;
      mPool.k.mesh.instanceMatrix.needsUpdate = true;
      mPool.atp.mesh.instanceMatrix.needsUpdate = true;
      mPool.adp.mesh.instanceMatrix.needsUpdate = true;
      mPool.pi.mesh.instanceMatrix.needsUpdate = true;
    }

    // 3. TRIPARTITE CHEMICAL SYNAPSE SCALE ANIMATION
    if (activeScale === 'synapse') {
      const sPool = pools.synapse;
      sPool.ca.mesh.visible = true;
      sPool.nt.mesh.visible = true;
      sPool.frag.mesh.visible = true;
      sPool.post.mesh.visible = true;
      const cavSites = extras.cavSites || [[-0.50, 0.16], [0.50, 0.16]];
      const recSites = extras.receptorSites || [new THREE.Vector3(-0.38, -0.14, 0.08), new THREE.Vector3(0.02, -0.14, 0.14), new THREE.Vector3(0.42, -0.14, 0.06)];
      const bindSites = extras.bindingSites?.length ? extras.bindingSites : recSites.map(r => new THREE.Vector3(r.x + 0.08, -0.026, r.z + 0.04));
      const synTagSites = extras.synaptotagminSites || [new THREE.Vector3(-0.179, 0.25, 0.155), new THREE.Vector3(0.179, 0.25, 0.155)];
      const eaatSites = extras.eaatSites || [new THREE.Vector3(0.89, 0.02, 0.06), new THREE.Vector3(0.91, 0.15, -0.02), new THREE.Vector3(0.90, -0.11, -0.02)];
      const enzymeSites = extras.enzymeSites || [new THREE.Vector3(-0.24, 0.01, 0.16), new THREE.Vector3(0.26, 0.01, 0.13), new THREE.Vector3(-0.10, 0.00, -0.14)];
      const reupSites = extras.reuptakeSites || [[-0.74, -0.08], [0.74, -0.08]];

      // Morph-opening cryo-EM Cav channels + S6 ring cuffs dilating cleanly!
      const cavMesh = meshes.get('Voltage_gated_Ca_channels');
      if (cavMesh?.morphTargetInfluences) cavMesh.morphTargetInfluences[0] = state.gCa;
      for (let i = 0; i < 2; i++) {
        const g = meshes.get(`Cav_gate_${i}`);
        if (g) g.scale.set(1 + 0.55 * state.gCa, 1, 1 + 0.55 * state.gCa);
      }

      // Seamless double-walled omega vesicle morph + TRUE origin-centered SNARE Zipper morph!
      const fus = meshes.get('Fusing_synaptic_vesicle');
      if (fus?.morphTargetInfluences) fus.morphTargetInfluences[0] = state.vesicleFusion;
      const snare = meshes.get('SNARE_complexes');
      if (snare?.morphTargetInfluences) {
        snare.morphTargetInfluences[0] = activeDrug === 'botulinum' ? 0.0 : state.vesicleFusion;
      }

      // Tetrameric Y-shaped clamshell receptors closing jaws onto bound agonist & twisting TMD pore open!
      for (let i = 0; i < 3; i++) {
        const rec = meshes.get(`Ligand_gated_receptor_${i}`);
        if (rec?.morphTargetInfluences) rec.morphTargetInfluences[0] = state.receptorOpen;
      }

      // Living organelle motion: Reserve synaptic vesicles gently bob & translocate downward during replenishment!
      const resVes = meshes.get('Reserve_synaptic_vesicles');
      const resBase = basePositions.get('synapse')?.get('Reserve_synaptic_vesicles');
      if (resVes && resBase && explodeAmount < 0.01) {
        const replenishDip = state.vesicleFusion * 0.055;
        resVes.position.set(
          resBase.x + 0.008 * Math.sin(ambientClock * 1.4),
          resBase.y - replenishDip + 0.010 * Math.cos(ambientClock * 2.1),
          resBase.z
        );
      }

      // Perisynaptic Astrocytic_process subtle cyan EAAT clearance shimmer when clearing neurotransmitter!
      const astroMesh = meshes.get('Astrocytic_process');
      if (astroMesh && !selectedPart && !quizTarget) {
        const eaatActive = !labState && state.stageIdx === 7 && state.local > 0.48 && activeDrug !== 'achei'
          ? Math.sin(((state.local - 0.48) / 0.52) * Math.PI) * 0.38
          : 0.0;
        for (const mat of [].concat(astroMesh.material)) {
          if (eaatActive > 0.02) {
            mat.emissive.set('#4de8ff');
            mat.emissiveIntensity = eaatActive;
          } else {
            mat.emissive.copy(mat.userData.baseEmissive);
            mat.emissiveIntensity = mat.userData.baseEmissiveIntensity;
          }
        }
      }

      // Postsynaptic membrane EPSP / IPSP glow pulsing down the spine when receptors open!
      const postMem = meshes.get('Postsynaptic_membrane');
      if (postMem && !selectedPart && !quizTarget) {
        for (const mat of [].concat(postMem.material)) {
          if (state.receptorOpen > 0.04) {
            mat.emissive.set(cond === 'inhibitory' ? '#4d7cff' : '#ffb84d');
            mat.emissiveIntensity = state.receptorOpen * 0.42;
          } else {
            mat.emissive.copy(mat.userData.baseEmissive);
            mat.emissiveIntensity = mat.userData.baseEmissiveIntensity;
          }
        }
      }

      let caI = 0, ntI = 0, fragI = 0, postI = 0;
      // Ca2+ influx through open Cav pores curving directly onto Synaptotagmin C2AB domains
      if (state.gCa > 0.05 || (state.stageIdx >= 6 && state.synapticRelease && state.vesicleFusion > 0.05)) {
        if (state.gCa > 0.05) {
          for (let i = 0; i < 18; i++) {
            const siteIdx = i % cavSites.length;
            const [cx, cz] = cavSites[siteIdx];
            const stTarget = synTagSites[siteIdx % synTagSites.length];
            const f = (motionClock * 1.10 + i / 18) % 1;
            const bend = Math.max(0, (f - 0.42) / 0.58);
            const x = THREE.MathUtils.lerp(cx, stTarget.x, bend);
            const y = THREE.MathUtils.lerp(0.03, stTarget.y + 0.05, Math.min(1, f * 1.15));
            const z = THREE.MathUtils.lerp(cz, stTarget.z, bend) + 0.022 * Math.sin(i * 2.1);
            setIon(sPool.ca.mesh, caI++, x, y, z, Math.sin(Math.PI * f) * state.gCa * 1.12);
          }
        }
        if (state.gCa > 0.16 || state.vesicleFusion > 0.08) {
          const dockStrength = Math.max(state.gCa, Math.min(1, state.vesicleFusion * 1.3));
          for (let i = 0; i < 4; i++) {
            const st = synTagSites[i % synTagSites.length];
            const wob = 0.012 * Math.sin(ambientClock * 3.5 + i * 1.7);
            setIon(sPool.ca.mesh, caI++, st.x + (i < 2 ? -0.014 : 0.014) + wob, st.y + 0.015, st.z + 0.020, Math.max(0.25, dockStrength) * 0.90);
          }
        }
      }

      // Neurotransmitter quanta with SMOOTH continuous pore exit (ZERO teleport jump!) + 3-way clearance + enzymatic split!
      sPool.nt.mat.color.setHex(cond === 'inhibitory' ? 0x6ba6ff : 0xff9b66);
      sPool.nt.mat.emissive.setHex(cond === 'inhibitory' ? 0x3672f0 : 0xff6d38);

      const inClearance = !labState && state.stageIdx === 7 && state.local > 0.48 && activeDrug !== 'achei';
      const clearFrac = inClearance ? (state.local - 0.48) / 0.52 : (activeDrug === 'achei' && state.stageIdx === 7 && state.local > 0.55 ? (state.local - 0.55) * 0.35 : 0);
      const releaseProg = labState
        ? Math.max(0, Math.min(1, state.vesicleFusion * 1.25))
        : (state.stageIdx === 6 ? Math.max(0, Math.min(1, (state.vesicleFusion - 0.08) / 0.78)) : (state.stageIdx === 7 ? 1.0 : 0.0));

      for (let i = 0; i < 32; i++) {
        if (!state.synapticRelease && !labState) break;
        const targetBind = bindSites[i % bindSites.length];
        const reup = reupSites[i % reupSites.length];
        const eaat = eaatSites[i % eaatSites.length];
        const enz = enzymeSites[i % enzymeSites.length];

        // Starting vesicle lumen position (center (0, 0.43, 0.10), r <= 0.058)
        const a0 = i * 2.39996, r0 = 0.056 * Math.sqrt((i + 1) / 32);
        const vx0 = r0 * Math.cos(a0);
        const vy0 = 0.43 + 0.036 * Math.sin(i * 1.7);
        const vz0 = 0.10 + r0 * Math.sin(a0) * 0.65;

        // Per-particle staggered smooth release progress [0..1] — continuous from vesicle lumen -> omega neck -> receptor pocket!
        const stagger = (i / 32) * 0.35;
        const pRel = Math.max(0, Math.min(1, (releaseProg - stagger * 0.65) / (1.0 - stagger * 0.65)));

        if (clearFrac > 0.01 && pRel > 0.85) {
          if (i % 3 === 0) {
            // 1) Presynaptic transporter reuptake
            const f = Math.min(1, clearFrac * 1.25);
            setIon(sPool.nt.mesh, ntI++,
              THREE.MathUtils.lerp(targetBind.x, reup[0], f),
              THREE.MathUtils.lerp(targetBind.y, 0.30, f) + Math.sin(f * Math.PI) * 0.10,
              THREE.MathUtils.lerp(targetBind.z, reup[1], f),
              Math.max(0, 1 - f * 0.85) * 0.90);
          } else if (i % 3 === 1) {
            // 2) Astrocytic EAAT uptake along cupped glial leaf
            const f = Math.min(1, clearFrac * 1.25);
            setIon(sPool.nt.mesh, ntI++,
              THREE.MathUtils.lerp(targetBind.x, eaat.x, f),
              THREE.MathUtils.lerp(targetBind.y, eaat.y, f) + Math.sin(f * Math.PI) * 0.05,
              THREE.MathUtils.lerp(targetBind.z, eaat.z, f),
              Math.max(0, 1 - f * 0.88) * 0.90);
          } else {
            // 3) Enzymatic cleavage at ColQ cleft enzymes — VISIBLY SPLITS into 2 smaller metabolite fragments!
            const f = Math.min(1, clearFrac * 1.35);
            if (f < 0.48) {
              const u = f / 0.48;
              setIon(sPool.nt.mesh, ntI++,
                THREE.MathUtils.lerp(targetBind.x, enz.x, u),
                THREE.MathUtils.lerp(targetBind.y, enz.y + 0.02, u),
                THREE.MathUtils.lerp(targetBind.z, enz.z, u), 0.90);
            } else {
              const u = (f - 0.48) / 0.52;
              const spread = 0.02 + 0.14 * u;
              const ang = i * 1.9 + u * 2.0;
              const sc = (1 - u) * 0.95;
              if (fragI + 1 < sPool.frag.count) {
                setIon(sPool.frag.mesh, fragI++, enz.x + Math.cos(ang) * spread, enz.y + 0.02 + 0.04 * u, enz.z + Math.sin(ang) * spread, sc);
                setIon(sPool.frag.mesh, fragI++, enz.x - Math.cos(ang) * spread, enz.y + 0.01 - 0.03 * u, enz.z - Math.sin(ang) * spread, sc);
              }
            }
          }
        } else if (pRel < 0.02) {
          // Gently jiggling inside vesicle lumen before pore opens
          setIon(sPool.nt.mesh, ntI++, vx0 + 0.005 * Math.sin(ambientClock * 3 + i), vy0, vz0, 0.84);
        } else {
          // Smooth two-segment Bézier path: lumen (vx0,vy0,vz0) -> omega neck (0, 0.16, 0.10) -> orthosteric clamshell cleft (targetBind)!
          const neckX = 0.024 * Math.sin(i * 1.7);
          const neckY = 0.15;
          const neckZ = 0.10 + 0.018 * Math.cos(i * 1.3);
          const u1 = Math.min(1, pRel / 0.36);
          const u2 = pRel <= 0.36 ? 0 : (pRel - 0.36) / 0.64;
          const brownian = 0.016 * Math.sin(ambientClock * 3.8 + i * 2.1) * Math.sin(Math.PI * u2);
          const px = pRel <= 0.36 ? THREE.MathUtils.lerp(vx0, neckX, u1) : THREE.MathUtils.lerp(neckX, targetBind.x, u2) + brownian;
          const py = pRel <= 0.36 ? THREE.MathUtils.lerp(vy0, neckY, u1) : THREE.MathUtils.lerp(neckY, targetBind.y, u2) + 0.012 * Math.cos(ambientClock * 3.2 + i) * Math.sin(Math.PI * u2);
          const pz = pRel <= 0.36 ? THREE.MathUtils.lerp(vz0, neckZ, u1) : THREE.MathUtils.lerp(neckZ, targetBind.z, u2) + brownian * 0.7;
          setIon(sPool.nt.mesh, ntI++, px, py, pz, 0.92);
        }
      }

      // Postsynaptic Na+ (gold) or Cl- (indigo) streaming downward through open receptor central lumens
      if (state.receptorOpen > 0.06) {
        sPool.post.mat.color.setHex(cond === 'inhibitory' ? 0x829eff : 0xffd069);
        sPool.post.mat.emissive.setHex(cond === 'inhibitory' ? 0x4568ff : 0xff9f24);
        for (let i = 0; i < 24; i++) {
          const rec = recSites[i % recSites.length];
          const f = (motionClock * 1.35 + i / 24) % 1;
          setIon(sPool.post.mesh, postI++, rec.x + 0.016 * Math.sin(i), -0.04 - 0.64 * f, rec.z + 0.016 * Math.cos(i), Math.sin(Math.PI * f) * state.receptorOpen * 1.12);
        }
      }

      for (let i = caI; i < sPool.ca.count; i++) setIon(sPool.ca.mesh, i, 0, 0, 0, 0);
      for (let i = ntI; i < sPool.nt.count; i++) setIon(sPool.nt.mesh, i, 0, 0, 0, 0);
      for (let i = fragI; i < sPool.frag.count; i++) setIon(sPool.frag.mesh, i, 0, 0, 0, 0);
      for (let i = postI; i < sPool.post.count; i++) setIon(sPool.post.mesh, i, 0, 0, 0, 0);
      sPool.ca.mesh.instanceMatrix.needsUpdate = true;
      sPool.nt.mesh.instanceMatrix.needsUpdate = true;
      sPool.frag.mesh.instanceMatrix.needsUpdate = true;
      sPool.post.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function refreshHudCache() {
    cachedHudBoxes = [];
    const vpRect = viewport.getBoundingClientRect();
    const stageHost = viewport.parentElement || viewport;
    for (const hud of stageHost.querySelectorAll('.ns-oscilloscope, .ns-legend, .ns-selected-card, .ns-soma-bar')) {
      if (hud.hidden || !hud.offsetWidth || !hud.offsetHeight) continue;
      const r = hud.getBoundingClientRect();
      cachedHudBoxes.push({
        l: r.left - vpRect.left - 8,
        t: r.top - vpRect.top - 8,
        r: r.right - vpRect.left + 8,
        b: r.bottom - vpRect.top + 8
      });
    }
    hudBoxesDirty = false;
  }

  function updatePins(nowMs) {
    if (labelMode === 'off' || quizTarget || blindTypeMode) {
      pinOverlay.hidden = true;
      return;
    }
    pinOverlay.hidden = false;
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!width || !height) return;
    if (hudBoxesDirty) refreshHudCache();

    const key = activeKey();
    const somaPathObj = key === 'soma' ? (SOMA_PATHWAYS.find(p => p.id === activeSomaPathway) || SOMA_PATHWAYS[0]) : null;
    const stageSet = key.startsWith('type:')
      ? new Set(getNeuronType(activeNeuronType).pinParts || [])
      : key === 'soma'
        ? new Set(somaPathObj?.parts || ['Nucleus', 'Nucleolus', 'Nissl_bodies', 'Smooth_ER', 'Golgi_apparatus', 'Mitochondria', 'Lysosomes', 'Peroxisomes', 'Centrosome'])
        : new Set(STUDIO_STAGES[sampleElectrophysiology(activeTime, activeCondition).stageIdx]?.pinParts || []);
    const meshes = meshMaps.get(key);
    const dueOcclude = nowMs - lastOccludeCheck > 180;
    let candidates = null;
    if (dueOcclude && meshes) {
      lastOccludeCheck = nowMs;
      candidates = [...meshes.values()].filter(m => m.visible);
    }

    const origin = camera.position;
    const occupied = cachedHudBoxes.slice();
    const maxPins = width < 560 ? 4 : 99;
    let shownPins = 0;
    const pendingPins = [];

    for (const [name, pin] of pins) {
      const show = !isolatedPart ? (labelMode === 'all' || stageSet.has(name) || name === selectedPart) : (name === isolatedPart);
      if (!show || !pin.anchor.mesh.visible || (name !== selectedPart && shownPins >= maxPins)) {
        pin.el.hidden = true;
        continue;
      }
      const mInf = pin.anchor.mesh.morphTargetInfluences?.[0] || 0;
      if (pin.anchor.localMorph && mInf > 0.001) {
        scratchWorld.copy(pin.anchor.local).lerp(pin.anchor.localMorph, mInf);
      } else {
        scratchWorld.copy(pin.anchor.local);
      }
      pin.anchor.mesh.localToWorld(scratchWorld);
      scratchTmp.copy(scratchWorld).project(camera);
      if (scratchTmp.z < -1 || scratchTmp.z > 1 || Math.abs(scratchTmp.x) > 0.98 || Math.abs(scratchTmp.y) > 0.98) {
        pin.el.hidden = true;
        continue;
      }
      shownPins++;
      pin.el.hidden = false;
      pin.el.classList.toggle('ns-pin-active', name === selectedPart);

      if (dueOcclude && candidates) {
        const dist = scratchToward.subVectors(scratchWorld, origin).length();
        if (dist > 0.01) {
          pinRay.set(origin, scratchToward.normalize());
          pinRay.far = dist * 0.97;
          const hits = pinRay.intersectObjects(candidates, false);
          pin.occluded = hits.some(h => h.object !== pin.anchor.mesh && (!h.object.material.transparent || h.object.material.opacity > 0.65));
        } else {
          pin.occluded = false;
        }
      }
      pin.el.classList.toggle('ns-pin-covered', pin.occluded);

      const x = (scratchTmp.x + 1) * width * 0.5;
      const y = (1 - scratchTmp.y) * height * 0.5;
      if (!pin.w) {
        pin.w = pin.tag.offsetWidth || 156;
        pin.h = pin.tag.offsetHeight || 24;
      }
      occupied.push({ l: x - 11, t: y - 11, r: x + 11, b: y + 11 });
      pendingPins.push({ pin, x, y, w: pin.w, h: pin.h });
    }

    const gap = 16;
    const overlapArea = (cx, cy, w, h) => {
      let area = 0;
      for (const b of occupied) {
        const ox = Math.min(cx + w + 4, b.r + 4) - Math.max(cx - 4, b.l - 4);
        const oy = Math.min(cy + h + 4, b.b + 4) - Math.max(cy - 4, b.t - 4);
        if (ox > 0 && oy > 0) area += ox * oy;
      }
      return area;
    };

    for (const { pin, x, y, w, h } of pendingPins) {
      const right = x < width * 0.5;
      const above = y > height * 0.45;
      let lx = Math.max(6, Math.min(width - w - 6, right ? x + gap : x - gap - w));
      let ty = Math.max(6, Math.min(height - h - 6, above ? y - gap - h : y + gap));
      let bestScore = Infinity;
      let placed = false;
      const gySteps = [gap, gap + h + 8, gap + (h + 8) * 2, gap + (h + 8) * 3];
      const gxSteps = width < 560 ? [0, gap, gap + Math.round(w * 0.40)] : [gap, gap + Math.round(w * 0.55)];
      for (const gx of gxSteps) {
        for (const gy of gySteps) {
          const dirs = gx === 0
            ? [['c', above], ['c', !above]]
            : [[right, above], [!right, above], [right, !above], [!right, !above]];
          for (const [r, a] of dirs) {
            const rawX = r === 'c' ? x - w * 0.5 : (r ? x + gx : x - gx - w);
            const cx = Math.max(6, Math.min(width - w - 6, rawX));
            const cy = Math.max(6, Math.min(height - h - 6, a ? y - gy - h : y + gy));
            const oa = overlapArea(cx, cy, w, h);
            const leaderDist = Math.hypot((cx + w * 0.5) - x, (cy + h * 0.5) - y) * 0.01;
            const score = oa + leaderDist;
            if (oa === 0) {
              lx = cx; ty = cy; placed = true; break;
            }
            if (score < bestScore) { bestScore = score; lx = cx; ty = cy; }
          }
          if (placed) break;
        }
        if (placed) break;
      }
      occupied.push({ l: lx, t: ty, r: lx + w, b: ty + h });
      const dx = lx - x, dy = ty - y;
      const ex = Math.max(dx, Math.min(0, dx + w)), ey = Math.max(dy, Math.min(0, dy + h));
      pin.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      pin.tag.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
      pin.leader.style.width = `${Math.hypot(ex, ey).toFixed(1)}px`;
      pin.leader.style.transform = `rotate(${Math.atan2(ey, ex).toFixed(3)}rad)`;
    }
  }

  function focusCamera(posArr, targetArr, immediate = false) {
    // Aspect-adaptive pullback on narrow desktop/tablet viewports so Stage 1 whole neuron NEVER crops!
    const aspect = Math.max(0.65, camera.aspect || 1.45);
    const adaptZ = activeScale === 'cell' && posArr[2] > 5.0 && aspect < 1.55 ? (1.55 / aspect) : 1.0;
    camTargetGoal.set(...targetArr);
    camPosGoal.set(
      targetArr[0] + (posArr[0] - targetArr[0]) * adaptZ,
      targetArr[1] + (posArr[1] - targetArr[1]) * adaptZ,
      targetArr[2] + (posArr[2] - targetArr[2]) * adaptZ
    );
    userMoved = false;
    if (immediate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      camera.position.copy(camPosGoal);
      controls.target.copy(camTargetGoal);
      controls.update();
      cameraMoving = false;
    } else {
      cameraMoving = true;
    }
  }

  function selectPart(name) {
    selectedPart = name || null;
    if (!selectedPart) isolatedPart = null;
    hudBoxesDirty = true;
    rebuildPins();
    applySelectionStyling();
    callbacks.onSelectPart?.(selectedPart);
  }

  function framePart(name) {
    const mesh = meshMaps.get(activeKey())?.get(name);
    if (!mesh) return;
    const box = new THREE.Box3().setFromObject(mesh);
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() * 0.5, 0.2);
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (dir.lengthSq() < 0.01) dir.set(0.15, 0.25, 1).normalize();
    const dist = Math.max(radius * 2.4, 0.75);
    focusCamera(center.clone().addScaledVector(dir, dist).toArray(), center.toArray());
  }

  // Click raycast picking + live hover highlight & tooltip
  const pointerDown = [0, 0];
  let downTime = 0;
  let lastHoverMs = 0;

  canvas.addEventListener('pointermove', e => {
    const now = performance.now();
    if (now - lastHoverMs < 40 || e.buttons) return;
    lastHoverMs = now;
    const meshes = meshMaps.get(activeKey());
    if (!meshes) return;
    const rect = canvas.getBoundingClientRect();
    scratchNdc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
    hoverRay.setFromCamera(scratchNdc, camera);
    const hit = hoverRay.intersectObjects([...meshes.values()].filter(m => m.visible), false)[0];
    const nextHover = hit && STUDIO_PARTS[hit.object.name] ? hit.object.name : null;
    if (nextHover !== hoveredPart) {
      hoveredPart = nextHover;
      canvas.style.cursor = hoveredPart ? 'pointer' : 'grab';
      applySelectionStyling();
    }
    if (hoveredPart && !quizTarget && !blindTypeMode) {
      hoverTip.hidden = false;
      hoverTip.textContent = STUDIO_PARTS[hoveredPart].title;
      hoverTip.style.transform = `translate(${Math.min(rect.width - 180, e.clientX - rect.left + 14)}px, ${Math.max(8, e.clientY - rect.top - 28)}px)`;
    } else {
      hoverTip.hidden = true;
    }
  });
  canvas.addEventListener('pointerleave', () => {
    hoverTip.hidden = true;
    if (hoveredPart) {
      hoveredPart = null;
      canvas.style.cursor = 'grab';
      applySelectionStyling();
    }
  });
  canvas.addEventListener('pointerdown', e => {
    pointerDown[0] = e.clientX;
    pointerDown[1] = e.clientY;
    downTime = performance.now();
    userMoved = true;
    cameraMoving = false;
    hoverTip.hidden = true;
    canvas.style.cursor = 'grabbing';
    callbacks.onUserOrbit?.();
  });
  canvas.addEventListener('pointerup', e => {
    canvas.style.cursor = hoveredPart ? 'pointer' : 'grab';
    if (performance.now() - downTime > 380 || Math.hypot(e.clientX - pointerDown[0], e.clientY - pointerDown[1]) > 6) return;
    const meshes = meshMaps.get(activeKey());
    if (!meshes) return;
    const rect = canvas.getBoundingClientRect();
    scratchNdc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
    pickRay.setFromCamera(scratchNdc, camera);
    const hit = pickRay.intersectObjects([...meshes.values()].filter(m => m.visible), false)[0];
    if (blindTypeMode) return;
    if (stimulateMode && hit) {
      // Direct-on-3D Click-to-Stimulate! Spawn visual ripple ring & fire biophysical callback!
      stimRing.position.copy(hit.point).addScaledVector(camera.position.clone().sub(hit.point).normalize(), 0.04);
      stimRing.lookAt(camera.position);
      stimRing.visible = true;
      stimRippleAge = 0.0;
      stimRingMat.color.set(hit.object.name === 'Parallel_fibers' || hit.object.name === 'Anaxonic_neurites' ? 0x5cebd0 : 0xffe066);
      if (activeNeuronType === 'anaxonic') {
        const bps = scaleExtras.get(activeKey())?.branchPaths || [];
        let bestB = 0, bestD = Infinity;
        bps.forEach((bp, bi) => {
          for (const pt of bp) {
            const d2 = pt.distanceToSquared(hit.point);
            if (d2 < bestD) { bestD = d2; bestB = bi; }
          }
        });
        activeStimBranch = bestB;
      }
      callbacks.onStimulateHit?.(hit.object.name, hit.point.clone());
      return;
    }
    if (quizTarget) {
      if (hit && STUDIO_PARTS[hit.object.name]) callbacks.onQuizPick?.(hit.object.name);
      return;
    }
    if (hit && STUDIO_PARTS[hit.object.name]) {
      selectPart(hit.object.name === selectedPart ? null : hit.object.name);
    } else if (selectedPart) {
      selectPart(null);
    }
  });

  function renderFrame() {
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  function resize() {
    const w = viewport.clientWidth, h = viewport.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
      bloomPass?.resolution.set(w, h);
    }
    hudBoxesDirty = true;
    if (!disposed && models.has(activeKey())) renderFrame();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(viewport);
  resize();

  function loop(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);
    const dtSec = lastLoopMs ? Math.min(0.05, Math.max(0, (nowMs - lastLoopMs) / 1000)) : 0;
    lastLoopMs = nowMs;
    ambientClock += dtSec;
    if (isPlaying) simTime += dtSec * playSpeed;
    // Animate expanding 3D Click-to-Stimulate ripple ring
    if (stimRing.visible && dtSec > 0) {
      stimRippleAge += dtSec;
      const p = stimRippleAge / 0.55;
      if (p >= 1.0) {
        stimRing.visible = false;
      } else {
        stimRing.scale.setScalar(1.0 + p * 4.5);
        stimRingMat.opacity = (1.0 - p) * 0.88;
      }
    }
    // Frame-rate-independent exponential camera damping!
    if (cameraMoving && !userMoved && dtSec > 0) {
      const k = 1 - Math.exp(-7.5 * dtSec);
      camera.position.lerp(camPosGoal, k);
      controls.target.lerp(camTargetGoal, k);
      if (camera.position.distanceTo(camPosGoal) < 0.015 && controls.target.distanceTo(camTargetGoal) < 0.015) {
        cameraMoving = false;
      }
    }
    controls.update();
    callbacks.onFrame?.(nowMs, dtSec);
    updateSimulation(activeTime, activeCondition, simTime);
    renderFrame();
    updatePins(nowMs);
  }
  rafId = requestAnimationFrame(loop);

  return {
    async init() {
      await ensureScale('cell');
      setActiveScale('cell');
      const s0 = STUDIO_STAGES[0];
      focusCamera(s0.camera.pos, s0.camera.target, true);
      applySelectionStyling();
      Promise.all([ensureScale('membrane'), ensureScale('synapse')]).then(() => {
        if (!disposed) callbacks.onAllLoaded?.();
      }).catch(err => console.warn('Neuron studio preload:', err));
      return s0;
    },
    async switchScale(scaleId) {
      const targetKey = (scaleId === 'cell' && activeNeuronType !== 'multipolar') ? `type:${activeNeuronType}` : scaleId;
      await ensureScale(targetKey);
      if (disposed) return;
      setActiveScale(scaleId);
      if (targetKey.startsWith('type:')) {
        const tMeta = getNeuronType(activeNeuronType);
        focusCamera(tMeta.camera, tMeta.target);
      } else {
        const meta = STUDIO_SCALES.find(s => s.id === scaleId);
        if (meta) focusCamera(meta.camera, meta.target);
      }
    },
    async switchNeuronType(typeId) {
      const meta = getNeuronType(typeId);
      activeNeuronType = meta.id;
      neuronSubMode = 0;
      selectedPart = null;
      isolatedPart = null;
      const targetKey = meta.id === 'multipolar' ? 'cell' : `type:${meta.id}`;
      await ensureScale(targetKey);
      if (disposed) return;
      setActiveScale('cell', true);
      focusCamera(meta.camera, meta.target);
      callbacks.onTypeChange?.(meta.id);
    },
    setNeuronSubMode(idx) {
      neuronSubMode = Math.max(0, Number(idx) || 0);
      applySelectionStyling();
    },
    setBlindTypeMode(enabled) {
      blindTypeMode = Boolean(enabled);
      if (blindTypeMode) {
        selectedPart = null;
        isolatedPart = null;
      }
      applySelectionStyling();
      updatePins(performance.now());
    },
    getActiveNeuronType() { return activeNeuronType; },
    async goToStage(stage, snapCamera = true) {
      if (stage.scale === 'cell' && activeNeuronType !== 'multipolar') {
        activeNeuronType = 'multipolar';
      }
      await ensureScale(stage.scale);
      if (disposed) return;
      if (activeScale !== stage.scale || !models.get(stage.scale)?.visible) setActiveScale(stage.scale);
      if (snapCamera || autoFollow) focusCamera(stage.camera.pos, stage.camera.target);
      applySelectionStyling();
    },
    setState(t, condition, opts = {}) {
      const prevT = activeTime;
      const wasPlaying = isPlaying;
      activeTime = t;
      activeCondition = condition;
      if (typeof opts.playing === 'boolean') isPlaying = opts.playing;
      if (typeof opts.speed === 'number' && opts.speed > 0) playSpeed = opts.speed;
      if (typeof opts.drug === 'string') activeDrug = opts.drug;
      if (typeof opts.myelinPeel === 'number') myelinPeel = opts.myelinPeel;
      if (!isPlaying && !(wasPlaying && Math.abs(t - prevT) < 1e-6)) {
        simTime = t * 18.0;
      }
      applySelectionStyling();
    },
    setLabState(live) {
      labState = live || null;
      if (live) {
        if (typeof live.drug === 'string') activeDrug = live.drug;
        if (typeof live.myelinPeel === 'number') myelinPeel = live.myelinPeel;
      }
    },
    setDrug(drugId) {
      activeDrug = drugId || 'none';
      applySelectionStyling();
    },
    setMyelinPeel(val) {
      myelinPeel = Math.max(0, Math.min(1, Number(val) || 0));
      myelinPeelUniforms.uMyelinPeel.value = myelinPeel;
    },
    setCutawayOpacity(val) {
      cutawayOpacity = Math.max(0.12, Math.min(1, Number(val) || 1));
      applySelectionStyling();
    },
    setExploded(val) {
      explodeAmount = Math.max(0, Math.min(1, Number(val) || 0));
      applyExplode(activeKey());
    },
    setSliceDepth(val) {
      sliceDepth = Math.max(0, Math.min(1, Number(val)));
      // 1.0 = unclipped (z = +10); 0.0 = slices back to z = -0.85!
      slicePlane.constant = sliceDepth >= 0.99 ? 10.0 : (-0.85 + sliceDepth * 1.95);
    },
    setStimulateMode(enabled) {
      stimulateMode = Boolean(enabled);
      canvas.style.cursor = stimulateMode ? 'crosshair' : 'grab';
    },
    setSomaPathway(pathwayId) {
      activeSomaPathway = pathwayId || 'all';
      applySelectionStyling();
      hudBoxesDirty = true;
      updatePins(performance.now());
    },
    setQuizTarget(partName) {
      quizTarget = partName || null;
      if (quizTarget) {
        selectedPart = null;
        isolatedPart = null;
      }
      applySelectionStyling();
      updatePins(performance.now());
    },
    setAutoFollow(enabled) {
      autoFollow = Boolean(enabled);
      if (autoFollow) userMoved = false;
    },
    setLabelMode(mode) {
      labelMode = mode;
      hudBoxesDirty = true;
      updatePins(performance.now());
    },
    getSelectedPart() { return selectedPart; },
    getActiveScale() { return activeScale; },
    selectPart,
    framePart,
    toggleIsolate() {
      if (!selectedPart) {
        isolatedPart = null;
      } else {
        isolatedPart = isolatedPart === selectedPart ? null : selectedPart;
        if (isolatedPart) framePart(isolatedPart);
      }
      hudBoxesDirty = true;
      applySelectionStyling();
      return Boolean(isolatedPart);
    },
    resetView() {
      const key = activeKey();
      if (key.startsWith('type:')) {
        const meta = getNeuronType(activeNeuronType);
        focusCamera(meta.camera, meta.target);
        return;
      }
      const stage = STUDIO_STAGES[sampleElectrophysiology(activeTime, activeCondition).stageIdx];
      if (!labState && autoFollow && stage && activeScale === stage.scale) {
        focusCamera(stage.camera.pos, stage.camera.target);
      } else {
        const meta = STUDIO_SCALES.find(s => s.id === activeScale);
        if (meta) focusCamera(meta.camera, meta.target);
      }
    },
    partsForActiveScale() {
      const meshes = meshMaps.get(activeKey());
      if (!meshes) return [];
      return [...meshes.keys()].filter(k => STUDIO_PARTS[k]).map(k => ({ id: k, ...STUDIO_PARTS[k] }));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(veilTimer);
      ro.disconnect();
      controls.dispose();
      decoder.dispose();
      envRT.dispose();
      pmrem.dispose();
      bgTexture?.dispose();
      composer?.dispose();
      for (const group of models.values()) disposeGroup(group);
      for (const pool of Object.values(pools)) {
        for (const item of Object.values(pool)) {
          if (item?.geom) item.geom.dispose();
          if (item?.mat) item.mat.dispose();
        }
      }
      for (const rc of ribosomeClouds.values()) {
        rc.geom60.dispose(); rc.geom40.dispose(); rc.mat60.dispose(); rc.mat40.dispose();
      }
      debyeGeom.dispose(); icfGlowMat.dispose(); ecfGlowMat.dispose();
      stimRingGeom.dispose(); stimRingMat.dispose();
      drugMat.dispose();
      for (const p of drugPlugs) p.geometry.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      scaleVeil.remove();
      hoverTip.remove();
      pinOverlay.remove();
      canvas.remove();
    }
  };
}
