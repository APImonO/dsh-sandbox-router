#!/usr/bin/env node
/**
 * Push the working tree to GitHub through the REST API, including deletions.
 *
 * Why this exists: some networks cannot use `git push` over HTTPS (github.com:443
 * blocked, TLS handshakes reset) while `gh` and api.github.com keep working.
 * GitHub's Git Data API can create the same commit over HTTPS to api.github.com.
 *
 * Two details that matter:
 *   - JSON is produced here, not by PowerShell 5.1, which escapes every non-ASCII
 *     character as \uXXXX and inflates the request body ~5x.
 *   - Binary files go through a base64 blob; raw bytes in a tree entry's `content`
 *     field make GitHub reject the whole request with 404.
 *   - Paths present remotely but absent locally are removed with `sha: null`, so
 *     renamed/deleted docs actually disappear instead of lingering.
 *
 * Requires an authenticated `gh`.
 * Usage:
 *   node tools/push-via-api.mjs --repo owner/name [--branch main] [--message "msg"] [--exclude "docs/*.png"]
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const getArg = (name, fallback = null) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}
const getList = (name) =>
  args.reduce((acc, value, index) => (args[index - 1] === `--${name}` ? [...acc, value] : acc), [])

const repo = getArg('repo')
const branch = getArg('branch', 'main')
const message = getArg('message', 'chore: update from working tree')
const excludes = getList('exclude')
const root = join(fileURLToPath(new URL('..', import.meta.url)))

if (!repo) {
  console.error('usage: node tools/push-via-api.mjs --repo owner/name [--branch main] [--message "msg"] [--exclude glob]')
  process.exit(2)
}

const work = join(tmpdir(), `dsh-push-${process.pid}-${Date.now()}`)
mkdirSync(work, { recursive: true })
let callIndex = 0

function globToRegExp(glob) {
  return new RegExp('^' + glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$')
}
const excludePatterns = excludes.map(globToRegExp)

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const rel = relative(root, full).split(sep).join('/')
    if (rel === '.git' || rel.startsWith('.git/')) continue
    if (rel === 'node_modules' || rel.startsWith('node_modules/') || rel.includes('/node_modules/')) continue
    if (entry.endsWith('.tgz')) continue
    if (statSync(full).isDirectory()) walk(full, acc)
    else acc.push({ rel, full })
  }
  return acc
}

function ghOnce(method, path, body) {
  callIndex += 1
  const out = join(work, `out-${callIndex}.json`)
  const err = `${out}.err`
  let command = `gh api --method ${method} ${path}`
  if (body !== undefined) {
    const bodyFile = join(work, `body-${callIndex}.json`)
    writeFileSync(bodyFile, JSON.stringify(body), 'utf8')
    command += ` --input "${bodyFile}"`
  }
  const result = spawnSync(`${command} > "${out}" 2>"${err}"`, { shell: true, stdio: 'ignore' })
  const text = existsSync(out) ? readFileSync(out, 'utf8') : ''
  if (!text.trim()) {
    const detail = existsSync(err) ? readFileSync(err, 'utf8') : `exit ${result.status}`
    throw new Error(`empty response for ${method} ${path} :: ${detail.slice(0, 300)}`)
  }
  const parsed = JSON.parse(text)
  if (parsed && parsed.message && !parsed.sha && !parsed.tree) {
    throw new Error(`${method} ${path} -> ${parsed.message} :: ${JSON.stringify(parsed.errors ?? null).slice(0, 400)}`)
  }
  return parsed
}

async function gh(method, path, body) {
  let lastError
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      return ghOnce(method, path, body)
    } catch (error) {
      lastError = error
      await new Promise((resolve) => setTimeout(resolve, 1200 * attempt))
    }
  }
  throw lastError
}

try {
  const allLocal = walk(root)
  const files = allLocal.filter((file) => !excludePatterns.some((pattern) => pattern.test(file.rel)))
  console.log(`files: ${files.length} (local: ${allLocal.length})`)

  const ref = await gh('GET', `/repos/${repo}/git/ref/heads/${branch}`)
  const parent = ref.object.sha
  const parentInfo = await gh('GET', `/repos/${repo}/git/commits/${parent}`)
  console.log(`parent: ${parent.slice(0, 8)}`)

  const entries = []
  let binaries = 0
  for (const file of files) {
    const buffer = readFileSync(file.full)
    if (buffer.includes(0)) {
      const blob = await gh('POST', `/repos/${repo}/git/blobs`, {
        content: buffer.toString('base64'),
        encoding: 'base64',
      })
      entries.push({ path: file.rel, mode: '100644', type: 'blob', sha: blob.sha })
      binaries += 1
    } else {
      entries.push({ path: file.rel, mode: '100644', type: 'blob', content: buffer.toString('utf8') })
    }
  }
  console.log(`binaries: ${binaries}`)

  // 远端有、本地没有 → 删除（sha: null）。用 allLocal 判断，避免把 --exclude 掉的文件误删。
  const localSet = new Set(allLocal.map((file) => file.rel))
  const remoteTree = await gh('GET', `/repos/${repo}/git/trees/${parentInfo.tree.sha}?recursive=1`)
  const removals = (remoteTree.tree || [])
    .filter((node) => node.type === 'blob' && !localSet.has(node.path))
    .map((node) => ({ path: node.path, mode: '100644', type: 'blob', sha: null }))
  if (removals.length) console.log(`removals: ${removals.map((node) => node.path).join(', ')}`)

  const treeBody = { base_tree: parentInfo.tree.sha, tree: entries.concat(removals) }
  console.log(`tree body: ${Math.round(JSON.stringify(treeBody).length / 1024)} KB`)
  const tree = await gh('POST', `/repos/${repo}/git/trees`, treeBody)
  console.log(`tree: ${tree.sha.slice(0, 8)}`)

  const commit = await gh('POST', `/repos/${repo}/git/commits`, { message, tree: tree.sha, parents: [parent] })
  console.log(`commit: ${commit.sha.slice(0, 8)}`)

  const updated = await gh('PATCH', `/repos/${repo}/git/refs/heads/${branch}`, { sha: commit.sha, force: false })
  console.log(`pushed -> ${updated.object.sha.slice(0, 8)}`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
