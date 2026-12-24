// 2026-11-11: request bodies are decoded once from bytes, so a character split across chunks survives.
import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';
import {body} from '../lib/host.js';
const feed=(parts)=>{const req=new EventEmitter();const p=body(req);for(const x of parts)req.emit('data',x);req.emit('end');return p;};
test('a Chinese character split between chunks is kept intact',async()=>{
 const buf=Buffer.from(JSON.stringify({name:'青枔',note:'岑舒'}));const cut=buf.indexOf(Buffer.from('枔'))+1;
 assert.deepEqual(await feed([buf.subarray(0,cut),buf.subarray(cut)]),{name:'青枔',note:'岑舒'});
 const bytes=[...buf].map(b=>Buffer.from([b]));assert.deepEqual(await feed(bytes),{name:'青枔',note:'岑舒'},'one byte per chunk');
});
test('the size limit counts bytes and bad JSON is rejected',async()=>{
 await assert.rejects(feed([Buffer.alloc(48001,0x20)]),/请求过大/);
 await assert.rejects(feed([Buffer.from('{bad')]),/JSON无效/);
 assert.deepEqual(await feed([]),{});
});
