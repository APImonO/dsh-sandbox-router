import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../src/index.js'
import { PROJECTION_KEY } from '../src/projection.js'
import { fakeSession } from './helpers.mjs'

/** Minimal ctx double that records everything the plugin registers. */
function fakeCtx() {
  const registered = { tools: [], commands: [], projections: [], prompts: [] }
  const ctx = {
    tools: {
      register(definition, options) {
        registered.tools.push({ definition, options })
      },
    },
    commands: {
      register(definition) {
        registered.commands.push(definition)
      },
    },
    sessionProjections: {
      register(definition) {
        registered.projections.push(definition)
        return {}
      },
    },
    systemPrompt: {
      context(fragment) {
        registered.prompts.push(fragment)
      },
    },
  }
  return { ctx, registered }
}

const baseConfig = {
  strategy: 'fixed',
  backend: 'local',
  backends: [{ id: 'local' }],
  workRoot: 'D:\\dsh\\work',
  defaultMode: 'auto',
}

test('apply: registers three tools', () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  assert.deepEqual(
    registered.tools.map((entry) => entry.definition.name).sort(),
    ['sandbox_exec', 'sandbox_mode', 'sandbox_status'],
  )
})

test('apply: only sandbox_exec is conditional', () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  const conditional = registered.tools.filter((entry) => entry.options?.when)
  assert.equal(conditional.length, 1)
  assert.equal(conditional[0].definition.name, 'sandbox_exec')
})

test('apply: registers the /sandbox command, projection and prompt fragment', () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  assert.equal(registered.commands.length, 1)
  assert.equal(registered.commands[0].name, 'sandbox')
  assert.equal(registered.projections.length, 1)
  assert.equal(registered.projections[0].key, PROJECTION_KEY)
  assert.equal(registered.prompts.length, 1)
})

test('when: off outside the work root', () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  const when = registered.tools.find((entry) => entry.definition.name === 'sandbox_exec').options.when
  const session = fakeSession({ cwd: 'D:\\dsh\\other' })
  assert.equal(when({ agent: { session } }), false)
})

test('when: on inside the work root', () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  const when = registered.tools.find((entry) => entry.definition.name === 'sandbox_exec').options.when
  const session = fakeSession({ cwd: 'D:\\dsh\\work\\proj' })
  assert.equal(when({ agent: { session } }), true)
})

test('sandbox_mode: explicit off suppresses the path rule', async () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  const session = fakeSession({ cwd: 'D:\\dsh\\work\\proj' })
  const tool = registered.tools.find((entry) => entry.definition.name === 'sandbox_mode').definition
  const result = await tool.execute({ mode: 'off' }, { agent: { session } })
  assert.deepEqual(result, { mode: 'off', source: 'session', effective: false })
  assert.deepEqual(session.events[0], { type: 'sandbox-env/mode', data: { mode: 'off' } })
  const when = registered.tools.find((entry) => entry.definition.name === 'sandbox_exec').options.when
  assert.equal(when({ agent: { session } }), false)
})

test('sandbox_mode: explicit on wins outside the work root', async () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  const session = fakeSession({ cwd: 'C:\\elsewhere' })
  const tool = registered.tools.find((entry) => entry.definition.name === 'sandbox_mode').definition
  const result = await tool.execute({ mode: 'on' }, { agent: { session } })
  assert.deepEqual(result, { mode: 'on', source: 'session', effective: true })
})

test('command: bare /sandbox reports state, args switch it', async () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  const handler = registered.commands[0].handler
  const session = fakeSession({ cwd: 'C:\\elsewhere' })
  assert.match(await handler({ agent: { session }, rawInput: '' }), /Sandbox: off/)
  assert.match(await handler({ agent: { session }, rawInput: 'on' }), /Sandbox: on/)
  assert.match(await handler({ agent: { session }, rawInput: 'nonsense' }), /Usage/)
})

test('prompt: reports the session mode, not the deployment default', () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  const fragment = registered.prompts[0]
  const session = fakeSession({ cwd: 'C:\\elsewhere' })
  assert.match(fragment.text({ agent: { session } }), /Sandbox: off/)

  const tool = registered.tools.find((entry) => entry.definition.name === 'sandbox_mode').definition
  return tool.execute({ mode: 'on' }, { agent: { session } }).then(() => {
    const text = fragment.text({ agent: { session } })
    assert.match(text, /Sandbox: on/)
    assert.match(text, /isolation=process/) // first configured backend is `local` in baseConfig
  })
})

test('prompt: empty string when there is no session', () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  assert.equal(registered.prompts[0].text({}), '')
})
