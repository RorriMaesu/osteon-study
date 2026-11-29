import test from 'node:test';
import assert from 'node:assert/strict';
import {alignedActivities,autoregulation} from '../src/ap3-aligned-cases.js';
import {springLessonLabs} from '../src/ap3-lab-links.js';
import {chapterLabs,renderLab,renderPlot} from '../src/ap3-labs.js';
import {ventilation} from '../src/ap3-labs-experiments.js';
import {restoreCaseProgress,saveCaseProgress,validCaseProgress,caseProgressKey,missedCaseNotes,editCaseNote} from '../src/ap3-lab-progress.js';
import {springStore,springRecordToRestore} from '../src/ap3-records.js';
import {springLabTutorContext} from '../src/ap3-labs-tutor.js';
import {createStudyBackup,restoreStudyBackup} from '../src/study-backup.js';

test('all eight newly aligned lessons reach their own cases including distinct transfer trials',()=>{
  assert.equal(alignedActivities.length,8);
  for(const activity of alignedActivities){
    const rec=springLessonLabs[activity.section],ch=activity.section.split('.')[0];
    assert.equal(chapterLabs[ch][rec.activity],activity);
    assert.match(renderLab(ch,rec.activity),/Give me a hint/);
    const questions=new Set();
    for(let trial=0;trial<activity.controls[0].labels.length;trial++){
      const selected=activity.nextTrial({trial});
      assert.notEqual(selected.trial,trial);
      const responses=[];
      for(;;){
        const step=activity.run({trial},responses);
        assert.ok(!questions.has(step.question),activity.section+' '+step.question);
        questions.add(step.question);
        assert.ok(step.hint&&step.why&&step.frames.length>=2);
        assert.equal(new Set(step.choices).size,3);
        if(!step.nextDecision)break;
        responses.push(2);assert.ok(responses.length<=3);
      }
    }
  }
});

test('pressure cases compare directions and withhold matched evidence until after both predictions',()=>{
  for(const trial of [0,1]){
    const start=autoregulation.run({trial}),second=autoregulation.run({trial},[1]);
    assert.match(start.choices[0],trial?/dilates/:/constricts/);
    assert.ok(!start.plot&&!start.result&&!start.plotAfter);
    assert.ok(!second.plot&&second.plotAfter);
    const evidence=autoregulation.run({trial},[1,0]);
    const stabilized=evidence.observation.rows.at(-1);
    assert.equal(Math.sign(stabilized[2]-100),trial?-1:1);
    for(const [active,disabled] of [[2,3],[4,5]])assert.ok(Math.abs(stabilized[active]-100)<Math.abs(stabilized[disabled]-100));
    assert.match(renderPlot(evidence.plot),/long dash/);
    assert.deepEqual(evidence.plot.rows,second.plotAfter.rows);
    const tutor=springLabTutorContext(25,autoregulation,{values:{trial},responses:[],choice:null,activityIndex:5,frame:0});
    assert.equal(tutor.diagram.answer,'');
    assert.ok(!tutor.text.includes(start.why));
  }
});

test('case resume, retries and both backup paths preserve earliest first responses and scoped hints',()=>{
  const store=springStore(null);
  const state={values:{trial:1},responses:[],choice:null,frame:0};
  restoreCaseProgress(autoregulation,state,store);
  state.choice=2;state.hintUsed=true;saveCaseProgress(autoregulation,state,store);
  state.responses.push(2);state.hintUsed=false;state.choice=null;saveCaseProgress(autoregulation,state,store);
  const reopened={values:{trial:1}};
  restoreCaseProgress(autoregulation,reopened,store);
  assert.deepEqual(reopened.responses,[2]);assert.equal(reopened.first[0].helped,true);
  const key=caseProgressKey(autoregulation,state.values);
  const firstBackup=store.backup();
  state.responses=[];state.choice=0;saveCaseProgress(autoregulation,state,store);
  assert.equal(state.first[0].choice,2);
  const after=store.read(key),prior=firstBackup.records[key];
  assert.ok(validCaseProgress(key,after));
  assert.equal(springRecordToRestore(key,after,prior)?.first[0].choice??after.first[0].choice,2);
  const imported=springStore(null);imported.restore(firstBackup);assert.deepEqual(imported.read(key),prior);
  for(const corrupt of [{...prior,frame:99},{...prior,responses:[0,0,0,0]},{...prior,first:[null]},{...prior,first:[...prior.first,{at:2,choice:6,helped:true}]}]){
    assert.equal(validCaseProgress(key,corrupt),false);
    assert.throws(()=>imported.restore({course:'ap3',version:1,records:{[key]:corrupt}}));
  }
  assert.equal(validCaseProgress('labcase:21.2:7',prior),false);
});

test('breathing designs can favor A, favor B or be equal at fixed minute ventilation',()=>{
  for(const [a,b,answer] of [[0,1,'Pattern A'],[1,0,'Pattern B'],[2,2,'Both deliver the same fresh-air volume']]){
    for(const dead of [100,150,200]){
      const d=ventilation.run({a,b,dead});
      assert.equal(d.choices[0],answer);
      for(const [,volume,rate,alveolar] of d.calculations){
        assert.equal(volume*rate,6000);
        assert.equal(alveolar,(volume-dead)*rate/1000);
      }
    }
  }
});

test('old and combined backups preserve learner-written notes, first predictions and the more recent cursor',()=>{
  const device=()=>{
    const data=new Map();
    return {get length(){return data.size;},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  };
  const key='labcase:25.7:0',source=device(),target=device();
  const remote=springStore(source),local=springStore(target);
  const old={at:10,responses:[],choice:2,hintUsed:false,frame:0,first:[{choice:2,at:10,helped:false}]};
  local.restore({course:'ap3',version:1,records:{[key]:old}});
  assert.match(missedCaseNotes(local)[0].text,/Stretch triggers myogenic contraction/);
  assert.ok(editCaseNote(local,key,0,'I remembered the pressure increase but missed the resistance change.'));
  const edited=local.read(key);
  remote.write(key,{...old,at:edited.at+1000,first:[{choice:0,at:25,helped:false}],responses:[0],choice:null});
  remote.write('study:25.7',{studied:true,at:12});
  restoreStudyBackup(target,createStudyBackup(source));
  const merged=local.read(key);
  assert.equal(merged.choice,null);assert.deepEqual(merged.responses,[0]);
  assert.equal(merged.first[0].choice,2);
  assert.equal(missedCaseNotes(local)[0].text,edited.first[0].note.text);
  assert.equal(local.read('study:25.7').studied,true);
});

