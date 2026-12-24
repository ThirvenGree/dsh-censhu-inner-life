// 2026-12-06 (user: 只定一次或者长时间才对的，看能不能更动态的模型处理；隔一周以上的就是长时间). The same daily lot as the
// life plugin's lib/day-lots.js: the model says how likely a thing is on any one day, and the program draws once for each
// day. Here the first day the lot comes up is worked out at once, so the time is kept where the rest of the plugin
// already keeps it (nextAt); the day it gives is the one drawing every day would give.
import {createHash} from 'node:crypto';

const DAY = 86400000;
// 2026-12-06 (user: 现在包括之后涉及到随机的都使用这个): the shared source's daily lot (keyed BLAKE3, secret seed; see
// dsh-cen-shu-life/lib/entropy.js). The old sha256(key|date) stays only for when the life plugin is not loaded (own tests).
export const dayRoll = (key, date) => { const s = globalThis[Symbol.for('dsh.censhu.entropy.v1')]; return s?.dayRoll ? s.dayRoll(key, date) : parseInt(createHash('sha256').update(key + '|' + date).digest('hex').slice(0, 12), 16) / 2 ** 48; };
const dateOf = (t, timeZone) => new Intl.DateTimeFormat('en-CA', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'}).format(t);
/** Days from `since` to the first later day whose lot comes up (chance per day, in hundredths); at most `limit`. */
export function daysUntilLot(key, since, chance, {timeZone = 'Asia/Shanghai', limit = 400} = {}) {
  const p = Math.max(0, Math.min(100, Number(chance) || 0)) / 100; if (!p) return limit;
  for (let k = 1; k <= limit; k++) if (dayRoll(key, dateOf(since + k * DAY, timeZone)) < p) return k;
  return limit;
}
