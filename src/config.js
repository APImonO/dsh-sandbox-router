/**
 * Unified configuration.
 *
 * Two shapes are accepted and normalised to one:
 *
 * 1. the flat shape shipped in 0.1.0 (`strategy`, `backends`, `workRoot`, …)
 * 2. the sectioned shape (`environment`, `policy`, `limits`, `provisioning`,
 *    `network`) that keeps growing parts apart instead of piling keys up
 *
 * The point is not cosmetic. Configuration for this plugin spans four different
 * places today — the plugin row, the distro's `/etc/wsl.conf`, the host's
 * `.wslconfig`, and session state. Only the first can be validated at load time,
 * so everything that *can* be expressed there is expressed there, and the rest is
 * declared here with an explicit `applyTo` note in the docs.
 */
import { validateConfig } from './router.js'

const PROFILES = ['minimal', 'dev', 'data', 'none']
const EGRESS = ['full', 'allowlist']
const TOP_KEYS = new Set(['version', 'environment', 'policy', 'limits', 'provisioning', 'network'])
const FLAT_KEYS = new Set(['strategy', 'backend', 'backends', 'workRoot', 'defaultMode', 'timeoutMs', 'maxBytes'])

/**
 * @typedef {object} NormalizedConfig
 * @property {1} version
 * @property {object} environment
 * @property {object} policy
 * @property {object} limits
 * @property {object} provisioning
 * @property {object} network
 */

function isSectioned(raw) {
  return Object.keys(raw).some((key) => TOP_KEYS.has(key))
}

/** @param {unknown} value @param {string} field @param {string[]} allowed */
function assertEnum(value, field, allowed) {
  if (!allowed.includes(/** @type {string} */ (value))) {
    throw new Error(`${field} must be one of: ${allowed.join(', ')} (got ${String(value)})`)
  }
}

/**
 * Validate the provisioning/network sections that are declared but not yet acted
 * on. They are accepted now so a config written today keeps working when the
 * features land; they are also validated so a typo does not sit silent for a
 * release.
 *
 * @param {object} provisioning
 * @param {object} network
 */
function validateDeclarative(provisioning = {}, network = {}) {
  if (typeof provisioning !== 'object' || provisioning === null) throw new Error('provisioning must be an object')
  if (Object.hasOwn(provisioning, 'profile')) assertEnum(provisioning.profile, 'provisioning.profile', PROFILES)
  if (Object.hasOwn(provisioning, 'packages')) {
    if (!Array.isArray(provisioning.packages) || provisioning.packages.some((entry) => typeof entry !== 'string')) {
      throw new Error('provisioning.packages must be an array of strings')
    }
  }
  if (Object.hasOwn(provisioning, 'script')) {
    if (typeof provisioning.script !== 'string') throw new Error('provisioning.script must be a string path')
  }

  if (typeof network !== 'object' || network === null) throw new Error('network must be an object')
  if (Object.hasOwn(network, 'egress')) assertEnum(network.egress, 'network.egress', EGRESS)
  if (Object.hasOwn(network, 'allow')) {
    if (!Array.isArray(network.allow) || network.allow.some((entry) => typeof entry !== 'string')) {
      throw new Error('network.allow must be an array of strings')
    }
  }
  if (network.egress === 'allowlist' && (!Array.isArray(network.allow) || network.allow.length === 0)) {
    throw new Error('network.egress "allowlist" requires a non-empty network.allow list')
  }
}

/**
 * Normalise either shape into the sectioned form, validating everything that can
 * be validated before a backend is probed.
 *
 * @param {object} [raw]
 * @returns {NormalizedConfig & {flat: object}}
 */
export function normalizeConfig(raw = {}) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('config must be an object')
  }

  /** @type {'flat'|'sectioned'} */
  let shape = 'flat'
  /** @type {object} */
  let environment = {}
  /** @type {object} */
  let policy = {}
  /** @type {object} */
  let limits = {}
  /** @type {object} */
  let provisioning = {}
  /** @type {object} */
  let network = {}

  if (isSectioned(raw)) {
    shape = 'sectioned'
    for (const key of Object.keys(raw)) {
      if (!TOP_KEYS.has(key)) throw new Error(`unknown top-level config key: ${key}`)
    }
    if (Object.hasOwn(raw, 'version') && raw.version !== 1) {
      throw new Error(`unsupported config version: ${String(raw.version)} (expected 1)`)
    }
    environment = { ...(raw.environment ?? {}) }
    policy = { ...(raw.policy ?? {}) }
    limits = { ...(raw.limits ?? {}) }
    provisioning = { ...(raw.provisioning ?? {}) }
    network = { ...(raw.network ?? {}) }
  } else {
    for (const key of Object.keys(raw)) {
      if (!FLAT_KEYS.has(key)) {
        throw new Error(`unknown config key: ${key} (flat shape accepts: ${[...FLAT_KEYS].join(', ')}; use the sectioned shape to declare provisioning/network)`)
      }
    }
    environment = {
      strategy: raw.strategy,
      backend: raw.backend,
      backends: raw.backends,
    }
    policy = { defaultMode: raw.defaultMode, workRoot: raw.workRoot }
    limits = { timeoutMs: raw.timeoutMs, maxBytes: raw.maxBytes }
  }

  validateDeclarative(provisioning, network)

  const flat = validateConfig({
    strategy: environment.strategy ?? 'first-ready',
    backend: environment.backend ?? null,
    backends: environment.backends ?? [],
    workRoot: policy.workRoot ?? '',
    defaultMode: policy.defaultMode ?? 'auto',
    timeoutMs: limits.timeoutMs ?? 120000,
    maxBytes: limits.maxBytes ?? 262144,
  })

  return {
    version: 1,
    shape,
    environment: {
      strategy: flat.strategy,
      backend: flat.backend,
      backends: flat.backends,
    },
    policy: {
      defaultMode: flat.defaultMode,
      workRoot: flat.workRoot,
    },
    limits: {
      timeoutMs: flat.timeoutMs,
      maxBytes: flat.maxBytes,
    },
    provisioning,
    network: { egress: 'full', ...network },
    flat,
  }
}
