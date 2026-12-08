import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { Box3, BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  CONDUCTION_RACE_SPECS, NEURON_TYPES, SOMA_PATHWAYS, STUDIO_CONDITIONS, STUDIO_DRUGS, STUDIO_PARTS, STUDIO_SCALES, STUDIO_STAGES,
  createHodgkinHuxleyLab, sampleElectrophysiology, sampleNeuronTypeElectrophysiology, stageIndexAt
} from '../src/neuron-studio-data.js';
import { structureIndex } from '../src/ap2-model-index.js';
import { renderNeuralRegion } from '../src/ap2-neural-regions.js';
import { renderConduction } from '../src/ap2-conduction.js';
import { renderNeuralSignal } from '../src/ap2-neural-signals.js';

let dracoLibPromise;
async function getDraco() {
  if (!dracoLibPromise) {
    const code = readFileSync(new URL('../vendor/draco/draco_decoder.js', import.meta.url), 'utf8');
    const env = { module: { exports: {} }, exports: {}, require: createRequire(import.meta.url), process, console, setTimeout, clearTimeout, __dirname: '.' };
    runInNewContext(code, env);
    dracoLibPromise = env.module.exports({});
  }
  return dracoLibPromise;
}

async function createNodeDracoLoader() {
  const draco = await getDraco();
  return {
    preload() { return this; },
    decodeDracoFile(buf, cb, attributeIDs, attributeTypes) {
      const decoder = new draco.Decoder();
      const g = new BufferGeometry();
      const raw = new draco.Mesh();
      const st = decoder.DecodeArrayToMesh(new Int8Array(buf), buf.byteLength, raw);
      if (!st.ok()) throw new Error(st.error_msg());
      const numPts = raw.num_points();
      for (const [name, id] of Object.entries(attributeIDs)) {
        const attr = decoder.GetAttributeByUniqueId(raw, id);
        const comp = attr.num_components();
        const typeName = attributeTypes?.[name];
        let arr, normalized = false;
        if (typeName === 'Uint16Array') {
          const d = new draco.DracoUInt16Array();
          decoder.GetAttributeUInt16ForAllPoints(raw, attr, d);
          arr = new Uint16Array(numPts * comp);
          for (let i = 0; i < arr.length; i++) arr[i] = d.GetValue(i);
          draco.destroy(d);
          normalized = name === 'COLOR_0';
        } else if (typeName === 'Uint8Array') {
          const d = new draco.DracoUInt8Array();
          decoder.GetAttributeUInt8ForAllPoints(raw, attr, d);
          arr = new Uint8Array(numPts * comp);
          for (let i = 0; i < arr.length; i++) arr[i] = d.GetValue(i);
          draco.destroy(d);
          normalized = name === 'COLOR_0';
        } else {
          const d = new draco.DracoFloat32Array();
          decoder.GetAttributeFloatForAllPoints(raw, attr, d);
          arr = new Float32Array(numPts * comp);
          for (let i = 0; i < arr.length; i++) arr[i] = d.GetValue(i);
          draco.destroy(d);
        }
        const threeName = name === 'POSITION' ? 'position'
          : name === 'NORMAL' ? 'normal'
          : name === 'COLOR_0' ? 'color'
          : name === 'TEXCOORD_0' ? 'uv'
          : name.startsWith('TEXCOORD_') ? 'uv' + name.slice(9)
          : name;
        g.setAttribute(threeName, new BufferAttribute(arr, comp, normalized));
      }
      const idx = new Uint32Array(raw.num_faces() * 3);
      const face = new draco.DracoInt32Array();
      for (let i = 0; i < raw.num_faces(); i++) {
        decoder.GetFaceFromMesh(raw, i, face);
        idx[i * 3] = face.GetValue(0);
        idx[i * 3 + 1] = face.GetValue(1);
        idx[i * 3 + 2] = face.GetValue(2);
      }
      g.setIndex(new BufferAttribute(idx, 1));
      draco.destroy(face);
      draco.destroy(raw);
      draco.destroy(decoder);
      cb(g);
    }
  };
}

async function loadStudioGlb(asset) {
  if (typeof globalThis.self === 'undefined') globalThis.self = globalThis;
  const bytes = await readFile(new URL('../' + asset, import.meta.url));
  const jsonLen = bytes.readUInt32LE(12);
  const gltfJson = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLen));
  const loader = new GLTFLoader().setDRACOLoader(await createNodeDracoLoader());
  const { scene } = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    ''
  );
  scene.updateMatrixWorld(true);
  const meshes = new Map();
  scene.traverse(obj => {
    if (obj.isMesh) meshes.set(obj.name, obj);
  });
  return { scene, meshes, gltfJson };
}

