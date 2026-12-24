// 2026-11-19: while the agency plugin owns her time, inner-life's background upkeep (inner state, thoughts, interests,
// personality, personal growth, reflection) waits for her to choose it in an agency round. In practice she was offered
// these every round and answered none for five days (19 to 42 rounds each), so her inner state expired on 11-14 and
// nothing was sorted since. The agency plugin already says an unanswered offer is not a refusal.
// So: when she has been offered an item and left it without a decision, that item's own background tick runs again as
// it did before agency took over. Its usual timing, budget and revision checks still apply, and the model in that run
// still decides whether to update anything. When she does decide (does it herself, or defers it with a reason and a
// time), the agency plugin drops the unanswered mark and the background waits for her again.
// Ids are the agency consideration ids: inner-state, thoughts, interests, personality, growth, reflection.
import fs from 'node:fs';
import path from 'node:path';

let cache = {file: '', mtime: -1, value: null};

function agencyState(dir) {
  const file = path.join(path.dirname(dir), 'censhu-agency', 'state.json');
  let st; try { st = fs.statSync(file); } catch { return null; }
  if (cache.file !== file || cache.mtime !== st.mtimeMs) {
    try {
      const s = JSON.parse(fs.readFileSync(file, 'utf8'));
      cache = {file, mtime: st.mtimeMs, value: {unanswered: s.considerationUnanswered || {}, decisions: s.considerations || {}}};
    } catch { return null; }
  }
  return cache.value;
}

/** True when the agency plugin offered this item, she left it without a decision, and no decision of hers defers it. */
export function agencyLeftOpen(dir, id, now = Date.now()) {
  if (!dir) return false;
  const s = agencyState(dir); if (!s) return false;
  const open = s.unanswered[id]; if (!open || !(open.count >= 1)) return false;
  const d = s.decisions[id];
  if (d && d.revision === open.revision && (d.waitForChange || Number(d.nextAt) > now)) return false;
  return true;
}

export function resetAgencyOpenCache() { cache = {file: '', mtime: -1, value: null}; }
