# dsh-sandbox-router

**Opt-in, multi-backend execution sandbox for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).**

[English](README.md) · [中文](README.zh.md)

> **Status: not published to npm yet.** 0.1.0 is implemented and tested (100 unit tests); the
> install section below shows both the future npm package and the local-checkout route that works today.

---

## The problem it solves

dsh already decides **what a process may write**: `read-only`, `workspace-write`, `danger-full-access`.
That is the *permission* axis, and it is owned by the core.

It does not decide **where the process runs**. A command allowed to write the workspace still executes
on your Windows host, with your user's network access, your credentials, and your filesystem.

This plugin adds that second axis:

| axis | values | owner |
|---|---|---|
| permission | `read-only` / `workspace-write` / `danger-full-access` | dsh core |
| **environment** | `host` / `wsl` / `docker` / `ssh` | **this plugin** |

They are orthogonal. Turning the environment off never weakens the permission policy, and the worst
case is exactly stock dsh.

---

## What you get

- **A real Linux environment on demand** — a WSL2 distro (VM boundary), a container, or a remote host,
  without Docker as a mandatory dependency.
- **Explicitly toggleable.** The `sandbox_exec` tool only exists in the model's tool list while the
  environment is on. Off means *absent*, not merely "discouraged": zero prompt cost, and a call would
  fail with `unknown tool`.
- **Honest about strength.** Every backend declares its isolation (`vm` / `container` / `process` /
  `remote`) and file semantics; those facts appear in `sandbox_status` and in the system prompt.
- **Zero third-party runtime dependencies.** Only `node:*` modules, plus one optional peer import of `@deepseek-ai/dsh-session` (loaded lazily; the plugin degrades to memory-only if it is missing).
- **Developable without installing anything.** The exec layer takes an injected spawn, so all 100 unit
  tests run on a machine with no WSL, Docker or SSH.

---

## Quick start

### Prerequisites

| Backend | Requires |
|---|---|
| `wsl` (default) | Windows 10/11 + WSL2 + one distro: `wsl --install -d Ubuntu-24.04`, then reboot |
| `docker` | Docker Desktop running (WSL2 backend), image pulled |
| `ssh` | a reachable POSIX host with key auth |
| `local` | nothing — and gives no isolation; must be named explicitly |

### Install (local checkout, works today)

```bash
git clone https://github.com/APImonO/dsh-sandbox-router.git
cd dsh-sandbox-router
node --test            # 100 pass, 6 skipped (integration tests)
```

Then add it to a dsh profile, either with the CLI:

```bash
dsh plugin --profile desktop add link:D:/path/to/dsh-sandbox-router
```

or by hand in `cordis.patch.yml`:

```yaml
- insert:
    - id: sandbox-router
      name: dsh-sandbox-router
      config:
        strategy: first-ready
        workRoot: 'D:\\dsh\\work'
        backends:
          - id: wsl
            distro: Ubuntu-24.04
```

Restart dsh. Once published, `dsh plugin add dsh-sandbox-router` will replace the `link:` form.

### First run

```text
you  ▸ run the test suite inside linux
dsh  ▸ (sandbox_exec is not in the tool list yet)
       I don't have a Linux execution channel right now. Turn the sandbox on with /sandbox on,
       and commands will run inside WSL while Windows commands keep using pwsh.

you  ▸ /sandbox on
dsh  ▸ Sandbox: on (source: session)

you  ▸ now run it
dsh  ▸ [sandbox_exec] npm test → 42 passing (exit code 0 · 1.8s)
```

Turn it off with `/sandbox off`; use `/sandbox auto` to follow the directory rule instead.

---

## Backends

| Backend | Isolation | Files | Needs | Use when |
|---|---|---|---|---|
| `wsl` | **vm** | mounted (`/mnt/<drive>`) | WSL2 + distro | default on Windows |
| `docker` | container | mounted | Docker Desktop | reproducible image |
| `ssh` | remote | remote | sshd + keys | run on another machine |
| `local` | **process** | shared | — | tests, or an explicit "just run it here" |

