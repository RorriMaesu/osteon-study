import {renderECGTrace,onsetList,secondsFromStripX} from './ap2-ecg-trace.js';
import {discussWinterObservation} from './ap2-guided-predictions.js';

const series=(start,period,count)=>Array.from({length:count},(_,i)=>Math.round((start+period*i)*100)/100);
export const ecgPairs=[
  {strips:[{p:series(.20,1,6),qrs:series(.36,1,6)},{p:series(.30,.74,8),qrs:series(.50,1,6)}],linked:0},
  {strips:[{p:series(.12,.76,8),qrs:series(.42,1.10,6)},{p:series(.18,1.10,6),qrs:series(.42,1.10,6)}],linked:1}
];
const names=['First P onset','First QRS onset','Third P onset','Third QRS onset'];
const evidence=[
  'Each P wave has one QRS response.',
  'The P–QRS delay stays fixed.',
  'Six QRS complexes occur.',
  'A T wave follows each QRS.'
];
const tol=.04,days=3*24*60*60*1000;
const empty=()=>({stage:0,marks:[null,null,null,null],gap:null,active:0,selected:-1,evidence:[],hints:[false,false],marked:false,note:''});
const numeric=(v,max)=>v===null||Number.isFinite(v)&&v>=0&&v<=max;
const vec=(a,n,ok)=>Array.isArray(a)&&a.length===n&&a.every(ok);
const flags=a=>Array.isArray(a)&&a.length<=4&&new Set(a).size===a.length&&a.every(i=>Number.isInteger(i)&&i>=0&&i<4);
const stamp=t=>Number.isSafeInteger(t)&&t>=0;
export function validECGWork(work){
  if(!work||![0,1].includes(work.current)||!vec(work.cases,2,s=>!!s&&[0,1,2].includes(s.stage)&&vec(s.marks,4,v=>numeric(v,6))&&numeric(s.gap,6000)&&[0,1,2,3].includes(s.active)&&
    [-1,0,1].includes(s.selected)&&flags(s.evidence)&&vec(s.hints,2,b=>typeof b==='boolean')&&typeof s.marked==='boolean'&&typeof s.note==='string'&&s.note.length<=500&&
    (!s.firstMarks||vec(s.firstMarks.marks,4,v=>v!==null&&numeric(v,6))&&s.firstMarks.gap!==null&&numeric(s.firstMarks.gap,6000)&&typeof s.firstMarks.helped==='boolean')&&
    (!s.firstCase||[0,1].includes(s.firstCase.selected)&&flags(s.firstCase.evidence)&&s.firstCase.evidence.length===2&&typeof s.firstCase.helped==='boolean'&&stamp(s.firstCase.at))))return false;
  return work.cases.every(s=>(s.stage===0||s.marked)&&(s.marked?s.marks.every(v=>v!==null)&&s.gap!==null&&!!s.firstMarks:true)&&
    (s.stage!==2||!!s.firstCase&&s.selected>=0&&s.evidence.length===2)&&(!s.firstCase||!!s.firstMarks))&&
    (work.current===0||!!work.cases[0].firstCase);
}
export function gradeECGMarks(pair,marks,gap){
  const trace=pair.strips[0],expected=[trace.p[0],trace.qrs[0],trace.p[2],trace.qrs[2]];
  const gapMs=Math.round((expected[1]-expected[0])*1000);
  return {expected,correct:expected.map((v,i)=>Number.isFinite(marks[i])&&Math.abs(marks[i]-v)<=tol+1e-7),
    gapMs,gapCorrect:Number.isFinite(gap)&&Math.abs(gap-gapMs)<=40};
}
const isLinked=(pair,selected,signs)=>({strip:pair.linked===selected,evidence:signs.length===2&&[0,1].every(i=>signs.includes(i))});
const label=i=>i===0?'X':'Y';
export function ecgEvidence(work,i){
  const s=work?.cases[i],pair=ecgPairs[i];
  if(!s?.firstCase||!s.firstMarks)return 'In progress';
  const first=s.firstMarks,interpretation=s.firstCase;
  if(first.helped||interpretation.helped)return 'Practiced with a hint';
  const marks=gradeECGMarks(pair,first.marks,first.gap),pattern=isLinked(pair,interpretation.selected,interpretation.evidence);
  if(!marks.correct.every(Boolean)||!marks.gapCorrect||!pattern.strip||!pattern.evidence)return 'Reviewed after first attempt';
  return i===1&&interpretation.at>=work.cases[0].firstCase.at+days?'Recalled independently after three days':'Solved independently on first attempt';
}
function suggestedNote(pair,s){
  const marks=gradeECGMarks(pair,s.marks,s.gap),miss=marks.correct.findIndex(v=>!v);
  if(miss>=0)return 'I marked the '+names[miss].toLowerCase()+' at '+s.marks[miss].toFixed(2)+' s. The onset was '+marks.expected[miss].toFixed(2)+' s. Next time I will find where that deflection first leaves baseline.';
  if(!marks.gapCorrect)return 'I measured '+s.gap+' ms between the first onsets. Their difference was '+marks.gapMs+' ms. I will subtract the two times before converting seconds to milliseconds.';
  if(pair.linked!==s.selected||!isLinked(pair,s.selected,s.evidence).evidence)return 'I chose strip '+label(s.selected)+'. In strip '+label(pair.linked)+', each atrial deflection has one ventricular response and their timing stays fixed. I will compare several pairs before deciding.';
  return '';
}
function timings(w){
  return '<details><summary>Read the waveform observations as times</summary><p>Onsets in seconds. Small, narrow rounded deflections · '+onsetList(w.p)+'. Sharp complexes · '+onsetList(w.qrs)+'. Broader rounded deflections begin 0.20 s after each sharp complex. Components may overlap.</p></details>';
}

