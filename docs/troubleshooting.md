# Troubleshooting

Symptom first, cause second, fix third.

---

## The model says it has no Linux channel, but the sandbox is on

**Cause.** `sandbox_exec` is conditional: if `when` returned false at the start of that step, the tool
is not in the tool list, and the model has no way to see it.

**Check.**

```text
/sandbox            → prints mode + source
sandbox_status      → activeBackend, isolation, failed list
```

**Fix.** `/sandbox on` (session), or move the session working directory under `workRoot` and use
`/sandbox auto`.

---

## `Unknown tool "sandbox_exec"`

**Cause.** The tool is genuinely absent — either the environment is off, or the plugin failed to load.

**Fix.** Call `sandbox_status`. If it is also unknown, the plugin is not loaded at all: check the dsh
logs for `sandbox-router requires ctx.tools.register`, which means the plugin was mounted where the
tools seam is unavailable.

---

## `SANDBOX_NO_BACKEND`

Every candidate failed its probe. The message lists each one:

```text
wsl: WSL_NO_DISTRO (wsl --install -d Ubuntu-24.04); docker: DOCKER_NOT_RUNNING (start Docker Desktop and retry)
```

| Reason | Fix |
|---|---|
| `WSL_NOT_AVAILABLE` | `wsl --install` in an elevated shell, reboot |
| `WSL_NO_DISTRO` | `wsl --install -d Ubuntu-24.04` |
| `WSL_DISTRO_NOT_FOUND` | the configured `distro` is not installed: `wsl -l -v` |
| `WSL_DISTRO_AMBIGUOUS` | several distros installed; set `backends[].distro` |
| `DOCKER_NOT_RUNNING` | start Docker Desktop |
| `SSH_HOST_NOT_CONFIGURED` | set `backends[].host` |
| `SSH_UNREACHABLE` | `ssh <host> true` manually; check keys and network |
| `PROBE_FAILED` | the probe threw — a backend bug, please report it |

---

## `WSL 2 requires an update to its kernel component` / `0x80370102`

Virtualisation is disabled in firmware. Enter BIOS/UEFI and enable Intel VT-x (or AMD-V / SVM). Also
check that "Virtual Machine Platform" is enabled in Windows Features.

---

## Everything works, but `ls /mnt/c` succeeds and I expected isolation

**Cause.** `automount` is on. The mount, not the isolation label, decides whether Linux can see your
drives.

**Fix.** Set `/etc/wsl.conf` inside the distro:

```ini
[automount]
enabled = false
```

Then `wsl --shutdown` and re-run. Files must now be moved in/out explicitly (tar stream, `cp`, or a
later copy-based backend). This is documented as a deliberate trade-off in
[security.md](security.md#what-this-does-not-give-you).

---

## Command hangs until timeout

| Symptom | Cause |
|---|---|
| ssh hangs | password prompt instead of key auth — `BatchMode=yes` should fail fast; check the host alias |
| docker hangs | image is being pulled for the first time |
| wsl hangs | service wedged: `wsl --shutdown`, retry |

Timeouts return `exitCode: null, timedOut: true` rather than throwing, so a stuck command costs one
turn, not the session.

---

## Output is cut off

Captured stdout/stderr is capped at `maxBytes` (default 256 KB per stream) and the result is marked
`truncated: true`. Raise `maxBytes` in config, or write to a file inside the sandbox and read only what
you need.

---

## Windows-side tools are very slow after enabling WSL

WSL2 takes memory from the host. Cap it in `%USERPROFILE%\.wslconfig`:

```ini
[wsl2]
memory=8GB
processors=6
swap=2GB
```

Then `wsl --shutdown`.

---

## `git push` fails but `gh` works

That is the network this project was developed on, not a plugin issue. `github.com:443` may be
reachable while TLS handshakes are reset. Workarounds live in `tools/`:

```bash
node tools/push-via-api.mjs --repo owner/name --message "feat: ..."
```

Note that files under `.github/workflows/` additionally need the `workflow` token scope:
`gh auth refresh -s workflow`.
