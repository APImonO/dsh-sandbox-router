/**
 * Integration tests against real backends.
 *
 * They are skipped by default so the unit suite stays runnable on any machine.
 * Opt in with:
 *   $env:DSH_SANDBOX_INTEGRATION = '1'
 *   node --test test/integration
 *
 * Per-backend knobs:
 *   DSH_WSL_DISTRO      distro name (default: auto-detect when exactly one exists)
 *   DSH_DOCKER_IMAGE    image (default: ubuntu:24.04)
 *   DSH_SSH_HOST        user@host for the ssh backend
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWslBackend } from '../../src/backends/wsl.js'
import { createLocalBackend } from '../../src/backends/local.js'
import { createDockerBackend } from '../../src/backends/docker.js'
import { createSshBackend } from '../../src/backends/ssh.js'

const enabled = process.env.DSH_SANDBOX_INTEGRATION === '1'
const skip = enabled ? false : 'set DSH_SANDBOX_INTEGRATION=1 to run integration tests'

test('wsl: runs a command and reports its output', { skip }, async (t) => {
  const backend = createWslBackend({ distro: process.env.DSH_WSL_DISTRO || null })
  const probe = await backend.probe()
  if (!probe.ready) {
    t.skip(`wsl backend not ready: ${probe.reason ?? 'unknown'}${probe.hint ? ` (${probe.hint})` : ''}`)
    return
  }
  const result = await backend.run({ command: 'echo hello-from-sandbox', timeoutMs: 30000 })
  assert.equal(result.exitCode, 0)
  assert.match(result.stdout, /hello-from-sandbox/)
  assert.equal(result.backendId, 'wsl')
})

test('wsl: a non-zero exit is reported, not thrown', { skip }, async (t) => {
  const backend = createWslBackend({ distro: process.env.DSH_WSL_DISTRO || null })
  const probe = await backend.probe()
  if (!probe.ready) {
    t.skip(`wsl backend not ready: ${probe.reason ?? 'unknown'}`)
    return
  }
  const result = await backend.run({ command: 'exit 7', timeoutMs: 30000 })
  assert.equal(result.exitCode, 7)
  assert.equal(result.timedOut, false)
})

test('wsl: a timeout kills the command', { skip }, async (t) => {
  const backend = createWslBackend({ distro: process.env.DSH_WSL_DISTRO || null })
  const probe = await backend.probe()
  if (!probe.ready) {
    t.skip(`wsl backend not ready: ${probe.reason ?? 'unknown'}`)
    return
  }
  const result = await backend.run({ command: 'sleep 10', timeoutMs: 1500 })
  assert.equal(result.timedOut, true)
  assert.equal(result.exitCode, null)
})

test(
  'local: runs a host command',
  { skip: !enabled ? skip : process.platform !== 'win32' ? 'windows only' : false },
  async () => {
    const backend = createLocalBackend()
    const result = await backend.run({ command: 'Write-Output hello-host', timeoutMs: 30000 })
    assert.equal(result.exitCode, 0)
    assert.match(result.stdout, /hello-host/)
  },
)

test('docker: runs a command in a container when configured', { skip }, async (t) => {
  if (!process.env.DSH_DOCKER_IMAGE) {
    t.skip('set DSH_DOCKER_IMAGE to exercise the docker backend')
    return
  }
  const backend = createDockerBackend({ image: process.env.DSH_DOCKER_IMAGE })
  const probe = await backend.probe()
  if (!probe.ready) {
    t.skip(`docker backend not ready: ${probe.reason ?? 'unknown'}`)
    return
  }
  const result = await backend.run({ command: 'echo hello-container', cwd: process.cwd(), timeoutMs: 60000 })
  assert.equal(result.exitCode, 0)
  assert.match(result.stdout, /hello-container/)
})

test('ssh: runs a command on the configured host', { skip }, async (t) => {
  if (!process.env.DSH_SSH_HOST) {
    t.skip('set DSH_SSH_HOST to exercise the ssh backend')
    return
  }
  const backend = createSshBackend({ host: process.env.DSH_SSH_HOST })
  const probe = await backend.probe()
  if (!probe.ready) {
    t.skip(`ssh backend not ready: ${probe.reason ?? 'unknown'}`)
    return
  }
  const result = await backend.run({ command: 'echo hello-remote', timeoutMs: 30000 })
  assert.equal(result.exitCode, 0)
  assert.match(result.stdout, /hello-remote/)
})
