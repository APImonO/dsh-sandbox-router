# Backends

A backend is the thing that actually runs a command. This document covers the four shipped backends,
the contract they must satisfy, and how to add your own.

---

## The four shipped backends

### `wsl` — Windows default

| | |
|---|---|
| Isolation | `vm` (WSL2 is a lightweight VM with its own kernel) |
| Files | `mounted` — Windows drives appear at `/mnt/<drive>` |
| Needs | WSL2 + at least one distro |
| Spawns | `wsl.exe -d <distro> --cd <cwd> -- bash -lc "<command>"` |

Because the command is passed as **one argv element**, there is no shell quoting on the Windows side.
`/mnt/c` reachability is decided by `automount`, not by the isolation level — see
[security.md](security.md).

Distro selection: `distro` set → must exist; `distro: null` + exactly one installed → auto; several
installed and none configured → `WSL_DISTRO_AMBIGUOUS` rather than a guess.

### `docker` — reproducible images

| | |
|---|---|
| Isolation | `container` |
| Files | `mounted` (`-v <cwd>:/workspace`) |
| Needs | Docker Desktop running, image present locally |
| Spawns | `docker run --rm -i -v <cwd>:/workspace -w /workspace <image> bash -lc "<command>"` |

One container per command: nothing installed inside survives. That is the point — but it also means
each call pays container start-up, and `cwd` is mandatory (there is nothing to bind-mount otherwise).

Pull the image first; a cold pull easily exceeds the default timeout.

### `ssh` — run somewhere else

| | |
|---|---|
| Isolation | `remote` |
| Files | `remote` — **no file sharing is assumed** |
| Needs | reachable host, key auth |
| Spawns | `ssh -o BatchMode=yes <host> -- bash -lc "<command>"` |

`BatchMode=yes` makes password prompts fail fast instead of hanging the model's turn. No mount means
no shared workspace: your project is not there unless you put it there. Copy-based sync is a later
milestone.

### `local` — no isolation, explicit only

| | |
|---|---|
| Isolation | `process` |
| Files | `shared` — the host filesystem |
| Needs | nothing |
| Spawns | `powershell -NoProfile -NonInteractive -Command "<command>"` |

Two legitimate uses: the unit test suite, and "I know what I'm doing, run it on the host". It is
**rejected** from any `first-ready` candidate list by configuration validation.

---

## Capability contract

Every backend declares what it actually provides. `sandbox_status` prints it, and the system-prompt
fragment includes the isolation level, so the model can tell how much it should trust the environment.

```js
{
  id: 'wsl',
  capabilities: {
    isolation: 'vm',          // vm | container | process | remote
    filesystem: 'mounted',    // shared | mounted | copied | remote
    network: 'full',          // full | policy | none
    persistence: 'host',      // host | session | task
    lifecycle: 'static',      // static | per-task
    requires: ['wsl2', 'distro'],
  },
}
```

`requires` is human-facing: it feeds the "what is missing" part of failure messages.

---

## The two methods

```js
probe(signal) -> { ready, reason?, hint?, detail? }
run(spec)     -> { exitCode, stdout, stderr, truncated, durationMs, backendId }
```

**`probe` must never throw.** A throwing probe is a bug: the router aggregates reasons across every
backend and reports them together, so a probe that throws loses the explanation the user needs. Return
`{ ready: false, reason: 'WSL_NO_DISTRO', hint: 'wsl --install -d Ubuntu-24.04' }` instead.

**`run` rejects only on infrastructure failure** (spawn failure, missing mount, unreachable host). A
non-zero exit code is a normal result. Timeouts and aborts come back as `exitCode: null` with
`timedOut` / `aborted` flags.

Results are cached for 30 seconds; probing is not repeated per tool call.

---

## Adding a backend

1. Create `src/backends/<id>.js`:

```js
import { runCommand } from '../exec.js'

export function createMyBackend({ /* options */ } = {}) {
  return {
    id: 'mybackend',
    capabilities: { isolation: 'container', filesystem: 'copied', network: 'none', persistence: 'task', lifecycle: 'per-task', requires: ['my-daemon'] },
    async probe() {
      return { ready: true, detail: {} }        // return, never throw
    },
    async run(spec) {
      const result = await runCommand({
        argv: ['mydaemon', 'run', spec.command],
        spawn: (argv) => mySpawn(argv),
        timeoutMs: spec.timeoutMs,
        maxBytes: 262144,
        signal: spec.signal,
      })
      return { ...result, backendId: 'mybackend' }
    },
  }
}
```

2. Register it in `FACTORIES` in `src/index.js`.
3. Add tests that never spawn a real process — inject a fake spawn, as `test/backends.test.mjs` does.
4. Document it here and in `docs/compatibility.md` (prerequisites + failure messages).

Two rules that are not negotiable:

- **State the isolation honestly.** `process` for "same host, same kernel"; `vm` only for a real
  virtualisation boundary. Overstating it is a bug.
- **Use `runCommand`.** Do not spawn by hand: timeouts, truncation, abort handling and the exit-code
  contract live there, and a backend that bypasses them will behave differently under load.
