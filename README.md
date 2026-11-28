# dsh-sandbox-router

**Run Linux commands on demand — without leaving your Windows tooling behind.**

An opt-in execution-environment plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).

[English](README.md) · [中文](README.zh.md)

> **Alpha.** Unit-tested (100 tests), **not yet verified against a real WSL/Docker/SSH backend**, and not
> published to npm. Install from the repository for now.

---

## Why

dsh already decides **what a process may write** — `read-only`, `workspace-write`, `danger-full-access`.
It does not decide **where the process runs**. A command that is allowed to write your workspace still
executes on your Windows host, with your network access, your credentials and your filesystem.

This plugin adds that second axis:

| axis | values | owner |
|---|---|---|
| permission | `read-only` / `workspace-write` / `danger-full-access` | dsh core |
| **environment** | `host` / `wsl` / `docker` / `ssh` | **this plugin** |

They are independent. Turning the environment off never weakens the permission policy.

---

## Install

Prerequisites: Windows, dsh `0.2.2-rc.5`–`0.2.x`, and a backend — WSL2 for most people
(`wsl --install -d Ubuntu-24.04`, then reboot).

```powershell
dsh plugin --profile web add github:APImonO/dsh-sandbox-router
```

`dsh plugin` forwards to pnpm, so this works without an npm release. Then add the config block from
[getting-started](docs/getting-started.md#装完还要加一段配置) and restart dsh.

> The `desktop` profile is reserved by the Electron app and rejects CLI plugin management — use `web`
> or the app's built-in command runtime.

Then:

```text
/sandbox on         # commands can now go to Linux
/sandbox            # show the current state
/sandbox off        # back to the host
```

Full walkthrough: [docs/getting-started.md](docs/getting-started.md)

---

## What you get

| | |
|---|---|
| **Explicit switch** | `/sandbox on\|off\|auto`, per session and per directory. Off means the tool is *absent* from the model's tool list — zero prompt cost, and a call fails with `unknown tool`. |
| **Four backends** | `wsl` (VM), `docker` (container), `ssh` (remote), `local` (no isolation, explicit only). |
| **Honest declarations** | Every backend states its isolation level; that value appears in `sandbox_status` and in the system prompt. |
| **Bounded execution** | Per-command timeout, byte-accurate output caps, abort handling. |
| **No third-party runtime deps** | `node:*` only, plus one optional peer import of `@deepseek-ai/dsh-session`. |

---

## Documentation

| | |
|---|---|
| [Getting started](docs/getting-started.md) | install, first command, verify |
| [Usage](docs/usage.md) | `/sandbox` semantics, the three tools, worked examples |
| [Configuration](docs/configuration.md) | every key, plus what deliberately lives elsewhere |
| [Backends](docs/backends.md) | which one to pick and why |
| [Troubleshooting](docs/troubleshooting.md) | symptom → cause → fix |
| [Security](docs/security.md) | threat model and **what this does not promise** |
| [Architecture](docs/architecture.md) | the two-axis model and the structure diagram |
| [FAQ](docs/faq.md) | the questions people actually ask |

---

## How it compares

| | `dsh-shell-wsl` | **this plugin** |
|---|---|---|
| Mechanism | replaces `ctx.shell` | adds an explicit tool; `bash`/`pwsh` untouched |
| Switch | none — always on once installed | per session and per directory |
| Backends | Docker only | WSL2, Docker, SSH, local |
| Docker required | yes | no |

If you want every command containerised and you already run Docker, that plugin fits. This one targets
the opposite trade-off: **keep the host tools, borrow a Linux machine when you need one.**

---

## Security — read this before trusting it

It protects against **accidents and untrusted project code**, not against an adversary targeting you.

- The mount decides isolation, not the label: with `automount` on, Linux can read `/mnt/c`.
- No network policy is applied; all backends default to full egress.
- `local` isolation is `process` — it *is* the host.

Details: [docs/security.md](docs/security.md)

---

## Contributing

```bash
node --test          # 100 unit tests, no backend required
```

Code layout, how to add a backend, and the design rules: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. Community plugin — not affiliated with or endorsed by DeepSeek. See [NOTICE](NOTICE).
