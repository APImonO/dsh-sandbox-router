# Configuration reference

All keys live under the plugin's `config` in `cordis.patch.yml`.

```yaml
- insert:
    - id: sandbox-router
      name: dsh-sandbox-router
      config:
        strategy: first-ready
        workRoot: 'D:\\dsh\\work'
        defaultMode: auto
        timeoutMs: 120000
        maxBytes: 262144
        backends:
          - id: wsl
            distro: Ubuntu-24.04
```

## Top-level keys

| Key | Type | Default | Meaning |
|---|---|---|---|
| `strategy` | `'first-ready' \| 'fixed'` | `'first-ready'` | how a backend is chosen |
| `backend` | `string \| null` | `null` | required when `strategy: fixed` |
| `backends` | `BackendEntry[]` | `[]` | ordered candidate list |
| `workRoot` | `string` | `''` | sessions whose cwd is under this path run with the sandbox on |
| `defaultMode` | `'on' \| 'off' \| 'auto'` | `'auto'` | the mode before any session override |
| `timeoutMs` | `number` | `120000` | default command timeout, also the per-call cap |
| `maxBytes` | `number` | `262144` | capture budget **per stream** (stdout and stderr separately), counted in UTF-8 bytes |

Invalid configuration throws at load time rather than degrading silently. The rules:

- `strategy` must be one of the two values.
- `strategy: fixed` requires `backend` and that id must appear in `backends`.
- **`local` may not appear in a `first-ready` list.** It has no isolation; allowing it there would
  create a silent fallback from "sandboxed" to "host".

## Backend entries

| Key | Applies to | Meaning |
|---|---|---|
| `id` | all | `wsl` / `docker` / `ssh` / `local` |
| `distro` | `wsl` | distro name; `null` auto-detects when exactly one is installed |
| `image` | `docker` | image reference, default `ubuntu:24.04` |
| `host` | `ssh` | `user@host` or an ssh config alias |

Unknown ids throw: `unknown backend: <id> (known: local, wsl, docker, ssh)`.

## Mode resolution

`auto` follows this precedence, highest first:

```
P0  session override      /sandbox on|off   (session event, replayable)
P1  path rule             session cwd under workRoot
P2  deployment default    defaultMode
```

An explicit **`off` suppresses the path rule**. Without that, saying "turn it off" inside a work
directory would be undone on the next model step. `/sandbox auto` clears the override.

The decision is recomputed once per model step by `sandbox_exec`'s `when` callback. That callback is
synchronous, does no I/O and never throws — see [architecture.md](architecture.md#two-hard-rules-for-when).

## Runtime files

**None.** There is no state file and no cache directory. The mode is a session event
(`sandbox-env/mode`) exposed through the `sandboxEnvMode` projection; project-local state therefore
survives `fork`/`resume` and cannot drift between sessions.

## Environment variables (tests only)

| Variable | Used by |
|---|---|
| `DSH_SANDBOX_INTEGRATION=1` | enables `test/integration` |
| `DSH_WSL_DISTRO` | distro for the wsl integration test |
| `DSH_DOCKER_IMAGE` | image for the docker integration test |
| `DSH_SSH_HOST` | host for the ssh integration test |

None of these affect the plugin at runtime.
