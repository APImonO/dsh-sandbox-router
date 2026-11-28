import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeConfig } from '../src/config.js'

test('config: the flat 0.1.0 shape still works', () => {
  const config = normalizeConfig({
    strategy: 'fixed',
    backend: 'local',
    backends: [{ id: 'local' }],
    workRoot: 'D:\\dsh\\work',
    defaultMode: 'auto',
    timeoutMs: 60000,
    maxBytes: 8192,
  })
  assert.equal(config.shape, 'flat')
  assert.equal(config.version, 1)
  assert.equal(config.environment.strategy, 'fixed')
  assert.equal(config.policy.workRoot, 'D:\\dsh\\work')
  assert.equal(config.limits.timeoutMs, 60000)
})

test('config: the sectioned shape normalises to the same flat settings', () => {
  const config = normalizeConfig({
    version: 1,
    environment: { strategy: 'first-ready', backends: [{ id: 'wsl' }] },
    policy: { defaultMode: 'on', workRoot: 'D:\\dsh\\work' },
    limits: { timeoutMs: 45000, maxBytes: 4096 },
  })
  assert.equal(config.shape, 'sectioned')
  assert.equal(config.environment.strategy, 'first-ready')
  assert.equal(config.policy.defaultMode, 'on')
  assert.equal(config.limits.maxBytes, 4096)
  assert.equal(config.flat.backends.length, 1)
})

test('config: defaults match the documented values', () => {
  const config = normalizeConfig({})
  assert.equal(config.environment.strategy, 'first-ready')
  assert.equal(config.policy.defaultMode, 'auto')
  assert.equal(config.limits.timeoutMs, 120000)
  assert.equal(config.limits.maxBytes, 262144)
  assert.equal(config.network.egress, 'full')
})

test('config: unknown keys are rejected in both shapes', () => {
  assert.throws(() => normalizeConfig({ stratgy: 'fixed' }), /unknown config key: stratgy/)
  assert.throws(() => normalizeConfig({ environment: {}, sandbx: {} }), /unknown top-level config key: sandbx/)
})

test('config: unsupported versions are rejected', () => {
  assert.throws(() => normalizeConfig({ version: 2 }), /unsupported config version/)
})

test('config: provisioning profile is validated', () => {
  assert.throws(() => normalizeConfig({ provisioning: { profile: 'kitchen-sink' } }), /provisioning\.profile/)
  const config = normalizeConfig({ provisioning: { profile: 'dev', packages: ['jq', 'git'] } })
  assert.equal(config.provisioning.profile, 'dev')
})

test('config: network allowlist must be non-empty', () => {
  assert.throws(() => normalizeConfig({ network: { egress: 'allowlist' } }), /requires a non-empty network\.allow/)
  const config = normalizeConfig({ network: { egress: 'allowlist', allow: ['registry.npmjs.org'] } })
  assert.deepEqual(config.network.allow, ['registry.npmjs.org'])
})

test('config: backend validation still applies through the unified shape', () => {
  assert.throws(
    () => normalizeConfig({ environment: { backends: [{ id: 'local' }] } }),
    /must not appear in a first-ready list/,
  )
  assert.throws(
    () => normalizeConfig({ limits: { timeoutMs: 10 } }),
    /timeoutMs must be an integer/,
  )
})

test('config: a distro name survives normalisation', () => {
  const config = normalizeConfig({
    environment: { backends: [{ id: 'wsl', distro: 'Ubuntu-24.04' }] },
  })
  assert.equal(config.environment.backends[0].distro, 'Ubuntu-24.04')
})

test('config: a string config is rejected outright', () => {
  assert.throws(() => normalizeConfig('nope'), /config must be an object/)
})
