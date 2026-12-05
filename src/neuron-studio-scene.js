import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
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

function makeInstancedPool(scene, count, radius, colorHex, emissiveHex, capsuleLen = 0) {
  const geom = capsuleLen > 0
    ? new THREE.CapsuleGeometry(radius, capsuleLen, 6, 12)
    : new THREE.SphereGeometry(radius, 16, 12);
  if (capsuleLen > 0) geom.rotateZ(Math.PI * 0.5);
  const mat = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity: 0.85,
    roughness: 0.18,
    metalness: 0.02,
    clearcoat: 0.65,
    clearcoatRoughness: 0.15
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
  renderer.toneMappingExposure = 0.98;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.56;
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

  // Subtle radial dissolve veil for smooth cross-scale transitions during continuous playback
  const scaleVeil = document.createElement('div');
  scaleVeil.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:2;opacity:0;transition:opacity 240ms ease;background:radial-gradient(circle at center,rgba(14,24,30,0.45),rgba(7,12,16,0.90));';
  viewport.append(scaleVeil);

  // Pin overlay container
  const pinOverlay = document.createElement('div');
  pinOverlay.className = 'ns-pin-layer';
  viewport.append(pinOverlay);

  const models = new Map();
  const meshMaps = new Map();
  const scaleExtras = new Map();
  const waveUniforms = {
    uWaveU: { value: -1.0 },
    uWaveWidth: { value: 0.085 },
    uWaveStrength: { value: 0.0 },
    uWaveColor: { value: new THREE.Color('#ffbe52') },
    uHyperU: { value: -1.0 },
    uHyperStrength: { value: 0.0 },
    uHyperColor: { value: new THREE.Color('#6a8cff') },
    uLeakU: { value: 0.56 },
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
    pulse: makeInstancedPool(scene, 36, 0.017, 0xffe488, 0xffae33, 0.068),
    vesicle: makeInstancedPool(scene, 14, 0.021, 0x9cf0d8, 0x35c2a0)
  };
  pools.cell.vesicle.mesh.renderOrder = 1;
  pools.membrane = {
    root: new THREE.Group(),
    na: makeInstancedPool(scene, 72, 0.029, 0xffc65c, 0xff9914),
    k: makeInstancedPool(scene, 72, 0.029, 0x45e3d3, 0x15b8a8),
    atp: makeInstancedPool(scene, 8, 0.026, 0xfff08a, 0xffcf3d)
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
  let isPlaying = false;
  let playSpeed = 1;
  let simTime = 0.0;
  let lastLoopMs = 0;
  let veilTimer = 0;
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

  const SUBSURFACE_TISSUES = new Map([
    ['Mitochondria', [0xf7a472, 0.24]],
    ['Presynaptic_mitochondrion', [0xf7a472, 0.24]],
    ['Nissl_bodies', [0x8ee5d8, 0.20]],
    ['Golgi_apparatus', [0xf5d487, 0.20]],
    ['Myelin_sheath', [0xa8e4f5, 0.20]],
    ['Schwann_cells', [0x8edbd0, 0.18]],
    ['Astrocytic_process', [0x8ee2ed, 0.22]],
    ['Phospholipid_bilayer_heads', [0xffe0a8, 0.18]],
    ['Presynaptic_terminal', [0xb5e6cf, 0.18]],
    ['Postsynaptic_membrane', [0xa8dec7, 0.18]],
    ['Fusing_synaptic_vesicle', [0xffcc8a, 0.24]],
    ['Reserve_synaptic_vesicles', [0xf7b988, 0.20]]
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
          float sssWrapNS = pow(1.0 - viewDotNS, 1.7) * (0.45 + 0.55 * viewDotNS);
          totalEmissiveRadiance += diffuseColor.rgb * uSssColor * sssWrapNS * uSssStrength;`);
    };
    mat.customProgramCacheKey = () => `osteon-neuron-sss-${tintHex.toString(16)}`;
  }

  function injectMembraneWaveShader(mat) {
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, waveUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\nvarying float vWaveU;\nvarying vec3 vWorldPosNS;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaveU = uv1.x;\nvWorldPosNS = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vWaveU;
          varying vec3 vWorldPosNS;
          uniform float uWaveU;
          uniform float uWaveWidth;
          uniform float uWaveStrength;
          uniform vec3 uWaveColor;
          uniform float uHyperU;
          uniform float uHyperStrength;
          uniform vec3 uHyperColor;
          uniform float uLeakU;
          uniform float uLeakStrength;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float viewDotW = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
          float fresnel = pow(1.0 - viewDotW, 2.1);
          float sssWrap = pow(1.0 - viewDotW, 1.7) * (0.45 + 0.55 * viewDotW);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.95, 0.80, 0.65) * sssWrap * 0.16;
          float dWave = abs(vWaveU - uWaveU);
          float wFactor = exp(-0.5 * (dWave * dWave) / max(0.0004, uWaveWidth * uWaveWidth)) * uWaveStrength;
          float dHyper = abs(vWaveU - uHyperU);
          float hFactor = exp(-0.5 * (dHyper * dHyper) / 0.0022) * uHyperStrength;
          float dLeak = abs(vWaveU - uLeakU);
          float lFactor = exp(-0.5 * (dLeak * dLeak) / 0.0018) * uLeakStrength;
          totalEmissiveRadiance += uWaveColor * wFactor * (0.65 + 0.90 * fresnel);
          totalEmissiveRadiance += uHyperColor * hFactor * (0.45 + 0.60 * fresnel);
          totalEmissiveRadiance += vec3(1.0, 0.48, 0.25) * lFactor * 0.58;`);
    };
    mat.customProgramCacheKey = () => 'osteon-neuron-wave-v3';
  }

  function toBiologicalPhysicalMat(srcMat, obj, scaleId) {
    const isOpenSheet = obj.name === 'Fusing_synaptic_vesicle';
    const isAxoplasm = obj.name === 'Axoplasm_core';
    const isMyelin = scaleId === 'cell' && obj.name === 'Myelin_sheath';
    const isOrganelle = obj.name === 'Nissl_bodies' || obj.name === 'Golgi_apparatus' || obj.name === 'Mitochondria' || obj.name === 'Presynaptic_mitochondrion';
    const transparent = isAxoplasm ? true : Boolean(srcMat.transparent);
    const opacity = isAxoplasm ? 0.24 : (srcMat.opacity ?? 1.0);
    const pbr = new THREE.MeshPhysicalMaterial({
      color: srcMat.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      map: srcMat.map || null,
      normalMap: srcMat.normalMap || null,
      normalScale: srcMat.normalScale ? srcMat.normalScale.clone() : new THREE.Vector2(1.0, 1.0),
      roughnessMap: srcMat.roughnessMap || null,
      roughness: isAxoplasm ? 0.16 : (srcMat.roughness ?? 0.42),
      metalness: srcMat.metalness ?? 0.0,
      metalnessMap: srcMat.metalnessMap || null,
      emissive: srcMat.emissive ? srcMat.emissive.clone() : new THREE.Color(0),
      emissiveIntensity: srcMat.emissiveIntensity ?? 1.0,
      transparent,
      opacity,
      depthWrite: !transparent || opacity >= 0.9,
      vertexColors: Boolean(obj.geometry.getAttribute('color')),
      side: isOpenSheet ? THREE.DoubleSide : THREE.FrontSide,
      clearcoat: isMyelin ? 0.42 : isAxoplasm ? 0.55 : 0.24,
      clearcoatRoughness: isMyelin ? 0.20 : 0.28,
      iridescence: isMyelin ? 0.22 : 0.0,
      iridescenceIOR: 1.35,
      sheen: isOrganelle ? 0.22 : 0.0,
      sheenColor: new THREE.Color(0xe6f2ee)
    });
    if (isAxoplasm) obj.renderOrder = 2;
    pbr.userData.baseOpacity = pbr.opacity;
    pbr.userData.baseTransparent = pbr.transparent;
    if (scaleId === 'cell' && MEMBRANE_WAVE_NAMES.has(obj.name)) {
      injectMembraneWaveShader(pbr);
    } else {
      const sssSpec = SUBSURFACE_TISSUES.get(obj.name);
      if (sssSpec) injectSubsurfaceScatter(pbr, sssSpec[0], sssSpec[1]);
    }
    return pbr;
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

      const mats = [].concat(obj.material).map(m => toBiologicalPhysicalMat(m, obj, scaleId));
      obj.material = Array.isArray(obj.material) ? mats : mats[0];

      // Use Blender-authored landmark pin_anchor (+ optional morph end pose) or surface probe fallback
      if (STUDIO_PARTS[obj.name]) {
        let local;
        if (Array.isArray(obj.userData.pin_anchor) && obj.userData.pin_anchor.length === 3) {
          const worldAnchor = new THREE.Vector3(...obj.userData.pin_anchor);
          local = obj.worldToLocal(worldAnchor);
        } else {
          const box = new THREE.Box3().setFromObject(obj);
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          const probeOrigin = center.clone().addScaledVector(frontDir, Math.max(size.length(), 0.5) * 1.4);
          ray.set(probeOrigin, center.clone().sub(probeOrigin).normalize());
          const hit = ray.intersectObject(obj, false)[0];
          const worldAnchor = hit ? hit.point.clone() : center.clone();
          local = obj.worldToLocal(worldAnchor);
        }
        let localMorph = null;
        if (Array.isArray(obj.userData.pin_anchor_morph) && obj.userData.pin_anchor_morph.length === 3) {
          localMorph = obj.worldToLocal(new THREE.Vector3(...obj.userData.pin_anchor_morph));
        }
        anchors.set(obj.name, { mesh: obj, local, localMorph });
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

  function setActiveScale(scaleId, withVeil = false) {
    if (withVeil && activeScale !== scaleId && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      clearTimeout(veilTimer);
      scaleVeil.style.transition = 'none';
      scaleVeil.style.opacity = '0.82';
      veilTimer = setTimeout(() => {
        scaleVeil.style.transition = 'opacity 260ms ease';
        scaleVeil.style.opacity = '0';
      }, 24);
    }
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
  function setIon(poolMesh, idx, x, y, z, scale = 1.0, quat = null) {
    dummy.position.set(x, y, z);
    if (quat) dummy.quaternion.copy(quat);
    else dummy.quaternion.identity();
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

  // Real-time 60fps animation update driven by normalized timeline t and unified simTime clock
  function updateSimulation(t, cond, clockSec) {
    activeTime = t;
    activeCondition = cond;
    const state = sampleElectrophysiology(t, cond);
    const targetScale = state.stage.scale;
    if (models.has(targetScale) && activeScale !== targetScale && autoFollow) {
      setActiveScale(targetScale, isPlaying);
      callbacks.onScaleChange?.(targetScale);
    }

    // Subtle microscopic approach dive right before crossing scale boundaries during continuous playback
    if (isPlaying && autoFollow && !userMoved && !cameraMoving) {
      if (state.stageIdx === 2 && state.local > 0.80) {
        const dive = (state.local - 0.80) / 0.20;
        camera.position.lerp(new THREE.Vector3(-1.42, 0.20, THREE.MathUtils.lerp(2.25, 1.48, dive)), 0.08);
        controls.target.lerp(new THREE.Vector3(-1.45, 0.01, 0.0), 0.08);
      } else if (state.stageIdx === 5 && cond === 'normal' && state.local > 0.80) {
        const dive = (state.local - 0.80) / 0.20;
        camera.position.lerp(new THREE.Vector3(THREE.MathUtils.lerp(0.35, 2.75, dive), THREE.MathUtils.lerp(0.68, 0.22, dive), THREE.MathUtils.lerp(4.40, 1.55, dive)), 0.08);
        controls.target.lerp(new THREE.Vector3(THREE.MathUtils.lerp(0.85, 3.32, dive), 0.08, 0.08), 0.08);
      }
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
      cellPool.vesicle.mesh.visible = true;

      // Update topological membrane wave shader uniforms (uv1.x in [0, 1]) & channel conductance glow
      const upInputs = meshes.get('Upstream_presynaptic_inputs');
      const nodalNavMesh = meshes.get('Nodal_ion_channels');
      const juxtaKvMesh = meshes.get('Juxtaparanodal_K_channels');
      const setGlow = (mesh, hex, intensity) => {
        if (!mesh || selectedPart) return;
        for (const mat of [].concat(mesh.material)) {
          mat.emissive.set(hex);
          mat.emissiveIntensity = intensity;
        }
      };

      if (state.stageIdx === 1) {
        // Dendritic graded potentials sweeping centripetally inward down all branches [0.02 -> 0.29]
        const p = state.local;
        waveUniforms.uWaveU.value = 0.02 + 0.27 * p;
        waveUniforms.uWaveWidth.value = 0.095;
        waveUniforms.uWaveStrength.value = cond === 'inhibitory' ? 0.65 : 0.85 * (1 - 0.30 * p);
        waveUniforms.uWaveColor.value.set(cond === 'inhibitory' ? '#5e95ff' : '#ffba49');
        waveUniforms.uHyperStrength.value = 0;
        waveUniforms.uLeakStrength.value = 0;
        const synPulse = 0.24 + 0.38 * (0.5 + 0.5 * Math.sin(clockSec * 5.0));
        setGlow(upInputs, cond === 'inhibitory' ? '#5c9bff' : '#ffb44d', synPulse);
      } else if (state.stageIdx === 2) {
        // Summation at soma & AIS [0.26 -> 0.39]
        const p = state.local;
        waveUniforms.uWaveU.value = 0.26 + 0.13 * p;
        waveUniforms.uWaveWidth.value = 0.085;
        waveUniforms.uWaveStrength.value = cond === 'subthreshold' ? 0.38 * (1 - p) : cond === 'inhibitory' ? 0.45 : 0.50 + 0.88 * p;
        waveUniforms.uWaveColor.value.set(cond === 'inhibitory' ? '#5e95ff' : '#ffd257');
        waveUniforms.uHyperStrength.value = 0;
        waveUniforms.uLeakStrength.value = 0;
      } else if (state.stageIdx === 5) {
        // Saltatory conduction: rapid internodal leap + brief nodal regeneration dwell at Nodes 1-3 [0.39 -> 0.96]
        const p = state.local;
        const maxReach = cond === 'demyelinated' ? 0.34 : cond === 'normal' ? 1.0 : 0.08;
        const clampedP = Math.min(p, maxReach);
        const saltaP = clampedP + 0.030 * Math.sin(clampedP * Math.PI * 6.0);
        const wu = 0.39 + 0.57 * saltaP;
        waveUniforms.uWaveU.value = wu;
        waveUniforms.uWaveWidth.value = 0.055;
        waveUniforms.uWaveStrength.value = cond === 'subthreshold' || cond === 'inhibitory' ? 0 : cond === 'demyelinated' && p > 0.28 ? Math.max(0.15, 1.15 - (p - 0.28) * 3.0) : 1.25;
        waveUniforms.uWaveColor.value.set('#ffcb59');
        waveUniforms.uHyperU.value = wu - 0.10;
        waveUniforms.uHyperStrength.value = cond === 'subthreshold' || cond === 'inhibitory' ? 0 : 0.65;
        waveUniforms.uLeakU.value = 0.57;
        waveUniforms.uLeakStrength.value = cond === 'demyelinated' && p > 0.18 ? 0.95 : 0;

        // Flash nodal Nav and juxtaparanodal Kv channels in synchrony with action potential wavefront
        let navFlash = 0.22, kvFlash = 0.16;
        if (state.firesSpike) {
          for (const nu of [0.555, 0.695, 0.835]) {
            navFlash = Math.max(navFlash, 0.22 + 0.90 * Math.exp(-((wu - nu) ** 2) / 0.0022));
            kvFlash = Math.max(kvFlash, 0.18 + 0.72 * Math.exp(-((wu - (nu + 0.06)) ** 2) / 0.0028));
          }
          if (cond === 'demyelinated' && p > 0.18) kvFlash = Math.max(kvFlash, 0.68);
        }
        setGlow(nodalNavMesh, '#ffcf54', navFlash);
        setGlow(juxtaKvMesh, '#45e3ff', kvFlash);
      } else {
        waveUniforms.uWaveStrength.value = Math.max(0, (state.vm + 70) / 100) * 0.65;
        waveUniforms.uWaveU.value = state.stageIdx < 3 ? 0.28 : 0.92;
        waveUniforms.uHyperStrength.value = 0;
        waveUniforms.uLeakStrength.value = 0;
      }
      if (!selectedPart) {
        if (state.stageIdx !== 1) setGlow(upInputs, '#000000', 0);
        if (state.stageIdx !== 5) {
          setGlow(nodalNavMesh, '#000000', 0);
          setGlow(juxtaKvMesh, '#000000', 0);
        }
      }

      // Kinesin axonal vesicle transport gliding steadily through semitransparent Axoplasm_core
      let vesCount = 0;
      if (axonPath.length) {
        for (let i = 0; i < cellPool.vesicle.count; i++) {
          const frac = (clockSec * 0.10 + i / cellPool.vesicle.count) % 1;
          const p = samplePath(axonPath, frac);
          const ang = i * 2.1;
          setIon(cellPool.vesicle.mesh, vesCount++, p.x, p.y + 0.022 * Math.cos(ang), p.z + 0.022 * Math.sin(ang), 0.72 * Math.sin(Math.PI * frac));
        }
      }

      // Animate particle streams in cell view
      let naCount = 0, kCount = 0, pulseCount = 0;
      if (state.stageIdx === 0) {
        for (let i = 0; i < 14; i++) {
          const f = (clockSec * 0.38 + i / 14) % 1;
          const ax = -2.1 + i * 0.32;
          const r = 0.22 + 0.14 * f;
          const ang = i * 1.4;
          setIon(cellPool.k.mesh, kCount++, ax, Math.cos(ang) * r, Math.sin(ang) * r, Math.sin(Math.PI * f) * 0.75);
        }
      }
      if (state.stageIdx === 1 || state.stageIdx === 2) {
        const dirs = [[-0.96, 0.14, -0.22], [-0.78, 0.58, -0.24], [-0.74, -0.62, -0.26], [-0.26, 0.92, -0.26]];
        for (let i = 0; i < 24; i++) {
          const d = dirs[i % dirs.length];
          const phase = ((clockSec * 0.65 + i / 24) % 1);
          const dist = 0.52 + 1.38 * (1 - phase);
          const x = -2.35 + d[0] * dist;
          const y = d[1] * dist;
          const z = d[2] * dist;
          const s = (cond === 'subthreshold' ? 0.65 : 1.0) * Math.sin(Math.PI * phase);
          if (cond === 'inhibitory') setIon(cellPool.k.mesh, kCount++, x, y, z, s);
          else setIon(cellPool.na.mesh, naCount++, x, y, z, s);
        }
      }
      if (state.stageIdx === 5 && state.firesSpike && axonPath.length) {
        const maxFrac = cond === 'demyelinated' ? 0.44 : 1.0;
        const activePulses = cond === 'demyelinated' ? 24 : cellPool.pulse.count;
        for (let i = 0; i < activePulses; i++) {
          const frac = ((clockSec * 0.72 + i / activePulses) % 1) * maxFrac;
          const p = samplePath(axonPath, frac);
          const uAx = 0.28 + frac * 0.62;
          const nearActive = Math.exp(-((uAx - waveUniforms.uWaveU.value) ** 2) / 0.008);
          setIon(cellPool.pulse.mesh, pulseCount++, p.x, p.y, p.z + 0.02, 0.50 + 0.90 * nearActive);
        }
        // Demyelination radial current leak across stripped Internode 2 (x ~ -0.02..0.68)
        if (cond === 'demyelinated' && state.local > 0.16) {
          for (let i = 0; i < 12; i++) {
            const fLeak = (clockSec * 0.92 + i / 12) % 1;
            const segFrac = 0.36 + (i / 11) * 0.15;
            const p = samplePath(axonPath, segFrac);
            const ang = (i * 2.39996) + clockSec * 0.6;
            const rad = 0.07 + 0.34 * fLeak;
            const sc = Math.sin(Math.PI * fLeak) * 0.92;
            setIon(cellPool.pulse.mesh, pulseCount++, p.x, p.y + Math.cos(ang) * rad, p.z + Math.sin(ang) * rad, sc);
            if (naCount < cellPool.na.count) {
              setIon(cellPool.na.mesh, naCount++, p.x + 0.02, p.y + Math.cos(ang + 0.8) * rad * 1.1, p.z + Math.sin(ang + 0.8) * rad * 1.1, sc * 0.85);
            }
          }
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
      for (let i = vesCount; i < cellPool.vesicle.count; i++) setIon(cellPool.vesicle.mesh, i, 0, 0, 0, 0);
      cellPool.na.mesh.instanceMatrix.needsUpdate = true;
      cellPool.k.mesh.instanceMatrix.needsUpdate = true;
      cellPool.pulse.mesh.instanceMatrix.needsUpdate = true;
      cellPool.vesicle.mesh.instanceMatrix.needsUpdate = true;
    }

    // 2. MEMBRANE / CHANNEL CUTAWAY SCALE ANIMATION
    if (activeScale === 'membrane') {
      const extras = scaleExtras.get('membrane') || {};
      const px = extras.pumpX ?? -0.94;
      const lx = extras.kLeakX ?? -0.32;
      const nx = extras.navX ?? 0.30;
      const kx = extras.kvX ?? 0.94;
      const atpP = extras.atpPocket || new THREE.Vector3(px + 0.09, -0.38, 0.10);

      const mPool = pools.membrane;
      mPool.na.mesh.visible = true;
      mPool.k.mesh.visible = true;
      mPool.atp.mesh.visible = true;

      // Alternating Post-Albers E1 (ICF-open) <-> E2 (ECF-open) Na+/K+ ATPase conformational morph
      const pumpCycle = (clockSec * 0.42) % 1;
      const e2State = 0.5 - 0.5 * Math.cos(pumpCycle * Math.PI * 2);
      const rocker = meshes.get('NaK_pump_rocker');
      if (rocker) {
        if (rocker.morphTargetInfluences) rocker.morphTargetInfluences[0] = e2State;
        rocker.rotation.z = THREE.MathUtils.lerp(-0.14, 0.16, e2State);
      }

      // Voltage-gated Nav S4 upward slide + S6 iris splay morph + lower S6 collar hinges
      const navMesh = meshes.get('Voltage_gated_Na_channel');
      if (navMesh?.morphTargetInfluences) {
        navMesh.morphTargetInfluences[0] = state.mGate;
      }
      const navL = meshes.get('Nav_activation_gate_L');
      const navR = meshes.get('Nav_activation_gate_R');
      if (navL) {
        navL.rotation.z = -0.68 * state.mGate;
        navL.rotation.y = 0.46 * state.mGate;
      }
      if (navR) {
        navR.rotation.z = 0.68 * state.mGate;
        navR.rotation.y = -0.46 * state.mGate;
      }

      const navH = meshes.get('Nav_inactivation_gate');
      if (navH?.morphTargetInfluences) {
        navH.morphTargetInfluences[0] = Math.max(0, Math.min(1, state.hGate + (state.hGate < 0.05 ? 0.025 * Math.sin(clockSec * 3.8) : 0)));
      }

      // Voltage-gated Kv S4/S6 iris morph + lower S6 delayed activation collars
      const kvMesh = meshes.get('Voltage_gated_K_channel');
      if (kvMesh?.morphTargetInfluences) {
        kvMesh.morphTargetInfluences[0] = state.nGate;
      }
      const kvL = meshes.get('Kv_activation_gate_L');
      const kvR = meshes.get('Kv_activation_gate_R');
      if (kvL) {
        kvL.rotation.z = -0.68 * state.nGate;
        kvL.rotation.y = 0.42 * state.nGate;
      }
      if (kvR) {
        kvR.rotation.z = 0.68 * state.nGate;
        kvR.rotation.y = -0.42 * state.nGate;
      }

      // Ion populations with field-accelerated filter transit & bulk radial Brownian motion (no beads-on-a-string)
      let naI = 0, kI = 0, atpI = 0;
      for (let i = 0; i < 24; i++) {
        const x = -1.42 + ((i * 0.61 + clockSec * 0.14) % 2.84);
        const y = 0.56 + 0.24 * Math.sin(i * 1.9 + clockSec * 1.1);
        const z = -0.35 + 0.65 * ((i * 0.37) % 1);
        setIon(mPool.na.mesh, naI++, x, y, z, 0.72);
      }
      // Alternating 3 Na+ pumped UP during E1 -> E2 occlusion & release [pumpCycle 0.00 -> 0.82]
      for (let i = 0; i < 3; i++) {
        const pShift = (pumpCycle + i * 0.035) % 1;
        let ny = -0.52, ns = 0;
        if (pShift < 0.28) {
          const u = pShift / 0.28;
          ny = THREE.MathUtils.lerp(-0.52, -0.10, u);
          ns = 0.85 * Math.sin(Math.min(1, u * 1.4) * Math.PI * 0.5);
        } else if (pShift < 0.56) {
          const u = (pShift - 0.28) / 0.28;
          ny = THREE.MathUtils.lerp(-0.10, 0.26, u);
          ns = 1.0;
        } else if (pShift < 0.84) {
          const u = (pShift - 0.56) / 0.28;
          ny = THREE.MathUtils.lerp(0.26, 0.58, u);
          ns = (1.0 - u) * 0.95;
        }
        setIon(mPool.na.mesh, naI++, px + (i - 1) * 0.030, ny, 0.025 + 0.018 * (i % 2), ns);
      }
      // Massive non-uniform E-field accelerated Na+ influx through Nav when m-gate open & h-gate unblocked
      const naConduct = Math.max(0, state.mGate * (1 - state.hGate * 0.92));
      if (naConduct > 0.08) {
        for (let i = 0; i < 26; i++) {
          const fRaw = (clockSec * 1.45 + i / 26 + ((i * 13) % 7) * 0.02) % 1;
          const f = Math.min(1, fRaw + 0.07 * Math.sin(fRaw * Math.PI * 2));
          const inFilter = Math.exp(-((f - 0.35) ** 2) / 0.04);
          const radialSpread = (1 - 0.72 * inFilter) * 0.055;
          const ang = i * 2.39996 + f * 3.5;
          const x = nx + radialSpread * Math.cos(ang);
          const y = 0.52 - 1.12 * f;
          const z = radialSpread * Math.sin(ang);
          setIon(mPool.na.mesh, naI++, x, y, z, (0.52 + 0.64 * naConduct) * Math.sin(Math.PI * fRaw));
        }
      }

      // Ambient ICF K+ (bottom)
      for (let i = 0; i < 24; i++) {
        const x = -1.42 + ((i * 0.57 - clockSec * 0.12 + 2.84) % 2.84);
        const y = -0.58 - 0.22 * Math.cos(i * 2.1 + clockSec);
        const z = -0.35 + 0.65 * ((i * 0.43) % 1);
        setIon(mPool.k.mesh, kI++, x, y, z, 0.72);
      }
      // Alternating 2 K+ imported DOWN during E2 -> E1 dephosphorylation [pumpCycle 0.46 -> 1.00]
      for (let i = 0; i < 2; i++) {
        const kShift = (pumpCycle + i * 0.04) % 1;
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
        setIon(mPool.k.mesh, kI++, px + (i === 0 ? -0.026 : 0.026), ky, -0.02, ks);
      }
      // Steady resting K+ leak outward through K+ leak channel
      for (let i = 0; i < 5; i++) {
        const f = (clockSec * 0.45 + i / 5) % 1;
        setIon(mPool.k.mesh, kI++, lx + 0.018 * Math.sin(i + f * 3), -0.42 + 0.88 * f, 0.02, Math.sin(Math.PI * f) * 0.85);
      }
      // Vigorous E-field accelerated K+ efflux through Kv during repolarization & undershoot
      if (state.nGate > 0.08) {
        for (let i = 0; i < 24; i++) {
          const fRaw = (clockSec * 1.35 + i / 24 + ((i * 11) % 5) * 0.025) % 1;
          const f = Math.min(1, fRaw + 0.07 * Math.sin(fRaw * Math.PI * 2));
          const inFilter = Math.exp(-((f - 0.65) ** 2) / 0.04);
          const radialSpread = (1 - 0.70 * inFilter) * 0.052;
          const ang = i * 2.39996 - f * 3.0;
          const x = kx + radialSpread * Math.cos(ang);
          const y = -0.50 + 1.08 * f;
          const z = radialSpread * Math.sin(ang);
          setIon(mPool.k.mesh, kI++, x, y, z, (0.52 + 0.64 * state.nGate) * Math.sin(Math.PI * fRaw));
        }
      }

      // ATP phosphorylation at catalytic pocket & ADP/Pi unbinding
      if (pumpCycle < 0.54) {
        const u = pumpCycle / 0.54;
        setIon(mPool.atp.mesh, atpI++, atpP.x + 0.015 * Math.sin(u * Math.PI), THREE.MathUtils.lerp(atpP.y - 0.18, atpP.y + 0.01, Math.sin(u * Math.PI)), atpP.z, 0.55 + 0.55 * Math.sin(u * Math.PI));
      } else {
        const u = (pumpCycle - 0.54) / 0.46;
        setIon(mPool.atp.mesh, atpI++, atpP.x + 0.02, THREE.MathUtils.lerp(atpP.y + 0.01, atpP.y - 0.24, u), atpP.z + 0.02, (1 - u) * 0.65);
      }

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
      const bindSites = extras.bindingSites?.length ? extras.bindingSites : recSites.map(r => new THREE.Vector3(r.x + 0.065, -0.105, r.z + 0.04));
      const synTagSites = extras.synaptotagminSites || [new THREE.Vector3(-0.161, 0.31, 0.15), new THREE.Vector3(0.161, 0.31, 0.15)];
      const eaatSites = extras.eaatSites || [new THREE.Vector3(0.92, -0.02, 0.04), new THREE.Vector3(0.93, 0.14, -0.04), new THREE.Vector3(0.92, -0.14, -0.04)];
      const enzymeSites = extras.enzymeSites || [new THREE.Vector3(-0.26, -0.05, 0.15), new THREE.Vector3(0.28, -0.05, 0.12), new THREE.Vector3(-0.12, -0.06, -0.15)];
      const reupSites = extras.reuptakeSites || [[-0.78, -0.10], [0.78, -0.10]];

      // Cav gates open on depolarization arrival
      for (let i = 0; i < 2; i++) {
        const g = meshes.get(`Cav_gate_${i}`);
        if (g) g.scale.set(1 - 0.75 * state.gCa, 1, 1 - 0.75 * state.gCa);
      }

      // Fusing vesicle morph target (Exocytosis -> omega pore) & inward SNARE collar cinch
      const fus = meshes.get('Fusing_synaptic_vesicle');
      if (fus?.morphTargetInfluences) {
        fus.morphTargetInfluences[0] = state.vesicleFusion;
      }
      const snare = meshes.get('SNARE_complexes');
      if (snare) {
        snare.scale.set(1 - 0.24 * state.vesicleFusion, 1 - 0.18 * state.vesicleFusion, 1 - 0.12 * state.vesicleFusion);
        snare.position.y = 0.055 * state.vesicleFusion;
      }

      // Postsynaptic ligand-gated receptors twist open upon external agonist binding
      for (let i = 0; i < 3; i++) {
        const rec = meshes.get(`Ligand_gated_receptor_${i}`);
        if (rec?.morphTargetInfluences) rec.morphTargetInfluences[0] = state.receptorOpen;
      }

      // Particle streams:
      let caI = 0, ntI = 0, postI = 0;
      // Ca2+ influx through Cav pores -> curving inward along active zone -> docking onto Synaptotagmin C2 domains
      if (state.gCa > 0.05 || (state.stageIdx >= 6 && state.synapticRelease && state.vesicleFusion > 0.05)) {
        if (state.gCa > 0.05) {
          for (let i = 0; i < 16; i++) {
            const siteIdx = i % cavSites.length;
            const [cx, cz] = cavSites[siteIdx];
            const stTarget = synTagSites[siteIdx % synTagSites.length];
            const f = (clockSec * 1.10 + i / 16) % 1;
            const bend = Math.max(0, (f - 0.45) / 0.55);
            const x = THREE.MathUtils.lerp(cx, stTarget.x, bend);
            const y = THREE.MathUtils.lerp(0.02, stTarget.y + 0.05, Math.min(1, f * 1.15));
            const z = THREE.MathUtils.lerp(cz, stTarget.z, bend) + 0.025 * Math.sin(i * 2.1);
            setIon(sPool.ca.mesh, caI++, x, y, z, Math.sin(Math.PI * f) * state.gCa * 1.12);
          }
        }
        // Ca2+ bound onto synaptotagmin C2 sensors triggering SNARE cinch
        if (state.synapticRelease && (state.gCa > 0.18 || state.vesicleFusion > 0.08)) {
          const dockStrength = Math.max(state.gCa, Math.min(1, state.vesicleFusion * 1.4)) * (1 - 0.5 * Math.max(0, state.stageIdx === 7 ? state.local : 0));
          for (let i = 0; i < 4; i++) {
            const st = synTagSites[i % synTagSites.length];
            const wob = 0.014 * Math.sin(clockSec * 3.5 + i * 1.7);
            setIon(sPool.ca.mesh, caI++, st.x + (i < 2 ? -0.015 : 0.015) + wob, st.y + 0.024, st.z + 0.022, Math.max(0.25, dockStrength) * 0.92);
          }
        }
      }

      // Neurotransmitter quanta (Glutamate warm coral OR GABA cool sky blue in inhibitory condition)
      sPool.nt.mat.color.setHex(cond === 'inhibitory' ? 0x6ba6ff : 0xff9b66);
      sPool.nt.mat.emissive.setHex(cond === 'inhibitory' ? 0x3672f0 : 0xff6d38);

      const ntRelease = state.stageIdx >= 6 && state.synapticRelease ? Math.max(0, state.vesicleFusion) : 0;
      const inClearance = state.stageIdx === 7 && state.local > 0.48;
      const clearFrac = inClearance ? (state.local - 0.48) / 0.52 : 0;
      for (let i = 0; i < 32; i++) {
        if (!state.synapticRelease) break;
        const targetBind = bindSites[i % bindSites.length];
        const reup = reupSites[i % reupSites.length];
        const eaat = eaatSites[i % eaatSites.length];
        const enz = enzymeSites[i % enzymeSites.length];
        if (ntRelease < 0.22 && state.stageIdx === 6) {
          // Packed strictly inside fusing vesicle lumen (center (0, 0.44, 0.12), r <= 0.060)
          const a = i * 2.39996, r = 0.058 * Math.sqrt((i + 1) / 32);
          setIon(sPool.nt.mesh, ntI++, r * Math.cos(a), 0.44 + 0.036 * Math.sin(i * 1.7), 0.12 + r * Math.sin(a) * 0.65, 0.85);
        } else if (ntRelease >= 0.22 || state.stageIdx === 7) {
          if (inClearance && i % 3 === 0) {
            // 1) Presynaptic transporter reuptake
            const f = Math.min(1, clearFrac * 1.25);
            const arcY = Math.sin(f * Math.PI) * 0.12;
            setIon(sPool.nt.mesh, ntI++,
              THREE.MathUtils.lerp(targetBind.x, reup[0], f),
              THREE.MathUtils.lerp(targetBind.y, 0.34, f) + arcY,
              THREE.MathUtils.lerp(targetBind.z, reup[1], f),
              Math.max(0, 1 - f * 0.85) * 0.90);
          } else if (inClearance && i % 3 === 1) {
            // 2) Astrocytic EAAT uptake along cupped lamellipodium
            const f = Math.min(1, clearFrac * 1.25);
            setIon(sPool.nt.mesh, ntI++,
              THREE.MathUtils.lerp(targetBind.x, eaat.x, f),
              THREE.MathUtils.lerp(targetBind.y, eaat.y, f) + Math.sin(f * Math.PI) * 0.06,
              THREE.MathUtils.lerp(targetBind.z, eaat.z, f),
              Math.max(0, 1 - f * 0.88) * 0.90);
          } else if (inClearance && i % 3 === 2) {
            // 3) Enzymatic breakdown at membrane-tethered cleft enzymes
            const f = Math.min(1, clearFrac * 1.35);
            const cleaveJit = f > 0.45 ? 0.024 * Math.sin(clockSec * 14 + i) * (1 - f) : 0;
            setIon(sPool.nt.mesh, ntI++,
              THREE.MathUtils.lerp(targetBind.x, enz.x, f) + cleaveJit,
              THREE.MathUtils.lerp(targetBind.y, enz.y + 0.03, f),
              THREE.MathUtils.lerp(targetBind.z, enz.z, f),
              Math.max(0, 1 - Math.max(0, (f - 0.25) / 0.75)) * 0.92);
          } else {
            // Two-phase trajectory: Phase A exits downward through narrow omega pore (y: 0.36 -> 0.18),
            // Phase B fans laterally across synaptic cleft into exact external receptor agonist binding pockets
            const travel = state.stageIdx === 6 ? Math.min(1, (state.local - 0.15) * 1.55) : 1.0;
            const tClamped = Math.max(0, travel);
            const neckExit = Math.min(1, tClamped / 0.34);
            const cleftFan = tClamped <= 0.34 ? 0 : (tClamped - 0.34) / 0.66;
            const stagger = (i % 7) * 0.035;
            const pFan = Math.max(0, Math.min(1, cleftFan + stagger * (state.stageIdx === 6 ? 0.45 : 0)));
            const jitter = 0.012 * Math.sin(clockSec * 3.5 + i * 1.7) * (1 - 0.6 * pFan);
            const px = THREE.MathUtils.lerp(0.028 * Math.sin(i), targetBind.x + 0.012 * Math.cos(i), pFan) + jitter;
            const py = tClamped <= 0.34
              ? THREE.MathUtils.lerp(0.36, 0.18, neckExit)
              : THREE.MathUtils.lerp(0.18, targetBind.y, pFan) + 0.008 * Math.cos(clockSec * 3.0 + i);
            const pz = THREE.MathUtils.lerp(0.12 + 0.02 * Math.sin(i), targetBind.z + 0.012 * Math.cos(i), pFan);
            setIon(sPool.nt.mesh, ntI++, px, py, pz, (1 - clearFrac * 0.85) * 0.94);
          }
        }
      }

      // Postsynaptic Na+ (or Cl- in inhibitory mode) passing downward through open receptor central lumens (-0.06 -> -0.76)
      if (state.receptorOpen > 0.08) {
        sPool.post.mat.color.setHex(cond === 'inhibitory' ? 0x829eff : 0xffd069);
        sPool.post.mat.emissive.setHex(cond === 'inhibitory' ? 0x4568ff : 0xff9f24);
        for (let i = 0; i < 24; i++) {
          const rec = recSites[i % recSites.length];
          const f = (clockSec * 1.3 + i / 24) % 1;
          const x = rec.x + 0.018 * Math.sin(i);
          const y = -0.06 - 0.68 * f;
          const z = rec.z + 0.018 * Math.cos(i);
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
    const pendingPins = [];

    for (const [name, pin] of pins) {
      const show = !isolatedPart ? (labelMode === 'all' || stageSet.has(name) || name === selectedPart) : (name === isolatedPart);
      if (!show || !pin.anchor.mesh.visible || (name !== selectedPart && shownPins >= maxPins)) {
        pin.el.hidden = true;
        continue;
      }
      const mInf = pin.anchor.mesh.morphTargetInfluences?.[0] || 0;
      if (pin.anchor.localMorph && mInf > 0.001) {
        world.copy(pin.anchor.local).lerp(pin.anchor.localMorph, mInf);
      } else {
        world.copy(pin.anchor.local);
      }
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
      pin.w = pin.tag.offsetWidth || pin.w || 160;
      pin.h = pin.tag.offsetHeight || pin.h || 24;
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
              lx = cx;
              ty = cy;
              placed = true;
              break;
            }
            if (score < bestScore) {
              bestScore = score;
              lx = cx;
              ty = cy;
            }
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
    if (!disposed && models.has(activeScale)) {
      renderer.render(scene, camera);
    }
  }
  const ro = new ResizeObserver(resize);
  ro.observe(viewport);
  resize();

  function loop(nowMs) {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);
    const dtSec = lastLoopMs ? Math.min(0.05, Math.max(0, (nowMs - lastLoopMs) / 1000)) : 0;
    lastLoopMs = nowMs;
    if (isPlaying) simTime += dtSec * playSpeed;
    if (cameraMoving && !userMoved) {
      camera.position.lerp(camPosGoal, 0.11);
      controls.target.lerp(camTargetGoal, 0.11);
      if (camera.position.distanceTo(camPosGoal) < 0.015 && controls.target.distanceTo(camTargetGoal) < 0.015) {
        cameraMoving = false;
      }
    }
    controls.update();
    callbacks.onFrame?.(nowMs);
    updateSimulation(activeTime, activeCondition, simTime);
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
    setState(t, condition, opts = {}) {
      const prevT = activeTime;
      const wasPlaying = isPlaying;
      activeTime = t;
      activeCondition = condition;
      if (typeof opts.playing === 'boolean') isPlaying = opts.playing;
      if (typeof opts.speed === 'number' && opts.speed > 0) playSpeed = opts.speed;
      // Preserve exact paused frame when pausing at same t; scrub smoothly moves simTime
      if (!isPlaying && !(wasPlaying && Math.abs(t - prevT) < 1e-6)) {
        simTime = t * 18.0;
      }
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
      clearTimeout(veilTimer);
      ro.disconnect();
      controls.dispose();
      decoder.dispose();
      envRT.dispose();
      pmrem.dispose();
      for (const group of models.values()) disposeGroup(group);
      for (const pool of Object.values(pools)) {
        for (const item of Object.values(pool)) {
          if (item?.geom) item.geom.dispose();
          if (item?.mat) item.mat.dispose();
        }
      }
      renderer.dispose();
      renderer.forceContextLoss();
      scaleVeil.remove();
      pinOverlay.remove();
      canvas.remove();
    }
  };
}
