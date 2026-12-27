import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAdapter, resolvePaths } from './index.js'
import { launchHook, isNotificationEnabled } from './notification.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const script = join(root, 'notification.test.mjs')

function fakeClock() {
  let now = 0
  let id = 0
  const timers = new Map()
  return {
    now: () => now,
    setTimer: (fn, ms) => { const key = ++id; timers.set(key, { at: now + Math.max(0, ms), fn }); return key },
    clearTimer: key => timers.delete(key),
    advance: ms => {
      const end = now + ms
      while (true) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
        if (!due) break
        now = due[1].at
        timers.delete(due[0])
        due[1].fn()
      }
      now = end
    },
  }
}

function fakeCtx() {
  const listeners = new Map()
  const cleanups = []
  return {
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, [])
      listeners.get(event).push(fn)
      return () => { listeners.set(event, listeners.get(event).filter(x => x !== fn)) }
    },
    emit(event, ...args) {
      const results = (listeners.get(event) ?? []).map(fn => fn(...args))
      return Promise.all(results)
    },
    effect(fn) { cleanups.push(fn()); return () => cleanups.forEach(c => c?.()) },
    get() { return undefined },
    logger: () => ({ warn() {} }),
    dispose() { cleanups.forEach(c => c?.()) },
    listeners,
  }
}

function setup(overrides = {}) {
  const clock = fakeClock()
  const ctx = fakeCtx()
  const sent = []
  const session = { id: 's1', header: { cwd: 'D:/workspace' }, isOwnSeq: () => true, seq: 1 }
  const agent = { id: 's1', session }
  const state = createAdapter(ctx, {
    script, configPath: join(root, 'locale', 'zh.json'), app: 'DSH',
    questionGraceMs: 1000, approvalGraceMs: 500, hookTimeoutMs: 1000,
    ...overrides.config,
  }, {
    launchHook: (_script, _args, payload) => { sent.push(payload); return Promise.resolve({ ok: true }) },
    now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer,
    ...overrides,
  })
  const submit = async () => {
    await ctx.emit('session/event', session, { type: 'user/message', seq: 1, data: { role: 'user', source: { kind: 'user' }, content: [] } })
    await ctx.emit('agent/status', { agent, status: 'running' })
    await ctx.emit('session/event', session, { type: 'turn/start', seq: 2, data: { turn: 1 } })
  }
  const finish = async (turn = 1, reason = { kind: 'completed' }) => {
    await ctx.emit('session/event', session, { type: 'turn/end', seq: 10, data: { turn, reason } })
    await ctx.emit('agent/status', { agent, status: 'idle' })
  }
  const question = async (callId = 'c1') => {
    await ctx.emit('tools/pre-execute', {
      name: 'ask_user_question', callId, agent,
      arguments: { questions: [{ id: 'q1', question: '选择哪种方案？' }] },
    }, () => ({ kind: 'allow' }))
  }
  const answer = async (callId = 'c1', pending = false) => {
    const body = pending
      ? { pending: true, callId, message: '等待回答' }
      : { answers: [{ id: 'q1', selected: ['A'] }] }
    await ctx.emit('tools/post-execute', { name: 'ask_user_question', callId, agent },
      { content: [{ type: 'text', text: JSON.stringify(body) }] }, () => ({ kind: 'accept' }))
  }
  return { clock, ctx, sent, session, agent, state, submit, finish, question, answer }
}

test('user task completion emits UserPromptSubmit then Stop on idle', async () => {
  const t = setup()
  await t.submit()
  await t.finish()
  assert.deepEqual(t.sent.map(e => e.hook_event_name), ['UserPromptSubmit', 'Stop'])
  assert.equal(t.sent[0].session_id, 's1')
  assert.equal(t.sent[1].cwd, 'D:/workspace')
})

test('internal turns and failed turns do not emit Stop', async () => {
  const t = setup()
  await t.ctx.emit('agent/status', { agent: t.agent, status: 'running' })
  await t.ctx.emit('session/event', t.session, { type: 'turn/start', seq: 2, data: { turn: 1 } })
  await t.ctx.emit('session/event', t.session, { type: 'turn/end', seq: 3, data: { turn: 1, reason: { kind: 'completed' } } })
  await t.ctx.emit('agent/status', { agent: t.agent, status: 'idle' })
  assert.equal(t.sent.length, 0)

  await t.submit()
  await t.finish(2, { kind: 'error', error: { message: 'boom', code: 'ERR' } })
  assert.deepEqual(t.sent.map(e => e.hook_event_name), ['UserPromptSubmit'])
})

test('pending question emits Notification once and suppresses Stop', async () => {
  const t = setup()
  await t.submit()
  await t.question()
  t.clock.advance(1000)
  await t.answer('c1', true)
  await t.finish()
  assert.deepEqual(t.sent.map(e => e.hook_event_name), ['UserPromptSubmit', 'Notification'])
  assert.equal(t.sent[1].notification_type, 'idle_prompt')
  assert.match(t.sent[1].message, /选择哪种方案/)
})

test('quickly answered question sends no Notification and completes normally', async () => {
  const t = setup()
  await t.submit()
  await t.question()
  await t.answer('c1', false)
  t.clock.advance(2000)
  await t.finish()
  assert.deepEqual(t.sent.map(e => e.hook_event_name), ['UserPromptSubmit', 'Stop'])
})

