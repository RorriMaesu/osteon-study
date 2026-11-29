import {orbitalBones} from './orbital-bones.js';
import {examFigure} from './exam-figures.js';

const actionButton=(key,text)=>`<button type="button" data-choice="${key}">${text}</button>`;

// Students can identify targets with a pointer or the keyboard. Feedback stays
// alongside the same view while they compare alternatives.
function guidedSequence(root,rounds,renderRound,followup=''){
  let index=0,firstTry=0,missed=false,solved=false;
  function draw(focus=false){
    const round=rounds[index];
    solved=false;
    missed=false;
    root.innerHTML=renderRound(round,index)+`<p role="status" data-result></p><div class="control-row"><button data-next type="button" disabled>${index===rounds.length-1?'Finish':'Next →'}</button><span class="tiny">${index+1} / ${rounds.length}</span></div>`;
    const status=root.querySelector('[data-result]'),next=root.querySelector('[data-next]');
    for(const button of root.querySelectorAll('[data-choice]'))button.onclick=()=>{
      if(solved)return;
      if(button.dataset.choice!==round.key){missed=true;status.textContent=round.hint;return;}
      solved=true;
      if(!missed)firstTry++;
      status.textContent=round.explanation;
      button.setAttribute('aria-pressed','true');
      next.disabled=false;
    };
    next.onclick=()=>{
      if(++index<rounds.length){draw(true);return;}
      root.innerHTML=`<h3 tabindex="-1">Practice complete</h3><p>${firstTry} of ${rounds.length} correct on your first try.</p><button type="button" data-repeat>Practice again</button>${followup}`;
      root.querySelector('h3').focus({preventScroll:true});
      root.querySelector('[data-repeat]').onclick=()=>{index=0;firstTry=0;draw(true);};
    };
    if(focus)root.querySelector('h3')?.focus({preventScroll:true});
  }
  draw();
}

const orbitOptions=orbitalBones.map(b=>b.name).sort();
const orbitRounds=orbitalBones.map(b=>({
  key:b.name,plate:b.detail?'orbit-deep-wall':'orbit-walls',explanation:b.role,
  hint:'Trace the numbered leader to its tip. Use the position of the roof, cheek and nasal side to orient yourself.'
}));

function renderOrbit(root){
  guidedSequence(root,orbitRounds,round=>`<h3 tabindex="-1">Identify the marked orbital bone.</h3><p>Right orbit from the front. The nasal side is on your right.</p><div class="section-diagram-layout"><div class="section-diagram-media">${examFigure('source:'+round.plate,round.key)}</div><div class="control-row">${orbitOptions.map(o=>actionButton(o,o)).join('')}</div></div>`);
}

// Positions refer to native pixels in OpenStax Fig. 9.19a. Each step offers
// alternatives on the same sagittal section, with anterior on the right.
const kneeRounds=[
  {prompt:'Select the cartilage-covered posterior surface of the patella.',key:'B',
    marks:[[424,186,450,169],[390,171,434,127],[334,262,350,288]],
    hint:'Find the kneecap in front of the femur. Follow its face toward the joint.',
    explanation:'B marks the posterior articular surface of the patella. Its anterior cortex lies closer to the skin.'},
  {prompt:'Now select the femoral surface against which the patella glides.',key:'C',
    marks:[[262,176,236,142],[332,262,361,287],[381,173,343,140]],
    hint:'Follow the opposing surface across the narrow patellofemoral joint space.',
    explanation:'C marks the patellar surface on the anterior distal femur. The tibial plateau meets the femoral condyles at a different articulation.'},
];
function renderKnee(root){
  guidedSequence(root,kneeRounds,round=>{
    const marks=round.marks.map(([x,y,tx,ty],i)=>`<g><path d="M${x} ${y}L${tx} ${ty}" stroke="#142d32" stroke-width="1.4"/><circle cx="${x}" cy="${y}" r="1.8" fill="#f2b567" stroke="#122a2c"/><circle cx="${tx}" cy="${ty}" r="8" fill="#173238" stroke="#f4ca90"/><text x="${tx}" y="${ty+3.4}" text-anchor="middle" fill="white" font-size="10">${'ABC'[i]}</text></g>`).join('');
    return `<h3 tabindex="-1">${round.prompt}</h3><div class="section-diagram-layout"><figure class="section-diagram-media section-diagram-source"><svg viewBox="225 78 238 222" role="img" aria-label="Sagittal section of the right knee with three lettered pointers. Anterior is to the right."><image href="assets/figures/knee.jpg" width="1500" height="1150"/>${marks}</svg><figcaption>Right knee, sagittal section · anterior to the right. OpenStax A&amp;P 2e Fig. 9.19a · Rice University · CC BY-NC-SA 4.0 · cropped and marked.</figcaption></figure><div class="control-row">${['A','B','C'].map(o=>actionButton(o,'Surface '+o)).join('')}</div></div>`;
  },' <a href="#evidence-8.4">Try these surfaces from another view →</a>');
}

