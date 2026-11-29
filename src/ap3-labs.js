import { absorption, digestiveRoutes, drainage, nephron, sperm } from './ap3-labs-routes.js';
import { antibody, breathing, ventilation, spirometry, gradeVolumeTrace, fedFast, heat, excretion, waterShift } from './ap3-labs-experiments.js';
import { acidBase, lymphTissue, foodEnergy, ovarian, development, birth, pedigree } from './ap3-labs-evidence.js';
import { intestinalTissue, gasSurface, gonadField, cleavageFields } from './ap3-labs-fields.js';
import { springLabTutorContext } from './ap3-labs-tutor.js';
import { collectingDuct,renderCollectingDuct } from './ap3-labs-kidney.js';
import {immuneRecognition,oxygenCarriage,gutWall,gastricGlands,lipidJourney,alanineFates} from './ap3-labs-immune-fuel.js';
import {immuneDisorders,altitude,lungDevelopment} from './ap3-labs-immune-respiratory.js';
import { filtrationPressure,renalSignals,compensation,electrolyteRoles } from './ap3-renal-fluid-cases.js';
import { ductSignals,gameteTimeline,familyEvidence,pregnancyLabor } from './ap3-reproduction-development-cases.js';
import springFigures from './ap3-figures.json' with {type:'json'};
import { renderMechanismTransfer,mountMechanismTransfer } from './mechanism-transfer.js';
import { getTutorAssessmentMode } from './learning-context.js';
import {innate,surveillance,digestion,coupling,glucose,autoregulation,fertilization,fetalDevelopment} from './ap3-aligned-cases.js';
import {restoreCaseProgress,saveCaseProgress} from './ap3-lab-progress.js';

export const chapterLabs = {
  21: [drainage, lymphTissue, antibody, immuneRecognition, immuneDisorders, innate, surveillance],
  22: [breathing, ventilation, spirometry, gasSurface, oxygenCarriage, altitude, lungDevelopment],
  23: [absorption, digestiveRoutes, intestinalTissue, gutWall, gastricGlands, lipidJourney, digestion],
  24: [fedFast, heat, foodEnergy, alanineFates, coupling, glucose],
  25: [nephron, excretion, collectingDuct, filtrationPressure, renalSignals, autoregulation],
  26: [waterShift, acidBase, compensation, electrolyteRoles],
  27: [ovarian, sperm, gonadField, ductSignals, gameteTimeline],
  28: [development, birth, pedigree, cleavageFields, familyEvidence, pregnancyLabor, fertilization, fetalDevelopment],
};

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function renderTable({ caption, headers, rows }) {
  return '<div class="ap2-table-wrap"><table><caption>'+escapeText(caption)+'</caption><thead><tr>'+
    headers.map(h=>'<th scope="col">'+escapeText(h)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map(cell=>'<td>'+escapeText(cell)+'</td>').join('')+'</tr>').join('')+
    '</tbody></table></div>';
}

