import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { organAssetUrl } from './organ-asset-url.js';
import { STUDIO_PARTS, STUDIO_SCALES, STUDIO_STAGES, sampleElectrophysiology } from './neuron-studio-data.js';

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
  'Axon_axolemma', 'Nodes_of_Ranvier', 'Axon_terminals'
]);

function makeInstancedPool(scene, count, radius, colorHex, emissiveHex) {
  const geom = new THREE.SphereGeometry(radius, 12, 8);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity: 0.72,
    roughness: 0.25,
    metalness: 0.05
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
  camera.position.set(0.35, 0.72, 6.2);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Interactive 3D Neuron Studio canvas. Drag to orbit, scroll to zoom, click a structure to inspect.');
  viewport.append(canvas);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.085;
  controls.minDistance = 0.45;
  controls.maxDistance = 14.0;

  // Calibrated multi-point studio lighting rig for sculpted depth without blowout
  const hemi = new THREE.HemisphereLight(0xeef6ff, 0x16282e, 0.92);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.55);
  keyLight.position.set(3.2, 4.5, 5.2);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x7be0f5, 1.15);
  rimLight.position.set(-4.0, 2.2, -3.5);
  scene.add(rimLight);
  const bounceLight = new THREE.DirectionalLight(0xf7cdb0, 0.45);
  bounceLight.position.set(0.0, -3.8, 2.0);
  scene.add(bounceLight);
  const camLight = new THREE.DirectionalLight(0xffffff, 0.34);
  camLight.position.set(0.2, 0.4, 1.0);
  camera.add(camLight);
  scene.add(camera);

  // Pin overlay container
  const pinOverlay = document.createElement('div');
  pinOverlay.className = 'ns-pin-layer';
  viewport.append(pinOverlay);

  const models = new Map();
  const meshMaps = new Map();
  const scaleExtras = new Map();
  const waveUniforms = {
    uWaveX: { value: -10.0 },
    uWaveWidth: { value: 0.45 },
    uWaveStrength: { value: 0.0 },
    uWaveColor: { value: new THREE.Color('#ffbe52') },
    uHyperX: { value: -10.0 },
    uHyperStrength: { value: 0.0 },
    uHyperColor: { value: new THREE.Color('#6a8cff') },
    uLeakRingX: { value: 0.33 },
    uLeakStrength: { value: 0.0 }
  };

  // Particle pools per scale
  const pools = {};
  const particleRoot = new THREE.Group();
  scene.add(particleRoot);
  pools.cell = {
    root: new THREE.Group(),
    na: makeInstancedPool(scene, 72, 0.022, 0xffc65c, 0xff9f24),
    k: makeInstancedPool(scene, 48, 0.020, 0x4de2d1, 0x19b8a8),
    pulse: makeInstancedPool(scene, 36, 0.028, 0xffe488, 0xffae33)
  };
  pools.membrane = {
    root: new THREE.Group(),
    na: makeInstancedPool(scene, 68, 0.029, 0xffc65c, 0xff9914),
    k: makeInstancedPool(scene, 68, 0.029, 0x45e3d3, 0x15b8a8),
    atp: makeInstancedPool(scene, 6, 0.026, 0xfff08a, 0xffcf3d)
  };
  pools.synapse = {
    root: new THREE.Group(),
    ca: makeInstancedPool(scene, 36, 0.023, 0x57bfff, 0x2694ff),
    nt: makeInstancedPool(scene, 64, 0.020, 0xff9b66, 0xff6d38),
    post: makeInstancedPool(scene, 48, 0.022, 0xffd069, 0xffa02e)
  };
  for (const [k, p] of Object.entries(pools)) {
    for (const key of Object.keys(p)) {
      if (p[key]?.mesh) {
        p[key].mesh.visible = false;
        p.root.add(p[key].mesh);
      }
    }
    particleRoot.add(p.root);
  }

  let activeScale = 'cell';
  let activeTime = 0;
  let activeCondition = 'normal';
  let labelMode = 'stage'; // 'stage' | 'all' | 'off'
  let selectedPart = null;
  let isolatedPart = null;
  let autoFollow = true;
  let userMoved = false;
  let disposed = false;
  let rafId = 0;
  let lastOccludeCheck = 0;

  const camTargetGoal = new THREE.Vector3(0.15, 0.0, 0.0);
  const camPosGoal = new THREE.Vector3(0.35, 0.72, 6.2);
  let cameraMoving = false;

  const decoder = new DRACOLoader().setDecoderPath(new URL('vendor/draco/', document.baseURI).href).setWorkerLimit(1);
  const loader = new GLTFLoader().setDRACOLoader(decoder);

  const pins = new Map(); // meshName -> { el, line, tag, anchor, occluded }
  const anchorCache = new Map(); // scale -> Map(meshName -> { mesh, local })

  function injectMembraneWaveShader(mat) {
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, waveUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPosNS;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldPosNS = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vWorldPosNS;
          uniform float uWaveX;
          uniform float uWaveWidth;
          uniform float uWaveStrength;
          uniform vec3 uWaveColor;
          uniform float uHyperX;
          uniform float uHyperStrength;
          uniform vec3 uHyperColor;
          uniform float uLeakRingX;
          uniform float uLeakStrength;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float dWave = abs(vWorldPosNS.x - uWaveX);
          float wFactor = exp(-0.5 * (dWave * dWave) / max(0.01, uWaveWidth * uWaveWidth)) * uWaveStrength;
          float dHyper = abs(vWorldPosNS.x - uHyperX);
          float hFactor = exp(-0.5 * (dHyper * dHyper) / 0.14) * uHyperStrength;
          float dLeak = abs(vWorldPosNS.x - uLeakRingX);
          float lFactor = exp(-0.5 * (dLeak * dLeak) / 0.09) * uLeakStrength;
          float fresnel = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.2);
          totalEmissiveRadiance += uWaveColor * wFactor * (0.65 + 0.85 * fresnel);
          totalEmissiveRadiance += uHyperColor * hFactor * (0.45 + 0.55 * fresnel);
          totalEmissiveRadiance += vec3(1.0, 0.48, 0.25) * lFactor * 0.55;`);
    };
    mat.customProgramCacheKey = () => 'osteon-neuron-wave-v1';
  }

  function prepareLoadedScene(scaleId, gltfScene) {
    gltfScene.updateMatrixWorld(true);
    const byName = new Map();
    const extras = {};
    const anchors = new Map();
    const frontDir = new THREE.Vector3(0.15, 0.18, 1).normalize();
    const ray = new THREE.Raycaster();

    gltfScene.traverse(obj => {
      if (!obj.isMesh) return;
      byName.set(obj.name, obj);
      if (obj.userData.axon_path) extras.axonPath = chunkVec3(obj.userData.axon_path);
      if (obj.userData.node_centers) extras.nodeCenters = chunkVec3(obj.userData.node_centers);
      if (obj.userData.terminal_paths) extras.terminalPaths = obj.userData.terminal_paths.map(chunkVec3);
      if (obj.userData.cav_sites) extras.cavSites = chunkVec2(obj.userData.cav_sites);
      if (obj.userData.reuptake_sites) extras.reuptakeSites = chunkVec2(obj.userData.reuptake_sites);
      if (obj.userData.enzyme_sites) extras.enzymeSites = chunkVec3(obj.userData.enzyme_sites);
      if (obj.userData.receptor_site) {
        extras.receptorSites ||= [];
        extras.receptorSites.push(new THREE.Vector3(...obj.userData.receptor_site));
      }
      if (obj.userData.fusion_site) extras.fusionSite = new THREE.Vector3(...obj.userData.fusion_site);

      // Material polish: clone so base colors & transparency stay independent
      const mats = [].concat(obj.material).map(m => {
        const clone = m.clone();
        clone.side = THREE.DoubleSide;
        if (obj.geometry.getAttribute('color')) clone.vertexColors = true;
        clone.userData.baseOpacity = clone.opacity;
        clone.userData.baseTransparent = clone.transparent;
        if (scaleId === 'cell' && MEMBRANE_WAVE_NAMES.has(obj.name)) {
          injectMembraneWaveShader(clone);
        }
        return clone;
      });
      obj.material = Array.isArray(obj.material) ? mats : mats[0];

      // Compute clean surface anchor point for 3D leader pin
      if (STUDIO_PARTS[obj.name]) {
        const box = new THREE.Box3().setFromObject(obj);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const probeOrigin = center.clone().addScaledVector(frontDir, Math.max(size.length(), 0.5) * 1.4);
        ray.set(probeOrigin, center.clone().sub(probeOrigin).normalize());
        const hit = ray.intersectObject(obj, false)[0];
        const worldAnchor = hit ? hit.point.clone() : center.clone();
        const local = obj.worldToLocal(worldAnchor);
        anchors.set(obj.name, { mesh: obj, local });
      }
    });

    gltfScene.visible = false;
    scene.add(gltfScene);
    models.set(scaleId, gltfScene);
    meshMaps.set(scaleId, byName);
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
  async function ensureScale(scaleId) {
    if (models.has(scaleId)) return models.get(scaleId);
    if (!loadingPromises.has(scaleId)) {
      const meta = STUDIO_SCALES.find(s => s.id === scaleId);
      const promise = loader.loadAsync(organAssetUrl(meta.asset)).then(gltf => {
        if (disposed) {
          disposeGroup(gltf.scene);
          return null;
        }
        return prepareLoadedScene(scaleId, gltf.scene);
      });
      loadingPromises.set(scaleId, promise);
    }
    return loadingPromises.get(scaleId);
  }

  function setActiveScale(scaleId) {
    activeScale = scaleId;
    for (const [id, group] of models) group.visible = (id === scaleId);
    for (const [id, pool] of Object.entries(pools)) pool.root.visible = (id === scaleId);
    rebuildPins();
    applySelectionStyling();
  }

  function rebuildPins() {
    pinOverlay.replaceChildren();
    pins.clear();
    const anchors = anchorCache.get(activeScale);
    if (!anchors) return;
    for (const [name, anchor] of anchors) {
      const info = STUDIO_PARTS[name];
      if (!info) continue;
      // Avoid duplicate clutter pins on paired gate/receptor siblings unless selected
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
    const meshes = meshMaps.get(activeScale);
    if (!meshes) return;
    const stage = STUDIO_STAGES[sampleElectrophysiology(activeTime, activeCondition).stageIdx];
    const focusSet = new Set(stage?.focusParts || []);

    for (const [name, mesh] of meshes) {
      const isSelected = name === selectedPart;
      const isIsolated = Boolean(isolatedPart);
      if (isIsolated) {
        mesh.visible = name === isolatedPart;
      } else {
        mesh.visible = true;
      }
      const inStageFocus = focusSet.has(name);
      for (const mat of [].concat(mesh.material)) {
        // Highlight selected or active-stage structures cleanly while preserving PBR colors
        if (isSelected) {
          mat.emissive.set('#ffc563');
          mat.emissiveIntensity = 0.55;
        } else if (inStageFocus && !selectedPart) {
          mat.emissive.set('#2c6658');
          mat.emissiveIntensity = 0.22;
        } else {
          mat.emissive.setHex(0);
          mat.emissiveIntensity = 0.0;
        }
        // Demyelination visualization: ghost Internode 2 myelin area in cell view
        if (activeScale === 'cell' && name === 'Myelin_sheath') {
          if (activeCondition === 'demyelinated') {
            mat.transparent = true;
            mat.opacity = 0.36;
          } else {
            mat.transparent = mat.userData.baseTransparent;
            mat.opacity = mat.userData.baseOpacity;
          }
        } else if (selectedPart && !isSelected && !isIsolated) {
          mat.transparent = true;
          mat.opacity = 0.35;
        } else {
          mat.transparent = mat.userData.baseTransparent;
          mat.opacity = mat.userData.baseOpacity;
        }
        mat.depthWrite = !mat.transparent || mat.opacity >= 0.9;
      }
    }
  }

  const dummy = new THREE.Object3D();
  function setIon(poolMesh, idx, x, y, z, scale = 1.0) {
    dummy.position.set(x, y, z);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    poolMesh.setMatrixAt(idx, dummy.matrix);
  }

  function samplePath(pts, frac) {
    if (!pts || pts.length < 2) return new THREE.Vector3();
    const u = Math.max(0, Math.min(1, frac)) * (pts.length - 1);
    const i = Math.min(pts.length - 2, Math.floor(u));
    return pts[i].clone().lerp(pts[i + 1], u - i);
  }

  // Real-time 60fps animation update driven by normalized timeline t and clock sec
  function updateSimulation(t, cond, clockSec) {
    activeTime = t;
    activeCondition = cond;
    const state = sampleElectrophysiology(t, cond);
    const targetScale = state.stage.scale;
    if (models.has(targetScale) && activeScale !== targetScale && autoFollow) {
      setActiveScale(targetScale);
      callbacks.onScaleChange?.(targetScale);
    }

    const meshes = meshMaps.get(activeScale);
    if (!meshes) return;

    // 1. CELL SCALE ANIMATION
    if (activeScale === 'cell') {
      const extras = scaleExtras.get('cell') || {};
      const axonPath = extras.axonPath || [];
      const nodeCenters = extras.nodeCenters || [];
      const termPaths = extras.terminalPaths || [];
      const cellPool = pools.cell;
      cellPool.na.mesh.visible = true;
      cellPool.k.mesh.visible = true;
      cellPool.pulse.mesh.visible = true;

      // Update wave shader uniforms
      if (state.stageIdx === 1) {
        // Dendritic graded potentials sweeping inward [-3.6 -> -2.0]
        const p = state.local;
        waveUniforms.uWaveX.value = -3.7 + 1.5 * p;
        waveUniforms.uWaveWidth.value = 0.65;
        waveUniforms.uWaveStrength.value = cond === 'inhibitory' ? 0.65 : 0.75 * (1 - 0.35 * p);
        waveUniforms.uWaveColor.value.set(cond === 'inhibitory' ? '#5e95ff' : '#ffba49');
        waveUniforms.uHyperStrength.value = 0;
        waveUniforms.uLeakStrength.value = 0;
      } else if (state.stageIdx === 2) {
        // Summation at soma & AIS [-2.1 -> -1.1]
        const p = state.local;
        waveUniforms.uWaveX.value = -2.2 + 1.05 * p;
        waveUniforms.uWaveWidth.value = 0.55;
        waveUniforms.uWaveStrength.value = cond === 'subthreshold' ? 0.35 * (1 - p) : cond === 'inhibitory' ? 0.45 : 0.45 + 0.85 * p;
        waveUniforms.uWaveColor.value.set(cond === 'inhibitory' ? '#5e95ff' : '#ffd257');
        waveUniforms.uHyperStrength.value = 0;
        waveUniforms.uLeakStrength.value = 0;
      } else if (state.stageIdx === 5) {
        // Saltatory conduction along axon [-1.15 -> +3.35]
        const p = state.local;
        const maxReach = cond === 'demyelinated' ? 0.38 : cond === 'normal' ? 1.0 : 0.08;
        const clampedP = Math.min(p, maxReach);
        const wx = -1.15 + 4.55 * clampedP;
        waveUniforms.uWaveX.value = wx;
        waveUniforms.uWaveWidth.value = 0.34;
        waveUniforms.uWaveStrength.value = cond === 'subthreshold' || cond === 'inhibitory' ? 0 : cond === 'demyelinated' && p > 0.32 ? Math.max(0.15, 1.1 - (p - 0.32) * 3.0) : 1.15;
        waveUniforms.uWaveColor.value.set('#ffcb59');
        waveUniforms.uHyperX.value = wx - 0.72;
        waveUniforms.uHyperStrength.value = cond === 'subthreshold' || cond === 'inhibitory' ? 0 : 0.60;
        waveUniforms.uLeakStrength.value = cond === 'demyelinated' && p > 0.22 ? 0.85 : 0;
      } else {
        waveUniforms.uWaveStrength.value = Math.max(0, (state.vm + 70) / 100) * 0.65;
        waveUniforms.uWaveX.value = state.stageIdx < 3 ? -2.3 : 3.2;
        waveUniforms.uHyperStrength.value = 0;
        waveUniforms.uLeakStrength.value = 0;
      }

      // Animate particle streams in cell view
      let naCount = 0, kCount = 0, pulseCount = 0;
      if (state.stageIdx === 0) {
        // Resting polarized membrane subtle ambient K+ leak sparkles near soma & AIS
        for (let i = 0; i < 14; i++) {
          const f = (clockSec * 0.38 + i / 14) % 1;
          const ax = -2.1 + i * 0.32;
          const r = 0.22 + 0.14 * f;
          const ang = i * 1.4;
          setIon(cellPool.k.mesh, kCount++, ax, Math.cos(ang) * r, Math.sin(ang) * r, Math.sin(Math.PI * f) * 0.75);
        }
      }
      if (state.stageIdx === 1 || state.stageIdx === 2) {
        // Dendritic graded currents streaming inward to soma/AIS
        const dirs = [[-1, 0.12, 0.05], [-0.82, 0.68, -0.18], [-0.74, -0.68, 0.16], [-0.24, 0.94, 0.12]];
        for (let i = 0; i < 24; i++) {
          const d = dirs[i % dirs.length];
          const phase = ((clockSec * 0.65 + i / 24) % 1);
          const dist = 1.45 * (1 - phase);
          const x = -2.35 + d[0] * dist;
          const y = d[1] * dist;
          const z = d[2] * dist + 0.04;
          const s = (cond === 'subthreshold' ? 0.65 : 1.0) * Math.sin(Math.PI * phase);
          if (cond === 'inhibitory') setIon(cellPool.k.mesh, kCount++, x, y, z, s);
          else setIon(cellPool.na.mesh, naCount++, x, y, z, s);
        }
      }
      if (state.stageIdx === 5 && state.firesSpike && axonPath.length) {
        // Axial cytoplasmic local current pulses racing beneath myelin + nodal Na+ bursts
        const maxFrac = cond === 'demyelinated' ? 0.44 : 1.0;
        for (let i = 0; i < cellPool.pulse.count; i++) {
          const frac = ((clockSec * 0.72 + i / cellPool.pulse.count) % 1) * maxFrac;
          const p = samplePath(axonPath, frac);
          const nearActive = Math.exp(-((p.x - waveUniforms.uWaveX.value) ** 2) / 0.35);
          const leakY = cond === 'demyelinated' && p.x > -0.02 ? (i % 2 ? 1 : -1) * 0.14 * ((p.x + 0.02) * 1.4) : 0;
          setIon(cellPool.pulse.mesh, pulseCount++, p.x, p.y + leakY, p.z + 0.02, 0.45 + 0.95 * nearActive);
        }
        // Nodal Na+ entry bursts at exposed Nodes of Ranvier
        nodeCenters.forEach((nc, idx) => {
          const active = cond !== 'demyelinated' || idx === 0;
          if (!active) return;
          for (let j = 0; j < 8; j++) {
            const ang = (j / 8) * Math.PI * 2 + clockSec * 1.8;
            const r = 0.22 * (1 - ((clockSec * 1.1 + j / 8) % 1));
            setIon(cellPool.na.mesh, naCount++, nc.x, nc.y + Math.cos(ang) * r, nc.z + Math.sin(ang) * r, 0.85);
          }
        });
        // Telodendria arrival sparkles
        if (cond === 'normal') {
          termPaths.slice(0, 3).forEach((tp, ti) => {
            const f = (clockSec * 1.1 + ti * 0.3) % 1;
            const p = samplePath(tp, f);
            setIon(cellPool.na.mesh, naCount++, p.x, p.y, p.z, 0.9);
          });
        }
      }
      for (let i = naCount; i < cellPool.na.count; i++) setIon(cellPool.na.mesh, i, 0, 0, 0, 0);
      for (let i = kCount; i < cellPool.k.count; i++) setIon(cellPool.k.mesh, i, 0, 0, 0, 0);
      for (let i = pulseCount; i < cellPool.pulse.count; i++) setIon(cellPool.pulse.mesh, i, 0, 0, 0, 0);
      cellPool.na.mesh.instanceMatrix.needsUpdate = true;
      cellPool.k.mesh.instanceMatrix.needsUpdate = true;
      cellPool.pulse.mesh.instanceMatrix.needsUpdate = true;
    }

    // 2. MEMBRANE / CHANNEL CUTAWAY SCALE ANIMATION
    if (activeScale === 'membrane') {
      const mPool = pools.membrane;
      mPool.na.mesh.visible = true;
      mPool.k.mesh.visible = true;
      mPool.atp.mesh.visible = true;

      // Mechanical channel gates & pump
      const rocker = meshes.get('NaK_pump_rocker');
      if (rocker) rocker.rotation.z = 0.34 * Math.sin(clockSec * 2.4);

      const navL = meshes.get('Nav_activation_gate_L');
      const navR = meshes.get('Nav_activation_gate_R');
      if (navL) navL.rotation.z = -1.05 * state.mGate;
      if (navR) navR.rotation.z = 1.05 * state.mGate;

      const navH = meshes.get('Nav_inactivation_gate');
      if (navH) navH.rotation.z = 0.72 * state.hGate; // swings UP into inner pore mouth

      const kvL = meshes.get('Kv_activation_gate_L');
      const kvR = meshes.get('Kv_activation_gate_R');
      if (kvL) kvL.rotation.z = -1.02 * state.nGate;
      if (kvR) kvR.rotation.z = 1.02 * state.nGate;

      // Ion populations:
      let naI = 0, kI = 0, atpI = 0;
      // Ambient ECF Na+ (top) & active Na+/K+ pump transport (3 Na+ out, 2 K+ in)
      for (let i = 0; i < 24; i++) {
        const x = -1.55 + ((i * 0.63 + clockSec * 0.14) % 3.1);
        const y = 0.56 + 0.24 * Math.sin(i * 1.9 + clockSec * 1.1);
        const z = -0.35 + 0.65 * ((i * 0.37) % 1);
        setIon(mPool.na.mesh, naI++, x, y, z, 0.72);
      }
      // 3 Na+ actively pumped UP through Na+/K+ ATPase (-1.18)
      for (let i = 0; i < 3; i++) {
        const f = (clockSec * 0.55 + i / 3) % 1;
        setIon(mPool.na.mesh, naI++, -1.18 + 0.03 * Math.sin(f * 6), -0.45 + 0.95 * f, 0.04, Math.sin(Math.PI * f) * 1.05);
      }
      // Massive Na+ influx through Nav (+0.34) when m-gate open & h-gate unblocked!
      const naConduct = Math.max(0, state.mGate * (1 - state.hGate * 0.92));
      if (naConduct > 0.08) {
        for (let i = 0; i < 26; i++) {
          const f = (clockSec * 1.45 + i / 26) % 1;
          const x = 0.34 + 0.035 * Math.sin(i * 2.3 + f * 6);
          const y = 0.52 - 1.10 * f;
          const z = 0.04 * Math.cos(i * 1.7);
          setIon(mPool.na.mesh, naI++, x, y, z, (0.55 + 0.65 * naConduct) * Math.sin(Math.PI * f));
        }
      }

      // Ambient ICF K+ (bottom)
      for (let i = 0; i < 24; i++) {
        const x = -1.55 + ((i * 0.59 - clockSec * 0.12 + 3.1) % 3.1);
        const y = -0.58 - 0.22 * Math.cos(i * 2.1 + clockSec);
        const z = -0.35 + 0.65 * ((i * 0.43) % 1);
        setIon(mPool.k.mesh, kI++, x, y, z, 0.72);
      }
      // 2 K+ pumped DOWN through Na+/K+ ATPase (-1.18)
      for (let i = 0; i < 2; i++) {
        const f = (clockSec * 0.55 + 0.4 + i * 0.5) % 1;
        setIon(mPool.k.mesh, kI++, -1.16, 0.48 - 0.95 * f, -0.02, Math.sin(Math.PI * f) * 1.0);
      }
      // Steady resting K+ leak outward through K+ leak channel (-0.42)
      for (let i = 0; i < 5; i++) {
        const f = (clockSec * 0.45 + i / 5) % 1;
        setIon(mPool.k.mesh, kI++, -0.42 + 0.02 * Math.sin(i), -0.42 + 0.88 * f, 0.02, Math.sin(Math.PI * f) * 0.85);
      }
      // Vigorous K+ efflux through Kv (+1.14) during repolarization & undershoot
      if (state.nGate > 0.08) {
        for (let i = 0; i < 24; i++) {
          const f = (clockSec * 1.35 + i / 24) % 1;
          const x = 1.14 + 0.03 * Math.sin(i * 1.8);
          const y = -0.50 + 1.08 * f;
          const z = 0.03 * Math.cos(i * 2.1);
          setIon(mPool.k.mesh, kI++, x, y, z, (0.55 + 0.65 * state.nGate) * Math.sin(Math.PI * f));
        }
      }

      // ATP sparkle docking at pump binding site
      const atpF = (clockSec * 0.55) % 1;
      setIon(mPool.atp.mesh, atpI++, -1.04 + 0.06 * Math.sin(atpF * Math.PI), -0.58 + 0.14 * Math.sin(atpF * Math.PI), 0.10, 0.7 + 0.4 * Math.sin(atpF * Math.PI));

      for (let i = naI; i < mPool.na.count; i++) setIon(mPool.na.mesh, i, 0, 0, 0, 0);
      for (let i = kI; i < mPool.k.count; i++) setIon(mPool.k.mesh, i, 0, 0, 0, 0);
      for (let i = atpI; i < mPool.atp.count; i++) setIon(mPool.atp.mesh, i, 0, 0, 0, 0);
      mPool.na.mesh.instanceMatrix.needsUpdate = true;
      mPool.k.mesh.instanceMatrix.needsUpdate = true;
      mPool.atp.mesh.instanceMatrix.needsUpdate = true;
    }

    // 3. CHEMICAL SYNAPSE SCALE ANIMATION
    if (activeScale === 'synapse') {
      const sPool = pools.synapse;
      sPool.ca.mesh.visible = true;
      sPool.nt.mesh.visible = true;
      sPool.post.mesh.visible = true;
      const extras = scaleExtras.get('synapse') || {};
      const cavSites = extras.cavSites || [[-0.52, 0.14], [0.52, 0.14]];
      const recSites = extras.receptorSites || [new THREE.Vector3(-0.38, -0.22, 0.08), new THREE.Vector3(0.02, -0.22, 0.14), new THREE.Vector3(0.42, -0.22, 0.06)];
      const reupSites = extras.reuptakeSites || [[-0.78, -0.10], [0.78, -0.10]];

      // Cav gates open on depolarization arrival
      for (let i = 0; i < 2; i++) {
        const g = meshes.get(`Cav_gate_${i}`);
        if (g) g.scale.set(1 - 0.75 * state.gCa, 1, 1 - 0.75 * state.gCa);
      }

      // Fusing vesicle morph target (Exocytosis -> omega pore) & SNARE tightening
      const fus = meshes.get('Fusing_synaptic_vesicle');
      if (fus?.morphTargetInfluences) {
        fus.morphTargetInfluences[0] = state.vesicleFusion;
      }
      const snare = meshes.get('SNARE_complexes');
      if (snare) snare.scale.set(1 + 0.12 * state.vesicleFusion, 1 - 0.25 * state.vesicleFusion, 1);

      // Postsynaptic ligand-gated receptors twist open upon external ligand binding
      for (let i = 0; i < 3; i++) {
        const rec = meshes.get(`Ligand_gated_receptor_${i}`);
        if (rec?.morphTargetInfluences) rec.morphTargetInfluences[0] = state.receptorOpen;
      }

      // Particle streams:
      let caI = 0, ntI = 0, postI = 0;
      // Ca2+ ions entering Cav channels (y: 0.05 -> 0.55)
      if (state.gCa > 0.05) {
        for (let i = 0; i < 24; i++) {
          const [cx, cz] = cavSites[i % cavSites.length];
          const f = (clockSec * 1.15 + i / 24) % 1;
          const x = cx + (cx < 0 ? 0.16 : -0.16) * Math.max(0, f - 0.45);
          const y = 0.02 + 0.46 * f;
          const z = cz + 0.04 * Math.sin(i * 2.1);
          setIon(sPool.ca.mesh, caI++, x, y, z, Math.sin(Math.PI * f) * state.gCa * 1.15);
        }
      }

      // Neurotransmitter quanta: start inside vesicle -> pour out of omega pore -> bind EXTERNAL receptor lobes -> reuptake/clearance
      const ntRelease = state.stageIdx >= 6 && state.firesSpike ? Math.max(0, state.vesicleFusion) : 0;
      const inClearance = state.stageIdx === 7 && state.local > 0.52;
      const clearFrac = inClearance ? (state.local - 0.52) / 0.48 : 0;
      for (let i = 0; i < 32; i++) {
        if (!state.firesSpike && cond !== 'inhibitory') break;
        if (cond === 'subthreshold') break;
        const targetRec = recSites[i % recSites.length];
        const reup = reupSites[i % reupSites.length];
        if (ntRelease < 0.18 && state.stageIdx === 6) {
          // Packed inside docked vesicle before fusion
          const a = i * 2.4, r = 0.07 * ((i % 3 + 1) / 3);
          setIon(sPool.nt.mesh, ntI++, r * Math.cos(a), 0.43 + 0.05 * Math.sin(i), 0.12 + r * Math.sin(a), 0.85);
        } else if (ntRelease > 0.05 || state.stageIdx === 7) {
          if (inClearance && i % 2 === 0) {
            // Reuptake back into presynaptic transporters
            const f = Math.min(1, clearFrac * 1.3);
            const sx = targetRec.x + (reup[0] - targetRec.x) * f;
            const sy = -0.07 + 0.48 * f;
            const sz = targetRec.z + (reup[1] - targetRec.z) * f;
            setIon(sPool.nt.mesh, ntI++, sx, sy, sz, Math.max(0, 1 - f * 0.8) * 0.9);
          } else {
            // Diffusion from fusion pore (0, 0.28, 0.12) to EXTERNAL receptor pocket (targetRec.y + 0.14 = -0.08)!
            // Critically stays ABOVE the postsynaptic membrane (-0.22), never entering the receiving cell.
            const travel = state.stageIdx === 6 ? Math.min(1, state.local * 1.4) : 1.0;
            const jitter = 0.03 * Math.sin(clockSec * 4 + i * 1.7);
            const px = THREE.MathUtils.lerp(0.05 * Math.sin(i), targetRec.x + 0.04 * Math.cos(i), travel) + jitter;
            const py = THREE.MathUtils.lerp(0.32, -0.075, travel) + 0.02 * Math.cos(clockSec * 3.5 + i);
            const pz = THREE.MathUtils.lerp(0.12, targetRec.z + 0.03 * Math.sin(i), travel);
            setIon(sPool.nt.mesh, ntI++, px, py, pz, (1 - clearFrac * 0.85) * 0.95);
          }
        }
      }

      // Postsynaptic Na+ (or Cl- in inhibitory mode) passing downward through open receptor pores (-0.06 -> -0.78)
      if (state.receptorOpen > 0.08) {
        sPool.post.mat.color.setHex(cond === 'inhibitory' ? 0x829eff : 0xffd069);
        sPool.post.mat.emissive.setHex(cond === 'inhibitory' ? 0x4568ff : 0xff9f24);
        for (let i = 0; i < 24; i++) {
          const rec = recSites[i % recSites.length];
          const f = (clockSec * 1.3 + i / 24) % 1;
          const x = rec.x + 0.02 * Math.sin(i);
          const y = -0.06 - 0.68 * f;
          const z = rec.z + 0.02 * Math.cos(i);
          setIon(sPool.post.mesh, postI++, x, y, z, Math.sin(Math.PI * f) * state.receptorOpen * 1.15);
        }
      }

      for (let i = caI; i < sPool.ca.count; i++) setIon(sPool.ca.mesh, i, 0, 0, 0, 0);
      for (let i = ntI; i < sPool.nt.count; i++) setIon(sPool.nt.mesh, i, 0, 0, 0, 0);
      for (let i = postI; i < sPool.post.count; i++) setIon(sPool.post.mesh, i, 0, 0, 0, 0);
      sPool.ca.mesh.instanceMatrix.needsUpdate = true;
      sPool.nt.mesh.instanceMatrix.needsUpdate = true;
      sPool.post.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function updatePins(nowMs) {
    if (labelMode === 'off') {
      pinOverlay.hidden = true;
      return;
    }
    pinOverlay.hidden = false;
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    if (!width || !height) return;

    const stage = STUDIO_STAGES[sampleElectrophysiology(activeTime, activeCondition).stageIdx];
    const stageSet = new Set(stage?.pinParts || []);
    const meshes = meshMaps.get(activeScale);
    const dueOcclude = nowMs - lastOccludeCheck > 160;
    let candidates = null;
    if (dueOcclude && meshes) {
      lastOccludeCheck = nowMs;
      candidates = [...meshes.values()].filter(m => m.visible);
    }

    const ray = new THREE.Raycaster();
    const origin = camera.position;
    const tmp = new THREE.Vector3();
    const world = new THREE.Vector3();
    const toward = new THREE.Vector3();
    const occupied = [];
    const vpRect = viewport.getBoundingClientRect();
    const stageHost = viewport.parentElement || viewport;
    for (const hud of stageHost.querySelectorAll('.ns-oscilloscope, .ns-legend, .ns-selected-card')) {
      if (hud.hidden || !hud.offsetWidth || !hud.offsetHeight) continue;
      const r = hud.getBoundingClientRect();
      occupied.push({
        l: r.left - vpRect.left - 8,
        t: r.top - vpRect.top - 8,
        r: r.right - vpRect.left + 8,
        b: r.bottom - vpRect.top + 8
      });
    }
    const maxPins = width < 560 ? 4 : 99;
    let shownPins = 0;

    for (const [name, pin] of pins) {
      const show = !isolatedPart ? (labelMode === 'all' || stageSet.has(name) || name === selectedPart) : (name === isolatedPart);
      if (!show || !pin.anchor.mesh.visible || (name !== selectedPart && shownPins >= maxPins)) {
        pin.el.hidden = true;
        continue;
      }
      world.copy(pin.anchor.local);
      pin.anchor.mesh.localToWorld(world);
      tmp.copy(world).project(camera);
      if (tmp.z < -1 || tmp.z > 1 || Math.abs(tmp.x) > 0.98 || Math.abs(tmp.y) > 0.98) {
        pin.el.hidden = true;
        continue;
      }
      shownPins++;
      pin.el.hidden = false;
      pin.el.classList.toggle('ns-pin-active', name === selectedPart);

      if (dueOcclude && candidates) {
        const dist = toward.subVectors(world, origin).length();
        if (dist > 0.01) {
          ray.set(origin, toward.normalize());
          ray.far = dist * 0.97;
          const hits = ray.intersectObjects(candidates, false);
          pin.occluded = hits.some(h => h.object !== pin.anchor.mesh && (!h.object.material.transparent || h.object.material.opacity > 0.65));
        } else {
          pin.occluded = false;
        }
      }
      pin.el.classList.toggle('ns-pin-covered', pin.occluded);

      const x = (tmp.x + 1) * width * 0.5;
      const y = (1 - tmp.y) * height * 0.5;
      if (!pin.w) {
        pin.w = pin.tag.offsetWidth || 110;
        pin.h = pin.tag.offsetHeight || 24;
      }
      const w = pin.w, h = pin.h, gap = 16;
      const right = x < width * 0.5;
      const above = y > height * 0.45;
      const collides = (cx, cy) => occupied.some(b => cx < b.r + 4 && cx + w > b.l - 4 && cy < b.b + 4 && cy + h > b.t - 4);
      let lx = Math.max(6, Math.min(width - w - 6, right ? x + gap : x - gap - w));
      let ty = Math.max(6, Math.min(height - h - 6, above ? y - gap - h : y + gap));
      let placed = false;
      for (const gy of [gap, gap + h + 10, gap + (h + 10) * 2]) {
        for (const [r, a] of [[right, above], [!right, above], [right, !above], [!right, !above]]) {
          const cx = Math.max(6, Math.min(width - w - 6, r ? x + gap : x - gap - w));
          const cy = Math.max(6, Math.min(height - h - 6, a ? y - gy - h : y + gy));
          if (!collides(cx, cy)) {
            lx = cx;
            ty = cy;
            placed = true;
            break;
          }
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
    camPosGoal.set(...posArr);
    camTargetGoal.set(...targetArr);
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
    rebuildPins();
    applySelectionStyling();
    callbacks.onSelectPart?.(selectedPart);
  }

  function framePart(name) {
    const mesh = meshMaps.get(activeScale)?.get(name);
    if (!mesh) return;
    const box = new THREE.Box3().setFromObject(mesh);
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() * 0.5, 0.2);
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (dir.lengthSq() < 0.01) dir.set(0.15, 0.25, 1).normalize();
    const dist = Math.max(radius * 2.4, 0.75);
    focusCamera(center.clone().addScaledVector(dir, dist).toArray(), center.toArray());
  }

  // Click raycast picking on 3D meshes
  const pickRay = new THREE.Raycaster();
  const pointerDown = [0, 0];
  let downTime = 0;
  canvas.addEventListener('pointerdown', e => {
    pointerDown[0] = e.clientX;
    pointerDown[1] = e.clientY;
    downTime = performance.now();
    userMoved = true;
    cameraMoving = false;
    callbacks.onUserOrbit?.();
  });
  canvas.addEventListener('pointerup', e => {
    if (performance.now() - downTime > 380 || Math.hypot(e.clientX - pointerDown[0], e.clientY - pointerDown[1]) > 6) return;
    const meshes = meshMaps.get(activeScale);
    if (!meshes) return;
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((e.clientY - rect.top) / rect.height) * 2
    );
    pickRay.setFromCamera(ndc, camera);
    const hit = pickRay.intersectObjects([...meshes.values()].filter(m => m.visible), false)[0];
    if (hit && STUDIO_PARTS[hit.object.name]) {
      selectPart(hit.object.name === selectedPart ? null : hit.object.name);
    } else if (selectedPart) {
      selectPart(null);
    }
  });

  function resize() {
    const w = viewport.clientWidth, h = viewport.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(viewport);
  resize();

  function loop(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);
    if (cameraMoving && !userMoved) {
      camera.position.lerp(camPosGoal, 0.11);
      controls.target.lerp(camTargetGoal, 0.11);
      if (camera.position.distanceTo(camPosGoal) < 0.015 && controls.target.distanceTo(camTargetGoal) < 0.015) {
        cameraMoving = false;
      }
    }
    controls.update();
    callbacks.onFrame?.(nowMs);
    updateSimulation(activeTime, activeCondition, nowMs * 0.001);
    renderer.render(scene, camera);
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
      // Preload remaining two close-up scales quietly in background
      Promise.all([ensureScale('membrane'), ensureScale('synapse')]).then(() => {
        if (!disposed) callbacks.onAllLoaded?.();
      }).catch(err => console.warn('Neuron studio preload:', err));
      return s0;
    },
    async switchScale(scaleId) {
      await ensureScale(scaleId);
      if (disposed) return;
      setActiveScale(scaleId);
      const meta = STUDIO_SCALES.find(s => s.id === scaleId);
      if (meta) focusCamera(meta.camera, meta.target);
    },
    async goToStage(stage, snapCamera = true) {
      await ensureScale(stage.scale);
      if (disposed) return;
      if (activeScale !== stage.scale) setActiveScale(stage.scale);
      if (snapCamera || autoFollow) {
        focusCamera(stage.camera.pos, stage.camera.target);
      }
      applySelectionStyling();
    },
    setState(t, condition) {
      activeTime = t;
      activeCondition = condition;
      applySelectionStyling();
    },
    setAutoFollow(enabled) {
      autoFollow = Boolean(enabled);
      if (autoFollow) userMoved = false;
    },
    setLabelMode(mode) {
      labelMode = mode;
      updatePins(performance.now());
    },
    selectPart,
    framePart,
    toggleIsolate() {
      if (!selectedPart) {
        isolatedPart = null;
      } else {
        isolatedPart = isolatedPart === selectedPart ? null : selectedPart;
        if (isolatedPart) framePart(isolatedPart);
      }
      applySelectionStyling();
      return Boolean(isolatedPart);
    },
    resetView() {
      const stage = STUDIO_STAGES[sampleElectrophysiology(activeTime, activeCondition).stageIdx];
      if (autoFollow && stage && activeScale === stage.scale) {
        focusCamera(stage.camera.pos, stage.camera.target);
      } else {
        const meta = STUDIO_SCALES.find(s => s.id === activeScale);
        if (meta) focusCamera(meta.camera, meta.target);
      }
    },
    partsForActiveScale() {
      const meshes = meshMaps.get(activeScale);
      if (!meshes) return [];
      return [...meshes.keys()].filter(k => STUDIO_PARTS[k]).map(k => ({ id: k, ...STUDIO_PARTS[k] }));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      decoder.dispose();
      for (const group of models.values()) disposeGroup(group);
      for (const pool of Object.values(pools)) {
        for (const item of Object.values(pool)) {
          if (item?.geom) item.geom.dispose();
          if (item?.mat) item.mat.dispose();
        }
      }
      renderer.dispose();
      renderer.forceContextLoss();
      pinOverlay.remove();
      canvas.remove();
    }
  };
}
