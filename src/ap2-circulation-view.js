import {circulationPracticals} from './ap2-circulation-practicals.js';
import {shuffle} from './ap2-practical-session.js';

function heartStrip({p,qrs,reversed}){
  const x=t=>22+96*t,base=81;
  const bump=(t,c,width,amplitude)=>amplitude*Math.exp(-.5*((t-c)/width)**2);
  function voltage(t){
    return p.reduce((sum,v)=>sum+bump(t,v+.044,.021,8),0)+qrs.reduce((sum,v)=>sum+
      bump(t,v+.012,.006,-6)+bump(t,v+.032,.008,34)+bump(t,v+.056,.009,-10)+bump(t,v+.24,.051,9),0);
  }
  let path='';
  for(let i=0;i<=1200;i++){const t=i/200;path+=(i?' L':'M')+x(t).toFixed(1)+' '+(base-voltage(t)).toFixed(1);}
  const pTime=p[0]+.044,qTime=qrs[2]+.032,pa=reversed?'B':'A',qa=reversed?'A':'B';
  const mark=(t,name)=>`<path d="M${x(t)} 28 V${base-voltage(t)-5}" stroke="#945337" stroke-dasharray="3 2"/><text x="${x(t)}" y="23">${name}</text>`;
  const label='Six-second ECG with marked deflections A and B. Wave timings are available below.';
  const grid=Array.from({length:31},(_,i)=>`<path d="M${x(i/5)} 34v74" stroke="${i%5?'#e6dad3':'#bba59a'}"/>`).join('');
  const ticks=Array.from({length:7},(_,i)=>`<text x="${x(i)}" y="132">${i} s</text>`).join('');
  const times=list=>list.map(t=>t.toFixed(2)).join(', ');
  return `<svg class="curr-plot" viewBox="0 0 620 144" role="img" aria-label="${label}"><g fill="#214840" text-anchor="middle" font-size="15" font-family="system-ui">${grid}${ticks}<path d="${path}" stroke="#164d49" stroke-width="2.4" fill="none"/>${mark(pTime,pa)}${mark(qTime,qa)}</g></svg>
    <details><summary>Read the deflection timings</summary><p>Small rounded deflections begin at ${times(p)} s. Sharp complexes begin at ${times(qrs)} s. A marks the ${reversed?'third sharp complex':'first small rounded deflection'} and B marks the ${reversed?'first small rounded deflection':'third sharp complex'}.</p></details>`;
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

export function mountCirculationPractical(host,section){
  const station=circulationPracticals[section];
  let current=0;
  const runs=station.cases.map(()=>({answers:[],order:[],tried:new Set()}));
  function draw(focus=false){
    const sample=station.cases[current],run=runs[current],index=run.answers.length,q=sample.steps[index];
    const complete=!q;
    if(q&&!run.order.length)run.order=shuffle(q.options);
    const visual=sample.waves?heartStrip(sample.waves):section==='20.1'?capillaryBed(current,index>0)+bedDescription:section==='18.5'?branchMap(current,run.answers):'';
    const trail=run.answers.length?`<ol class="curr-trail" aria-label="Completed decisions">${run.answers.map(answer=>`<li>${answer}</li>`).join('')}</ol>`:'';
    const optionList=station.cases.map((c,i)=>`<option value="${i}" ${i===current?'selected':''}>${c.name}${runs[i].answers.length===c.steps.length?' · completed':''}</option>`).join('');
    const next=station.cases.findIndex((s,i)=>i!==current&&runs[i].answers.length<s.steps.length);
    host.innerHTML=`<section class="curr-practical"><h2>${station.title}</h2>
      ${station.cases.length>1?`<label>Preparation <select data-curr-case>${optionList}</select></label>`:''}<p>${sample.intro}</p>${visual}${trail}
      ${complete?`<h3 tabindex="-1" data-curr-heading>Preparation complete</h3><p>${sample.steps.at(-1).why}</p><div class="course-actions">${next>=0?'<button data-curr-next-case>Next preparation</button>':''}<button data-curr-again>Try this preparation again</button><a class="course-link" href="#ap2-lesson-${section}/check">Check recall</a></div>`:
        `<small>Decision ${index+1} of ${sample.steps.length}</small><h3 data-curr-heading tabindex="-1">${q.ask}</h3><div class="course-actions curr-options">${run.order.map((v,i)=>`<button type="button" data-curr-option="${i}" ${run.tried.has(i)?'disabled':''}>${v}</button>`).join('')}</div><p role="status" data-curr-feedback></p><button data-curr-advance hidden>${index===sample.steps.length-1?'Finish preparation':'Continue'}</button>`}${station.figure?`<p><a class="course-link" href="#ap2-lesson-${section}/figures/${station.figure}">OpenStax Figure ${station.figure}</a></p>`:''}</section>`;
    if(focus)host.querySelector('[data-curr-heading]').focus({preventScroll:true});
    const select=host.querySelector('[data-curr-case]');
    if(select)select.onchange=()=>{current=Number(select.value);draw(true);};
    if(complete){
      const advance=host.querySelector('[data-curr-next-case]');
      if(advance)advance.onclick=()=>{current=next;draw(true);};
      host.querySelector('[data-curr-again]').onclick=()=>{runs[current]={answers:[],order:[],tried:new Set()};draw(true);};
      return;
    }
    const buttons=host.querySelectorAll('[data-curr-option]'),advance=host.querySelector('[data-curr-advance]'),feedback=host.querySelector('[data-curr-feedback]');
    for(const button of buttons)button.onclick=()=>{
      const i=Number(button.dataset.currOption),correct=run.order[i]===q.right;
      if(!correct){run.tried.add(i);button.disabled=true;feedback.textContent='Try again. '+(sample.waves?'Compare the deflections and their timing.':'Follow the starting conditions in this preparation.');return;}
      for(const b of buttons)b.disabled=true;
      run.answers.push(q.right);run.tried.clear();run.order=[];
      if(section==='18.5')host.querySelector('.curr-plot').outerHTML=branchMap(current,run.answers);
      if(section==='20.1')host.querySelector('.curr-plot').outerHTML=capillaryBed(current,true);
      feedback.textContent='Correct. '+q.why;advance.hidden=false;advance.focus({preventScroll:true});
    };
    advance.onclick=()=>draw(true);
  }
  draw();
}
