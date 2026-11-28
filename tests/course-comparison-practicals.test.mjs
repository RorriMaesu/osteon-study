import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import figures from '../src/ap2-figures.json' with {type:'json'};
import {circulationPracticals} from '../src/ap2-circulation-practicals.js';
import {neuralReviewStations} from '../src/ap2-neural-review.js';
import {lessonComparisonFigure} from '../src/lesson-comparison-figures.js';
import {sectionById} from '../src/ap2-library.js';

test('comparison stations have reachable sections and locally available figure references',()=>{
  for(const [id,station] of Object.entries({...neuralReviewStations,...circulationPracticals})){
    assert.ok(sectionById.has(id));
    assert.match(station.key,/^[a-z0-9-]+$/);
    assert.ok(station.cases.length);
    if(!station.figure)continue;
    assert.ok(figures.some(f=>f.section===id&&f.figure===station.figure),id);
    assert.ok(existsSync(new URL('../assets/ap2-figures/'+station.figure+'.webp',import.meta.url)),station.figure);
  }
});
test('each circulation decision has one unambiguous key, and the ECG records support the interpretation',()=>{
  for(const station of Object.values(circulationPracticals))for(const c of station.cases)for(const s of c.steps){
    assert.equal(new Set(s.options).size,s.options.length);
    assert.equal(s.options.filter(option=>option===s.right).length,1);
    assert.ok(s.options.length>=3&&s.why);
  }
  const [first,second,third]=circulationPracticals['19.2'].cases.map(c=>c.waves);
  assert.equal(first.p.length,first.qrs.length);
  assert.ok(first.p.every((p,i)=>Math.abs(first.qrs[i]-p-.28)<.001));
  assert.ok(second.qrs.length<second.p.length&&second.qrs.every(q=>second.p.some(p=>Math.abs(q-p-.16)<.001)));
  assert.ok(third.p.length>third.qrs.length);
  assert.ok(Math.abs((third.qrs[1]-third.qrs[0])-(third.p[1]-third.p[0]))>.3);
  assert.equal(circulationPracticals['19.5'].cases[0].steps.length,5);
});
test('original fall diagrams supply a description for all three sections without source artwork',()=>{
  for(const id of ['9.7','10.5','10.9']){
    const html=lessonComparisonFigure(id);
    assert.match(html,/<svg[^>]+role="img"[^>]+aria-label="[^"]{30,}"/);
    assert.match(html,/Original Osteon diagram/);
  }
  assert.equal(lessonComparisonFigure('9.6'),'');
});