test('all three Blender 4.5 neuron studio GLBs load with valid geometry, morph targets, and full part mapping', async () => {
  const loaded = new Map();
  for (const scale of STUDIO_SCALES) {
    const res = await loadStudioGlb(scale.asset);
    assert.ok(res.meshes.size >= 12, `${scale.id} should contain detailed multi-part geometry`);
    assert.ok((res.gltfJson.images || []).length >= 6, `${scale.id} must embed packed PBR normal & roughness maps`);
    for (const [name, mesh] of res.meshes) {
      assert.ok(STUDIO_PARTS[name], `Missing STUDIO_PARTS entry for ${name}`);
      assert.ok(mesh.geometry.getAttribute('uv'), `${name} must include TEXCOORD_0 UV map`);
      assert.ok(mesh.userData.pin_anchor?.length === 3, `${name} must export explicit pin_anchor`);
      const box = new Box3().setFromObject(mesh);
      const size = box.getSize(new Vector3());
      assert.ok(size.length() > 0 && Number.isFinite(size.length()), `${name} must have finite positive bounds`);
    }
    loaded.set(scale.id, res);
  }

  // Verify every stage reference resolves to real meshes in that stage's scale
  assert.equal(STUDIO_STAGES.length, 8);
  assert.equal(STUDIO_STAGES[0].start, 0);
  assert.equal(STUDIO_STAGES.at(-1).end, 1);
  for (let i = 0; i < STUDIO_STAGES.length; i++) {
    const st = STUDIO_STAGES[i];
    if (i > 0) assert.equal(st.start, STUDIO_STAGES[i - 1].end);
    const { meshes } = loaded.get(st.scale);
    for (const name of [...st.focusParts, ...st.pinParts]) {
      assert.ok(meshes.has(name), `Stage ${st.id} missing mesh ${name} in scale ${st.scale}`);
    }
  }

  // Verify surface-anchored pins across ALL meshes (zero floating cutaway labels)
  const tmpV = new Vector3();
  for (const [scaleId, res] of loaded) {
    for (const [name, mesh] of res.meshes) {
      const posAttr = mesh.geometry.getAttribute('position');
      const anchor = new Vector3(...mesh.userData.pin_anchor);
      let minDist = Infinity;
      for (let i = 0; i < posAttr.count; i++) {
        tmpV.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
        const d = tmpV.distanceTo(anchor);
        if (d < minDist) minDist = d;
      }
      assert.ok(minDist <= 0.045, `${scaleId}/${name} pin_anchor must sit on or within 0.045 of mesh surface (got ${minDist.toFixed(4)})`);
    }
  }

  // Verify glTF 2.0 index-width validity, zero degenerate triangles, and linear vertex color fidelity
  const vA = new Vector3(), vB = new Vector3(), vC = new Vector3(), e1 = new Vector3(), e2 = new Vector3();
  for (const [scaleId, res] of loaded) {
    for (const gm of res.gltfJson.meshes || []) {
      for (const prim of gm.primitives || []) {
        const posAcc = res.gltfJson.accessors[prim.attributes.POSITION];
        assert.ok(posAcc.count < 55000, `${scaleId}/${gm.name} exceeds 55k vertex budget (${posAcc.count})`);
        if (prim.indices !== undefined && posAcc.count > 65535) {
          assert.equal(res.gltfJson.accessors[prim.indices].componentType, 5125, `${scaleId}/${gm.name} >65535 verts must use UINT32 indices`);
        }
      }
    }
    for (const [name, mesh] of res.meshes) {
      const pos = mesh.geometry.getAttribute('position');
      const idx = mesh.geometry.index;
      const triCount = idx ? idx.count / 3 : pos.count / 3;
      let degen = 0;
      for (let t = 0; t < triCount; t++) {
        const a = idx ? idx.getX(t * 3) : t * 3;
        const b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        vA.fromBufferAttribute(pos, a);
        vB.fromBufferAttribute(pos, b);
        vC.fromBufferAttribute(pos, c);
        if (e1.subVectors(vB, vA).cross(e2.subVectors(vC, vA)).lengthSq() < 1e-20) degen++;
      }
      assert.equal(degen, 0, `${scaleId}/${name} has ${degen} degenerate zero-area triangles`);
    }
  }
  const avgColorLum = mesh => {
    const col = mesh.geometry.getAttribute('color');
    assert.ok(col, `${mesh.name} missing COLOR_0`);
    let sum = 0;
    for (let i = 0; i < col.count; i++) {
      sum += 0.2126 * col.getX(i) + 0.7152 * col.getY(i) + 0.0722 * col.getZ(i);
    }
    return sum / col.count;
  };
  assert.ok(avgColorLum(loaded.get('cell').meshes.get('Cell_body_Soma')) > 0.22, 'Soma vertex colors must not be double-linearized');
  assert.ok(avgColorLum(loaded.get('cell').meshes.get('Nucleolus')) > 0.14, 'Nucleolus vertex colors must not be double-linearized');
  assert.ok(avgColorLum(loaded.get('membrane').meshes.get('Phospholipid_bilayer_tails')) > 0.18, 'Bilayer tail vertex colors must not be double-linearized');

  // Verify cell axon centerline, dendrite_paths, strict UVWave bounds, nodes, internode2_x, axoplasm core, and soma/nucleus containment
  const cell = loaded.get('cell').meshes;
  assert.ok(cell.get('Axon_axolemma').userData.axon_path?.length >= 60);
  assert.ok(cell.get('Dendrites').userData.dendrite_paths?.length >= 4, 'Dendrites export curved dendrite_paths');
  const dendUv1 = cell.get('Dendrites').geometry.getAttribute('uv1');
  assert.ok(dendUv1, 'Dendrites export UVWave (uv1)');
  let maxDendU = 0;
  for (let i = 0; i < dendUv1.count; i++) maxDendU = Math.max(maxDendU, dendUv1.getX(i));
  assert.ok(maxDendU <= 0.26, `Dendrite UVWave must stay <= 0.26 to prevent AIS bleed (got ${maxDendU.toFixed(3)})`);
  assert.equal(cell.get('Nodes_of_Ranvier').userData.node_centers?.length, 9);
  assert.equal(cell.get('Nodes_of_Ranvier').userData.node_wave_u?.length, 3, 'Nodes export exact node_wave_u positions');
  assert.equal(cell.get('Myelin_sheath').userData.internode2_x?.length, 2, 'Myelin exports internode2_x peel range');
  assert.ok(cell.has('Axoplasm_core'), 'Cell includes semitransparent axoplasm core');
  assert.ok(cell.has('Juxtaparanodal_K_channels'), 'Cell includes juxtaparanodal Kv channels');
  const somaBox = new Box3().setFromObject(cell.get('Cell_body_Soma'));
  const nucleusCenter = new Box3().setFromObject(cell.get('Nucleus')).getCenter(new Vector3());
  assert.ok(somaBox.containsPoint(nucleusCenter), 'Nucleus lies inside Soma cutaway');

  // Verify morph targets, fluid bilayer lattice exports, and dual morph-tracking anchors
  const mem = loaded.get('membrane').meshes;
  const navCh = mem.get('Voltage_gated_Na_channel');
  const kvCh = mem.get('Voltage_gated_K_channel');
  const pumpRocker = mem.get('NaK_pump_rocker');
  const pumpBody = mem.get('Na_K_ATPase_pump');
  assert.ok(mem.get('Phospholipid_bilayer_heads').userData.lipid_instances?.length >= 300, 'Membrane exports GPU fluid lipid_instances');
  assert.ok(navCh.morphTargetDictionary?.Activate !== undefined, 'Nav channel has S4/S6 Activate morph');
  assert.ok(kvCh.morphTargetDictionary?.Activate !== undefined, 'Kv channel has S4/S6 Activate morph');
  assert.ok(pumpRocker.morphTargetDictionary?.E2_Outward !== undefined, 'Pump rocker has E2_Outward conformational morph');
  assert.ok(typeof pumpBody.userData.pump_x === 'number' && pumpBody.userData.atp_pocket?.length === 3, 'Pump exports dynamic site coords');
  assert.ok(Math.abs(pumpBody.userData.pump_x - STUDIO_STAGES[4].camera.target[0]) < 1.35, 'Stage 5 camera keeps Na+/K+ ATPase pump visible inside viewport');
  const hGate = mem.get('Nav_inactivation_gate');
  assert.ok(hGate.morphTargetDictionary?.Inactivate !== undefined, 'Nav h-gate has Inactivate morph');
  assert.equal(hGate.userData.pin_anchor_morph?.length, 3, 'Nav h-gate exports morph-pose pin_anchor_morph');

  const syn = loaded.get('synapse').meshes;
  const fusing = syn.get('Fusing_synaptic_vesicle');
  assert.ok(fusing.morphTargetDictionary?.Exocytosis !== undefined, 'Fusing vesicle has Exocytosis morph');
  assert.equal(fusing.userData.pin_anchor_morph?.length, 3, 'Fusing vesicle exports morph-pose pin_anchor_morph');
  assert.ok(syn.get('Voltage_gated_Ca_channels').morphTargetDictionary?.Activate !== undefined, 'Cav channels have Activate morph');
  assert.ok(syn.get('SNARE_complexes').morphTargetDictionary?.Zipper !== undefined, 'SNARE complexes have Zipper morph');
  assert.ok(syn.get('Presynaptic_terminal').userData.pre_lipid_instances?.length >= 150, 'Synapse exports pre_lipid_instances');
  assert.ok(syn.get('Postsynaptic_membrane').userData.post_lipid_instances?.length >= 150, 'Synapse exports post_lipid_instances');
  assert.ok(syn.has('Astrocytic_process'), 'Synapse includes perisynaptic astrocyte process');
  assert.equal(syn.get('Astrocytic_process').userData.eaat_sites?.length, 9, 'Astrocyte exports 3 EAAT sites');
  assert.equal(syn.get('SNARE_complexes').userData.synaptotagmin_sites?.length, 6, 'SNARE complex exports synaptotagmin sites');
  for (let i = 0; i < 3; i++) {
    const rec = syn.get(`Ligand_gated_receptor_${i}`);
    assert.ok(rec.morphTargetDictionary?.Open !== undefined, `Receptor ${i} has Open morph`);
    assert.equal(rec.userData.binding_sites?.length, 6, `Receptor ${i} exports orthosteric agonist binding sites`);
  }
});

