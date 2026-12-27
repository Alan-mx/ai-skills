/**
 * DSH notification adapter.
 *
 * The only external side effect is invoking the user's existing notification
 * script with the same JSON-on-stdin command-hook contract it already accepts.
 * It never registers as an approver or question answerer, and never alters a
 * waterfall decision. All timers are scoped to one live observation key and are
 * cancelled as soon as the real request or task ends.
 */
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { launchHook as defaultLaunchHook } from './notification.mjs'
import { NotificationState, Scheduler, isNotificationEnabled } from './state.mjs'

export const name = 'dsh-notification-adapter'

const SAFE_ENV = /^(PATH|PATHEXT|SystemRoot|WINDIR|COMSPEC|USERPROFILE|HOME|LANG|LC_ALL|TEMP|TMP|APPDATA|LOCALAPPDATA|ProgramFiles|ProgramData)$/i

/** Portable defaults: the effective script/config live under the user's home, never in git. */
export function resolvePaths(config = {}, env = process.env, home = homedir()) {
  const scriptCandidates = [
    join(home, '.ai-hooks', 'notify-hook.js'),
    join(home, '.codex', 'hooks', 'notify-hook.js'),
    join(home, '.claude', 'notify-hook.js'),
    join(home, '.claude', 'hooks', 'notify-hook.js'),
  ]
  const configCandidates = [
    join(home, '.ai-hooks', 'notify-config.json'),
    join(home, '.codex', 'hooks', 'notify-config.json'),
    join(home, '.claude', 'notify-config.json'),
  ]
  const script = typeof config.script === 'string' && config.script.trim()
    ? config.script.trim()
    : scriptCandidates.find(existsSync)
  const configPath = typeof config.configPath === 'string' && config.configPath.trim()
    ? config.configPath.trim()
    : env.NOTIFY_CONFIG && isAbsolute(env.NOTIFY_CONFIG)
      ? env.NOTIFY_CONFIG
      : configCandidates.find(existsSync)
  return { script, configPath }
}

function validate(config, env = process.env, home = homedir()) {
  if (!config || typeof config !== 'object') throw new Error('dsh-notification-adapter: config is required')
  const { script, configPath } = resolvePaths(config, env, home)
  const { app = 'DSH', questionGraceMs = 1200, approvalGraceMs = 1000, hookTimeoutMs = 15_000 } = config
  if (typeof script !== 'string' || !isAbsolute(script) || !existsSync(script)) {
    throw new Error('dsh-notification-adapter: no notify-hook.js found; set config.script to an existing absolute Node.js script path')
  }
  for (const [name, value] of [['script', script], ['configPath', configPath]]) {
    if (value !== undefined && (typeof value !== 'string' || !isAbsolute(value))) {
      throw new Error(`dsh-notification-adapter: ${name} must be an absolute path`)
    }
  }
  if (typeof app !== 'string' || !app.trim()) throw new Error('dsh-notification-adapter: app is required')
  for (const [key, value] of [['questionGraceMs', questionGraceMs], ['approvalGraceMs', approvalGraceMs], ['hookTimeoutMs', hookTimeoutMs]]) {
    if (!Number.isSafeInteger(value) || value < 0 || value > 120_000) {
      throw new Error(`dsh-notification-adapter: ${key} must be an integer between 0 and 120000`)
    }
  }
  return { script, configPath, app, questionGraceMs, approvalGraceMs, hookTimeoutMs }
}

/** Injectable for deterministic tests; apply() uses the real command-hook launcher. */
export function createAdapter(ctx, rawConfig, {
  launchHook = defaultLaunchHook,
  now,
  setTimer,
  clearTimer,
} = {}) {
  const config = validate(rawConfig, process.env, homedir())
  const logger = ctx.logger?.('notify-adapter') ?? console
  const args = [`--app=${config.app}`]
  if (config.configPath !== undefined) args.push(`--config=${config.configPath}`)
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => SAFE_ENV.test(key)),
  )
  if (config.configPath !== undefined) environment.NOTIFY_CONFIG = config.configPath
  // Electron's executable runs ordinary Node scripts when this is set; the
  // Desktop's bundled Node executable may be used instead of a system node.exe.
  if (process.versions.electron) environment.ELECTRON_RUN_AS_NODE = '1'

  const emit = (event, record, extra) => {
    const payload = {
      hook_event_name: event,
      session_id: record.id,
      cwd: record.cwd,
      ...extra,
    }
    void Promise.resolve()
      .then(() => launchHook(config.script, args, payload, {
        node: process.execPath,
        cwd: record.cwd || process.cwd(),
        env: environment,
        timeoutMs: config.hookTimeoutMs,
      }))
      .then(result => {
        if (result && result.ok === false) {
          logger.warn(`Notification hook failed (${result.reason || `exit ${result.code}`})`)
        }
      })
      .catch(error => logger.warn(`Notification hook failed (${error?.message || String(error)})`))
  }

  const state = new NotificationState({
    scheduler: new Scheduler({ now, setTimer, clearTimer }),
    emit,
    isEnabled: (kind) => isNotificationEnabled(config.configPath, kind),
    questionGraceMs: config.questionGraceMs,
    approvalGraceMs: config.approvalGraceMs,
    cwd: process.cwd(),
  })

  ctx.on('session/event', (session, event) => {
    if (!session || !event) return
    switch (event.type) {
      case 'user/message':
        if (session.isOwnSeq?.(event.seq) !== false && event.data?.source?.kind === 'user') {
          state.userSubmitted(session)
        }
        state.replyPublished(session, event.data?.source)
        break
      case 'turn/start':
        state.turnStarted(session, event.data?.turn)
        break
      case 'turn/end':
        state.turnEnded(session, event.data?.turn, event.data?.reason)
        break
      case 'tool/result':
        state.toolResult(session, event.data?.message?.toolCallId, event.data?.message)
        break
      case 'approval/asked':
        state.approvalAsked(session, event.data?.id, event.data)
        break
      case 'approval/decided':
        state.approvalDecided(session, event.data?.id)
        break
    }
  }, { global: true })

  ctx.on('agent/status', ({ agent, status }) => {
    if (status === 'running') state.agentRunning(agent)
    else if (status === 'idle') state.agentIdle(agent)
  })

  ctx.on('tools/pre-execute', (exec, next) => {
    state.toolPreExecute(exec?.agent, exec)
    return next()
  })

  ctx.on('tools/post-execute', async (exec, result, next) => {
    const decision = await next()
    state.toolPostExecute(exec?.agent, exec, result)
    return decision
  })

  ctx.on('user-questions/request', (request, next) => {
    state.questionRequested(request?.agent, request)
    return next()
  })

  ctx.on('agent/disposed', ({ agent }) => {
    state.disposed(agent?.session)
  })

  ctx.effect(() => () => state.dispose(), 'dsh-notification-adapter: timers')
  return state
}

export function apply(ctx, config) {
  return createAdapter(ctx, config)
}
