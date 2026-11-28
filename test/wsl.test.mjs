import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildArgv, parseDistroList, pickDistro, toWslPath } from '../src/wsl.js'

test('toWslPath: maps a drive path', () => {
  assert.equal(toWslPath('D:\\dsh\\work\\x'), '/mnt/d/dsh/work/x')
})

test('toWslPath: keeps spaces and non-ascii', () => {
  assert.equal(toWslPath('D:\\我的 项目\\a.ts'), '/mnt/d/我的 项目/a.ts')
})

test('toWslPath: handles a bare drive letter', () => {
  assert.equal(toWslPath('C:'), '/mnt/c')
  assert.equal(toWslPath('C:\\'), '/mnt/c')
})

test('toWslPath: accepts forward slashes', () => {
  assert.equal(toWslPath('D:/dsh/work'), '/mnt/d/dsh/work')
})

test('toWslPath: rejects UNC and relative paths', () => {
  assert.throws(() => toWslPath('\\\\server\\share\\x'), /UNC/)
  assert.throws(() => toWslPath('relative\\path'), /not an absolute Windows path/)
  assert.throws(() => toWslPath(''), /path required/)
})

test('buildArgv: assembles distro, cwd and a single command element', () => {
  const argv = buildArgv({ distro: 'Ubuntu-24.04', command: 'uname -a', cwd: 'D:\\dsh\\work' })
  assert.deepEqual(argv, ['-d', 'Ubuntu-24.04', '--cd', '/mnt/d/dsh/work', '--', 'bash', '-lc', 'uname -a'])
})

test('buildArgv: omits --cd when no cwd is given', () => {
  const argv = buildArgv({ distro: 'Ubuntu-24.04', command: 'echo hi' })
  assert.deepEqual(argv, ['-d', 'Ubuntu-24.04', '--', 'bash', '-lc', 'echo hi'])
})

test('buildArgv: validates inputs', () => {
  assert.throws(() => buildArgv({ command: 'x' }), /distro required/)
  assert.throws(() => buildArgv({ distro: 'U' }), /command required/)
})

test('parseDistroList: strips BOM, CRLF and NUL padding', () => {
  const raw = '\uFEFFUbuntu-24.04\r\nDebian\u0000\r\n\r\n'
  assert.deepEqual(parseDistroList(raw), ['Ubuntu-24.04', 'Debian'])
})

test('pickDistro: prefers the configured distro', () => {
  assert.equal(pickDistro('Debian', ['Ubuntu-24.04', 'Debian']), 'Debian')
})

test('pickDistro: auto-selects the only distro', () => {
  assert.equal(pickDistro(null, ['Ubuntu-24.04']), 'Ubuntu-24.04')
})

test('pickDistro: refuses to guess between several distros', () => {
  assert.throws(() => pickDistro(null, ['A', 'B']), (error) => error.code === 'WSL_DISTRO_AMBIGUOUS')
})

test('pickDistro: reports a missing distro list', () => {
  assert.throws(() => pickDistro(null, []), (error) => error.code === 'WSL_NO_DISTRO')
})

test('pickDistro: reports an unknown configured distro', () => {
  assert.throws(() => pickDistro('Fedora', ['Ubuntu-24.04']), (error) => error.code === 'WSL_DISTRO_NOT_FOUND')
})