// Show measurements only at observed times and preserve their true spacing.
// The adjacent HTML table supplies the same values to screen-reader users.
export function renderPlot({ x, y, rows, ymin, ymax, series, frameTimes, measureExtrema }, cursor = -1, marks={}) {
  const left=56, right=390, top=20, bottom=130;
  const xmin=rows[0][0], xmax=rows.at(-1)[0];
  const measured=rows.flatMap(r=>r.slice(1)), min=ymin??Math.min(0,...measured);
  const max=ymax ?? Math.max(0,...measured);
  const px=v=>left+(right-left)*(v-xmin)/(xmax-xmin||1);
  const py=v=>bottom-(bottom-top)*(v-min)/(max-min||1);
  const ticks=min<0?[min,0,max]:[min,(min+max)/2,max];
  const labels=series||[y];
  const dashes=['','7 3','2 3'];
  const colors=['currentColor','#578cd0','#ba7e3c'];
  const lines=labels.map((_,index)=>{
    const points=rows.map(r=>px(r[0])+','+py(r[index+1])).join(' ');
    return '<polyline points="'+points+'" fill="none" stroke="'+colors[index]+'" stroke-width="2.4" stroke-dasharray="'+dashes[index]+'"/>'+
      rows.map((r,i)=>{
        const cx=px(r[0]),cy=py(r[index+1]);
        const marked=measureExtrema&&(i===marks.peak||i===marks.trough);
        return '<circle cx="'+cx+'" cy="'+cy+'" r="'+(marked?'5':'2.8')+'" fill="'+colors[index]+'"/>'+
          (measureExtrema?'<circle data-ap3-point="'+i+'" cx="'+cx+'" cy="'+cy+'" r="11" fill="transparent" style="cursor:pointer"/>':'');
      }).join('');
  }).join('');
  const time=frameTimes?frameTimes[cursor]:rows[cursor]?.[0];
  const marker=time===undefined?'':'<path data-event-time="'+time+'" d="M'+px(time)+' '+top+' V'+bottom+'" stroke="currentColor" stroke-width="1" stroke-dasharray="3 3" pointer-events="none"/>';
  return '<figure class="ap3-lab-plot"><figcaption>'+escapeText(y)+' by '+escapeText(x)+'</figcaption>'+
    '<svg aria-hidden="true" viewBox="0 0 408 170" style="display:block;width:100%;max-width:680px;height:auto"><g font-family="system-ui,sans-serif" font-size="11" fill="currentColor">'+
    '<path d="M'+left+' '+top+' V'+bottom+' H'+right+'" fill="none" stroke="currentColor"/>'+
    (min<0?'<path d="M'+left+' '+py(0)+' H'+right+'" stroke="currentColor" opacity=".45"/>':'')+
    [...new Set(ticks)].map(v=>'<text x="'+(left-8)+'" y="'+(py(v)+4)+'" text-anchor="end">'+v+'</text>').join('')+
    rows.map(r=>'<text x="'+px(r[0])+'" y="'+(bottom+15)+'" text-anchor="middle">'+r[0]+'</text>').join('')+
    '<text x="218" y="165" text-anchor="middle">'+escapeText(x)+'</text>'+lines+marker+'</g></svg>'+
    (series?'<small>'+series.map((s,i)=>escapeText(s)+' ('+['solid','long dash','short dash'][i]+')').join(' · ')+'</small>':'')+'</figure>';
}

function selectOptions(values, selected=0) {
  return values.map((value,i)=>'<option value="'+i+'"'+(i===selected?' selected':'')+'>'+escapeText(value)+'</option>').join('');
}

function renderField(media) {
  const [fullWidth,fullHeight]=media.size;
  const url='assets/ap3-figures/'+media.figure+'.webp';
  const pins=(media.markers||[]).map(([x,y],i)=>'<g data-ap3-field-marker="'+i+'" style="cursor:pointer"><circle cx="'+x+'" cy="'+y+'" r="16" fill="transparent"/><circle cx="'+x+'" cy="'+y+'" r="9" fill="#192e36" stroke="white" stroke-width="1.5"/><text x="'+x+'" y="'+(y+4)+'" font-size="11" text-anchor="middle" fill="white">'+String.fromCharCode(65+i)+'</text></g>').join('');
  return '<figure class="ap3-lab-field"><svg role="img" aria-label="'+escapeText(media.description)+
    '" viewBox="'+media.box.join(' ')+'" style="display:block;width:100%;max-width:480px;height:auto">'+
    '<image href="'+url+'" x="0" y="0" width="'+fullWidth+'" height="'+fullHeight+'"/>'+pins+'</svg>'+
    '<figcaption>'+escapeText(media.kind)+' · OpenStax, Anatomy and Physiology 2e, figure '+media.figure+
    '. '+escapeText(media.credit)+' <a href="#ap3-lesson-'+media.section+'/figures/'+media.figure+'">Full figure and attribution</a></figcaption></figure>';
}

function defaults(activity) {
  return Object.fromEntries((activity.controls||[]).map(control=>[control.key,control.initial??0]));
}

