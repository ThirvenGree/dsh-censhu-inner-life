// 2026-12-06 (dsh-cen-shu-life docs/real-world-research-8-20261206.md; user: “那除了重启都做”, “感觉例子只会有负面作用”).
// Her diary gets one way of writing drawn for each entry from the lots the life plugin keeps, and the fixed example
// sentences are out of the prompts here.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {lifeWordingNote, drawWay} from '../lib/wording-note.js';

const src = f => fs.readFileSync(new URL('../lib/' + f, import.meta.url), 'utf8');

test('one way of writing is drawn for each entry, by the chances the reading gave', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wway-')), dir = path.join(home, 'censhu-inner-life'), now = Date.parse('2026-12-06T20:00:00+08:00');
  try {
    fs.mkdirSync(dir, {recursive: true}); fs.mkdirSync(path.join(home, 'cen-shu-life'), {recursive: true});
    const file = path.join(home, 'cen-shu-life', 'wording-habits.json'), ways = [{way: '从手上的一个动作写起', chance: 30}, {way: '只写两三句就停', chance: 30}];
    fs.writeFileSync(file, JSON.stringify({noteText: '', noteUntil: now + 3600000, ways, wayNone: 40}));
    assert.match(lifeWordingNote(dir, now, .1), /【这一次可以这样写】从手上的一个动作写起。.*只是一个建议/);
    assert.match(lifeWordingNote(dir, now, .45), /只写两三句就停/);
    assert.equal(lifeWordingNote(dir, now, .9), '', 'the lot can say: none this time');
    assert.equal(lifeWordingNote(dir, now + 7200000, .1), '', 'not after the reading has gone old');
    fs.writeFileSync(file, JSON.stringify({noteText: '【最近写得很多的说法】踏实', noteUntil: now + 3600000}));
    assert.equal(lifeWordingNote(dir, now, .1), '【最近写得很多的说法】踏实', 'a record from before the ways is read as it was');
  } finally { fs.rmSync(home, {recursive: true, force: true}); }
  assert.equal(drawWay([{way: 'a', chance: 0}], 0, .5), null); assert.equal(drawWay(null, 0, .5), null);
});

test('fixed example sentences are out of the prompts', () => {
  assert.ok(!src('host.js').includes('两个动作重复，其中一个总晚一点'));
  assert.ok(!src('interests.js').includes('认得这种缝法了'));
});
