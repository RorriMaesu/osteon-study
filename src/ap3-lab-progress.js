import {alignedActivities} from './ap3-aligned-cases.js';

const activities=new Map(alignedActivities.map(activity=>[activity.section,activity]));
const validTime=t=>Number.isSafeInteger(t)&&t>=0;
const validChoice=(pick,data)=>Number.isInteger(pick)&&pick>=0&&pick<data.choices.length;

export const caseProgressKey=(activity,values)=>'labcase:'+activity.section+':'+values.trial;

export function validCaseProgress(key,record){
  const match=/^labcase:(\d+\.\d+):(\d)$/.exec(key);
  if(!match||!record||!validTime(record.at))return false;
  const activity=activities.get(match[1]),trial=Number(match[2]);
  if(!activity?.controls[0].labels[trial]||!Array.isArray(record.responses)||record.responses.length>3||
    !Array.isArray(record.first)||record.first.length>4||typeof record.hintUsed!=='boolean')return false;
  const values={trial}, history=[];
  for(const pick of record.responses){
    const step=activity.run(values,history);
    if(!step.nextDecision||!validChoice(pick,step))return false;
    history.push(pick);
  }
  const step=activity.run(values,history);
  if(record.choice!==null&&!validChoice(record.choice,step))return false;
  if(!Number.isInteger(record.frame)||record.frame<0||record.frame>=step.frames.length)return false;
  const first=[];
  for(const item of record.first){
    if(!item||typeof item.helped!=='boolean'||!validTime(item.at))return false;
    if(item.note!==undefined&&(!item.note||typeof item.note.text!=='string'||item.note.text.length>1200||!validTime(item.note.at)))return false;
    const previous=first.length&&activity.run(values,first.slice(0,-1));
    if(previous&&!previous.nextDecision)return false;
    if(!validChoice(item.choice,activity.run(values,first)))return false;
    first.push(item.choice);
  }
  return first.length>=history.length+Number(record.choice!==null);
}

export function restoreCaseProgress(activity,state,store){
  if(!activity.rememberCase)return;
  state.first=[];state.hintUsed=false;state.resumed=false;
  const key=caseProgressKey(activity,state.values), saved=store?.read(key);
  if(!validCaseProgress(key,saved))return;
  state.responses=[...saved.responses];state.choice=saved.choice;state.frame=saved.frame;
  state.first=[...saved.first];state.hintUsed=saved.hintUsed;state.resumed=true;
}

export function saveCaseProgress(activity,state,store){
  if(!activity.rememberCase||!store)return;
  const key=caseProgressKey(activity,state.values),saved=store.read(key);
  const first=[...(state.first||[])];
  if(validCaseProgress(key,saved)){
    saved.first.forEach((item,i)=>{first[i]=mergeFirst(first[i],item);});
  }
  const i=state.responses.length;
  if(state.choice!==null&&!first[i])first[i]={choice:state.choice,helped:!!state.hintUsed,at:Date.now()};
  state.first=first;
  store.write(key,{at:Date.now(),choice:state.choice,responses:[...state.responses],frame:state.frame,hintUsed:!!state.hintUsed,first});
}

function mergeFirst(current,incoming){
  if(!current)return incoming;
  const earliest=current.at<=incoming.at?current:incoming;
  const note=(current.note?.at??-1)>=(incoming.note?.at??-1)?current.note:incoming.note;
  return note?{...earliest,note}:earliest;
}

export function mergeCaseProgress(current,incoming) {
  const latest=current.at>incoming.at?current:incoming;
  const first=[...current.first];
  incoming.first.forEach((item,i)=>{first[i]=mergeFirst(first[i],item);});
  return {...latest,first};
}

export function missedCaseNotes(store){
  const notes=[];
  for(const activity of alignedActivities){
    for(const [trial,label] of activity.controls[0].labels.entries()){
      const key=caseProgressKey(activity,{trial}),saved=store.read(key);
      if(!validCaseProgress(key,saved))continue;
      saved.first.forEach((item,step)=>{
        if(item.choice===0&&!item.note)return;
        const data=activity.run({trial},saved.first.slice(0,step).map(s=>s.choice));
        const draft='I predicted: '+data.choices[item.choice]+'.\nWhat explains the result: '+data.why+'\nNext time: '+data.hint;
        notes.push({key,section:activity.section,trial,label,step,prompt:data.question,at:item.at,text:item.note?.text??draft});
      });
    }
  }
  return notes.sort((a,b)=>b.at-a.at);
}

export function editCaseNote(store,key,step,text){
  const saved=store.read(key);
  if(!validCaseProgress(key,saved)||!saved.first[step]||typeof text!=='string'||text.length>1200)return false;
  const first=[...saved.first],at=Date.now();
  first[step]={...first[step],note:{text,at}};
  store.write(key,{...saved,first,at});return true;
}

