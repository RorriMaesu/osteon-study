import test from 'node:test';
import assert from 'node:assert/strict';
import {activities,sampleActivity} from '../src/motion-activities.js';
import {kneeCases,kneeFrameDrawing,scoreKneePrediction,readKneeSession,kneePracticeEvidence,validKneeSession,savedKneeEvidence} from '../src/motion-knee-prediction.js';

test('the scored squat phases match the 3D knee angles and load direction',()=>{
 const squat=activities.find(item=>item.id==='squat');
 for(const item of kneeCases.filter(item=>item.id!=='step')){
  assert.deepEqual([item.start,item.end].map(time=>sampleActivity(squat,time).pose['right-knee'].flexion),item.angles);
  const answer={movement:item.direction==='down'?'flexion':'extension',group:'quadriceps',contraction:item.direction==='down'?'lengthen':'shorten'};
  assert.deepEqual(scoreKneePrediction(item,answer),{movement:true,group:true,contraction:true});
 }
});
test('the loaded right leg in the transfer case bends and tests each mechanism separately',()=>{
 const item=kneeCases[2];
 assert.ok(item.angles[1]>item.angles[0]);
 assert.match(item.phase,/right foot bears the weight/);
 assert.deepEqual(scoreKneePrediction(item,{movement:'flexion',group:'hamstrings',contraction:'shorten'}),{movement:true,group:false,contraction:false});
 assert.equal(scoreKneePrediction(item,{movement:'flexion',group:'quadriceps'}),null);
 assert.doesNotMatch(kneeFrameDrawing(item),/vastus|quadriceps|eccentric|lengthen|#8ee2ff/i);
 assert.match(kneeFrameDrawing(item,true),/#8ee2ff/);
});
test('resume tolerates stale data and keeps first, assisted retry, and study note distinct',()=>{
 const first={answers:{movement:'flexion',group:'hamstrings',contraction:'lengthen'},helped:false};
 const record={answers:{movement:'flexion',group:'quadriceps',contraction:'lengthen'},helped:true,checked:true,field:1,first,note:'Follow the load.'};
 const session=readKneeSession({id:'step',records:{step:record}});
 assert.deepEqual(session.records.step,record);
 assert.equal(session.id,'step');
 const stale=readKneeSession({id:'missing',records:{descent:{checked:true,first:{answers:{movement:'other'}},answers:{group:'quadriceps',movement:'other'}}}});
 assert.equal(stale.id,'descent');assert.equal(stale.records.descent.checked,false);
 assert.deepEqual(stale.records.descent.answers,{group:'quadriceps'});
});

test('delayed transfer requires matching dated first checks and an independently correct step-down',()=>{
 const state=readKneeSession(),at=1_800_000_000_000,due=at+72*60*60*1000;
 const correct={movement:'flexion',group:'quadriceps',contraction:'lengthen'};
 state.records.descent.first={answers:correct,helped:true,at};
 assert.match(kneePracticeEvidence(state,due-1).cue,/available now/);
 assert.match(kneePracticeEvidence(state,due).cue,/check is ready/);
 state.records.step.first={answers:correct,helped:false,at:due-1};
 assert.equal(kneePracticeEvidence(state).later,0);
 state.records.step.first.at=due;
 assert.equal(kneePracticeEvidence(state).later,1);
 assert.equal(kneePracticeEvidence(state).independent,1);
 assert.equal(kneePracticeEvidence(state).helped,1);
 assert.deepEqual(readKneeSession(state),state);
 state.records.step.first.helped=true;
 assert.equal(kneePracticeEvidence(state).later,0);
 state.records.step.first.helped=false;state.records.step.first.answers={...correct,group:'hamstrings'};
 assert.equal(kneePracticeEvidence(state).review,1);
 assert.equal(kneePracticeEvidence(state).later,0);
 delete state.records.descent.first.at;
 assert.equal(validKneeSession(state),true);
 assert.equal(kneePracticeEvidence(readKneeSession(state)).later,0);
 assert.match(kneePracticeEvidence(state).cue,/dated first checks/);
 assert.equal(savedKneeEvidence({getItem:()=>null}),null);
 state.records.step.first.at='yesterday';
 assert.equal(validKneeSession(state),false);
});
