// 2026-12-08 (user: 独处插件的注意判断没有接到世界图上，这个处理).
// Where the world's "it has changed" meets her "attend now, later, only note".
//
// The life plugin keeps the world as it is beside the world as she knows it: a thing that changed where she is stays
// unknown to her until she notices. The attention judgment here decides, thing by thing, whether something is attended,
// left for later or only noted. The two did not meet: the attention judgment only ever saw what had already reached her.
//
// Now what has changed around her and she has not noticed is offered to the same judgment as a chance to perceive,
// beside the observations. It never enters her queue as such: only the judge sees it. For each chance the judgment
// gives its chances as for any item and the program draws:
//   attend   she notices it now and it is on her mind: the life plugin marks it known, and it becomes an observation
//            this round is about
//   record   she saw it and thought nothing of it: known, noted, not dwelt on
//   later    she did not notice. It stays as it was; she gets the chance again after the minutes the judgment gave
// Whether the change is still in front of her is the life plugin's to say when the draw is applied (she may have left,
// or noticed it some other way); a chance that is gone is dropped without a trace. No call of its own.
const HOWS = { attend: '独处的时候留意到的', record: '看见了，没往心里去' };

/** The chances that may be put to this round's judgment: well-formed, not waiting for their time, at most a dozen. */
export function chanceInput(list, revisit, now) {
  const out = [],
    seen = new Set();
  for (const c of Array.isArray(list) ? list : []) {
    if (!c || typeof c.id !== 'string' || !c.id || c.id.length > 200 || typeof c.thing !== 'string' || !c.thing) continue;
    if (seen.has(c.id) || !c.data || typeof c.data !== 'object' || revisit?.[c.id] > now) continue;
    seen.add(c.id);
    out.push({ id: c.id, thing: c.thing, at: Number.isFinite(c.at) ? c.at : now, data: c.data });
    if (out.length >= 12) break;
  }
  return out;
}

/** Apply the drawn plan to the chances. Returns the plan for the queue (chances she did not come to know taken out),
 *  the observations she now has, how many she missed, and when each missed one may be offered again. */
export function settleChances({ plan, chances, life, sessionId, now, revisit = {} }) {
  const byId = new Map((chances || []).map((c) => [c.id, c])),
    kept = [],
    rows = [],
    next = Object.fromEntries(Object.entries(revisit).filter(([, t]) => t > now));
  let missed = 0;
  for (const item of plan || []) {
    const c = byId.get(item.id);
    if (!c) {
      kept.push(item);
      continue;
    }
    if (item.decision === 'attend' || item.decision === 'record') {
      let seen = [];
      try {
        seen = life.worldNotice?.({ sessionId, things: [c.thing], how: HOWS[item.decision] }) || [];
      } catch {}
      const s = Array.isArray(seen) ? seen.find((x) => x?.id === c.thing) : null;
      if (!s) continue; // no longer in front of her, or known by now: nothing happened
      rows.push({
        id: c.id,
        kind: 'world-noticed',
        at: now,
        receivedAt: now,
        state: 'pending',
        data: { name: String(s.name || '').slice(0, 60), stageText: String(s.what || '').slice(0, 300), how: HOWS[item.decision] },
      });
      kept.push(item);
      delete next[c.id];
    } else {
      missed++;
      next[c.id] = now + item.revisitMinutes * 60000;
    }
  }
  return { plan: kept, rows, missed, revisit: next };
}
