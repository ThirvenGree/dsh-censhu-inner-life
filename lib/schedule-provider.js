// 2026-11-17: inner-life items for the life plugin's 节奏复核 (dsh-cen-shu-life lib/schedule-review.js):
// the next attention round (earlier / later / skip this one / a focus for that round) and tonight's next dream look.
const MINUTE = 60000;
const gapMs = core => (core.life.timing?.('innerMinimumMinutes', core.config.minimumMinutes) ?? core.config.minimumMinutes) * MINUTE;

export function innerScheduleProvider(core) {
  return {
    key: 'inner', plugin: '独处',
    list(now) {
      const out = [], r = core.record;
      if (core.config.enabled && Number.isFinite(r.nextAt) && r.nextAt > now) {
        // The round also waits for the minimum gap after the last judgment, so "earlier" cannot go below that.
        const earliest = Math.max(1, Math.ceil(((r.lastJudgmentAt || 0) + gapMs(core) - now) / MINUTE));
        // 2026-12-06 (user: 上班也照常): 节奏复核 pushed this to the evening whenever she was at work ("不适合静心独处反思"),
        // and past her sleep, which quiet() already keeps the round out of. It may still bring a round earlier or leave a
        // focus; it no longer puts one off or skips it.
        out.push({id: 'attention', what: '下一次独处关注（看看最近的事，决定要不要独处反思；上班时也会想事情，她休息的时段程序本来就不做）', at: r.nextAt, actions: ['earlier', 'change'], min: Math.min(earliest, 1440), max: 1440, ...(r.scheduleFocus ? {direction: r.scheduleFocus.text} : {})});
      }
      const night = core.dreams?.record?.nights?.findLast(n => n.status === 'later' && n.nextAt > now);
      if (night) out.push({id: 'dream', what: '今晚下一次看她有没有在做梦', at: night.nextAt, actions: ['earlier', 'later'], min: 1, max: 600});
      return out;
    },
    apply(id, d) {
      const r = core.record;
      if (id === 'attention') {
        if (d.action === 'earlier' || d.action === 'later') r.nextAt = d.at;
        else if (d.action === 'cancel') r.nextAt = Math.max(r.nextAt || 0, core.now()) + gapMs(core);
        else if (d.action === 'change') r.scheduleFocus = {text: d.note, reason: d.reason, at: core.now()};
        core.save();
        return;
      }
      if (id === 'dream') {
        const night = core.dreams?.record?.nights?.findLast(n => n.status === 'later' && n.nextAt > core.now());
        if (night) { night.nextAt = d.at; core.dreams.save(); }
        return;
      }
      throw Error('未知的独处节奏项：' + id);
    },
  };
}
