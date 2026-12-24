// 2026-12-06 (the checked analysis; user: “按核对后的改，并且固定的由模型来处理会更好更动态的，由Gemini来处理”).
// Her diary gets the life plugin's note on the words and shapes her writing keeps reaching for (a reminder), recent entries
// go along only as what they were about, and the old entries are given for recall only when she is recalling.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {lifeWordingNote} from '../lib/wording-note.js';
import {reflectionPrompt} from '../lib/prompts.js';

const src = f => fs.readFileSync(new URL('../lib/' + f, import.meta.url), 'utf8');

test('the wording note: read beside this plugin, only while it holds', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wnote-')), dir = path.join(home, 'censhu-inner-life'), now = Date.parse('2026-12-06T10:00:00+08:00');
  try {
    fs.mkdirSync(dir, {recursive: true}); fs.mkdirSync(path.join(home, 'cen-shu-life'), {recursive: true});
    assert.equal(lifeWordingNote(dir, now), '', 'nothing written yet');
    fs.writeFileSync(path.join(home, 'cen-shu-life', 'wording-habits.json'), JSON.stringify({noteText: '【最近反复出现的写法】开头总写天气', noteUntil: now + 3600000}));
    assert.match(lifeWordingNote(dir, now), /开头总写天气/);
    assert.equal(lifeWordingNote(dir, now + 7200000), '', 'an old note is not given');
  } finally { fs.rmSync(home, {recursive: true, force: true}); }
  assert.match(src('dsh-worker.js'), /lifeWordingNote\(this\.core\.dir\)/);
});

test('recent entries go along as what they were about; old ones for recall only when she recalls', () => {
  const core = src('core.js');
  assert.match(core, /recentBriefly=attempt\.input\.reflectionCatalog\.slice\(-4\)\.map\(x=>\(\{id:x\.id,at:x\.at,feeling:x\.feeling,intention:x\.intention\}\)\)/);
  assert.match(core, /\[drawn\.activity,\.\.\.\(drawn\.also\|\|\[\]\)\]\.includes\('recall'\)/);   // 2026-12-12: recall may be one of several drawn
  assert.match(reflectionPrompt, /recentBriefly/); assert.match(reflectionPrompt, /写多长、在哪儿停/);
});
