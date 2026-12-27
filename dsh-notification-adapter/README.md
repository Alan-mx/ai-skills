# DSH 通知适配器

把 DSH 的**真实完成与等待请求**接到通用的 `notify-hook.js`（桌面通知 / 钉钉等渠道），不修改原脚本、凭据或 Claude Code / Codex 的钩子配置。

## 工作方式

- **任务完成**：在用户发起的一轮工作成功结束、Agent 进入 idle 时发送 `Stop`；用户提交消息时发送 `UserPromptSubmit`，因此原脚本会记录开始时间并取消排队中的兜底推送。短任务仍由脚本的 `minDurationSec` 抑制。
- **等待回复**：DSH 的提问开始时，在 `questionGraceMs` 后仍未回答则发送一次 `Notification`（`idle_prompt`）。快速回答会取消提醒；会话进入 idle 时清除未回答的观察状态，避免把已结束的任务误报为完成。
- **等待授权**：`approval/asked` 发出后，在 `approvalGraceMs` 内没有 `approval/decided` 则发送一次 `Notification`（`permission_prompt`）。授权与提问的裁决仍完全由 DSH 与界面处理；本插件不会替你批准或回答。
- **误报防护**：内部/恢复/注入产生的 turn、失败或取消的 turn、普通工具执行都不会触发完成通知；请求仍在等待时不会同时发完成通知。

## 跨机器安装与自动发现

在 DSH 的**插件**页安装本目录（或 `plugin_manager install_bundle` 指向本目录绝对路径）。无需在插件配置里写死路径：它按以下顺序自动发现本机已有的通知脚本与配置。

脚本 `notify-hook.js`：

1. `~/.ai-hooks/notify-hook.js`（跨工具共用，推荐）
2. `~/.codex/hooks/notify-hook.js`（旧位置兼容）
3. `~/.claude/notify-hook.js`
4. `~/.claude/hooks/notify-hook.js`

配置 `notify-config.json`：

1. 环境变量 `NOTIFY_CONFIG`（需为绝对路径）
2. `~/.ai-hooks/notify-config.json`（跨工具共用，推荐）
3. `~/.codex/hooks/notify-config.json`（旧位置兼容）
4. `~/.claude/notify-config.json`
5. 以上都未找到时，交给脚本自己使用 `~/.ai-hooks/notify-config.json` 或内置默认值

只在机器把脚本放到别处时，才在插件配置中显式设置 `script` / `configPath` 绝对路径。`notify-config.json` 含 webhook URL、密钥等个人凭据，**永不入库**；插件只读取其中的 `events.Notification` 与 `notificationTypes` 判断提醒类型，不读取或打印凭据。

## 配置项

| 字段 | 含义 |
|---|---|
| `script` | 可选；通知脚本绝对路径。留空则按上述顺序自动发现。 |
| `configPath` | 可选；通知配置绝对路径。留空则按上述顺序自动发现。 |
| `app` | 通知标题里的客户端名，默认 `DSH`。 |
| `questionGraceMs` | 提问多久后才提醒，默认 `1200` 毫秒。 |
| `approvalGraceMs` | 授权请求多久后才提醒，默认 `1000` 毫秒。 |
| `hookTimeoutMs` | 单次运行通知脚本的超时，默认 `15000` 毫秒。 |

## 与 `ai-skills/notify` 的关系

`ai-skills/notify/notify-hook.js` 是**源**；`~/.ai-hooks/notify-hook.js` 是各机器的**生效副本**，由 Claude Code、Codex、DSH 共同引用，卸载任一工具都不影响其余工具。`notify-config.json` 是同一套脚本使用的本机渠道配置（状态目录、最短任务时长、渠道开关与延迟、webhook 凭据），按机器各自维护，不提交到仓库。

## 当前 DSH 版本的限制

- 作者机器的 DSH `0.3.0-rc.5` 中 `ApprovalService.decide()` 被改为直接返回 `allowed-once`，普通工具权限不会弹出人工授权；因此 `approval/asked` 之后会立即出现 `approval/decided`，也就不会发权限提醒。若恢复原生审批流程或由远端处理审批，则等待会触发提醒。
- 定时 `ask_user_question` 仍受 DSH 自身的前台等待期限与“继续工作、稍后回答”机制约束；本插件只观察并提醒，不暂停或延长 DSH 的等待。
- 通知脚本的 `Notification` 白名单（`events.Notification`、`notificationTypes`）会继续生效。
- 如果桌面通知不显示，请检查 Windows 的“通知”总开关；脚本的桌面渠道在该开关关闭时不会报错但屏幕无提示。

## 自检

```powershell
node --test <repo>\dsh-notification-adapter\notification.test.mjs
```

通知脚本自带渠道自检（会向所有已启用渠道实际发送一条测试消息）：

```powershell
node "$env:USERPROFILE\.ai-hooks\notify-hook.js" --app="DSH" --test
```

## 许可证

MIT
