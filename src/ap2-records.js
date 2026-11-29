import {reviewMatches} from './answer-review-data.js';
import {validPractical} from './ap2-practical-session.js';
import {validTermRun} from './term-mock-records.js';
import {validMechanismRecord} from './mechanism-transfer.js';
import {validEndocrineTrial} from './ap2-feedback-reasoning.js';
import {validCaseProgress} from './ap2-case-progress.js';
import {validECGWork} from './ap2-ecg-marking.js';

export const AP2_KEY = 'osteon-ap2-v1';
const counts = [5,4,3,4,5,11,6,5,6];
export function validSection(id) {
  if (typeof id !== 'string' || !/^(1[2-9]|20)\.[1-9]\d?$/.test(id)) return false;
  const [chapter, section] = id.split('.').map(Number);
  return section <= counts[chapter-12];
}

export const newRecords = () => ({version:1, resume:'', studied:{}, checks:{}, draft:null, reports:[]});
const obj = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const line = (value, max=1500) => typeof value === 'string' && value.length <= max;
const nonempty = (value, max) => line(value,max) && !!value.trim();
const when = value => Number.isSafeInteger(value) && value >= 0;
export const validItemId = id => typeof id === 'string' && /^ap2-[\w.-]{2,80}$/.test(id);

function validStimulus(stimulus) {
  if (!obj(stimulus)) return false;
  if (stimulus.image !== undefined) {
    return /^assets\/ap2-blood\/field-\d{2}\.webp$/.test(stimulus.image) &&
      nonempty(stimulus.alt,3000) && nonempty(stimulus.credit,1500);
  }
  if (stimulus.svg !== undefined) {
    return nonempty(stimulus.svg,100000) && /^\s*<svg[\s>]/i.test(stimulus.svg) &&
      (stimulus.alt === undefined || line(stimulus.alt,3000));
  }
  const {columns, rows} = stimulus;
  return Array.isArray(columns) && columns.length > 0 && columns.every(c => nonempty(c)) &&
    Array.isArray(rows) && rows.length > 0 && rows.every(row =>
      Array.isArray(row) && row.length === columns.length && row.every(c => line(c) || Number.isFinite(c)));
}

function validItem(item) {
  if (!obj(item) || !validItemId(item.id) || !validSection(item.section) ||
      !nonempty(item.prompt) || !nonempty(item.why,3000)) return false;
  if (item.stimulus !== undefined && !validStimulus(item.stimulus)) return false;
  if (item.type === 'visual' && !item.stimulus) return false;
  if (item.type === 'term' || item.type === 'number') {
    if (!nonempty(item.expected,250) || item.choices !== undefined) return false;
    if (item.aliases !== undefined && !(Array.isArray(item.aliases) && item.aliases.every(s => nonempty(s,250)))) return false;
    if (item.unit !== undefined && !line(item.unit,80)) return false;
    return item.type === 'term' || Number.isFinite(Number(item.expected)) &&
      (item.tolerance === undefined || Number.isFinite(item.tolerance) && item.tolerance >= 0);
  }
  return ['choice','visual'].includes(item.type) && Array.isArray(item.choices) &&
    item.choices.length >= 2 && item.choices.length <= 10 && item.choices.every(c => nonempty(c)) &&
    Number.isInteger(item.answer) && item.answer >= 0 && item.answer < item.choices.length;
}

function validResponse(item, value) {
  if (!item || !line(value,500)) return false;
  return !item.choices || value === '' || item.choices.some((_, index) => String(index) === value);
}

function validGrade(item, response, grade) {
  if (!response?.trim()) return grade === 'blank';
  if (item.choices) return grade === (response === String(item.answer) ? 'correct' : 'incorrect');
  if (item.type === 'number') return grade === 'correct' || grade === 'incorrect';
  // A term's original adjudication is part of the saved attempt, even if spelling rules later change.
  return ['correct','incorrect','pending','spelling'].includes(grade);
}

