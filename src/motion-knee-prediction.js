import {setDiagramLearningContext} from './learning-context.js';

export const KNEE_PREDICTION_KEY = 'osteon-knee-predictions-v1';
const threeDays=3*24*60*60*1000;
const validTime=at=>Number.isSafeInteger(at)&&at>=0&&at<=8e15;
const fields = [
  {id:'movement', label:'Movement at the supporting knee', options:{flexion:'Flexion', extension:'Extension', steady:'No change in angle'}},
  {id:'group', label:'Principal group controlling the knee', options:{hamstrings:'Hamstrings', quadriceps:'Quadriceps', soleus:'Soleus'}},
  {id:'contraction', label:'Action of the single-joint muscles in that group', options:{shorten:'Shorten under tension', hold:'Hold length under tension', lengthen:'Lengthen under tension'}}
];
export const kneeCases = [
  {id:'descent', title:'Lower into a squat', start:0, end:3, angles:[0,60], phase:'The person slowly lowers their body weight with both feet planted.', direction:'down'},
  {id:'ascent', title:'Rise from a squat', start:4, end:7, angles:[60,0], phase:'The person rises from the bottom of a squat. Both feet stay planted.', direction:'up'},
  {id:'step', title:'Lower one heel from a step', angles:[5,45], phase:'The right foot bears the weight on a step while the left heel moves toward the lower floor. Judge the right knee before the left heel touches.', direction:'down'}
];
function keyFor(item) {
  const down = item.direction === 'down';
  return {movement:down?'flexion':'extension', group:'quadriceps', contraction:down?'lengthen':'shorten'};
}
export function scoreKneePrediction(item, answers) {
  if (!fields.every(field => Object.hasOwn(field.options, answers?.[field.id]))) return null;
  const key = keyFor(item);
  return Object.fromEntries(fields.map(field => [field.id, key[field.id] === answers[field.id]]));
}
function cleanAnswers(answers) {
  return Object.fromEntries(fields.filter(field => Object.hasOwn(field.options,answers?.[field.id])).map(field=>[field.id,answers[field.id]]));
}
export function validKneeSession(value) {
  if(!value||!kneeCases.some(item=>item.id===value.id)||!value.records||Array.isArray(value.records)||typeof value.records!=='object')return false;
  return Object.keys(value.records).length===kneeCases.length&&kneeCases.every(item=>{
    const r=value.records[item.id];
    if(!r||!r.answers||Array.isArray(r.answers)||typeof r.answers!=='object'||Object.keys(r.answers).length!==Object.keys(cleanAnswers(r.answers)).length)return false;
    if(typeof r.helped!=='boolean'||typeof r.checked!=='boolean'||typeof r.note!=='string'||r.note.length>1200||![0,1,2].includes(r.field))return false;
    return (r.first===null||Boolean(r.first&&typeof r.first.helped==='boolean'&&(r.first.at===undefined||validTime(r.first.at))&&scoreKneePrediction(item,r.first.answers))) &&
      (!r.checked||Boolean(r.first&&scoreKneePrediction(item,r.answers)));
  });
}
export function readKneeSession(raw) {
  const candidate = raw && typeof raw === 'object' ? raw : {};
  const id = kneeCases.some(item => item.id === candidate.id) ? candidate.id : 'descent';
  const records = {};
  for (const item of kneeCases) {
    const saved = candidate.records?.[item.id] || {};
    const first = scoreKneePrediction(item,saved.first?.answers) ? {answers:cleanAnswers(saved.first.answers),helped:saved.first.helped===true} : null;
    if(first&&validTime(saved.first.at))first.at=saved.first.at;
    const answers = cleanAnswers(saved.answers);
    records[item.id] = {answers, first, field:[0,1,2].includes(saved.field)?saved.field:0, checked:Boolean(first && saved.checked && scoreKneePrediction(item,answers)), helped:saved.helped===true,
      note:typeof saved.note === 'string' ? saved.note.slice(0,1200) : ''};
  }
  return {id,records};
}
function initialState() {
  try { return readKneeSession(JSON.parse(localStorage.getItem(KNEE_PREDICTION_KEY))); }
  catch { return readKneeSession(); }
}
export function kneePracticeEvidence(state,now=Date.now()) {
  let helped=0,independent=0,review=0;
  const passed=(item,first)=>!first.helped&&Object.values(scoreKneePrediction(item,first.answers)||{}).filter(Boolean).length===fields.length;
  for(const item of kneeCases){
    const first=state.records[item.id].first;
    if(!first)continue;
    if(first.helped)helped++;else if(passed(item,first))independent++;else review++;
  }
  const initial=state.records.descent.first,transfer=state.records.step.first;
  const due=validTime(initial?.at)?initial.at+threeDays:null;
  const timed=due!==null&&validTime(transfer?.at);
  const later=Number(timed&&transfer.at>=due&&passed(kneeCases[2],transfer));
  let cue;
  if(transfer){
    if(later)cue='Step-down recalled independently at least three days after squat descent.';
    else if(!timed)cue='Step-down practiced. Both dated first checks are needed to establish delayed recall.';
    else if(transfer.at<due)cue='Step-down practiced early. Its first check counts as immediate practice.';
    else cue='Delayed step-down completed. Revisit the relationships that needed help or correction.';
  }else if(due===null)cue=initial?'Your saved squat attempt has no date. Step-down is available for practice.':'Complete squat descent to schedule a three-day step-down check. You can try it early.';
  else if(now>=due)cue='Your three-day step-down check is ready. Try it without a hint.';
  else cue='Step-down is available now. For a delayed check, return '+new Date(due).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' or later.';
  return {helped,independent,review,later,cue};
}
export function savedKneeEvidence(storage){
  try{
    const raw=JSON.parse(storage.getItem(KNEE_PREDICTION_KEY));
    if(!validKneeSession(raw))return null;
    return kneePracticeEvidence(readKneeSession(raw));
  }catch{return null;}
}
const evidenceHint = 'Compare the angle between thigh and shin in the two positions. Does the load need to be lifted, or does gravity need to be resisted?';
function explanation(item) {
  return item.direction === 'down'
    ? ['The supporting knee bends as the body lowers.','The quadriceps supply knee-extension torque to control the descent under gravity.','The vasti lengthen under tension during this eccentric action.']
    : ['The supporting knee straightens as the body rises.','The quadriceps supply knee-extension torque to raise the body against gravity.','The vasti shorten under tension during this concentric action.'];
}
function observation(item) {
  return 'Supporting-knee flexion changes from '+item.angles[0]+'° to '+item.angles[1]+'°. In this example 0° is straight.';
}
function noteFor(item,answers) {
  const names = fields.map(field => field.options[answers[field.id]]).join(', ');
  return 'I predicted '+names+'. I observed '+item.angles[0]+'° → '+item.angles[1]+'° as the body moved '+item.direction+'. Next time I’ll check ';
}

