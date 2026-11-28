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
    /** @type {Buffer[]} */
    const stdoutChunks = []
    /** @type {Buffer[]} */
    const stderrChunks = []
    const counters = { stdout: 0, stderr: 0 }
    let truncated = false
    let timedOut = false
    let settled = false

    /**
     * Append while respecting a **UTF-8 byte** budget, not a character count.
     *
     * Counting characters would let a CJK-heavy stream occupy up to 3x the
     * configured budget, which is exactly the kind of silent overrun this
     * project tries to avoid. A cut through a multi-byte sequence is possible at
     * the boundary; the decoder drops the incomplete tail.
     */
    const append = (chunks, channel, chunk) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8')
      const used = counters[channel]
      if (used >= maxBytes) {
        truncated = true
        return
      }
      const room = maxBytes - used
      const slice = buffer.length > room ? buffer.subarray(0, room) : buffer
      chunks.push(slice)
      counters[channel] = used + slice.length
      if (slice.length < buffer.length) truncated = true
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
      append(stdoutChunks, 'stdout', chunk)
    })
    child.stderr?.on?.('data', (chunk) => {
      append(stderrChunks, 'stderr', chunk)
    })

    if (signal && typeof signal.addEventListener === 'function') {
      signal.addEventListener('abort', onAbort, { once: true })
    }

    child.on('error', (error) => fail(error))
    child.on('close', (code, sig) => {
      const aborted = Boolean(signal?.aborted)
      finish({
        exitCode: timedOut || aborted ? null : code,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8'),
        truncated,
        durationMs: Math.max(0, now() - startedAt),
        timedOut,
        aborted,
        signal: sig ?? null,
      })
    })
  })
}
