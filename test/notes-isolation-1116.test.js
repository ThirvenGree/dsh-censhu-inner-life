// 2026-11-16: 岑舒笔记 can be written from her own life session; test sessions may only list and read it.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {testSessionWrite} from '../lib/tool-isolation.js';
test('notes: own tool in her life session, read-only in test sessions',()=>{
 assert.match(fs.readFileSync(new URL('../lib/tool-isolation.js',import.meta.url),'utf8'),/const ownTools=new Set\(\[[^\]]*'censhu_notes'\]\)/);
 const agent={session:{id:'notes-probe',cwd:path.join(os.tmpdir(),'qq-bridge-self-test')}};
 const probe=action=>testSessionWrite({name:'censhu_notes',arguments:{action},agent});
 assert.equal(probe('list'),false);assert.equal(probe('read'),false);assert.equal(probe('write'),true);assert.equal(probe('delete'),true);
});