// Pose landmarks use two equal-length limb segments. The stance ankle stays
// fixed and its knee angle is identical to the angle shown in the text.
export function kneeFrameDrawing(item, highlight=false) {
  const step = item.id==='step';
  const figures = item.angles.map((angle,index)=>{
    const origin = index===0?45:245;
    const rad = Math.PI/180, ankle=[origin+35,163], shinAngle=angle*.36*rad, thighAngle=(angle-angle*.36)*rad;
    const knee=[ankle[0]+52*Math.sin(shinAngle),ankle[1]-52*Math.cos(shinAngle)];
    const hip=[knee[0]-52*Math.sin(thighAngle),knee[1]-52*Math.cos(thighAngle)];
    const shoulder=[hip[0]+angle*.18,hip[1]-38];
    const line = (points,stroke,width,dash='') => '<polyline points="'+points.map(point=>point.join(',')).join(' ')+'" fill="none" stroke="'+stroke+'" stroke-width="'+width+'" stroke-linecap="round" stroke-linejoin="round" '+(dash?'stroke-dasharray="'+dash+'"':'')+'/>';
    const floor = step ? '<path d="M'+(origin-6)+' 167h58v9h63" stroke="#749c9a" stroke-width="3" fill="none"/>' : '<path d="M'+(origin-18)+' 168h124" stroke="#749c9a" stroke-width="3"/>';
    const freeHeel=index?173:157;
    const otherLeg = step ? line([hip,[origin+62,hip[1]+49],[origin+61,freeHeel],[origin+76,freeHeel]],'#92aba8',5,'3 5') : '';
    return floor+otherLeg+line([shoulder,hip,knee,ankle,[ankle[0]+16,ankle[1]]],'#ecedda',9)
      +'<circle cx="'+shoulder[0]+'" cy="'+(shoulder[1]-12)+'" r="8" fill="#ecedda"/>'
      +'<circle cx="'+knee[0]+'" cy="'+knee[1]+'" r="5" fill="#1d393a" stroke="#c1e4cd" stroke-width="2"/>'
      +(highlight ? line([[hip[0]+5,hip[1]+9],[knee[0]+2,knee[1]-8]],item.direction==='down'?'#8ee2ff':'#ffb485',5):'')
      +'<text x="'+(origin+37)+'" y="212" fill="#e3eadf" text-anchor="middle" font-size="14">'+(index?'End':'Start')+' · '+angle+'°</text>';
  });
  return '<svg viewBox="0 0 410 222" role="img" aria-label="'+observation(item)+'">'+figures.join('')+'</svg>';
}

