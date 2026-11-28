/**
 * Plugin entry point.
 *
 * Registers three tools, one slash command, one session projection and one
 * system-prompt fragment. Nothing here touches the host shell directly: every
 * command goes through the selected backend.
 */
import { resolveMode } from './resolve.js'
import { validateConfig, probeAll, selectBackend } from './router.js'
import { normalizeConfig } from './config.js'
import { createLocalBackend } from './backends/local.js'
import { createWslBackend } from './backends/wsl.js'
import { createDockerBackend } from './backends/docker.js'
import { createSshBackend } from './backends/ssh.js'
import { modeOf, setMode, persistence } from './state.js'
import { describeSandbox } from './prompt.js'

export const name = 'sandbox-router'
export const inject = ['tools', 'commands', 'systemPrompt']

const FACTORIES = {
  local: createLocalBackend,
  wsl: createWslBackend,
  docker: createDockerBackend,
  ssh: createSshBackend,
}

const PROBE_TTL_MS = 30000

/**
 * @param {string} text
 * @returns {{type:'text', text:string}[]}
 */
function text(text) {
  return [{ type: 'text', text }]
}

/**
 * Argument validation for `sandbox_exec`.
 *
 * The host validates *output* schemas but not *input* arguments
 * (`contracts.ts`: "tools validate their own schema"), so this is the only gate.
 *
 * @param {{command?:unknown, cwd?:unknown, timeoutMs?:unknown}} args
 */
function assertExecArgs(args) {
  if (!args || typeof args !== 'object') throw new Error('arguments must be an object')
  if (typeof args.command !== 'string' || args.command.trim() === '') {
    throw new Error('command must be a non-empty string')
  }
  if (args.cwd !== undefined && typeof args.cwd !== 'string') {
    throw new Error('cwd must be a string when provided')
  }
  if (args.timeoutMs !== undefined) {
    if (!Number.isInteger(args.timeoutMs) || args.timeoutMs < 1000 || args.timeoutMs > 3600000) {
      throw new Error(`timeoutMs must be an integer between 1000 and 3600000 (got ${String(args.timeoutMs)})`)
    }
  }
}

/**
 * @param {object} ctx
 * @param {object} [config]
 */
