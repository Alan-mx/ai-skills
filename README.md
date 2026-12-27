# ai-skills

个人 AI 编程工作流 skills 源（Claude Code / Codex / cc-switch 通用）。

## Skills 索引

| Skill | 用途 |
|---|---|
| [dev-flow](./dev-flow/) | 开发流程关口。新需求 G1-G6：需求澄清 → 规格（EARS 验收标准）→ 先设计表再设计接口 → 逐接口垂直实现 → 收敛验证；修 bug B1-B3：根因四阶段 → 最小修复 → 验证（verified/partial/failed）；G3.5 工作量评估：人+AI 协作口径、条目 0.2~1 天、+1 天缓冲，核心输出预计完成日期。借鉴 obra/superpowers `v7.0.0` 与 github/spec-kit `v1.1.3`，版本基准见 SKILL.md 末尾「借鉴来源」。 |
| [freebuff-delegate](./freebuff-delegate/) | 跨 Agent 通用的低频可选执行器，额度稀缺且单账号并发为 1。默认由主控 Agent 直接完成；只有大而可隔离、边界清晰且值得消耗一段会话的切片才通过 PTY 交给 Freebuff。主控 Agent 负责拆解、派单、复核、纠偏与最终交付，禁止并行开窗和自行 commit / push。 |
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
