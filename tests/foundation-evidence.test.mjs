import test from 'node:test';
import assert from 'node:assert/strict';
import {foundationEvidence,relativeVolume} from '../src/foundation-evidence-data.js';
import {evidencePrefix,validFoundationRecord,foundationPracticeSummary} from '../src/foundation-evidence.js';
import {createStudyBackup,restoreStudyBackup} from '../src/study-backup.js';
import {KNEE_PREDICTION_KEY,readKneeSession} from '../src/motion-knee-prediction.js';
import {MICROSCOPE_KEY} from '../src/foundation-microscope.js';
import {chapterLabs} from '../src/ap3-labs.js';
function memory(){
 const data=new Map();
 return {get length(){return data.size;},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
test('solute permeability separates immediate water movement from equilibrated volume',()=>{
 assert.deepEqual(relativeVolume(300,100,false),{initial:.75,later:.75});
 assert.deepEqual(relativeVolume(300,100,true),{initial:.75,later:1});
 const {cases}=foundationEvidence['3.1'];
 assert.deepEqual(cases.map(c=>c.questions[1].key),[0,1,1,0]);
});
test('case evidence preserves original responses, assisted practice, and delayed independent recall through backup',()=>{
 const storage=memory(), target=memory(), rows=foundationEvidence['1.7'].cases;
 const key=i=>'axial-levels:'+i;
 for(let i=0;i<3;i++){
   const picks=rows[i].questions.map(q=>q.key);
   const row={picks,hint:i===1,first:{picks,helped:i===1,at:100+i*3*86400000},result:picks,note:'my observation',updatedAt:2000+i};
   assert.ok(validFoundationRecord(key(i),row)); storage.setItem(evidencePrefix+key(i),JSON.stringify(row));
 }
 storage.setItem(evidencePrefix+'axial-levels:position','2');
 storage.setItem(KNEE_PREDICTION_KEY,JSON.stringify(readKneeSession()));
 storage.setItem(MICROSCOPE_KEY,JSON.stringify({last:{},records:{}}));
 assert.equal(validFoundationRecord('axial-levels:position',99),false);
 assert.equal(validFoundationRecord('made-up:0',{}),false);
 const summary=foundationPracticeSummary(storage)[0];
 assert.deepEqual([summary.independent,summary.helped,summary.later,summary.review],[2,1,1,0]);
 const backup=createStudyBackup(storage);
 restoreStudyBackup(target,backup);
 assert.deepEqual(foundationPracticeSummary(target),[summary]);
 for(const k of [KNEE_PREDICTION_KEY,MICROSCOPE_KEY,evidencePrefix+'axial-levels:position'])assert.equal(target.getItem(k),storage.getItem(k));
 const older={...backup};delete older.foundationEvidence;delete older.kneePrediction;delete older.microscope;
 restoreStudyBackup(target,older);
 assert.deepEqual(foundationPracticeSummary(target),[summary]);
});
test('intestinal identification requires locating supporting anatomy on a second decision',()=>{
 const lab=chapterLabs[23][2];
 for(let field=0;field<2;field++){
   const initial=lab.run({field},[]),next=lab.run({field},[0]);
   assert.ok(initial.nextDecision);
   assert.equal(next.media.markers.length,3);
   assert.equal(next.choices[0],field?'Region A':'Region B');
   assert.equal(lab.nextTrial({field}).field,1-field);
 }
});