export function apply(ctx, config = {}) {
  if (!ctx?.tools || typeof ctx.tools.register !== 'function') {
    throw new Error('sandbox-router requires ctx.tools.register')
  }

  const normalized = normalizeConfig(config)
  const cfg = normalized.flat
  const settings = {
    workRoot: cfg.workRoot,
    defaultMode: cfg.defaultMode,
    timeoutMs: cfg.timeoutMs,
    maxBytes: cfg.maxBytes,
  }

  const backends = cfg.backends.map((entry) => {
    const factory = FACTORIES[entry.id]
    if (!factory) throw new Error(`unknown backend: ${entry.id} (known: ${Object.keys(FACTORIES).join(', ')})`)
    const { id, ...options } = entry
    return factory({ ...options, timeoutMs: settings.timeoutMs, maxBytes: settings.maxBytes })
  })

  /** @type {{at:number, value:Awaited<ReturnType<typeof probeAll>>|null}} */
  let probeCache = { at: 0, value: null }

  /** @param {AbortSignal} [signal] */
  async function getProbes(signal) {
    const now = Date.now()
    if (probeCache.value && now - probeCache.at < PROBE_TTL_MS) return probeCache.value
    const value = await probeAll(backends, { signal })
    probeCache = { at: now, value }
    return value
  }

  /** @param {AbortSignal} [signal] */
  async function pickBackend(signal) {
    const probes = await getProbes(signal)
    const selection = selectBackend(probes, cfg)
    if (!selection.ok) {
      const error = new Error(selection.detail)
      error.code = selection.code
      throw error
    }
    const backend = backends.find((candidate) => candidate.id === selection.id)
    const probe = probes.find((candidate) => candidate.id === selection.id)
    return { backend, probe, probes }
  }

  /** @param {object} session */
  function currentResolution(session) {
    return resolveMode({
      sessionMode: modeOf(session),
      cwd: session?.header?.cwd ?? '',
      workRoot: settings.workRoot,
      defaultMode: settings.defaultMode,
    })
  }

  ctx.tools.register(
    {
      name: 'sandbox_exec',
      description:
        'Run a shell command inside the isolated sandbox environment (WSL2 / Docker / SSH, chosen by config). ' +
        'Use it for installs, builds and untrusted code. Host Windows commands still use pwsh.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Command to run (bash -lc inside the backend).' },
          cwd: { type: 'string', description: 'Working directory as a Windows path, e.g. D:\\\\dsh\\\\work' },
          timeoutMs: { type: 'number', description: 'Timeout in milliseconds (capped by config).' },
        },
        required: ['command'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            exitCode: { oneOf: [{ type: 'integer' }, { type: 'null' }] },
            stdout: { type: 'string' },
            stderr: { type: 'string' },
            truncated: { type: 'boolean' },
            durationMs: { type: 'number' },
            backendId: { type: 'string' },
            isolation: { type: 'string' },
          },
          required: ['exitCode', 'stdout', 'stderr', 'truncated', 'durationMs', 'backendId', 'isolation'],
          additionalProperties: false,
        },
        render: (_args, value) => {
          const status = value.exitCode === null ? 'no exit code (timeout or abort)' : `exit code ${value.exitCode}`
          const truncated = value.truncated ? '\n(output truncated)' : ''
          return text(`${value.stdout}${value.stderr ? `\n[stderr]\n${value.stderr}` : ''}\n[${value.backendId}/${value.isolation}] ${status} · ${value.durationMs}ms${truncated}`)
        },
      },
      timeoutMs: settings.timeoutMs + 15000,
      async execute(args, exec) {
        // dsh does not validate tool arguments for us (`tools validate their own
        // schema`), so an unvalidated negative timeout would silently disable the
        // inner deadline. Validate before touching a backend.
        assertExecArgs(args)
        const picked = await pickBackend(exec?.signal)
        const cwd = typeof args.cwd === 'string' && args.cwd ? args.cwd : settings.workRoot || undefined
        const result = await picked.backend.run({
          command: args.command,
          cwd,
          timeoutMs: Math.min(Number(args.timeoutMs) || settings.timeoutMs, settings.timeoutMs),
          signal: exec?.signal,
        })
        return {
          exitCode: result.exitCode,
          stdout: result.stdout,
          stderr: result.stderr,
          truncated: result.truncated,
          durationMs: result.durationMs,
          backendId: result.backendId,
          isolation: picked.backend.capabilities?.isolation ?? 'unknown',
        }
      },
    },
    {
      when: ({ agent }) => {
        try {
          return currentResolution(agent?.session).mode === 'on'
        } catch {
          return false
        }
      },
    },
  )

  ctx.tools.register({
    name: 'sandbox_mode',
    description:
      'Turn this session\'s sandbox environment on, off or auto. ' +
      'When sandbox_exec is missing from your tool list but the user wants Linux, call sandbox_status first.',
    parameters: {
      type: 'object',
      properties: { mode: { type: 'string', enum: ['on', 'off', 'auto'] } },
      required: ['mode'],
      additionalProperties: false,
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          mode: { type: 'string' },
          source: { type: 'string' },
          effective: { type: 'boolean' },
          persisted: { type: 'boolean' },
        },
        required: ['mode', 'source', 'effective', 'persisted'],
        additionalProperties: false,
      },
      render: (_args, value) =>
        text(
          value.effective
            ? `Sandbox environment: ${value.mode} (source: ${value.source}). sandbox_exec is available.`
            : `Sandbox environment: ${value.mode} (source: ${value.source}). Commands run on the host.`,
        ),
    },
    async execute(args, exec) {
      const session = exec?.agent?.session
      const status = setMode(session, args.mode)
      const resolved = currentResolution(session)
      return { mode: resolved.mode, source: resolved.source, effective: resolved.effective, persisted: status.persisted }
    },
  })

  ctx.tools.register({
    name: 'sandbox_status',
    description:
      'Report the sandbox environment state, the active backend and its real isolation level. ' +
      'Call this when sandbox_exec is not in the tool list but the user asks for Linux commands.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output: {
      schema: {
        type: 'object',
        properties: {
          mode: { type: 'string' },
          source: { type: 'string' },
          effective: { type: 'boolean' },
          strategy: { type: 'string' },
          persistence: { type: 'string' },
          activeBackend: { oneOf: [{ type: 'string' }, { type: 'null' }] },
          capacity: { oneOf: [{ type: 'string' }, { type: 'null' }] },
          failed: { type: 'string' },
        },
        required: ['mode', 'source', 'effective', 'strategy', 'persistence', 'activeBackend', 'capacity', 'failed'],
        additionalProperties: false,
      },
      render: (_args, value) =>
        text(
          [
            `Sandbox: ${value.mode} (source: ${value.source})`,
            `Backend: ${value.activeBackend ?? 'none'} (strategy: ${value.strategy})`,
            value.capacity ? `Isolation: ${value.capacity}` : 'Isolation: unavailable',
            `Persistence: ${value.persistence}`,
            value.failed ? `Problems: ${value.failed}` : 'Problems: none',
          ].join('\n'),
        ),
    },
    async execute(_args, exec) {
      const resolved = currentResolution(exec?.agent?.session)
      let probes = []
      try {
        probes = await getProbes(exec?.signal)
      } catch {
        probes = []
      }
      const selection = selectBackend(probes, cfg)
      const backend = selection.ok ? backends.find((entry) => entry.id === selection.id) : null
      const caps = backend?.capabilities
      return {
        mode: resolved.mode,
        source: resolved.source,
        effective: resolved.effective,
        strategy: cfg.strategy,
        persistence: persistence(),
        activeBackend: selection.ok ? selection.id : null,
        capacity: caps ? `${caps.isolation}/${caps.filesystem}` : null,
        failed: selection.ok ? '' : selection.detail,
      }
    },
  })

  if (ctx.commands && typeof ctx.commands.register === 'function') {
    ctx.commands.register({
      name: 'sandbox',
      description: 'Switch the sandbox environment for this session (on/off/auto)',
      input: { hint: 'on | off | auto' },
      // dsh validates handler results at the registry boundary: a bare string
      // throws `TypeError: handler must return a CommandResult`.
      handler: async (invocation) => {
        const session = invocation?.agent?.session
        const raw = String(invocation?.rawInput ?? '').trim().toLowerCase()
        if (!raw) {
          const resolved = currentResolution(session)
          return { kind: 'success', text: `Sandbox: ${resolved.mode} (source: ${resolved.source})` }
        }
        if (raw !== 'on' && raw !== 'off' && raw !== 'auto') {
          return { kind: 'error', text: 'Usage: /sandbox on | off | auto' }
        }
        const status = setMode(session, raw)
        const resolved = currentResolution(session)
        const suffix = status.persisted ? '' : ' (in-memory only: session log unavailable)'
        return { kind: 'success', text: `Sandbox: ${resolved.mode} (source: ${resolved.source})${suffix}` }
      },
    })
  }

  if (ctx.systemPrompt && typeof ctx.systemPrompt.context === 'function') {
    const order =
      typeof ctx.systemPrompt.getContextOrder === 'function'
        ? ctx.systemPrompt.getContextOrder('SANDBOX_POLICY')
        : undefined
    ctx.systemPrompt.context({
      name: 'sandbox:env',
      ...(order === undefined ? {} : { order }),
      // The host passes a context; `agent.session` is the only way to state the
      // *session's* mode rather than the deployment default. Without it the model
      // would be told "off" while the session is actually on.
      text: (context) => {
        try {
          const session = context?.agent?.session
          if (!session) return ''
          const resolved = currentResolution(session)
          return describeSandbox({
            mode: resolved.mode,
            source: resolved.source,
            backend: cfg.backends[0]?.id ?? null,
            capabilities: backends[0]?.capabilities ?? {},
            detail: {},
          })
        } catch {
          return ''
        }
      },
    })
  }
}

export default { name, inject, apply }
