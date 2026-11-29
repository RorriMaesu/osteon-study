import {AP2_KEY,validAP2Records} from './ap2-records.js';
import {mergeEndocrineTrials} from './ap2-feedback-reasoning.js';
import {springPrefix,shouldRestoreCourseRecord,springRecordToRestore} from './ap3-records.js';
import {validatedBackup as validateSpring} from './ap3-backup.js';
import {showLegacyStudyImport} from './legacy-study.js';
import {MOCK_EXAM3_STORAGE_KEY,validMockState} from './mock-exam3-store.js';
import {MOCK_EXAM4_STORAGE_KEY,validMockExam4State} from './mock-exam4-store.js';
import {PROFESSOR_MUSCLE_KEY,validProfessorState} from './professor-muscle-store.js';
import {EXPOSURE_KEY,validExposure} from './exam-exposure.js';
import {LESSON_WORK_KEY,validLessonWork} from './lesson-flow.js';
import {evidencePrefix,validFoundationRecord} from './foundation-evidence.js';
import {KNEE_PREDICTION_KEY,validKneeSession} from './motion-knee-prediction.js';
import {MICROSCOPE_KEY,validMicroscopeSession} from './foundation-microscope.js';
import {STORAGE_KEY,blankProgress,validProgress} from './storage.js';
import {validSession} from './exam-core.js';
import {questions} from './learning-data.js';
import {LAB_TEST_KEY,validLabRun} from './lab-list.js';
import {sanitizeConversation} from './tutor-state.js';