export function mountKneePrediction(panel,{onChange,onExit}) {
  let state=initialState();
  let storageAvailable=true;
  const compact=matchMedia('(max-width:720px) and (max-height:760px), (max-height:580px)');
  const current=()=>kneeCases.find(item=>item.id===state.id);
  const entry=()=>state.records[state.id];
  const save=()=>{
    try{
      const latest=initialState(),draft=entry();
      if(latest.records[state.id].first)draft.first=latest.records[state.id].first;
      latest.id=state.id;latest.records[state.id]=draft;
      localStorage.setItem(KNEE_PREDICTION_KEY,JSON.stringify(latest));
    }catch{storageAvailable=false;}
  };
  function switchCase(id){
    if(storageAvailable)state=initialState();
    state.id=id;save();paint('[data-knee-title]');
  }
  const ctx=()=>{
    const item=current(),record=entry();
    const predictions=fields.map(field=>field.options[record.answers[field.id]]).filter(Boolean);
    setDiagramLearningContext({id:'knee-prediction-'+item.id,title:item.title+' · knee prediction',reference:'10.4',
      state:{observation:item.phase,firstAngle:item.angles[0],lastAngle:item.angles[1],checked:record.checked},
      prediction:predictions.join(' / '),question:'Which joint movement, muscle group and contraction type explain the supporting knee under this load?',
      hint:evidenceHint,answer:record.checked?explanation(item).join(' '):'',
      facts:record.checked?explanation(item):[item.phase,'Ask the learner for one observable change between the two poses before giving any names.']});
  };
  function paint(focus='') {
    const item=current(),record=entry(), checked=record.checked;
    const score=checked?scoreKneePrediction(item,record.answers):null;
    const index=kneeCases.indexOf(item);
    const lines=explanation(item);
    const error=checked&&Object.values(score).includes(false);
    const visible=compact.matches?[fields[record.field]]:fields;
    const more=compact.matches&&record.field<fields.length-1;
    const progress=compact.matches?'Relationship '+(record.field+1)+' of '+fields.length:'';
    const previous=compact.matches&&record.field>0?'<button type="button" data-knee-back>Previous</button>':'';
    panel.innerHTML=`<div class="knee-heading"><h3 tabindex="-1" data-knee-title>${item.title}</h3><button type="button" data-knee-exit aria-label="Exit prediction and return to movement explorer">Exit prediction</button></div>
      <label class="knee-case">Case<select data-knee-case>${kneeCases.map((c,i)=>`<option value="${c.id}" ${c.id===item.id?'selected':''}>${i+1}. ${c.title}</option>`).join('')}</select></label>
      <p class="knee-prompt">${item.phase}</p>
      ${!checked?`<form data-knee-form>${visible.map(field=>`<label>${progress?progress+' · ':''}${field.label}<select required data-knee-choice="${field.id}"><option value="">Choose…</option>${Object.entries(field.options).map(([id,name])=>`<option value="${id}" ${record.answers[field.id]===id?'selected':''}>${name}</option>`).join('')}</select></label>`).join('')}
      <div class="knee-actions">${previous}<button class="knee-primary" type="submit">${more?'Continue':'Check prediction'}</button><button type="button" data-knee-hint ${record.helped?'hidden':''}>Hint</button><button type="button" data-knee-tutor>Ask tutor</button></div>${record.helped?`<p class="knee-hint" role="status">${evidenceHint}</p>`:''}</form>`
      :`<div class="knee-result" tabindex="-1" data-knee-feedback><strong>${Object.values(score).filter(Boolean).length} of 3 relationships identified</strong><ul>${visible.map(field=>`<li><b>${score[field.id]?'✓':'Revisit'} · ${field.options[record.answers[field.id]]}.</b> ${lines[fields.indexOf(field)]}</li>`).join('')}</ul>${compact.matches?`<div class="knee-actions">${previous}<span>${progress}</span>${more?'<button type="button" data-knee-forward>Next explanation</button>':''}</div>`:''}</div>
       <p class="knee-key">The colored anterior thigh marks the vasti. Other muscles can also contribute. Roles are modeled for this load.</p>
       ${error||record.note?`<details><summary>My study note</summary><textarea aria-label="My editable study note" data-knee-note maxlength="1200"></textarea></details>`:''}
       <div class="knee-actions">${index<kneeCases.length-1?'<button type="button" class="knee-primary" data-knee-next>Next case →</button>':'<button type="button" class="knee-primary" data-knee-exit>Back to movement explorer</button>'}<button type="button" data-knee-retry>Try again</button></div>`}
      <small>${!storageAvailable?'Progress is available for this visit.':record.first?'First check saved · '+(record.first.helped?'with assistance':'independent'):'Selections saved on this device.'}</small>
      ${item.id==='step'||checked?'<small data-knee-transfer>'+kneePracticeEvidence(state).cue+'</small>':''}`;
    if(record.note) {const note=panel.querySelector('[data-knee-note]');if(note)note.value=record.note;}
    if(focus)panel.querySelector(focus)?.focus({preventScroll:true});
    ctx(); onChange();
  }
  panel.addEventListener('change',event=>{
    const target=event.target;
    if(target.hasAttribute('data-knee-case'))switchCase(target.value);
    if(target.hasAttribute('data-knee-choice')) {
      if(target.value)entry().answers[target.dataset.kneeChoice]=target.value;
      else delete entry().answers[target.dataset.kneeChoice];
      save();ctx();
    }
  });
  panel.addEventListener('input',event=>{
    if(event.target.hasAttribute('data-knee-note')) {entry().note=event.target.value;save();}
  });
  panel.addEventListener('submit',event=>{
    if(!event.target.matches('[data-knee-form]'))return;
    event.preventDefault();const record=entry(), score=scoreKneePrediction(current(),record.answers);
    if(compact.matches&&record.field<fields.length-1){record.field++;save();paint('[data-knee-choice]');return;}
    if(compact.matches&&!score){record.field=fields.findIndex(field=>!record.answers[field.id]);save();paint('[data-knee-choice]');return;}
    if(!score)return;
    if(!record.first)record.first={answers:{...record.answers},helped:record.helped,at:Date.now()};
    if(Object.values(score).includes(false)&&!record.note)record.note=noteFor(current(),record.answers);
    record.checked=true;record.field=0;save();paint('[data-knee-feedback]');
  });
  panel.addEventListener('click',event=>{
    const b=event.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-knee-exit'))onExit();
    if(b.hasAttribute('data-knee-back')||b.hasAttribute('data-knee-forward')){entry().field+=b.hasAttribute('data-knee-back')?-1:1;save();paint(entry().checked?'[data-knee-feedback]':'[data-knee-choice]');}
    if(b.hasAttribute('data-knee-next'))switchCase(kneeCases[kneeCases.indexOf(current())+1].id);
    if(b.hasAttribute('data-knee-hint')||b.hasAttribute('data-knee-tutor')){
      entry().helped=true;save();paint('[data-knee-tutor]');
      if(b.hasAttribute('data-knee-tutor'))document.querySelector('#tutor-launch')?.click();
    }
    if(b.hasAttribute('data-knee-retry')){
      const record=entry();record.answers={};record.checked=false;record.helped=true;record.field=0;save();paint('[data-knee-choice]');
    }
  });
  compact.addEventListener('change',()=>{if(!panel.hidden)paint();});
  return {current,entry,open(){if(storageAvailable)state=initialState();paint('[data-knee-title]');},resumable(){return Object.values(state.records).some(r=>r.first||r.helped||Object.keys(r.answers).length);}};
}

