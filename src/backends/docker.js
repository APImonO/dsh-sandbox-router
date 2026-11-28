/**
 * `docker` backend: one disposable container per command.
 *
 * Optional on purpose. It needs Docker Desktop running, which many users do not
 * have; the project default stays on the WSL backend.
 */
import { spawn as nodeSpawn } from 'node:child_process'
import { runCommand } from '../exec.js'

/** @param {string[]} argv */
function defaultSpawn(argv) {
  return nodeSpawn('docker.exe', argv, { windowsHide: true })
}

/**
 * @param {{image?:string, spawn?:Function, timeoutMs?:number, maxBytes?:number, probeTimeoutMs?:number}} [options]
 */
export function createDockerBackend({
  image = 'ubuntu:24.04',
  spawn = defaultSpawn,
  timeoutMs = 120000,
  maxBytes = 262144,
  probeTimeoutMs = 8000,
} = {}) {
  return {
    id: 'docker',
    capabilities: {
      isolation: 'container',
      filesystem: 'mounted',
      network: 'full',
      persistence: 'task',
      lifecycle: 'static',
      requires: ['docker-desktop'],
    },
    /**
     * @param {AbortSignal} [signal]
     */
    async probe(signal) {
      try {
        const result = await runCommand({
          argv: ['version', '--format', '{{.Server.Version}}'],
          spawn,
          timeoutMs: probeTimeoutMs,
          maxBytes: 8 * 1024,
          signal,
        })
        if (result.exitCode !== 0) {
          return { ready: false, reason: 'DOCKER_NOT_RUNNING', hint: 'start Docker Desktop and retry' }
        }
        return { ready: true, detail: { image, version: result.stdout.trim() } }
      } catch (error) {
        return { ready: false, reason: 'DOCKER_PROBE_FAILED', hint: error instanceof Error ? error.message : String(error) }
      }
    },
    /**
     * @param {{command:string, cwd?:string, timeoutMs?:number, signal?:AbortSignal}} spec
     */
    async run(spec) {
      if (!spec.cwd) {
        const error = new Error('docker backend requires cwd to bind-mount the workspace')
        error.code = 'SANDBOX_EXEC_FAILED'
        throw error
      }
      const argv = ['run', '--rm', '-i', '-v', `${spec.cwd}:/workspace`, '-w', '/workspace', image, 'bash', '-lc', spec.command]
      const result = await runCommand({
        argv,
        spawn,
        timeoutMs: spec.timeoutMs ?? timeoutMs,
        maxBytes,
        signal: spec.signal,
      })
      return { ...result, backendId: 'docker', image }
    },
  }
}
