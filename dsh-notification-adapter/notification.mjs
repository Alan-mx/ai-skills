// Command-hook delivery only: finite JSON on stdin, no shell, no extra env.
import { spawn } from 'node:child_process'
import { isAbsolute } from 'node:path'
import { DEFAULT_HOOK_TIMEOUT_MS } from './state.mjs'

export { isNotificationEnabled, requestText } from './state.mjs'

/**
 * The user's existing script owns every channel, signature, pending file and
 * delay. This adapter only supplies the DSH event payload it already accepts.
 * A failed or wedged hook is logged as a warning and never affects a live turn.
 */
export function launchHook(script, args, payload, {
  node = process.execPath,
  cwd = process.cwd(),
  env,
  timeoutMs = DEFAULT_HOOK_TIMEOUT_MS,
  spawnProcess = spawn,
} = {}) {
  return new Promise((resolve) => {
    let settled = false
    let child
    let timer
    const finish = outcome => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(outcome)
    }
    try {
      child = spawnProcess(node, [script, ...args], {
        cwd, env, shell: false, windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      child.once('error', error => finish({ ok: false, reason: error.code || error.message }))
      child.stdin.on('error', error => finish({ ok: false, reason: error.code || error.message }))
      child.stdout.resume()
      child.stderr.resume()
      child.once('close', (code, signal) => finish({ ok: code === 0, code, signal: signal ?? undefined }))
      timer = setTimeout(() => {
        try { child.kill() } catch { /* Process already gone. */ }
        finish({ ok: false, reason: 'timeout' })
      }, timeoutMs)
      child.stdin.end(JSON.stringify(payload))
    } catch (error) {
      finish({ ok: false, reason: error.code || error.message })
    }
  })
}