test('electrophysiology curves are C1 smooth, obey threshold, refractory gating, demyelination block, and IPSP polarity', () => {
  assert.equal(STUDIO_CONDITIONS.length, 4);
  assert.equal(stageIndexAt(0), 0);
  assert.equal(stageIndexAt(0.99), 7);

  // Verify C1 smooth Vm trace without discontinuity cliffs across all 4 conditions
  for (const cond of STUDIO_CONDITIONS.map(c => c.id)) {
    let prev = sampleElectrophysiology(0, cond);
    for (let i = 1; i <= 500; i++) {
      const cur = sampleElectrophysiology(i / 500, cond);
      const dv = Math.abs(cur.vm - prev.vm);
      assert.ok(dv <= 12.0, `Expected smooth Vm transition for ${cond} at u=${(i / 500).toFixed(3)}, got |dVm|=${dv.toFixed(2)}`);
      prev = cur;
    }
  }

  // Normal suprathreshold action potential trajectory
  const rest = sampleElectrophysiology(0.05, 'normal');
  assert.ok(Math.abs(rest.vm - (-70)) < 0.5);
  assert.ok(rest.gNa < 0.05 && rest.gK > rest.gNa);

  const upstroke = sampleElectrophysiology(0.45, 'normal');
  assert.ok(upstroke.vm > 20, `Expected depolarization peak > +20 mV, got ${upstroke.vm}`);
  assert.ok(upstroke.mGate > 0.6 && upstroke.gNa > 0.7);

  const repol = sampleElectrophysiology(0.54, 'normal');
  assert.ok(repol.hGate > 0.5, 'Nav inactivation gate plugs pore during repolarization');
  assert.ok(repol.nGate > 0.6 && repol.gK > 0.6, 'Delayed Kv gate opens for K+ efflux');

  const undershoot = sampleElectrophysiology(0.585, 'normal');
  assert.ok(undershoot.vm < -73, `Expected afterhyperpolarization below -73 mV, got ${undershoot.vm}`);

  const exo = sampleElectrophysiology(0.85, 'normal');
  assert.ok(exo.vesicleFusion > 0.5 && exo.gCa > 0.2);

  const post = sampleElectrophysiology(0.91, 'normal');
  assert.ok(post.receptorOpen > 0.5);
  assert.equal(post.isPostsynaptic, true);
  assert.ok(post.vm > -62, `Expected Stage 8 postsynaptic EPSP above -62 mV, got ${post.vm}`);
  assert.ok(sampleElectrophysiology(0.995, 'normal').vesicleFusion < 0.15, 'Fusing vesicle pinches/recovers seamlessly by loop end');

  // Demyelinated block: Node 1 spikes, Node 2 fails below threshold, synapse stays quiet
  const demyelNode1 = sampleElectrophysiology(0.65, 'demyelinated');
  const demyelNode2 = sampleElectrophysiology(0.695, 'demyelinated');
  const demyelSyn = sampleElectrophysiology(0.86, 'demyelinated');
  assert.ok(demyelNode1.nodeVoltages[0] > 20);
  assert.ok(demyelNode2.nodeVoltages[1] < -55, 'Node 2 fails to reach threshold after myelin loss');
  assert.equal(demyelSyn.vesicleFusion, 0);
  assert.equal(demyelSyn.synapticRelease, false);

  // Subthreshold & inhibitory conditions never fire an axonal spike
  for (const cond of ['subthreshold', 'inhibitory']) {
    for (let i = 0; i <= 40; i++) {
      const s = sampleElectrophysiology(i / 40, cond);
      assert.ok(s.vm < -55, `${cond} stayed subthreshold at u=${i / 40}`);
      assert.equal(s.firesSpike, false);
    }
  }
  assert.ok(sampleElectrophysiology(0.25, 'inhibitory').vm < -72);
  // Inhibitory GABAergic terminal still releases GABA to evoke postsynaptic IPSP in Stages 7-8
  const inhibPost = sampleElectrophysiology(0.92, 'inhibitory');
  assert.equal(inhibPost.synapticRelease, true);
  assert.ok(inhibPost.receptorOpen > 0.5 && inhibPost.vm < -72);
});

