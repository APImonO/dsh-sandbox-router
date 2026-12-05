import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../src/index.js'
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
  workRoot: 'D:\\work',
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

test('apply: registers the /sandbox command and prompt fragment (no projection)', () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  assert.equal(registered.commands.length, 1)
  assert.equal(registered.commands[0].name, 'sandbox')
  assert.equal(registered.projections.length, 0)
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
  const session = fakeSession({ cwd: 'D:\\work\\proj' })
  assert.equal(when({ agent: { session } }), true)
})

test('sandbox_mode: explicit off suppresses the path rule', async () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  const session = fakeSession({ id: 'mode-off', cwd: 'D:\\work\\proj' })
  const tool = registered.tools.find((entry) => entry.definition.name === 'sandbox_mode').definition
  const result = await tool.execute({ mode: 'off' }, { agent: { session } })
  assert.equal(result.mode, 'off')
  assert.equal(result.source, 'session')
  assert.equal(result.effective, false)
  // The old implementation appended a bespoke sandbox-env/mode event, which the
  // host's read path rejects; nothing may be appended through that path now.
  assert.equal(session.events.length, 0)
  const when = registered.tools.find((entry) => entry.definition.name === 'sandbox_exec').options.when
  assert.equal(when({ agent: { session } }), false)
})

test('sandbox_mode: explicit on wins outside the work root', async () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  const session = fakeSession({ id: 'mode-on', cwd: 'C:\\elsewhere' })
  const tool = registered.tools.find((entry) => entry.definition.name === 'sandbox_mode').definition
  const result = await tool.execute({ mode: 'on' }, { agent: { session } })
  assert.equal(result.mode, 'on')
  assert.equal(result.source, 'session')
  assert.equal(result.effective, true)
  assert.equal(result.persisted, false) // no host session package in unit tests
})

test('command: bare /sandbox reports state, args switch it', async () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  const handler = registered.commands[0].handler
  const session = fakeSession({ id: 'cmd-basic', cwd: 'C:\\elsewhere' })
  assert.match((await handler({ agent: { session }, rawInput: '' })).text, /Sandbox: off/)
  assert.match((await handler({ agent: { session }, rawInput: 'on' })).text, /Sandbox: on/)
  assert.match((await handler({ agent: { session }, rawInput: 'nonsense' })).text, /Usage/)
})

test('command: results carry the CommandResult discriminant dsh requires', async () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  const handler = registered.commands[0].handler
  const session = fakeSession({ id: 'cmd-result' })

  const ok = await handler({ agent: { session }, rawInput: 'on' })
  assert.equal(ok.kind, 'success')
  assert.equal(typeof ok.text, 'string')

  const bad = await handler({ agent: { session }, rawInput: 'wat' })
  assert.equal(bad.kind, 'error')
  assert.equal(typeof bad.text, 'string')
})

test('prompt: reports the session mode, not the deployment default', () => {
  const { ctx, registered } = fakeCtx()
  apply(ctx, baseConfig)
  const fragment = registered.prompts[0]
  const session = fakeSession({ id: 'prompt-session', cwd: 'C:\\elsewhere' })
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

// ── /sandbox 命令表面 ────────────────────────────────────────────────────────
// 这些断言锁住的是「界面和命令行共用同一套语义」：胶囊菜单调用的就是这些命令。

const pickCommand = (ctx, config) => {
  const registered = { commands: [] }
  const fakeCtx = {
    tools: { register() {} },
    commands: { register: (definition) => registered.commands.push(definition) },
    systemPrompt: { context() {} },
  }
  apply(fakeCtx, config)
  return registered.commands[0]
}

const twoBackends = { strategy: 'first-ready', backend: null, backends: [{ id: 'wsl' }, { id: 'docker' }], workRoot: 'D:\\work', defaultMode: 'auto' }

test('command: bare invocation shows mode, backend and candidates', async () => {
  const command = pickCommand(null, twoBackends)
  const result = await command.handler({ agent: { session: fakeSession({ id: 'cmd-bare' }) }, rawInput: '' })
  assert.equal(result.kind, 'success')
  assert.match(result.text, /Sandbox: (on|off|auto)/)
  assert.match(result.text, /backend:/)
  assert.match(result.text, /wsl/)
})

test('command: use pins a configured backend for this session', async () => {
  const command = pickCommand(null, twoBackends)
  const session = fakeSession({ id: 'cmd-use' })
  const result = await command.handler({ agent: { session }, rawInput: 'use docker' })
  assert.equal(result.kind, 'success')
  assert.match(result.text, /docker/)

  const status = await command.handler({ agent: { session }, rawInput: '' })
  assert.match(status.text, /backend: docker/)
})

test('command: use rejects an unknown backend without changing state', async () => {
  const command = pickCommand(null, twoBackends)
  const session = fakeSession({ id: 'cmd-use-unknown' })
  const result = await command.handler({ agent: { session }, rawInput: 'use nope' })
  assert.equal(result.kind, 'error')
  assert.match(result.text, /Unknown backend/)
})

test('command: use auto clears the session override', async () => {
  const command = pickCommand(null, twoBackends)
  const session = fakeSession({ id: 'cmd-use-auto' })
  await command.handler({ agent: { session }, rawInput: 'use docker' })
  const cleared = await command.handler({ agent: { session }, rawInput: 'use auto' })
  assert.equal(cleared.kind, 'success')
  const status = await command.handler({ agent: { session }, rawInput: '' })
  assert.match(status.text, /backend: auto/)
})

test('command: backends lists every configured candidate', async () => {
  const command = pickCommand(null, twoBackends)
  const result = await command.handler({ agent: { session: fakeSession({ id: 'cmd-list' }) }, rawInput: 'backends' })
  assert.equal(result.kind, 'success')
  assert.match(result.text, /wsl/)
  assert.match(result.text, /docker/)
})

test('command: unknown input returns usage instead of guessing', async () => {
  const command = pickCommand(null, twoBackends)
  const result = await command.handler({ agent: { session: fakeSession({ id: 'cmd-bad' }) }, rawInput: 'maybe' })
  assert.equal(result.kind, 'error')
  assert.match(result.text, /Usage:/)
})
