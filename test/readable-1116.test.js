// 2026-11-16: personality keeps the full evidence pool for validation; diaries and observations are read by the model.
import test from 'node:test';import assert from 'node:assert/strict';
import {evidenceReading} from '../lib/personality.js';
test('evidence splits into what is shown up front and what the model reads itself',()=>{
 const ev=[{id:'m1',origin:'memory'},...Array.from({length:50},(_,i)=>({id:'diary:'+i,origin:'subjective-diary'})),...Array.from({length:120},(_,i)=>({id:'life:'+i,origin:'life-observation'}))];
 const r=evidenceReading(ev);
 assert.deepEqual(r.upfront.map(x=>x.id),['m1']);assert.equal(r.readable.diaries.rows.length,50,'no fixed 40');assert.equal(r.readable.lifeObservations.rows.length,120,'no fixed 80');
});
