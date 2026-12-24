// 2026-12-06 (user: 只定一次或者长时间才对的，看能不能更动态的模型处理；隔一周以上的就是长时间). No network, no model.
import test from 'node:test';
import assert from 'node:assert/strict';
import {daysUntilLot, dayRoll} from '../lib/day-lots.js';
import {nextLookHours, validateTraitAudit} from '../lib/personality.js';

const now = Date.parse('2026-12-06T21:00:00+08:00'), DAY = 86400000;
const date = t => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'}).format(t);
test('the first day the lot comes up is the one drawing every day would give; a higher chance comes sooner on average', () => {
  const k = daysUntilLot('personality', now, 10);
  assert.ok(dayRoll('personality', date(now + k * DAY)) < .1);
  for (let i = 1; i < k; i++) assert.ok(dayRoll('personality', date(now + i * DAY)) >= .1, 'no earlier day came up');
  const mean = c => Array.from({length: 60}, (_, i) => daysUntilLot('p', now + i * DAY, c)).reduce((a, b) => a + b, 0) / 60;
  assert.ok(mean(40) < mean(3));
  assert.equal(daysUntilLot('p', now, 100), 1);
});
test('within a week the model still says the hours; otherwise its chance per day is drawn; an old long answer becomes a chance', () => {
  assert.equal(nextLookHours({nextHours: 30, dailyChance: 0}, 'personality', now), 30);
  const lot = nextLookHours({nextHours: 0, dailyChance: 5}, 'personality', now);
  assert.equal(lot, daysUntilLot('personality', now, 5) * 24); assert.equal(lot % 24, 0);
  assert.equal(nextLookHours({nextHours: 480, dailyChance: 0}, 'personality', now), daysUntilLot('personality', now, 5) * 24, '480 hours: about 5 in 100 a day');
  assert.equal(nextLookHours({nextHours: 0, dailyChance: 0}, 'personality', now), null, 'neither: not usable');
});
test('the check of the traits takes a chance per day instead of 7 to 90 days', () => {
  const audit = validateTraitAudit({verdicts: [], reason: 'r', dailyChance: 8}, [], [], now);
  // 2026-12-09 (user: 时间都不要隔一周): the lot still draws by day, and the check comes on the sixth day at the latest
  assert.equal(audit.nextDays, Math.min(6, daysUntilLot('personality-audit', now, 8))); assert.equal(audit.dailyChance, 8);
  assert.equal(validateTraitAudit({verdicts: [], reason: 'r', dailyChance: 8}, [], [], now, false).nextDays, daysUntilLot('personality-audit', now, 8), 'lookWithinWeek: false gives the lot as it falls');
  assert.equal(validateTraitAudit({verdicts: [], reason: 'r', nextDays: 3}, [], [], now).nextDays, 6, 'an old answer still reads');
  assert.equal(validateTraitAudit({verdicts: [], reason: 'r', nextDays: 3}, [], [], now, false).nextDays, 7);
});
