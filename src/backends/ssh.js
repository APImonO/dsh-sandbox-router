/**
 * `ssh` backend: commands run on a remote POSIX host.
 *
 * No file sharing is assumed — `filesystem: 'remote'`. Copy-based workflows are a
 * later milestone; pretending a mount exists here would be dishonest.
 */
import { spawn as nodeSpawn } from 'node:child_process'
import { runCommand } from '../exec.js'

/** @param {string[]} argv */
function defaultSpawn(argv) {
  return nodeSpawn('ssh.exe', argv, { windowsHide: true })
}

/**
 * @param {{host?:string, spawn?:Function, timeoutMs?:number, maxBytes?:number, probeTimeoutMs?:number}} [options]
 */
export function createSshBackend({
  host = '',
  spawn = defaultSpawn,
  timeoutMs = 120000,
  maxBytes = 262144,
  probeTimeoutMs = 10000,
} = {}) {
  return {
    id: 'ssh',
    capabilities: {
      isolation: 'remote',
      filesystem: 'remote',
      network: 'remote',
      persistence: 'remote',
      lifecycle: 'static',
      requires: ['ssh-host'],
    },
    /**
     * @param {AbortSignal} [signal]
     */
    async probe(signal) {
      if (!host) {
        return { ready: false, reason: 'SSH_HOST_NOT_CONFIGURED', hint: 'set backends[].host (e.g. user@box)' }
      }
      try {
        const result = await runCommand({
          argv: ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', host, 'true'],
          spawn,
          timeoutMs: probeTimeoutMs,
          maxBytes: 8 * 1024,
          signal,
        })
        if (result.exitCode !== 0) {
          return {
            ready: false,
            reason: 'SSH_UNREACHABLE',
            hint: `ssh ${host} exited ${result.exitCode}; check key auth and host reachability`,
          }
        }
        return { ready: true, detail: { host } }
      } catch (error) {
        return { ready: false, reason: 'SSH_PROBE_FAILED', hint: error instanceof Error ? error.message : String(error) }
      }
    },
    /**
     * @param {{command:string, cwd?:string, timeoutMs?:number, signal?:AbortSignal}} spec
     */
    async run(spec) {
      if (!host) {
        const error = new Error('ssh backend requires a host')
        error.code = 'SANDBOX_BACKEND_UNAVAILABLE'
        throw error
      }
      const argv = ['-o', 'BatchMode=yes', host, '--', 'bash', '-lc', spec.command]
      const result = await runCommand({
        argv,
        spawn,
        timeoutMs: spec.timeoutMs ?? timeoutMs,
        maxBytes,
        signal: spec.signal,
      })
      return { ...result, backendId: 'ssh', host }
    },
  }
}