function makeState(list, activityIndex = 0, settings={}) {
  activityIndex = Number(activityIndex);
  if(!Number.isInteger(activityIndex) || !list[activityIndex]) activityIndex = 0;
  const activity=list[activityIndex];
  const values=defaults(activity);
  for(const control of activity.controls||[]){
    const value=settings[control.key];
    const allowed=control.labels?Number.isInteger(value)&&value>=0&&value<control.labels.length:
      Number.isFinite(value)&&value>=control.min&&value<=control.max&&Math.abs((value-control.min)/control.step-Math.round((value-control.min)/control.step))<1e-6;
    if(allowed)values[control.key]=value;
  }
  return { activityIndex, route:Number.isInteger(settings.route)&&activity.routes?.[settings.route]?settings.route:0,
    step:0, routeCorrect:false, routeChoice:null,values,choice:null, responses:[],frame:0,marks:{next:'peak'} };
}

function studySettings(activity,state){
  if(activity.routes)return state.route?{route:state.route}:{};
  const initial=defaults(activity);
  return Object.fromEntries(Object.entries(state.values).filter(([key,value])=>value!==initial[key]));
}

function controlsFor(activity,state) {
  if(activity.routes) return '<label class="ap3-select">Route <select data-ap3-route>'+
    selectOptions(activity.routes.map(r=>r.label),state.route)+'</select></label>';
  return activity.controls.map(c=>{
    if(c.labels) return '<label class="ap3-select">'+escapeText(c.label)+' <select data-ap3-control="'+c.key+'">'+
      selectOptions(c.labels,Number(state.values[c.key]))+'</select></label>';
    return '<label class="ap3-lab-slider">'+escapeText(c.label)+' <output data-ap3-value="'+c.key+'">'+
      escapeText(state.values[c.key]+' '+c.unit)+'</output><input type="range" data-ap3-control="'+c.key+'" min="'+c.min+'" max="'+c.max+
      '" step="'+c.step+'" value="'+state.values[c.key]+'" aria-valuetext="'+escapeText(state.values[c.key]+' '+c.unit)+'"></label>';
  }).join('');
}

function optionsHtml(choices, position, locked, selected) {
  const display=choices.map((label,i)=>({label,index:i}));
  const rotation=position%display.length;
  const ordered=display.slice(rotation).concat(display.slice(0,rotation));
  return '<div class="ap2-answers">'+ordered.map(({label,index})=>
    '<button type="button" data-ap3-choice="'+index+'"'+(locked?' disabled':'')+
    (selected===index?' aria-pressed="true"':'')+'>'+escapeText(label)+'</button>').join('')+'</div>';
}

function traceBody(activity,state) {
  const route=activity.routes[state.route];
  const completed=route.steps.slice(0,state.step+(state.routeCorrect?1:0));
  const trace=(activity.media?renderField(activity.media):'')+'<p><strong>Starting point</strong> · '+escapeText(route.start)+'</p>'+
    (completed.length?'<ol aria-label="Confirmed route">'+completed.map(s=>'<li>'+escapeText(s[0])+'</li>').join('')+'</ol>':'');
  if(state.step===route.steps.length) {
    return {evidence:trace,answer:'<h3 data-ap3-focus tabindex="-1">Route complete</h3><button type="button" data-ap3-reset>Trace again with the route hidden</button>'};
  }
  const step=route.steps[state.step], locked=state.routeCorrect;
  const feedback=state.routeChoice===null?'':locked?'Correct. '+step[3]:route.prompts?'Use the finding and your last confirmed choice to try again.':'Reconsider the direction of travel from the last confirmed structure and try again.';
  const location=state.step?route.steps[state.step-1][0]:route.start;
  return {evidence:trace,answer:'<p class="spring-position">'+escapeText(location)+'</p><h3 data-ap3-focus tabindex="-1">'+escapeText(route.prompts?.[state.step]||'Choose the next stop')+'</h3>'+
    optionsHtml(step.slice(0,3),state.activityIndex+state.step+state.route+1,locked,state.routeChoice)+
    '<p role="status">'+escapeText(feedback)+'</p>'+
    (locked?'<button type="button" data-ap3-next>'+(state.step+1===route.steps.length?'See completed route':'Continue route')+'</button>':'')};
}

