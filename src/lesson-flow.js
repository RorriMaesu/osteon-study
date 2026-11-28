import {isLessonId} from './chapters.js';
import {textbookGallery} from './textbook-figures.js';
import {lessonComparisonFigure} from './lesson-comparison-figures.js';
import {validMuscleStudyState} from './muscle-study-state.js';
export const lessonSteps=['Orient','Understand','Explore','Retrieve','Apply'];
export const LESSON_WORK_KEY='osteon-lesson-work-v1';
const blank=()=>({step:0,section:0,explore:'activity',figure:0,retrieval:'',application:''});
export function validLessonWork(data){return data===null||!!data&&!Array.isArray(data)&&Object.entries(data).length<=100&&Object.entries(data).every(([id,v])=>isLessonId(id)&&v&&Number.isInteger(v.step)&&v.step>=0&&v.step<5&&Number.isInteger(v.section)&&v.section>=0&&v.section<=20&&Number.isInteger(v.figure)&&v.figure>=0&&v.figure<=99&&(v.updatedAt===undefined||Number.isFinite(v.updatedAt)&&v.updatedAt>=0)&&['activity','figure'].includes(v.explore)&&['retrieval','application'].every(k=>typeof v[k]==='string'&&v[k].length<=3000)&&validMuscleStudyState(v));}
export function readLessonWork(storage,id){try{const data=JSON.parse(storage.getItem(LESSON_WORK_KEY));return validLessonWork(data)?{...blank(),...data?.[id]}:blank();}catch{return blank();}}
export function saveLessonWork(storage,id,work){let data={};try{const old=JSON.parse(storage.getItem(LESSON_WORK_KEY));if(validLessonWork(old))data=old||{};}catch{}data[id]={...work,updatedAt:Date.now()};if(!validLessonWork(data))throw Error('Invalid lesson workspace.');storage.setItem(LESSON_WORK_KEY,JSON.stringify(data));}
export function estimatedMinutes(lesson){return Math.max(5,Math.ceil(lesson.sections.map(x=>x[1]).join(' ').split(/\s+/).length/160)+4);}
export function lessonDirection(lesson,work,direction){
 const lastTopic=lesson.sections.length-1;
 if(work.step===1&&((direction===1&&work.section<lastTopic)||(direction===-1&&work.section>0)))return {step:1,section:work.section+direction};
 const step=Math.max(0,Math.min(lessonSteps.length-1,work.step+direction));
 return {step,section:step===1?(direction===1?0:lastTopic):work.section};
}
export function renderLessonStep(lesson,work,links,e){
 const source='';
 if(work.step===0)return `<div class="eyebrow">GUIDED OVERVIEW · ABOUT ${estimatedMinutes(lesson)} MINUTES</div><h2>What do you already know?</h2><p class="flow-question">${e(lesson.recall[0])}</p><p>Try an answer from memory. You will build the explanation, explore its anatomy and check your recall.</p><div class="flow-goal"><b>Your goal</b><p>${e(lesson.objective)}</p></div>${source}`;
 if(work.step===1){work.section=Math.min(work.section,lesson.sections.length-1);return `<p class="flow-topic-progress">Topic ${work.section+1} of ${lesson.sections.length}</p><nav class="flow-topics" aria-label="Lesson explanation topics">${lesson.sections.map(([name],i)=>`<button data-flow-topic="${i}" aria-pressed="${work.section===i}">${e(name)}</button>`).join('')}</nav><h2>${e(lesson.sections[work.section][0])}</h2><p class="flow-explanation">${e(lesson.sections[work.section][1])}</p><div class="flow-distinction"><b>Keep this distinction clear</b><p><strong>${e(lesson.compare[work.section%lesson.compare.length][0])}</strong> · ${e(lesson.compare[work.section%lesson.compare.length][1])}</p></div>${source}`;}
 if(work.step===2){
  work.figure=Math.min(work.figure,Math.max(0,links.figures.length-1));
  const bridge=lesson.id==='10.4'?'Locate an elbow flexor · §11.5':['11.1','11.5'].includes(lesson.id)?'Try lift, hold and lower · §10.4':'';
  const comparison=links.figures.length?'':lessonComparisonFigure(lesson.id);
  const figureButton=links.figures.length||comparison?`<button data-flow-explore="figure" aria-pressed="${work.explore==='figure'}">${comparison?'Study diagram':'OpenStax figures'}</button>`:'';
  return `<div class="control-row lesson-explore-tools"><button data-flow-explore="activity" aria-pressed="${work.explore==='activity'}">Interactive lab</button>${figureButton}${links.region?'<button id="lesson-atlas">Related 3D anatomy</button>':''}${bridge?`<button type="button" data-muscle-bridge>${bridge}</button>`:''}</div>${work.explore==='activity'||!figureButton?'<div id="lesson-activity" class="activity"></div>':comparison||textbookGallery(links.figures,work.figure,e)}`;
 }
 const apply=work.step===4,key=apply?'application':'retrieval',prompt=apply?lesson.application:lesson.recall;
 return `<div class="eyebrow">${apply?'TRANSFER THE IDEA':'CLOSED-BOOK RETRIEVAL'} · PERSONAL WORKSPACE</div><h2>${apply?'Explain it in a new situation.':'Retrieve before you reveal.'}</h2><p class="flow-question">${e(prompt[0])}</p><label for="lesson-reasoning">Your reasoning · saved on this device</label><textarea id="lesson-reasoning" data-flow-draft="${key}" maxlength="3000" rows="3" placeholder="Try your explanation before revealing the model…">${e(work[key])}</textarea>${/^(10|11)\./.test(lesson.id)?'<div class="control-row lesson-reflection-actions"><button type="button" data-draft-tutor>Ask the tutor about my reasoning</button></div>':''}<details class="flow-model-answer"><summary>Compare with a model explanation</summary><p>${e(prompt[1])}</p><p class="tiny">Check your named structures, their relationships, and the reason one step follows another. This reflection is not an independently graded answer.</p></details><p class="tiny">A worked example becomes a useful test when you close it and reconstruct the explanation later.</p>${source}`;
}