Selection is ordered (`strategy: first-ready`) or pinned (`strategy: fixed`). A probe result is cached
for 30 seconds. **`local` is rejected in a `first-ready` list on purpose** — silent fallback to an
unisolated backend is the one failure mode this project refuses to ship.

Full details, including how to write your own backend: [docs/backends.md](docs/backends.md).

---

## Tools

| Tool | Signature | Notes |
|---|---|---|
| `sandbox_exec` | `{ command, cwd?, timeoutMs? }` → `{ exitCode, stdout, stderr, truncated, durationMs, backendId }` | visible only while the environment is on |
| `sandbox_mode` | `{ mode: 'on' \| 'off' \| 'auto' }` → `{ mode, source, effective }` | always visible, so the switch can never be lost |
| `sandbox_status` | `{}` → `{ mode, source, effective, activeBackend, capacity, failed }` | always visible; includes the real isolation level |
| `/sandbox` | `on` / `off` / `auto` / empty | slash-command equivalent of `sandbox_mode` |

A non-zero exit code is a **result**, not an error. Timeouts and aborts report `exitCode: null` plus
`timedOut` / `aborted`. Output is capped **per stream at 256 KB of UTF-8 bytes** by default (not
characters — a CJK-heavy stream cannot overrun the budget threefold), marked `truncated: true` when it
hits the cap, and every result line names the backend and its isolation level:

```text
[stdout…]
[wsl/vm] exit code 0 · 812ms
```

---

## Configuration

One config, five sections. The flat 0.1.0 keys still work, but the sectioned shape is the one that keeps
growing parts apart:

```yaml
- id: sandbox-router
  name: dsh-sandbox-router
  config:
    version: 1
    environment:                 # which backend runs the command
      strategy: first-ready      # or "fixed"
      backends:
        - id: wsl
          distro: Ubuntu-24.04   # null = auto-detect when exactly one distro exists
        - id: docker
          image: ubuntu:24.04
    policy:                      # when the environment turns on
      defaultMode: auto          # on | off | auto
      workRoot: 'D:\\dsh\\work'
    limits:
      timeoutMs: 120000
      maxBytes: 262144           # per stream, UTF-8 bytes
    provisioning:                # declared now, applied in 0.2
      profile: dev
    network:                     # declared now, enforced in 0.3
      egress: full
```

Every key, the flat→sectioned migration table, and the honest list of what *cannot* live here
(`/etc/wsl.conf`, `.wslconfig`, the permission axis): [docs/configuration.md](docs/configuration.md).

---

## How it compares

| | `dsh-shell-wsl` (existing) | **dsh-sandbox-router** |
|---|---|---|
| Mechanism | replaces `ctx.shell` | adds an explicit tool; `bash`/`pwsh` untouched |
| Switch | none — installed means always on | per session and per directory |
| Backends | Docker only | WSL2, Docker, SSH, local |
| Docker required | yes | no |
| Target dsh | `0.1.0-rc.6` | `0.2.2-rc.5+` |
| File tools | moved into the container | unchanged (Windows paths) |

If you want every command to become containerised and you already run Docker, that plugin is a fine
choice. This one targets the opposite trade-off: **keep the host tools, borrow a Linux machine when you
need one.**

---

## Security

Read [docs/security.md](docs/security.md) before trusting this with anything hostile. The short version:

- It protects against **accidents and untrusted project code**, not against an adversary targeting you.
- The mount decides isolation, not the label: with `automount` on, Linux can read `/mnt/c`.
- No network policy is applied. All backends default to full egress.
- `local` isolation is `process` — it is the host.

---

## Development

```bash
node --test                                  # unit suite, no backends needed
$env:DSH_SANDBOX_INTEGRATION = '1'; node --test test/integration   # real backends (Windows)
```

Architecture: [docs/architecture.md](docs/architecture.md) · Compatibility: [docs/compatibility.md](docs/compatibility.md) ·
Troubleshooting: [docs/troubleshooting.md](docs/troubleshooting.md) · Decisions: [docs/decisions/](docs/decisions/)

## License

MIT. Community plugin — not affiliated with or endorsed by DeepSeek. See [NOTICE](NOTICE).