function frameBody(data,index) {
  const [label,detail]=data.frames[index];
  return '<p><strong>'+escapeText(label)+'</strong></p><p>'+escapeText(detail)+'</p>';
}

function resultIllustration(activity,data){
  const id=data.figure||activity.figure,figure=springFigures.figures[id];
  if(!figure||data.nextDecision)return '';
  const title=escapeText(figure.title),section=springFigures.sections[activity.section]?.includes(id)?activity.section:figure.section;
  return '<details class="ap3-result-art"><summary>See the textbook diagram · '+title+'</summary><figure>'+
    '<img loading="lazy" src="assets/ap3-figures/'+escapeText(id)+'.webp" alt="'+escapeText(figure.alt)+'" style="width:100%;max-height:18rem;object-fit:contain;background:#fafaf4">'+
    '<figcaption>OpenStax, Anatomy and Physiology 2e · Fig. '+escapeText(id)+' · '+title+'. '+escapeText(figure.credit||'')+
    ' <a href="#ap3-lesson-'+escapeText(section)+'/figures/'+escapeText(id)+'">Focus figure and view credits</a> · <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer">CC BY-NC-SA 4.0</a></figcaption></figure></details>';
}

function markVolumes(plot,marks,locked=false){
  const {rows}=plot;
  const picked=key=>'<label>'+ (key==='peak'?'Peak':'Trough')+' <select data-ap3-measure="'+key+'"'+(locked?' disabled':'')+'><option value="">Choose time</option>'+
    rows.map(([t,v],i)=>'<option value="'+i+'"'+(marks[key]===i?' selected':'')+'>'+t+' s · '+v+' L</option>').join('')+'</select></label>';
  const message=locked?'Measurements submitted.':'Mark the highest and lowest points. Tap the trace to mark the '+marks.next+', or use the time selectors. Calculate peak minus trough to the nearest 0.1 L.';
  return '<fieldset><legend>Measure the excursion</legend><div class="course-actions">'+picked('peak')+picked('trough')+
    '<label>Your excursion (L) <input data-ap3-excursion type="number" inputmode="decimal" step="0.1" value="'+escapeText(marks.excursion??'')+'"'+(locked?' disabled':'')+'></label></div><p role="status" data-measure-prompt>'+message+'</p></fieldset>';
}

function volumeVerdict(data,state){
  const g=gradeVolumeTrace(data.plot,state.marks,state.choice);
  const line=(ok,label,detail)=>'<li>'+label+' · '+(ok?'Correct':'Review')+'. '+detail+'</li>';
  return '<strong>'+(g.peak&&g.trough&&g.excursion&&g.quantity?'Correct.':'Review your measurement.')+'</strong><ul>'+
    line(g.peak,'Peak','The highest measured volume is +'+g.high.toFixed(1)+' L.')+
    line(g.trough,'Trough','The lowest measured volume is '+g.low.toFixed(1)+' L.')+
    line(g.excursion,'Excursion',g.high.toFixed(1)+' − ('+g.low.toFixed(1)+') = '+(g.high-g.low).toFixed(1)+' L.')+
    line(g.quantity,'Quantity','The difference is vital capacity.')+'</ul>'+escapeText(data.why);
}

