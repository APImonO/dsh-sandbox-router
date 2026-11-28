import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runCommand } from '../src/exec.js'
import { fakeSpawn } from './helpers.mjs'

test('runCommand: captures stdout and a zero exit code', async () => {
  const spawn = fakeSpawn({ stdout: 'hello' })
  const result = await runCommand({ argv: ['x'], spawn })
  assert.equal(result.exitCode, 0)
  assert.equal(result.stdout, 'hello')
  assert.equal(result.stderr, '')
  assert.equal(result.truncated, false)
  assert.equal(result.timedOut, false)
  assert.ok(result.durationMs >= 0)
})

test('runCommand: a non-zero exit is a normal result, not a rejection', async () => {
  const spawn = fakeSpawn({ code: 2, stderr: 'boom' })
  const result = await runCommand({ argv: ['x'], spawn })
  assert.equal(result.exitCode, 2)
  assert.equal(result.stderr, 'boom')
})

test('runCommand: timeout kills the process and reports no exit code', async () => {
  const spawn = fakeSpawn({ hang: true })
  const result = await runCommand({ argv: ['x'], spawn, timeoutMs: 20 })
  assert.equal(result.exitCode, null)
  assert.equal(result.timedOut, true)
})

test('runCommand: caller abort kills the process', async () => {
  const spawn = fakeSpawn({ hang: true })
  const controller = new AbortController()
  const pending = runCommand({ argv: ['x'], spawn, timeoutMs: 0, signal: controller.signal })
  setTimeout(() => controller.abort(), 10)
  const result = await pending
  assert.equal(result.exitCode, null)
  assert.equal(result.aborted, true)
})

test('runCommand: an aborted signal before spawn rejects', async () => {
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(
    runCommand({ argv: ['x'], spawn: fakeSpawn({}), signal: controller.signal }),
    (error) => error.code === 'SANDBOX_ABORTED',
  )
})

test('runCommand: truncates output at maxBytes and reports it', async () => {
  const spawn = fakeSpawn({ stdout: 'abcdefghij' })
  const result = await runCommand({ argv: ['x'], spawn, maxBytes: 4 })
  assert.equal(result.stdout, 'abcd')
  assert.equal(result.truncated, true)
})

test('runCommand: the budget is measured in UTF-8 bytes, not characters', async () => {
  // "汉字" is 2 characters but 6 UTF-8 bytes; a 3-byte budget must cut at "汉".
  const spawn = fakeSpawn({ stdout: '汉字' })
  const result = await runCommand({ argv: ['x'], spawn, maxBytes: 3 })
  assert.equal(result.stdout, '汉')
  assert.equal(result.truncated, true)
})

test('runCommand: stdout and stderr have independent budgets', async () => {
  const spawn = fakeSpawn({ stdout: 'abcd', stderr: 'wxyz' })
  const result = await runCommand({ argv: ['x'], spawn, maxBytes: 4 })
  assert.equal(result.stdout, 'abcd')
  assert.equal(result.stderr, 'wxyz')
  assert.equal(result.truncated, false)
})

test('runCommand: a spawn that throws rejects with SANDBOX_EXEC_FAILED', async () => {
  const spawn = () => {
    throw new Error('ENOENT')
  }
  await assert.rejects(runCommand({ argv: ['x'], spawn }), (error) => error.code === 'SANDBOX_EXEC_FAILED')
})

test('runCommand: a child error event rejects', async () => {
  const spawn = fakeSpawn({ error: new Error('boom') })
  await assert.rejects(runCommand({ argv: ['x'], spawn }), (error) => error.code === 'SANDBOX_EXEC_FAILED')
})

test('runCommand: requires a spawn function', async () => {
  await assert.rejects(runCommand({ argv: ['x'] }), (error) => error.code === 'SANDBOX_EXEC_FAILED')
})
