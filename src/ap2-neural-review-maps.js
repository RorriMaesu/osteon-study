// Figures 13.10 and 15.3 in OpenStax A&P 2e inform these schematic arrangements.
// Coordinates group relays by their position in the circuit, without implying anatomical scale.
const basal = {
  title:'Basal nuclei circuit', legend:'Arrows excite. Lines ending in a bar inhibit.',
  nodes:{
    cortex:[65,32,'Motor cortex'], striatum:[208,32,'Striatum'], gpe:[355,32,'GPe'],
    motor:[65,134,'Motor thalamus'], output:[208,134,'GPi / SNr'], stn:[355,134,'Subthalamic nucleus']
  },
  edges:[
    ['cortex','striatum',true],['striatum','gpe',false],['gpe','stn',false],
    ['striatum','output',false],['stn','output',true],['output','motor',false],['motor','cortex',true]
  ],
  cases:[
    {path:['cortex','striatum','output','motor','cortex'],pick:['striatum','output']},
    {path:['striatum','gpe','stn','output','motor'],pick:['gpe','stn']},
    {path:['stn','output','motor'],pick:[]}
  ]
};
const sympathetic = {
  title:'Sympathetic routes',legend:'Select a relay when prompted. Arrows show travel along the route.',
  nodes:{
    nerve:[65,95,'Spinal nerve'],white:[200,95,'White ramus'], chain:[350,95,'Chain ganglion'],
    cervical:[350,26,'Cervical ganglion'], carotid:[200,26,'Carotid plexus'],
    gray:[350,160,'Gray ramus'],splanchnic:[200,215,'Greater splanchnic'],
    celiac:[65,215,'Celiac ganglion'],foregut:[65,160,'Foregut plexus']
  },
  edges:[
    ['nerve','white',true],['white','chain',true],['chain','cervical',true],['cervical','carotid',true],
    ['chain','gray',true],['chain','splanchnic',true],['splanchnic','celiac',true],['celiac','foregut',true]
  ],
  cases:[
    {path:['nerve','white','chain','gray'],pick:['white','chain','gray']},
    {path:['chain','chain','cervical','carotid'],pick:[null,'cervical']},
    {path:['white','chain','splanchnic','celiac','foregut'],pick:[null,'splanchnic','celiac']}
  ]
};
const models={'13.2':basal,'15.1':sympathetic};

function connector(nodes,from,to) {
  const [x,y]=nodes[from],[tx,ty]=nodes[to],dx=tx-x,dy=ty-y;
  const boundary=Math.min(dx===0?Infinity:61/Math.abs(dx),dy===0?Infinity:14/Math.abs(dy));
  return 'M'+(x+dx*boundary)+' '+(y+dy*boundary)+' L'+(tx-dx*boundary)+' '+(ty-dy*boundary);
}
export function showNeuralMap(container,id,caseIndex,completed,onPick) {
  if(id==='16.4'){
    container.hidden=false;
    const rows=[
      ['Absent','Present','Absent'],
      ['Present','Absent','Absent'],
      ['Present','Motor neuron fires, muscle receives no signal','Absent']
    ][caseIndex];
    container.innerHTML='<p><strong>Tap route</strong> · spindle → sensory axon → spinal motor neuron → motor axon → muscle</p>'+
      '<p><strong>Voluntary route</strong> · descending command → spinal motor neuron → motor axon → muscle</p>'+
      (completed?'<details open><summary>Recorded observations</summary><div class="ap2-table-wrap"><table><thead><tr><th scope="col">Recording</th><th scope="col">Result</th></tr></thead><tbody>'+
        ['Tap signal arriving in cord',caseIndex===2?'Motor response after tap':'Muscle contraction after voluntary command','Reflex movement after tap'].map((label,i)=>'<tr><th scope="row">'+label+'</th><td>'+rows[i]+'</td></tr>').join('')+'</tbody></table></div></details>':'');
    return;
  }
  const map=models[id];
  if(!map){container.hidden=true;return;}
  const {path,pick}=map.cases[caseIndex];
  const visited=path.slice(0,completed+1),target=onPick&&pick[completed];
  const last=visited[visited.length-1],height=id==='15.1'?237:159;
  const markers=['idle','lit'].map(state=>{
    const color=state==='lit'?'#f5bd82':'#87a4ab';
    return '<marker id="neural-'+state+'-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path fill="'+color+'" d="M0 0L8 4L0 8Z"/></marker>'+
      '<marker id="neural-'+state+'-bar" viewBox="0 0 6 10" refX="3" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path stroke="'+color+'" stroke-width="2.4" d="M3 0V10"/></marker>';
  }).join('');
  const edges=map.edges.map(([from,to,arrow])=>{
    const lit=visited.some((node,i)=>i>0&&node===to&&visited[i-1]===from);
    const state=lit?'lit':'idle';
    return '<path fill="none" d="'+connector(map.nodes,from,to)+'" stroke="'+(lit?'#f5bd82':'#87a4ab')+'" stroke-width="'+(lit?3:2)+'" marker-end="url(#neural-'+state+'-'+(arrow?'arrow':'bar')+')"/>';
  }).join('');
  const nodes=Object.entries(map.nodes).map(([key,[x,y,label]])=>{
    const lit=visited.includes(key),current=key===last;
    const attrs=target?' role="button" tabindex="0" data-neural-node="'+key+'" aria-label="'+label+'" style="cursor:pointer"':'';
    return '<g transform="translate('+x+' '+y+')"'+attrs+'><rect x="-59" y="-12" width="118" height="24" rx="6" fill="'+(current?'#f5bd82':lit?'#294c42':'#1b2e35')+'" stroke="'+(lit?'#edc89e':'#709197')+'"/><text text-anchor="middle" y="4" font-size="11" fill="'+(current?'#102126':'#edf4f0')+'">'+label+'</text></g>';
  }).join('');
  container.innerHTML='<svg viewBox="0 0 420 '+height+'" role="group" aria-label="'+map.title+'" style="display:block;width:100%;max-width:35rem;height:auto;margin:.4rem 0"><defs>'+markers+'</defs>'+edges+nodes+'</svg><small>'+map.legend+(target?' Choose on the map or use the answer buttons.':'')+'</small>';
  for(const node of container.querySelectorAll('[data-neural-node]')){
    const select=()=>onPick(node.dataset.neuralNode===target);
    node.onclick=select;
    node.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();select();}};
  }
}