function experimentBody(activity,state) {
  const data=activity.run(state.values,state.responses), locked=state.choice!==null;
  const responses=state.responses.length?'<details><summary>Earlier decisions · '+state.responses.filter(c=>c===0).length+' of '+state.responses.length+' correct</summary><ol>'+
    state.responses.map((pick,i)=>{
      const prior=activity.run(state.values,state.responses.slice(0,i));
      return '<li>'+escapeText(prior.question)+' · '+escapeText(prior.choices[pick])+' · '+(pick===0?'Correct':'Review: '+escapeText(prior.choices[0]))+'</li>';
    }).join('')+'</ol></details>':'';
  const hash=activity.title.length+state.responses.length+Object.values(state.values).reduce((sum,v)=>sum+Math.round(Number(v)*10),0);
  const visual=(data.media?renderField(data.media):'')+
    (data.duct?renderCollectingDuct(data.duct,locked):'')+
    (data.plot?'<div data-ap3-observed-plot>'+renderPlot(data.plot,locked?state.frame:-1,state.marks)+'</div>':'');
  const table=renderTable(data.observation);
  const evidence=(visual?'<div class="spring-evidence-switch" role="group" aria-label="Evidence view"><button type="button" data-spring-medium="visual">'+(data.plot?'Graph':'Figure')+'</button><button type="button" data-spring-medium="table">Data table</button></div><div data-spring-visual>'+visual+'</div><div data-spring-table>'+table+'</div>':table)+
    (data.plot?.measureExtrema?'<div data-ap3-measure-tool>'+markVolumes(data.plot,state.marks,locked)+'</div>':'')+
    responses+(data.note?'<p>'+escapeText(data.note)+'</p>':'');
  const first=state.first?.[state.responses.length];
  const hint=data.hint&&!locked?state.hintUsed?'<p role="status">Hint · '+escapeText(data.hint)+'</p>':'<button type="button" data-ap3-hint>Give me a hint</button>':'';
  const caseStatus=activity.rememberCase?'<p class="spring-position">'+(state.resumed?'Resumed · ':'')+'Decision '+(state.responses.length+1)+'</p>':'';
  const calculations=data.calculations?'<fieldset><legend>Calculate fresh-air delivery</legend><p>Dead space per breath · '+data.dead+' mL. Give each result in L/min to two decimal places.</p>'+
    data.calculations.map(([letter,volume,rate,expected])=>{
      const value=state.marks[letter]??'';
      const grade=locked?' · '+(Math.abs(Number(value)-expected)<0.00501?'Correct':'Review')+' · ('+volume+' − '+data.dead+') × '+rate+' ÷ 1,000 = '+expected.toFixed(2)+' L/min':'';
      return '<label style="display:block">'+letter+' · '+volume+' mL × '+rate+'/min <input data-ap3-air="'+letter+'" type="number" step="0.01" min="0" inputmode="decimal" value="'+escapeText(value)+'"'+(locked?' disabled':'')+'> '+grade+'</label>';
    }).join('')+'<p data-ap3-air-status role="status"></p></fieldset>':'';
  const answer=caseStatus+calculations+'<h3>'+escapeText(data.question)+'</h3>'+optionsHtml(data.choices,hash,locked,state.choice)+hint+
    '<div role="status" data-ap3-verdict tabindex="-1">'+(locked?
      (data.plot?.measureExtrema?volumeVerdict(data,state):'<p><strong>'+(state.choice===0?'Correct.':'Expected prediction · '+escapeText(data.choices[0])+'.')+'</strong> '+escapeText(data.why)+'</p>')+
      (first?'<p>First response · '+escapeText(data.choices[first.choice])+' · '+(first.choice===0?'correct':'review')+(first.helped?' with a hint':' without the lab hint')+'. '+
        (first.choice!==0?'<a href="#ap3-progress/note-'+activity.section+'-'+state.values.trial+'-'+state.responses.length+'">Edit my study note</a>':'')+'</p>':'')+
      (state.responses.length&&!data.nextDecision?'<p>Case complete · '+(state.responses.filter(pick=>pick===0).length+Number(state.choice===0))+' of '+(state.responses.length+1)+' decisions correct.</p>':''):'')+'</div>'+
    (locked?(data.result?renderTable(data.result):'')+resultIllustration(activity,data)+
      (data.plotAfter?'<div data-ap3-result-plot>'+renderPlot(data.plotAfter,state.frame)+'</div>':'')+
      '<label class="ap3-lab-slider">Inspect the result <input type="range" data-ap3-frame min="0" max="'+(data.frames.length-1)+
      '" step="1" value="'+state.frame+'" aria-valuetext="'+escapeText(data.frames[state.frame][0])+'"></label>'+
      '<div data-ap3-frame-text aria-live="polite">'+frameBody(data,state.frame)+'</div>'+
      (data.nextDecision?'<button type="button" class="course-primary" data-ap3-decision-next>'+escapeText(data.nextDecision)+'</button>':'')+
      '<button type="button" data-ap3-reset>'+(state.responses.length||data.nextDecision?'Restart case':'Repeat this prediction')+'</button>'+
      (activity===collectingDuct||activity.rememberCase?' <button type="button" data-ap3-discuss>Discuss my result</button>':'')+
      (activity.nextTrial?' <button type="button" data-ap3-new-trial>Try another condition</button>':''):'');
  return {evidence,answer};
}

