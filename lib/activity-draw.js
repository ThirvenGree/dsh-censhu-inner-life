/* 2026-12-07 (user: 全面审查有什么能换成模型给可能、程序抽签，来避免固定、模型偏好或坍缩).
 * Real records: when she was alone with time, the attention step picked activity=experience 11 times out of 11, although
 * recall and browse were open to her (autonomousTools on). A single pick goes to the model's favourite every time.
 * Now the model gives how likely each way of spending this time is (0–100, independent numbers), and the program draws
 * one with the shared randomness source, in proportion. Browse is left out when autonomous tools are off.
 * A decision without chances (older records, tests) keeps its own activity. */
import {entropyRandom, uniformIndex} from './entropy-link.js';

export const ACTIVITY_WAYS = ['experience', 'recall', 'browse'];

const chance = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0; };

/** Valid when absent, or an object with integer 0–100 for each way. */
export function validActivityChances(value) {
  if (value === undefined) return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return ACTIVITY_WAYS.every(k => value[k] === undefined || (Number.isInteger(value[k]) && value[k] >= 0 && value[k] <= 100));
}

/** {activity, also?, drawn, chances}. drawn=false when the model gave no chances (its own activity stands).
 *  2026-12-12 (user: 全部处理): each way is drawn on its own chance, so one stretch alone can hold several (also); the one the code
 *  goes by (activity) is one of those, drawn again. None drawn: one in proportion, as before. */
export function drawActivity(decision, {autonomousTools = false, random = entropyRandom} = {}) {
  const own = decision?.activity === 'browse' && !autonomousTools ? 'experience' : decision?.activity || 'experience';
  const given = decision?.activityChances;
  if (!given || typeof given !== 'object') return {activity: own, drawn: false};
  const ways = ACTIVITY_WAYS.filter(k => k !== 'browse' || autonomousTools);
  const chances = Object.fromEntries(ways.map(k => [k, chance(given[k])]));
  const total = ways.reduce((s, k) => s + chances[k], 0);
  if (!total) return {activity: decision?.activity === 'uncertain' ? 'uncertain' : 'experience', drawn: false, chances};
  const got = ways.filter(k => chances[k] > 0 && uniformIndex(100, random) < chances[k]);
  if (got.length) { const activity = got.length > 1 ? got[uniformIndex(got.length, random)] : got[0], also = got.filter(k => k !== activity); return {activity, ...(also.length ? {also} : {}), drawn: true, chances}; }
  let at = uniformIndex(total, random);
  for (const k of ways) { if (at < chances[k]) return {activity: k, drawn: true, chances}; at -= chances[k]; }
  return {activity: ways.at(-1), drawn: true, chances};
}