export function mountUnmarkedECG(host,store){
  let work=store?.read().ecgStudy||{current:0,cases:[empty(),empty()]};
  function save(fn){
    if(!store){fn(work,work.cases[work.current]);return;}
    const current=work.current;
    work=store.update(r=>{
      const w=r.ecgStudy||={current:0,cases:[empty(),empty()]};
      w.current=current;fn(w,w.cases[current]);
    }).ecgStudy;
  }
  const find=k=>host.querySelector('[data-ecg-'+k+']');
  function render(focus=false){
    const i=work.current,s=work.cases[i],pair=ecgPairs[i],w=pair.strips[0],g=gradeECGMarks(pair,s.marks,s.gap);
    const due=work.cases[0].firstCase?work.cases[0].firstCase.at+days:null;
    host.innerHTML='<section class="curr-practical ecg-station"><div class="ecg-station-title"><h2 tabindex="-1">Read an unmarked ECG</h2><label>Case <select data-ecg-case><option value="0">First pair</option><option value="1" '+(!work.cases[0].firstCase?'disabled':'')+'>New pair for recall</option></select></label></div><div data-ecg-body></div></section>';
    const picker=find('case');picker.value=String(i);
    picker.onchange=()=>{save(w=>{w.current=Number(picker.value);});render(true);};
    const body=find('body'),marked=s.marked;
    if(s.stage===0){
      body.innerHTML='<div class="ecg-columns"><div><p>Strip X · Mark the first and third P and QRS onsets. Choose a marker and tap the trace, or enter seconds. Each small division is 0.04 s.</p><div data-ecg-chart></div>'+timings(w)+'</div>'+
        '<form data-ecg-marks><fieldset '+(marked?'disabled':'')+'><legend>Onset markers for strip X</legend><div class="ecg-inputs">'+names.map((name,n)=>'<div><label><input type="radio" name="active" data-marker="'+n+'" '+(s.active===n?'checked':'')+'> '+name+'</label><input aria-label="'+name+' in seconds" type="number" step="0.01" min="0" max="6" data-time="'+n+'" required value="'+(s.marks[n]??'')+'"> s</div>').join('')+
        '</div></fieldset><label>First P to first QRS (ms) <input data-ecg-gap type="number" min="0" max="6000" step="1" required '+(marked?'disabled':'')+' value="'+(s.gap??'')+'"></label><div class="course-actions">'+(!marked?'<button type="submit">Check markers and interval</button><button type="button" data-ecg-hint>Get a timing hint</button>':'<button type="button" data-ecg-compare>Compare the strips →</button>')+'</div></form></div><p data-ecg-hint-text role="status"></p><div data-ecg-score></div>';
      const chart=find('chart');
      function drawTrace(){
        const latest=work.cases[i];
        chart.innerHTML=renderECGTrace(w,latest.marks.flatMap((time,n)=>time===null?[]:[{time,name:['P1','Q1','P3','Q3'][n],y:n%2?29:15}]),'Strip X on a six-second grid. Times can also be entered below.');
        if(marked)return;
        const svg=chart.firstElementChild;
        svg.style.cursor='crosshair';
        svg.onclick=event=>{
          const point=svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;
          const matrix=svg.getScreenCTM();if(!matrix)return;
          const t=secondsFromStripX(point.matrixTransform(matrix.inverse()).x),n=work.cases[i].active;
          save((_,x)=>{x.marks[n]=t;});host.querySelector('[data-time="'+n+'"]').value=t.toFixed(2);drawTrace();
        };
      }
      drawTrace();
      for(const radio of host.querySelectorAll('[data-marker]'))radio.onchange=()=>save((_,x)=>{x.active=Number(radio.dataset.marker);});
      for(const field of host.querySelectorAll('[data-time]')){
        const n=Number(field.dataset.time);
        field.onfocus=()=>{host.querySelector('[data-marker="'+n+'"]').checked=true;save((_,x)=>{x.active=n;});};
        field.oninput=()=>{save((_,x)=>{x.marks[n]=field.value!==''&&field.validity.valid?field.valueAsNumber:null;});drawTrace();};
      }
      const interval=find('gap');interval.oninput=()=>save((_,x)=>{x.gap=interval.value!==''&&interval.validity.valid?interval.valueAsNumber:null;});
      const hintText='Find where each wave first leaves baseline. The P wave is small and narrow. The larger rounded T wave follows QRS. Subtract the onset times in seconds and multiply by 1,000.';
      if(s.hints[0])find('hint-text').textContent=hintText;
      if(!marked){
        find('hint').onclick=()=>{save((_,x)=>{x.hints[0]=true;});find('hint-text').textContent=hintText;};
        find('marks').onsubmit=e=>{e.preventDefault();if(!e.currentTarget.reportValidity())return;
          save((_,x)=>{x.marked=true;x.firstMarks??={marks:[...x.marks],gap:x.gap,helped:x.hints[0]};});render();
          find('compare').focus();};
      }else{
        find('score').innerHTML='<p><strong>'+g.correct.filter(Boolean).length+' / 4 onset markers.</strong> Credit extends one small division (±0.04 s) from the reference onset.</p><ul>'+names.map((name,n)=>'<li>'+name+' · your '+s.marks[n].toFixed(2)+' s · reference '+g.expected[n].toFixed(2)+' s · '+(g.correct[n]?'correct':'review this onset')+'</li>').join('')+'</ul><p>First onset gap · '+s.gap+' ms, reference '+g.gapMs+' ms · '+(g.gapCorrect?'correct':'subtract onset times, then convert to ms')+'.</p>';
        find('compare').onclick=()=>{save((_,x)=>{x.stage=1;});render(true);};
      }
    }else if(s.stage===1){
      body.innerHTML='<div class="ecg-columns"><div><p>Which strip shows consistent one-to-one P–QRS conduction?</p><div class="ecg-strip-tabs" aria-label="Inspect a strip"><button type="button" data-ecg-switch="0" aria-pressed="true">View X</button><button type="button" data-ecg-switch="1" aria-pressed="false">View Y</button></div>'+
        pair.strips.map((wave,n)=>'<div class="ecg-strip" data-ecg-strip="'+n+'" data-active="'+(n===0)+'"><strong>Strip '+label(n)+'</strong>'+renderECGTrace(wave,[],'Unmarked strip '+label(n))+timings(wave)+'</div>').join('')+'</div>'+
        '<form data-ecg-relation><fieldset><legend>Consistent conduction</legend>'+[0,1].map(n=>'<label><input type="radio" required name="strip" value="'+n+'" '+(s.selected===n?'checked':'')+'> Strip '+label(n)+'</label>').join(' ')+'</fieldset><fieldset><legend>Choose two supporting observations</legend>'+[2,0,3,1].map(n=>'<label style="display:block"><input type="checkbox" data-sign="'+n+'" '+(s.evidence.includes(n)?'checked':'')+'> '+evidence[n]+'</label>').join('')+'</fieldset><div class="course-actions"><button type="submit">Check interpretation</button><button type="button" data-ecg-hint>Hint</button></div></form></div><p data-ecg-status role="status"></p>';
      for(const button of host.querySelectorAll('[data-ecg-switch]'))button.onclick=()=>{
        for(const strip of host.querySelectorAll('[data-ecg-strip]'))strip.dataset.active=String(strip.dataset.ecgStrip===button.dataset.ecgSwitch);
        for(const b of host.querySelectorAll('[data-ecg-switch]'))b.setAttribute('aria-pressed',String(b===button));
      };
      const hint='Inspect several successive small atrial deflections. Count how many are followed by a sharp complex and compare the gaps.';
      if(s.hints[1])find('status').textContent=hint;
      find('hint').onclick=()=>{save((_,x)=>{x.hints[1]=true;});find('status').textContent=hint;};
      const form=find('relation');
      form.onchange=()=>save((_,x)=>{const selected=form.querySelector(':checked[name=strip]');x.selected=selected?Number(selected.value):-1;x.evidence=[...form.querySelectorAll('[data-sign]:checked')].map(el=>Number(el.dataset.sign));});
      form.onsubmit=e=>{e.preventDefault();if(!form.reportValidity())return;
        if(work.cases[i].evidence.length!==2){find('status').textContent='Choose exactly two observations before checking.';return;}
        save((_,x)=>{x.stage=2;if(!x.firstCase){x.firstCase={at:Date.now(),helped:x.hints[1],selected:x.selected,evidence:[...x.evidence]};x.note=suggestedNote(pair,x);}});render(true);};
    }else{
      const grade=isLinked(pair,s.selected,s.evidence),good=label(pair.linked),other=label(1-pair.linked);
      const feedback='In strip '+good+', each P wave leads to a QRS complex after a stable delay. In strip '+other+', atrial and ventricular rhythms run independently. The same count of QRS complexes in both strips cannot distinguish these relationships.';
      const firstResult=ecgEvidence(work,i);
      body.innerHTML='<h3>Case review</h3><p><strong>'+firstResult+'</strong></p><p>Onsets · '+g.correct.filter(Boolean).length+'/4. Interval · '+(g.gapCorrect?'correct':'review')+'. Conduction · '+(grade.strip?'correct':'review')+'. Supporting observations · '+s.evidence.filter(n=>n<2).length+'/2.</p><p>'+feedback+'</p><label>My study note <textarea rows="2" maxlength="500" data-ecg-note placeholder="I predicted… The evidence was…"></textarea></label><div class="course-actions"><button type="button" data-ecg-discuss>Discuss this strip with the tutor</button><button type="button" data-ecg-retry>Practice this pair again</button>'+(!i?'<button type="button" data-ecg-transfer>Open new pair</button>':'')+'</div>'+(!i?'<p>Suggested recall · '+new Date(due).toLocaleDateString()+'. The new pair is also available now.</p>':'');
      const note=find('note');note.value=s.note;note.oninput=()=>save((_,x)=>{x.note=note.value.slice(0,500);});
      find('discuss').onclick=()=>discussWinterObservation({course:'ap2',type:'diagram',reference:'19.2',label:'Read an unmarked ECG',text:feedback,
        diagram:{id:'ap2-lab-unmarked-ecg-'+i,state:{stripChosen:label(s.selected),observations:s.evidence.map(n=>evidence[n]).join(' '),onsets:s.marks.join(', ')+' s',interval:s.gap+' ms'},question:'Which two observations establish the P–QRS relationship?',prediction:'Strip '+label(s.selected),facts:[feedback]}});
      find('retry').onclick=()=>{save((w,x)=>{w.cases[i]={...empty(),firstMarks:x.firstMarks,firstCase:x.firstCase,note:x.note};});render(true);};
      if(!i)find('transfer').onclick=()=>{save(w=>{w.current=1;});render(true);};
    }
    if(focus)host.querySelector('h2').focus({preventScroll:true});
  }
  render();
}
