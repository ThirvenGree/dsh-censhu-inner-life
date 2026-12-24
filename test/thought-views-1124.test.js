// 2026-11-24 (audit): an inner-life run is given each of her thoughts once; two versions of one thought both stay, marked.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeThoughtViews} from '../lib/thought-views.js';

const thought=(id,summary,updatedAt,extra={})=>({id,subject:'旧书',kind:'habit',summary,reason:'r',certainty:'明确',salience:2,dimensions:[],links:[],updatedAt,expiresAt:updatedAt+86400000,provenance:[{id:'diary:1',kind:'diary',digest:'a'.repeat(64)}],...extra});
const t0=Date.parse('2026-11-24T02:00:00Z');

test('the same record is sent once and the life copy points to it; different versions both stay with their times',()=>{
 const own=[thought('a','想整理旧书',t0),thought('b','她最近很忙',t0+3600000)];
 const life={activity:'整理底片',thoughts:[{...thought('a','想整理旧书',t0),provenance:[{id:'diary:1',kind:'diary'}]},thought('b','她好像有点累',t0),thought('c','汤要小火慢炖',t0)]};
 const out=mergeThoughtViews({thoughts:own,life,now:t0});
 assert.deepEqual(out.life.thoughts[0],{id:'a',sameAs:'thoughts',updatedAt:t0},'identical apart from the bookkeeping: a pointer');
 assert.equal(out.life.thoughts[1].summary,'她好像有点累');assert.equal(out.life.thoughts[1].versionOf,'thoughts');
 assert.match(out.life.thoughts[1].versionNote,/较早版本/);assert.match(out.life.thoughts[1].versionNote,/2026\/11\/24 10:00:00/);assert.match(out.life.thoughts[1].versionNote,/11:00:00/);
 assert.deepEqual(out.life.thoughts[2],life.thoughts[2],'only in the life snapshot: unchanged');
 assert.equal(out.thoughts,own,'her own records are not touched');assert.equal(out.life.activity,'整理底片');
 assert.ok(JSON.stringify(out).length<JSON.stringify({thoughts:own,life,now:t0}).length);
});
test('applying it again changes nothing, and inputs without both lists are returned as they are',()=>{
 const input={thoughts:[thought('a','想整理旧书',t0)],life:{thoughts:[thought('a','想整理旧书',t0)]}};
 const once=mergeThoughtViews(input),twice=mergeThoughtViews(once);
 assert.equal(twice,once);
 for(const plain of [{thoughts:[]},{life:{thoughts:[]}},{thoughts:[thought('a','x',t0)],life:{}},null])assert.equal(mergeThoughtViews(plain),plain);
});
test('a newer copy under life is marked as the newer one',()=>{
 const out=mergeThoughtViews({thoughts:[thought('a','旧说法',t0)],life:{thoughts:[thought('a','新说法',t0+60000)]}});
 assert.match(out.life.thoughts[0].versionNote,/较新版本/);
});
