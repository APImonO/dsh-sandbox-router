/**
 * `local` backend: runs on the host with no isolation at all.
 *
 * It exists for tests and for the explicit "I really do want it on the host"
 * escape hatch. The router refuses to put it in a `first-ready` list, so it can
 * never be reached by silent fallback.
 */
import { spawn as nodeSpawn } from 'node:child_process'
import { runCommand } from '../exec.js'

/** @param {string[]} argv */
function defaultSpawn(argv) {
  return nodeSpawn('powershell.exe', argv, { windowsHide: true })
}

/**
 * @param {{spawn?:Function, timeoutMs?:number, maxBytes?:number}} [options]
 */
export function createLocalBackend({ spawn = defaultSpawn, timeoutMs = 120000, maxBytes = 262144 } = {}) {
  return {
    id: 'local',
    capabilities: {
      isolation: 'process',
      filesystem: 'shared',
      network: 'full',
      persistence: 'host',
      lifecycle: 'static',
      requires: [],
    },
    async probe() {
      return { ready: true, detail: { shell: 'powershell' } }
    },
    /**
     * @param {{command:string, cwd?:string, timeoutMs?:number, signal?:AbortSignal}} spec
     */
    async run(spec) {
      const argv = ['-NoProfile', '-NonInteractive', '-Command', spec.command]
      const result = await runCommand({
        argv,
        spawn,
        timeoutMs: spec.timeoutMs ?? timeoutMs,
        maxBytes,
        signal: spec.signal,
      })
      return { ...result, backendId: 'local' }
    },
  }
}
