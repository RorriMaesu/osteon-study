import { courseRouteLabel } from './course-home.js';
import { setLearningContext } from './learning-context.js';
import {
  STUDIO_CONDITIONS, STUDIO_PARTS, STUDIO_SCALES, STUDIO_STAGES,
  sampleElectrophysiology, stageIndexAt
} from './neuron-studio-data.js';
import { mountNeuronStudioScene } from './neuron-studio-scene.js';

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
  let activeScale = 'cell';
  let lastStageIdx = -1;
  let lastFrameMs = 0;
  let rafPlay = 0;
  let resizeOsc = null;

  function close() {
    stopPlayback();
    resizeOsc?.disconnect();
    resizeOsc = null;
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
    controller?.setState(t, condition, { playing: false, speed });
  }

  function open(route, from) {
    if (from && !from.startsWith('neuron')) {
      returnRoute = /^(?:ap2-|course-2)/.test(from) ? from : '';
    }
    close();

    const parts = route.split('/');
    let initialStage = 0;
    if (parts[1] === 'stage' && parts[2]) {
      const idx = STUDIO_STAGES.findIndex(s => s.id === parts[2]);
      if (idx >= 0) initialStage = idx;
    }
    t = STUDIO_STAGES[initialStage].start + 0.015;
    activeScale = STUDIO_STAGES[initialStage].scale;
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
              <span>Condition</span>
              <select data-ns-condition aria-label="Physiological condition">
                ${STUDIO_CONDITIONS.map(c => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join('')}
              </select>
            </label>
            <label class="ns-select-label">
              <span>Labels</span>
              <select data-ns-labels aria-label="3D anatomical labels">
                <option value="stage" selected>Current step labels</option>
                <option value="all">All structure labels</option>
                <option value="off">Hide 3D labels</option>
              </select>
            </label>
            <label class="ns-check">
              <input type="checkbox" data-ns-follow checked> Auto-follow camera
            </label>
            <button type="button" data-ns-reset>Reset view</button>
            <button type="button" data-ns-expand aria-expanded="false">Fullscreen</button>
          </div>
        </header>

        <div class="ns-workspace">
          <aside class="ns-sidebar" aria-label="Step-by-step guide and structure browser">
            <div class="ns-sidebar-tabs" role="tablist" aria-label="Studio panel view">
              <button type="button" role="tab" data-ns-tab="story" aria-selected="true">Step-by-Step Story</button>
              <button type="button" role="tab" data-ns-tab="parts" aria-selected="false">3D Structures</button>
            </div>

            <div class="ns-panel-story" data-ns-panel="story">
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

            <div class="ns-panel-parts" data-ns-panel="parts" hidden>
              <p class="ns-parts-hint">Click any structure below or directly in the 3D scene to highlight, zoom, or isolate it.</p>
              <div class="ns-part-list" data-ns-part-list></div>
            </div>
          </aside>

          <section class="ns-stage-col" aria-label="Interactive 3D Neuron Stage">
            <div class="ns-stage">
              <div class="ns-viewport" data-ns-viewport>
                <div class="ns-loading" data-ns-loading>
                  <span class="ns-spinner"></span>
                  <strong>Loading 3D Neuron Studio…</strong>
                  <small>Preparing Blender cellular &amp; molecular assemblies</small>
                </div>

                <div class="ns-oscilloscope" aria-label="Synchronized membrane potential trace">
                  <div class="ns-osc-head">
                    <span>MEMBRANE POTENTIAL (Vₘ)</span>
                    <strong data-ns-vm>−70.0 mV</strong>
                  </div>
                  <canvas width="520" height="210" data-ns-osc-canvas aria-hidden="true"></canvas>
                  <div class="ns-conductance-bars">
                    <div><span>gNa⁺</span><i data-ns-gna></i></div>
                    <div><span>gK⁺</span><i data-ns-gk></i></div>
                    <div><span>gCa²⁺</span><i data-ns-gca></i></div>
                  </div>
                </div>

                <div class="ns-legend" aria-label="Ion and molecule color key">
                  <span><i style="background:#ffc65c"></i>Na⁺</span>
                  <span><i style="background:#45e3d3"></i>K⁺</span>
                  <span><i style="background:#57bfff"></i>Ca²⁺</span>
                  <span><i style="background:#829eff"></i>Cl⁻</span>
                  <span><i style="background:#ff9b66"></i>Transmitter</span>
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
                <button type="button" class="ns-play-btn" data-ns-play>▶ Play</button>
                <button type="button" data-ns-prev aria-label="Previous physiological step">← Prev</button>
                <div class="ns-scrubber-wrap">
                  <input type="range" min="0" max="1000" step="1" value="0" data-ns-scrub aria-label="Animation timeline progress">
                  <div class="ns-tick-row" aria-hidden="true">
                    ${STUDIO_STAGES.map(st => `<button type="button" data-ns-tick="${st.num - 1}" title="${escapeHtml(st.shortTitle)}">${st.num}</button>`).join('')}
                  </div>
                </div>
                <button type="button" data-ns-next aria-label="Next physiological step">Next →</button>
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
    const gNaBar = q('[data-ns-gna]');
    const gKBar = q('[data-ns-gk]');
    const gCaBar = q('[data-ns-gca]');
    const followCheck = q('[data-ns-follow]');
    const conditionSelect = q('[data-ns-condition]');
    const labelsSelect = q('[data-ns-labels]');

    function drawOscilloscope(state) {
      const w = oscCanvas.width;
      const h = oscCanvas.height;
      const padL = 50, padR = 14, padT = 16, padB = 20;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const yForMv = mv => padT + ((35 - mv) / 120) * plotH; // linear scale +35 to -85 mV

      oscCtx.clearRect(0, 0, w, h);

      // Reference voltage lines (linear scale)
      oscCtx.font = '600 18px system-ui, sans-serif';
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

      // Faint preview curve across [0, 1]
      oscCtx.beginPath();
      for (let i = 0; i <= 140; i++) {
        const u = i / 140;
        const s = sampleElectrophysiology(u, condition);
        const px = padL + u * plotW;
        const py = yForMv(s.vm);
        if (i === 0) oscCtx.moveTo(px, py);
        else oscCtx.lineTo(px, py);
      }
      oscCtx.strokeStyle = 'rgba(195,223,204,0.26)';
      oscCtx.lineWidth = 2.5;
      oscCtx.stroke();

      // Active highlighted curve up to current t
      oscCtx.beginPath();
      const steps = Math.max(2, Math.round(state.u * 140));
      for (let i = 0; i <= steps; i++) {
        const u = (i / steps) * state.u;
        const s = sampleElectrophysiology(u, condition);
        const px = padL + u * plotW;
        const py = yForMv(s.vm);
        if (i === 0) oscCtx.moveTo(px, py);
        else oscCtx.lineTo(px, py);
      }
      oscCtx.strokeStyle = condition === 'inhibitory' ? '#70a2ff' : '#ffd26a';
      oscCtx.lineWidth = 4;
      oscCtx.stroke();

      // Live cursor dot
      const cx = padL + state.u * plotW;
      const cy = yForMv(state.vm);
      oscCtx.beginPath();
      oscCtx.arc(cx, cy, 7.5, 0, Math.PI * 2);
      oscCtx.fillStyle = '#fff3d1';
      oscCtx.fill();
      oscCtx.lineWidth = 3;
      oscCtx.strokeStyle = condition === 'inhibitory' ? '#4a7fff' : '#ff9d38';
      oscCtx.stroke();

      const oscTitle = q('.ns-osc-head span');
      if (oscTitle) {
        oscTitle.textContent = state.isPostsynaptic
          ? (condition === 'inhibitory' ? 'POSTSYNAPTIC Vₘ (IPSP)' : 'POSTSYNAPTIC Vₘ (EPSP)')
          : 'MEMBRANE POTENTIAL (Vₘ)';
      }
      vmReadout.textContent = `${state.vm >= 0 ? '+' : '−'}${Math.abs(state.vm).toFixed(1)} mV`;
      gNaBar.style.width = `${Math.round(state.gNa * 100)}%`;
      gKBar.style.width = `${Math.round(state.gK * 100)}%`;
      gCaBar.style.width = `${Math.round(state.gCa * 100)}%`;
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
      q('[data-ns-condition-note]').textContent = condObj ? condObj.summary : '';
    }

    function refreshScaleUI(scaleId) {
      activeScale = scaleId;
      qa('[data-ns-scale]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.nsScale === scaleId));
      });
      renderPartList();
    }

    function renderPartList() {
      const list = q('[data-ns-part-list]');
      if (!list || !controller) return;
      const parts = controller.partsForActiveScale();
      const unique = [];
      const seen = new Set();
      for (const p of parts) {
        if (seen.has(p.title)) continue;
        seen.add(p.title);
        unique.push(p);
      }
      list.innerHTML = unique.map(p => `
        <button type="button" class="ns-part-btn" data-ns-part="${escapeHtml(p.id)}" aria-pressed="false">
          <strong>${escapeHtml(p.title)}</strong>
          <small>§${p.section} · ${escapeHtml(p.role)}</small>
        </button>`).join('');
      qa('[data-ns-part]').forEach(btn => {
        btn.onclick = () => controller.selectPart(btn.dataset.nsPart);
      });
    }

    function syncSelectedPart(partName) {
      const card = q('[data-ns-selected-card]');
      qa('[data-ns-part]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.nsPart === partName));
      });
      if (!partName || !STUDIO_PARTS[partName]) {
        card.hidden = true;
        return;
      }
      const info = STUDIO_PARTS[partName];
      card.hidden = false;
      q('[data-ns-selected-role]').textContent = `${info.role.toUpperCase()} · §${info.section}`;
      q('[data-ns-selected-title]').textContent = info.title;
      q('[data-ns-selected-detail]').textContent = info.detail;
      q('[data-ns-isolate-part]').setAttribute('aria-pressed', 'false');
    }

    function applyTime(nextT) {
      t = Math.max(0, Math.min(1, nextT));
      scrub.value = String(Math.round(t * 1000));
      const state = sampleElectrophysiology(t, condition);
      scrub.setAttribute('aria-valuetext', `Step ${state.stage.num}: ${state.stage.shortTitle}`);
      updateStageUI(state);
      drawOscilloscope(state);
      controller?.setState(t, condition, { playing, speed });
    }

    function jumpToStage(idx) {
      stopPlayback();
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
      const cycleSeconds = 30.0 / speed;
      const next = t + dt / cycleSeconds;
      const prevIdx = stageIndexAt(t);
      if (next >= 1) {
        if (loop) {
          applyTime(0);
          if (followCheck.checked) controller?.goToStage(STUDIO_STAGES[0], true).then(() => refreshScaleUI(STUDIO_STAGES[0].scale));
        } else {
          applyTime(1);
          stopPlayback();
          return;
        }
      } else {
        applyTime(next);
        const nextIdx = stageIndexAt(next);
        if (nextIdx !== prevIdx && followCheck.checked) {
          const st = STUDIO_STAGES[nextIdx];
          controller?.goToStage(st, true).then(() => refreshScaleUI(st.scale));
        }
      }
      rafPlay = requestAnimationFrame(tickPlay);
    }

    // Bind UI events
    q('[data-ns-play]').onclick = () => {
      if (playing) {
        stopPlayback();
        return;
      }
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        jumpToStage((stageIndexAt(t) + 1) % STUDIO_STAGES.length);
        return;
      }
      if (t >= 0.995) applyTime(0);
      playing = true;
      lastFrameMs = 0;
      controller?.setState(t, condition, { playing, speed });
      const btn = q('[data-ns-play]');
      btn.textContent = 'Ⅱ Pause';
      btn.setAttribute('aria-pressed', 'true');
      rafPlay = requestAnimationFrame(tickPlay);
    };

    q('[data-ns-prev]').onclick = () => {
      const idx = stageIndexAt(t);
      jumpToStage(Math.max(0, idx - 1));
    };
    q('[data-ns-next]').onclick = () => {
      const idx = stageIndexAt(t);
      jumpToStage(Math.min(STUDIO_STAGES.length - 1, idx + 1));
    };
    qa('[data-ns-stage]').forEach((btn, idx) => {
      btn.onclick = () => jumpToStage(idx);
    });
    qa('[data-ns-tick]').forEach((btn, idx) => {
      btn.onclick = () => jumpToStage(idx);
    });
    scrub.oninput = () => {
      stopPlayback();
      const val = Number(scrub.value) / 1000;
      const prevIdx = stageIndexAt(t);
      applyTime(val);
      const nextIdx = stageIndexAt(val);
      if (nextIdx !== prevIdx && followCheck.checked) {
        const st = STUDIO_STAGES[nextIdx];
        controller?.goToStage(st, true).then(() => refreshScaleUI(st.scale));
      }
    };
    q('[data-ns-speed]').onchange = e => {
      speed = Number(e.target.value) || 1;
      controller?.setState(t, condition, { playing, speed });
    };
    q('[data-ns-loop]').onchange = e => { loop = e.target.checked; };
    conditionSelect.onchange = () => {
      condition = conditionSelect.value;
      lastStageIdx = -1;
      applyTime(t);
    };
    labelsSelect.onchange = () => controller?.setLabelMode(labelsSelect.value);
    followCheck.onchange = () => controller?.setAutoFollow(followCheck.checked);
    q('[data-ns-reset]').onclick = () => controller?.resetView();

    qa('[data-ns-scale]').forEach(btn => {
      btn.onclick = () => {
        const target = btn.dataset.nsScale;
        followCheck.checked = false;
        controller?.setAutoFollow(false);
        controller?.switchScale(target).then(() => refreshScaleUI(target));
      };
    });

    qa('[data-ns-tab]').forEach(tab => {
      tab.onclick = () => {
        const target = tab.dataset.nsTab;
        qa('[data-ns-tab]').forEach(b => b.setAttribute('aria-selected', String(b === tab)));
        qa('[data-ns-panel]').forEach(p => { p.hidden = p.dataset.nsPanel !== target; });
      };
    });

    q('[data-ns-focus-part]').onclick = () => {
      const active = q('[data-ns-part][aria-pressed="true"]')?.dataset.nsPart;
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

    // Mount 3D scene
    controller = mountNeuronStudioScene(viewport, {
      onScaleChange: scaleId => refreshScaleUI(scaleId),
      onSelectPart: partName => syncSelectedPart(partName),
      onUserOrbit: () => {
        // Let user orbit freely without snapping back until next explicit stage change
      },
      onAllLoaded: () => {
        renderPartList();
      }
    });

    controller.init().then(() => {
      const loadingEl = q('[data-ns-loading]');
      if (loadingEl) loadingEl.hidden = true;
      renderPartList();
      jumpToStage(initialStage);
      // Focus heading smoothly for accessibility
      q('h1')?.focus({ preventScroll: true });
    }).catch(err => {
      const loadingEl = q('[data-ns-loading]');
      if (loadingEl) {
        loadingEl.innerHTML = '<strong>3D view could not initialize</strong><small>Check WebGL support or reload the studio.</small>';
      }
      console.error('Neuron Studio error:', err);
    });

    applyTime(t);
  }

  return { open, close };
}
