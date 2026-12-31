import {activeChapters} from './chapters.js';
import {setLearningContext} from './learning-context.js';
import {springLabRoutePattern} from './ap3-lab-links.js';
import {audiobookButtonHTML,buildPlaylistUrl,chaptersForCourse,TOTAL_HOURS,TOTAL_SECTIONS} from './audiobook-catalog.js';

const selectionKey = 'osteon-selected-course';
const returnKey = 'osteon-course-atlas-return';
let selected = '1';
function read(key, fallback = '') {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
}
function remember(key, value) {
  try { localStorage.setItem(key, value); } catch { /* Navigation also works without storage. */ }
}
const numerals = {'1':'I', '2':'II', '3':'III'};
const lessonRoute = /^ap([23])-lesson-(\d+\.\d+)(?:\/(?:activity|figures|check)(?:\/[\w.-]+)?)?$/;
const springSpecimen = /^ap3-specimen-[\w-]+(?:\/target\/[\w-]+)?$/;
const isSpringStation = route=>springSpecimen.test(route)||springLabRoutePattern.test(route);
export function selectedCourse() { return selected; }

export function initCourseHome({setView, escape}) {
  const root = document.querySelector('#courses-view');
  const picker = document.querySelector('#course-picker');
  const back = document.querySelector('#course-atlas-return');
  const motionBack = document.querySelector('#course-motion-return');
  const savedCourse = read(selectionKey);
  selected = Object.hasOwn(numerals,savedCourse) ? savedCourse : '1';
  picker.value = selected;
  const choose = course => { selected = course; picker.value = course; remember(selectionKey, course); };
  const link = (route, title) => `<a class="course-link" href="#${route}">${escape(title)}</a>`;
  const chapterCards = activeChapters.map(ch => link('lesson-' + ch.id + '.1', ch.id + '. ' + ch.title)).join('');
  const welcome = () => {
    const resume = read('osteon-course-resume-' + selected);
    const playlistUrl = buildPlaylistUrl();
    return `<div class="course-hero"><div class="eyebrow">STUDY STUDIO</div><h1>Choose your course</h1></div><div class="course-grid">
    <article><h2>Anatomy &amp; Physiology I</h2><p>Chapters 1–11, the nervous tissue bridge, fall lab lists, and your saved mock exams.</p>${link('course-1','Open A&P I')}</article>
    <article><h2>Anatomy &amp; Physiology II</h2><p>Chapters 12–20. Study the nervous, endocrine, and cardiovascular systems.</p>${link('course-2','Open A&P II')}</article>
    <article><h2>Anatomy &amp; Physiology III</h2><p>Chapters 21–28. Follow lymph, air, nutrients and filtrate through the body, then explore reproduction and development.</p>${link('course-3','Open A&P III')}</article></div>
    <section class="audiobook-banner" aria-label="OpenStax companion audiobook">
      <div class="audiobook-banner-head">
        <div>
          <div class="eyebrow">AUDIO EDITION · ALL 28 OPENSTAX CHAPTERS</div>
          <h2>Listen while you study</h2>
          <p>${TOTAL_HOURS} hours of free chapter narration across ${TOTAL_SECTIONS} section timestamps with synced textbook diagrams and table summaries. Minimize the player to keep listening while orbiting the 3D Atlas.</p>
        </div>
        <div class="audiobook-banner-actions">
          ${audiobookButtonHTML({label:'Open Audiobook Player',primary:true,escape})}
          <a class="course-link" href="${escape(playlistUrl)}" target="_blank" rel="noreferrer">Full YouTube playlist ↗</a>
        </div>
      </div>
      <div class="audiobook-course-pills">
        <span class="eyebrow">JUMP BY COURSE</span>
        ${audiobookButtonHTML({course:1,label:'A&P I · Ch 1–11',compact:true,escape})}
        ${audiobookButtonHTML({course:2,label:'A&P II · Ch 12–20',compact:true,escape})}
        ${audiobookButtonHTML({course:3,label:'A&P III · Ch 21–28',compact:true,escape})}
      </div>
    </section>
    ${resume && /^[\w./-]+$/.test(resume) ? link(resume,'Continue A&P ' + numerals[selected] + ' · ' + courseRouteLabel(resume)) : ''}`;
  };
  function firstCourse() {
    const resume = read('osteon-course-resume-1');
    const ap1Audio = chaptersForCourse(1).map(ch => audiobookButtonHTML({chapter:ch.chapter,label:`Ch. ${ch.chapter} · ${ch.durationLabel}`,compact:true,escape})).join('');
    return `<div class="course-hero"><div class="eyebrow">FALL · BI 231</div><h1>Anatomy &amp; Physiology I</h1><p>Body organization, tissues, the skeleton, joints, and muscles.</p></div>
    <div class="course-actions">${resume && /^[\w./-]+$/.test(resume) ? link(resume,'Continue · ' + courseRouteLabel(resume)) : ''}${link('study','Study studio')}${audiobookButtonHTML({course:1,label:'A&P I audiobooks',escape})}${link('exam-center','Chapter exams')}${link('exam4-results','Mock 4 results')}${link('progress','My progress & backups')}</div>
    <div class="course-grid"><article><h2>Chapters</h2><div class="course-links">${chapterCards}</div></article>
    <article><h2>Lab and exam practice</h2><div class="course-links">${[['practice','Practice lab'],['exam3','Mock Exam 3'],['exam4','Mock Exam 4'],['bone-list','Required bone list'],['muscle-list','Required muscle list'],['muscle-labeling','Muscle labeling'],['professor-muscle-review','Professor’s muscle review']].map(([r,t])=>link(r,t)).join('')}</div>
    <h2>Neural signaling bridge</h2><p>Review nervous tissue and skeletal muscle excitation before starting Chapter 12.</p><div class="course-links">${link('lesson-4.5','4.5 · Nervous tissue')}${link('lesson-10.3','10.3 · Muscle contraction and excitation')}${link('ap2-lesson-12.1','Continue to Chapter 12')}</div></article></div>
    <section class="audiobook-strip" aria-label="A&P I chapter audiobooks"><div class="audiobook-strip-head"><div><div class="eyebrow">AUDIO COMPANION · CHAPTERS 1–11</div><h2>Play a chapter inline</h2></div><a class="course-link" href="${escape(buildPlaylistUrl())}" target="_blank" rel="noreferrer">Full playlist ↗</a></div><div class="audiobook-strip-grid">${ap1Audio}</div></section>`;
  }
  function open(route) {
    const isII = route === 'course-2' || route.startsWith('ap2-');
    const isIII = route === 'course-3' || route.startsWith('ap3-');
    if (route !== 'courses') choose(isIII ? '3' : isII ? '2' : '1');
    setView('courses',{route});
    if (isII) { root.osteonAP2(route); return; }
    if (isIII) { root.osteonAP3(route); return; }
    setLearningContext({type:'study',label:route === 'course-1' ? 'A&P I course home' : 'Course selection',text:''});
    root.innerHTML = `<div class="course-page">${route === 'courses' ? welcome() : firstCourse()}</div>`;
  }
  picker.onchange = () => { location.hash = picker.value === 'all' ? 'courses' : 'course-' + picker.value; };
  function sync(view, route) {
    if(view==='organs'){
      const tab=document.querySelector('.main-nav [data-view="atlas"]');
      tab.classList.add('active');tab.setAttribute('aria-current','page');return;
    }
    if(view==='neuron')return;
    if (view === 'atlas' || view === 'motion') {
      let ret = ''; try { ret = sessionStorage.getItem(returnKey) || ''; } catch {}
      back.hidden = !(lessonRoute.exec(ret)?.[1]===selected || selected==='3' && isSpringStation(ret));
      if (!back.hidden) {
        back.href='#'+ret;back.textContent='← '+courseRouteLabel(ret);
      }
      if (motionBack) { motionBack.hidden=back.hidden; if(!back.hidden){motionBack.href='#'+ret;motionBack.textContent=back.textContent;} }
      return;
    }
    back.hidden = true;
    if(motionBack)motionBack.hidden=true;
    if (view === 'courses') {
      if (route === 'courses') { picker.value='all'; return; }
      const active=/^ap[23]-progress$/.test(route)?'progress':/^ap[23]-(exam|session|report|spotter|practical|mocks)/.test(route)?'practice':'study';
      for(const b of document.querySelectorAll('.main-nav [data-view]')){
        b.classList.toggle('active',b.dataset.view===active);b.setAttribute('aria-current',b.dataset.view===active?'page':'false');
      }
      return;
    }
    choose('1');
    if (/^(lesson-\d+\.\d+|exam[34](?:-results(?:\/[\w-]+)?|-exam)?|exam-session|bone-list|muscle-list)$/.test(route)) remember('osteon-course-resume-1',route);
  }
  return { open, sync };
}
export function rememberAP2Route(route) {
  remember('osteon-course-resume-2',route);
  if (lessonRoute.test(route)) {
    try { sessionStorage.setItem(returnKey,route); } catch {}
  }
}
export function rememberAP3Route(route) {
  remember('osteon-course-resume-3',route);
  if (lessonRoute.test(route) || isSpringStation(route)) {
    try { sessionStorage.setItem(returnKey,route); } catch {}
  }
}
export function courseRouteLabel(route) {
  if (route.startsWith('ap3-specimen-')) return 'Spring specimen';
  if (route.startsWith('ap3-lab-')) return 'Chapter '+route.slice(8).split('/')[0]+' lab';
  if (route.includes('lesson-')) return 'Section ' + route.split('lesson-').pop().split('/')[0];
  if (route.startsWith('ap2-writing-')) return 'Written reasoning · Chapter ' + route.slice(12);
  if (/^ap[23]-chapter-/.test(route)) return 'Chapter ' + route.slice(12);
  if (route.includes('report') || route.includes('results')) return 'Exam results';
  if (route.includes('session') || route.endsWith('-exam')) return 'Saved exam';
  return ({exam3:'Mock Exam 3',exam4:'Mock Exam 4','bone-list':'Required bones','muscle-list':'Required muscles'})[route] || 'Study';
}
