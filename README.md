# ai-skills

个人 AI 编程工作流 skills 源（Claude Code / Codex / cc-switch 通用）。

## Skills 索引

| Skill | 用途 |
|---|---|
| [dev-flow](./dev-flow/) | 开发流程关口。新需求 G1-G6：需求澄清 → 规格（EARS 验收标准 + 增量变更 + 7 列业务字段表 + 非功能需求适用性）→ 先设计表再设计接口（字段级接口契约 + 数据消费者 / 调用方影响 + 风险触发检查）→ 垂直切片按批实现（逐任务行为验证）→ 覆盖与回归审计（AC 四态结论、证据有效性，报告绑定代码状态 + 条件 diff 摘要）；修 bug B1-B3：根因五阶段（无法复现走证据链，证据不足标调查停滞）→ 最小修复 → 验证（verified/partial/failed，记最小代码状态）→ 同类排查与防复发；G3.5 工作量评估：人+AI 协作口径、开发 / 测试联调 / 外部等待分开计、+1 天缓冲，核心输出预计完成日期。常驻 Token 纪律（细则下沉阶段模板、证据引用不复制）；借鉴来源、版本基准与维护验收见 `dev-flow/SOURCES.md`。 |
| [agents-template.md](./agents-template.md) | AGENTS.md 骨架模板。新仓库起步用：拷到仓库根改名为 AGENTS.md，填 `{{占位符}}`、删不适用节。通用节（总原则/分层/事务/编码口径/字段链路/Git/验证/禁止清单）已固化，领域硬规则留占位。由 pms 与 ship-shore-sync 两份实战版提炼（2026-10-10）。 |
| [guard](./guard/) | guard-hook：**通用** PreToolUse 安全钩子（Claude Code / Codex 等实现该协议的宿主通用；DB 只读 / 密钥读取与搬运 / cwd 外只读 / 回收站删除引导；字段名与工具名多套容错、拦截输出兼给新旧两种形状，127 用例 + 输出形状回归）。`~/.claude/` 下为生效副本，本目录为源；settings.json 含凭据永不入库。 |
| [notify](./notify/) | notify-hook：**通用**任务提醒钩子（Claude Code / Codex 共用同一脚本与配置）。单文件 node 零依赖，每渠道各配宽限期（默认：桌面/ntfy/Bark 立即，钉钉/飞书/企微 10 秒未回话才推）+ 响应即取消（用户一发消息即作废排队中的推送）；客户端名走 `--app=`，载荷字段多套命名兼容；`--test` 自检打所有渠道并打印返回码，33 用例回归。配置 `~/.claude/notify-config.json` 含 webhook 凭据，永不入库。 |

## 安装

- **Claude Code skill**：把 skill 文件夹拷到 `~/.claude/skills/`（用户级，全部项目生效）或项目 `.claude/skills/`（单项目）
- **Codex**：拷到 `~/.codex/skills/`
- **cc-switch**：Skills 管理 → 从 GitHub 仓库安装，勾选同步目标工具
- **钩子（guard / notify）**：不是 skill，拷 `*.js` 到 `~/.claude/` 后在 `~/.claude/settings.json` 注册 hooks；各目录 README 有完整片段

## 维护约定

本仓库是**源**；各机器的 skills 目录是**生效副本**。修改流程：改本仓库 → commit → 手动同步到各生效目录（或经 cc-switch 重新安装）。skill 的 description 决定自动触发时机，改动时注意保持触发词覆盖（新需求 / PRD / bug 等自然说法）。

- **dev-flow 维护验收**：改完按 `dev-flow/SOURCES.md`「维护验收（含 Token 成本）」逐项过；常驻 `SKILL.md` 尽量不增长，新细则优先下沉到对应阶段模板。
