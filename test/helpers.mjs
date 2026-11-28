import { EventEmitter } from 'node:events'

/**
 * Build a fake `spawn(argv)` that behaves like a ChildProcess well enough for
 * `runCommand`. No process is started, which keeps the whole suite runnable on a
 * machine without WSL, Docker or SSH.
 *
 * @param {{stdout?:string, stderr?:string, code?:number|null, signal?:string|null,
 *          error?:Error, hang?:boolean}} plan
 */
export function fakeSpawn(plan = {}) {
  const calls = []
  const spawn = (argv) => {
    calls.push(argv)
    const child = new EventEmitter()
    child.stdout = new EventEmitter()
    child.stderr = new EventEmitter()
    child.killed = false
    child.kill = () => {
      child.killed = true
      setImmediate(() => child.emit('close', null, 'SIGTERM'))
    }
    setImmediate(() => {
      if (plan.hang) return
      if (plan.error) {
        child.emit('error', plan.error)
        return
      }
      if (plan.stdout) child.stdout.emit('data', plan.stdout)
      if (plan.stderr) child.stderr.emit('data', plan.stderr)
      child.emit('close', plan.code ?? 0, plan.signal ?? null)
    })
    return child
  }
  spawn.calls = calls
  return spawn
}

/** A session double that records appended events. */
export function fakeSession({ cwd = 'D:\\dsh\\work\\demo', id = 'session-1' } = {}) {
  const events = []
  return {
    id,
    header: { cwd },
    events,
    append(type, data) {
      events.push({ type, data })
    },
  }
}
