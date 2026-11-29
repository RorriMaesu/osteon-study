import {circulationPracticals} from './ap2-circulation-practicals.js';
import {shuffle} from './ap2-practical-session.js';
import {openCaseProgress} from './ap2-case-progress.js';
import {renderECGTrace,onsetList} from './ap2-ecg-trace.js';

function heartStrip({p,qrs,reversed}){
  const markers=[{time:p[0]+.04,name:reversed?'B':'A'},{time:qrs[2]+.03,name:reversed?'A':'B'}];
  return renderECGTrace({p,qrs},markers,'Six-second ECG with marked deflections A and B')+
    `<details><summary>Read the deflection timings</summary><p>Small rounded deflections begin at ${onsetList(p)} s. Sharp complexes begin at ${onsetList(qrs)} s. A marks the ${reversed?'third sharp complex':'first small rounded deflection'} and B marks the ${reversed?'first small rounded deflection':'third sharp complex'}.</p></details>`;
}

function capillaryBed(which,revealed){
  const gray='#76938d',hot='#a53a20';
  const line=(d,current,width)=>`<path d="${d}" stroke="${revealed&&current?hot:gray}" stroke-width="${width}" fill="none" stroke-linecap="round"/>`;
  const open=which===0,closed=which===1,bypass=which===2;
  const flow=line('M24 84H83',true,9)+line('M83 84H100',!bypass,9)+line('M100 84H177',!bypass,6)+line('M177 84H210L286 76',closed,6)+
    line('M286 76H384',closed,5)+line('M384 76H417L459 84',!bypass,5)+
    line('M177 84Q183 39 230 40T311 43Q360 46 384 76',open,4)+line('M206 84Q204 115 251 114T331 111Q361 104 366 76',false,4)+
    line('M232 40Q218 54 259 78M296 76Q300 100 324 112',false,3)+line('M83 84Q97 150 166 150H365Q416 150 459 84',bypass,6)+line('M459 84H534',true,9);
  const rings=[177,206].map((xx,i)=>`<ellipse cx="${xx}" cy="${i?91:77}" rx="${closed?5:8}" ry="4" fill="${closed?'#4c3857':'none'}" stroke="#4c3857" stroke-width="2"/>`).join('');
  return `<svg class="curr-plot" viewBox="0 0 565 180" role="img" aria-label="A representative vessel bed has branching exchange vessels above a separate direct arteriovenous connection. Read the vessel relationships below."><g font-family="system-ui" font-size="15" text-anchor="middle" fill="#214840">${flow}${rings}<text x="59" y="66">Arteriole</text><text x="492" y="66">Venule</text><text x="269" y="27">Exchange network</text><text x="270" y="172">Arteriovenous anastomosis</text></g></svg>`;
}
const bedDescription=`<details><summary>Read the vessel relationships</summary><p>The arteriole feeds a metarteriole. Sphincters regulate entry to true capillaries. The metarteriole continues into a thoroughfare channel leading to a venule. A second connection runs directly from arteriole to venule. The emphasized path after answering shows the route followed by the example cell.</p></details>`;

function branchMap(index,answers){
  const a=index===0,at=n=>answers.length>=n;
  const tile=(x,y,txt,active)=>`<rect x="${x-68}" y="${y-16}" width="136" height="32" rx="9" fill="${active?'#c4dfce':'#e3e5d9'}" stroke="#759688"/><text x="${x}" y="${y+5}">${txt}</text>`;
  return `<svg class="curr-plot" viewBox="0 0 340 156" role="img" aria-label="Two coagulation branches join a common pathway. Completed steps appear in the text sequence below."><g fill="none" stroke="#63887d" stroke-width="2"><path d="M86 40v24l81 24m88-48v24l-83 24m-2 8v27"/></g><g text-anchor="middle" font-size="13" font-family="system-ui" fill="#183d37">${tile(85,30,a&&at(1)?'Tissue factor + VIIa':'Tissue factor route',a)}${tile(255,30,!a&&at(1)?'IXa + VIIIa':'Intrinsic route',!a)}${tile(170,92,at(2)?'X → Xa':'Convergence',at(2))}${tile(170,137,at(3)?'Fibrinogen → fibrin':'Common pathway',at(3))}</g></svg>`;
}

