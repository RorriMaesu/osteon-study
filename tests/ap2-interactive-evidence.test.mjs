import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateAllocation,flowBudget} from '../src/ap2-exercise-flow.js';
import {recoveryCase} from '../src/ap2-recovery-cases.js';
import {openCaseProgress} from '../src/ap2-case-progress.js';
import {circulationPracticals} from '../src/ap2-circulation-practicals.js';
import {neuralReviewStations} from '../src/ap2-neural-review.js';
import {createRecordsStore,validAP2Records} from '../src/ap2-records.js';
import {ecgPairs,gradeECGMarks,validECGWork,ecgEvidence} from '../src/ap2-ecg-marking.js';

test('workload and the student’s actual allocation independently determine prediction and allocation feedback',()=>{
  for(const col of [2,3]){
    for(const [value,prediction,goal] of [[0,'lower',false],[750,'lower',true],[3000,'higher',false],[flowBudget(col).available,'higher',false]]){
      const trial=evaluateAllocation(col,value,prediction);
      assert.equal(trial.correct,true);assert.equal(trial.metGoal,goal);
      assert.equal(trial.direction,prediction);
      assert.equal(trial.muscle+value,flowBudget(col).available);
    }
    assert.equal(evaluateAllocation(col,-1,'lower'),null);
    assert.equal(evaluateAllocation(col,flowBudget(col).available+1,'higher'),null);
  }
  assert.equal(evaluateAllocation(3,3000,'higher').share.toFixed(1),'17.1');
  assert.equal(evaluateAllocation(3,3000,'lower').correct,false);
  assert.equal(evaluateAllocation(3,2263,'equal').correct,true);
  assert.equal(evaluateAllocation(2,1228,'equal').correct,true);
});

test('recovery rehearses the originally missed iron-export and coagulation relationships',()=>{
  const iron=recoveryCase({id:'ap2-17.10-iron-gate'}),tenase=recoveryCase({id:'ap2-18.5-intrinsic-tenase'});
  assert.match(iron.prompt,/intestinal cells.*hepcidin.*iron export/);
  assert.match(iron.choices[iron.answer],/falls.*less ferroportin/);
  assert.match(tenase.choices[tenase.answer],/IXa activates factor X.*VIIIa/);
});

test('separate station cases resume at the exact decision and restart preserves first answers',()=>{
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  const store=createRecordsStore(storage);
  const station=circulationPracticals['19.2'],a=openCaseProgress(station,store);
  a.answer(0,2);a.answer(0,0);a.advance(1);a.select(2);a.answer(0,1);a.select(0);
  const b=openCaseProgress(station,createRecordsStore(storage));
  assert.equal(b.run.position,1);assert.deepEqual(b.run.first,[2]);
  b.reset();b.answer(0,0);assert.deepEqual(b.run.first,[2]);assert.equal(b.run.position,0);
  b.select(2);assert.deepEqual(b.run.responses,[[1]]);
  assert.ok(validAP2Records(store.read()));
});

test('strip pairs have equal ventricular counts, only one with a fixed P–QRS relation and precise measurable onsets',()=>{
  for(const pair of ecgPairs){
    const [x,y]=pair.strips,one=pair.strips[pair.linked],other=pair.strips[1-pair.linked];
    assert.equal(x.qrs.length,y.qrs.length);
    assert.ok(one.p.every((t,i)=>Math.abs((one.qrs[i]-t)-(one.qrs[0]-one.p[0]))<1e-7));
    assert.ok(other.p.length>other.qrs.length);
    const expected=[x.p[0],x.qrs[0],x.p[2],x.qrs[2]],gap=Math.round((expected[1]-expected[0])*1000);
    assert.deepEqual(gradeECGMarks(pair,expected.map(t=>t+.04),gap+40).correct,[true,true,true,true]);
    assert.ok(gradeECGMarks(pair,expected,gap+40).gapCorrect);
    assert.deepEqual(gradeECGMarks(pair,expected.map(t=>t+.05),gap+41).correct,[false,false,false,false]);
    assert.equal(gradeECGMarks(pair,expected,gap+41).gapCorrect,false);
  }
});

test('the same absent knee movement leads to different spared observations and a fresh ankle case',()=>{
  const [afferent,efferent,transfer]=neuralReviewStations['16.4'].cases;
  assert.match(afferent.steps[0].right,/voluntary extension is possible/);
  assert.match(efferent.steps[0].right,/sensory volley still reaches/);
  assert.match(efferent.steps[1].explanation,/absent reflex alone cannot localize/);
  assert.match(transfer.steps[1].right,/arrives at the motor terminal/);
});

test('hinted work, partial first answers, early second cases and delayed independent recall remain distinguishable',()=>{
  const rec=(pair,at)=>{
    const {p,qrs}=pair.strips[0],marks=[p[0],qrs[0],p[2],qrs[2]],gap=Math.round((qrs[0]-p[0])*1000);
    return {stage:2,marks,gap,active:3,selected:pair.linked,evidence:[1,0],hints:[false,false],marked:true,note:'My own words',
      firstMarks:{marks,gap,helped:false},firstCase:{at,helped:false,selected:pair.linked,evidence:[1,0]}};
  };
  const work={current:1,cases:ecgPairs.map((pair,i)=>rec(pair,(i+1)*1000))};
  assert.ok(validECGWork(work));assert.equal(ecgEvidence(work,1),'Solved independently on first attempt');
  work.cases[1].firstCase.at+=3*86400000;assert.match(ecgEvidence(work,1),/Recalled independently/);
  work.cases[1].firstCase.helped=true;assert.equal(ecgEvidence(work,1),'Practiced with a hint');
  work.cases[0].firstMarks.marks[0]+=.12;assert.equal(ecgEvidence(work,0),'Reviewed after first attempt');
  const malformed=structuredClone(work);malformed.cases[1].marks[1]=null;assert.equal(validECGWork(malformed),false);
});
