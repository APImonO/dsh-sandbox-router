#!/usr/bin/env node
/**
 * Zero-dependency syntax check: `node --check` over every source and test file.
 *
 * This is not a type checker and not a linter in the eslint sense — it catches
 * syntax errors and nothing else. It exists because the project deliberately has
 * no build step, so there is otherwise nothing between "typo" and "CI green".
 */
import { readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(new URL('..', import.meta.url)))
const targets = ['src', 'test', 'scripts', 'tools', 'client']

const files = []
function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) walk(full)
    else if (/\.m?js$/.test(entry)) files.push(full)
  }
}

for (const target of targets) {
  try {
    walk(join(root, target))
  } catch {
    /* a missing optional directory is fine */
  }
}

let failed = 0
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' })
  if (result.status !== 0) {
    failed += 1
    console.error(`syntax error: ${relative(root, file)}`)
  }
}

console.log(`checked ${files.length} files, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)