test('late reply closes a continued question without producing a Stop', async () => {
  const t = setup()
  await t.submit()
  await t.question()
  t.clock.advance(1000)
  await t.answer('c1', true)
  await t.finish()
  await t.ctx.emit('session/event', t.session, {
    type: 'user/message', seq: 12,
    data: { role: 'user', source: { kind: 'user-question-reply', callId: 'c1', outcome: 'answered' }, content: [] },
  })
  assert.deepEqual(t.sent.map(e => e.hook_event_name), ['UserPromptSubmit', 'Notification'])
})

test('approval/asked after grace emits permission_prompt; immediate decision does not', async () => {
  const a = setup({ config: { approvalGraceMs: 500 } })
  await a.submit()
  await a.ctx.emit('session/event', a.session, { type: 'approval/asked', seq: 3, data: { id: 'a1', toolName: 'pwsh', reason: '需要提权' } })
  a.clock.advance(500)
  await a.ctx.emit('session/event', a.session, { type: 'approval/decided', seq: 4, data: { id: 'a1', outcome: 'allowed-once' } })
  await a.finish()
  assert.deepEqual(a.sent.map(e => e.hook_event_name), ['UserPromptSubmit', 'Notification', 'Stop'])
  assert.equal(a.sent[1].notification_type, 'permission_prompt')
  assert.match(a.sent[1].message, /需要提权/)

  const b = setup({ config: { approvalGraceMs: 500 } })
  await b.submit()
  await b.ctx.emit('session/event', b.session, { type: 'approval/asked', seq: 3, data: { id: 'a2', toolName: 'pwsh' } })
  await b.ctx.emit('session/event', b.session, { type: 'approval/decided', seq: 4, data: { id: 'a2', outcome: 'allowed-once' } })
  b.clock.advance(1000)
  await b.finish()
  assert.deepEqual(b.sent.map(e => e.hook_event_name), ['UserPromptSubmit', 'Stop'])
})

test('a fresh user submission cancels queued request notifications', async () => {
  const t = setup()
  await t.submit()
  await t.question()
  await t.ctx.emit('session/event', t.session, { type: 'user/message', seq: 8, data: { role: 'user', source: { kind: 'user' }, content: [] } })
  t.clock.advance(3000)
  assert.deepEqual(t.sent.map(e => e.hook_event_name), ['UserPromptSubmit', 'UserPromptSubmit'])
})

test('waterfall listeners never alter a decision', async () => {
  const t = setup()
  const decision = await t.ctx.emit('tools/pre-execute', { name: 'read_file', callId: 'c9', agent: t.agent, arguments: {} }, () => Promise.resolve({ kind: 'allow' }))
  assert.deepEqual(decision, [{ kind: 'allow' }])
  assert.equal(t.sent.length, 0)
})

test('config notificationTypes whitelist is respected without logging config', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-notify-cfg-'))
  try {
    const cfg = join(dir, 'config.json')
    writeFileSync(cfg, JSON.stringify({ events: { Notification: true }, notificationTypes: ['permission_prompt'], channels: {} }))
    assert.equal(isNotificationEnabled(cfg, 'permission_prompt'), true)
    assert.equal(isNotificationEnabled(cfg, 'idle_prompt'), false)
    writeFileSync(cfg, JSON.stringify({ events: { Notification: false }, notificationTypes: ['permission_prompt'] }))
    assert.equal(isNotificationEnabled(cfg, 'permission_prompt'), false)
    assert.equal(isNotificationEnabled(join(dir, 'missing.json'), 'idle_prompt'), true)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('resolvePaths discovers machine-local hook and config without hardcoding', () => {
  const home = mkdtempSync(join(tmpdir(), 'dsh-notify-home-'))
  try {
    assert.deepEqual(resolvePaths({}, {}, home), { script: undefined, configPath: undefined })
    mkdirSync(join(home, '.codex', 'hooks'), { recursive: true })
    const hook = join(home, '.codex', 'hooks', 'notify-hook.js')
    const cfg = join(home, '.codex', 'hooks', 'notify-config.json')
    writeFileSync(hook, '')
    writeFileSync(cfg, '{}')
    assert.deepEqual(resolvePaths({}, {}, home), { script: hook, configPath: cfg })
    mkdirSync(join(home, '.ai-hooks'), { recursive: true })
    const sharedHook = join(home, '.ai-hooks', 'notify-hook.js')
    const sharedCfg = join(home, '.ai-hooks', 'notify-config.json')
    writeFileSync(sharedHook, '')
    writeFileSync(sharedCfg, '{}')
    assert.deepEqual(resolvePaths({}, {}, home), { script: sharedHook, configPath: sharedCfg })
    assert.equal(resolvePaths({ script: 'D:/custom/hook.js' }, {}, home).script, 'D:/custom/hook.js')
    assert.equal(resolvePaths({}, { NOTIFY_CONFIG: 'D:/custom/config.json' }, home).configPath, 'D:/custom/config.json')
  } finally { rmSync(home, { recursive: true, force: true }) }
})

test('launchHook sends finite JSON on stdin without invoking a shell', async () => {
  let captured
  const child = new EventEmitter()
  child.stdin = new PassThrough()
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.stdin.on('data', chunk => { captured = chunk.toString('utf8') })
  child.kill = () => {}
  const result = await launchHook(script, ['--app=DSH'], { hook_event_name: 'Stop', session_id: 's1' }, {
    spawnProcess: (node, args, options) => {
      assert.equal(options.shell, false)
      assert.equal(options.windowsHide, true)
      assert.deepEqual(args, [script, '--app=DSH'])
      setImmediate(() => child.emit('close', 0, null))
      return child
    },
    timeoutMs: 500,
  })
  assert.deepEqual(JSON.parse(captured), { hook_event_name: 'Stop', session_id: 's1' })
  assert.equal(result.ok, true)
})
