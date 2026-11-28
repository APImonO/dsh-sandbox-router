import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWslBackend } from '../src/backends/wsl.js'
import { createDockerBackend } from '../src/backends/docker.js'
import { createSshBackend } from '../src/backends/ssh.js'
import { createLocalBackend } from '../src/backends/local.js'
import { fakeSpawn } from './helpers.mjs'

test('wsl: capabilities declare a VM boundary over a mount', () => {
  const backend = createWslBackend({ distro: null, spawn: fakeSpawn({}) })
  assert.equal(backend.capabilities.isolation, 'vm')
  assert.equal(backend.capabilities.filesystem, 'mounted')
})

test('wsl: probe resolves the only installed distro', async () => {
  const backend = createWslBackend({ spawn: fakeSpawn({ stdout: 'Ubuntu-24.04\r\n' }) })
  const probe = await backend.probe()
  assert.equal(probe.ready, true)
  assert.equal(probe.detail.distro, 'Ubuntu-24.04')
})

test('wsl: probe reports a failing wsl.exe', async () => {
  const backend = createWslBackend({ spawn: fakeSpawn({ code: 1 }) })
  const probe = await backend.probe()
  assert.equal(probe.ready, false)
  assert.equal(probe.reason, 'WSL_NOT_AVAILABLE')
})

test('wsl: probe reports a missing distro with an install hint', async () => {
  const backend = createWslBackend({ spawn: fakeSpawn({ stdout: '\uFEFF\r\n' }) })
  const probe = await backend.probe()
  assert.equal(probe.ready, false)
  assert.equal(probe.reason, 'WSL_NO_DISTRO')
  assert.match(probe.hint, /wsl --install/)
})

test('wsl: run spawns wsl.exe with the distro and a single command element', async () => {
  const spawn = fakeSpawn({ stdout: 'ok' })
  const backend = createWslBackend({ distro: 'Ubuntu-24.04', spawn })
  const result = await backend.run({ command: 'uname -a', cwd: 'D:\\dsh\\work' })
  assert.equal(result.backendId, 'wsl')
  assert.equal(result.stdout, 'ok')
  assert.deepEqual(spawn.calls[0], [
    '-d',
    'Ubuntu-24.04',
    '--cd',
    '/mnt/d/dsh/work',
    '--',
    'bash',
    '-lc',
    'uname -a',
  ])
})

test('docker: probe reports a stopped daemon', async () => {
  const backend = createDockerBackend({ spawn: fakeSpawn({ code: 1 }) })
  const probe = await backend.probe()
  assert.equal(probe.ready, false)
  assert.equal(probe.reason, 'DOCKER_NOT_RUNNING')
})

test('docker: probe reports the server version', async () => {
  const backend = createDockerBackend({ spawn: fakeSpawn({ stdout: '27.0.0\n' }) })
  const probe = await backend.probe()
  assert.equal(probe.ready, true)
  assert.equal(probe.detail.version, '27.0.0')
})

test('docker: run bind-mounts the workspace', async () => {
  const spawn = fakeSpawn({ stdout: 'ok' })
  const backend = createDockerBackend({ image: 'ubuntu:24.04', spawn })
  const result = await backend.run({ command: 'ls', cwd: 'D:\\dsh\\work' })
  assert.equal(result.backendId, 'docker')
  const argv = spawn.calls[0]
  assert.ok(argv.includes('-v'))
  assert.ok(argv.includes('D:\\dsh\\work:/workspace'))
  assert.ok(argv.includes('ubuntu:24.04'))
})

test('docker: run without cwd refuses to guess a mount', async () => {
  const backend = createDockerBackend({ spawn: fakeSpawn({}) })
  await assert.rejects(backend.run({ command: 'ls' }), (error) => error.code === 'SANDBOX_EXEC_FAILED')
})

test('ssh: probe without a host explains what is missing', async () => {
  const backend = createSshBackend({ spawn: fakeSpawn({}) })
  const probe = await backend.probe()
  assert.equal(probe.ready, false)
  assert.equal(probe.reason, 'SSH_HOST_NOT_CONFIGURED')
})

test('ssh: probe succeeds when the host answers', async () => {
  const backend = createSshBackend({ host: 'dev@box', spawn: fakeSpawn({ code: 0 }) })
  const probe = await backend.probe()
  assert.equal(probe.ready, true)
  assert.deepEqual(probe.detail, { host: 'dev@box' })
})

test('ssh: run forwards the command to the remote shell', async () => {
  const spawn = fakeSpawn({ stdout: 'ok' })
  const backend = createSshBackend({ host: 'dev@box', spawn })
  const result = await backend.run({ command: 'uname -a' })
  assert.equal(result.backendId, 'ssh')
  assert.deepEqual(spawn.calls[0], ['-o', 'BatchMode=yes', 'dev@box', '--', 'bash', '-lc', 'uname -a'])
})

test('local: advertises no isolation and is always ready', async () => {
  const backend = createLocalBackend({ spawn: fakeSpawn({ stdout: 'ok' }) })
  assert.equal(backend.capabilities.isolation, 'process')
  const probe = await backend.probe()
  assert.equal(probe.ready, true)
})

test('local: run uses powershell and returns the backend id', async () => {
  const spawn = fakeSpawn({ stdout: 'hi' })
  const backend = createLocalBackend({ spawn })
  const result = await backend.run({ command: 'echo hi' })
  assert.equal(result.backendId, 'local')
  assert.equal(result.stdout, 'hi')
  assert.deepEqual(spawn.calls[0], ['-NoProfile', '-NonInteractive', '-Command', 'echo hi'])
})
