import {foundationCases} from './foundations-cases.js';
import {foundationExperiments} from './foundations-experiments.js';
import {mountSystemPractical} from './foundations-system-practical.js';
import {foundationEvidence} from './foundation-evidence-data.js';
import {mountFoundationEvidence} from './foundation-evidence.js';
import {getLearningContext,setLearningContext} from './learning-context.js';

function renderCases(root,items,e){
 let index=0;
 function draw(){
  const {prompt,choices,visual}=items[index];
  const shift=(index+1)%choices.length;
  const ordered=choices.slice(shift).concat(choices.slice(0,shift));
  root.innerHTML=`<div class="eyebrow">APPLY THE CONCEPT · CASE ${index+1} OF ${items.length}</div><h3 tabindex="-1">${e(prompt)}</h3>${visual?.html||''}<div class="foundation-case-choices" role="group" aria-label="Choose your prediction">${ordered.map(([answer],i)=>`<button type="button" data-case-answer="${i}" aria-pressed="false">${e(answer)}</button>`).join('')}</div><p class="foundation-case-feedback" role="status">Choose an answer to see why it fits or where the reasoning changes.</p><div class="control-row"><button type="button" data-case-next>${index===items.length-1?'Start cases again':'Next case →'}</button></div>`;
  const buttons=[...root.querySelectorAll('[data-case-answer]')];
  const feedback=root.querySelector('[role="status"]');
  buttons.forEach((button,i)=>button.onclick=()=>{
   const [answer,why]=ordered[i],correct=answer===choices[0][0];
   buttons.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
   feedback.textContent=`${correct?'Correct.':'Try again.'} ${why}`;
   feedback.dataset.result=correct?'correct':'retry';
  });
  root.querySelector('[data-case-next]').onclick=()=>{index=(index+1)%items.length;draw();root.querySelector('h3').focus({preventScroll:true});};
 }
 draw();
}

export function mountFoundationChallenges(root,section,e,renderStudy,openEvidence=false){
 const cases=foundationCases[section],experiment=foundationExperiments[section],evidence=foundationEvidence[section];
 if(!cases&&!experiment&&!evidence)return false;
 const modes=[['study','Study views',renderStudy],...(experiment?[['experiment',experiment.label,experiment.mount]]:[]),...(section==='1.2'?[['systems','11-system practical',panel=>mountSystemPractical(panel,e)]]:[]),...(cases?[['cases','Apply it',panel=>renderCases(panel,cases,e)]]:[])];
 if(evidence)modes.splice(1,0,['evidence',evidence.label,panel=>mountFoundationEvidence(panel,section)]);
 root.innerHTML=`<div class="foundation-challenge-toolbar"><nav class="control-row foundation-challenge-tabs" aria-label="Ways to explore this lesson">${modes.map(([key,name])=>`<button type="button" data-foundation-challenge="${key}" aria-pressed="false">${name}</button>`).join('')}</nav><div class="foundation-study-subnav" hidden></div></div><div class="foundation-challenge-panel"></div>`;
 const container=root.lastElementChild;
 const studySubnav=root.querySelector('.foundation-study-subnav');
 const buttons=[...root.querySelectorAll('[data-foundation-challenge]')];
 const panels=new Map();
 const contexts=new Map(),lessonContext=getLearningContext();
 let current;
 function open(key){
  if(current)contexts.set(current,getLearningContext());
  if(current!==key)setLearningContext(contexts.get(key)||lessonContext);
  current=key;
  buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.foundationChallenge===key)));
  if(!panels.has(key)){
   const panel=document.createElement('div');
   panel.className=key==='experiment'?'foundation-experiment':key==='cases'?'foundation-case':'';
   panels.set(key,panel);
   container.replaceChildren(panel);
   modes.find(mode=>mode[0]===key)[2](panel);
   const subnav=key==='study'&&panel.querySelector('.section-diagram-nav');
   if(subnav)studySubnav.append(subnav);
  }else if(container.firstElementChild!==panels.get(key))container.replaceChildren(panels.get(key));
  studySubnav.hidden=key!=='study'||!studySubnav.firstElementChild;
 }
 buttons.forEach(button=>button.onclick=()=>{
  const key=button.dataset.foundationChallenge;
  try{sessionStorage.setItem('osteon-foundation-tab:'+section,key);}catch{}
  open(key);
 });
 let previous;
 try{previous=sessionStorage.getItem('osteon-foundation-tab:'+section);}catch{}
 open(openEvidence&&evidence?'evidence':modes.some(mode=>mode[0]===previous)?previous:'study');
 return true;
}
