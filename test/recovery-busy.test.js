import test from 'node:test';import assert from 'node:assert/strict';
import {recoveryBlockers} from '../lib/recovery-busy.js';
const setup=()=>({core:{statusSnapshot:{sessionIds:['session-main']},record:{workers:[{sessionId:'session-worker'}]},sourceId:()=> 'session-main',read:()=>({sessionId:'session-life'})},display:{active:new Map()},agents:[]});
test('unrelated test and task sessions do not block recovery',()=>{const x=setup();x.agents=[{id:'session-test',status:'running'}];assert.deepEqual(recoveryBlockers(x),[]);});
test('authenticated local display replay does not block recovery',()=>{const x=setup();x.agents=[{id:'session-life',status:'running'}];x.display.active.set('session-life',{messageId:'inner-display:123'});assert.deepEqual(recoveryBlockers(x),[]);});
test('actual life turns, role chats and legacy workers remain protected',()=>{for(const id of ['session-main','session-life','session-worker']){const x=setup();x.agents=[{id,status:'running'}];assert.equal(recoveryBlockers(x).length,1);}});
test('model display and pending tasks cannot disguise themselves as local replay',()=>{const x=setup();x.agents=[{id:'session-life',status:'running'}];x.display.active.set('session-life',{messageId:'inner-display:123',run:()=>{}});assert.ok(recoveryBlockers(x).some(x=>x.includes('模型请求')));x.display.active.clear();x.display.pendingRuns=1;assert.ok(recoveryBlockers(x).some(x=>x.includes('模型请求')));});
test('component work reports concrete blockers',()=>{const x=setup();x.core.thoughts={busy:true};assert.deepEqual(recoveryBlockers(x),['想法正在运行']);});
