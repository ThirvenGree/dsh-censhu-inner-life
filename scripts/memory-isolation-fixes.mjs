// Upgrade the installed upstream adapters without regenerating other local customizations.
export const affected = [
  '@openviking/dsh-memory-plugin/shared/pending-queue.mjs',
  '@openviking/dsh-memory-plugin/runtime.mjs',
  '@kenz1117/dsh-engram/lib/index.js',
  'dsh-memory-evolve/lib/index.js',
];
export function fixAdapter(rel, source, isolationUrl) {
  const once = (before, after) => {
    if (source.includes(after)) return;
    if (source.split(before).length !== 2) throw Error('不匹配的记忆适配入口：' + rel + ' / ' + before.slice(0, 55));
    source = source.replace(before, () => after);
  };
  if (rel === affected[0]) {
    // These two queue types are exclusively the automatic transcript feed. Reviewed memory files use a different API.
    const at = '    const claimedFilename = await claimForReplay(filename);';
    const guard = `    if (entry.type === "addMessage" || entry.type === "commitSession") {
      const claimed = await claimForReplay(filename);
      if (claimed) await rename(join(getPendingDir(), claimed), join(getPendingDir(), claimed + ".unreviewed"));
      skipped++;
      continue;
    }`;
    once('    if ((entry.retries || 0) >= getMaxRetries()) {', guard + '\n    if ((entry.retries || 0) >= getMaxRetries()) {');
    if (!source.includes(at)) throw Error('未找到 OpenViking 队列认领');
  }
  if (rel === affected[1]) {
    once('dispose(session) {\n    const state', 'dispose(session) {\n    // Raw DSH transcripts are never a reviewed write, including on shutdown.\n    if (session?.id) {\n      const closing = this.states.get(session.id);\n      this.states.delete(session.id);\n      return closing?.writes;\n    }\n    const state');
  }
  if (rel === affected[2]) {
    const anchor = 'const sqlSetStatus = db.prepare(';
    const history = `// Keep historical visibility independent of the prunable operation log.
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='censhu_remember_visibility'").get()) {
    db.exec("SAVEPOINT censhu_visibility_init");
    try {
      db.exec(\`CREATE TABLE IF NOT EXISTS censhu_source_visibility(seq INTEGER PRIMARY KEY, source_id TEXT NOT NULL, at INTEGER NOT NULL, op TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS censhu_visibility_lookup ON censhu_source_visibility(source_id,at,seq);
        INSERT OR IGNORE INTO censhu_source_visibility SELECT seq,target_id,at,op FROM op_log WHERE target_id IS NOT NULL AND op IN ('forget','restore');
        CREATE TRIGGER IF NOT EXISTS censhu_remember_visibility AFTER INSERT ON op_log
        WHEN NEW.target_id IS NOT NULL AND NEW.op IN ('forget','restore')
        BEGIN INSERT INTO censhu_source_visibility VALUES(NEW.seq,NEW.target_id,NEW.at,NEW.op); END;\`);
      db.exec("RELEASE censhu_visibility_init");
    } catch (error) {
      db.exec("ROLLBACK TO censhu_visibility_init; RELEASE censhu_visibility_init");
      throw error;
    }
  }
  `;
    once(anchor, history + anchor);
    const point = 'params.push(filter.asOf, filter.asOf);';
    once(point, point + `\n                    conditions.push("(source_node_id IS NULL OR EXISTS (SELECT 1 FROM nodes n WHERE n.id=facts.source_node_id AND COALESCE((SELECT h.op FROM censhu_source_visibility h WHERE h.source_id=n.id AND h.at<=? ORDER BY h.at DESC,h.seq DESC LIMIT 1), CASE WHEN n.status='forgotten' AND NOT EXISTS (SELECT 1 FROM censhu_source_visibility h WHERE h.source_id=n.id) THEN 'forget' ELSE 'active' END) != 'forget'))");
                    params.push(filter.asOf);`);
  }
  if (rel === affected[3]) {
    // Older installers used an inline catch. The shared helper owns fail-closed behavior now.
    const pattern = /\(\(\) => \{ try \{ return (?:identityOnlySnapshot|requiresReviewedCapture)\(agent\) \} catch \{ return false \} \}\)\(\)/g;
    source = source.replace(pattern, 'identityOnlySnapshot(agent)');
    // An older install script inserted the identity guard twice after upstream comments changed.
    if (!source.includes('isPrivateSession(agent) || identityOnlySnapshot(agent)')) throw Error('未找到记忆演化身份快照入口');
    if (!/^import \{[^}]*\bidentityOnlySnapshot\b[^}]*\}/m.test(source)) source='import {identityOnlySnapshot} from '+JSON.stringify(isolationUrl)+';\n'+source;
  }
  return source;
}
