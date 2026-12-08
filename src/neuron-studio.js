import { courseRouteLabel } from './course-home.js';
import { setLearningContext } from './learning-context.js';
import {
  CONDUCTION_RACE_SPECS, NEURON_TYPES, SOMA_PATHWAYS, STUDIO_CONDITIONS, STUDIO_DRUGS, STUDIO_PARTS, STUDIO_SCALES, STUDIO_STAGES,
  createHodgkinHuxleyLab, getNeuronType, sampleElectrophysiology, sampleNeuronTypeElectrophysiology, stageIndexAt
} from './neuron-studio-data.js';
import { mountNeuronStudioScene } from './neuron-studio-scene.js';

// Zero-dependency Web Audio patch-clamp spike click synthesizer (muted by default; lazy AudioContext on user click)
function createSpikeAudioSynth() {
  let ctx = null;
  let lastClickMs = 0;
  return {
    playSpike(pitchHz = 1180, gainPeak = 0.14) {
      if (typeof window === 'undefined') return;
      const nowMs = performance.now();
      if (nowMs - lastClickMs < 65) return;
      lastClickMs = nowMs;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!ctx) ctx = new AC();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        const t0 = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(pitchHz, t0);
        osc.frequency.exponentialRampToValueAtTime(240, t0 + 0.014);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(gainPeak, t0 + 0.0018);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.018);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.020);
      } catch {
        // Ignore browser autoplay restrictions gracefully
      }
    },
    dispose() {
      try { ctx?.close(); } catch { /* noop */ }
      ctx = null;
    }
  };
}

const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

