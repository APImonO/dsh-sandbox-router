import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MODES, RECORD_TYPE, assertMode, persistence, readState, writeState } from '../src/state.js'

/** A session double; `ownEvents()` is what the read path walks. */
function fakeSession({ id = 'session-1', events = [] } = {}) {
  return {
    id,
    header: { cwd: 'D:\\work' },
    events,
    ownEvents() {
      return events
    },
  }
}

test('state: record type follows the plugin: grammar', () => {
  assert.equal(RECORD_TYPE, 'plugin:sandbox-router/state')
  assert.match(RECORD_TYPE, /^plugin:[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)*$/)
})

test('state: only the three modes are accepted', () => {
  assert.deepEqual([...MODES], ['on', 'off', 'auto'])
  assert.equal(assertMode('on'), 'on')
  assert.throws(() => assertMode('sometimes'), /invalid sandbox mode/)
})

test('state: a session with no record reads as empty', () => {
  assert.deepEqual(readState(fakeSession()), { mode: null, backend: null })
})

test('state: writes are visible to subsequent reads in the same process', () => {
  const session = fakeSession({ id: 'session-write' })
  const result = writeState(session, { mode: 'on' })
  assert.equal(result.snapshot.mode, 'on')
  // No host session package in the unit-test environment: memory-only, and that
  // must be reported rather than hidden.
  assert.equal(result.persisted, false)
  assert.match(result.error, /unavailable/)
  assert.equal(readState(session).mode, 'on')
})

test('state: mode and backend merge instead of overwriting each other', () => {
  const session = fakeSession({ id: 'session-merge' })
  writeState(session, { mode: 'on' })
  writeState(session, { backend: 'docker' })
  assert.deepEqual(readState(session), { mode: 'on', backend: 'docker' })
  writeState(session, { mode: 'auto' })
  assert.deepEqual(readState(session), { mode: 'auto', backend: 'docker' })
})

test('state: an explicit null clears the backend override', () => {
  const session = fakeSession({ id: 'session-clear' })
  writeState(session, { backend: 'wsl' })
  writeState(session, { backend: null })
  assert.equal(readState(session).backend, null)
})

test('state: the state is per session id, not global', () => {
  const a = fakeSession({ id: 'session-a' })
  const b = fakeSession({ id: 'session-b' })
  writeState(a, { mode: 'off' })
  assert.equal(readState(a).mode, 'off')
  assert.equal(readState(b).mode, null)
})

test('state: a throwing ownEvents() degrades to empty instead of throwing', () => {
  const session = {
    id: 'session-throws',
    ownEvents() {
      throw new Error('log is unavailable')
    },
  }
  assert.doesNotThrow(() => readState(session))
  assert.deepEqual(readState(session), { mode: null, backend: null })
})

test('state: persistence reports the degraded mode when the host package is missing', () => {
  assert.equal(persistence(), 'memory')
})

test('state: writeState requires a session', () => {
  assert.throws(() => writeState(undefined, { mode: 'on' }), /session required/)
})

test('state: a backend override must be a non-empty string', () => {
  const session = fakeSession({ id: 'session-bad-backend' })
  assert.throws(() => writeState(session, { backend: '   ' }), /non-empty string/)
})
