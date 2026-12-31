import {
  CHANNEL_NAME,
  audiobookChapters,
  chaptersForCourse,
  getChapterAudiobook,
  getSectionAudiobook,
  formatTimestamp,
  buildEmbedUrl,
  buildWatchUrl,
  buildPlaylistUrl,
  resolveContextTarget,
  isExamBlocked,
} from './audiobook-catalog.js';
import {getLearningContext} from './learning-context.js';

export const LAST_KEY = 'osteon-audiobook-last';

const COURSE_GROUPS = [
  {course: 1, label: 'A&P I · Chapters 1–11'},
  {course: 2, label: 'A&P II · Chapters 12–20'},
  {course: 3, label: 'A&P III · Chapters 21–28'},
];

let controller = null;

function readSaved() {
  try {
    const raw = localStorage.getItem(LAST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const ch = getChapterAudiobook(parsed?.chapter);
    if (!ch) return null;
    const sec = parsed?.section ? getSectionAudiobook(parsed.section) : null;
    return {
      chapter: ch.chapter,
      section: sec?.section?.id || null,
      startSec: Number.isFinite(parsed?.startSec) ? Math.max(0, Math.floor(parsed.startSec)) : (sec?.startSec || 0),
    };
  } catch {
    return null;
  }
}

function writeSaved(entry) {
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({
      chapter: entry.chapter,
      section: entry.section || null,
      startSec: Math.max(0, Math.floor(entry.startSec || 0)),
    }));
  } catch {
    /* Playback works without persistent storage. */
  }
}

export function openAudiobook(options = {}) {
  if (!controller) return false;
  return controller.open(options);
}

