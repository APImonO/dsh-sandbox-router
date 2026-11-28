# dsh-sandbox-router

> **Work in progress — v0.1.0 not released yet.** The API, file layout and docs below are being built in the open.

[English](README.md) · [中文](README.zh.md)

An **opt-in, multi-backend execution sandbox** for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (`dsh`).

It answers one question the existing permission presets do not: **where does a command run?**
dsh already controls *what a process may write* (`read-only` / `workspace-write` / `danger-full-access`).
This plugin adds the other axis: *which machine the process runs on* — a WSL2 distro, a Docker container, or a remote host over SSH.

| Axis | Values | Owner |
|---|---|---|
| Permission | `read-only` / `workspace-write` / `danger-full-access` | dsh core (existing) |
| **Environment** | `host` / `wsl` / `docker` / `ssh` | **this plugin** |

The two axes are orthogonal by design: turning the sandbox off never weakens the permission policy, and the worst case is simply "behave like today".

## Status

| Milestone | State |
|---|---|
| Repository skeleton, license, CI | done |
| Backend interface + router | done |
| `local` and `wsl` backends | done |
| Unit tests (69) | done — `node --test` |
| Integration tests (real WSL/Docker/SSH) | written, opt-in via `DSH_SANDBOX_INTEGRATION=1` |
| `docker` and `ssh` backends | done (shipped in 0.1.0, opt-in) |
| Per-task disposable environments | planned for 0.3.0 |

## Why not just replace the shell executor?

Community plugins already do that (see `docs/decisions/0002-*`). Replacing `ctx.shell` is a single global switch: once installed, every command goes somewhere else. This project keeps the official `bash`/`pwsh` tools untouched and adds an **explicitly toggleable** environment instead — off by default, zero context cost when off.

## Design principles

1. **Opt-in, never silent.** No automatic fallback to an unisolated backend; `local` must be named explicitly.
2. **Honest capabilities.** Every backend declares its isolation level and file semantics, and that declaration is printed in `sandbox_status` and injected into the model's prompt.
3. **Zero runtime dependencies.** Node's built-in test runner and `node:*` modules only.
4. **Develop without installing anything.** The exec layer takes an injectable transport, so the full suite runs with no WSL, Docker, or SSH on the machine.

## Documentation

- [docs/architecture.md](docs/architecture.md) — the two axes, the state model, and the two hard rules for `when`
- [docs/compatibility.md](docs/compatibility.md) — dsh versions, prerequisites, failure messages
- [docs/security.md](docs/security.md) — threat model and **what this does not promise**
- [docs/decisions/](docs/decisions/) — architecture decision records

## License

MIT. Community plugin — not affiliated with or endorsed by DeepSeek. See [NOTICE](NOTICE).
