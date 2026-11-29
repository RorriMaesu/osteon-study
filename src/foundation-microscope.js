import {setDiagramLearningContext} from './learning-context.js';

export const MICROSCOPE_KEY='osteon-microscope-predictions-v1';
const cues={
 s1:'Parallel, unbranched bands with nuclei near the edges',
 s2:'Packed elongated cells with central nuclei and no visible cross-bands',
 s3:'Branching banded fibers with central nuclei',
 s4:'Large pale spaces with a thin cell rim',
 s5:'Fine branching dark fibers around many small cells'
};
const fieldDescriptions={
 s1:'Across the field, long pink strands run in the same direction. Fine alternating dark and light lines cross the strands. Small dark profiles lie toward the margins.',
 s2:'The pink strands are closely packed. Several contain a narrow dark oval along their length. Repeating cross-bands are absent.',
 s3:'Dark and light bands cross the pink strands. Some strands divide, and some have a dark oval in their central portion.',
 s4:'Most of the field consists of pale compartments, each bounded by a narrow rim. The spaces are much larger than the occasional dark nuclear profiles.',
 s5:'Thin dark lines branch and reconnect throughout the field. Many small rounded cells occupy the gaps between lines.'
};
const groups={connective:['s4','s5'],muscle:['s1','s2','s3']};
const hint='Inspect more than one part of the field. Look for a repeated pattern in cell outlines, nuclei, fibers or bands.';
const empty=()=>({tissue:'',feature:'',helped:false,first:null,checked:false,revealed:false});
const validPick=value=>value===''||Object.hasOwn(cues,value);
const validFirst=f=>f===null||!!f&&Object.hasOwn(cues,f.tissue)&&Object.hasOwn(cues,f.feature)&&typeof f.helped==='boolean';
export function validMicroscopeSession(value){
 if(!value||!value.last||typeof value.last!=='object'||Array.isArray(value.last)||!value.records||typeof value.records!=='object'||Array.isArray(value.records))return false;
 return Object.entries(value.last).every(([module,id])=>Object.hasOwn(groups,module)&&groups[module].includes(id))&&
  Object.entries(value.records).every(([id,r])=>Object.hasOwn(cues,id)&&r&&validPick(r.tissue)&&validPick(r.feature)&&validFirst(r.first)&&
   ['checked','helped','revealed'].every(key=>typeof r[key]==='boolean')&&(!r.checked||r.first&&r.tissue&&r.feature));
}
export function assessMicroscope(id,record){
 if(!Object.hasOwn(cues,id)||!Object.hasOwn(cues,record.tissue)||!Object.hasOwn(cues,record.feature))return null;
 return {tissue:record.tissue===id,feature:record.feature===id};
}
function read(){
 try{const saved=JSON.parse(localStorage.getItem(MICROSCOPE_KEY));if(validMicroscopeSession(saved))return saved;}catch{}
 return {last:{},records:{}};
}
export function mountFoundationMicroscope(panel,{specimens,all,section,figure,escape}){
 const session=read(), module=specimens[0].module;
 let item=specimens.find(s=>s.id===session.last[module])||specimens[0];
 let saved=true;
 const name=id=>all.find(s=>s.id===id)?.name||'';
 const selected=(key,value)=>key===value?'selected':'';
 // Sort the observations by their words, independently of tissue and specimen order.
 const choices=Object.entries(cues).sort((a,b)=>a[1].localeCompare(b[1]));
 const tissues=all.filter(s=>Object.hasOwn(cues,s.id)).sort((a,b)=>a.name.localeCompare(b.name));
 function save(){
  session.last[module]=item.id;
  try{
   const latest=read(),draft=record();
   if(latest.records[item.id]?.first)draft.first=latest.records[item.id].first;
   latest.last[module]=item.id;latest.records[item.id]=draft;
   localStorage.setItem(MICROSCOPE_KEY,JSON.stringify(latest));
  }catch{saved=false;}
 }
 function record(){return session.records[item.id]??=empty();}
 function context(){
  const r=record(),visible=r.checked||r.revealed;
  setDiagramLearningContext({id:'microscope-'+item.id,title:'Unknown tissue field · '+section,reference:section,
   state:{identificationShown:visible},prediction:[name(r.tissue),cues[r.feature]].filter(Boolean).join(' · '),
   question:'Which tissue is in this field, and which visible feature supports your identification?',
   hint,answer:visible?item.name+'. '+item.evidence:'',facts:visible?[item.evidence,item.contrast]:['Ask the learner which shapes or fiber patterns they could point to in this field.']});
 }
 function paint(focus=''){
  const r=record(),score=r.checked?assessMicroscope(item.id,r):null,visible=r.checked||r.revealed;
  panel.innerHTML=`<div class="control-row"><label>Specimen <select id="studio-specimen">${specimens.map((s,i)=>`<option value="${s.id}" ${selected(s.id,item.id)}>Specimen ${i+1}</option>`).join('')}</select></label>
    <button type="button" id="studio-reveal" ${r.checked?'hidden':''} aria-pressed="${r.revealed}">${r.revealed?'Hide identification':'Reveal identification'}</button></div>
   <div class="foundation-tissue-layout">${figure(item,visible)}
   <div class="microscope-evidence">
    ${visible?`<div id="studio-identification" tabindex="-1"><h3>${escape(item.name)}</h3>${score?`<p><b>${score.tissue?'Correct tissue':'Revisit the tissue'}.</b> Your identification was ${escape(name(r.tissue))}.</p><p><b>${score.feature?'Correct evidence':'Revisit the evidence'}.</b> You chose “${escape(cues[r.feature])}”.</p>`:''}
     <p>${escape(item.evidence)}</p><p>${escape(item.contrast)}</p><small>${r.first?'First check saved · '+(r.first.helped?'with assistance':'independent'):'Identification revealed · assisted practice'}</small></div>
     <button type="button" id="studio-retry">Try this field again</button>`:
    `<form id="studio-microscope-form"><h3>Identify this tissue from its structure</h3>
      <label>Tissue <select required id="studio-tissue-choice"><option value="">Choose a tissue…</option>${tissues.map(s=>`<option value="${s.id}" ${selected(s.id,r.tissue)}>${escape(s.name)}</option>`).join('')}</select></label>
      <label>Evidence visible in this field <select required id="studio-feature-choice"><option value="">Choose an observation…</option>${choices.map(([id,cue])=>`<option value="${id}" ${selected(id,r.feature)}>${escape(cue)}</option>`).join('')}</select></label>
      <div class="control-row"><button type="submit">Check tissue and evidence</button><button type="button" id="studio-hint" ${r.helped?'hidden':''}>Hint</button></div>
      ${r.helped?`<p role="status">${hint}</p>`:''}</form>`}
    ${section==='4.3'?'<p><a href="#evidence-4.3">Compare collagen in tendon and dermis ↗</a></p>':''}
    ${saved?'':'<small>Progress is available for this visit.</small>'}
   </div></div>`;
  if(!visible){
   const image=panel.querySelector('img');
   image.alt='Unlabeled tissue field. '+fieldDescriptions[item.id];
   const description=document.createElement('details');
   description.innerHTML='<summary>Describe the field</summary><p>'+fieldDescriptions[item.id]+'</p>';
   image.closest('figure').append(description);
  }
  panel.querySelector('#studio-specimen').onchange=e=>{
   item=specimens.find(s=>s.id===e.target.value)||specimens[0];
   const newer=saved&&read().records[item.id];
   if(newer)session.records[item.id]=newer;
   save();paint('#studio-specimen');
  };
  panel.querySelector('#studio-reveal').onclick=()=>{r.helped=true;r.revealed=!r.revealed;save();paint(r.revealed?'#studio-identification':'#studio-reveal');};
  const form=panel.querySelector('#studio-microscope-form');
  if(form){
   form.onchange=()=>{r.tissue=form.querySelector('#studio-tissue-choice').value;r.feature=form.querySelector('#studio-feature-choice').value;save();context();};
   form.onsubmit=e=>{
    e.preventDefault();if(!assessMicroscope(item.id,r))return;
    if(!r.first)r.first={tissue:r.tissue,feature:r.feature,helped:r.helped};
    r.checked=true;save();paint('#studio-identification');
   };
   form.querySelector('#studio-hint').onclick=()=>{r.helped=true;save();paint('#studio-tissue-choice');};
  }else panel.querySelector('#studio-retry').onclick=()=>{Object.assign(r,{tissue:'',feature:'',checked:false,revealed:false,helped:true});save();paint('#studio-tissue-choice');};
  if(focus)panel.querySelector(focus)?.focus({preventScroll:true});
  context();
 }
 paint();
}