export function initAudiobookPlayer({escape: e, toast} = {}) {
  const esc = e || (s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c])));
  let dock = document.querySelector('#audiobook-dock');
  if (!dock) {
    dock = document.createElement('aside');
    dock.id = 'audiobook-dock';
    dock.className = 'audiobook-dock';
    dock.setAttribute('aria-label', 'Chapter audiobook player');
    dock.hidden = true;
    document.body.append(dock);
  }

  let state = {
    open: false,
    minimized: false,
    chapter: 1,
    section: null,
    isReview: false,
    startSec: 0,
    autoplay: true,
    contextTarget: resolveContextTarget(getLearningContext()),
  };

  let mounted = false;
  let lastTrigger = null;

  function examActive(context = getLearningContext()) {
    return isExamBlocked(context, document.body.dataset);
  }

  function ensureShell() {
    if (mounted && dock.querySelector('[data-ab-frame]')) return;
    const optionsHTML = COURSE_GROUPS.map(g => {
      const items = chaptersForCourse(g.course);
      return `<optgroup label="${esc(g.label)}">${items.map(c => `<option value="${c.chapter}">Ch. ${c.chapter} · ${esc(c.title)} (${esc(c.durationLabel)})</option>`).join('')}</optgroup>`;
    }).join('');

    dock.innerHTML = `
      <div class="ab-header">
        <div class="ab-heading">
          <span class="ab-badge" aria-hidden="true">🎧</span>
          <div class="ab-title-wrap">
            <span class="eyebrow">OPENSTAX AUDIOBOOK · ${esc(CHANNEL_NAME.toUpperCase())}</span>
            <strong class="ab-now-playing" data-ab-title></strong>
          </div>
        </div>
        <div class="ab-header-actions">
          <a class="ab-icon-btn" data-ab-youtube href="${esc(buildPlaylistUrl())}" target="_blank" rel="noreferrer" title="Open chapter on YouTube" aria-label="Open current chapter on YouTube">↗</a>
          <button type="button" class="ab-icon-btn" data-ab-toggle-min aria-expanded="true" title="Minimize player while keeping audio playing" aria-label="Minimize audiobook player">−</button>
          <button type="button" class="ab-icon-btn" data-ab-close title="Close audiobook player" aria-label="Close audiobook player">×</button>
        </div>
      </div>
      <div class="ab-follow-bar" data-ab-follow hidden>
        <span class="ab-follow-text" data-ab-follow-text></span>
        <button type="button" class="ab-follow-btn" data-ab-follow-jump></button>
      </div>
      <div class="ab-controls">
        <button type="button" class="ab-nav-btn" data-ab-prev aria-label="Previous chapter" title="Previous chapter">‹</button>
        <label class="sr-only" for="ab-chapter-select">Choose audiobook chapter</label>
        <select id="ab-chapter-select" class="ab-select" data-ab-select>${optionsHTML}</select>
        <button type="button" class="ab-nav-btn" data-ab-next aria-label="Next chapter" title="Next chapter">›</button>
      </div>
      <div class="ab-stage">
        <iframe
          data-ab-frame
          title="OpenStax Anatomy and Physiology 2e chapter audiobook video"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerpolicy="strict-origin-when-cross-origin"
          allowfullscreen
        ></iframe>
      </div>
      <div class="ab-sections-wrap">
        <div class="ab-sections-label">Jump to section</div>
        <div class="ab-sections" data-ab-sections role="group" aria-label="Chapter section timestamps"></div>
      </div>
      <div class="ab-footer">
        <span class="ab-credit">OpenStax A&amp;P 2e · CC BY-NC-SA 4.0 · <a href="https://openstax.org/details/books/anatomy-and-physiology-2e" target="_blank" rel="noreferrer">openstax.org</a></span>
        <a class="ab-playlist-link" href="${esc(buildPlaylistUrl())}" target="_blank" rel="noreferrer">All 28 chapters ↗</a>
      </div>
    `;

    dock.querySelector('[data-ab-toggle-min]').onclick = () => {
      setMinimized(!state.minimized);
    };
    dock.querySelector('[data-ab-close]').onclick = () => {
      close({restoreFocus: true});
    };
    dock.querySelector('[data-ab-select]').onchange = ev => {
      const nextChapter = Number(ev.target.value);
      loadPlayback({chapter: nextChapter, section: null, isReview: false, startSec: 0, autoplay: true});
    };
    dock.querySelector('[data-ab-prev]').onclick = () => {
      if (state.chapter > 1) {
        loadPlayback({chapter: state.chapter - 1, section: null, isReview: false, startSec: 0, autoplay: true});
      }
    };
    dock.querySelector('[data-ab-next]').onclick = () => {
      if (state.chapter < audiobookChapters.length) {
        loadPlayback({chapter: state.chapter + 1, section: null, isReview: false, startSec: 0, autoplay: true});
      }
    };
    dock.querySelector('[data-ab-follow-jump]').onclick = () => {
      const target = state.contextTarget;
      if (!target) return;
      loadPlayback({
        chapter: target.chapter,
        section: target.section,
        isReview: false,
        startSec: target.startSec,
        autoplay: true,
      });
    };
    dock.querySelector('[data-ab-sections]').addEventListener('click', ev => {
      const btn = ev.target.closest('[data-ab-jump-sec]');
      if (!btn) return;
      const startSec = Number(btn.dataset.abJumpSec) || 0;
      const section = btn.dataset.abJumpSection || null;
      const isReview = btn.dataset.abJumpReview === 'true';
      loadPlayback({chapter: state.chapter, section, isReview, startSec, autoplay: true});
    });

    dock.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        if (!state.minimized) setMinimized(true);
        else close({restoreFocus: true});
      }
    });

    mounted = true;
  }

  function setMinimized(minimized) {
    state.minimized = Boolean(minimized);
    dock.classList.toggle('is-minimized', state.minimized);
    const btn = dock.querySelector('[data-ab-toggle-min]');
    if (btn) {
      btn.textContent = state.minimized ? '▴' : '−';
      btn.setAttribute('aria-expanded', String(!state.minimized));
      btn.setAttribute('aria-label', state.minimized ? 'Expand audiobook player' : 'Minimize audiobook player');
      btn.title = state.minimized ? 'Expand player' : 'Minimize player while keeping audio playing';
    }
    syncFollowBar();
  }

  function syncFollowBar() {
    if (!state.open || !mounted) return;
    const bar = dock.querySelector('[data-ab-follow]');
    if (!bar) return;
    const target = state.contextTarget;
    const matchesCurrent = !target || (
      target.chapter === state.chapter &&
      (!target.section || target.section === state.section)
    );
    if (matchesCurrent) {
      bar.hidden = true;
      return;
    }
    const textEl = dock.querySelector('[data-ab-follow-text]');
    const btnEl = dock.querySelector('[data-ab-follow-jump]');
    textEl.textContent = `Studying ${target.shortLabel}`;
    btnEl.textContent = `Jump to ${target.shortLabel} →`;
    btnEl.setAttribute('aria-label', `Switch audiobook player to ${target.shortLabel} ${target.title}`);
    bar.hidden = false;
  }

  function renderMeta({reloadFrame = true} = {}) {
    ensureShell();
    const ch = getChapterAudiobook(state.chapter) || audiobookChapters[0];
    const secObj = state.section ? ch.sections.find(s => s.id === state.section) : null;
    const titleEl = dock.querySelector('[data-ab-title]');
    const ytEl = dock.querySelector('[data-ab-youtube]');
    const selectEl = dock.querySelector('[data-ab-select]');
    const prevEl = dock.querySelector('[data-ab-prev]');
    const nextEl = dock.querySelector('[data-ab-next]');
    const sectionsEl = dock.querySelector('[data-ab-sections]');
    const frameEl = dock.querySelector('[data-ab-frame]');

    const subtitle = secObj
      ? `Ch. ${ch.chapter} · §${secObj.id} ${secObj.title}`
      : state.isReview
        ? `Ch. ${ch.chapter} · Chapter Review`
        : `Ch. ${ch.chapter} · ${ch.title}`;

    titleEl.textContent = subtitle;
    titleEl.title = subtitle;
    ytEl.href = buildWatchUrl(ch.videoId, {startSec: state.startSec});
    selectEl.value = String(ch.chapter);
    prevEl.disabled = ch.chapter <= 1;
    nextEl.disabled = ch.chapter >= audiobookChapters.length;

    const chips = [
      `<button type="button" class="ab-chip" data-ab-jump-sec="0" aria-pressed="${!state.section && !state.isReview}" title="Chapter ${ch.chapter} introduction">Intro <small>0:00</small></button>`,
      ...ch.sections.map(s => `<button type="button" class="ab-chip" data-ab-jump-sec="${s.startSec}" data-ab-jump-section="${esc(s.id)}" aria-pressed="${state.section === s.id}" title="${esc(s.id + ' · ' + s.title)}">§${esc(s.id)} <small>${formatTimestamp(s.startSec)}</small></button>`),
    ];
    if (ch.reviewStartSec != null) {
      chips.push(`<button type="button" class="ab-chip ab-chip-review" data-ab-jump-sec="${ch.reviewStartSec}" data-ab-jump-review="true" aria-pressed="${state.isReview}" title="Chapter ${ch.chapter} Key Terms & Review">Review <small>${formatTimestamp(ch.reviewStartSec)}</small></button>`);
    }
    sectionsEl.innerHTML = chips.join('');

    if (reloadFrame) {
      const url = buildEmbedUrl(ch.videoId, {startSec: state.startSec, autoplay: state.autoplay});
      frameEl.src = url;
      frameEl.title = `OpenStax Anatomy and Physiology 2e Chapter ${ch.chapter}: ${ch.title}`;
    }

    syncFollowBar();
    writeSaved({chapter: ch.chapter, section: state.section, startSec: state.startSec});
  }

  function loadPlayback({chapter, section = null, isReview = false, startSec = 0, autoplay = true}) {
    const ch = getChapterAudiobook(chapter);
    if (!ch) return false;
    state.chapter = ch.chapter;
    state.section = section;
    state.isReview = Boolean(isReview);
    state.startSec = Math.max(0, Math.floor(Number(startSec) || 0));
    state.autoplay = Boolean(autoplay);
    state.open = true;
    dock.hidden = false;
    renderMeta({reloadFrame: true});
    return true;
  }

  function open({chapter = null, section = null, course = null, startSec = null, autoplay = true} = {}) {
    if (examActive()) {
      toast?.('Audiobook is paused while a scored exam is active.');
      return false;
    }
    lastTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    let targetChapter = null;
    let targetSection = null;
    let targetStart = 0;

    if (section) {
      const hit = getSectionAudiobook(section);
      if (hit) {
        targetChapter = hit.chapter.chapter;
        targetSection = hit.section?.id || null;
        targetStart = startSec != null ? Number(startSec) : hit.startSec;
      }
    } else if (chapter != null) {
      const ch = getChapterAudiobook(chapter);
      if (ch) {
        targetChapter = ch.chapter;
        targetStart = startSec != null ? Number(startSec) : 0;
      }
    } else if (course != null) {
      const list = chaptersForCourse(course);
      const saved = readSaved();
      if (saved && list.some(c => c.chapter === saved.chapter)) {
        targetChapter = saved.chapter;
        targetSection = saved.section;
        targetStart = saved.startSec;
      } else if (list.length) {
        targetChapter = list[0].chapter;
        targetStart = 0;
      }
    } else {
      const ctx = state.contextTarget;
      const saved = readSaved();
      if (ctx) {
        targetChapter = ctx.chapter;
        targetSection = ctx.section;
        targetStart = ctx.startSec;
      } else if (saved) {
        targetChapter = saved.chapter;
        targetSection = saved.section;
        targetStart = saved.startSec;
      } else {
        targetChapter = 1;
        targetStart = 0;
      }
    }

    if (!targetChapter) return false;
    const wasMinimized = state.minimized;
    loadPlayback({
      chapter: targetChapter,
      section: targetSection,
      isReview: false,
      startSec: targetStart,
      autoplay,
    });
    if (wasMinimized) setMinimized(false);
    else dock.classList.remove('is-minimized');
    dock.querySelector('[data-ab-select]')?.focus({preventScroll: true});
    return true;
  }

  function close({restoreFocus = false, silent = false} = {}) {
    if (!state.open) return;
    state.open = false;
    state.minimized = false;
    dock.classList.remove('is-minimized');
    dock.hidden = true;
    dock.innerHTML = '';
    mounted = false;
    if (restoreFocus && lastTrigger?.isConnected) {
      lastTrigger.focus({preventScroll: true});
    }
    if (!silent) lastTrigger = null;
  }

  function handleContext(context) {
    state.contextTarget = resolveContextTarget(context);
    if (examActive(context)) {
      if (state.open) {
        close({restoreFocus: false, silent: true});
        toast?.('Audiobook paused during scored exam.');
      }
      return;
    }
    syncFollowBar();
  }

  document.addEventListener('tutorcontext', ev => handleContext(ev.detail || getLearningContext()));
  document.addEventListener('viewchange', () => handleContext(getLearningContext()));

  document.addEventListener('click', ev => {
    const trigger = ev.target.closest('[data-open-audiobook]');
    if (!trigger) return;
    ev.preventDefault();
    const {abChapter, abSection, abCourse, abStart} = trigger.dataset;
    open({
      chapter: abChapter ? Number(abChapter) : null,
      section: abSection || null,
      course: abCourse ? Number(abCourse) : null,
      startSec: abStart != null && abStart !== '' ? Number(abStart) : null,
      autoplay: true,
    });
  });

  controller = {
    open,
    close,
    setMinimized,
    getState: () => ({...state}),
  };
  return controller;
}
