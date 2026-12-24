// 2026-12-10: test helper. A night is now looked at in two calls: the look at one stretch of sleep (is it time, how
// likely is a dream; the program draws) and, on a hit, the writing of that dream. The stand-in answers of the dream
// tests are written as one object {decision, reason, nextMinutes, dream, sorting}; this hands each call its part.
// decision 'dream' is a chance of 100 (lookChance sets another), 'none' a chance of 0, 'later' / 'uncertain' wait.
import {dreamLookPrompt, dreamPrompt} from '../lib/dream.js';

export function stretchReply(prompt, v) {
  if (prompt === dreamPrompt) return {dream: v?.dream};
  if (prompt !== dreamLookPrompt) return v;
  const wait = v?.decision === 'later' || v?.decision === 'uncertain';
  if (v?.decision !== 'dream' && v?.decision !== 'none' && !wait) return v;   // an answer the program must refuse
  return {decision: wait ? 'later' : 'asleep', reason: v.reason, nextMinutes: wait ? v.nextMinutes : 0,
    chance: wait ? 0 : Number.isInteger(v.lookChance) ? v.lookChance : v.decision === 'dream' ? 100 : 0, again: Number.isInteger(v.again) ? v.again : 0,
    ...(v.sorting ? {sorting: v.sorting} : {})};
}
export const isLook = call => call.prompt === dreamLookPrompt, isWrite = call => call.prompt === dreamPrompt;