test('neuropharmacology blockers and live Hodgkin-Huxley ODE sandbox behave biophysically', () => {
  assert.equal(STUDIO_DRUGS.length, 7);

  // TTX abolishes Nav conductance and spike firing
  const ttxSpike = sampleElectrophysiology(0.45, 'normal', { drug: 'ttx' });
  assert.ok(ttxSpike.gNa < 0.05 && ttxSpike.vm < -50 && ttxSpike.firesSpike === false);

  // TEA blocks Kv efflux and broadens repolarization
  const normRepol = sampleElectrophysiology(0.555, 'normal');
  const teaRepol = sampleElectrophysiology(0.555, 'normal', { drug: 'tea' });
  assert.ok(teaRepol.gK < 0.25 && teaRepol.vm > normRepol.vm + 15);

  // Ouabain gradually depolarizes resting membrane potential
  const ouaRest = sampleElectrophysiology(0.05, 'normal', { drug: 'ouabain' });
  assert.ok(ouaRest.vm > -62);

  // Botulinum toxin preserves Ca2+ influx but blocks SNARE exocytosis
  const botox = sampleElectrophysiology(0.85, 'normal', { drug: 'botulinum' });
  assert.ok(botox.gCa > 0.2 && botox.vesicleFusion === 0);

  // CNQX permits exocytosis but competitively blocks postsynaptic receptor opening
  const cnqx = sampleElectrophysiology(0.91, 'normal', { drug: 'cnqx' });
  assert.ok(cnqx.vesicleFusion > 0.1 && cnqx.receptorOpen === 0);

  // AChE inhibitor sustains cleft transmitter & prolonged receptor opening late in Stage 8
  const achei = sampleElectrophysiology(0.985, 'normal', { drug: 'achei' });
  assert.ok(achei.receptorOpen > 0.45);

  // Live Hodgkin-Huxley ODE solver: rest -> suprathreshold spike -> TTX block -> myelin peel block
  const lab = createHodgkinHuxleyLab();
  const idle = lab.step(0.016);
  assert.ok(idle.vm > -73 && idle.vm < -67, `HH rest Vm expected ~-70 mV, got ${idle.vm}`);

  lab.injectEpsp(18.0);
  let peakVm = -100;
  let launchedWave = false;
  for (let i = 0; i < 60; i++) {
    const f = lab.step(0.016);
    if (f.vm > peakVm) peakVm = f.vm;
    if (f.waveFrontU > 0.35) launchedWave = true;
  }
  assert.ok(peakVm > 10, `Expected HH suprathreshold action potential > +10 mV, got ${peakVm.toFixed(1)}`);
  assert.ok(launchedWave, 'Expected HH action potential to launch axonal propagation wave');

  // TTX blocks HH firing
  lab.reset();
  lab.setDrug('ttx');
  lab.injectEpsp(18.0);
  let ttxPeak = -100;
  for (let i = 0; i < 40; i++) ttxPeak = Math.max(ttxPeak, lab.step(0.016).vm);
  assert.ok(ttxPeak < -35, `Expected TTX to block HH action potential, got peak ${ttxPeak.toFixed(1)}`);

  // Myelin peel >= 0.72 blocks propagated wave at Internode 2
  lab.reset();
  lab.setDrug('none');
  lab.setMyelinPeel(0.85);
  lab.injectEpsp(18.0);
  let sawBlock = false;
  for (let i = 0; i < 120; i++) {
    if (lab.step(0.016).waveBlocked) sawBlock = true;
  }
  assert.ok(sawBlock, 'Expected 85% myelin peel to trigger conduction block in HH sandbox');
});