export function initNeuronStudio(root) {
  let controller = null;
  let returnRoute = '';
  let playing = false;
  let loop = true;
  let speed = 1;
  let t = 0;
  let condition = 'normal';
  let drug = 'none';
  let myelinPeel = 0;
  let labMode = false;
  let hhLab = null;
  let lastLabFrame = null;
  let activeScale = 'cell';
  let activeNeuronType = 'multipolar';
  let neuronSubMode = 0;
  let lastStageIdx = -1;
  let lastFrameMs = 0;
  let rafPlay = 0;
  let rafRace = 0;
  let keyHandler = null;
  let audioEnabled = false;
  let stimMode = false;
  let prevVmForAudio = -70.0;
  let spikeSynth = null;

  // 3D Structure Quiz state
  let quizActive = false;
  let quizTarget = null;
  let quizScore = 0;
  let quizAttempts = 0;
  let quizBag = [];

  // Blind Neuron Type-ID Practical state
  let typeQuizActive = false;
  let typeQuizTarget = null;
  let typeQuizScore = 0;
  let typeQuizAttempts = 0;
  let typeQuizBag = [];

  function close() {
    stopPlayback();
    cancelAnimationFrame(rafRace);
    rafRace = 0;
    spikeSynth?.dispose();
    spikeSynth = null;
    audioEnabled = false;
    stimMode = false;
    if (keyHandler) {
      window.removeEventListener('keydown', keyHandler);
      keyHandler = null;
    }
    labMode = false;
    hhLab = null;
    quizActive = false;
    quizTarget = null;
    typeQuizActive = false;
    typeQuizTarget = null;
    controller?.dispose();
    controller = null;
    root.replaceChildren();
  }

  document.addEventListener('viewchange', ev => {
    if (ev.detail !== 'neuron' && root.childElementCount) close();
  });

  function stopPlayback() {
    playing = false;
    lastFrameMs = 0;
    cancelAnimationFrame(rafPlay);
    rafPlay = 0;
    const btn = root.querySelector('[data-ns-play]');
    if (btn) {
      btn.textContent = t >= 0.995 ? '↻ Replay' : '▶ Play';
      btn.setAttribute('aria-pressed', 'false');
    }
    controller?.setState(t, condition, { playing: false, speed, drug, myelinPeel });
  }

  function open(route, from) {
    if (from && !from.startsWith('neuron')) {
      returnRoute = /^(?:ap2-|course-2)/.test(from) ? from : '';
    }
    close();

    const parts = route.split('/');
    let initialStage = 0;
    let initialType = 'multipolar';
    let initialTab = 'story';
    if (parts[1] === 'stage' && parts[2]) {
      const idx = STUDIO_STAGES.findIndex(s => s.id === parts[2]);
      if (idx >= 0) initialStage = idx;
    } else if (parts[1] === 'type' && parts[2]) {
      const match = NEURON_TYPES.find(nt => nt.id === parts[2]);
      if (match) {
        initialType = match.id;
        initialTab = 'types';
      }
    }

    activeNeuronType = initialType;
    neuronSubMode = 0;
    t = initialType === 'multipolar' ? (STUDIO_STAGES[initialStage].start + 0.015) : 0.14;
    activeScale = initialType === 'multipolar' ? STUDIO_STAGES[initialStage].scale : 'cell';
    condition = 'normal';
    drug = 'none';
    myelinPeel = 0;
    labMode = false;
    hhLab = createHodgkinHuxleyLab();
    spikeSynth = createSpikeAudioSynth();
    audioEnabled = false;
    stimMode = false;
    prevVmForAudio = -70.0;
    lastLabFrame = null;
    lastStageIdx = -1;

    const backHref = returnRoute ? '#' + returnRoute : '#course-2';
    const backText = returnRoute ? '← ' + courseRouteLabel(returnRoute) : '← A&P II Chapters';

    root.innerHTML = `
      <div class="ns-shell">
        <header class="ns-header">
          <div class="ns-title-group">
            <a class="ns-back-link" href="${escapeHtml(backHref)}">${escapeHtml(backText)}</a>
            <div class="ns-brand">
              <span class="ns-eyebrow">A&amp;P II · CHAPTER 12 STUDIO</span>
              <h1 tabindex="-1">3D Neuron <em>Studio</em></h1>
            </div>
          </div>
          <div class="ns-toolbar">
            <div class="ns-scale-tabs" role="group" aria-label="Anatomical magnification scale">
              ${STUDIO_SCALES.map(s => `<button type="button" data-ns-scale="${s.id}" aria-pressed="${s.id === activeScale}">${escapeHtml(s.label)}</button>`).join('')}
            </div>
            <label class="ns-select-label">
              <span>Neuron</span>
              <select data-ns-neuron-type aria-label="Human neuron type">
                ${NEURON_TYPES.map(nt => `<option value="${nt.id}"${nt.id === activeNeuronType ? ' selected' : ''}>${escapeHtml(nt.shortName)}</option>`).join('')}
              </select>
            </label>
            <label class="ns-select-label">
              <span>Condition</span>
              <select data-ns-condition aria-label="Physiological condition">
                ${STUDIO_CONDITIONS.map(c => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join('')}
              </select>
            </label>
            <label class="ns-select-label">
              <span>Labels</span>
              <select data-ns-labels aria-label="3D anatomical labels">
                <option value="stage" selected>Step labels</option>
                <option value="all">All labels</option>
                <option value="off">Hide labels</option>
              </select>
            </label>
            <label class="ns-check">
              <input type="checkbox" data-ns-follow checked> Auto-follow
            </label>
            <button type="button" data-ns-stim-tool aria-pressed="false" title="Click directly on 3D dendrites, receptors, or climbing fiber to stimulate">⚡ Stimulate</button>
            <button type="button" data-ns-audio aria-pressed="false" title="Toggle audible patch-clamp spike clicks">🔇 Audio</button>
            <button type="button" data-ns-reset title="Reset camera (R)">Reset view</button>
            <button type="button" data-ns-expand aria-expanded="false">Fullscreen</button>
          </div>
        </header>

        <div class="ns-workspace">
          <aside class="ns-sidebar" aria-label="Step-by-step guide, neuron types gallery, experiment lab, and structure browser">
            <div class="ns-sidebar-tabs" role="tablist" aria-label="Studio panel view">
              <button type="button" role="tab" data-ns-tab="story" aria-selected="${initialTab === 'story'}">Story</button>
              <button type="button" role="tab" data-ns-tab="types" aria-selected="${initialTab === 'types'}">Types (8)</button>
              <button type="button" role="tab" data-ns-tab="lab" aria-selected="false">Lab</button>
              <button type="button" role="tab" data-ns-tab="parts" aria-selected="false">Parts</button>
            </div>

            <div class="ns-panel-story" data-ns-panel="story"${initialTab !== 'story' ? ' hidden' : ''}>
              <ol class="ns-step-list" aria-label="Eight stages of neural signaling">
                ${STUDIO_STAGES.map((st, idx) => `
                  <li>
                    <button type="button" data-ns-stage="${idx}" aria-current="${idx === initialStage ? 'step' : 'false'}">
                      <span class="ns-step-num">${st.num}</span>
                      <span>
                        <strong>${escapeHtml(st.shortTitle)}</strong>
                        <small>${escapeHtml(st.scale === 'cell' ? 'Whole neuron' : st.scale === 'membrane' ? 'Ion channels' : 'Synapse')} · §${st.section}</small>
                      </span>
                    </button>
                  </li>`).join('')}
              </ol>

              <article class="ns-narration" aria-live="polite">
                <div class="ns-narration-meta">
                  <span class="ns-badge" data-ns-stage-badge>Step 1 / 8</span>
                  <a class="ns-section-link" data-ns-section-link href="#ap2-lesson-12.4">OpenStax §12.4 ↗</a>
                </div>
                <h2 data-ns-stage-title></h2>
                <p class="ns-summary" data-ns-stage-summary></p>
                <p class="ns-mechanism" data-ns-stage-mechanism></p>
                <div class="ns-ion-box">
                  <span class="ns-ion-label">ION &amp; SIGNAL EVENT</span>
                  <strong data-ns-stage-ions></strong>
                </div>
                <p class="ns-condition-note" data-ns-condition-note></p>
              </article>
            </div>

            <div class="ns-panel-types" data-ns-panel="types"${initialTab !== 'types' ? ' hidden' : ''}>
              <div class="ns-quiz-box">
                <div class="ns-lab-head">
                  <strong>Identify the Neuron Type (Blind 3D)</strong>
                  <button type="button" class="ns-quiz-start" data-ns-tquiz-toggle>Start Drill</button>
                </div>
                <div data-ns-tquiz-ui hidden>
                  <p class="ns-lab-hint">Inspect the unlabeled 3D neuron’s process count, companion glia, and live conduction pattern:</p>
                  <label class="ns-quiz-field">
                    <span>Structural class</span>
                    <select data-ns-tquiz-struct class="ns-full-select">
                      <option value="">Choose structural class…</option>
                      <option value="Multipolar">Multipolar</option>
                      <option value="Pseudounipolar">Pseudounipolar (Unipolar)</option>
                      <option value="Bipolar">Bipolar</option>
                      <option value="Anaxonic">Anaxonic</option>
                    </select>
                  </label>
                  <label class="ns-quiz-field">
                    <span>Specific human neuron type</span>
                    <select data-ns-tquiz-arch class="ns-full-select">
                      <option value="">Choose neuron archetype…</option>
                      ${NEURON_TYPES.map(nt => `<option value="${nt.id}">${escapeHtml(nt.name)}</option>`).join('')}
                    </select>
                  </label>
                  <div class="ns-lab-btn-grid">
                    <button type="button" data-ns-tquiz-check>Check Answer</button>
                    <button type="button" data-ns-tquiz-next>Next Specimen</button>
                  </div>
                  <p class="ns-quiz-verdict" data-ns-tquiz-verdict role="status"></p>
                  <small class="ns-quiz-score" data-ns-tquiz-score>Score: 0 / 0</small>
                </div>
              </div>

              <div class="ns-type-cards" data-ns-type-cards role="group" aria-label="Human neuron morphologies">
                ${NEURON_TYPES.map(nt => `
                  <button type="button" class="ns-type-card" data-ns-type-card="${nt.id}" aria-pressed="${nt.id === activeNeuronType}">
                    <span class="ns-type-pill ns-class-${nt.structuralClass.toLowerCase()}">${escapeHtml(nt.structuralClass)}</span>
                    <strong>${escapeHtml(nt.shortName)}</strong>
                    <small>${escapeHtml(nt.glia)}</small>
                  </button>`).join('')}
              </div>

              <article class="ns-type-detail" data-ns-type-detail aria-live="polite">
                <div class="ns-narration-meta">
                  <span class="ns-badge" data-ns-type-class>Multipolar</span>
                  <a class="ns-section-link" data-ns-type-section href="#ap2-lesson-12.2">OpenStax §12.2 ↗</a>
                </div>
                <h2 data-ns-type-title></h2>
                <p class="ns-summary" data-ns-type-summary></p>
                <div class="ns-submode-wrap" data-ns-submode-wrap hidden>
                  <label class="ns-quiz-field">
                    <span>Signaling mode</span>
                    <select data-ns-submode class="ns-full-select"></select>
                  </label>
                </div>
                <ol class="ns-type-steps" data-ns-type-steps hidden></ol>
                <div class="ns-ion-box" data-ns-type-ion-box hidden>
                  <span class="ns-ion-label" data-ns-type-step-label>ACTIVE PHYSIOLOGY</span>
                  <strong data-ns-type-step-ions></strong>
                  <p class="ns-mechanism" data-ns-type-step-summary></p>
                  <p class="ns-condition-note" data-ns-type-drug-note hidden></p>
                </div>
                <dl class="ns-compare-dl" data-ns-type-specs></dl>
              </article>

              <details class="ns-compare-drawer">
                <summary>⚡ Conduction Velocity Race (1-meter axon) ▾</summary>
                <div class="ns-race-wrap">
                  <div class="ns-race-head">
                    <button type="button" class="ns-quiz-start" data-ns-race-btn>▶ Run Race</button>
                    <small data-ns-race-clock>0.0 ms elapsed</small>
                  </div>
                  <div class="ns-race-bars" data-ns-race-bars>
                    ${CONDUCTION_RACE_SPECS.map(r => `
                      <div class="ns-race-row" data-ns-race-id="${r.id}">
                        <div class="ns-race-meta"><strong>${escapeHtml(r.label)}</strong><span>${escapeHtml(r.note)}</span></div>
                        <div class="ns-race-track"><i style="background:${r.color};width:0%"></i></div>
                      </div>`).join('')}
                  </div>
                </div>
              </details>

              <details class="ns-compare-drawer">
                <summary>Compare all 8 human neuron types ▾</summary>
                <div class="ns-compare-table-wrap">
                  <table class="ns-compare-table">
                    <thead><tr><th>Neuron</th><th>Class</th><th>Trigger Zone</th><th>Glia</th></tr></thead>
                    <tbody>
                      ${NEURON_TYPES.map(nt => `
                        <tr>
                          <td><strong>${escapeHtml(nt.shortName)}</strong></td>
                          <td>${escapeHtml(nt.structuralClass)}</td>
                          <td>${escapeHtml(nt.triggerZone)}</td>
                          <td>${escapeHtml(nt.glia)}</td>
                        </tr>`).join('')}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>

            <div class="ns-panel-lab" data-ns-panel="lab" hidden>
              <div class="ns-lab-card">
                <div class="ns-lab-head">
                  <strong>Live Hodgkin–Huxley Sandbox</strong>
                  <label class="ns-switch">
                    <input type="checkbox" data-ns-lab-toggle>
                    <span>Live ODE</span>
                  </label>
                </div>
                <p class="ns-lab-hint">Inject real synaptic pulses or clamp current on the α-Motor neuron to trigger threshold (−55 mV), temporal summation, and refractory periods in real time.</p>
                <div class="ns-lab-btn-grid">
                  <button type="button" data-ns-stim="epsp">⚡ Fire EPSP</button>
                  <button type="button" data-ns-stim="train">⚡⚡ Pulse Train</button>
                  <button type="button" data-ns-stim="ipsp">❄ Fire IPSP</button>
                  <button type="button" data-ns-stim="reset">↻ Reset Vₘ</button>
                </div>
                <label class="ns-slider-row">
                  <span>Current clamp <output data-ns-iclamp-out>0 µA/cm²</output></span>
                  <input type="range" min="-15" max="25" step="1" value="0" data-ns-iclamp>
                </label>
                <div class="ns-refractory-row">
                  <span>Membrane state:</span>
                  <strong data-ns-refractory>Story timeline mode</strong>
                </div>
              </div>

              <div class="ns-lab-card">
                <strong>Neuropharmacology Blockers</strong>
                <select data-ns-drug aria-label="Neuropharmacology channel blocker" class="ns-full-select">
                  ${STUDIO_DRUGS.map(d => `<option value="${d.id}">${escapeHtml(d.label)}</option>`).join('')}
                </select>
                <p class="ns-lab-hint" data-ns-drug-detail>${escapeHtml(STUDIO_DRUGS[0].detail)}</p>
              </div>

              <div class="ns-lab-card">
                <strong>3D Dissection &amp; Cutaway Controls</strong>
                <label class="ns-slider-row">
                  <span>Internode 2 myelin peel <output data-ns-peel-out>0%</output></span>
                  <input type="range" min="0" max="100" step="1" value="0" data-ns-peel>
                </label>
                <label class="ns-slider-row">
                  <span>Membrane X-ray opacity <output data-ns-xray-out>100%</output></span>
                  <input type="range" min="15" max="100" step="1" value="100" data-ns-xray>
                </label>
                <label class="ns-slider-row">
                  <span>Exploded view <output data-ns-explode-out>0%</output></span>
                  <input type="range" min="0" max="100" step="1" value="0" data-ns-explode>
                </label>
                <label class="ns-slider-row">
                  <span>3D Cross-section slice <output data-ns-slice-out>Off</output></span>
                  <input type="range" min="0" max="100" step="1" value="100" data-ns-slice>
                </label>
              </div>
            </div>

            <div class="ns-panel-parts" data-ns-panel="parts" hidden>
              <div class="ns-quiz-box">
                <div class="ns-lab-head">
                  <strong>3D Structure Self-Quiz</strong>
                  <button type="button" class="ns-quiz-start" data-ns-quiz-toggle>Start Quiz</button>
                </div>
                <div data-ns-quiz-ui hidden>
                  <p class="ns-lab-hint">Identify the structure highlighted in <strong>gold</strong> in the 3D scene:</p>
                  <select data-ns-quiz-pick class="ns-full-select" aria-label="Choose highlighted structure name"></select>
                  <div class="ns-lab-btn-grid">
                    <button type="button" data-ns-quiz-check>Check Answer</button>
                    <button type="button" data-ns-quiz-next>Next Target</button>
                  </div>
                  <p class="ns-quiz-verdict" data-ns-quiz-verdict role="status"></p>
                  <small class="ns-quiz-score" data-ns-quiz-score>Score: 0 / 0</small>
                </div>
              </div>
              <p class="ns-parts-hint">Click any structure below or directly in 3D to highlight, focus, or isolate it.</p>
              <div class="ns-part-list" data-ns-part-list></div>
            </div>
          </aside>

          <section class="ns-stage-col" aria-label="Interactive 3D Neuron Stage">
            <div class="ns-stage">
              <div class="ns-viewport" data-ns-viewport>
                <div class="ns-loading" data-ns-loading>
                  <span class="ns-spinner"></span>
                  <strong>Loading 3D Neuron Studio…</strong>
                  <small>Preparing Blender cellular &amp; cryo-EM molecular assemblies</small>
                </div>

                <div class="ns-oscilloscope" aria-label="Interactive membrane potential oscilloscope. Click or drag to scrub timeline.">
                  <div class="ns-osc-head">
                    <span data-ns-osc-probe>SOMA / AIS PROBE</span>
                    <strong data-ns-vm>−70.0 mV</strong>
                  </div>
                  <div class="ns-osc-sub" data-ns-drug-pill hidden></div>
                  <canvas width="520" height="210" data-ns-osc-canvas title="Click or drag waveform to scrub timeline"></canvas>
                  <div class="ns-conductance-bars">
                    <div><span>gNa⁺</span><i data-ns-gna></i></div>
                    <div><span>gK⁺</span><i data-ns-gk></i></div>
                    <div><span>gCa²⁺</span><i data-ns-gca></i></div>
                  </div>
                </div>

                <div class="ns-soma-bar" data-ns-soma-bar hidden aria-label="Organelle metabolic pathways">
                  <div class="ns-soma-pills" role="group" aria-label="Filter organelle pathway">
                    ${SOMA_PATHWAYS.map(p => `<button type="button" data-ns-soma-path="${p.id}" aria-pressed="${p.id === 'all'}">${escapeHtml(p.label)}</button>`).join('')}
                  </div>
                  <p class="ns-soma-caption" data-ns-soma-caption>${escapeHtml(SOMA_PATHWAYS[0].caption)}</p>
                </div>

                <div class="ns-legend" aria-label="Ion and molecule color key">
                  <span><i style="background:#ffc85c"></i>Na⁺ / AP</span>
                  <span><i style="background:#45e3d3"></i>K⁺ / Graded</span>
                  <span><i style="background:#5cc4ff"></i>Ca²⁺</span>
                  <span><i style="background:#829eff"></i>Cl⁻ / Refractory</span>
                  <span><i style="background:#ff9b66"></i>Transmitter</span>
                  <span><i style="background:#e84dff"></i>Blocker</span>
                </div>
              </div>

              <div class="ns-selected-card" data-ns-selected-card hidden>
                <div>
                  <small data-ns-selected-role></small>
                  <strong data-ns-selected-title></strong>
                  <p data-ns-selected-detail></p>
                </div>
                <div class="ns-selected-actions">
                  <button type="button" data-ns-focus-part>Focus</button>
                  <button type="button" data-ns-isolate-part aria-pressed="false">Isolate</button>
                  <button type="button" data-ns-clear-part>Show all</button>
                </div>
              </div>

              <div class="ns-transport">
                <button type="button" class="ns-play-btn" data-ns-play title="Play / Pause (Space)">▶ Play</button>
                <button type="button" data-ns-prev aria-label="Previous physiological step" title="Previous step (←)">← Prev</button>
                <div class="ns-scrubber-wrap">
                  <input type="range" min="0" max="1000" step="1" value="0" data-ns-scrub aria-label="Animation timeline progress">
                  <div class="ns-tick-row" data-ns-tick-row aria-hidden="true">
                    ${STUDIO_STAGES.map(st => `<button type="button" data-ns-tick="${st.num - 1}" title="${escapeHtml(st.shortTitle)}">${st.num}</button>`).join('')}
                  </div>
                </div>
                <button type="button" data-ns-next aria-label="Next physiological step" title="Next step (→)">Next →</button>
                <label class="ns-speed-label">
                  <span class="ns-sr">Playback speed</span>
                  <select data-ns-speed aria-label="Playback speed">
                    <option value="0.25">0.25×</option>
                    <option value="0.5">0.5×</option>
                    <option value="1" selected>1×</option>
                    <option value="1.5">1.5×</option>
                  </select>
                </label>
                <label class="ns-check"><input type="checkbox" data-ns-loop checked> Loop</label>
              </div>
            </div>
          </section>
        </div>
      </div>
    `;

    const q = sel => root.querySelector(sel);
    const qa = sel => [...root.querySelectorAll(sel)];
    const viewport = q('[data-ns-viewport]');
    const oscCanvas = q('[data-ns-osc-canvas]');
    const oscCtx = oscCanvas.getContext('2d');
    const scrub = q('[data-ns-scrub]');
    const vmReadout = q('[data-ns-vm]');
    const oscProbe = q('[data-ns-osc-probe]');
    const drugPill = q('[data-ns-drug-pill]');
    const gNaBar = q('[data-ns-gna]');
    const gKBar = q('[data-ns-gk]');
    const gCaBar = q('[data-ns-gca]');
    const followCheck = q('[data-ns-follow]');
    const typeSelect = q('[data-ns-neuron-type]');
    const conditionSelect = q('[data-ns-condition]');
    const labelsSelect = q('[data-ns-labels]');
    const drugSelect = q('[data-ns-drug]');
    const labToggle = q('[data-ns-lab-toggle]');
    const peelSlider = q('[data-ns-peel]');
    const xraySlider = q('[data-ns-xray]');
    const explodeSlider = q('[data-ns-explode]');
    const sliceSlider = q('[data-ns-slice]');
    const iClampSlider = q('[data-ns-iclamp]');
    const stimToolBtn = q('[data-ns-stim-tool]');
    const audioBtn = q('[data-ns-audio]');

    const isSpecializedActive = () => activeScale === 'cell' && activeNeuronType !== 'multipolar';

    function rebuildTimelineTicks() {
      const row = q('[data-ns-tick-row]');
      if (!row) return;
      const stages = isSpecializedActive() ? (getNeuronType(activeNeuronType).stages || []) : STUDIO_STAGES;
      row.innerHTML = stages.map((st, idx) => `<button type="button" data-ns-tick="${idx}" title="${escapeHtml(st.shortTitle)}">${st.num}</button>`).join('');
      row.querySelectorAll('[data-ns-tick]').forEach(btn => {
        btn.onclick = () => jumpToStage(Number(btn.dataset.nsTick));
      });
    }

    function maybePlaySpikeClick(vm, isComplex = false) {
      if (audioEnabled && prevVmForAudio < -20 && vm >= -20) {
        spikeSynth?.playSpike(isComplex ? 1420 : 1140, isComplex ? 0.16 : 0.13);
      }
      prevVmForAudio = vm;
    }

    function switchSidebarTab(target) {
      qa('[data-ns-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.nsTab === target)));
      qa('[data-ns-panel]').forEach(p => { p.hidden = p.dataset.nsPanel !== target; });
    }

    function drawOscilloscope(state, liveHistory = null) {
      const w = oscCanvas.width;
      const h = oscCanvas.height;
      const padL = 52, padR = 14, padT = 16, padB = 20;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const yForMv = mv => padT + ((35 - mv) / 120) * plotH;

      oscCtx.clearRect(0, 0, w, h);

      const specialized = !liveHistory && isSpecializedActive();
      const activeStages = specialized ? (getNeuronType(activeNeuronType).stages || []) : STUDIO_STAGES;

      // Subtle vertical stage boundary dividers
      if (!liveHistory && activeStages.length > 1) {
        oscCtx.save();
        oscCtx.strokeStyle = 'rgba(139,180,171,0.14)';
        oscCtx.lineWidth = 1;
        for (let i = 1; i < activeStages.length; i++) {
          const sx = padL + activeStages[i].start * plotW;
          oscCtx.beginPath();
          oscCtx.moveTo(sx, padT);
          oscCtx.lineTo(sx, h - padB);
          oscCtx.stroke();
        }
        oscCtx.restore();
      }

      // Reference voltage lines
      oscCtx.font = '600 17px system-ui, sans-serif';
      oscCtx.textAlign = 'right';
      oscCtx.textBaseline = 'middle';
      for (const [mv, label, color, dash] of [
        [30, '+30', '#96b3ad', []],
        [0, '0', '#7c9994', []],
        [-55, '−55', '#e9a076', [6, 5]],
        [-70, '−70', '#8bb4ab', []]
      ]) {
        const y = yForMv(mv);
        oscCtx.save();
        oscCtx.strokeStyle = mv === -55 ? 'rgba(233,160,118,0.55)' : 'rgba(139,180,171,0.22)';
        oscCtx.lineWidth = mv === -55 ? 2 : 1.2;
        oscCtx.setLineDash(dash);
        oscCtx.beginPath();
        oscCtx.moveTo(padL, y);
        oscCtx.lineTo(w - padR, y);
        oscCtx.stroke();
        oscCtx.restore();
        oscCtx.fillStyle = color;
        oscCtx.fillText(label, padL - 8, y);
      }

      if (liveHistory) {
        oscCtx.beginPath();
        for (let i = 0; i < liveHistory.length; i++) {
          const px = padL + (i / (liveHistory.length - 1)) * plotW;
          const py = yForMv(liveHistory[i]);
          if (i === 0) oscCtx.moveTo(px, py);
          else oscCtx.lineTo(px, py);
        }
        oscCtx.strokeStyle = '#7bf5c8';
        oscCtx.lineWidth = 3.6;
        oscCtx.stroke();

        const lastV = liveHistory[liveHistory.length - 1];
        oscCtx.beginPath();
        oscCtx.arc(w - padR, yForMv(lastV), 7.0, 0, Math.PI * 2);
        oscCtx.fillStyle = '#fff3d1';
        oscCtx.fill();
        oscCtx.lineWidth = 3;
        oscCtx.strokeStyle = '#2de0a5';
        oscCtx.stroke();
      } else {
        const opts = { drug, condition, myelinPeel: Math.max(myelinPeel, condition === 'demyelinated' ? 1 : 0) };
        const sampleAt = u => specialized
          ? sampleNeuronTypeElectrophysiology(activeNeuronType, u, neuronSubMode, opts)
          : sampleElectrophysiology(u, condition, opts);

        oscCtx.beginPath();
        for (let i = 0; i <= 160; i++) {
          const u = i / 160;
          const s = sampleAt(u);
          const px = padL + u * plotW;
          const py = yForMv(s.vm);
          if (i === 0) oscCtx.moveTo(px, py);
          else oscCtx.lineTo(px, py);
        }
        oscCtx.strokeStyle = 'rgba(195,223,204,0.26)';
        oscCtx.lineWidth = 2.5;
        oscCtx.stroke();

        oscCtx.beginPath();
        const steps = Math.max(2, Math.round(state.u * 160));
        for (let i = 0; i <= steps; i++) {
          const u = (i / steps) * state.u;
          const s = sampleAt(u);
          const px = padL + u * plotW;
          const py = yForMv(s.vm);
          if (i === 0) oscCtx.moveTo(px, py);
          else oscCtx.lineTo(px, py);
        }
        const traceCol = state.isGraded ? '#5cebd0' : (!specialized && condition === 'inhibitory') ? '#70a2ff' : '#ffd26a';
        oscCtx.strokeStyle = traceCol;
        oscCtx.lineWidth = 4;
        oscCtx.stroke();

        const cx = padL + state.u * plotW;
        const cy = yForMv(state.vm);
        oscCtx.beginPath();
        oscCtx.arc(cx, cy, 7.5, 0, Math.PI * 2);
        oscCtx.fillStyle = '#fff3d1';
        oscCtx.fill();
        oscCtx.lineWidth = 3;
        oscCtx.strokeStyle = state.isGraded ? '#22c9ab' : (!specialized && condition === 'inhibitory') ? '#4a7fff' : '#ff9d38';
        oscCtx.stroke();
      }

      if (oscProbe) {
        oscProbe.textContent = typeQuizActive
          ? 'BLIND SPECIMEN Vₘ'
          : liveHistory
            ? 'LIVE HH PATCH-CLAMP'
            : (!specialized && state.isPostsynaptic)
              ? (condition === 'inhibitory' ? 'POSTSYNAPTIC Vₘ (IPSP)' : 'POSTSYNAPTIC Vₘ (EPSP)')
              : (state.probeSite || 'MEMBRANE POTENTIAL (Vₘ)').toUpperCase();
      }
      if (drugPill) {
        if (typeQuizActive) {
          drugPill.hidden = true;
        } else if (specialized && drug === 'ttx' && state.isGraded) {
          drugPill.hidden = false;
          drugPill.textContent = '〰 Graded · Spared by TTX!';
        } else if (drug !== 'none') {
          const drugObj = STUDIO_DRUGS.find(d => d.id === drug);
          drugPill.hidden = !drugObj;
          if (drugObj) drugPill.textContent = `⚗ ${drugObj.badge}`;
        } else if (specialized && state.isGraded) {
          drugPill.hidden = false;
          drugPill.textContent = '〰 Graded Potential (No AP)';
        } else {
          drugPill.hidden = true;
        }
      }
      vmReadout.textContent = `${state.vm >= 0 ? '+' : '−'}${Math.abs(state.vm).toFixed(1)} mV`;
      gNaBar.style.width = `${Math.round(state.gNa * 100)}%`;
      gKBar.style.width = `${Math.round(state.gK * 100)}%`;
      gCaBar.style.width = `${Math.round(state.gCa * 100)}%`;
    }

    function updateTypePanel(tState = null) {
      const meta = getNeuronType(activeNeuronType);
      typeSelect.value = meta.id;
      qa('[data-ns-type-card]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.nsTypeCard === meta.id));
      });
      const detail = q('[data-ns-type-detail]');
      if (detail) detail.hidden = typeQuizActive;
      q('[data-ns-type-cards]').hidden = typeQuizActive;
      if (typeQuizActive) return;

      q('[data-ns-type-class]').textContent = `${meta.structuralClass} · ${meta.functionalClass}`;
      const secEl = q('[data-ns-type-section]');
      secEl.href = `#ap2-lesson-${meta.section}`;
      secEl.textContent = `OpenStax §${meta.section} ↗`;
      q('[data-ns-type-title]').textContent = meta.name;
      q('[data-ns-type-summary]').textContent = meta.summary;

      const subWrap = q('[data-ns-submode-wrap]');
      const subSel = q('[data-ns-submode]');
      if (meta.subModes?.length) {
        subWrap.hidden = false;
        if (subSel.dataset.forType !== meta.id) {
          subSel.dataset.forType = meta.id;
          subSel.innerHTML = meta.subModes.map((m, idx) => `<option value="${idx}">${escapeHtml(m.label)}</option>`).join('');
          subSel.value = String(neuronSubMode);
        }
      } else {
        subWrap.hidden = true;
      }

      const stepsEl = q('[data-ns-type-steps]');
      const ionBox = q('[data-ns-type-ion-box]');
      if (meta.stages?.length) {
        stepsEl.hidden = false;
        ionBox.hidden = false;
        const curIdx = tState ? tState.stageIdx : 0;
        if (stepsEl.dataset.forType !== meta.id) {
          stepsEl.dataset.forType = meta.id;
          stepsEl.innerHTML = meta.stages.map((st, idx) => `
            <li><button type="button" data-ns-tstage="${idx}" aria-current="${idx === curIdx ? 'step' : 'false'}">
              <span class="ns-step-num">${st.num}</span><strong>${escapeHtml(st.shortTitle)}</strong>
            </button></li>`).join('');
          stepsEl.querySelectorAll('[data-ns-tstage]').forEach(btn => {
            btn.onclick = () => {
              const st = meta.stages[Number(btn.dataset.nsTstage)];
              if (!st) return;
              stopPlayback();
              applyTime(st.previewAt ?? (st.start + 0.04));
            };
          });
        } else {
          stepsEl.querySelectorAll('[data-ns-tstage]').forEach((btn, idx) => {
            btn.setAttribute('aria-current', idx === curIdx ? 'step' : 'false');
          });
        }
        const stObj = meta.stages[curIdx];
        if (stObj) {
          q('[data-ns-type-step-label]').textContent = `STEP ${stObj.num} / ${meta.stages.length} · ${stObj.probeSite.toUpperCase()}`;
          q('[data-ns-type-step-ions]').textContent = stObj.ions;
          q('[data-ns-type-step-summary]').textContent = stObj.summary;
        }
        const dNote = q('[data-ns-type-drug-note]');
        if (dNote) {
          dNote.hidden = !tState?.drugEffectNote;
          dNote.textContent = tState?.drugEffectNote || '';
        }
        qa('[data-ns-tick]').forEach((btn, idx) => {
          btn.classList.toggle('active', idx === curIdx);
        });
      } else {
        stepsEl.hidden = true;
        ionBox.hidden = true;
      }

      q('[data-ns-type-specs]').innerHTML = `
        <div><dt>Processes</dt><dd>${escapeHtml(meta.processes)}</dd></div>
        <div><dt>Trigger zone</dt><dd>${escapeHtml(meta.triggerZone)}</dd></div>
        <div><dt>Signal</dt><dd>${escapeHtml(meta.signalType)}</dd></div>
        <div><dt>Speed</dt><dd>${escapeHtml(meta.conductionSpeed)}</dd></div>
        <div><dt>Companion glia</dt><dd>${escapeHtml(meta.glia)}</dd></div>
        <div><dt>Body location</dt><dd>${escapeHtml(meta.locations)}</dd></div>`;
    }

    function updateStageUI(state) {
      if (state.stageIdx !== lastStageIdx) {
        lastStageIdx = state.stageIdx;
        const st = state.stage;
        q('[data-ns-stage-badge]').textContent = `Step ${st.num} / ${STUDIO_STAGES.length}`;
        const secLink = q('[data-ns-section-link]');
        secLink.href = `#ap2-lesson-${st.section}`;
        secLink.textContent = `OpenStax §${st.section} ↗`;
        q('[data-ns-stage-title]').textContent = st.title;
        q('[data-ns-stage-summary]').textContent = st.summary;
        q('[data-ns-stage-mechanism]').textContent = st.mechanism;
        q('[data-ns-stage-ions]').textContent = st.ions;

        qa('[data-ns-stage]').forEach((btn, idx) => {
          btn.setAttribute('aria-current', idx === state.stageIdx ? 'step' : 'false');
        });
        qa('[data-ns-tick]').forEach((btn, idx) => {
          btn.classList.toggle('active', idx === state.stageIdx);
        });
        setLearningContext({
          course: 'ap2',
          type: 'study',
          reference: st.section,
          label: `3D Neuron Studio · ${st.title}`,
          text: `${st.summary} ${st.mechanism}`
        });
      }
      const condObj = STUDIO_CONDITIONS.find(c => c.id === condition);
      const drugObj = STUDIO_DRUGS.find(d => d.id === drug);
      q('[data-ns-condition-note]').textContent =
        (condObj ? condObj.summary : '') + (drug !== 'none' && drugObj ? ` · Active blocker: ${drugObj.detail}` : '');
    }

    function uniquePartsForScale() {
      if (!controller) return [];
      const parts = controller.partsForActiveScale();
      const unique = [];
      const seen = new Set();
      for (const p of parts) {
        if (seen.has(p.title)) continue;
        seen.add(p.title);
        unique.push(p);
      }
      return unique;
    }

    function refreshScaleUI(scaleId) {
      activeScale = scaleId;
      qa('[data-ns-scale]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.nsScale === scaleId));
      });
      const somaBar = q('[data-ns-soma-bar]');
      if (somaBar) somaBar.hidden = scaleId !== 'soma';
      const oscEl = q('.ns-oscilloscope');
      if (oscEl) oscEl.hidden = scaleId === 'soma';
      renderPartList();
      if (quizActive) pickNextQuizTarget();
    }

    function renderPartList() {
      const list = q('[data-ns-part-list]');
      if (!list || !controller) return;
      const unique = uniquePartsForScale();
      list.innerHTML = unique.map(p => `
        <button type="button" class="ns-part-btn" data-ns-part="${escapeHtml(p.id)}" aria-pressed="false">
          <strong>${escapeHtml(p.title)}</strong>
          <small>§${p.section} · ${escapeHtml(p.role)}</small>
        </button>`).join('');
      qa('[data-ns-part]').forEach(btn => {
        btn.onclick = () => controller.selectPart(btn.dataset.nsPart);
      });
      const quizPick = q('[data-ns-quiz-pick]');
      if (quizPick) {
        quizPick.innerHTML = '<option value="">Choose structure name…</option>'
          + unique.map(p => `<option value="${escapeHtml(p.title)}">${escapeHtml(p.title)}</option>`).join('');
      }
    }

    function syncSelectedPart(partName) {
      const card = q('[data-ns-selected-card]');
      const info = partName ? STUDIO_PARTS[partName] : null;
      qa('[data-ns-part]').forEach(btn => {
        const btnInfo = STUDIO_PARTS[btn.dataset.nsPart];
        btn.setAttribute('aria-pressed', String(Boolean(info && btnInfo && btnInfo.title === info.title)));
      });
      if (!info || typeQuizActive) {
        card.hidden = true;
        return;
      }
      card.hidden = false;
      q('[data-ns-selected-role]').textContent = `${info.role.toUpperCase()} · §${info.section}`;
      q('[data-ns-selected-title]').textContent = info.title;
      q('[data-ns-selected-detail]').textContent = info.detail;
      const isoBtn = q('[data-ns-isolate-part]');
      isoBtn.setAttribute('aria-pressed', 'false');
      isoBtn.textContent = 'Isolate';
    }

    function applyTime(nextT) {
      t = Math.max(0, Math.min(1, nextT));
      scrub.value = String(Math.round(t * 1000));
      const effPeel = Math.max(myelinPeel, condition === 'demyelinated' ? 1 : 0);

      if (isSpecializedActive()) {
        const tState = sampleNeuronTypeElectrophysiology(activeNeuronType, t, neuronSubMode, { drug, condition, myelinPeel: effPeel });
        scrub.setAttribute('aria-valuetext', `Step ${tState.stage.num}: ${tState.stage.shortTitle}`);
        updateTypePanel(tState);
        drawOscilloscope(tState);
        if (playing) maybePlaySpikeClick(tState.vm, tState.shaderMode === 'complex_spike');
        controller?.setState(t, condition, { playing, speed, drug, myelinPeel: effPeel });
        return;
      }

      const state = sampleElectrophysiology(t, condition, { drug, myelinPeel: effPeel });
      scrub.setAttribute('aria-valuetext', `Step ${state.stage.num}: ${state.stage.shortTitle}`);
      updateStageUI(state);
      if (!labMode) {
        drawOscilloscope(state);
        if (playing) maybePlaySpikeClick(state.vm, false);
      }
      controller?.setState(t, condition, { playing, speed, drug, myelinPeel: effPeel });
    }

    function setLabMode(enabled) {
      labMode = Boolean(enabled);
      labToggle.checked = labMode;
      if (labMode) {
        if (activeNeuronType !== 'multipolar') selectNeuronType('multipolar', false);
        stopPlayback();
        followCheck.checked = false;
        controller?.setAutoFollow(false);
        hhLab.setDrug(drug);
        hhLab.setMyelinPeel(Math.max(myelinPeel, condition === 'demyelinated' ? 1 : 0));
      } else {
        controller?.setLabState(null);
        q('[data-ns-refractory]').textContent = 'Story timeline mode';
        applyTime(t);
      }
    }

    async function selectNeuronType(typeId, openTypesTab = false) {
      const meta = getNeuronType(typeId);
      if (labMode && meta.id !== 'multipolar') setLabMode(false);
      activeNeuronType = meta.id;
      neuronSubMode = 0;
      activeScale = 'cell';
      if (meta.id !== 'multipolar') {
        followCheck.checked = false;
        controller?.setAutoFollow(false);
      }
      if (openTypesTab) switchSidebarTab('types');
      await controller?.switchNeuronType(meta.id);
      rebuildTimelineTicks();
      refreshScaleUI('cell');
      if (meta.id !== 'multipolar') {
        applyTime(meta.stages?.[0]?.previewAt ?? 0.14);
        if (!typeQuizActive) {
          setLearningContext({
            course: 'ap2',
            type: 'study',
            reference: meta.section,
            label: `3D Neuron Studio · ${meta.name}`,
            text: `${meta.summary} Structural class: ${meta.structuralClass}. Companion glia: ${meta.glia}.`
          });
        }
      } else {
        updateTypePanel();
        applyTime(t);
      }
    }

    function jumpToStage(idx) {
      if (labMode) setLabMode(false);
      stopPlayback();
      if (isSpecializedActive()) {
        const meta = getNeuronType(activeNeuronType);
        const stages = meta.stages || [];
        if (!stages.length) return;
        const clamped = Math.max(0, Math.min(stages.length - 1, idx));
        applyTime(stages[clamped].previewAt ?? (stages[clamped].start + 0.03));
        return;
      }
      const clamped = Math.max(0, Math.min(STUDIO_STAGES.length - 1, idx));
      const st = STUDIO_STAGES[clamped];
      const nextT = st.previewAt ?? (st.start + 0.025);
      lastStageIdx = -1;
      applyTime(nextT);
      controller?.goToStage(st, true).then(() => {
        refreshScaleUI(st.scale);
      });
    }

    function tickPlay(nowMs) {
      if (!playing) return;
      const dt = lastFrameMs ? Math.min(0.08, (nowMs - lastFrameMs) / 1000) : 0;
      lastFrameMs = nowMs;
      const cycleSeconds = (isSpecializedActive() ? 14.0 : 30.0) / speed;
      const next = t + dt / cycleSeconds;
      const prevIdx = stageIndexAt(t);
      if (next >= 1) {
        if (loop) {
          applyTime(0);
          if (!isSpecializedActive() && followCheck.checked) {
            controller?.goToStage(STUDIO_STAGES[0], true).then(() => refreshScaleUI(STUDIO_STAGES[0].scale));
          }
        } else {
          applyTime(1);
          stopPlayback();
          return;
        }
      } else {
        applyTime(next);
        if (!isSpecializedActive()) {
          const nextIdx = stageIndexAt(next);
          if (nextIdx !== prevIdx && followCheck.checked) {
            const st = STUDIO_STAGES[nextIdx];
            controller?.goToStage(st, true).then(() => refreshScaleUI(st.scale));
          }
        }
      }
      rafPlay = requestAnimationFrame(tickPlay);
    }

    // 3D Structure Quiz helpers
    function pickNextQuizTarget() {
      const unique = uniquePartsForScale();
      if (!unique.length) return;
      if (!quizBag.length) {
        quizBag = unique.map(p => p.id);
        for (let i = quizBag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [quizBag[i], quizBag[j]] = [quizBag[j], quizBag[i]];
        }
      }
      quizTarget = quizBag.pop();
      q('[data-ns-quiz-pick]').value = '';
      q('[data-ns-quiz-verdict]').textContent = '';
      controller?.setQuizTarget(quizTarget);
    }

    function setQuizActive(active) {
      quizActive = Boolean(active);
      q('[data-ns-quiz-ui]').hidden = !quizActive;
      q('[data-ns-quiz-toggle]').textContent = quizActive ? 'End Quiz' : 'Start Quiz';
      if (quizActive) {
        if (typeQuizActive) setTypeQuizActive(false);
        stopPlayback();
        quizBag = [];
        quizScore = 0;
        quizAttempts = 0;
        q('[data-ns-quiz-score]').textContent = 'Score: 0 / 0';
        pickNextQuizTarget();
      } else {
        quizTarget = null;
        controller?.setQuizTarget(null);
      }
    }

    // Blind Neuron Type-ID Practical helpers
    async function pickNextTypeQuiz() {
      if (!typeQuizBag.length) {
        typeQuizBag = NEURON_TYPES.map(nt => nt.id);
        for (let i = typeQuizBag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [typeQuizBag[i], typeQuizBag[j]] = [typeQuizBag[j], typeQuizBag[i]];
        }
      }
      typeQuizTarget = typeQuizBag.pop();
      q('[data-ns-tquiz-struct]').value = '';
      q('[data-ns-tquiz-arch]').value = '';
      q('[data-ns-tquiz-verdict]').textContent = '';
      await selectNeuronType(typeQuizTarget, false);
      controller?.setBlindTypeMode(true);
      if (!playing && !matchMedia('(prefers-reduced-motion: reduce)').matches) togglePlay();
    }

    function setTypeQuizActive(active) {
      typeQuizActive = Boolean(active);
      q('[data-ns-tquiz-ui]').hidden = !typeQuizActive;
      q('[data-ns-tquiz-toggle]').textContent = typeQuizActive ? 'End Drill' : 'Start Drill';
      typeSelect.disabled = typeQuizActive;
      if (typeQuizActive) {
        if (quizActive) setQuizActive(false);
        typeQuizBag = [];
        typeQuizScore = 0;
        typeQuizAttempts = 0;
        q('[data-ns-tquiz-score]').textContent = 'Score: 0 / 0';
        pickNextTypeQuiz();
      } else {
        typeQuizTarget = null;
        controller?.setBlindTypeMode(false);
        updateTypePanel();
        applyTime(t);
      }
    }

    // Click & drag directly on the Oscilloscope canvas to scrub timeline
    let oscDragging = false;
    function scrubFromOscEvent(ev) {
      if (labMode) return;
      const rect = oscCanvas.getBoundingClientRect();
      const padLFrac = 52 / oscCanvas.width;
      const padRFrac = 14 / oscCanvas.width;
      const raw = (ev.clientX - rect.left) / rect.width;
      const nextU = Math.max(0, Math.min(1, (raw - padLFrac) / (1 - padLFrac - padRFrac)));
      stopPlayback();
      const prevIdx = stageIndexAt(t);
      applyTime(nextU);
      if (!isSpecializedActive()) {
        const nextIdx = stageIndexAt(nextU);
        if (nextIdx !== prevIdx && followCheck.checked) {
          const st = STUDIO_STAGES[nextIdx];
          controller?.goToStage(st, true).then(() => refreshScaleUI(st.scale));
        }
      }
    }
    oscCanvas.addEventListener('pointerdown', ev => {
      if (labMode) return;
      oscDragging = true;
      oscCanvas.setPointerCapture?.(ev.pointerId);
      scrubFromOscEvent(ev);
    });
    oscCanvas.addEventListener('pointermove', ev => { if (oscDragging) scrubFromOscEvent(ev); });
    oscCanvas.addEventListener('pointerup', () => { oscDragging = false; });
    oscCanvas.addEventListener('pointercancel', () => { oscDragging = false; });

    function togglePlay() {
      if (labMode) setLabMode(false);
      if (playing) { stopPlayback(); return; }
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const len = isSpecializedActive() ? (getNeuronType(activeNeuronType).stages?.length || 4) : STUDIO_STAGES.length;
        const cur = isSpecializedActive() ? sampleNeuronTypeElectrophysiology(activeNeuronType, t, neuronSubMode).stageIdx : stageIndexAt(t);
        jumpToStage((cur + 1) % len);
        return;
      }
      if (t >= 0.995) applyTime(0);
      playing = true;
      lastFrameMs = 0;
      controller?.setState(t, condition, { playing, speed, drug, myelinPeel });
      const btn = q('[data-ns-play]');
      btn.textContent = 'Ⅱ Pause';
      btn.setAttribute('aria-pressed', 'true');
      rafPlay = requestAnimationFrame(tickPlay);
    }

    q('[data-ns-play]').onclick = togglePlay;
    q('[data-ns-prev]').onclick = () => {
      const cur = isSpecializedActive() ? sampleNeuronTypeElectrophysiology(activeNeuronType, t, neuronSubMode).stageIdx : stageIndexAt(t);
      jumpToStage(Math.max(0, cur - 1));
    };
    q('[data-ns-next]').onclick = () => {
      const len = isSpecializedActive() ? (getNeuronType(activeNeuronType).stages?.length || 4) : STUDIO_STAGES.length;
      const cur = isSpecializedActive() ? sampleNeuronTypeElectrophysiology(activeNeuronType, t, neuronSubMode).stageIdx : stageIndexAt(t);
      jumpToStage(Math.min(len - 1, cur + 1));
    };
    qa('[data-ns-stage]').forEach((btn, idx) => {
      btn.onclick = () => {
        if (activeNeuronType !== 'multipolar') {
          selectNeuronType('multipolar', false).then(() => jumpToStage(idx));
        } else {
          jumpToStage(idx);
        }
      };
    });
    qa('[data-ns-tick]').forEach((btn, idx) => {
      btn.onclick = () => jumpToStage(idx);
    });

    // Toolbar Click-to-Stimulate & Patch-Clamp Spike Audio toggles
    stimToolBtn.onclick = () => {
      stimMode = !stimMode;
      stimToolBtn.setAttribute('aria-pressed', String(stimMode));
      stimToolBtn.textContent = stimMode ? '⚡ Stimulating (Click 3D)' : '⚡ Stimulate';
      controller?.setStimulateMode(stimMode);
    };
    audioBtn.onclick = () => {
      audioEnabled = !audioEnabled;
      audioBtn.setAttribute('aria-pressed', String(audioEnabled));
      audioBtn.textContent = audioEnabled ? '🔊 Audio' : '🔇 Audio';
      if (audioEnabled) spikeSynth?.playSpike(1180, 0.12);
    };

    // Interactive 1-Meter Axon Conduction Velocity Race
    let raceRunning = false;
    const raceBtn = q('[data-ns-race-btn]');
    const raceClock = q('[data-ns-race-clock]');
    if (raceBtn) {
      raceBtn.onclick = () => {
        cancelAnimationFrame(rafRace);
        raceRunning = true;
        const startMs = performance.now();
        const raceDurationMs = 5600; // 5.6 s display represents 140 ms real physiological time (so 100 m/s finishes at 10 ms, 0.8 m/s crawls realistically!)
        const simSpanMs = 140;
        const rows = qa('[data-ns-race-id]');
        const stepRace = now => {
          if (!raceRunning) return;
          const elapsedFrac = Math.min(1, (now - startMs) / raceDurationMs);
          const simMs = elapsedFrac * simSpanMs;
          if (raceClock) raceClock.textContent = `${simMs.toFixed(1)} ms (1 m axon)`;
          for (const row of rows) {
            const spec = CONDUCTION_RACE_SPECS.find(s => s.id === row.dataset.nsRaceId);
            const bar = row.querySelector('.ns-race-track i');
            if (!spec || !bar) continue;
            if (spec.graded) {
              // Graded electrotonic potential decays exponentially within first few millimeters!
              const pct = Math.min(18, 18 * Math.sin(Math.min(1, elapsedFrac * 3.5) * Math.PI * 0.5));
              bar.style.width = `${pct.toFixed(1)}%`;
            } else {
              // Distance = speed (m/s) * (simMs / 1000) across a 1-meter axon!
              const distM = spec.speedMs * (simMs / 1000);
              const pct = Math.min(100, distM * 100);
              bar.style.width = `${pct.toFixed(1)}%`;
            }
          }
          if (elapsedFrac < 1) rafRace = requestAnimationFrame(stepRace);
          else { raceRunning = false; raceBtn.textContent = '↻ Replay Race'; }
        };
        raceBtn.textContent = 'Racing…';
        rafRace = requestAnimationFrame(stepRace);
      };
    }

    scrub.oninput = () => {
      if (labMode) setLabMode(false);
      stopPlayback();
      const val = Number(scrub.value) / 1000;
      const prevIdx = stageIndexAt(t);
      applyTime(val);
      if (!isSpecializedActive()) {
        const nextIdx = stageIndexAt(val);
        if (nextIdx !== prevIdx && followCheck.checked) {
          const st = STUDIO_STAGES[nextIdx];
          controller?.goToStage(st, true).then(() => refreshScaleUI(st.scale));
        }
      }
    };

    q('[data-ns-speed]').onchange = e => {
      speed = Number(e.target.value) || 1;
      controller?.setState(t, condition, { playing, speed, drug, myelinPeel });
    };
    q('[data-ns-loop]').onchange = e => { loop = e.target.checked; };
    typeSelect.onchange = () => selectNeuronType(typeSelect.value, true);
    qa('[data-ns-type-card]').forEach(btn => {
      btn.onclick = () => selectNeuronType(btn.dataset.nsTypeCard, false);
    });
    q('[data-ns-submode]').onchange = e => {
      neuronSubMode = Number(e.target.value) || 0;
      controller?.setNeuronSubMode(neuronSubMode);
      applyTime(t);
    };

    conditionSelect.onchange = () => {
      condition = conditionSelect.value;
      if (condition === 'demyelinated') {
        myelinPeel = 1.0;
        peelSlider.value = '100';
        q('[data-ns-peel-out]').textContent = '100%';
      } else if (myelinPeel >= 0.99) {
        myelinPeel = 0.0;
        peelSlider.value = '0';
        q('[data-ns-peel-out]').textContent = '0%';
      }
      hhLab?.setMyelinPeel(myelinPeel);
      lastStageIdx = -1;
      applyTime(t);
    };
    labelsSelect.onchange = () => controller?.setLabelMode(labelsSelect.value);
    followCheck.onchange = () => controller?.setAutoFollow(followCheck.checked);
    q('[data-ns-reset]').onclick = () => controller?.resetView();

    qa('[data-ns-scale]').forEach(btn => {
      btn.onclick = () => {
        const target = btn.dataset.nsScale;
        if (typeQuizActive) setTypeQuizActive(false);
        followCheck.checked = false;
        controller?.setAutoFollow(false);
        controller?.switchScale(target).then(() => {
          refreshScaleUI(target);
          applyTime(t);
        });
      };
    });

    qa('[data-ns-soma-path]').forEach(btn => {
      btn.onclick = () => {
        const pid = btn.dataset.nsSomaPath || 'all';
        qa('[data-ns-soma-path]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.nsSomaPath === pid)));
        const pObj = SOMA_PATHWAYS.find(p => p.id === pid) || SOMA_PATHWAYS[0];
        const cap = q('[data-ns-soma-caption]');
        if (cap) cap.textContent = pObj.caption;
        controller?.setSomaPathway(pid);
      };
    });

    qa('[data-ns-tab]').forEach(tab => {
      tab.onclick = () => switchSidebarTab(tab.dataset.nsTab);
    });

    // Lab & Neuropharmacology controls
    labToggle.onchange = () => setLabMode(labToggle.checked);
    qa('[data-ns-stim]').forEach(btn => {
      btn.onclick = () => {
        if (!labMode) setLabMode(true);
        const kind = btn.dataset.nsStim;
        if (kind === 'epsp') hhLab.injectEpsp(15.5);
        else if (kind === 'train') hhLab.firePulseTrain(3, 2.4, 9.8);
        else if (kind === 'ipsp') hhLab.injectIpsp(-15.0);
        else if (kind === 'reset') {
          iClampSlider.value = '0';
          q('[data-ns-iclamp-out]').textContent = '0 µA/cm²';
          hhLab.setCurrentClamp(0);
          hhLab.reset();
        }
      };
    });
    iClampSlider.oninput = () => {
      if (!labMode) setLabMode(true);
      const val = Number(iClampSlider.value);
      q('[data-ns-iclamp-out]').textContent = `${val > 0 ? '+' : ''}${val} µA/cm²`;
      hhLab.setCurrentClamp(val);
    };
    drugSelect.onchange = () => {
      drug = drugSelect.value;
      const obj = STUDIO_DRUGS.find(d => d.id === drug);
      q('[data-ns-drug-detail]').textContent = obj ? obj.detail : '';
      hhLab?.setDrug(drug);
      controller?.setDrug(drug);
      lastStageIdx = -1;
      applyTime(t);
    };
    peelSlider.oninput = () => {
      myelinPeel = Number(peelSlider.value) / 100;
      q('[data-ns-peel-out]').textContent = `${Math.round(myelinPeel * 100)}%`;
      controller?.setMyelinPeel(myelinPeel);
      hhLab?.setMyelinPeel(myelinPeel);
      applyTime(t);
    };
    xraySlider.oninput = () => {
      const pct = Number(xraySlider.value);
      q('[data-ns-xray-out]').textContent = `${pct}%`;
      controller?.setCutawayOpacity(pct / 100);
    };
    explodeSlider.oninput = () => {
      const pct = Number(explodeSlider.value);
      q('[data-ns-explode-out]').textContent = `${pct}%`;
      controller?.setExploded(pct / 100);
    };
    sliceSlider.oninput = () => {
      const pct = Number(sliceSlider.value);
      q('[data-ns-slice-out]').textContent = pct >= 99 ? 'Off' : `${pct}%`;
      controller?.setSliceDepth(pct / 100);
    };

    // 3D Structure Quiz events
    q('[data-ns-quiz-toggle]').onclick = () => setQuizActive(!quizActive);
    q('[data-ns-quiz-next]').onclick = () => pickNextQuizTarget();
    q('[data-ns-quiz-check]').onclick = () => {
      const guess = q('[data-ns-quiz-pick]').value;
      const verdict = q('[data-ns-quiz-verdict]');
      if (!guess) { verdict.textContent = 'Select a structure name first.'; return; }
      const targetInfo = STUDIO_PARTS[quizTarget];
      if (!targetInfo) return;
      quizAttempts++;
      if (guess === targetInfo.title) {
        quizScore++;
        verdict.textContent = `✓ Correct! ${targetInfo.detail}`;
        verdict.dataset.state = 'ok';
      } else {
        verdict.textContent = `✗ That highlighted structure is ${targetInfo.title}. ${targetInfo.detail}`;
        verdict.dataset.state = 'miss';
      }
      q('[data-ns-quiz-score]').textContent = `Score: ${quizScore} / ${quizAttempts}`;
    };

    // Blind Neuron Type-ID Practical events
    q('[data-ns-tquiz-toggle]').onclick = () => setTypeQuizActive(!typeQuizActive);
    q('[data-ns-tquiz-next]').onclick = () => pickNextTypeQuiz();
    q('[data-ns-tquiz-check]').onclick = () => {
      const sGuess = q('[data-ns-tquiz-struct]').value;
      const aGuess = q('[data-ns-tquiz-arch]').value;
      const verdict = q('[data-ns-tquiz-verdict]');
      if (!sGuess || !aGuess) {
        verdict.textContent = 'Choose both the structural class and the specific neuron archetype.';
        return;
      }
      const meta = getNeuronType(typeQuizTarget);
      typeQuizAttempts++;
      const okStruct = sGuess === meta.structuralClass;
      const okArch = aGuess === meta.id;
      if (okStruct && okArch) {
        typeQuizScore++;
        verdict.textContent = `✓ Exact match! ${meta.name} (${meta.structuralClass}) · Glia: ${meta.glia} · Trigger zone: ${meta.triggerZone}.`;
        verdict.dataset.state = 'ok';
      } else if (okStruct) {
        verdict.textContent = `◐ Structural class (${meta.structuralClass}) is right, but this specimen is ${meta.name}. Look for: ${meta.processes}; glia: ${meta.glia}.`;
        verdict.dataset.state = 'miss';
      } else {
        verdict.textContent = `✗ This specimen is ${meta.name} (${meta.structuralClass}). Clues: ${meta.processes}; glia: ${meta.glia}.`;
        verdict.dataset.state = 'miss';
      }
      q('[data-ns-tquiz-score]').textContent = `Score: ${typeQuizScore} / ${typeQuizAttempts}`;
    };

    q('[data-ns-focus-part]').onclick = () => {
      const active = controller?.getSelectedPart();
      if (active) controller?.framePart(active);
    };
    q('[data-ns-isolate-part]').onclick = e => {
      const isolated = controller?.toggleIsolate();
      e.currentTarget.setAttribute('aria-pressed', String(Boolean(isolated)));
      e.currentTarget.textContent = isolated ? 'Show all' : 'Isolate';
    };
    q('[data-ns-clear-part]').onclick = () => controller?.selectPart(null);

    const expandBtn = q('[data-ns-expand]');
    const shell = q('.ns-shell');
    expandBtn.onclick = () => {
      const next = !shell.classList.contains('ns-fullscreen');
      shell.classList.toggle('ns-fullscreen', next);
      expandBtn.setAttribute('aria-expanded', String(next));
      expandBtn.textContent = next ? 'Exit fullscreen' : 'Fullscreen';
    };

    keyHandler = ev => {
      if (!root.childElementCount) return;
      if (/INPUT|SELECT|TEXTAREA/.test(ev.target?.tagName || '')) return;
      if (ev.key === ' ') { ev.preventDefault(); togglePlay(); }
      else if (ev.key === 'ArrowLeft') { ev.preventDefault(); q('[data-ns-prev]')?.click(); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); q('[data-ns-next]')?.click(); }
      else if (ev.key === '1' || ev.key === '2' || ev.key === '3') {
        const sc = STUDIO_SCALES[Number(ev.key) - 1];
        if (sc) {
          followCheck.checked = false;
          controller?.setAutoFollow(false);
          controller?.switchScale(sc.id).then(() => { refreshScaleUI(sc.id); applyTime(t); });
        }
      } else if (ev.key === 'r' || ev.key === 'R') {
        controller?.resetView();
      } else if (ev.key === 'i' || ev.key === 'I') {
        if (controller?.getSelectedPart()) q('[data-ns-isolate-part]')?.click();
      } else if (ev.key === 'Escape') {
        if (shell.classList.contains('ns-fullscreen')) expandBtn.click();
        else if (quizActive) setQuizActive(false);
        else if (typeQuizActive) setTypeQuizActive(false);
        else controller?.selectPart(null);
      }
    };
    window.addEventListener('keydown', keyHandler);

    controller = mountNeuronStudioScene(viewport, {
      onScaleChange: scaleId => refreshScaleUI(scaleId),
      onSelectPart: partName => syncSelectedPart(partName),
      onStimulateHit: partName => {
        if (audioEnabled) spikeSynth?.playSpike(980, 0.10);
        if (!isSpecializedActive()) {
          // Flagship Multipolar: clicking dendrites/soma injects a live Hodgkin-Huxley EPSP!
          if (!labMode) setLabMode(true);
          if (partName === 'Upstream_presynaptic_inputs' || partName === 'Axon_initial_segment') {
            hhLab.firePulseTrain(2, 2.2, 11.5);
          } else {
            hhLab.injectEpsp(16.5);
          }
          return;
        }
        // Specialized human neuron types: fire contextual biophysical stimulation right from the clicked structure!
        if (activeNeuronType === 'purkinje') {
          const nextSub = partName === 'Parallel_fibers' ? 1 : 0;
          neuronSubMode = nextSub;
          const subSel = q('[data-ns-submode]');
          if (subSel) subSel.value = String(nextSub);
          controller?.setNeuronSubMode(nextSub);
          applyTime(partName === 'Climbing_fiber' ? 0.28 : 0.04);
        } else if (activeNeuronType === 'pyramidal' && (partName === 'Basal_dendrites' || partName === 'Axon_initial_segment')) {
          applyTime(0.32);
        } else {
          applyTime(0.03);
        }
        if (!playing) togglePlay();
      },
      onQuizPick: () => {
        const verdict = q('[data-ns-quiz-verdict]');
        if (verdict && !verdict.textContent) {
          verdict.textContent = 'Orbit or zoom to inspect the gold-highlighted structure, then choose its name above.';
        }
      },
      onFrame: (_nowMs, dtSec) => {
        if (labMode && hhLab && dtSec > 0) {
          lastLabFrame = hhLab.step(dtSec);
          controller?.setLabState(lastLabFrame);
          drawOscilloscope(lastLabFrame, lastLabFrame.history);
          maybePlaySpikeClick(lastLabFrame.vm, false);
          const refEl = q('[data-ns-refractory]');
          if (refEl) refEl.textContent = lastLabFrame.refractoryState;
        }
      },
      onAllLoaded: () => {
        renderPartList();
      }
    });

    controller.init().then(async () => {
      const loadingEl = q('[data-ns-loading]');
      if (loadingEl) loadingEl.hidden = true;
      updateTypePanel();
      if (initialType !== 'multipolar') {
        await selectNeuronType(initialType, true);
      } else {
        renderPartList();
        jumpToStage(initialStage);
      }
      q('h1')?.focus({ preventScroll: true });
    }).catch(err => {
      const loadingEl = q('[data-ns-loading]');
      if (loadingEl) {
        loadingEl.innerHTML = '<strong>3D view could not initialize</strong><small>Check WebGL support or reload the studio.</small>';
      }
      console.error('Neuron Studio error:', err);
    });

    updateTypePanel();
    applyTime(t);
  }

  return { open, close };
}
