// 2026-11-11：测试会话里交给工作区被拒时，告诉她在测试会话里该怎么做（11-10 实机：她改用浏览器直控逛 B 站，或只读字幕）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {installToolIsolation,TEST_WRITE_DENIAL,testDenialFor} from '../lib/tool-isolation.js';

test('test sessions: handing work to a workspace is still denied, with the right hint for B站, 抖音 and social places', async()=>{
  const home=process.env.DSH_HOME,dir=fs.mkdtempSync(path.join(os.tmpdir(),'inner-test-hint-'));
  process.env.DSH_HOME=dir;
  let gate,guard;
  const ctx={on(name,fn){gate=fn;return ()=>{};},tools:{guard(fn){guard=fn;return ()=>{};}}};
  try {
    fs.mkdirSync(path.join(dir,'runtime-recovery'));
    fs.writeFileSync(path.join(dir,'runtime-recovery/test-workspace.json'),JSON.stringify({path:path.join(dir,'workspace')}));
    installToolIsolation(ctx,()=>true);
    const probe={session:{id:'session-probe-hint',header:{cwd:path.join(dir,'workspace')}}};
    const main={session:{id:'session-main-hint',header:{cwd:path.join(dir,'qq-bridge')}}};
    const run=async(agent,args)=>{const exec={agent,name:'censhu_agency_workspace',arguments:args};const d=await gate(exec,()=>({kind:'allow'}));return {kind:d.kind,reason:d.reason,guard:guard(exec)};};
    const bili=await run(probe,{place:'bili-watch',task:'随便逛逛'});
    assert.equal(bili.kind,'deny'); assert.ok(bili.reason.startsWith(TEST_WRITE_DENIAL)); assert.match(bili.reason,/view <BV> quick 或 detail/); assert.match(bili.reason,/不要改用浏览器直控/); assert.equal(bili.guard,bili.reason);
    assert.match((await run(probe,{place:'bili-revisit'})).reason,/养鱼插件/);
    assert.match((await run(probe,{place:'douyin-watch'})).reason,/douyin_observe/);
    assert.match((await run(probe,{place:'douyin-social'})).reason,/douyin_chat_\*/);
    assert.equal((await run(probe,{place:'browser'})).reason,TEST_WRITE_DENIAL,'其他地方仍是原来的提示');
    assert.equal((await run(main,{place:'bili-watch'})).kind,'allow','正式会话照常交给工作区');
    assert.equal(testDenialFor({name:'engram_save'}),TEST_WRITE_DENIAL);
  } finally { if(home===undefined)delete process.env.DSH_HOME; else process.env.DSH_HOME=home; }
});
