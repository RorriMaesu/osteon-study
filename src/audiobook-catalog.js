import data from './audiobook-data.json' with {type: 'json'};

export const PLAYLIST_ID = data.playlistId;
export const PLAYLIST_TITLE = data.playlistTitle;
export const CHANNEL_NAME = data.channelName;
export const SOURCE_ATTRIBUTION = data.sourceAttribution;
export const audiobookChapters = data.chapters;
export const TOTAL_SECTIONS = audiobookChapters.reduce((sum, ch) => sum + ch.sections.length, 0);
export const TOTAL_HOURS = Math.round((audiobookChapters.reduce((sum, ch) => sum + ch.durationSec, 0) / 3600) * 10) / 10;

const byChapter = new Map(audiobookChapters.map(ch => [ch.chapter, ch]));
const bySection = new Map();
for (const ch of audiobookChapters) {
  for (const sec of ch.sections) {
    bySection.set(sec.id, {chapter: ch, section: sec});
  }
}

const defaultEscape = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

export function formatTimestamp(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = n => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
}

export function getChapterAudiobook(chapterRef) {
  if (chapterRef == null) return null;
  const raw = String(chapterRef).trim().replace(/^§/, '');
  const match = raw.match(/^(\d{1,2})(?:\.\d+)?$/);
  if (!match) return null;
  return byChapter.get(Number(match[1])) || null;
}

export function getSectionAudiobook(sectionRef) {
  if (sectionRef == null) return null;
  const cleaned = String(sectionRef).trim().replace(/^§/, '');
  const exact = bySection.get(cleaned);
  if (exact) {
    return {
      chapter: exact.chapter,
      section: exact.section,
      startSec: exact.section.startSec,
      label: `§${exact.section.id} · ${exact.section.title}`,
    };
  }
  const ch = getChapterAudiobook(cleaned);
  if (!ch) return null;
  return {
    chapter: ch,
    section: null,
    startSec: 0,
    label: `Chapter ${ch.chapter} · ${ch.title}`,
  };
}

export function chaptersForCourse(courseNum) {
  const n = Number(courseNum);
  return audiobookChapters.filter(ch => ch.course === n);
}

export function buildEmbedUrl(videoId, {startSec = 0, autoplay = false} = {}) {
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
  });
  const start = Math.max(0, Math.floor(Number(startSec) || 0));
  if (start > 0) params.set('start', String(start));
  if (autoplay) params.set('autoplay', '1');
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

export function buildWatchUrl(videoId, {startSec = 0} = {}) {
  const params = new URLSearchParams({
    v: videoId,
    list: PLAYLIST_ID,
  });
  const start = Math.max(0, Math.floor(Number(startSec) || 0));
  if (start > 0) params.set('t', `${start}s`);
  return `https://www.youtube.com/watch?${params.toString()}`;
}

export function buildPlaylistUrl() {
  return `https://www.youtube.com/playlist?list=${encodeURIComponent(PLAYLIST_ID)}`;
}

export function resolveContextTarget(context) {
  if (!context || typeof context !== 'object') return null;
  if (typeof context.reference === 'string') {
    const refMatch = context.reference.trim().match(/^(\d{1,2})\.(\d+)$/);
    if (refMatch) {
      const resolved = getSectionAudiobook(refMatch[0]);
      if (resolved) {
        return {
          chapter: resolved.chapter.chapter,
          section: resolved.section ? resolved.section.id : null,
          startSec: resolved.startSec,
          shortLabel: resolved.section ? `§${resolved.section.id}` : `Ch. ${resolved.chapter.chapter}`,
          title: resolved.section ? resolved.section.title : resolved.chapter.title,
        };
      }
    }
  }
  if (context.type === 'reading' && typeof context.label === 'string') {
    const chMatch = context.label.match(/chapter\s+(\d{1,2})\b/i);
    if (chMatch) {
      const ch = getChapterAudiobook(Number(chMatch[1]));
      if (ch) {
        return {
          chapter: ch.chapter,
          section: null,
          startSec: 0,
          shortLabel: `Ch. ${ch.chapter}`,
          title: ch.title,
        };
      }
    }
  }
  return null;
}

export function isExamBlocked(context, dataset = {}) {
  return Boolean(
    context?.assessmentMode === 'exam' ||
    dataset?.examActive ||
    dataset?.ap2Exam ||
    dataset?.ap3Exam
  );
}

export function audiobookButtonHTML({
  chapter = null,
  section = null,
  course = null,
  label = '',
  compact = false,
  primary = false,
  escape = defaultEscape,
} = {}) {
  let attrs = 'data-open-audiobook="true"';
  let defaultLabel = 'Listen to audiobook';
  let ariaLabel = 'Open chapter audiobook player';

  if (section) {
    const hit = getSectionAudiobook(section);
    if (!hit) return '';
    attrs += ` data-ab-chapter="${hit.chapter.chapter}"`;
    if (hit.section) {
      attrs += ` data-ab-section="${escape(hit.section.id)}"`;
      defaultLabel = compact ? `Listen · §${hit.section.id}` : `Listen to §${hit.section.id}`;
      ariaLabel = `Play audiobook for section ${hit.section.id}, ${hit.section.title}, starting at ${formatTimestamp(hit.startSec)}`;
    } else {
      defaultLabel = compact ? `Listen · Ch. ${hit.chapter.chapter}` : `Play Chapter ${hit.chapter.chapter} audiobook`;
      ariaLabel = `Play audiobook for Chapter ${hit.chapter.chapter}, ${hit.chapter.title}`;
    }
  } else if (chapter != null) {
    const ch = getChapterAudiobook(chapter);
    if (!ch) return '';
    attrs += ` data-ab-chapter="${ch.chapter}"`;
    defaultLabel = compact ? `Listen · Ch. ${ch.chapter}` : `Play Chapter ${ch.chapter} audiobook`;
    ariaLabel = `Play audiobook for Chapter ${ch.chapter}, ${ch.title} (${ch.durationLabel})`;
  } else if (course != null) {
    const c = Number(course);
    const list = chaptersForCourse(c);
    if (!list.length) return '';
    const roman = {1: 'I', 2: 'II', 3: 'III'}[c] || String(c);
    attrs += ` data-ab-course="${c}"`;
    defaultLabel = `A&P ${roman} audiobooks`;
    ariaLabel = `Open A&P ${roman} audiobooks (Chapters ${list[0].chapter} to ${list.at(-1).chapter})`;
  }

  const text = label || defaultLabel;
  const classes = ['audiobook-trigger'];
  if (compact) classes.push('audiobook-trigger-compact');
  if (primary) classes.push('audiobook-trigger-primary');
  return `<button type="button" class="${classes.join(' ')}" ${attrs} aria-label="${escape(ariaLabel)}"><span class="ab-icon" aria-hidden="true">🎧</span><span>${escape(text)}</span></button>`;
}