const EXAMS='osteon-exams-v1';
const CHAT='osteon-tutor-chat-v1';
const preferences=['osteon-local-ai-v2','osteon-answer-review-v1','osteon-bone-colors','osteon-atlas-landmarks','osteon-study-plan-v1','osteon-practice-options-v1'];
const read=(storage,key,fallback=null)=>{const raw=storage.getItem(key);if(raw===null)return fallback;try{return JSON.parse(raw);}catch{return raw;}};
const safeTree=(value,depth=0)=>depth<35&&(value===null||typeof value==='boolean'||typeof value==='string'&&value.length<=100000||typeof value==='number'&&Number.isFinite(value)||Array.isArray(value)&&value.length<=50000&&value.every(v=>safeTree(v,depth+1))||typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length<=50000&&Object.entries(value).every(([k,v])=>!['__proto__','constructor','prototype'].includes(k)&&safeTree(v,depth+1)));
function validExams(x){return x===null||!!x&&Array.isArray(x.history)&&x.history.length<=20&&x.history.every(s=>validSession(s,questions)&&s.status==='submitted')&&(!x.active||validSession(x.active,questions)&&x.active.status==='active')&&(x.archives===undefined||Array.isArray(x.archives)&&x.archives.length<=20&&safeTree(x.archives));}
function validLab(x){return x===null||!!x&&(!x.current||validLabRun(x.current))&&Array.isArray(x.history)&&x.history.length<=8&&x.history.every(validLabRun);}
export function createStudyBackup(storage,{includeChat=false,includeSettings=false,ap2Records,now=Date.now()}={}){
 const backup={kind:'osteon-full-backup',schema:1,createdAt:now,progress:read(storage,STORAGE_KEY,blankProgress()),exams:read(storage,EXAMS),labTest:read(storage,LAB_TEST_KEY),lessonWork:read(storage,LESSON_WORK_KEY),questionExposure:read(storage,EXPOSURE_KEY),mockExam3:read(storage,MOCK_EXAM3_STORAGE_KEY),mockExam4:read(storage,MOCK_EXAM4_STORAGE_KEY),professorMuscles:read(storage,PROFESSOR_MUSCLE_KEY)};
 if(storage.getItem(KNEE_PREDICTION_KEY)!==null)backup.kneePrediction=read(storage,KNEE_PREDICTION_KEY);
 if(storage.getItem(MICROSCOPE_KEY)!==null)backup.microscope=read(storage,MICROSCOPE_KEY);
 if(ap2Records!==undefined)backup.ap2=ap2Records;
 else if(storage.getItem(AP2_KEY)!==null)backup.ap2=read(storage,AP2_KEY);
 const springRecords={},foundationRecords={};
 for(let i=0;i<storage.length;i++){
   const key=storage.key(i);
   if(key?.startsWith(springPrefix))springRecords[key.slice(springPrefix.length)]=read(storage,key);
   if(key?.startsWith(evidencePrefix))foundationRecords[key.slice(evidencePrefix.length)]=read(storage,key);
 }
 if(Object.keys(springRecords).length)backup.ap3={course:'ap3',version:1,records:springRecords};
 if(Object.keys(foundationRecords).length)backup.foundationEvidence=foundationRecords;
 if(includeChat)backup.chat={messages:read(storage,CHAT,[]),draft:storage.getItem('osteon-tutor-draft-v1')||''};
 if(includeSettings)backup.settings=Object.fromEntries(preferences.filter(k=>storage.getItem(k)!==null).map(k=>[k,storage.getItem(k)]));
 validateStudyBackup(backup);return backup;
}
export function validateStudyBackup(x){
 if(x?.kind!=='osteon-full-backup'&&validProgress(x))return {legacy:true,attempts:x.attempts.length,examReports:0,hasExamDraft:false,hasLabDraft:false,chat:false,settings:false};
 if(!x||x.kind!=='osteon-full-backup'||x.schema!==1||!Number.isFinite(x.createdAt)||!safeTree(x)||!validProgress(x.progress)||!validExams(x.exams)||!validLab(x.labTest)||(x.lessonWork!==undefined&&!validLessonWork(x.lessonWork))||(x.questionExposure!==undefined&&!validExposure(x.questionExposure)))throw new Error('This is not a valid complete Osteon backup. Nothing was changed.');
 if(x.ap2!==undefined&&!validAP2Records(x.ap2))throw new Error('The A&P II course backup is invalid.');
 if(x.ap3!==undefined)validateSpring(x.ap3);
 if(x.kneePrediction!==undefined&&!validKneeSession(x.kneePrediction))throw new Error('The squat prediction backup is invalid.');
 if(x.microscope!==undefined&&!validMicroscopeSession(x.microscope))throw new Error('The microscope practice backup is invalid.');
 if(x.foundationEvidence!==undefined&&(!x.foundationEvidence||Array.isArray(x.foundationEvidence)||typeof x.foundationEvidence!=='object'||!Object.entries(x.foundationEvidence).every(([k,v])=>validFoundationRecord(k,v))))throw new Error('The anatomy evidence practice backup is invalid.');
 if(x.mockExam3!==undefined&&x.mockExam3!==null&&!validMockState(x.mockExam3))throw new Error('The Exam 3 mock backup is invalid. Nothing was changed.');
 if(x.mockExam4!==undefined&&x.mockExam4!==null&&!validMockExam4State(x.mockExam4))throw new Error('The Exam 4 mock backup is invalid.');
 if(x.professorMuscles!==undefined&&x.professorMuscles!==null&&!validProfessorState(x.professorMuscles))throw new Error('The professor’s muscle review backup is invalid. Nothing was changed.');
 if(x.chat!==undefined&&(!x.chat||!Array.isArray(x.chat.messages)||x.chat.messages.length>30||x.chat.messages.some(m=>!m||typeof m.content!=='string'||!['user','assistant'].includes(m.role))||typeof x.chat.draft!=='string'||x.chat.draft.length>1500))throw new Error('The optional chat backup is invalid.');
 if(x.settings!==undefined&&(!x.settings||Array.isArray(x.settings)||Object.entries(x.settings).some(([k,v])=>!preferences.includes(k)||typeof v!=='string'||v.length>10000)))throw new Error('The optional settings backup is invalid.');
 // Local connection preferences must never import a remote or arbitrary endpoint.
 if(x.settings?.['osteon-local-ai-v2']){const p=JSON.parse(x.settings['osteon-local-ai-v2']);if(p.endpoint&&!['http://localhost:11434','http://127.0.0.1:11434'].includes(p.endpoint))throw new Error('The backup contains an unsupported AI connection.');}
 return {legacy:false,mockReports:x.mockExam3?.history.length||0,hasMockDraft:!!x.mockExam3?.active,exam4Reports:x.mockExam4?.history.length||0,hasExam4Draft:!!(x.mockExam4?.active||x.mockExam4?.quizShowDraft),hasProfessorReview:!!x.professorMuscles,attempts:x.progress.attempts.length,examReports:x.exams?.history?.length||0,hasExamDraft:!!x.exams?.active,hasLabDraft:!!x.labTest?.current,chat:x.chat!==undefined,settings:x.settings!==undefined};
}
export function restoreStudyBackup(storage,x){
 const preview=validateStudyBackup(x),writes=preview.legacy?[[STORAGE_KEY,JSON.stringify(x)]]:[[STORAGE_KEY,JSON.stringify(x.progress)],[EXAMS,x.exams===null?null:JSON.stringify(x.exams)],[LAB_TEST_KEY,x.labTest===null?null:JSON.stringify(x.labTest)]];
 if(!preview.legacy&&x.ap2!==undefined){
   const current=read(storage,AP2_KEY),mocks={...(validAP2Records(current)?current.mockRuns:{})};
   for(const [id,run] of Object.entries(x.ap2.mockRuns||{})){
     if(shouldRestoreCourseRecord('mock:'+id,mocks[id],run))mocks[id]=run;
   }
   const winter={...x.ap2};
   if(validAP2Records(current)){
     if(current.ecgStudy&&!winter.ecgStudy)winter.ecgStudy=current.ecgStudy;
     if(current.caseProgress)winter.caseProgress={...current.caseProgress,...winter.caseProgress};
   }
   if(validAP2Records(current)&&current.endocrineTrials)winter.endocrineTrials=mergeEndocrineTrials(current.endocrineTrials,x.ap2.endocrineTrials);
   if(Object.keys(mocks).length)winter.mockRuns=mocks;
   if(validAP2Records(current)&&current.mechanismRecall){
     const recall={...current.mechanismRecall};
     for(const [key,value] of Object.entries(x.ap2.mechanismRecall||{})){
       if(!recall[key]||value.at<recall[key].at)recall[key]=value;
     }
     winter.mechanismRecall=recall;
   }
   writes.push([AP2_KEY,JSON.stringify(winter)]);
 }
 for(const [field,key,validate] of [['kneePrediction',KNEE_PREDICTION_KEY,validKneeSession],['microscope',MICROSCOPE_KEY,validMicroscopeSession]]){
   const incoming=x[field];
   if(preview.legacy||!incoming)continue;
   const current=read(storage,key);
   let merged=incoming;
   if(validate(current)){
     const records={...current.records};
     for(const [id,row] of Object.entries(incoming.records)){
       const old=records[id];
       records[id]=old?.first&&!row.first?old:{...row,first:old?.first??row.first};
     }
     merged={...incoming,records};
     if(field==='microscope')merged.last={...current.last,...incoming.last};
   }
   writes.push([key,JSON.stringify(merged)]);
 }
 if(!preview.legacy&&x.foundationEvidence)for(const [suffix,value] of Object.entries(x.foundationEvidence)){
   const key=evidencePrefix+suffix,current=read(storage,key);
   let record=value;
   if(validFoundationRecord(suffix,current)&&typeof current==='object'){
     const latest=(current.updatedAt||0)>(value.updatedAt||0)?current:value;
     const earliest=[current.first,value.first].filter(Boolean).sort((a,b)=>a.at-b.at)[0]||null;
     record={...latest,first:earliest};
   }
   writes.push([key,JSON.stringify(record)]);
 }
 if(!preview.legacy&&x.ap3)for(const [key,value] of validateSpring(x.ap3)){
   const storageKey=springPrefix+key;
   const merged=springRecordToRestore(key,read(storage,storageKey),value);
   if(merged)writes.push([storageKey,JSON.stringify(merged)]);
 }
 if(!preview.legacy&&x.mockExam3!==undefined)writes.push([MOCK_EXAM3_STORAGE_KEY,x.mockExam3===null?null:JSON.stringify(x.mockExam3)]);
 if(!preview.legacy&&x.mockExam4!==undefined)writes.push([MOCK_EXAM4_STORAGE_KEY,x.mockExam4===null?null:JSON.stringify(x.mockExam4)]);
 if(!preview.legacy&&x.professorMuscles!==undefined)writes.push([PROFESSOR_MUSCLE_KEY,x.professorMuscles===null?null:JSON.stringify(x.professorMuscles)]);
 if(!preview.legacy&&x.chat)writes.push([CHAT,JSON.stringify(sanitizeConversation(x.chat.messages))],['osteon-tutor-draft-v1',x.chat.draft]);
 if(!preview.legacy&&x.settings)for(const [key,value]of Object.entries(x.settings))writes.push([key,value]);
 if(!preview.legacy&&x.lessonWork!==undefined)writes.push([LESSON_WORK_KEY,x.lessonWork===null?null:JSON.stringify(x.lessonWork)]);
 if(!preview.legacy&&x.questionExposure!==undefined)writes.push([EXPOSURE_KEY,x.questionExposure===null?null:JSON.stringify(x.questionExposure)]);
 const before=writes.map(([k])=>[k,storage.getItem(k)]);
 try{for(const [k,v]of writes)v===null?storage.removeItem(k):storage.setItem(k,v);}
 catch(err){for(const [k,v]of before)try{v===null?storage.removeItem(k):storage.setItem(k,v);}catch{}throw new Error('The browser could not restore this backup. Keep this page open and free storage before retrying.');}
 return preview;
}

