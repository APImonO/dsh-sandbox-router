# Compatibility

## dsh

| dsh version | Status |
|---|---|
| `0.2.2-rc.5` | verified against the shipped `src/*.ts` of `dsh-tools`, `dsh-shell`, `dsh-sandbox*`, `dsh-commands`, `dsh-session` |
| `< 0.2.2` | not supported |
| `>= 0.3.0` | not supported yet; the plugin surface may have moved |

The plugin uses exactly four host surfaces:

- `ctx.tools.register(definition, { when })`
- `ctx.commands.register({ name, description, handler })`
- `ctx.sessionProjections.register({ key, stateVersion, init, apply })`
- `ctx.systemPrompt.context({ name, text })`

If an upgrade breaks one of these, the failure is loud at load time rather than silent at runtime.

## Node

`>= 20`. The test suite uses the built-in `node --test` runner; there are no runtime dependencies.

## Platform

`os: win32`. The plugin refuses to load elsewhere rather than pretending to work.

## Prerequisites per backend

| Backend | Needs | Notes |
|---|---|---|
| `wsl` | WSL2 + at least one distro | `wsl --install -d Ubuntu-24.04`, then reboot |
| `docker` | Docker Desktop running (WSL2 backend) | the image must be pulled beforehand, or the first call may exceed the timeout |
| `ssh` | reachable host + key auth | `BatchMode=yes` is used, so password prompts fail fast |
| `local` | nothing | no isolation; must be named explicitly |

## Failure messages you may see

| Situation | Message |
|---|---|
| no backend ready | `SANDBOX_NO_BACKEND` with one reason per backend, e.g. `wsl: WSL_NO_DISTRO (wsl --install -d Ubuntu-24.04); docker: DOCKER_NOT_RUNNING` |
| fixed backend unavailable | `SANDBOX_BACKEND_UNAVAILABLE`: the backend is named and never replaced by another |
| `wsl.exe` missing | `WSL_NOT_AVAILABLE` |
| no distro installed | `WSL_NO_DISTRO` + install hint |
| several distros, none configured | `WSL_DISTRO_AMBIGUOUS` — set `backends[].distro` |
| BIOS virtualisation off | `wsl.exe --list --quiet` fails; the Windows error is usually `0x80370102` |

## What the model sees

- Environment **on**: `sandbox_exec` exists in the tool list, and the system prompt carries a line
  resolved **for the current session** (not the deployment default):
  `Sandbox: on (source=session) · backend=wsl · isolation=vm, filesystem=mounted, automount=true · …`
- Environment **off**: `sandbox_exec` is absent from the tool list (zero prompt cost). If the model
  still calls it, the host returns the framework text `unknown tool "sandbox_exec"` — the plugin
  cannot change that string, which is why `sandbox_status` tells the model how to recover.

## Known limitations

| Limitation | Effect | Workaround |
|---|---|---|
| The session override is a plugin record (`plugin:sandbox-router/mode`), read back on demand | if the host cannot resolve `@deepseek-ai/dsh-session`, the mode is memory-only and does not survive a resume (`sandbox_status` says `Persistence: memory`) | nothing to do on a normal install; the package ships with dsh |
| `when` runs before the backend is probed | the tool can be visible while every backend is down; the call then fails with `SANDBOX_NO_BACKEND` | intentional: hiding the tool would make the failure unexplainable |
| Output capture is byte-capped | very chatty commands lose their tail (marked `truncated: true`); stdout and stderr each get their own `maxBytes` budget, so one call can capture up to twice that | raise `maxBytes`, or redirect to a file inside the sandbox |
| Timeout kills the direct child only | for `wsl`, the Linux-side `bash` grandchild may outlive a killed `wsl.exe` | run `wsl --terminate <distro>` if a stray process holds a file; the `docker` backend is immune (`--rm` container) |
| One backend per call | no per-command backend selection beyond `strategy` | configure a different profile for the other backend |
| No network policy | all backends default to full egress | apply your own egress rules inside the distro/container |
