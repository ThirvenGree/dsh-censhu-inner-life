# 中断动作核实与恢复

2026-11-14：动作派发前登记，回执缺失不等于未执行。进程恢复后同一任务沿用原 thread；不能清空账本重跑。

主动进行设置页增加「中断动作 · 核实并重试」：

- 文件按预先登记的路径、字节数和 SHA-256 核对。匹配后更新为 completed。
- 图片从原 callId 对应的工具结果取得 captureId/artifactHash，回读实际图片文件核对格式及哈希。
- QQ 从原 callId 回执取得 messageId，调用本机网关 get_msg/get_login_info 核对发送方、目标及消息编号。不会仅凭文字相似认定已发送。
- QQ 主会话主动交接的发送与生图都纳入持久化登记。验证子动作后才能确认父交接。
- 找不到回执、图片被修改、平台离线、原消息无法确认时保持 unknown/uncertain；按钮只重试核实，不重新派发工具。
- 全部核实后允许重新考虑余下打算，保留原任务编号、证据及当前实际时间。已有动作继续被去重。
- 核实期间不并发开新回合；插件卸载、任务变化或会话开始执行时，旧核实任务不回写。

## 可重复验证

运行 `node --test test/interruption-process.test.js test/action-reconcile.test.js test/action-ledger.test.js`。
可通过 `INTERRUPTION_REPORT_DIR` 指定保留报告的目录；每次创建新的隔离子目录。

故障注入在真实子进程完成外部动作、调用 post-execute 之前，父进程执行 SIGKILL（Windows 为强制终止），随后创建全新进程恢复。
文件真实写入隔离磁盘；图片与发送使用本机 HTTP 模拟外部服务和真实图片文件。测试使用生产 lifeActionGate、guardContactMedia、ActionLedger 和 verifySent，不发真实 QQ、不调用付费生图、不写正式记忆。

这是进程崩溃测试，不是整机断电测试，也不是 Google 生图与真实 QQ 的端到端验收。缺少平台可查询回执时保持未知，不保证任意外部工具恰好执行一次。不会凭相似描述推断完成，也不自动重放任意命令行副作用。