test('Neuron Studio is wired into top-level navigation, A&P II menus, Chapter 12 lessons, and model index', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="neuron-view"/);
  assert.match(html, /id="nav-neuron-studio"/);
  assert.match(html, /id="atlas-neuron-studio"[^>]*href="#neuron"/);
  assert.match(html, /neuron-studio\.css/);

  const ap2Study = await readFile(new URL('../src/ap2-study.js', import.meta.url), 'utf8');
  assert.match(ap2Study, /link\('neuron','3D Neuron Studio'\)/);
  assert.match(ap2Study, /ch\.id===12\?link\('neuron','3D Neuron Studio ↗',true\)/);

  const sceneSrc = await readFile(new URL('../src/neuron-studio-scene.js', import.meta.url), 'utf8');
  assert.match(sceneSrc, /if \(isPlaying\) simTime \+= dtSec \* playSpeed/);
  assert.doesNotMatch(sceneSrc, /updateSimulation\(activeTime, activeCondition, nowMs \* 0\.001\)/);
  assert.match(sceneSrc, /copy\(pin\.anchor\.local\)\.lerp\(pin\.anchor\.localMorph, mInf\)/);

  assert.ok(structureIndex().some(entry => entry.route === 'neuron'));
  assert.match(renderNeuralRegion('multipolar-neuron'), /#neuron\/stage\/dendritic-input/);
  assert.match(renderNeuralRegion('chemical-synapse'), /#neuron\/stage\/exocytosis/);
  assert.match(renderConduction([{ name: 'Myelinated', notes: ['n'] }]), /#neuron\/stage\/saltatory-conduction/);
  assert.match(renderConduction([{ name: 'Myelinated', notes: ['n'] }]), /#neuron\/type\/interneuron/);
  const sig122 = renderNeuralSignal('12.2');
  for (const nt of NEURON_TYPES.filter(t => t.id !== 'multipolar')) {
    assert.ok(structureIndex().some(e => e.route === `neuron/type/${nt.id}`), `Model index missing neuron/type/${nt.id}`);
    assert.ok(sig122.includes(`#neuron/type/${nt.id}`), `Ch 12.2 missing deep-link #neuron/type/${nt.id}`);
  }
});

test('all seven human neuron-type GLBs load cleanly with zero degenerate tris, valid anchors, and distinct waveforms', async () => {
  assert.equal(NEURON_TYPES.length, 8);
  const vA = new Vector3(), vB = new Vector3(), vC = new Vector3(), e1 = new Vector3(), e2 = new Vector3(), tmpV = new Vector3();

  for (const nt of NEURON_TYPES.filter(t => t.id !== 'multipolar')) {
    const res = await loadStudioGlb(nt.asset);
    assert.ok(res.meshes.size >= 8, `${nt.id} should contain detailed multi-part geometry`);
    assert.ok((res.gltfJson.images || []).length >= 4, `${nt.id} should embed biological PBR textures`);
    for (const [name, mesh] of res.meshes) {
      assert.ok(STUDIO_PARTS[name], `${nt.id}: missing STUDIO_PARTS entry for ${name}`);
      assert.ok(mesh.geometry.getAttribute('uv'), `${nt.id}/${name} missing uv`);
      assert.ok(mesh.geometry.getAttribute('uv1'), `${nt.id}/${name} missing uv1 (UVWave)`);
      assert.ok(mesh.userData.pin_anchor?.length === 3, `${nt.id}/${name} missing pin_anchor`);

      const pos = mesh.geometry.getAttribute('position');
      assert.ok(pos.count < 55000, `${nt.id}/${name} exceeds 55k vert budget`);
      const anchor = new Vector3(...mesh.userData.pin_anchor);
      let minDist = Infinity;
      for (let i = 0; i < pos.count; i++) {
        tmpV.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        const d = tmpV.distanceTo(anchor);
        if (d < minDist) minDist = d;
      }
      assert.ok(minDist <= 0.045, `${nt.id}/${name} pin_anchor too far from surface (${minDist.toFixed(4)})`);

      const idx = mesh.geometry.index;
      const tris = idx ? idx.count / 3 : pos.count / 3;
      let degen = 0;
      for (let t = 0; t < tris; t++) {
        vA.fromBufferAttribute(pos, idx ? idx.getX(t * 3) : t * 3);
        vB.fromBufferAttribute(pos, idx ? idx.getX(t * 3 + 1) : t * 3 + 1);
        vC.fromBufferAttribute(pos, idx ? idx.getX(t * 3 + 2) : t * 3 + 2);
        if (e1.subVectors(vB, vA).cross(e2.subVectors(vC, vA)).lengthSq() < 1e-20) degen++;
      }
      assert.equal(degen, 0, `${nt.id}/${name} has ${degen} degenerate triangles`);
    }

    // Single-linearized soma luminance check
    const somaCol = res.meshes.get('Cell_body_Soma').geometry.getAttribute('color');
    let lumSum = 0;
    for (let i = 0; i < somaCol.count; i++) {
      lumSum += 0.2126 * somaCol.getX(i) + 0.7152 * somaCol.getY(i) + 0.0722 * somaCol.getZ(i);
    }
    assert.ok(lumSum / somaCol.count > 0.22, `${nt.id} Soma vertex colors must not be double-linearized`);

    // Type-specific anatomical signature assertions
    if (nt.id === 'pseudounipolar') {
      assert.ok(res.meshes.has('Satellite_glial_cells') && res.meshes.has('T_junction_stem') && res.meshes.has('Distal_trigger_zone'));
      assert.equal(res.meshes.get('Nodes_of_Ranvier').userData.node_wave_u?.length, 3);
    } else if (nt.id === 'bipolar') {
      assert.ok(res.meshes.has('Receptive_dendrite') && res.meshes.has('Bipolar_axon') && res.meshes.has('Supporting_glial_sheath'));
    } else if (nt.id === 'anaxonic') {
      assert.ok(res.meshes.has('Anaxonic_neurites') && res.meshes.has('Dendrodendritic_boutons'));
      assert.ok(!res.meshes.has('Myelin_sheath') && !res.meshes.has('Axon_axolemma'), 'Anaxonic neuron must have zero axon/myelin');
      assert.equal(res.meshes.get('Anaxonic_neurites').userData.branch_paths?.length, 7);
    } else if (nt.id === 'pyramidal') {
      assert.ok(res.meshes.has('Apical_dendrite') && res.meshes.has('Basal_dendrites') && res.meshes.has('Oligodendrocyte'));
    } else if (nt.id === 'purkinje') {
      assert.ok(res.meshes.has('Planar_dendritic_arbor') && res.meshes.has('Parallel_fibers') && res.meshes.has('Climbing_fiber'));
      const fanSize = new Box3().setFromObject(res.meshes.get('Planar_dendritic_arbor')).getSize(new Vector3());
      assert.ok(fanSize.z < fanSize.x * 0.25, `Purkinje dendritic arbor must be flat 2D-planar (z=${fanSize.z.toFixed(2)}, x=${fanSize.x.toFixed(2)})`);
    } else if (nt.id === 'interneuron') {
      assert.ok(res.meshes.has('Unmyelinated_axon') && res.meshes.has('Basket_terminals') && res.meshes.has('Astrocytic_process'));
      assert.ok(!res.meshes.has('Myelin_sheath'), 'Local basket interneuron must be unmyelinated');
    } else if (nt.id === 'autonomic') {
      assert.ok(res.meshes.has('Remak_Schwann_cell') && res.meshes.has('En_passant_varicosities') && res.meshes.has('Smooth_muscle_effector'));
      assert.equal(res.meshes.get('En_passant_varicosities').userData.varicosity_sites?.length, 27);
    }
  }

  // Distinct biophysical waveforms
  const bipGraded = Array.from({ length: 50 }, (_, i) => sampleNeuronTypeElectrophysiology('bipolar', i / 49, 0));
  assert.ok(bipGraded.every(s => s.isGraded && s.vm < -10), 'Retinal bipolar mode stays purely graded without firing an AP');
  const bipSpiking = Array.from({ length: 50 }, (_, i) => sampleNeuronTypeElectrophysiology('bipolar', i / 49, 1));
  assert.ok(Math.max(...bipSpiking.map(s => s.vm)) > 15, 'Olfactory bipolar mode fires action potentials');

  const anaxTrace = Array.from({ length: 50 }, (_, i) => sampleNeuronTypeElectrophysiology('anaxonic', i / 49, 0));
  assert.ok(anaxTrace.every(s => s.isGraded && s.vm < -30), 'Anaxonic neuron stays graded with zero APs');

  const drgSample = sampleNeuronTypeElectrophysiology('pseudounipolar', 0.36, 0);
  assert.equal(drgSample.shaderMode, 'bypass_t_junction');
  assert.ok(drgSample.vm > 15, 'Pseudounipolar fires suprathreshold spike at distal trigger zone');

  const purkComplex = sampleNeuronTypeElectrophysiology('purkinje', 0.44, 0);
  assert.ok(purkComplex.tagGlow > 0.8 && purkComplex.gCa > 0.7, 'Purkinje Complex Spike drives high dendritic Ca2+ tagGlow');
});

test('Round-2 glTF UVWave V-tags, spatial soma gradients, morph targets, and universal pharmacology', async () => {
  const uv1Range = (mesh) => {
    const uv1 = mesh.geometry.getAttribute('uv1');
    let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    for (let i = 0; i < uv1.count; i++) {
      const u = uv1.getX(i), v = uv1.getY(i);
      if (u < uMin) uMin = u;
      if (u > uMax) uMax = u;
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    }
    return { uMin, uMax, vMin, vMax };
  };

  // 1. glTF V-axis inversion guard + 3D morph target checks
  const drg = await loadStudioGlb('assets/ap2-neuro/neuron-type-pseudounipolar.glb');
  assert.ok(uv1Range(drg.meshes.get('Cell_body_Soma')).vMax < 0.25, 'DRG soma must preserve uv1.y < 0.25 silent-bypass tag');
  assert.ok(uv1Range(drg.meshes.get('T_junction_stem')).vMax < 0.25, 'DRG T-junction stem must preserve uv1.y < 0.25 silent-bypass tag');
  assert.ok(drg.meshes.get('Sensory_receptor_ending').morphTargetDictionary?.Compress !== undefined, 'DRG Pacinian receptor must export Compress morph target');

  const pyr = await loadStudioGlb('assets/ap2-neuro/neuron-type-pyramidal.glb');
  assert.ok(uv1Range(pyr.meshes.get('Apical_dendrite')).vMin > 0.72, 'Pyramidal apical dendrite must preserve uv1.y > 0.72 Ca2+ plateau tag');
  assert.ok(pyr.meshes.has('Neighboring_CNS_axon'), 'Pyramidal neighboring CNS axon must be separated from active axon');

  const purk = await loadStudioGlb('assets/ap2-neuro/neuron-type-purkinje.glb');
  assert.ok(uv1Range(purk.meshes.get('Climbing_fiber')).vMin > 0.72, 'Purkinje climbing fiber must preserve uv1.y > 0.72 Ca2+ complex-spike tag');

  const auto = await loadStudioGlb('assets/ap2-neuro/neuron-type-autonomic.glb');
  assert.ok(auto.meshes.get('Smooth_muscle_effector').morphTargetDictionary?.Contract !== undefined, 'Autonomic smooth muscle must export Contract morph target');

  // 2. Spatial UVWave.x gradients across somas (eliminates uniform flat-blinking somas)
  for (const id of ['bipolar', 'anaxonic', 'pyramidal', 'purkinje', 'interneuron', 'autonomic']) {
    const glb = await loadStudioGlb(`assets/ap2-neuro/neuron-type-${id}.glb`);
    const r = uv1Range(glb.meshes.get('Cell_body_Soma'));
    assert.ok(r.uMax - r.uMin >= 0.015, `${id} Cell_body_Soma must carry a spatial uv1.x gradient (span ${(r.uMax - r.uMin).toFixed(4)})`);
  }

  // 3. Universal pharmacology: TTX spares graded types, blocks spiking types; demyelination selectively blocks myelinated types
  const peakVm = (typeId, subMode, opts) =>
    Math.max(...Array.from({ length: 50 }, (_, i) => sampleNeuronTypeElectrophysiology(typeId, i / 49, subMode, opts).vm));

  const bipGradedBase = peakVm('bipolar', 0, {});
  const bipGradedTtx = peakVm('bipolar', 0, { drug: 'ttx' });
  assert.ok(Math.abs(bipGradedBase - bipGradedTtx) < 2.0, 'TTX must spare graded Retinal Bipolar signaling');
  assert.ok(Math.abs(peakVm('anaxonic', 0, {}) - peakVm('anaxonic', 0, { drug: 'ttx' })) < 2.0, 'TTX must spare graded Anaxonic signaling');

  for (const spikingId of ['pseudounipolar', 'pyramidal', 'purkinje', 'interneuron', 'autonomic']) {
    const basePeak = peakVm(spikingId, 0, {});
    const ttxPeak = peakVm(spikingId, 0, { drug: 'ttx' });
    assert.ok(basePeak > 0, `Expected ${spikingId} baseline to fire AP, got ${basePeak.toFixed(1)} mV`);
    assert.ok(ttxPeak < -25, `Expected TTX to block ${spikingId} AP, got ${ttxPeak.toFixed(1)} mV`);
  }

  // Demyelination blocks myelinated DRG/Pyramidal/Purkinje while sparing unmyelinated Interneuron/Autonomic
  const drgDemyel = sampleNeuronTypeElectrophysiology('pseudounipolar', 0.72, 0, { myelinPeel: 0.85 });
  assert.ok(drgDemyel.demyelBlocked && drgDemyel.leakStrength > 0.5 && drgDemyel.waveU <= 0.47, 'Demyelination blocks myelinated DRG with radial leak');
  const pyrDemyel = sampleNeuronTypeElectrophysiology('pyramidal', 0.75, 0, { condition: 'demyelinated' });
  assert.ok(pyrDemyel.demyelBlocked && pyrDemyel.leakStrength > 0.5 && pyrDemyel.waveU <= 0.57, 'Demyelination blocks myelinated Pyramidal with radial leak');
  assert.ok(!sampleNeuronTypeElectrophysiology('interneuron', 0.75, 0, { condition: 'demyelinated' }).demyelBlocked, 'Demyelination spares unmyelinated Interneuron');
  assert.ok(!sampleNeuronTypeElectrophysiology('autonomic', 0.75, 0, { condition: 'demyelinated' }).demyelBlocked, 'Demyelination spares unmyelinated Autonomic C-fiber');

  // Morph telemetry drivers & conduction race specs
  assert.ok(sampleNeuronTypeElectrophysiology('pseudounipolar', 0.14, 0).pacinianCompress > 0.8, 'DRG mechanotransduction drives pacinianCompress');
  assert.ok(sampleNeuronTypeElectrophysiology('autonomic', 0.86, 0).muscleContract > 0.6, 'Autonomic varicosity discharge drives muscleContract');
  assert.ok(Array.isArray(CONDUCTION_RACE_SPECS) && CONDUCTION_RACE_SPECS.length >= 5, 'CONDUCTION_RACE_SPECS should define comparative neuron conduction speeds');
  assert.ok(CONDUCTION_RACE_SPECS[0].speedMs >= 100 && CONDUCTION_RACE_SPECS.at(-1).speedMs <= 2, 'Race speeds should span >=100 m/s down to <=2 m/s C-fiber');
});

test('Soma & Organelles hero GLB and embedded neuronal organelles meet Cryo-ET ultrastructure contracts', async () => {
  assert.ok(STUDIO_SCALES.some(s => s.id === 'soma'), 'STUDIO_SCALES must expose the Soma & Organelles scale');
  assert.equal(SOMA_PATHWAYS.length, 4, 'SOMA_PATHWAYS should define All + 3 metabolic pathways');

  const soma = await loadStudioGlb('assets/ap2-neuro/neuron-studio-soma.glb');
  const expected = [
    'Cell_body_Soma', 'Cytoplasm_gel', 'Nucleus', 'Nucleolus', 'Nissl_bodies',
    'Smooth_ER', 'Golgi_apparatus', 'Mitochondria', 'Lysosomes', 'Peroxisomes',
    'Centrosome', 'Free_polyribosomes', 'Cytoskeleton_microtubules'
  ];
  for (const name of expected) {
    assert.ok(soma.meshes.has(name), `neuron-studio-soma.glb missing organelle mesh ${name}`);
    assert.ok(STUDIO_PARTS[name], `STUDIO_PARTS missing catalog entry for ${name}`);
  }
  assert.ok(soma.meshes.get('Golgi_apparatus').morphTargetDictionary?.Bud !== undefined, 'Hero Golgi must export Bud 3D morph target');
  assert.ok((soma.meshes.get('Nissl_bodies').userData.ribosome_instances?.length || 0) >= 600, 'Hero Rough ER must export >= 100 GPU-instanced 80S ribosome anchors');
  assert.ok((soma.meshes.get('Nucleus').userData.mrna_paths?.length || 0) >= 3, 'Hero Nucleus must export mRNA nuclear export paths');
  assert.ok((soma.meshes.get('Golgi_apparatus').userData.copii_paths?.length || 0) >= 2, 'Hero Golgi must export COPII shuttle paths');
  assert.ok((soma.meshes.get('Golgi_apparatus').userData.secretory_paths?.length || 0) >= 2, 'Hero Golgi must export anterograde secretory paths');
  assert.ok((soma.meshes.get('Mitochondria').userData.atp_sites?.length || 0) >= 15, 'Hero Mitochondria must export 5 ATP sites');
  assert.ok((soma.meshes.get('Smooth_ER').userData.mam_sites?.length || 0) >= 6, 'Hero Smooth ER must export MAM Ca2+ sites');
  assert.ok((soma.meshes.get('Lysosomes').userData.autophagy_paths?.length || 0) >= 1, 'Hero Lysosomes must export retrograde autophagy paths');

  for (const pw of SOMA_PATHWAYS) {
    if (!pw.parts) continue;
    for (const part of pw.parts) {
      assert.ok(soma.meshes.has(part), `SOMA_PATHWAYS/${pw.id} references missing mesh ${part}`);
    }
  }

  // Verify new micro-organelles are also embedded inside whole multipolar cell and specialized neuron types
  const cell = await loadStudioGlb('assets/ap2-neuro/neuron-studio-cell.glb');
  for (const name of ['Lysosomes', 'Peroxisomes', 'Centrosome']) {
    assert.ok(cell.meshes.has(name), `neuron-studio-cell.glb missing upgraded organelle ${name}`);
  }
  const anax = await loadStudioGlb('assets/ap2-neuro/neuron-type-anaxonic.glb');
  for (const name of ['Lysosomes', 'Peroxisomes', 'Centrosome']) {
    assert.ok(anax.meshes.has(name), `neuron-type-anaxonic.glb missing upgraded organelle ${name}`);
  }
});
