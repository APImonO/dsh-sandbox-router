# Configuration reference

There are two accepted shapes. They normalise to the same settings, so pick one and stay with it.

- **Sectioned** (recommended, versioned): `environment` / `policy` / `limits` / `provisioning` / `network`
- **Flat** (the 0.1.0 shape, still supported): `strategy` / `backends` / `workRoot` / …

Unknown keys are rejected in both shapes — a typo fails at load time instead of leaving the sandbox
silently off.

---

## Sectioned shape

```yaml
- insert:
    - id: sandbox-router
      name: dsh-sandbox-router
      config:
        version: 1
        environment:              # WHICH backend runs the command
          strategy: first-ready
          backends:
            - id: wsl
              distro: Ubuntu-24.04
            - id: docker
              image: ubuntu:24.04
        policy:                   # WHEN the environment is on
          defaultMode: auto
          workRoot: 'D:\\dsh\\work'
        limits:                   # HOW MUCH a call may take
          timeoutMs: 120000
          maxBytes: 262144
        provisioning:             # WHAT is installed (declared now, applied in 0.2)
          profile: dev
          packages: [jq, ripgrep]
        network:                  # egress policy (declared now, enforced in 0.3)
          egress: full
```

### `environment`

| Key | Type | Default | Meaning |
|---|---|---|---|
| `strategy` | `first-ready` \| `fixed` | `first-ready` | how a backend is picked |
| `backend` | string \| null | `null` | required when `strategy: fixed` |
| `backends` | array | `[]` | ordered candidates; ids must be unique |

### `policy`

| Key | Type | Default | Meaning |
|---|---|---|---|
| `defaultMode` | `on` \| `off` \| `auto` | `auto` | mode before any session override |
| `workRoot` | string | `''` | sessions whose cwd is under it turn the sandbox on |

An explicit `/sandbox off` suppresses `workRoot`; `/sandbox auto` restores it.

### `limits`

| Key | Type | Default | Range | Meaning |
|---|---|---|---|---|
| `timeoutMs` | integer | `120000` | 1000–3600000 | default and cap for one command |
| `maxBytes` | integer | `262144` | 1024–16777216 | capture budget **per stream**, in UTF-8 bytes |

### `provisioning` (declared, applied in 0.2)

| Key | Type | Meaning |
|---|---|---|
| `profile` | `minimal` \| `dev` \| `data` \| `none` | package set to install into the environment |
| `packages` | string[] | extra packages on top of the profile |
| `script` | string | path to a bootstrap script, run after the profile |

Validation happens today; nothing is installed yet.

### `network` (declared, enforced in 0.3)

| Key | Type | Meaning |
|---|---|---|
| `egress` | `full` \| `allowlist` | outbound policy |
| `allow` | string[] | hosts allowed when `egress: allowlist` (must be non-empty) |

---

## Flat shape

Identical semantics, no version field:

```yaml
config:
  strategy: first-ready
  backend: null
  backends: [{ id: wsl, distro: Ubuntu-24.04 }]
  workRoot: 'D:\\dsh\\work'
  defaultMode: auto
  timeoutMs: 120000
  maxBytes: 262144
```

## Migration

| Flat key | Sectioned key |
|---|---|
| `strategy` | `environment.strategy` |
| `backend` | `environment.backend` |
| `backends` | `environment.backends` |
| `defaultMode` | `policy.defaultMode` |
| `workRoot` | `policy.workRoot` |
| `timeoutMs` | `limits.timeoutMs` |
| `maxBytes` | `limits.maxBytes` |

Both shapes can be read by the same version, so migration is optional.

---

## Where the rest of the configuration lives

This is the honest part: not everything is expressible here, because not everything runs in the plugin.

| Setting | Lives in | Applied by |
|---|---|---|
| backend choice, workRoot, limits | plugin config (above) | this plugin, at load |
| session on/off | session event `sandbox-env/mode` | `/sandbox` or `sandbox_mode` |
| permission axis (`read-only` / …) | dsh core (`/permission`, settings) | **not this plugin** |
| `/etc/wsl.conf` (automount, interop, user) | inside the distro | you, or `provisioning` in 0.2 |
| `.wslconfig` (memory, CPUs, swap) | `%USERPROFILE%\.wslconfig` | you (host file, outside the plugin) |
| Docker image contents | the image you name | `docker build` |
| SSH host and keys | your ssh config | you |

Two practical consequences:

1. **`automount` is not a plugin setting.** Turning it off changes what the sandbox can read, and it is
   applied by editing `/etc/wsl.conf` inside the distro. The plugin only *reports* the resulting
   isolation honestly.
2. **The permission axis is not ours to configure.** If you want `read-only` sessions, that is
   `/permission read-only` in dsh core; this plugin just keeps running commands wherever the
   environment axis points.

---

## Validation rules

Everything below throws at load time:

- unknown key in either shape
- unsupported `version`
- duplicate backend id
- `strategy: fixed` without a listed `backend`
- `local` inside a `first-ready` list (no isolation, no silent fallback)
- `timeoutMs` / `maxBytes` outside their ranges or non-integer
- `defaultMode` not one of `on` / `off` / `auto`
- `workRoot` that is not a string
- `provisioning.profile` outside the set, `packages` / `allow` not arrays of strings
- `network.egress: allowlist` with an empty `allow`

## Runtime files

**None.** The mode is a session event, not a file; there is no cache directory and nothing to clean up.
See [architecture.md](architecture.md#state).

## Environment variables (tests only)

| Variable | Used by |
|---|---|
| `DSH_SANDBOX_INTEGRATION=1` | enables `test/integration` |
| `DSH_WSL_DISTRO` | distro for the wsl integration test |
| `DSH_DOCKER_IMAGE` | image for the docker integration test |
| `DSH_SSH_HOST` | host for the ssh integration test |

None of these affect the plugin at runtime.
