// Pure adapter state. No Harness imports: events in, notification events out.
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const DEFAULT_QUESTION_GRACE_MS = 1200
export const DEFAULT_APPROVAL_GRACE_MS = 1000
export const DEFAULT_HOOK_TIMEOUT_MS = 15_000
const MAX_CONFIG_BYTES = 256 * 1024

export function text(value, max = 240) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max)
    : ''
}

/** Bounded, read-only lookup of the notification type whitelist. Never logs config contents. */
export function isNotificationEnabled(configPath, kind, read = existsSync) {
  if (kind !== 'permission_prompt' && kind !== 'idle_prompt') return true
  const target = configPath || join(homedir(), '.ai-hooks', 'notify-config.json')
  let content
  try {
    if (!read(target)) return true // The user's script falls back to its built-in defaults.
    content = readFileSync(target, 'utf8')
  } catch { return true }
  if (content.length > MAX_CONFIG_BYTES) return true
  let cfg
  try { cfg = JSON.parse(content) } catch { return true }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return true
  if (cfg.events?.Notification === false) return false
  if (!Array.isArray(cfg.notificationTypes)) return true
  return cfg.notificationTypes.includes(kind)
}

/** Parse question text from either logged tool arguments or a request payload. */
export function requestText(kind, details = {}) {
  if (kind === 'approval') {
    const tool = text(details.toolName, 80)
    const reason = text(details.reason, 200)
    return reason ? `${tool}: ${reason}` : (tool ? `请授权执行 ${tool}` : '请回到 DSH 查看权限请求')
  }
  const header = text(details.header, 80)
  const questions = Array.isArray(details.questions) ? details.questions : []
  const question = questions.map(q => text(q?.question, 180)).find(Boolean)
  const message = question || text(details.message, 180)
  if (header && message) return `${header}: ${message}`
  return message || text(details.reason, 180) || '请回到 DSH 查看待处理的请求'
}

/** Cancels one timed observation without touching any other session or request. */
export class Scheduler {
  #now
  #setTimer
  #clearTimer
  #timers = new Map()

  constructor({ now = () => performance.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = t => clearTimeout(t) } = {}) {
    this.#now = now
    this.#setTimer = setTimer
    this.#clearTimer = clearTimer
  }

  schedule(key, delayMs, fn) {
    this.cancel(key)
    const token = {}
    const remaining = Math.max(0, delayMs)
    const tick = () => {
      const entry = this.#timers.get(key)
      if (!entry || entry.token !== token) return
      entry.timer = undefined
      fn()
    }
    const timer = this.#setTimer(tick, remaining)
    this.#timers.set(key, { token, timer })
    return token
  }

  cancel(key) {
    const entry = this.#timers.get(key)
    if (entry && entry.timer !== undefined) this.#clearTimer(entry.timer)
    this.#timers.delete(key)
  }

