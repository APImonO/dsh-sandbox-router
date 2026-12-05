#!/usr/bin/env node
/**
 * Build the browser half into `dist/client.js`.
 *
 * The host loads `./client` as an ES module and renders the component with the
 * bundle's own React, which is why React is bundled rather than externalised
 * (same approach as other client plugins in this ecosystem).
 */
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = join(fileURLToPath(new URL('..', import.meta.url)))

const result = await build({
  entryPoints: [join(root, 'client', 'index.jsx')],
  outfile: join(root, 'dist', 'client.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2020',
  jsx: 'automatic',
  minify: true,
  legalComments: 'none',
  metafile: true,
})

const bytes = Object.values(result.metafile.outputs)[0]?.bytes ?? 0
console.log(`dist/client.js  ${(bytes / 1024).toFixed(1)} KB`)