const facetRegions=[
  {name:'Cervical',tilt:30,depth:4,explanation:'Typical lower cervical facets are oblique. Their slope permits flexion, extension, side-bending and rotation. The upper two cervical joints are specialized.'},
  {name:'Thoracic',tilt:7,depth:3,explanation:'Typical mid-thoracic facets lie closer to the frontal plane. Axial rotation is freer here than in the lumbar spine. Ribs and overlapping spinous processes limit forward and backward bending.'},
  {name:'Lumbar',tilt:73,depth:3,explanation:'Typical upper lumbar superior facets face medially. Their near-sagittal alignment favors flexion and extension and limits axial rotation. Orientation varies by vertebral level.'},
];
const facetChallenges=[
  {q:'Between the thoracic and lumbar regions, which allows more axial rotation?',options:[1,2],key:1,motion:'rotation'},
  {q:'Between the thoracic and lumbar regions, which allows more forward and backward bending?',options:[1,2],key:2,motion:'bend'},
  {q:'Which of these regions has oblique facets and supports substantial neck bending and turning?',options:[0,1,2],key:0,motion:'rotation'},
];
function facetPanel(region,i){
  const mirrors=[-1,1].map(side=>`<ellipse cx="${side*27}" cy="10" rx="14" ry="${region.depth}" transform="rotate(${-side*region.tilt} ${side*27} 10)" fill="#f4b47d" stroke="#513e29" stroke-width="1.6"/>`).join('');
  return `<g transform="translate(${67+i*135} 78)"><path d="M-31 -13Q-59 3 -51 17L-34 13Q-24 25 -9 29L-3 48H3L9 29Q24 25 34 13L51 17Q59 3 31 -13L27 -2Q24 18 0 20Q-24 18 -27 -2Z" fill="#c8d5c7" stroke="#71867d"/><ellipse cy="-17" rx="32" ry="16" fill="#dce3cd" stroke="#71867d"/>${mirrors}<text y="70" fill="#e1e9e3" font-size="13" text-anchor="middle">${region.name}</text></g>`;
}
function facetMotion(region,motion){
  const rotation=motion==='rotation',angle=rotation?[23,16,3][region]:[17,4,17][region];
  const shape=rotation?'<ellipse rx="15" ry="21" fill="#e8bb89"/><path d="M0 -24l-5 7h10z" fill="#f6d3ae"/>':'<rect x="-15" y="-24" width="30" height="19" rx="4" fill="#e8bb89"/>';
  const fixed=rotation?'':'<rect x="-15" y="0" width="30" height="17" rx="4" fill="#b6c7bb"/>';
  return `<g transform="translate(${67+region*135} 45)"><path d="M0 -32V27" stroke="#779592" stroke-dasharray="3 3"/>${fixed}<g transform="rotate(${angle})" data-excursion="${angle}">${shape}</g><text y="45" font-size="12" text-anchor="middle" fill="#e1e9e3">${facetRegions[region].name}</text></g>`;
}
function renderFacets(root){
  let stage=0;
  function draw(){
    const trial=facetChallenges[stage];
    root.innerHTML=`<h3 tabindex="-1">Predict movement from the facets</h3><div class="section-diagram-layout"><figure class="section-diagram-media"><svg viewBox="0 0 405 155" role="img" aria-label="Superior views with anterior at the top. Paired highlighted facets are oblique in the neck, nearer the frontal plane in the thorax, and nearer the sagittal plane in the lumbar region."><text x="202" y="16" text-anchor="middle" fill="#b4cfc2" font-size="12">Anterior ↑ · superior view</text>${facetRegions.map(facetPanel).join('')}</svg><figcaption>Paired superior articular facets · schematic orientations of typical levels.</figcaption></figure><div><h4>${trial.q}</h4><div class="control-row">${trial.options.map(i=>actionButton(i,facetRegions[i].name)).join('')}</div><p role="status" data-result></p></div></div><div data-motion-output></div><div class="control-row"><button type="button" data-play disabled>Play comparison</button><button type="button" data-next disabled>${stage===2?'Start again':'Next prediction'}</button><a href="#motion">Open Motion Lab ↗</a></div>`;
    const result=root.querySelector('[data-result]'),play=root.querySelector('[data-play]'),next=root.querySelector('[data-next]');
    root.querySelectorAll('[data-choice]').forEach(b=>b.onclick=()=>{
      const correct=Number(b.dataset.choice)===trial.key;
      result.textContent=correct?facetRegions[trial.key].explanation:'Look again at the highlighted facets. Compare their plane and the effect of the rib cage.';
      if(correct){play.disabled=false;next.disabled=false;}
    });
    play.onclick=()=>{
      const output=root.querySelector('[data-motion-output]');
      const turning=trial.motion==='rotation';
      output.innerHTML=`<figure class="section-diagram-media"><svg viewBox="0 0 405 96" role="img" aria-label="${turning?'Qualitative comparison of regional turning from above':'Qualitative comparison of forward bending from the side'}">${facetRegions.map((v,i)=>facetMotion(i,trial.motion)).join('')}</svg><figcaption>${turning?'Superior view. The pointer turns relative to the neutral midline.':'Lateral view. The upper vertebra tilts relative to its neighbor.'} Relative excursion is illustrative.</figcaption></figure>`;
      if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
        output.querySelectorAll('[data-excursion]').forEach(g=>{
          const a=g.dataset.excursion;
          const animate=document.createElementNS('http://www.w3.org/2000/svg','animateTransform');
          for(const [key,v] of Object.entries({attributeName:'transform',type:'rotate',values:`0;${a};0;${a}`,dur:'2.4s',fill:'freeze',begin:'indefinite'}))animate.setAttribute(key,v);
          g.append(animate);animate.beginElement();
        });
      }
    };
    next.onclick=()=>{stage=(stage+1)%facetChallenges.length;draw();root.querySelector('h3').focus({preventScroll:true});};
  }
  draw();
}
export const skeletalPracticals={
  '7.2':{label:'Orbit practical',mount:renderOrbit},
  '8.4':{label:'Pair the knee surfaces',mount:renderKnee},
  '9.6':{label:'Compare spinal facets',mount:renderFacets}
};
