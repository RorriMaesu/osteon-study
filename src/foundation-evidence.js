import {foundationEvidence} from './foundation-evidence-data.js';
import {setDiagramLearningContext,getTutorAssessmentMode} from './learning-context.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day=86400000;
export const evidencePrefix='osteon-ap1-evidence-v1:';
const labs=[...new Set(Object.values(foundationEvidence))];
export function validFoundationRecord(suffix,value){
  const [id,part,extra]=suffix.split(':');
  const lab=labs.find(row=>row.id===id);
  if(!lab||extra!==undefined)return false;
  if(part==='position')return Number.isInteger(value)&&value>=0&&value<lab.cases.length;
  if(!/^\d+$/.test(part)||String(Number(part))!==part)return false;
  const qs=lab.cases[Number(part)]?.questions;
  if(!qs||!value||typeof value!=='object'||Array.isArray(value))return false;
  const validPicks=(arr,full)=>Array.isArray(arr)&&(full?arr.length===qs.length:arr.length<=qs.length)&&arr.every((x,i)=>(!full&&x===null)||Number.isInteger(x)&&x>=0&&x<qs[i].choices.length);
  const first=value.first;
  return typeof value.hint==='boolean'&&typeof value.note==='string'&&value.note.length<=800&&validPicks(value.picks,false)&&
    (value.updatedAt===undefined||Number.isSafeInteger(value.updatedAt)&&value.updatedAt>=0)&&
    (first===null||!!first&&Number.isSafeInteger(first.at)&&first.at>=0&&typeof first.helped==='boolean'&&validPicks(first.picks,true))&&
    (value.result===null||!!first&&validPicks(value.result,true));
}
export function foundationPracticeSummary(storage){
  const results=[];
  for(const lab of labs){
    const section=Object.keys(foundationEvidence).find(id=>foundationEvidence[id]===lab);
    let helped=0,independent=0,later=0,review=0,firstAt;
    lab.cases.forEach((item,i)=>{
      const suffix=lab.id+':'+i;
      let row;try{row=JSON.parse(storage.getItem(evidencePrefix+suffix));}catch{return;}
      if(!validFoundationRecord(suffix,row)||!row.first)return;
      if(i===0)firstAt=row.first.at;
      if(row.first.helped)helped++;
      else if(trialGrade(item.questions,row.first.picks).every(Boolean)){
        independent++;
        if(i>0&&Number.isFinite(firstAt)&&row.first.at>=firstAt+3*day)later++;
      }else review++;
    });
    if(helped+independent+review)results.push({section,label:lab.label,helped,independent,later,review});
  }
  return results;
}
function read(key){
  try{return JSON.parse(localStorage.getItem(key));}catch{return null;}
}
export function trialGrade(questions,picks){
  return questions.map((q,i)=>picks?.[i]===q.key);
}
function picture(art,pins=[]){
  if(!art)return '';
  const circles=pins.map(([x,y],i)=>'<g data-evidence-pin="'+i+'" style="cursor:pointer"><path d="M'+x+' '+y+' l24 -24" stroke="#17232c" stroke-width="4"/><path d="M'+x+' '+y+' l24 -24" stroke="#ffe4ad" stroke-width="2"/><circle cx="'+x+'" cy="'+y+'" r="3" fill="none" stroke="#17232c" stroke-width="2"/><circle cx="'+(x+24)+'" cy="'+(y-24)+'" r="24" fill="transparent"/><circle cx="'+(x+24)+'" cy="'+(y-24)+'" r="13" fill="#12282c" stroke="#f7c38e" stroke-width="2"/><text x="'+(x+24)+'" y="'+(y-19)+'" text-anchor="middle" font-size="16" font-weight="bold" fill="#fff">'+String.fromCharCode(65+i)+'</text></g>').join('');
  return '<figure><svg role="img" aria-label="'+escape(art.description)+'" viewBox="'+art.box.join(' ')+'"><image href="'+art.file+'" width="'+art.width+'" height="'+art.height+'"/>'+circles+'</svg><figcaption>'+escape(art.credit)+'</figcaption></figure>';
}
function volumeTrace(rows){
  const points=rows.map(([,v],i)=>[45+128*i,28+(102-v)*2]);
  return '<figure><svg viewBox="0 0 340 151" role="img" aria-label="Relative cell volume at three stages"><path d="M45 15v107h256" fill="none" stroke="currentColor"/><polyline fill="none" stroke="#f3bd88" stroke-width="3" points="'+points.map(p=>p.join(',')).join(' ')+'"/>'+points.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="4" fill="#f3bd88"/><text x="'+x+'" y="'+(y-8)+'" text-anchor="middle" fill="currentColor">'+rows[i][1]+'%</text><text x="'+x+'" y="143" text-anchor="middle" fill="currentColor">'+['Start','Early','Late'][i]+'</text>').join('')+'</svg><figcaption>Cell volume relative to its initial volume. Lines connect the three model states. Time intervals are schematic.</figcaption></figure>';
}
export function mountFoundationEvidence(root,section){
  const lab=foundationEvidence[section];
  if(!lab)return;
  const key=evidencePrefix+lab.id;
  const saved=read(key+':position');
  let index=Number.isInteger(saved)&&lab.cases[saved]?saved:0,saveError=false;
  const cache=new Map();
  let pane;
  function save(k,value){
    cache.set(k,value);
    try{localStorage.setItem(k,JSON.stringify(value));}catch{saveError=true;}
  }
  const load=k=>cache.has(k)?cache.get(k):read(k);
  function draw(focus=false){
    const item=lab.cases[index],field=key+':'+index;
    const raw=load(field);
    const state=validFoundationRecord(lab.id+':'+index,raw)?raw:{picks:[],hint:false,first:null,result:null,note:''};
    const checked=Array.isArray(state.result);
    function keep(){
      const persisted=read(field);
      if(validFoundationRecord(lab.id+':'+index,persisted)&&persisted.first&&(!state.first||persisted.first.at<=state.first.at))state.first=persisted.first;
      state.updatedAt=Date.now();save(field,state);
    }
    const grades=checked?trialGrade(item.questions,state.result):[];
    const first=state.first,firstCase=load(key+':0')?.first;
    const delayed=first&&index>0&&firstCase&&first.at-firstCase.at>=3*day;
    const firstScore=first?trialGrade(item.questions,first.picks).filter(Boolean).length:0;
    const pictureArt=checked&&item.resultArt?item.resultArt:item.art;
    const visual=picture(pictureArt,item.pins)+(checked&&item.overlay?'<p>'+escape(item.overlay)+'</p>':'')+(checked&&item.measures?volumeTrace(item.measures):'');
    const nav='<div class="control-row"><label>Case <select data-ev-case>'+lab.cases.map((c,i)=>'<option value="'+i+'" '+(i===index?'selected':'')+'>'+escape(c.name)+'</option>').join('')+'</select></label></div>';
    const form=item.questions.map((q,i)=>'<label>'+escape(q.text)+'<select required '+(checked?'disabled':'')+' data-ev-q="'+i+'"><option value="">Choose</option>'+q.choices.map((v,j)=>'<option value="'+j+'" '+(state.picks[i]===j?'selected':'')+'>'+escape(v)+'</option>').join('')+'</select></label>').join('');
    const summary=first?'<p class="tiny">First response · '+firstScore+' / '+item.questions.length+' · '+(first.helped?'with help':delayed?'independent delayed recall':'independent')+'</p>':'';
    const feedback=checked?'<div data-ev-verdict tabindex="-1" role="status">'+item.questions.map((q,i)=>'<p><b>'+(grades[i]?'Correct':'Review · '+escape(q.choices[q.key]))+'.</b> '+escape(q.explain)+'</p>').join('')+'</div>':'';
    const note=checked&&firstScore<item.questions.length?'<label>My study note<textarea rows="2" maxlength="800" data-ev-note></textarea></label>':'';
    const description=pictureArt?'<details><summary>Describe the view</summary><p>'+escape(pictureArt.description)+'</p></details>':'';
    const formHTML='<form data-ev-form>'+form+(!checked?'<div class="control-row"><button type="submit">Check prediction</button><button type="button" data-ev-hint>Hint</button></div>':'')+'</form>';
    const answers=checked?'<details><summary>My selections</summary>'+formHTML+'</details>':formHTML;
    const actions='<div class="control-row">'+(checked?'<button type="button" data-ev-retry>Practice again</button>':'')+
      (checked&&index+1<lab.cases.length?'<button type="button" data-ev-next>Next case →</button>':'')+'<button type="button" data-ev-tutor>Ask the tutor</button></div>';
    root.innerHTML='<section class="foundation-evidence"><h3 tabindex="-1">'+escape(lab.title)+'</h3>'+nav+
      '<div class="control-row evidence-panes" aria-label="Case view"><button type="button" data-ev-pane="evidence">Inspect evidence</button><button type="button" data-ev-pane="response">'+(checked?'Review result':'Make prediction')+'</button></div>'+
      '<div class="foundation-evidence-layout"><div data-ev-evidence><p>'+escape(item.evidence)+'</p>'+visual+description+'</div>'+
      '<div data-ev-response>'+feedback+summary+answers+(state.hint&&!checked?'<p role="status">'+escape(item.hint)+'</p>':'')+note+actions+
      (saveError?'<p role="status">Storage is unavailable. This case stays open for this visit.</p>':'')+'</div></div></section>';
    function showPane(id){
      pane=id;
      root.firstElementChild.dataset.pane=id;
      root.querySelectorAll('[data-ev-pane]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.evPane===id)));
    }
    root.querySelectorAll('[data-ev-pane]').forEach(button=>button.onclick=()=>{showPane(button.dataset.evPane);});
    showPane(pane||(checked?'response':'evidence'));
    function context(){
      if(getTutorAssessmentMode()==='exam')return;
      setDiagramLearningContext({id:'foundation-'+lab.id,title:lab.title,reference:section,
        state:{case:item.name,status:checked?'Checked':'Predicting'},question:item.questions.map(q=>q.text).join(' '),
        prediction:item.questions.map((q,i)=>q.choices[state.picks[i]]||'').filter(Boolean).join(' · '),
        hint:item.hint,facts:[item.evidence,...(pictureArt?[pictureArt.description]:[]),...(checked?item.questions.map(q=>q.explain):[])],answer:checked?item.questions.map(q=>q.choices[q.key]).join(' · '):''});
    }
    const controls=[...root.querySelectorAll('[data-ev-q]')];
    controls.forEach((select,i)=>select.onchange=()=>{state.picks[i]=select.value===''?null:Number(select.value);keep();context();});
    for(const pin of root.querySelectorAll('[data-evidence-pin]'))pin.onclick=()=>{
      if(checked)return;
      const control=controls[item.pinQuestion??0];
      control.value=pin.dataset.evidencePin;control.onchange();showPane('response');control.focus({preventScroll:true});
    };
    function go(i){index=i;pane=null;save(key+':position',i);draw(true);}
    root.querySelector('[data-ev-case]').onchange=event=>go(Number(event.target.value));
    root.querySelector('[data-ev-form]').onsubmit=event=>{
      event.preventDefault();
      if(checked||!event.currentTarget.reportValidity())return;
      state.picks=controls.map(control=>Number(control.value));
      state.first??={picks:[...state.picks],at:Date.now(),helped:!!state.hint};
      state.result=[...state.picks];
      if(!state.note&&item.questions.some((q,i)=>q.key!==state.picks[i])){
        const i=item.questions.findIndex((q,n)=>q.key!==state.picks[n]);
        state.note='I predicted '+item.questions[i].choices[state.picks[i]]+'. '+item.questions[i].explain;
      }
      pane='response';keep();draw();root.querySelector('[data-ev-verdict]').focus({preventScroll:true});
    };
    const bind=(attr,fn)=>{const b=root.querySelector('['+attr+']');if(b)b.onclick=fn;};
    bind('data-ev-hint',()=>{state.hint=true;keep();draw();root.querySelector('[data-ev-hint]').focus({preventScroll:true});});
    bind('data-ev-next',()=>go(index+1));
    bind('data-ev-retry',()=>{state.result=null;state.picks=[];state.hint=true;keep();draw();root.querySelector('[data-ev-q]').focus({preventScroll:true});});
    bind('data-ev-tutor',()=>{if(getTutorAssessmentMode()==='exam')return;if(!checked){state.hint=true;keep();draw();}context();document.querySelector('#tutor-launch')?.click();});
    const editor=root.querySelector('[data-ev-note]');
    if(editor){editor.value=typeof state.note==='string'?state.note:'';editor.oninput=()=>{state.note=editor.value;keep();};}
    if(focus)root.querySelector('h3').focus({preventScroll:true});
    context();
  }
  draw();
}

