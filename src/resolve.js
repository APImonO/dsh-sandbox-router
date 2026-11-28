/**
 * Pure mode resolution for the sandbox environment axis.
 *
 * The environment axis answers "where does the command run?". It is orthogonal
 * to dsh's permission axis ("what may the process write"), which stays owned by
 * `@deepseek-ai/dsh-sandbox-policy`.
 */

/** Normalise a Windows path for comparison: forward to back slashes, no trailing slash, lower case. */
function normalize(value) {
  return String(value ?? '')
    .replace(/\//g, '\\')
    .replace(/\\+$/, '')
    .toLowerCase()
}

/**
 * Whether `cwd` is `root` itself or lives underneath it.
 *
 * Deliberately separator-aware: `D:\dsh\workaround` is NOT under `D:\dsh\work`.
 *
 * @param {string} cwd
 * @param {string} root
 * @returns {boolean}
 */
export function isUnder(cwd, root) {
  if (!cwd || !root) return false
  const needle = normalize(cwd)
  const base = normalize(root)
  if (!needle || !base) return false
  if (needle === base) return true
  return needle.startsWith(base + '\\')
}

/**
 * Resolve the effective environment mode for one model step.
 *
 * Precedence: explicit session mode > path rule > deployment default.
 * An explicit `off` suppresses the path rule on purpose: otherwise saying
 * "turn it off" inside a work directory would be undone on the next step.
 *
 * @param {object} input
 * @param {'on'|'off'|'auto'|null} [input.sessionMode] per-session override
 * @param {string} [input.cwd] session working directory (absolute Windows path)
 * @param {string} [input.workRoot] directory that turns the sandbox on automatically
 * @param {'auto'|'on'|'off'} [input.defaultMode] deployment default
 * @returns {{mode:'on'|'off', source:'session'|'path'|'default', effective:boolean, suppressed?:('path'|null)}}
 */
export function resolveMode({ sessionMode = null, cwd = '', workRoot = '', defaultMode = 'auto' } = {}) {
  if (sessionMode === 'on') {
    return { mode: 'on', source: 'session', effective: true }
  }
  if (sessionMode === 'off') {
    const pathWouldMatch = defaultMode === 'auto' && isUnder(cwd, workRoot)
    return { mode: 'off', source: 'session', effective: false, suppressed: pathWouldMatch ? 'path' : null }
  }
  if (defaultMode === 'on') {
    return { mode: 'on', source: 'default', effective: true }
  }
  if (defaultMode === 'auto' && isUnder(cwd, workRoot)) {
    return { mode: 'on', source: 'path', effective: true }
  }
  return { mode: 'off', source: 'default', effective: false }
}
