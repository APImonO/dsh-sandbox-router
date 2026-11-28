/**
 * Session-scoped environment mode.
 *
 * The mode lives in the session log as a single `sandbox-env/mode` event and is
 * exposed through a projection, mirroring how `@deepseek-ai/dsh-sandbox-policy`
 * stores its permission override. There is no state file on purpose: the log is
 * replayable, per-session and carried by fork/resume.
 */

/** Event name written to the session log. */
export const EVENT = 'sandbox-env/mode'

/** Projection key registered with `ctx.sessionProjections`. */
export const PROJECTION_KEY = 'sandboxEnvMode'

/** Allowed mode values. */
export const MODES = Object.freeze(['on', 'off', 'auto'])

/**
 * In-process mirror of the projection value.
 *
 * The projection read API is not part of the documented plugin surface, so 0.1.0
 * keeps a WeakMap that is updated on write and on projection apply. This is the
 * only place that would change if dsh exposes a synchronous projection getter.
 *
 * @type {WeakMap<object, 'on'|'off'|'auto'>}
 */
const sessionModes = new WeakMap()

/**
 * Validate a mode value.
 * @param {unknown} mode
 * @returns {'on'|'off'|'auto'}
 */
export function assertMode(mode) {
  if (!MODES.includes(/** @type {string} */ (mode))) {
    throw new Error(`invalid sandbox mode: ${String(mode)} (expected on, off or auto)`)
  }
  return /** @type {'on'|'off'|'auto'} */ (mode)
}

/**
 * Append the mode event. This is the only write path.
 * @param {{append:(type:string, data:object)=>void}} session
 * @param {'on'|'off'|'auto'} mode
 * @returns {'on'|'off'|'auto'}
 */
export function setSandboxMode(session, mode) {
  if (!session || typeof session.append !== 'function') {
    throw new Error('session with append() required')
  }
  const next = assertMode(mode)
  session.append(EVENT, { mode: next })
  sessionModes.set(session, next)
  return next
}

/**
 * Read the mirrored mode for a session (synchronously, no I/O).
 * @param {object} session
 * @returns {'on'|'off'|'auto'|null}
 */
export function modeOf(session) {
  if (!session) return null
  return sessionModes.get(session) ?? null
}

/**
 * Register the projection with the host.
 * @param {{sessionProjections:{register:(definition:object)=>unknown}}} ctx
 * @returns {unknown}
 */
export function registerProjection(ctx) {
  if (!ctx?.sessionProjections || typeof ctx.sessionProjections.register !== 'function') {
    throw new Error('ctx.sessionProjections.register required')
  }
  return ctx.sessionProjections.register({
    key: PROJECTION_KEY,
    stateVersion: 1,
    init: () => null,
    apply: (state, event) => {
      if (event?.type !== EVENT) return state
      const next = event?.data?.mode
      return MODES.includes(next) ? next : state
    },
  })
}
