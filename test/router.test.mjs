import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateConfig, probeAll, selectBackend } from '../src/router.js'

test('validateConfig: first-ready refuses the unisolated local backend', () => {
  assert.throws(
    () => validateConfig({ strategy: 'first-ready', backends: [{ id: 'local' }] }),
    /must not appear in a first-ready list/,
  )
})

test('validateConfig: fixed requires a backend id', () => {
  assert.throws(() => validateConfig({ strategy: 'fixed', backends: [{ id: 'wsl' }] }), /requires a backend id/)
})

test('validateConfig: fixed requires the backend to be listed', () => {
  assert.throws(
    () => validateConfig({ strategy: 'fixed', backend: 'docker', backends: [{ id: 'wsl' }] }),
    /is not listed in backends/,
  )
})

test('validateConfig: rejects unknown strategies', () => {
  assert.throws(() => validateConfig({ strategy: 'fastest' }), /unknown strategy/)
})

test('validateConfig: accepts a normal first-ready list', () => {
  const config = validateConfig({ backends: [{ id: 'wsl' }, { id: 'docker' }] })
  assert.equal(config.strategy, 'first-ready')
  assert.equal(config.backends.length, 2)
})

test('validateConfig: every backend entry needs an id', () => {
  assert.throws(() => validateConfig({ backends: [{}] }), /needs a string id/)
})

test('validateConfig: duplicate backend ids are rejected', () => {
  assert.throws(() => validateConfig({ backends: [{ id: 'wsl' }, { id: 'wsl' }] }), /duplicate backend id/)
})

test('validateConfig: timeoutMs must be an integer in range', () => {
  assert.throws(() => validateConfig({ timeoutMs: 500 }), /timeoutMs must be an integer/)
  assert.throws(() => validateConfig({ timeoutMs: 3_600_001 }), /timeoutMs must be an integer/)
  assert.throws(() => validateConfig({ timeoutMs: 1500.5 }), /timeoutMs must be an integer/)
})

test('validateConfig: maxBytes must be an integer in range', () => {
  assert.throws(() => validateConfig({ maxBytes: 10 }), /maxBytes must be an integer/)
  assert.throws(() => validateConfig({ maxBytes: 16_777_217 }), /maxBytes must be an integer/)
})

test('validateConfig: defaultMode is checked', () => {
  assert.throws(() => validateConfig({ defaultMode: 'sometimes' }), /invalid defaultMode/)
})

test('validateConfig: workRoot must be a string when provided', () => {
  assert.throws(() => validateConfig({ workRoot: 42 }), /workRoot must be a string/)
})

test('validateConfig: returns normalised settings', () => {
  const config = validateConfig({ workRoot: 'D:\\dsh\\work', defaultMode: 'on', timeoutMs: 5000, maxBytes: 4096, backends: [{ id: 'wsl' }] })
  assert.equal(config.workRoot, 'D:\\dsh\\work')
  assert.equal(config.defaultMode, 'on')
  assert.equal(config.timeoutMs, 5000)
  assert.equal(config.maxBytes, 4096)
})

test('probeAll: keeps going when one probe throws', async () => {
  const probes = await probeAll([
    { id: 'a', probe: async () => ({ ready: false, reason: 'NOPE' }) },
    {
      id: 'b',
      probe: async () => {
        throw new Error('kaboom')
      },
    },
  ])
  assert.equal(probes.length, 2)
  assert.equal(probes[0].reason, 'NOPE')
  assert.equal(probes[1].reason, 'PROBE_FAILED')
  assert.match(probes[1].hint, /kaboom/)
})

test('probeAll: forwards detail', async () => {
  const probes = await probeAll([{ id: 'a', probe: async () => ({ ready: true, detail: { distro: 'X' } }) }])
  assert.deepEqual(probes[0].detail, { distro: 'X' })
})

test('selectBackend: first-ready returns the first ready backend', () => {
  const selection = selectBackend(
    [
      { id: 'wsl', ready: false, reason: 'WSL_NO_DISTRO', hint: 'install' },
      { id: 'docker', ready: true, reason: null, hint: null },
    ],
    { strategy: 'first-ready', backend: null },
  )
  assert.deepEqual(selection, { ok: true, id: 'docker' })
})

test('selectBackend: first-ready aggregates every failure', () => {
  const selection = selectBackend(
    [
      { id: 'wsl', ready: false, reason: 'WSL_NO_DISTRO', hint: 'wsl --install' },
      { id: 'docker', ready: false, reason: 'DOCKER_NOT_RUNNING', hint: null },
    ],
    { strategy: 'first-ready', backend: null },
  )
  assert.equal(selection.ok, false)
  assert.equal(selection.code, 'SANDBOX_NO_BACKEND')
  assert.match(selection.detail, /wsl: WSL_NO_DISTRO \(wsl --install\)/)
  assert.match(selection.detail, /docker: DOCKER_NOT_RUNNING/)
})

test('selectBackend: fixed does not fall back to another backend', () => {
  const selection = selectBackend(
    [
      { id: 'wsl', ready: false, reason: 'WSL_NO_DISTRO', hint: null },
      { id: 'docker', ready: true, reason: null, hint: null },
    ],
    { strategy: 'fixed', backend: 'wsl' },
  )
  assert.equal(selection.ok, false)
  assert.equal(selection.code, 'SANDBOX_BACKEND_UNAVAILABLE')
})

test('selectBackend: fixed succeeds when its backend is ready', () => {
  const selection = selectBackend([{ id: 'wsl', ready: true, reason: null, hint: null }], {
    strategy: 'fixed',
    backend: 'wsl',
  })
  assert.deepEqual(selection, { ok: true, id: 'wsl' })
})

test('selectBackend: reports an empty backend list', () => {
  const selection = selectBackend([], { strategy: 'first-ready', backend: null })
  assert.equal(selection.code, 'SANDBOX_NO_BACKEND')
  assert.match(selection.detail, /no backends configured/)
})