function validWritingCases(cases) {
  if (!Array.isArray(cases) || cases.length > counts.length) return false;
  const chapters = new Set();
  return cases.every(entry => {
    if (!obj(entry) || !validSection(entry.section) || Number(entry.section.split('.')[0]) !== entry.chapter ||
        chapters.has(entry.chapter) || !nonempty(entry.prompt,3000) || !nonempty(entry.example,5000) ||
        !line(entry.answer,2500) || !Array.isArray(entry.rubric) || !entry.rubric.length ||
        !entry.rubric.every(criterion => nonempty(criterion,2000))) return false;
    if (entry.selfMarked!==undefined && !(Array.isArray(entry.selfMarked) && entry.selfMarked.length<=entry.rubric.length &&
        new Set(entry.selfMarked).size===entry.selfMarked.length &&
        entry.selfMarked.every(i=>Number.isInteger(i)&&i>=0&&i<entry.rubric.length))) return false;
    chapters.add(entry.chapter);
    return true;
  });
}

function validSession(session, submitted) {
  if (!obj(session) || !nonempty(session.id,100) || !/^[a-zA-Z0-9-]+$/.test(session.id) ||
      !nonempty(session.scope,100) || !nonempty(session.title,250) || !when(session.started) ||
      !Array.isArray(session.items) || !session.items.length || session.items.length > 400 ||
      !session.items.every(validItem) || !Number.isInteger(session.index) || session.index < 0 ||
      session.index >= session.items.length || !obj(session.responses)) return false;
  const items = new Map(session.items.map(item => [item.id,item]));
  if (items.size !== session.items.length || !Object.entries(session.responses).every(
    ([id,value]) => validResponse(items.get(id),value))) return false;
  if (session.writing !== undefined && !validWritingCases(session.writing)) return false;

  if (!submitted) return session.submitted === undefined && session.grades === undefined && session.ai === undefined;
  if (!when(session.submitted) || !obj(session.grades) || Object.keys(session.grades).length !== items.size ||
      !session.items.every(item => validGrade(item,session.responses[item.id],session.grades[item.id]))) return false;
  if (session.ai === undefined) return true;
  return obj(session.ai) && Object.entries(session.ai).every(([id,review]) => {
    const item = items.get(id);
    return item?.type === 'term' && !!session.responses[id]?.trim() &&
      reviewMatches(review,{id,answer:item.expected},session.responses[id]) &&
      review.strictCorrect === ['correct','spelling'].includes(session.grades[id]);
  });
}

function validResume(records) {
  const route = records.resume;
  if (!line(route,120)) return false;
  if (!route) return true;
  if (route === 'ap2-session') return !!records.draft;
  if (route.startsWith('ap2-report-')) return records.reports.some(report => route === 'ap2-report-' + report.id);
  if (/^ap2-(?:chapter|writing)-(1[2-9]|20)$/.test(route)) return true;
  const lesson = route.match(/^ap2-lesson-(\d+\.\d+)(?:\/(?:activity(?:\/[\w-]+)?|figures(?:\/[\w.-]+)?|check))?$/);
  return !!lesson && validSection(lesson[1]);
}

