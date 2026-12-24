// 2026-12-06 (user: “刻度也不要固定”): how much of a dream she remembers and how sure a thought is are numbers the judgment gives;
// the judgment also writes what she still has of the dream. Old step words are still read.
import test from 'node:test';import assert from 'node:assert/strict';
import {validateDream,forgot,recalledText,rememberedText} from '../lib/dream.js';
import {sure,sureText,thoughtsSchema} from '../lib/thoughts.js';

const story='我在档案馆的扫描台前坐着，玻璃台面底下是一整条河，水很浅，票根一张一张顺着水漂过去。我伸手去捞，捞上来的却是一袋热乎的饵块，有人在身后喊我的名字，回头只看见一排空着的椅子。';
const dream=(over={})=>({title:'玻璃下的河',preview:'玻璃下面是一条浅河。',text:story,images:[],seedIds:[],residue:{feeling:'有点怅然',influence:'',validMinutes:120},awareness:'',remembered:30,recalled:'只记得一条很浅的河，还有票根。',lucidity:0,...over});

test('a dream keeps the number and the part she remembers; nothing remembered means forgotten',()=>{
 const d=validateDream(dream(),new Set());assert.equal(d.remembered,30);assert.equal(recalledText(d),'只记得一条很浅的河，还有票根。');assert.equal(rememberedText(d),'记得 30/100');assert.equal(forgot(d),false);
 const none=validateDream(dream({remembered:0,recalled:'还是写了点什么'}),new Set());assert.equal(none.recalled,'','0 keeps nothing');assert.equal(forgot(none),true);
 assert.equal(forgot(validateDream(dream({remembered:40,recalled:''}),new Set())),true,'a number with nothing written down is forgotten too');
 for(const bad of ['clear',101,-1,2.5])assert.throws(()=>validateDream(dream({remembered:bad}),new Set()),undefined,String(bad));
 // old records
 assert.equal(recalledText({remembered:'clear',text:story}),story);assert.equal(recalledText({remembered:'vague',preview:'p',text:story}),'p');assert.equal(forgot({remembered:'forgotten'}),true);assert.equal(rememberedText({remembered:'vague'}),'只剩片段');
});

test('how sure a thought is: a number 0 to 100, old words still read',()=>{
 assert.equal(thoughtsSchema.properties.changes.items.properties.certainty.type,'integer');
 for(const ok of [0,63,100,'clear','mixed','uncertain'])assert.equal(sure(ok),true,String(ok));for(const bad of [101,-3,'high',null])assert.equal(sure(bad),false,String(bad));
 assert.equal(sureText(63),'把握 63/100');assert.equal(sureText('mixed'),'有些拿不准');
});
