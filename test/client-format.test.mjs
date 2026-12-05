import { test } from 'node:test'
import assert from 'node:assert/strict'
import { backendLabel, labelFor, parseBackends, parseStatus, toggleCommand } from '../client/format.js'

test('format: parseStatus reads mode and backend', () => {
  const state = parseStatus('Sandbox: on (source: session) · backend: wsl · • wsl')
  assert.equal(state.mode, 'on')
  assert.equal(state.backend, 'wsl')
})

test('format: parseStatus defaults to off when the text is empty or unknown', () => {
  assert.equal(parseStatus('').mode, 'off')
  assert.equal(parseStatus(undefined).backend, 'auto')
})

test('format: parseStatus picks up a session override', () => {
  const state = parseStatus('Backend: wsl (strategy: first-ready, session override: docker)')
  assert.equal(state.session, 'docker')
})

test('format: parseBackends marks the active entry', () => {
  const entries = parseBackends('Backends: • wsl   docker   ssh')
  assert.deepEqual(
    entries.map((entry) => entry.id),
    ['wsl', 'docker', 'ssh'],
  )
  assert.equal(entries[0].active, true)
  assert.equal(entries[1].active, false)
})

test('format: parseBackends tolerates an empty list', () => {
  assert.deepEqual(parseBackends('Backends: '), [])
  assert.deepEqual(parseBackends(''), [])
})

test('format: the label says off when the environment is off', () => {
  assert.equal(labelFor({ mode: 'off', backend: 'wsl' }), '沙箱 · 关')
})

test('format: the label names the backend when on', () => {
  assert.equal(labelFor({ mode: 'on', backend: 'wsl' }), '沙箱 · wsl')
  assert.equal(labelFor({ mode: 'on', backend: null }), '沙箱 · auto')
})

test('format: toggleCommand flips the current mode', () => {
  assert.equal(toggleCommand({ mode: 'on' }), '/sandbox off')
  assert.equal(toggleCommand({ mode: 'off' }), '/sandbox on')
  assert.equal(toggleCommand(null), '/sandbox on')
})

test('format: backendLabel marks the session override', () => {
  assert.equal(backendLabel({ id: 'wsl', active: false }, { session: 'wsl' }), 'wsl（本会话）')
  assert.equal(backendLabel({ id: 'wsl', active: true }, { session: null }), 'wsl（默认）')
  assert.equal(backendLabel({ id: 'ssh', active: false }, { session: null }), 'ssh')
})
