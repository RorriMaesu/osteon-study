import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  STUDIO_CONDITIONS, STUDIO_PARTS, STUDIO_SCALES, STUDIO_STAGES,
  sampleElectrophysiology, stageIndexAt
} from '../src/neuron-studio-data.js';
import { structureIndex } from '../src/ap2-model-index.js';
import { renderNeuralRegion } from '../src/ap2-neural-regions.js';
import { renderConduction } from '../src/ap2-conduction.js';

async function loadStudioGlb(asset) {
  const bytes = await readFile(new URL('../' + asset, import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    ''
  );
  scene.updateMatrixWorld(true);
  const meshes = new Map();
  scene.traverse(obj => {
    if (obj.isMesh) meshes.set(obj.name, obj);
  });
  return { scene, meshes };
}

test('all three Blender 4.5 neuron studio GLBs load with valid geometry, morph targets, and full part mapping', async () => {
  const loaded = new Map();
  for (const scale of STUDIO_SCALES) {
    const res = await loadStudioGlb(scale.asset);
    assert.ok(res.meshes.size >= 12, `${scale.id} should contain detailed multi-part geometry`);
    for (const [name, mesh] of res.meshes) {
      assert.ok(STUDIO_PARTS[name], `Missing STUDIO_PARTS entry for ${name}`);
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

  // Verify cell axon centerline, nodes, and soma/nucleus containment
  const cell = loaded.get('cell').meshes;
  assert.ok(cell.get('Axon_axolemma').userData.axon_path?.length >= 60);
  assert.equal(cell.get('Nodes_of_Ranvier').userData.node_centers?.length, 9);
  const somaBox = new Box3().setFromObject(cell.get('Cell_body_Soma'));
  const nucleusCenter = new Box3().setFromObject(cell.get('Nucleus')).getCenter(new Vector3());
  assert.ok(somaBox.containsPoint(nucleusCenter), 'Nucleus lies inside Soma cutaway');

  // Verify morph targets on fusing vesicle and postsynaptic receptors
  const syn = loaded.get('synapse').meshes;
  const fusing = syn.get('Fusing_synaptic_vesicle');
  assert.ok(fusing.morphTargetDictionary?.Exocytosis !== undefined, 'Fusing vesicle has Exocytosis morph');
  for (let i = 0; i < 3; i++) {
    const rec = syn.get(`Ligand_gated_receptor_${i}`);
    assert.ok(rec.morphTargetDictionary?.Open !== undefined, `Receptor ${i} has Open morph`);
  }
});

test('electrophysiology curves obey threshold, refractory gating, demyelination block, and IPSP polarity', () => {
  assert.equal(STUDIO_CONDITIONS.length, 4);
  assert.equal(stageIndexAt(0), 0);
  assert.equal(stageIndexAt(0.99), 7);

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

  // Demyelinated block: Node 1 spikes, Node 2 fails below threshold, synapse stays quiet
  const demyelNode1 = sampleElectrophysiology(0.65, 'demyelinated');
  const demyelNode2 = sampleElectrophysiology(0.695, 'demyelinated');
  const demyelSyn = sampleElectrophysiology(0.86, 'demyelinated');
  assert.ok(demyelNode1.nodeVoltages[0] > 20);
  assert.ok(demyelNode2.nodeVoltages[1] < -55, 'Node 2 fails to reach threshold after myelin loss');
  assert.equal(demyelSyn.vesicleFusion, 0);

  // Subthreshold & inhibitory conditions never fire an axonal spike
  for (const cond of ['subthreshold', 'inhibitory']) {
    for (let i = 0; i <= 40; i++) {
      const s = sampleElectrophysiology(i / 40, cond);
      assert.ok(s.vm < -55, `${cond} stayed subthreshold at u=${i / 40}`);
      assert.equal(s.firesSpike, false);
    }
  }
  assert.ok(sampleElectrophysiology(0.25, 'inhibitory').vm < -72);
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

  assert.ok(structureIndex().some(entry => entry.route === 'neuron'));
  assert.match(renderNeuralRegion('multipolar-neuron'), /#neuron\/stage\/dendritic-input/);
  assert.match(renderNeuralRegion('chemical-synapse'), /#neuron\/stage\/exocytosis/);
  assert.match(renderConduction([{ name: 'Myelinated', notes: ['n'] }]), /#neuron\/stage\/saltatory-conduction/);
});
