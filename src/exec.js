/**
 * Bounded command execution.
 *
 * The spawn function is injected on purpose: every test in this repository runs
 * without WSL, Docker or SSH installed, and a real backend is just the default
 * dependency wired in by the plugin entry point.
 */

/** @typedef {{kill:()=>void, stdout:{on:Function}, stderr:{on:Function}, on:Function}} ChildLike */

/**
 * @param {object} input
 * @param {string[]} input.argv
 * @param {(argv:string[]) => ChildLike} input.spawn
 * @param {number} [input.timeoutMs]
 * @param {number} [input.maxBytes]
 * @param {AbortSignal} [input.signal]
 * @param {() => number} [input.now]
 * @returns {Promise<{exitCode:number|null, stdout:string, stderr:string, truncated:boolean, durationMs:number, timedOut:boolean, aborted:boolean}>}
 */
export function runCommand({
  argv,
  spawn,
  timeoutMs = 120000,
  maxBytes = 262144,
  signal,
  now = () => Date.now(),
} = {}) {
  if (typeof spawn !== 'function') {
    return Promise.reject(Object.assign(new Error('spawn function required'), { code: 'SANDBOX_EXEC_FAILED' }))
  }
  if (!Array.isArray(argv) || argv.length === 0) {
    return Promise.reject(Object.assign(new Error('argv required'), { code: 'SANDBOX_EXEC_FAILED' }))
  }
  if (signal?.aborted) {
    return Promise.reject(Object.assign(new Error('aborted before spawn'), { code: 'SANDBOX_ABORTED' }))
  }

  return new Promise((resolve, reject) => {
    let child
    try {
      child = spawn(argv)
    } catch (error) {
      reject(Object.assign(error instanceof Error ? error : new Error(String(error)), { code: 'SANDBOX_EXEC_FAILED' }))
      return
    }
    if (!child || typeof child.on !== 'function') {
      reject(Object.assign(new Error('spawn returned no process'), { code: 'SANDBOX_EXEC_FAILED' }))
      return
    }

    const startedAt = now()
    let stdout = ''
    let stderr = ''
    let truncated = false
    let timedOut = false
    let settled = false

    /** Append while respecting the capture budget, marking truncation once exceeded. */
    const append = (buffer, chunk) => {
      if (buffer.length >= maxBytes) {
        truncated = true
        return buffer
      }
      const text = String(chunk)
      const room = maxBytes - buffer.length
      if (text.length > room) {
        truncated = true
        return buffer + text.slice(0, room)
      }
      return buffer + text
    }

    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true
            try {
              child.kill()
            } catch {
              /* the process may already be gone */
            }
          }, timeoutMs)
        : null

    const onAbort = () => {
      try {
        child.kill()
      } catch {
        /* the process may already be gone */
      }
    }

    const cleanup = () => {
      if (timer) clearTimeout(timer)
      if (signal && typeof signal.removeEventListener === 'function') {
        signal.removeEventListener('abort', onAbort)
      }
    }

    const finish = (result) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(result)
    }

    const fail = (error) => {
      if (settled) return
      settled = true
      cleanup()
      reject(Object.assign(error instanceof Error ? error : new Error(String(error)), { code: 'SANDBOX_EXEC_FAILED' }))
    }

    child.stdout?.on?.('data', (chunk) => {
      stdout = append(stdout, chunk)
    })
    child.stderr?.on?.('data', (chunk) => {
      stderr = append(stderr, chunk)
    })

    if (signal && typeof signal.addEventListener === 'function') {
      signal.addEventListener('abort', onAbort, { once: true })
    }

    child.on('error', (error) => fail(error))
    child.on('close', (code, sig) => {
      const aborted = Boolean(signal?.aborted)
      finish({
        exitCode: timedOut || aborted ? null : code,
        stdout,
        stderr,
        truncated,
        durationMs: Math.max(0, now() - startedAt),
        timedOut,
        aborted,
        signal: sig ?? null,
      })
    })
  })
}