export function bindStudyBackups(root,{dialog,toast,escape:e,getAP2Records}){
 const button=root.querySelector('#export-data,[data-export-study]'),input=root.querySelector('#import-data,[data-import-study]');if(!button||!input)return;
 button.textContent='Back up all study work';
 const legacy=Object.assign(document.createElement('button'),{type:'button',textContent:'Import earlier study progress'});
 if(!root.querySelector('[data-export-study]'))button.after(legacy);
 legacy.onclick=()=>{try{showLegacyStudyImport({dialog,escape:e});}catch(err){root.querySelector('#import-status,[data-backup-status]').textContent=err.message;}};
 button.before(Object.assign(document.createElement('p'),{className:'tiny',textContent:'Includes all three courses, mock exam drafts and results, saved rubric reviews, study notes, and lab practice. Chat and preferences are optional.'}));
 button.onclick=()=>{
  dialog('<h2>Back up your study work</h2><p>Includes progress, exam drafts, reports and study notes from all three courses. Keep this file before changing devices or clearing browser data.</p><label class="check-line"><input type="checkbox" id="backup-chat"> Include tutor conversation and draft</label><label class="check-line"><input type="checkbox" id="backup-settings"> Include AI and study preferences</label><button class="primary" id="backup-download">Download complete backup</button><p id="backup-error" role="status"></p>');
  document.querySelector('#backup-download').onclick=()=>{try{const data=createStudyBackup(localStorage,{ap2Records:getAP2Records?.(),includeChat:document.querySelector('#backup-chat').checked,includeSettings:document.querySelector('#backup-settings').checked}),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='osteon-complete-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);document.querySelector('#info-dialog').close();toast('Complete study backup downloaded.');}catch(err){document.querySelector('#backup-error').textContent=err.message;}};
 };
 input.onchange=async ev=>{const file=ev.target.files[0];if(!file)return;try{if(file.size>15e6)throw new Error('Choose a backup smaller than 15 MB.');const data=JSON.parse(await file.text()),p=validateStudyBackup(data);dialog(`<h2>Review the backup</h2><p>${p.legacy?'Earlier progress-only backup: exam drafts and reports on this device will stay as they are.':'This replaces study progress, chapter-exam records and bone-list test records on this device. Winter and spring mock attempts are merged with your saved attempts.'}</p><ul><li>${data.ap2 ? data.ap2.reports.length+' A&P II exam reports, lesson progress, and any saved draft':'Existing A&P II records on this device will be kept'}</li><li>${p.attempts} recorded attempts</li><li>${p.examReports} chapter-exam reports</li><li>${p.mockReports||0} Exam 3 mock reports; saved mock: ${p.hasMockDraft?'included':'none'}</li><li>${p.exam4Reports||0} Exam 4 reports; saved draft: ${p.hasExam4Draft?'included':'none'}</li><li>Professor’s muscle review: ${p.hasProfessorReview?'included':'none'}</li><li>Chapter-exam draft: ${p.hasExamDraft?'included':'none'}</li><li>Bone-list test: ${p.hasLabDraft?'included':'none'}</li><li>Tutor conversation: ${p.chat?'included':'unchanged'}</li><li>Preferences: ${p.settings?'included':'unchanged'}</li></ul><p>Download a backup of this device first if you want to keep both records. Restoring reloads the app.</p><button class="primary" id="backup-restore">Restore and reload</button><p id="backup-error" role="status"></p>`);document.querySelector('#backup-restore').onclick=()=>{try{restoreStudyBackup(localStorage,data);location.reload();}catch(err){document.querySelector('#backup-error').textContent=err.message;}};}catch(err){root.querySelector('#import-status,[data-backup-status]').textContent=err.message;}input.value='';};
}