function circulationHint(section,current,index,selected){
  if(section==='19.2'){
    if(index<2&&selected==='T wave')return 'Locate the sharp ventricular complex. A T wave is the broader rounded deflection after it. Compare its timing with the marker.';
    if(index<2)return 'Look at the width and slope under the marker. A sharp multi-part spike and a small smooth deflection represent different electrical events.';
    return 'Check several beats. Does every small atrial wave have a following sharp complex? If so, compare the delay across beats.';
  }
  if(section==='18.5')return (current===0?[
    selected==='Xa'?'Locate convergence on the diagram. Xa acts after that point. Start at the exposed tissue factor upstream.':'Start at the exposed tissue factor. The cofactor VIIIa serves the intrinsic branch on the other side of the diagram.',
    'Look for the substrate shared by both routes before prothrombin is converted.',
    'Find the enzyme that acts on fibrinogen. The current question asks how that enzyme is formed.'
  ]:[
    'IXa is already active. Identify the cofactor for this branch. The tissue-factor partner belongs to the other route.',
    'Both branches join before prothrombin changes. Identify the factor activated at that junction.',
    'Separate the initial platelet plug from its later reinforcement. Which event depends on thrombin generation?'
  ])[index];
  if(section==='17.10')return 'Distinguish iron export, red-cell production and T-cell development. Which process does this preparation change?';
  if(section==='20.1')return 'Locate the starting vessel first. Follow only connections still open downstream of the cell.';
  if(section==='19.5')return 'Trace the tube from its inflow to its outflow. Compare the region in the prompt with its normal chamber or great-vessel destination.';
  return 'Decide whether the initial disturbance affects volume, pump contraction, vascular tone or an obstruction to flow.';
}

export function mountCirculationPractical(host,section,store){
  const station=circulationPracticals[section],progress=openCaseProgress(station,store);
  function draw(focus=false){
    const current=progress.index,sample=station.cases[current],run=progress.run,index=run.position,q=sample.steps[index];
    const complete=!q,attempts=run.responses[index]||[],solved=attempts.includes(0);
    const trailAnswers=sample.steps.slice(0,index+Number(solved)).map(s=>s.right);
    const visual=sample.waves?heartStrip(sample.waves):section==='20.1'?capillaryBed(current,trailAnswers.length>0)+bedDescription:section==='18.5'?branchMap(current,trailAnswers):'';
    const trail=trailAnswers.length?`<ol class="curr-trail" aria-label="Completed decisions">${trailAnswers.map(answer=>`<li>${answer}</li>`).join('')}</ol>`:'';
    const optionList=station.cases.map((c,i)=>`<option value="${i}" ${i===current?'selected':''}>${c.name}${progress.at(i).position>=c.steps.length?' · completed':''}</option>`).join('');
    const next=station.cases.findIndex((s,i)=>i!==current&&progress.at(i).position<s.steps.length);
    host.innerHTML=`<section class="curr-practical"><h2>${station.title}</h2>
      ${station.cases.length>1?`<label>Preparation <select data-curr-case>${optionList}</select></label>`:''}<p>${sample.intro}</p>${visual}${trail}
      ${complete?`<h3 tabindex="-1" data-curr-heading>Preparation complete</h3><p>${sample.steps.at(-1).why}</p><div class="course-actions">${next>=0?'<button data-curr-next-case>Next preparation</button>':''}<a class="course-link" href="#ap2-lesson-${section}/check">Check recall</a></div>`:
        `<small>Decision ${index+1} of ${sample.steps.length}</small><h3 data-curr-heading tabindex="-1">${q.ask}</h3><div class="course-actions curr-options">${shuffle(q.options.map((_,i)=>i)).map(i=>`<button type="button" data-curr-option="${i}" ${solved||attempts.includes(i)?'disabled':''}>${q.options[i]}</button>`).join('')}</div><p role="status" data-curr-feedback></p><button data-curr-advance ${solved?'':'hidden'}>${index===sample.steps.length-1?'Finish preparation':'Continue'}</button>`}${station.figure?`<p><a class="course-link" href="#ap2-lesson-${section}/figures/${station.figure}">OpenStax Figure ${station.figure}</a></p>`:''}${index||attempts.length?'<button type="button" data-curr-again>Start this preparation over</button>':''}</section>`;
    if(focus)host.querySelector('[data-curr-heading]').focus({preventScroll:true});
    const select=host.querySelector('[data-curr-case]');
    if(select)select.onchange=()=>{progress.select(Number(select.value));draw(true);};
    const again=host.querySelector('[data-curr-again]');
    if(again)again.onclick=()=>{progress.reset();draw(true);};
    if(complete){
      const advance=host.querySelector('[data-curr-next-case]');
      if(advance)advance.onclick=()=>{progress.select(next);draw(true);};
      return;
    }
    const buttons=host.querySelectorAll('[data-curr-option]'),advance=host.querySelector('[data-curr-advance]'),feedback=host.querySelector('[data-curr-feedback]');
    const hint=i=>circulationHint(section,current,index,q.options[i]);
    if(solved)feedback.textContent='Correct. '+q.why;
    else if(attempts.length)feedback.textContent=hint(attempts.at(-1));
    for(const button of buttons)button.onclick=()=>{
      const i=Number(button.dataset.currOption);
      progress.answer(index,i);
      if(i!==0){button.disabled=true;feedback.textContent=hint(i);return;}
      for(const b of buttons)b.disabled=true;
      if(section==='18.5')host.querySelector('.curr-plot').outerHTML=branchMap(current,[...trailAnswers,q.right]);
      if(section==='20.1')host.querySelector('.curr-plot').outerHTML=capillaryBed(current,true);
      feedback.textContent='Correct. '+q.why;advance.hidden=false;advance.focus({preventScroll:true});
    };
    advance.onclick=()=>{progress.advance(index+1);draw(true);};
  }
  draw();
}