function bodyContent(activity,state) {
  return activity.routes?traceBody(activity,state):experimentBody(activity,state);
}

function activityContent(activity,state) {
  const {evidence,answer}=bodyContent(activity,state);
  return '<h2 class="spring-lab-title">'+escapeText(activity.title)+'</h2><div class="spring-lab-panes" role="group" aria-label="Activity workspace"><button type="button" data-spring-pane="question">Question</button><button type="button" data-spring-pane="evidence">Evidence &amp; settings</button></div>'+
    '<div data-ap3-lab-body class="spring-lab-columns"><section class="spring-lab-evidence" aria-label="Evidence and settings"><p>'+escapeText(activity.intro)+'</p>'+
    '<div class="course-actions">'+controlsFor(activity,state)+'</div><div data-spring-observations>'+evidence+'</div></section>'+
    '<section class="spring-lab-question" aria-label="Question and feedback"><div data-spring-question>'+answer+'</div>'+
    (activity===collectingDuct?renderMechanismTransfer('collecting-duct'):activity===autoregulation?renderMechanismTransfer('renal-autoregulation'):'')+
    '<p><a href="#ap3-lesson-'+activity.section+'">Review lesson '+activity.section+'</a></p></section></div>';
}

export function renderLab(chapterId,initialIndex=0,settings={}) {
  const list=chapterLabs[chapterId];
  if(!list)return '';
  const state=makeState(list,initialIndex,settings);
  return '<label class="ap3-select">Activity <select data-ap3-activity>'+selectOptions(list.map(a=>a.title),state.activityIndex)+'</select></label>'+
    '<div data-ap3-lab-activity>'+activityContent(list[state.activityIndex],state)+'</div>';
}

