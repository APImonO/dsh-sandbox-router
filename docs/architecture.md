# Architecture

![Layered architecture](architecture.png)

> Editable source: [architecture.drawio](architecture.drawio) · vector: [architecture.svg](architecture.svg)

## Two orthogonal axes

dsh already has a **permission axis** (`read-only` / `workspace-write` / `danger-full-access`) owned by
`@deepseek-ai/dsh-sandbox-policy`. It answers *what a process may write*.

This plugin adds an **environment axis**. It answers *which machine the process runs on*.

```
permission axis  ── read-only | workspace-write | danger-full-access   (dsh core)
environment axis ── host | wsl | docker | ssh                          (this plugin)
```

They are orthogonal. Turning the environment off never weakens the permission policy, and the worst
case is "behave exactly like stock dsh".

| permission \ environment | `host` | `wsl` |
|---|---|---|
| `read-only` | host command, no writes | Linux command, no writes (host still readable through `/mnt` when automount is on) |
| `workspace-write` | the default today | the recommended combination |
| `danger-full-access` | unrestricted host | unrestricted inside the sandbox only |

> The trap worth knowing: `read-only` + `wsl` *looks* safest but says nothing about mount visibility.
> Real isolation depends on `automount`, which is why `sandbox_status` reports it.

## Components

| Component | Responsibility |
|---|---|
| `sandbox_exec` | the only tool that runs commands; visible only when the environment is on |
| `sandbox_mode` | flips `on` / `off` / `auto`, always visible |
| `sandbox_status` | state + active backend + isolation level, always visible |
| `/sandbox` | slash-command equivalent of `sandbox_mode` |
| `resolve.js` | precedence rules (explicit > path rule > default), pure |
| `router.js` | config validation, probing, selection, pure |
| `exec.js` | bounded execution; spawn injected |
| `backends/*` | one adapter per environment |

## State

The mode is a **plugin record**:

```js
appendPluginRecord(session, 'plugin:sandbox-router/mode', { mode })
```

`appendPluginRecord` comes from `@deepseek-ai/dsh-session` and is the supported route for out-of-repo
state. The record carries the envelope's `ignorable: true` marker, so the session read path tolerates
it on restore, and `pluginRecordOf` reads it back for the next `when`.

**What we deliberately do not do.** An earlier build appended a bespoke event type (`sandbox-env/mode`).
Event types outside the generated `KNOWN_SESSION_EVENT_TYPES` set are rejected by the read path unless
they carry `ignorable`, and `Session.append(type, data, opts)` cannot set that marker — so any session
that had used `/sandbox on` became unreadable on the next open. That was a data-loss bug, not a
cosmetic one; it is the reason this section exists.

**Degradation.** If the host does not resolve `@deepseek-ai/dsh-session`, the mode is kept in memory
only and `sandbox_status` reports `Persistence: memory`. Degrading is acceptable; corrupting a session
is not.

## Two hard rules for `when`

1. **Never throw.** A throwing `when` aborts step preparation with `TOOL_ACTIVATION_FAILED`; the user
   sees "the turn did nothing" and the model never gets a chance to recover. Every `when` body is
   wrapped in `try/catch` that degrades to `false`.
2. **Never spawn.** `when` runs once per visible tool per model step. Probing `wsl.exe` there costs
   200–500 ms per step. Health checks belong in `sandbox_status` and in the actual execution, cached
   for 30 s.

## Honest capabilities

Every backend declares `isolation` (`vm` > `container` > `process`, plus `remote`) and `filesystem`
(`shared` / `mounted` / `copied` / `remote`). That declaration is printed in `sandbox_status` and
injected into the system prompt. A backend that cannot state its isolation level should not exist.
