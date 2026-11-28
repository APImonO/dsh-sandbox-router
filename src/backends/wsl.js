/**
 * `wsl` backend: runs commands inside a WSL2 distro.
 *
 * Isolation is a VM boundary, so `isolation: 'vm'`. Files are visible through the
 * drvfs mount (`/mnt/<drive>`), which means the mount — not the isolation level —
 * decides whether Linux can reach the host filesystem. That distinction is
 * reported in `sandbox_status`.
 */
import { spawn as nodeSpawn } from 'node:child_process'
import { runCommand } from '../exec.js'
import { buildArgv, parseDistroList, pickDistro } from '../wsl.js'

/** @param {string[]} argv */
function defaultSpawn(argv) {
  return nodeSpawn('wsl.exe', argv, { windowsHide: true })
}

/**
 * @param {{distro?:string|null, spawn?:Function, timeoutMs?:number, maxBytes?:number, probeTimeoutMs?:number}} [options]
 */
export function createWslBackend({
  distro = null,
  spawn = defaultSpawn,
  timeoutMs = 120000,
  maxBytes = 262144,
  probeTimeoutMs = 8000,
} = {}) {
  /** @type {string|null} */
  let resolved = distro

  return {
    id: 'wsl',
    capabilities: {
      isolation: 'vm',
      filesystem: 'mounted',
      network: 'full',
      persistence: 'host',
      lifecycle: 'static',
      requires: ['wsl2', 'distro'],
    },
    /**
     * @param {AbortSignal} [signal]
     * @returns {Promise<{ready:boolean, reason?:string, hint?:string, detail?:unknown}>}
     */
    async probe(signal) {
      try {
        const result = await runCommand({
          argv: ['--list', '--quiet'],
          spawn,
          timeoutMs: probeTimeoutMs,
          maxBytes: 64 * 1024,
          signal,
        })
        if (result.exitCode !== 0) {
          return {
            ready: false,
            reason: 'WSL_NOT_AVAILABLE',
            hint: `wsl.exe --list --quiet exited ${result.exitCode}`,
          }
        }
        const distros = parseDistroList(result.stdout)
        resolved = pickDistro(distro, distros)
        return { ready: true, detail: { distro: resolved, distros } }
      } catch (error) {
        const code = /** @type {{code?:string}} */ (error)?.code
        return {
          ready: false,
          reason: code ?? 'WSL_PROBE_FAILED',
          hint: code === 'WSL_NO_DISTRO' ? 'wsl --install -d Ubuntu-24.04' : error instanceof Error ? error.message : String(error),
        }
      }
    },
    /**
     * @param {{command:string, cwd?:string, timeoutMs?:number, signal?:AbortSignal}} spec
     */
    async run(spec) {
      if (!resolved) {
        const probe = await this.probe(spec.signal)
        if (!probe.ready) {
          const error = new Error(`wsl backend not ready: ${probe.reason ?? 'unknown'}${probe.hint ? ` (${probe.hint})` : ''}`)
          error.code = 'SANDBOX_BACKEND_UNAVAILABLE'
          throw error
        }
      }
      const argv = buildArgv({ distro: /** @type {string} */ (resolved), command: spec.command, cwd: spec.cwd })
      const result = await runCommand({
        argv,
        spawn,
        timeoutMs: spec.timeoutMs ?? timeoutMs,
        maxBytes,
        signal: spec.signal,
      })
      return { ...result, backendId: 'wsl', distro: resolved }
    },
    /** The distro resolved by the last probe, when any. */
    get distro() {
      return resolved
    },
  }
}
