import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isUnder, resolveMode } from '../src/resolve.js'

test('isUnder: matches the root itself', () => {
  assert.equal(isUnder('D:\\dsh\\work', 'D:\\dsh\\work'), true)
})

test('isUnder: matches a child path', () => {
  assert.equal(isUnder('D:\\dsh\\work\\proj\\a', 'D:\\dsh\\work'), true)
})

test('isUnder: rejects a sibling with a common prefix (no separator)', () => {
  assert.equal(isUnder('D:\\dsh\\workaround', 'D:\\dsh\\work'), false)
})

test('isUnder: case and separator insensitive', () => {
  assert.equal(isUnder('d:/DSH/Work/Proj', 'D:\\dsh\\work'), true)
})

test('isUnder: rejects empty inputs', () => {
  assert.equal(isUnder('', 'D:\\dsh\\work'), false)
  assert.equal(isUnder('D:\\dsh\\work', ''), false)
})

test('resolveMode: explicit on wins', () => {
  const result = resolveMode({ sessionMode: 'on', cwd: 'C:\\elsewhere', workRoot: 'D:\\dsh\\work' })
  assert.deepEqual(result, { mode: 'on', source: 'session', effective: true })
})

test('resolveMode: explicit off suppresses the path rule', () => {
  const result = resolveMode({ sessionMode: 'off', cwd: 'D:\\dsh\\work\\x', workRoot: 'D:\\dsh\\work' })
  assert.equal(result.mode, 'off')
  assert.equal(result.source, 'session')
  assert.equal(result.suppressed, 'path')
})

test('resolveMode: auto inside the work root enables via path', () => {
  const result = resolveMode({ sessionMode: 'auto', cwd: 'D:\\dsh\\work\\x', workRoot: 'D:\\dsh\\work' })
  assert.deepEqual(result, { mode: 'on', source: 'path', effective: true })
})

test('resolveMode: auto outside the work root stays off by default', () => {
  const result = resolveMode({ sessionMode: null, cwd: 'D:\\dsh', workRoot: 'D:\\dsh\\work' })
  assert.deepEqual(result, { mode: 'off', source: 'default', effective: false })
})

test('resolveMode: deployment default on enables without a path match', () => {
  const result = resolveMode({ sessionMode: null, cwd: 'C:\\any', workRoot: 'D:\\dsh\\work', defaultMode: 'on' })
  assert.equal(result.mode, 'on')
  assert.equal(result.source, 'default')
})
