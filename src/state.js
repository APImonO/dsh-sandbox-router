/**
 * Session-scoped environment mode, stored the way out-of-repo plugins are
 * supposed to store it.
 *
 * What NOT to do (and what 0.1.0 did): append a bespoke event type such as
 * `sandbox-env/mode`. The read path only accepts types from the generated
 * `KNOWN_SESSION_EVENT_TYPES` set unless the event carries the envelope's
 * `ignorable: true` marker. A bespoke type therefore makes the whole session
 * unreadable on the next open — a data-loss bug, not a cosmetic one.
 *
 * `Session.append(type, data, opts)` cannot set that marker, so the supported
 * route for third-party state is `appendPluginRecord(session, 'plugin:…', data)`
 * from `@deepseek-ai/dsh-session`, which writes an `ignorable` record under the
 * `plugin:` grammar.
 *
 * That package is imported lazily: the plugin must keep working (degraded, in
 * memory) if the host resolves the module differently than we expect. Degrading
 * is acceptable; corrupting a session is not.
 */

/** Event/record name; matches `plugin:` + slash-separated lowercase segments. */
export const RECORD_TYPE = 'plugin:sandbox-router/mode'

/** Allowed mode values. */
export const MODES = Object.freeze(['on', 'off', 'auto'])

/** @type {WeakMap<object, 'on'|'off'|'auto'>} */
const bySession = new WeakMap()
/** @type {Map<string, 'on'|'off'|'auto'>} */
const bySessionId = new Map()

let sessionApi = null
let loadStarted = false

/** Try once to load the host session package; never throws. */
function ensureApiLoaded() {
  if (loadStarted) return
  loadStarted = true
  import('@deepseek-ai/dsh-session')
    .then((mod) => {
      if (typeof mod?.appendPluginRecord === 'function' && typeof mod?.pluginRecordOf === 'function') {
        sessionApi = mod
      }
    })
    .catch(() => {
      /* memory-only mode; reported by `persistence()` */
    })
}

/**
 * @param {unknown} mode
 * @returns {'on'|'off'|'auto'}
 */
export function assertMode(mode) {
  if (!MODES.includes(/** @type {string} */ (mode))) {
    throw new Error(`invalid sandbox mode: ${String(mode)} (expected on, off or auto)`)
  }
  return /** @type {'on'|'off'|'auto'} */ (mode)
}

/** @param {any} session */
function sessionIdOf(session) {
  const id = session?.id ?? session?.header?.id
  return typeof id === 'string' ? id : null
}

/**
 * Read the mode. Synchronous and I/O-free: it is called from `when`, which runs
 * once per visible tool per model step and must never block or throw.
 *
 * @param {any} session
 * @returns {'on'|'off'|'auto'|null}
 */
export function modeOf(session) {
  if (!session) return null
  if (bySession.has(session)) return bySession.get(session) ?? null
  const id = sessionIdOf(session)
  if (id && bySessionId.has(id)) {
    const cached = bySessionId.get(id) ?? null
    bySession.set(session, cached)
    return cached
  }
  ensureApiLoaded()
  if (!sessionApi || typeof session.ownEvents !== 'function') return null
  try {
    const events = session.ownEvents()
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const record = sessionApi.pluginRecordOf(events[index])
      if (record?.type !== RECORD_TYPE) continue
      const mode = record?.data?.mode
      if (!MODES.includes(mode)) continue
      bySession.set(session, mode)
      if (id) bySessionId.set(id, mode)
      return mode
    }
  } catch {
    /* an unreadable log is not a reason to break the step */
  }
  return null
}

/**
 * Write the mode. Returns whether it reached the session log.
 *
 * @param {any} session
 * @param {'on'|'off'|'auto'} mode
 * @returns {{mode:'on'|'off'|'auto', persisted:boolean, error:string|null}}
 */
export function setMode(session, mode) {
  const next = assertMode(mode)
  if (!session) throw new Error('session required')
  bySession.set(session, next)
  const id = sessionIdOf(session)
  if (id) bySessionId.set(id, next)

  ensureApiLoaded()
  if (!sessionApi) {
    return { mode: next, persisted: false, error: 'session package unavailable; mode is in-memory only' }
  }
  try {
    sessionApi.appendPluginRecord(session, RECORD_TYPE, { mode: next })
    return { mode: next, persisted: true, error: null }
  } catch (error) {
    return { mode: next, persisted: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * How the mode survives a resume, for `sandbox_status`.
 * @returns {'record'|'memory'}
 */
export function persistence() {
  ensureApiLoaded()
  return sessionApi ? 'record' : 'memory'
}
