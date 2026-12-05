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
import { readState, writeState, persistence, MODES } from './state.js'
import { describeSandbox } from './prompt.js'

export const name = 'sandbox-router'
export const inject = ['tools', 'commands', 'systemPrompt']

/**
 * Settings page schema.
 *
 * dsh auto-generates a form for any plugin that exports a Schemastery `Config`,
 * so the deployment defaults become editable in the GUI instead of only in YAML.
 * `@deepseek-ai/schemastery` is a peer supplied by the host; the dynamic import
 * keeps the plugin loadable (without the settings page) if it is missing.
 */
let Schema = null
try {
  Schema = (await import('@deepseek-ai/schemastery')).default
} catch {
  Schema = null
}

export const Config = Schema
  ? Schema.object({
      strategy: Schema.union(['first-ready', 'fixed']).default('first-ready').description('后端选择策略：按顺序探测可用项，或固定一个'),
      backend: Schema.string().default('').description('strategy=fixed 时使用的后端 id（留空表示不启用 fixed）'),
      backends: Schema.array(
        Schema.object({
          id: Schema.union(['wsl', 'docker', 'ssh', 'local']).required().description('后端类型'),
          distro: Schema.string().description('WSL 发行版名（留空自动识别）'),
          image: Schema.string().description('Docker 镜像'),
          host: Schema.string().description('SSH 主机，user@host'),
        }),
      )
        .default([
          { id: 'wsl', distro: '', image: '', host: '' },
        ])
        .description('候选后端，按顺序探测'),
      workRoot: Schema.string().default('').description('工作目录在此之下时自动开启沙箱'),
      defaultMode: Schema.union(['auto', 'on', 'off']).default('auto').description('会话未表态时的默认模式'),
      timeoutMs: Schema.number().default(120000).min(1000).max(3600000).description('单条命令超时（毫秒）'),
      maxBytes: Schema.number().default(262144).min(1024).max(16777216).description('每个流的输出上限（UTF-8 字节）'),
    })
  : undefined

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
    const { id, ...rawOptions } = entry
    const options = Object.fromEntries(Object.entries(rawOptions).filter(([, value]) => value !== '' && value !== undefined))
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

  /**
   * Pick the backend for this call.
   *
   * A session-level override (set from the picker or `/sandbox use <id>`) beats
   * the deployment strategy, but only when it names a configured backend; an
   * unknown id is a configuration error, not a reason to silently fall back.
   *
   * @param {AbortSignal} [signal]
   * @param {object} [session]
   */
  async function pickBackend(signal, session) {
    const sessionBackend = readState(session).backend
    const probes = await getProbes(signal)
    if (sessionBackend) {
      if (!cfg.backends.some((candidate) => candidate.id === sessionBackend)) {
        const error = new Error(`session backend "${sessionBackend}" is not configured (known: ${cfg.backends.map((b) => b.id).join(', ') || 'none'})`)
        error.code = 'SANDBOX_BACKEND_UNKNOWN'
        throw error
      }
      const probe = probes.find((candidate) => candidate.id === sessionBackend)
      if (!probe?.ready) {
        const error = new Error(`session backend "${sessionBackend}" is not ready: ${probe?.reason ?? 'unknown'}${probe?.hint ? ` (${probe.hint})` : ''}`)
        error.code = 'SANDBOX_BACKEND_UNAVAILABLE'
        throw error
      }
      const backend = backends.find((candidate) => candidate.id === sessionBackend)
      return { backend, probe, probes }
    }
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
      sessionMode: readState(session).mode,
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
        const picked = await pickBackend(exec?.signal, exec?.agent?.session)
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
      const status = writeState(session, { mode: args.mode })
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
          sessionBackend: { oneOf: [{ type: 'string' }, { type: 'null' }] },
          capacity: { oneOf: [{ type: 'string' }, { type: 'null' }] },
          failed: { type: 'string' },
        },
        required: ['mode', 'source', 'effective', 'strategy', 'persistence', 'activeBackend', 'sessionBackend', 'capacity', 'failed'],
        additionalProperties: false,
      },
      render: (_args, value) =>
        text(
          [
            `Sandbox: ${value.mode} (source: ${value.source})`,
            `Backend: ${value.activeBackend ?? 'none'} (strategy: ${value.strategy}${value.sessionBackend ? `, session override: ${value.sessionBackend}` : ''})`,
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
        sessionBackend: readState(exec?.agent?.session).backend,
        capacity: caps ? `${caps.isolation}/${caps.filesystem}` : null,
        failed: selection.ok ? '' : selection.detail,
      }
    },
  })

  if (ctx.commands && typeof ctx.commands.register === 'function') {
    ctx.commands.register({
      name: 'sandbox',
      description: 'Switch the sandbox environment for this session (on/off/auto/use/backends)',
      input: { hint: 'on | off | auto | use <backend> | backends' },
      // dsh validates handler results at the registry boundary: a bare string
      // throws `TypeError: handler must return a CommandResult`.
      handler: async (invocation) => {
        const session = invocation?.agent?.session
        const raw = String(invocation?.rawInput ?? '').trim().toLowerCase()
        const state = readState(session)

        const listBackends = () =>
          cfg.backends
            .map((entry) => {
              const active = state.backend === entry.id || (!state.backend && entry.id === cfg.backends[0]?.id)
              return `${active ? '•' : ' '} ${entry.id}`
            })
            .join('  ')

        if (!raw) {
          const resolved = currentResolution(session)
          return {
            kind: 'success',
            text: `Sandbox: ${resolved.mode} (source: ${resolved.source}) · backend: ${state.backend ?? 'auto'} · ${listBackends()}`,
          }
        }

        if (raw === 'backends') {
          return { kind: 'success', text: `Backends: ${listBackends()}` }
        }

        if (raw.startsWith('use ')) {
          const id = raw.slice(4).trim()
          if (!id) return { kind: 'error', text: 'Usage: /sandbox use <backend>' }
          if (!cfg.backends.some((entry) => entry.id === id)) {
            return { kind: 'error', text: `Unknown backend "${id}". Configured: ${cfg.backends.map((c) => c.id).join(', ') || 'none'}` }
          }
          const status = writeState(session, { backend: id })
          const suffix = status.persisted ? '' : ' (in-memory only)'
          return { kind: 'success', text: `Backend for this session: ${id}${suffix}` }
        }

        if (raw === 'use auto' || raw === 'use default') {
          writeState(session, { backend: null })
          return { kind: 'success', text: 'Backend for this session: auto (deployment order)' }
        }

        if (!MODES.includes(/** @type {any} */ (raw))) {
          return { kind: 'error', text: 'Usage: /sandbox on | off | auto | use <backend> | backends' }
        }
        const status = writeState(session, { mode: raw })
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
