import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MODES, RECORD_TYPE, assertMode, modeOf, persistence, setMode } from '../src/state.js'

/** A session double; `ownEvents()` is what the read path walks. */
function fakeSession({ id = 'session-1', events = [] } = {}) {
  return {
    id,
    header: { cwd: 'D:\\dsh\\work' },
    events,
    ownEvents() {
      return events
    },
  }
}

test('state: record type follows the plugin: grammar', () => {
  assert.equal(RECORD_TYPE, 'plugin:sandbox-router/mode')
  assert.match(RECORD_TYPE, /^plugin:[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)*$/)
})

test('state: only the three modes are accepted', () => {
  assert.deepEqual([...MODES], ['on', 'off', 'auto'])
  assert.equal(assertMode('on'), 'on')
  assert.throws(() => assertMode('sometimes'), /invalid sandbox mode/)
})

test('state: a session with no record reads as null', () => {
  assert.equal(modeOf(fakeSession()), null)
})

test('state: writes are visible to subsequent reads in the same process', () => {
  const session = fakeSession({ id: 'session-write' })
  const result = setMode(session, 'on')
  assert.equal(result.mode, 'on')
  // No host session package is installed in the unit-test environment, so the
  // write is memory-only. That must be reported, not hidden.
  assert.equal(result.persisted, false)
  assert.match(result.error, /unavailable/)
  assert.equal(modeOf(session), 'on')
})

test('state: the mode is per session id, not global', () => {
  const a = fakeSession({ id: 'session-a' })
  const b = fakeSession({ id: 'session-b' })
  setMode(a, 'off')
  assert.equal(modeOf(a), 'off')
  assert.equal(modeOf(b), null)
})

test('state: a throwing ownEvents() degrades to null instead of throwing', () => {
  const session = {
    id: 'session-throws',
    ownEvents() {
      throw new Error('log is unavailable')
    },
  }
  assert.doesNotThrow(() => modeOf(session))
  assert.equal(modeOf(session), null)
})

test('state: persistence reports the degraded mode when the host package is missing', () => {
  assert.equal(persistence(), 'memory')
})

test('state: setMode requires a session', () => {
  assert.throws(() => setMode(undefined, 'on'), /session required/)
})
