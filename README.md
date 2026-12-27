# ai-skills

个人 AI 编程工作流 skills 源（Claude Code / Codex / cc-switch 通用）。

## Skills 索引

| Skill | 用途 |
|---|---|
| [dev-flow](./dev-flow/) | 开发流程关口。新需求 G1-G6：完整 / 轻量需求理解 → 按实际变更生成规格（EARS、增量变更、实际涉及的七列业务字段表和 NFR）→ 按需设计，数据结构与接口可合并展示但独立确认（字段契约、消费者 / 调用方、风险触发）→ 主 Agent 逐任务内联实现与行为验证，批次只共享准备和适用检查 → 四类独立审计（AC、字段契约、消费者、回归），证据用 E 引用共享状态 S，最终 diff 复核；每个需求只有一个权威任务记录文件（`design.md`、并入式 `spec.md` 或 `root-cause.md`），不再强制新建 `progress.md`，历史文件兼容续读；G6 整体审查后若改代码必须回流 G5。修 bug B1-B3：根因五阶段 → 最小修复 → 验证 → 防复发；G3.5 工作量评估。常驻 Token 纪律（细则下沉阶段模板、证据引用不复制）；借鉴来源、版本基准与维护验收见 `dev-flow/SOURCES.md`。 |
| [agents-template.md](./agents-template.md) | AGENTS.md 骨架模板。新仓库起步用：拷到仓库根改名为 AGENTS.md，填 `{{占位符}}`、删不适用节。通用节（总原则/分层/事务/编码口径/字段链路/Git/验证/禁止清单）已固化，领域硬规则留占位。由 pms 与 ship-shore-sync 两份实战版提炼（2026-10-10）。 |
| [guard](./guard/) | guard-hook：**通用** PreToolUse 安全钩子（Claude Code / Codex 等实现该协议的宿主通用；DB 只读 / 密钥读取与搬运 / cwd 外只读 / 回收站删除引导；字段名与工具名多套容错、拦截输出兼给新旧两种形状，127 用例 + 输出形状回归）。`~/.claude/` 下为生效副本，本目录为源；settings.json 含凭据永不入库。 |
| [notify](./notify/) | notify-hook：**通用**任务提醒钩子（Claude Code / Codex / DSH 共用同一脚本与配置，生效副本放 `~/.ai-hooks/`）。单文件 node 零依赖，每渠道各配宽限期（默认：桌面/ntfy/Bark 立即，钉钉/飞书/企微 10 秒未回话才推）+ 响应即取消（用户一发消息即作废排队中的推送）；客户端名走 `--app=`，载荷字段多套命名兼容；`--test` 自检打所有渠道并打印返回码，33 用例回归。配置 `~/.ai-hooks/notify-config.json` 含 webhook 凭据，永不入库。 |
| [dsh-notification-adapter](./dsh-notification-adapter/) | **DSH 通知适配插件**（不是 skill）：自动发现 `~/.ai-hooks/`（并兼容旧目录）的 `notify-hook.js` / `notify-config.json`，在 DSH 任务完成、等待提问或真实授权时提醒；不替用户批准/回答，不读取或上传凭据，11 用例回归。用 DSH 插件页或 `plugin_manager install_bundle` 安装。 |

## 安装

- **Claude Code skill**：把 skill 文件夹拷到 `~/.claude/skills/`（用户级，全部项目生效）或项目 `.claude/skills/`（单项目）
- **Codex**：拷到 `~/.codex/skills/`
- **cc-switch**：Skills 管理 → 从 GitHub 仓库安装，勾选同步目标工具
- **钩子（guard / notify）**：不是 skill，guard 放 `~/.codex/hooks/` 并在 `~/.codex/hooks.json` 注册；notify 放跨工具共用的 `~/.ai-hooks/`，各目录 README 有完整片段
- **DSH 插件（dsh-notification-adapter）**：不是 skill，在 DSH 的插件页安装本目录，或用 `plugin_manager install_bundle` 指向它；脚本与配置优先按 `~/.ai-hooks/` 自动发现（兼容旧目录），无需写入仓库

## 维护约定

本仓库是**源**；各机器的 skills 目录是**生效副本**；`notify-config.json` 与各类 webhook 凭据只留在各机器，永不入库。修改流程：改本仓库 → commit → 手动同步到各生效目录（或经 cc-switch 重新安装）；DSH 插件改完后在 DSH 里重新加载/安装。skill 的 description 决定自动触发时机，改动时注意保持触发词覆盖（新需求 / PRD / bug 等自然说法）。

- **dev-flow 维护验收**：改完按 `dev-flow/SOURCES.md`「维护验收（含 Token 成本）」逐项过；常驻 `SKILL.md` 尽量不增长，新细则优先下沉到对应阶段模板。
- **notify 维护**：改完 `notify-hook.js` 跑 `notify-hook.test.js` 全绿，再同步到各机器的 `~/.ai-hooks/` 生效副本。
- **DSH 插件维护**：改完 `dsh-notification-adapter` 后跑 `node --test dsh-notification-adapter/notification.test.mjs`，再在 DSH 里重新加载或 `plugin_manager install_bundle` 重装。
