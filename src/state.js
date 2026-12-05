/**
 * Session-scoped environment state: mode + backend override, stored as one
 * ignorable plugin record.
 *
 * History: 0.1.0 appended a bespoke `sandbox-env/mode` event, which the session
 * read path rejects (types outside `KNOWN_SESSION_EVENT_TYPES` must be marked
 * `ignorable`, and `Session.append` cannot set that marker) — sessions became
 * unreadable. The supported route is `appendPluginRecord` from
 * `@deepseek-ai/dsh-session`; this module degrades to memory-only if that package
 * cannot be resolved.
 */

/** Record name; matches `plugin:` + slash-separated lowercase segments. */
export const RECORD_TYPE = 'plugin:sandbox-router/state'

/** Allowed mode values. */
export const MODES = Object.freeze(['on', 'off', 'auto'])

/** @typedef {{ mode: 'on'|'off'|'auto'|null, backend: string|null }} Snapshot */

/** @type {WeakMap<object, Snapshot>} */
const bySession = new WeakMap()
/** @type {Map<string, Snapshot>} */
const bySessionId = new Map()

let sessionApi = null
let loadStarted = false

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
      /* memory-only; reported by `persistence()` */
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

/** @param {any} record */
function snapshotOf(record) {
  const data = record?.data ?? {}
  const mode = MODES.includes(data.mode) ? data.mode : null
  const backend = typeof data.backend === 'string' && data.backend ? data.backend : null
  return { mode, backend }
}

/**
 * Read the snapshot. Synchronous and I/O-free: called from `when`, which runs
 * once per visible tool per model step.
 *
 * @param {any} session
 * @returns {Snapshot}
 */
export function readState(session) {
  if (!session) return { mode: null, backend: null }
  if (bySession.has(session)) return /** @type {Snapshot} */ (bySession.get(session))
  const id = sessionIdOf(session)
  if (id && bySessionId.has(id)) {
    const cached = /** @type {Snapshot} */ (bySessionId.get(id))
    bySession.set(session, cached)
    return cached
  }
  ensureApiLoaded()
  if (!sessionApi || typeof session.ownEvents !== 'function') return { mode: null, backend: null }
  try {
    const events = session.ownEvents()
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const record = sessionApi.pluginRecordOf(events[index])
      if (record?.type !== RECORD_TYPE) continue
      const snapshot = snapshotOf(record)
      bySession.set(session, snapshot)
      if (id) bySessionId.set(id, snapshot)
      return snapshot
    }
  } catch {
    /* an unreadable log is not a reason to break the step */
  }
  return { mode: null, backend: null }
}

/**
 * Merge a patch into the snapshot and persist it.
 *
 * @param {any} session
 * @param {{mode?:'on'|'off'|'auto', backend?:string|null}} patch
 * @returns {{ snapshot: Snapshot, persisted: boolean, error: string|null }}
 */
export function writeState(session, patch) {
  if (!session) throw new Error('session required')
  const current = readState(session)
  const snapshot = {
    mode: patch.mode === undefined ? current.mode : assertMode(patch.mode),
    backend: patch.backend === undefined ? current.backend : normalizeBackend(patch.backend),
  }
  bySession.set(session, snapshot)
  const id = sessionIdOf(session)
  if (id) bySessionId.set(id, snapshot)

  ensureApiLoaded()
  if (!sessionApi) {
    return { snapshot, persisted: false, error: 'session package unavailable; state is in-memory only' }
  }
  try {
    sessionApi.appendPluginRecord(session, RECORD_TYPE, snapshot)
    return { snapshot, persisted: true, error: null }
  } catch (error) {
    return { snapshot, persisted: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** @param {unknown} backend */
function normalizeBackend(backend) {
  if (backend === null || backend === undefined) return null
  if (typeof backend !== 'string' || !backend.trim()) throw new Error('backend must be a non-empty string')
  return backend.trim()
}

/**
 * How the state survives a resume, for `sandbox_status`.
 * @returns {'record'|'memory'}
 */
export function persistence() {
  ensureApiLoaded()
  return sessionApi ? 'record' : 'memory'
}
