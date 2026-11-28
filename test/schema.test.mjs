import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../src/index.js'

/**
 * The dsh schema subset is deliberately narrow (see `@deepseek-ai/dsh-tools`
 * src/json-schema.ts): a single `type` string, `oneOf` with at least two
 * members, `oneOf` never beside `type`, and explicit object nodes must declare
 * `additionalProperties`. A union written as `type: ['integer','null']` is
 * rejected at runtime — this test exists so that mistake cannot come back.
 */

const TYPES = new Set(['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'])
const ALLOWED = new Set(['type', 'oneOf', 'properties', 'required', 'additionalProperties', 'items', 'enum', 'const', '$comment', 'title', 'description'])

function check(node, path, problems) {
  if (node === null || typeof node !== 'object') {
    problems.push(`${path}: not a schema object`)
    return
  }
  for (const key of Object.keys(node)) {
    if (!ALLOWED.has(key)) problems.push(`${path}: unsupported keyword "${key}"`)
  }
  const hasType = Object.hasOwn(node, 'type')
  const hasOneOf = Object.hasOwn(node, 'oneOf')

  if (hasType && hasOneOf) problems.push(`${path}: cannot declare both type and oneOf`)

  if (hasType) {
    if (Array.isArray(node.type)) problems.push(`${path}: type must be a single string, not an array`)
    else if (!TYPES.has(node.type)) problems.push(`${path}: unknown type "${node.type}"`)
  }

  if (hasOneOf) {
    if (!Array.isArray(node.oneOf) || node.oneOf.length < 2) problems.push(`${path}: oneOf needs at least two members`)
    else node.oneOf.forEach((member, index) => check(member, `${path}.oneOf[${index}]`, problems))
  }

  if (node.type === 'object') {
    if (typeof node.additionalProperties !== 'boolean') problems.push(`${path}: object nodes must declare additionalProperties`)
  }

  if (node.properties) {
    for (const [key, value] of Object.entries(node.properties)) check(value, `${path}.properties.${key}`, problems)
  }
  if (node.items) check(node.items, `${path}.items`, problems)
}

function collectTools() {
  const registered = []
  const ctx = {
    tools: { register: (definition) => registered.push(definition) },
    commands: { register: () => {} },
    sessionProjections: { register: () => ({}) },
    systemPrompt: { context: () => {} },
  }
  apply(ctx, { strategy: 'fixed', backend: 'local', backends: [{ id: 'local' }] })
  return registered
}

test('schemas: every tool parameter and output schema is inside the dsh subset', () => {
  const problems = []
  for (const tool of collectTools()) {
    check(tool.parameters, `${tool.name}.parameters`, problems)
    check(tool.output.schema, `${tool.name}.output`, problems)
  }
  assert.deepEqual(problems, [])
})

test('schemas: nullable values use oneOf, not a type array', () => {
  const tools = collectTools()
  const exec = tools.find((tool) => tool.name === 'sandbox_exec')
  assert.ok(exec.output.schema.properties.exitCode.oneOf, 'exitCode should be oneOf')
  const status = tools.find((tool) => tool.name === 'sandbox_status')
  assert.ok(status.output.schema.properties.activeBackend.oneOf, 'activeBackend should be oneOf')
})