export function mountLab(root,chapterId,initialIndex=0,onContext,{settings={},onNavigate,store}={}) {
  const list=chapterLabs[chapterId];
  if(!root||!list)return;
  let state=makeState(list,initialIndex,settings);
  const controller=new AbortController();
  const listener={signal:controller.signal};
  const current=()=>list[state.activityIndex];
  const body=()=>root.querySelector('[data-ap3-lab-body]');
  const restoreCase=()=>restoreCaseProgress(current(),state,store);
  const saveCase=()=>saveCaseProgress(current(),state,store);
  const publish=()=>onContext?.(springLabTutorContext(chapterId,current(),state));
  function syncWorkspace(){
    for(const button of root.querySelectorAll('[data-spring-pane]'))button.setAttribute('aria-pressed',String(button.dataset.springPane===(root.dataset.pane||'question')));
    const table=root.dataset.medium==='table';
    for(const button of root.querySelectorAll('[data-spring-medium]'))button.setAttribute('aria-pressed',String((button.dataset.springMedium==='table')===table));
    const visual=body().querySelector('[data-spring-visual]'),numbers=body().querySelector('[data-spring-table]');
    if(visual&&numbers){visual.hidden=table;numbers.hidden=!table;}
  }
  const refreshBody=()=>{
    const {evidence,answer}=bodyContent(current(),state);
    body().querySelector('[data-spring-observations]').innerHTML=evidence;
    body().querySelector('[data-spring-question]').innerHTML=answer;
    syncWorkspace();publish();
  };
  const navigate=()=>onNavigate?.(state.activityIndex,studySettings(current(),state));
  const mountTransfer=()=>{
    syncWorkspace();
    if(current()===collectingDuct)mountMechanismTransfer(root,'collecting-duct',store);
    if(current()===autoregulation)mountMechanismTransfer(root,'renal-autoregulation',store);
  };
  function mark(key,index,focus){
    const plot=current().run(state.values).plot;
    if(!plot?.measureExtrema||state.choice!==null)return;
    if(Number.isInteger(index)&&plot.rows[index])state.marks[key]=index;
    else delete state.marks[key];
    state.marks.next=key==='peak'?'trough':'peak';
    root.querySelector('[data-ap3-observed-plot]').innerHTML=renderPlot(plot,state.choice===null?-1:state.frame,state.marks);
    root.querySelector('[data-ap3-measure-tool]').innerHTML=markVolumes(plot,state.marks);
    publish();
    if(focus)root.querySelector('[data-ap3-measure="'+key+'"]').focus({preventScroll:true});
  }
  restoreCase();
  if(state.resumed)root.querySelector('[data-ap3-lab-activity]').innerHTML=activityContent(current(),state);
  mountTransfer();publish();

  function updateControl(input) {
    const key=input.dataset.ap3Control;
    const control=current().controls.find(c=>c.key===key);
    if(!control)return;
    state.values[key]=Number(input.value);
    state.choice=null;state.responses=[];state.frame=0;state.marks={next:'peak'};
    restoreCase();
    if(!control.labels) {
      const value=input.value+' '+control.unit;
      root.querySelector('[data-ap3-value="'+key+'"]').textContent=value;
      input.setAttribute('aria-valuetext',value);
    }
    refreshBody();
  }

  root.addEventListener('change',event=>{
    const target=event.target;
    if(target.matches('[data-ap3-activity]')){
      state=makeState(list,Number(target.value));
      restoreCase();
      root.querySelector('[data-ap3-lab-activity]').innerHTML=activityContent(current(),state);
      mountTransfer();
      publish();navigate();
    }else if(target.matches('[data-ap3-route]')){
      state.route=Number(target.value);state.step=0;state.routeCorrect=false;state.routeChoice=null;
      refreshBody();navigate();
    }else if(target.matches('select[data-ap3-control]')){
      updateControl(target);navigate();
    }else if(target.matches('input[data-ap3-control]')){
      navigate();
    }else if(target.matches('[data-ap3-measure]')){
      mark(target.dataset.ap3Measure,target.value===''?null:Number(target.value),true);
    }
  },listener);

  root.addEventListener('input',event=>{
    const target=event.target;
    if(target.matches('[data-ap3-air]')){state.marks[target.dataset.ap3Air]=target.value;publish();return;}
    if(target.matches('[data-ap3-excursion]')){state.marks.excursion=target.value;publish();}
    if(target.matches('input[data-ap3-control]'))updateControl(target);
    if(!target.matches('[data-ap3-frame]'))return;
    state.frame=Number(target.value);
    saveCase();
    const data=current().run(state.values,state.responses);
    target.setAttribute('aria-valuetext',data.frames[state.frame][0]);
    root.querySelector('[data-ap3-frame-text]').innerHTML=frameBody(data,state.frame);
    if(data.plot)root.querySelector('[data-ap3-observed-plot]').innerHTML=renderPlot(data.plot,state.frame,state.marks);
    if(data.plotAfter)root.querySelector('[data-ap3-result-plot]').innerHTML=renderPlot(data.plotAfter,state.frame);
    publish();
  },listener);

  root.addEventListener('click',event=>{
    const region=event.target.closest('[data-ap3-field-marker]');
    if(region&&current()===intestinalTissue&&state.choice===null){
      const trial=current().run(state.values,state.responses);
      const label='Region '+String.fromCharCode(65+Number(region.dataset.ap3FieldMarker));
      const choice=body().querySelector('[data-ap3-choice="'+trial.choices.indexOf(label)+'"]');
      if(choice){root.dataset.pane='question';choice.click();}
      return;
    }
    const point=event.target.closest('[data-ap3-point]');
    if(point){mark(state.marks.next,Number(point.dataset.ap3Point),false);return;}
    const button=event.target.closest('button');
    if(!button||button.disabled)return;
    if(button.dataset.springPane){root.dataset.pane=button.dataset.springPane;syncWorkspace();return;}
    if(button.dataset.springMedium){root.dataset.medium=button.dataset.springMedium;syncWorkspace();return;}
    const isRoute=!!current().routes;
    if(button.hasAttribute('data-ap3-hint')&&state.choice===null){
      state.hintUsed=true;saveCase();refreshBody();body().querySelector('[data-ap3-choice]')?.focus();return;
    }
    if(button.hasAttribute('data-ap3-choice')){
      const choice=Number(button.dataset.ap3Choice);
      if(current()===ventilation){
        const fields=[...root.querySelectorAll('[data-ap3-air]')];
        const missing=fields.find(field=>!Number.isFinite(field.valueAsNumber)||field.valueAsNumber<0);
        if(missing){root.querySelector('[data-ap3-air-status]').textContent='Enter a nonnegative calculation for both patterns before choosing.';missing.focus();return;}
        for(const field of fields)state.marks[field.dataset.ap3Air]=field.value;
      }
      if(current()===spirometry){
        const missing=['peak','trough'].find(key=>!Number.isInteger(state.marks[key]));
        const field=missing?body().querySelector('[data-ap3-measure="'+missing+'"]'):body().querySelector('[data-ap3-excursion]');
        if(missing||field.value===''||!Number.isFinite(field.valueAsNumber)){
          body().querySelector('[data-measure-prompt]').textContent=missing?'Select the '+missing+' before checking your answer.':'Enter your calculated excursion in liters.';
          root.dataset.pane='evidence';syncWorkspace();field.focus();return;
        }
        state.marks.excursion=field.value;
      }
      if(isRoute){
        state.routeChoice=choice;state.routeCorrect=choice===0;
      }else state.choice=choice;
      saveCase();refreshBody();
      const focus=isRoute?(state.routeCorrect?'[data-ap3-next]':'[data-ap3-choice="'+choice+'"]'):'[data-ap3-verdict]';
      body().querySelector(focus)?.focus();
    }else if(button.hasAttribute('data-ap3-decision-next')&&state.choice!==null){
      state.responses.push(state.choice);state.choice=null;state.frame=0;
      state.hintUsed=false;saveCase();
      refreshBody();body().querySelector('[data-ap3-choice]')?.focus();
    }else if(button.hasAttribute('data-ap3-next')&&state.routeCorrect){
      state.step++;state.routeCorrect=false;state.routeChoice=null;
      refreshBody();body().querySelector('[data-ap3-focus]')?.focus();
    }else if(button.hasAttribute('data-ap3-discuss')&&(current()===collectingDuct||current().rememberCase)&&state.choice!==null&&getTutorAssessmentMode()!=='exam'){
      publish();
      document.querySelector('#tutor-launch')?.click();
    }else if(button.hasAttribute('data-ap3-new-trial')&&current().nextTrial){
      state=makeState(list,state.activityIndex,current().nextTrial(state.values));
      restoreCase();
      root.querySelector('[data-ap3-lab-activity]').innerHTML=activityContent(current(),state);
      mountTransfer();
      publish();navigate();body().querySelector('[data-ap3-choice]')?.focus();
    }else if(button.hasAttribute('data-ap3-reset')){
      state.responses=[];
      state.step=0;state.routeCorrect=false;state.routeChoice=null;state.choice=null;state.frame=0;state.marks={next:'peak'};
      state.hintUsed=false;state.resumed=false;saveCase();
      refreshBody();body().querySelector('[data-ap3-choice]')?.focus();
    }
  },listener);
  return ()=>controller.abort();
}
