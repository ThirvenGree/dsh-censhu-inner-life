# 梦的调研与实现

2026-11-10 阅读了下面几个项目的文档和源码。只借做法，没有复制代码，也没有引入依赖。

## 读了什么

| 项目 | 读的内容 | 做的事 |
|---|---|---|
| [zyy0463/dreams](https://github.com/zyy0463/dreams)（14 星） | `dreams.js` 全文 | 每天凌晨让模型写一条梦，存 JSON，近 18 小时的梦注入系统提示 |
| [companion-emergence](https://github.com/hanamorix/companion-emergence)（65 星） | `brain/engines/dream.py`、`dream_seeds.py` | 空闲时从近 24 小时的记忆里选种子，沿关联扩散出邻近记忆，写成梦并加强关联 |
| [commonplace `/dream`](https://github.com/joehalliwell/commonplace/pull/164) | `SKILL.md`、`design.md`、`imagery.md`、`residue.py` | 随机抽 12 段材料，逐段变成意象，再编成梦，最后由代理写醒后的看法 |
| [OpenClaw Dreaming](https://docs.openclaw.ai/concepts/dreaming.md) | 官方文档 | 每天 3:00 分三段整理记忆，另写一篇梦日记 |
| [Claude Managed Agents Dreams](https://platform.claude.com/docs/en/managed-agents/dreams) | 官方文档 | 读旧记忆库和会话，产出新记忆库，原库不动 |
| [Letta Memory & dreaming](https://docs.letta.com/guides/agents/sleep-time-agents) | 官方文档 | 后台子代理整理记忆，可选第二个会话先审核 |

## 借了什么

| 做法 | 来自 | 在这里怎么用 |
|---|---|---|
| 梦的字段：标题、预览、正文、余味、醒后意识、清醒度 | zyy0463/dreams | 照用，另加“醒来记得多少”和意象的来源编号 |
| 空梦只重试一次，再不行当晚无梦 | zyy0463/dreams | 改成由来源审核判断，没通过时带着原因重写一次 |
| 错过定时就在之后补一次 | zyy0463/dreams | 夜里 DSH 没开，醒后补考虑一次 |
| 注入时写明“不是现实事件” | zyy0463/dreams | 上下文段和私人收藏的正文都写明 |
| 近 24 小时的经历当种子 | companion-emergence | 这一天的日记、经历、没放下的矛盾等都带编号交给模型 |
| 最近当过种子的要避开 | companion-emergence | 前三晚用过的材料标 `usedRecently`，用不用由模型定 |
| 做梦不加强正在淡出的记忆 | companion-emergence | 收集材料不经过记忆召回，不记使用次数；梦不写回任何记忆 |
| 材料一半近期、一半随机取更早的 | commonplace | 程序从更早的日记里随机抽最多 4 段 |
| 材料变意象的两种办法：原样放错地方、把一句话当真 | commonplace | 写进生成提示 |
| 提示词每多一条规则，每场梦里都会多一样东西；否定句会引出它禁止的内容 | commonplace `design.md` | 生成提示只写做法，不列“不要写什么” |
| 做梦的永远是代理自己；梦不作为来源 | commonplace | “我”始终是岑舒；梦里别人的言行不是真的 |
| 梦不能成为以后梦的材料 | ferricula | 材料里没有梦这一类 |
| 梦的叙事不能升级成记忆 | OpenClaw | 梦不进记忆、长期知识、人物演化 |
| 模型只给决定，由程序落盘；先校验再写 | OpenClaw | 程序校验编号和字段，审核通过才保存 |
| 生成和审核分开 | Letta、本插件原有做法 | 另一次温度 0 的 Gemini 调用做来源审核 |

## 没有照搬的

- **固定时刻和数值阈值**：zyy0463/dreams 固定每天 4:30，companion-emergence 用悲伤数值过线触发。这里有没有梦、什么时候梦都由 Gemini 判断，程序只限定“在休息时段里”和每晚调用上限。
- **模板句黑名单**：zyy0463/dreams 用正则拦“意象围绕……浮动”这类句子。这里交给来源审核判断是不是一场具体的梦。
- **按公式选种子**：companion-emergence 用情绪一致度、身份重合度加权打分。这里把材料都给模型，由模型取舍。
- **梦写进记忆并加强关联**：companion-emergence 把梦存成一条记忆并加强种子和邻近记忆的边。这里的记忆由已有的记忆插件和长期知识层负责，梦不参与。
- **多个子代理分阶段、互相看不到来源**：commonplace 为了让意象脱离原文用了六个阶段。这里一晚只有一次生成和一次审核。

## 夜间整理的范围

“顺带整理记忆”在这里指：模型在同一次调用里把这一天过一遍，给出哪些事连着、哪些没解决、哪些可以放下，每项引用材料编号，经审核后保留一天，交给第二天的内在状态判断和注意判断参考。

它不改写、不合并、不删除任何记忆，也不改变长期知识里的重要度和活跃度。真正的记忆整理仍由生活插件的长期知识层（`lib/knowledge/`）按自己的节奏做。

## 没有验证的

- 没有用真实 Gemini 跑过生成和审核，梦写得好不好、审核松紧是否合适，要等真实运行后再调提示词。
- 主动进行的回合资料已经接上梦的余味和夜间整理（由它的 Gemini 处境摘要判断是否相关），但没有在真实回合里跑过。