  cancelWhere(predicate) {
    for (const key of [...this.#timers.keys()]) if (predicate(key)) this.cancel(key)
  }

  clear() {
    for (const key of [...this.#timers.keys()]) this.cancel(key)
  }

  get now() { return this.#now() }
}

/**
 * One state object per session. It tracks:
 * - whether a user-origin task is open (so internal/injected turns never notify);
 * - the last turn/end verdict (so completion is sent only once, after idle);
 * - real, still unanswered question/approval requests (so requests suppress a
 *   premature completion and one notification per request is sent after grace).
 */
export class NotificationState {
  #sessions = new Map()
  #scheduler
  #emit
  #isEnabled
  #questionGraceMs
  #approvalGraceMs
  #cwd

  constructor({
    scheduler = new Scheduler(),
    emit = () => {},
    isEnabled = isNotificationEnabled,
    questionGraceMs = DEFAULT_QUESTION_GRACE_MS,
    approvalGraceMs = DEFAULT_APPROVAL_GRACE_MS,
    cwd = process.cwd(),
  } = {}) {
    this.#scheduler = scheduler
    this.#emit = emit
    this.#isEnabled = typeof isEnabled === 'function'
      ? (kind, record) => isEnabled(kind, record)
      : () => true
    this.#questionGraceMs = questionGraceMs
    this.#approvalGraceMs = approvalGraceMs
    this.#cwd = cwd
  }

  get scheduler() { return this.#scheduler }

  session(sessionOrId, cwd) {
    const id = typeof sessionOrId === 'string' ? sessionOrId : sessionOrId?.id
    if (typeof id !== 'string' || !id) return undefined
    let record = this.#sessions.get(id)
    if (!record) {
      record = {
        id, cwd: cwd || (typeof sessionOrId === 'object' ? sessionOrId?.header?.cwd : '') || this.#cwd,
        agent: undefined, running: false, taskStarted: false,
        lastTurnEnd: null, stopSentTurn: null, pending: new Map(), notified: new Set(),
      }
      this.#sessions.set(id, record)
    }
    if (cwd) record.cwd = cwd
    else if (typeof sessionOrId === 'object' && sessionOrId?.header?.cwd) record.cwd = sessionOrId.header.cwd
    return record
  }

  bindAgent(agent, session = agent?.session) {
    const record = this.session(session)
    if (record && agent) record.agent = agent
    return record
  }

  /** `session/event` user/message with source.kind === 'user' and isOwnSeq. */
  userSubmitted(session) {
    const record = this.session(session)
    if (!record) return false
    record.taskStarted = true
    record.lastTurnEnd = null
    record.stopSentTurn = null
    // Returning to the session cancels any queued fallback notification.
    this.cancelAllPending(record)
    this.#emit('UserPromptSubmit', record, {})
    return true
  }

  /** A late reply to a continued question does not start a new user task. */
  replyPublished(session, source) {
    if (source?.kind !== 'user-question-reply') return
    const record = this.session(session)
    if (source.outcome === 'answered' && record) this.endPending(record, `question:${source.callId}`)
  }

  turnStarted(session, turn) {
    const record = this.session(session)
    if (record && Number.isInteger(turn)) record.lastTurnEnd = null
  }

  /** Verdict comes from committed session events, not from listener order. */
  turnEnded(session, turn, reason) {
    const record = this.session(session)
    if (!record || !Number.isInteger(turn)) return
    const completed = reason?.kind === 'completed' || reason?.kind === 'max-tokens'
    record.lastTurnEnd = { turn, completed, taskStarted: record.taskStarted }
    if (!completed) record.taskStarted = false
  }

  agentRunning(agent, session = agent?.session) {
    const record = this.bindAgent(agent, session)
    if (record) record.running = true
  }

  /** `agent/status` idle is the single completion boundary for one task. */
  agentIdle(agent, session = agent?.session) {
    const record = this.bindAgent(agent, session)
    if (!record) return
    record.running = false
    const verdict = record.lastTurnEnd
    const hasPending = record.pending.size > 0
    if (hasPending) {
      // A live request is still unanswered: notify for the request, not Stop.
      this.cancelAllPending(record)
      record.lastTurnEnd = null
      record.taskStarted = false
      return
    }
    if (verdict?.completed && verdict.taskStarted && record.stopSentTurn !== verdict.turn) {
      record.stopSentTurn = verdict.turn
      this.#emit('Stop', record, { status: '已完成' })
    }
    record.lastTurnEnd = null
    record.taskStarted = false
  }

  /** `tools/pre-execute` for ask_user_question (works for timed and legacy tools). */
  toolPreExecute(agent, exec) {
    if (typeof exec?.name !== 'string' || !exec.name.includes('ask_user_question')) return
    const record = this.bindAgent(agent, exec.agent?.session)
    if (!record || !exec.callId) return
    let args = exec.arguments
    if (typeof args === 'string') { try { args = JSON.parse(args) } catch { args = {} } }
    this.beginPending(record, `question:${exec.callId}`, 'idle_prompt',
      requestText('question', args), this.#questionGraceMs)
  }

  /** `tools/post-execute` cancellation: keep pending when the timed tool yielded pending:true. */
  toolPostExecute(agent, exec, result) {
    if (typeof exec?.name !== 'string' || !exec.name.includes('ask_user_question') || !exec.callId) return
    if (resultIsPending(result)) return
    const record = this.session(exec.agent?.session || agent?.session)
    if (record) this.endPending(record, `question:${exec.callId}`)
  }

  /** `session/event` tool/result covers the same pending result and late replies. */
  toolResult(session, callId, message) {
    const record = this.session(session)
    if (!record || !callId) return
    if (resultIsPending(message)) return
    this.endPending(record, `question:${callId}`)
  }

  /** `user-questions/request` waterfall: observe without answering or delegating. */
  questionRequested(agent, request) {
    const record = this.bindAgent(agent, request?.agent?.session)
    if (!record) return
    if (request?.wait?.callId) {
      this.beginPending(record, `question:${request.wait.callId}`, 'idle_prompt',
        requestText('question', request), this.#questionGraceMs)
      return
    }
    // A legacy blocking ask without a callId is still covered via tools/pre-execute.
    if (request?.signal) {
      const key = `legacy:${record.id}`
      this.beginPending(record, key, 'idle_prompt', requestText('question', request), this.#questionGraceMs)
      request.signal.addEventListener('abort', () => this.endPending(record, key), { once: true })
    }
  }

  /** `session/event` approval/asked: only fires when an approval is real. */
  approvalAsked(session, id, details = {}) {
    const record = this.session(session)
    if (!record || !id) return
    this.beginPending(record, `approval:${id}`, 'permission_prompt',
      requestText('approval', details), this.#approvalGraceMs)
  }

  /** `session/event` approval/decided: closes the request with any outcome. */
  approvalDecided(session, id) {
    const record = this.session(session)
    if (record && id) this.endPending(record, `approval:${id}`)
  }

  beginPending(record, key, kind, message, graceMs) {
    if (!record || !key || record.pending.has(key)) return
    // A new real request supersedes a previously scheduled completion.
    record.pending.set(key, { kind, message })
    const timerKey = `notify:${record.id}:${key}`
    this.#scheduler.schedule(timerKey, graceMs, () => {
      if (!record.pending.has(key) || record.notified.has(key)) return
      if (!this.#isEnabled(kind, record)) return
      record.notified.add(key)
      this.#emit('Notification', record, {
        notification_type: kind,
        title: kind === 'permission_prompt' ? '等待授权' : '等待输入',
        message: message || '请回到 DSH 查看待处理的请求',
      })
    })
  }

  endPending(record, key) {
    if (!record || !key) return
    this.#scheduler.cancel(`notify:${record.id}:${key}`)
    record.pending.delete(key)
  }

  cancelAllPending(record) {
    if (!record) return
    this.#scheduler.cancelWhere(k => k.startsWith(`notify:${record.id}:`))
    record.pending.clear()
  }

  disposed(sessionOrId) {
    const id = typeof sessionOrId === 'string' ? sessionOrId : sessionOrId?.id
    if (!id) return
    const record = this.#sessions.get(id)
    if (!record) return
    this.cancelAllPending(record)
    this.#sessions.delete(id)
  }

  dispose() {
    this.#scheduler.clear()
    this.#sessions.clear()
  }
}

function resultIsPending(message) {
  const textBlock = Array.isArray(message?.content)
    ? message.content.find(block => block?.type === 'text') : undefined
  if (typeof textBlock?.text !== 'string') return false
  try {
    const parsed = JSON.parse(textBlock.text)
    return parsed?.pending === true
  } catch { return false }
}
