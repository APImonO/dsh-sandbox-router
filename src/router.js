/**
 * Backend router: config validation, probing and selection.
 *
 * Selection is a pure function so the strategy rules are unit-testable without
 * any backend being present.
 */

/**
 * @typedef {object} BackendConfig
 * @property {string} id
 * @property {Record<string, unknown>} [options]
 */

/**
 * Validate and normalise the whole plugin configuration.
 *
 * Everything that can be checked before a backend is probed is checked here, at
 * load time, so a typo fails loudly instead of degrading into "the sandbox
 * silently never turns on".
 *
 * @param {object} config
 * @param {'first-ready'|'fixed'} [config.strategy]
 * @param {string|null} [config.backend]
 * @param {BackendConfig[]} [config.backends]
 * @param {string} [config.workRoot]
 * @param {'on'|'off'|'auto'} [config.defaultMode]
 * @param {number} [config.timeoutMs]
 * @param {number} [config.maxBytes]
 */
export function validateConfig({
  strategy = 'first-ready',
  backend = null,
  backends = [],
  workRoot = '',
  defaultMode = 'auto',
  timeoutMs = 120000,
  maxBytes = 262144,
} = {}) {
  if (strategy !== 'first-ready' && strategy !== 'fixed') {
    throw new Error(`unknown strategy: ${strategy} (expected "first-ready" or "fixed")`)
  }
  const list = Array.isArray(backends) ? backends : []
  const seen = new Set()
  for (const entry of list) {
    if (!entry || typeof entry.id !== 'string' || !entry.id) {
      throw new Error('every backend entry needs a string id')
    }
    if (seen.has(entry.id)) throw new Error(`duplicate backend id: ${entry.id}`)
    seen.add(entry.id)
  }
  if (strategy === 'fixed') {
    if (!backend) throw new Error('strategy "fixed" requires a backend id')
    if (!list.some((entry) => entry.id === backend)) {
      throw new Error(`fixed backend "${backend}" is not listed in backends[]`)
    }
  }
  if (strategy === 'first-ready' && list.some((entry) => entry.id === 'local')) {
    throw new Error(
      'the "local" backend provides no isolation and must not appear in a first-ready list; ' +
        'use strategy "fixed" with backend "local" to opt in explicitly',
    )
  }
  if (typeof workRoot !== 'string') throw new Error('workRoot must be a string')
  if (!['on', 'off', 'auto'].includes(defaultMode)) {
    throw new Error(`invalid defaultMode: ${defaultMode} (expected on, off or auto)`)
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 3600000) {
    throw new Error(`timeoutMs must be an integer between 1000 and 3600000 (got ${timeoutMs})`)
  }
  if (!Number.isInteger(maxBytes) || maxBytes < 1024 || maxBytes > 16777216) {
    throw new Error(`maxBytes must be an integer between 1024 and 16777216 (got ${maxBytes})`)
  }
  return { strategy, backend, backends: list, workRoot, defaultMode, timeoutMs, maxBytes }
}

/**
 * Probe every backend. A throwing probe becomes a structured failure rather than
 * aborting the whole selection.
 *
 * @param {Array<{id:string, probe:(signal?:AbortSignal)=>Promise<{ready:boolean, reason?:string, hint?:string, detail?:unknown}>}>} backends
 * @param {{signal?:AbortSignal}} [options]
 * @returns {Promise<Array<{id:string, ready:boolean, reason:string|null, hint:string|null, detail:unknown}>>}
 */
export async function probeAll(backends, { signal } = {}) {
  const results = []
  for (const backend of backends) {
    try {
      const raw = await backend.probe(signal)
      results.push({
        id: backend.id,
        ready: Boolean(raw?.ready),
        reason: raw?.reason ?? null,
        hint: raw?.hint ?? null,
        detail: raw?.detail ?? null,
      })
    } catch (error) {
      results.push({
        id: backend.id,
        ready: false,
        reason: 'PROBE_FAILED',
        hint: error instanceof Error ? error.message : String(error),
        detail: null,
      })
    }
  }
  return results
}

/**
 * Pick the backend to use.
 *
 * @param {Array<{id:string, ready:boolean, reason:string|null, hint:string|null}>} probes
 * @param {{strategy:'first-ready'|'fixed', backend:string|null}} config
 * @returns {{ok:true, id:string} | {ok:false, code:string, detail:string}}
 */
export function selectBackend(probes, { strategy, backend }) {
  const list = Array.isArray(probes) ? probes : []
  if (strategy === 'fixed') {
    const hit = list.find((entry) => entry.id === backend)
    if (!hit) {
      return { ok: false, code: 'SANDBOX_BACKEND_UNAVAILABLE', detail: `unknown backend: ${backend}` }
    }
    if (!hit.ready) {
      return {
        ok: false,
        code: 'SANDBOX_BACKEND_UNAVAILABLE',
        detail: `${hit.id}: ${hit.reason ?? 'not ready'}${hit.hint ? ` (${hit.hint})` : ''}`,
      }
    }
    return { ok: true, id: hit.id }
  }

  const ready = list.find((entry) => entry.ready)
  if (ready) return { ok: true, id: ready.id }

  const detail = list.length
    ? list.map((entry) => `${entry.id}: ${entry.reason ?? 'not ready'}${entry.hint ? ` (${entry.hint})` : ''}`).join('; ')
    : 'no backends configured'
  return { ok: false, code: 'SANDBOX_NO_BACKEND', detail }
}