export function validAP2Records(records) {
  if (!obj(records) || records.version !== 1 || !obj(records.studied) || !obj(records.checks) ||
      !Array.isArray(records.reports) || !records.reports.every(report => validSession(report,true)) ||
      !(records.draft === null || validSession(records.draft,false))) return false;
  if(records.mockRuns!==undefined && !(obj(records.mockRuns)&&Object.entries(records.mockRuns).every(([id,r])=>r?.id===id&&validTermRun(r,'ap2'))))return false;
  if(records.recoveries!==undefined){
    if(!obj(records.recoveries))return false;
    const reportsById=new Map(records.reports.map(r=>[r.id,r]));
    if(!Object.entries(records.recoveries).every(([reportId,entries])=>{
      const report=reportsById.get(reportId);
      return report&&obj(entries)&&Object.entries(entries).every(([id,item])=>Object.hasOwn(report.grades,id)&&
        obj(item)&&Number.isSafeInteger(item.attempts)&&item.attempts>=1&&typeof item.first==='boolean'&&
        typeof item.passed==='boolean'&&(!item.first||item.passed));
    }))return false;
  }
  if (!Object.entries(records.studied).every(([id,date]) => validSection(id) && when(date))) return false;
  if(records.ecgStudy!==undefined&&!validECGWork(records.ecgStudy))return false;
  if(records.caseProgress!==undefined&&!(obj(records.caseProgress)&&Object.entries(records.caseProgress).every(([key,v])=>
    /^[a-z-]{2,60}$/.test(key)&&validCaseProgress(v))))return false;
  if(records.mechanismRecall!==undefined && !(obj(records.mechanismRecall) && Object.entries(records.mechanismRecall).every(([key,v])=>validMechanismRecord(key,v,'afterload'))))return false;
  if (records.guidedPredictions!==undefined && !(obj(records.guidedPredictions) && Object.entries(records.guidedPredictions).every(([key,entry])=>{
    const match=/^(\d+\.\d+)\/(\d{1,2})$/.exec(key);
    return match&&validSection(match[1])&&obj(entry)&&line(entry.draft,500)&&(entry.first===undefined||line(entry.first,500));
  }))) return false;
  if(records.afterload!==undefined&&!(obj(records.afterload)&&Object.entries(records.afterload).every(([trial,first])=>
    ['higher','lower'].includes(trial)&&['smaller','same','larger'].includes(first))))return false;
  if(records.endocrineTrials!==undefined&&!(obj(records.endocrineTrials)&&Object.entries(records.endocrineTrials).every(([key,value])=>validEndocrineTrial(key,value))))return false;
  if(records.practicalDraft!==undefined&&!validPractical(records.practicalDraft,false))return false;
  if(records.practicalReports!==undefined&&(!Array.isArray(records.practicalReports)||!records.practicalReports.every(s=>validPractical(s,true))||
    new Set(records.practicalReports.map(s=>s.id)).size!==records.practicalReports.length||records.practicalReports.some(s=>s.id===records.practicalDraft?.id)))return false;
  if (records.writing !== undefined && !(obj(records.writing) && Object.entries(records.writing).every(
    ([chapter,entry]) => /^(1[2-9]|20)$/.test(chapter) && obj(entry) && line(entry.answer,2500) &&
      typeof entry.compared === 'boolean'))) return false;
  if (!Object.entries(records.checks).every(([id,check]) => obj(check) && validSection(check.section) &&
      validItemId(id) && /^ap2-(\d+\.\d+)-q[1-9]\d*$/.exec(id)?.[1] === check.section &&
      when(check.at) && typeof check.correct === 'boolean' && (check.first===undefined||typeof check.first==='boolean'))) return false;
  const sessionIds = new Set(records.reports.map(report => report.id));
  return sessionIds.size === records.reports.length && !sessionIds.has(records.draft?.id) && validResume(records);
}

export function createRecordsStore(storage,onProblem) {
  let memory = newRecords();
  let volatile = false;
  function read() {
    if (volatile) return memory;
    try {
      const raw=storage.getItem(AP2_KEY);
      if (raw === null) return (memory=newRecords());
      const value = JSON.parse(raw);
      if (!validAP2Records(value)) throw new Error('These A&P II records could not be read.');
      return (memory=value);
    } catch {
      volatile=true; onProblem?.('Existing A&P II storage could not be read. This tab will keep new work in memory.'); return memory;
    }
  }
  function update(change) {
    const value=structuredClone(read());
    change(value);
    if (!validAP2Records(value)) throw new Error('The A&P II record was invalid.');
    memory=value;
    if (!volatile) {
      try { storage.setItem(AP2_KEY, JSON.stringify(value)); }
      catch { volatile=true; onProblem?.('Browser storage is unavailable. Keep this tab open to retain your work.'); }
    }
    return value;
  }
  return {read,update, get volatile(){return volatile;}};
}
