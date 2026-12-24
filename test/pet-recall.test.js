import test from 'node:test';
import assert from 'node:assert/strict';
import {petRecall} from '../lib/pet-recall.js';
test('Pet long-term retrieval reuses real source selection without diary/state/memory writes',async()=>{
 const stored={version:1,diaries:[{id:'private',reflection:'私人日记不开放'}],daily:{},last:{status:'previous'}};
 const before=JSON.stringify(stored);let calls=0;
 const life={isRoleSession:id=>id==='qq',personalitySources:()=>assert.fail('must not use observed Agent tools'),petMemorySources:async()=>({memories:[{id:'tea',source:'engram',text:'以前说过喜欢热茶'}],health:[]}),judge:async(_p,_s,input)=>{calls++;assert.deepEqual(input.candidates.map(r=>r.id),['memory:tea']);return {decision:'proceed',reason:'相关',selectedIds:['memory:tea'],sufficiency:'sufficient',leadId:'',leadQuote:''};}};
 const core={read:()=>stored,write:()=>assert.fail('no writes'),save:()=>assert.fail('no saves'),record:{entries:[]},date:()=>'today',config:{enabled:true,maxDeliberationsDaily:8},now:()=>1,life};
 const result=await petRecall(core,life)({sessionId:'qq',question:'喝什么？',signal:new AbortController().signal,options:{privateScope:true}});
 assert.equal(result.matches[0].text,'以前说过喜欢热茶');assert.equal(calls,1);assert.equal(JSON.stringify(stored),before);
 await assert.rejects(petRecall(core,life)({sessionId:'other',question:'茶',signal:new AbortController().signal}),/绑定/);
});
test('cancelled lookup never publishes results or writes retry state',async()=>{
 const ctl=new AbortController();const life={isRoleSession:()=>true,petMemorySources:async()=>{ctl.abort();return {memories:[],health:[]};}};
 const core={read:(_n,v)=>v,write:()=>assert.fail('write'),record:{entries:[]},config:{enabled:true},now:()=>1,life};
 await assert.rejects(petRecall(core,life)({sessionId:'qq',question:'茶',signal:ctl.signal}));
});
