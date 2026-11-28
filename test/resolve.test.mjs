import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isUnder, resolveMode } from '../src/resolve.js'

test('isUnder: matches the root itself', () => {
  assert.equal(isUnder('D:\\work', 'D:\\work'), true)
})

test('isUnder: matches a child path', () => {
  assert.equal(isUnder('D:\\work\\proj\\a', 'D:\\work'), true)
})

test('isUnder: rejects a sibling with a common prefix (no separator)', () => {
  assert.equal(isUnder('D:\\workaround', 'D:\\work'), false)
})

test('isUnder: case and separator insensitive', () => {
  assert.equal(isUnder('d:/DSH/Work/Proj', 'D:\\work'), true)
})

test('isUnder: rejects empty inputs', () => {
  assert.equal(isUnder('', 'D:\\work'), false)
  assert.equal(isUnder('D:\\work', ''), false)
})

test('resolveMode: explicit on wins', () => {
  const result = resolveMode({ sessionMode: 'on', cwd: 'C:\\elsewhere', workRoot: 'D:\\work' })
  assert.deepEqual(result, { mode: 'on', source: 'session', effective: true })
})

test('resolveMode: explicit off suppresses the path rule', () => {
  const result = resolveMode({ sessionMode: 'off', cwd: 'D:\\work\\x', workRoot: 'D:\\work' })
  assert.equal(result.mode, 'off')
  assert.equal(result.source, 'session')
  assert.equal(result.suppressed, 'path')
})

test('resolveMode: auto inside the work root enables via path', () => {
  const result = resolveMode({ sessionMode: 'auto', cwd: 'D:\\work\\x', workRoot: 'D:\\work' })
  assert.deepEqual(result, { mode: 'on', source: 'path', effective: true })
})

test('resolveMode: auto outside the work root stays off by default', () => {
  const result = resolveMode({ sessionMode: null, cwd: 'D:\\dsh', workRoot: 'D:\\work' })
  assert.deepEqual(result, { mode: 'off', source: 'default', effective: false })
})

test('resolveMode: deployment default on enables without a path match', () => {
  const result = resolveMode({ sessionMode: null, cwd: 'C:\\any', workRoot: 'D:\\work', defaultMode: 'on' })
  assert.equal(result.mode, 'on')
  assert.equal(result.source, 'default')
})
