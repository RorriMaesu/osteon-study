import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../src/foundations-celltissue-visuals.json' with {type:'json'};
import {assessMicroscope,validMicroscopeSession} from '../src/foundation-microscope.js';
import {readKneeSession,validKneeSession} from '../src/motion-knee-prediction.js';

test('all five actual fields grade identification and visible evidence independently',()=>{
 for(const s of data.specimens){
  const other=data.specimens.find(item=>item.id!==s.id);
  assert.deepEqual(assessMicroscope(s.id,{tissue:s.id,feature:other.id}),{tissue:true,feature:false});
  assert.deepEqual(assessMicroscope(s.id,{tissue:other.id,feature:s.id}),{tissue:false,feature:true});
  assert.equal(assessMicroscope(s.id,{tissue:s.id,feature:''}),null);
 }
});
test('backup validators accept drafts and assistance and reject unsupported fields and credits',()=>{
 const draft={tissue:'s4',feature:'',helped:true,checked:false,revealed:false,first:null};
 const session={last:{connective:'s4'},records:{s4:draft}};
 assert.equal(validMicroscopeSession(session),true);
 assert.equal(validMicroscopeSession({...session,last:{muscle:'s4'}}),false);
 assert.equal(validMicroscopeSession({...session,records:{s4:{...draft,checked:true}}}),false);
 const knee=readKneeSession();
 assert.equal(validKneeSession(knee),true);
 knee.records.ascent.answers={group:'wrong'};
 assert.equal(validKneeSession(knee),false);
});
