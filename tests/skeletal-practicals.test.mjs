import test from 'node:test';
import assert from 'node:assert/strict';
import {examBank} from '../src/exam-bank.js';
import {orbitalBones} from '../src/orbital-bones.js';
import {plates} from '../src/representations.js';
import {skeletalPracticals} from '../src/skeletal-practicals.js';

test('each orbital bone has a visible source target and an orbital-wall assessment',()=>{
  const names=['Ethmoid bone','Frontal bone','Lacrimal bone','Maxilla','Palatine bone','Sphenoid bone','Zygomatic bone'];
  assert.deepEqual(orbitalBones.map(b=>b.name).sort(),names);
  for(const bone of orbitalBones){
    const q=examBank.find(q=>q.objectives.includes('7.2.5')&&q.answer===bone.name&&q.type==='identify');
    assert.ok(q,bone.name);
    assert.equal(q.answerPolicy?.kind,'structure',q.id);
    const plate=plates[q.figure.slice(7)];
    const [x,y,w,h]=plate.crop;
    const [,px,py]=plate.points.find(([name])=>name===q.target);
    assert.ok(px>x&&px<x+w&&py>y&&py<y+h,bone.name);
    if(bone.detail)assert.ok(w<=100&&h<=110,bone.name+' should have a detail view');
  }
});

test('application questions credit the anatomical task they ask the learner to perform',()=>{
  const ridge=examBank.find(q=>q.target==='linea aspera'&&q.lesson==='8.4');
  assert.deepEqual(ridge.objectives,['8.4.1']);
  const knee=examBank.find(q=>q.lesson==='8.4'&&q.pairs?.some(p=>p.left==='Posterior articular facets of patella'));
  assert.deepEqual(knee.objectives,['8.4.2']);
  assert.ok(examBank.some(q=>q.objectives.includes('9.6.2')&&q.pairs?.some(p=>p.left==='Mid-thoracic spine')));
  assert.ok(examBank.some(q=>q.objectives.includes('10.6.3')&&q.pairs?.length===4&&q.pairs.some(p=>p.left==='Erythropoietin')));
  const subclavius=examBank.find(q=>q.objectives.includes('11.5.1')&&q.answer==='Subclavius');
  assert.equal(subclavius?.answerPolicy?.kind,'structure');
  assert.deepEqual(Object.keys(skeletalPracticals),['7.2','8.4','9.6']);
});
