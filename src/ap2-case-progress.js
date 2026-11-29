// A case cursor is separate from evidence of the learner's original response.
const bounded=(n,max)=>Number.isInteger(n)&&n>=0&&n<max;
export function validCaseProgress(state){
  return !!state&&bounded(state.current,12)&&Array.isArray(state.runs)&&state.runs.length<=12&&
    state.runs.every(run=>run===null||(run&&bounded(run.position,20)&&Array.isArray(run.responses)&&
      run.responses.length<=20&&run.responses.every(list=>list===null||Array.isArray(list)&&list.length<=12&&list.every(x=>bounded(x,12)))&&
      Array.isArray(run.first)&&run.first.length<=20&&run.first.every(x=>x===null||bounded(x,12))));
}
export function openCaseProgress(station,store){
  const initial=()=>({position:0,responses:[],first:[]});
  let state=store?.read().caseProgress?.[station.key]||{current:0,runs:[]};
  if(!validCaseProgress(state)||!station.cases[state.current])state={current:0,runs:[]};
  function save(change){
    if(store){
      const records=store.update(r=>{
        const states=r.caseProgress||={};
        const entry=states[station.key]||={current:0,runs:[]};
        change(entry);
      });
      state=records.caseProgress[station.key];
    }else change(state);
  }
  function edit(fn){
    const i=state.current;
    save(s=>{
      s.current=i;
      while(s.runs.length<=i)s.runs.push(null);
      fn(s.runs[i]||=initial());
    });
  }
  return {
    get index(){return state.current;},
    get run(){return state.runs[state.current]||initial();},
    select(i){save(s=>{s.current=i;});},
    at(i){return state.runs[i]||initial();},
    answer(step,index){edit(run=>{
      const values=run.responses[step]||=[];
      if(!values.includes(index))values.push(index);
      run.first[step]??=index;
    });},
    advance(i){edit(run=>{run.position=i;});},
    reset(){edit(run=>{run.position=0;run.responses=[];});}
  };
}
