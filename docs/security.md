# Security model

## What this gives you

- Command execution in a **different environment** than the host: a WSL2 VM, a container, or a remote
  host. Files installed or destroyed there do not touch the Windows side by default.
- An explicit, per-session switch. The environment is **off by default**; nothing changes until you
  turn it on.

## What this does **not** give you

1. **It is not a hard security boundary against a targeted attacker.** WSL2 is a VM, but it is
   Microsoft's VM with its own shared-folder and interop surfaces. The plugin does not harden them.
2. **The mount is the isolation, not the label.** With `automount` on, Linux sees `/mnt/c` and
   `/mnt/d`: anything the Windows user can read, the sandbox can read. Turn automount off if you need
   read isolation; then move files deliberately.
3. **No network policy.** All backends default to full outbound network. A compromised command can
   exfiltrate data unless you add your own egress controls.
4. **`local` isolation is `process`.** It runs on the host with the host's permissions. The router
   refuses to place it in a `first-ready` list precisely so it can never be reached by accident.
5. **Credentials are not scrubbed.** Environment variables and files the Windows user can read may be
   visible inside the sandbox depending on backend and mount settings.

## Threat model in one line

This plugin protects against **accidents and untrusted project code** (a `postinstall` script, a
destructive build step, an experiment you want to throw away). It does not protect against an
**adversary who is already targeting this machine**.

## Recommended settings

| Goal | Setting |
|---|---|
| daily work, minimal risk | `wsl` backend, `automount: true`, environment off by default |
| run untrusted dependency scripts | `wsl`, `automount: false`, copy the project in/out explicitly |
| reproducible builds | `docker` backend with a pinned image |
| no local runtime available | `ssh` backend to a machine you control |

## Reporting

Open an issue with the backend, the exact command shape (redact secrets) and the observed vs expected
behaviour. Do not include credentials or full environment dumps.
