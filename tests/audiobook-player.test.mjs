import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAYLIST_ID,
  SOURCE_ATTRIBUTION,
  TOTAL_SECTIONS,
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
  audiobookButtonHTML,
} from '../src/audiobook-catalog.js';
import {lessons as ap1Lessons} from '../src/learning-data.js';
import {sections as ap2Sections} from '../src/ap2-library.js';
import {chapters as ap3Chapters} from '../src/ap3-curriculum.js';

test('audiobook catalog covers all 28 OpenStax chapters across A&P I, II, and III with valid YouTube IDs', () => {
  assert.equal(PLAYLIST_ID, 'PLFdDk-4TwWYY');
  assert.match(SOURCE_ATTRIBUTION, /openstax\.org/i);
  assert.match(SOURCE_ATTRIBUTION, /CC BY-NC-SA 4\.0/i);
  assert.equal(audiobookChapters.length, 28);
  assert.deepEqual(audiobookChapters.map(c => c.chapter), Array.from({length: 28}, (_, i) => i + 1));

  assert.equal(chaptersForCourse(1).length, 11);
  assert.equal(chaptersForCourse(2).length, 9);
  assert.equal(chaptersForCourse(3).length, 8);

  const seenVideos = new Set();
  for (const ch of audiobookChapters) {
    assert.match(ch.videoId, /^[A-Za-z0-9_-]{11}$/, `Chapter ${ch.chapter} videoId`);
    assert.ok(!seenVideos.has(ch.videoId), `Duplicate videoId for chapter ${ch.chapter}`);
    seenVideos.add(ch.videoId);
    assert.ok(ch.title.length > 3);
    assert.ok(ch.durationSec > 600, `Chapter ${ch.chapter} duration`);
    assert.ok(ch.sections.length >= 3, `Chapter ${ch.chapter} sections`);

    let prevSec = -1;
    for (const sec of ch.sections) {
      assert.match(sec.id, new RegExp(`^${ch.chapter}\\.\\d+$`));
      assert.ok(sec.startSec >= 0 && sec.startSec < ch.durationSec, `Section ${sec.id} bounds`);
      assert.ok(sec.startSec >= prevSec, `Section ${sec.id} monotonic`);
      prevSec = sec.startSec;
    }
    if (ch.reviewStartSec != null) {
      assert.ok(ch.reviewStartSec >= prevSec && ch.reviewStartSec < ch.durationSec, `Chapter ${ch.chapter} reviewStartSec`);
    }
  }
  assert.equal(TOTAL_SECTIONS, 169);
});

test('every lesson in A&P I, A&P II, and A&P III resolves to its exact OpenStax chapter audiobook', () => {
  const allLessonIds = [
    ...ap1Lessons.map(l => l.id),
    ...ap2Sections.map(s => s.id),
    ...ap3Chapters.flatMap(c => c.sections.map(s => s.id)),
  ];
  assert.ok(allLessonIds.length >= 160);
  for (const id of allLessonIds) {
    const resolved = getSectionAudiobook(id);
    assert.ok(resolved, `Missing audiobook mapping for §${id}`);
    assert.equal(resolved.chapter.chapter, Number(id.split('.')[0]), `Chapter mismatch for §${id}`);
    assert.equal(resolved.section?.id, id, `Exact section timestamp missing for §${id}`);
    assert.ok(resolved.startSec > 0, `Section §${id} startSec should be > 0`);
  }
});

test('privacy-enhanced embed URLs, watch URLs, and timestamp formatting behave cleanly', () => {
  assert.equal(formatTimestamp(0), '0:00');
  assert.equal(formatTimestamp(65), '1:05');
  assert.equal(formatTimestamp(3661), '1:01:01');

  const ch6 = getChapterAudiobook(6);
  const embed = new URL(buildEmbedUrl(ch6.videoId, {startSec: 942, autoplay: true}));
  assert.equal(embed.origin, 'https://www.youtube-nocookie.com');
  assert.equal(embed.pathname, `/embed/${ch6.videoId}`);
  assert.equal(embed.searchParams.get('start'), '942');
  assert.equal(embed.searchParams.get('autoplay'), '1');
  assert.equal(embed.searchParams.get('rel'), '0');

  const watch = new URL(buildWatchUrl(ch6.videoId, {startSec: 942}));
  assert.equal(watch.origin, 'https://www.youtube.com');
  assert.equal(watch.searchParams.get('v'), ch6.videoId);
  assert.equal(watch.searchParams.get('list'), PLAYLIST_ID);
  assert.equal(watch.searchParams.get('t'), '942s');

  assert.equal(buildPlaylistUrl(), `https://www.youtube.com/playlist?list=${PLAYLIST_ID}`);
});

test('learning context resolution and scored exam blocking honor Osteon exam integrity', () => {
  const fromLesson = resolveContextTarget({type: 'lesson', reference: '19.1', label: 'Heart Anatomy'});
  assert.equal(fromLesson.chapter, 19);
  assert.equal(fromLesson.section, '19.1');
  assert.equal(fromLesson.shortLabel, '§19.1');
  assert.ok(fromLesson.startSec > 0);

  const fromReader = resolveContextTarget({type: 'reading', label: 'OpenStax chapter 7, page 240'});
  assert.equal(fromReader.chapter, 7);
  assert.equal(fromReader.section, null);
  assert.equal(fromReader.shortLabel, 'Ch. 7');

  assert.equal(resolveContextTarget({type: 'study', label: 'Course selection'}), null);

  assert.equal(isExamBlocked({assessmentMode: 'exam'}, {}), true);
  assert.equal(isExamBlocked({assessmentMode: null}, {examActive: 'true'}), true);
  assert.equal(isExamBlocked({assessmentMode: null}, {ap2Exam: 'true'}), true);
  assert.equal(isExamBlocked({assessmentMode: null}, {ap3Exam: 'true'}), true);
  assert.equal(isExamBlocked({assessmentMode: 'practice'}, {}), false);
  assert.equal(isExamBlocked({assessmentMode: null}, {}), false);
});

test('audiobookButtonHTML emits safe escaped trigger markup for chapters, sections, and courses', () => {
  const secBtn = audiobookButtonHTML({section: '6.3', compact: true});
  assert.match(secBtn, /data-open-audiobook="true"/);
  assert.match(secBtn, /data-ab-chapter="6"/);
  assert.match(secBtn, /data-ab-section="6\.3"/);
  assert.match(secBtn, /Listen · §6\.3/);

  const courseBtn = audiobookButtonHTML({course: 2, label: 'A&P II <Audio>'});
  assert.match(courseBtn, /data-ab-course="2"/);
  assert.match(courseBtn, /A&amp;P II &lt;Audio&gt;/);
  assert.doesNotMatch(courseBtn, /<Audio>/);

  assert.equal(audiobookButtonHTML({chapter: 99}), '');
});
