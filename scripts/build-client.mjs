#!/usr/bin/env node
/**
 * Build the browser half into `dist/client.js`.
 *
 * React is bundled rather than externalised: the host renders client components
 * from the bundle's own React instance (the same approach other client plugins
 * in this ecosystem use).
 *
 * Resolution order for the bundler:
 *   1. `esbuild` as a local/dev dependency (the normal case: `npm i`)
 *   2. `ESBUILD_BIN` — an explicit binary path
 *   3. a sibling installation already on this machine (never installed by us)
 * Resolution for `react` uses the profile's node_modules through NODE_PATH, so
 * the repository needs no runtime dependencies of its own.
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(new URL('..', import.meta.url)))
const entry = join(root, 'client', 'index.jsx')
const outfile = join(root, 'dist', 'client.js')

const profileModules =
  process.env.DSH_PROFILE_MODULES ||
  join(process.env.USERPROFILE || process.env.HOME || '', '.dsh', 'profiles', 'desktop', 'node_modules')

const args = [
  entry,
  '--bundle',
  '--format=esm',
  '--platform=browser',
  '--target=es2020',
  '--jsx=automatic',
  '--minify',
  '--legal-comments=none',
  `--outfile=${outfile}`,
  '--log-level=warning',
]

/** @type {string|null} */
function findBinary() {
  if (process.env.ESBUILD_BIN && existsSync(process.env.ESBUILD_BIN)) return process.env.ESBUILD_BIN
  const local = join(root, 'node_modules', '@esbuild', 'win32-x64', 'esbuild.exe')
  if (existsSync(local)) return local
  const fromRuntime = join(
    'D:\\dsh\\drawai-video-runtime',
    'v1-win32-x64-node24-1bd4fc352323',
    'node_modules',
    '@esbuild',
    'win32-x64',
    'esbuild.exe',
  )
  if (existsSync(fromRuntime)) return fromRuntime
  return null
}

async function buildWithModule() {
  const { build } = await import('esbuild')
  const result = await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2020',
    jsx: 'automatic',
    minify: true,
    legalComments: 'none',
    metafile: true,
    nodePaths: [profileModules],
  })
  const bytes = Object.values(result.metafile.outputs)[0]?.bytes ?? 0
  return bytes
}

function buildWithBinary(binary) {
  const result = spawnSync(binary, args, {
    stdio: 'inherit',
    env: { ...process.env, NODE_PATH: profileModules },
  })
  if (result.status !== 0) throw new Error(`esbuild exited with ${result.status}`)
  return existsSync(outfile) ? 1 : 0
}

let bytes = 0
try {
  bytes = await buildWithModule()
} catch (error) {
  const binary = findBinary()
  const ifPossible = process.argv.includes('--if-possible')
  if (!binary) {
    // `prepack` runs during `npm publish` and `npm pack`. Failing there would
    // block a release just because a devDependency is missing, so callers that
    // pass --if-possible fall back to the committed bundle.
    if (ifPossible && existsSync(outfile)) {
      console.warn('no bundler available; using the committed dist/client.js')
    } else {
      console.error('no bundler available: run `npm i` (esbuild is a devDependency) or set ESBUILD_BIN')
      console.error(error instanceof Error ? error.message : String(error))
      process.exit(1)
    }
  } else {
    console.log(`using existing binary: ${binary}`)
    buildWithBinary(binary)
  }
}

import { statSync } from 'node:fs'
const size = statSync(outfile).size
console.log(`dist/client.js  ${(size / 1024).toFixed(1)} KB`)
