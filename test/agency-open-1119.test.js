import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {agencyLeftOpen,resetAgencyOpenCache} from '../lib/agency-open.js';
import {Thoughts} from '../lib/thoughts.js';

// 2026-11-19: items she was offered and left without a decision run in the background again; a decision of hers stops that.
function fixture(t){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'agency-open-')),old=process.env.DSH_HOME;process.env.DSH_HOME=home;
 const agency=path.join(home,'censhu-agency');fs.mkdirSync(agency);fs.writeFileSync(path.join(agency,'control.json'),JSON.stringify({version:2,sessionId:'role'}));
 const dir=path.join(home,'censhu-inner-life');fs.mkdirSync(dir);
 const state=value=>{fs.writeFileSync(path.join(agency,'state.json'),JSON.stringify(value));resetAgencyOpenCache();};
 t.after(()=>{if(old===undefined)delete process.env.DSH_HOME;else process.env.DSH_HOME=old;fs.rmSync(home,{recursive:true,force:true});resetAgencyOpenCache();});
 return {home,dir,state};
}

test('left open only when offered, unanswered and not deferred by her',t=>{
 const {dir,state}=fixture(t),now=5000;
 assert.equal(agencyLeftOpen(dir,'inner-state',now),false,'no agency state');
 state({considerationUnanswered:{}});assert.equal(agencyLeftOpen(dir,'inner-state',now),false,'never offered');
 state({considerationUnanswered:{'inner-state':{revision:'r1',count:3}}});assert.equal(agencyLeftOpen(dir,'inner-state',now),true);
 assert.equal(agencyLeftOpen(dir,'thoughts',now),false,'per item');
 state({considerationUnanswered:{'inner-state':{revision:'r1',count:3}},considerations:{'inner-state':{revision:'r1',nextAt:now+1000}}});assert.equal(agencyLeftOpen(dir,'inner-state',now),false,'she deferred this revision');
 state({considerationUnanswered:{'inner-state':{revision:'r1',count:3}},considerations:{'inner-state':{revision:'r1',waitForChange:true}}});assert.equal(agencyLeftOpen(dir,'inner-state',now),false,'she waits for change');
 state({considerationUnanswered:{'inner-state':{revision:'r2',count:1}},considerations:{'inner-state':{revision:'r1',nextAt:now+1000}}});assert.equal(agencyLeftOpen(dir,'inner-state',now),true,'old decision on an older revision');
 state({considerationUnanswered:{'inner-state':{revision:'r1',count:3}},considerations:{'inner-state':{revision:'r1',nextAt:now-1}}});assert.equal(agencyLeftOpen(dir,'inner-state',now),true,'her deferral has passed');
});

test('thoughts wait for agency until she leaves them open, then the background judgment runs as usual',async t=>{
 const {dir,state}=fixture(t);let calls=0,now=100000;
 const core={dir,config:{enabled:true,thoughtsEnabled:true,maxThoughtsDaily:10},sourceId:()=>'role',now:()=>now,date:()=>'day',record:{entries:[]},read:(_n,f)=>structuredClone(f),write:()=>{},
  life:{status:()=>({life:{},activity:{at:1},events:[]}),personalitySources:async()=>({memories:[]}),judge:async()=>{calls++;return {decision:'skip',reason:'暂时保留',targetIds:[],selectedIds:[],allowCreate:false,nextMinutes:30};}}};
 const th=new Thoughts(core);
 await th.tick();assert.equal(calls,0,'owned by agency, nothing left open');
 state({considerationUnanswered:{thoughts:{revision:'r',count:2}},considerations:{thoughts:{revision:'r',nextAt:now+60000}}});
 await th.tick();assert.equal(calls,0,'she deferred it');
 state({considerationUnanswered:{thoughts:{revision:'r',count:2}}});
 await th.tick();assert.equal(calls,1,'left open: the normal background judgment runs (and may still skip)');
});

test('every agency-owned upkeep gate checks the left-open mark',()=>{
 const src=f=>fs.readFileSync(new URL('../lib/'+f,import.meta.url),'utf8');
 for(const [f,id] of [['inner-state.js','inner-state'],['thoughts.js','thoughts'],['personality.js','personality'],['personal-growth.js','growth'],['core.js','reflection'],['host.js','interests'],['inner-agency.js','reflection']])
  assert.ok(src(f).includes("agencyLeftOpen(")&&src(f).includes("'"+id+"'"),f);
});
