# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Browser half**: a sandbox pill in the composer (`conversation.input.left`). Click the body to
  toggle `on`/`off`; click the caret for a menu that pins a backend for the session
  (`/sandbox use <id>`) or falls back to the configured order. Failures are shown in the menu instead
  of only in the log. State is read from the host on every open, never cached.
- **Settings page**: a Schemastery `Config` so dsh renders an editable form for strategy, backend list,
  work directory, default mode, timeout and output cap.
- **Session-level backend override**: `/sandbox use <id>` (and the pill's target) pins a backend for one
  session; `/sandbox backends` lists what is configured. `sandbox_status` reports it as
  `sessionBackend`.
- `scripts/install.ps1` — checks WSL and the dsh CLI, installs the plugin into a profile, and prints
  the config snippet plus the verification steps.
- Install without an npm release: `dsh plugin --profile web add github:APImonO/dsh-sandbox-router`
  (the CLI forwards to pnpm, so a git spec works today).

### Changed

- Documentation is organised for **users** first: getting-started, usage, configuration, backends,
  troubleshooting, security, FAQ. Internal design notes moved out of the reading path; the structure
  diagram stays in `docs/architecture.md`.

## [0.1.0] - 2026-11-28

### Added

- `sandbox_exec`, `sandbox_mode`, `sandbox_status` tools.
- `/sandbox on|off|auto` command.
- Session-scoped environment mode (`sandbox-env/mode` event + `sandboxEnvMode` projection).
- Backends: `local` (no isolation, explicit only), `wsl` (VM), `docker` (container), `ssh` (remote).
- Routing strategies `first-ready` and `fixed`; probe results cached for 30 s.
- Capability declarations reported in `sandbox_status` and injected into the system prompt.
- 81 unit tests, runnable with `node --test` and no backend installed.

### Changed

- Configuration accepts a **sectioned, versioned shape** (`environment` / `policy` / `limits` /
  `provisioning` / `network`) alongside the original flat keys. Both normalise to the same settings;
  unknown keys are rejected in either shape.
- `sandbox_status` now reports the routing `strategy`, so an automatic backend pick is never invisible.

### Fixed

- **`/sandbox` returned a bare string**, which dsh rejects at the registry boundary
  (`normalizeResult` requires `{ kind: 'success' | 'error', text }`). Every invocation threw a
  `TypeError`; the command now returns a proper `CommandResult`.
- **Sessions could become unreadable.** The mode was appended as a bespoke `sandbox-env/mode` event;
  event types outside `KNOWN_SESSION_EVENT_TYPES` are rejected on read unless marked `ignorable`, and
  `Session.append` cannot set that marker. State now goes through
  `appendPluginRecord(session, 'plugin:sandbox-router/mode', …)`, with a memory-only fallback and a
  `Persistence` field in `sandbox_status`.
- **Projection registration was invalid** (missing the required `stateSchema`) and unused; it has been
  removed rather than faked.
- **Tool arguments were unvalidated** — dsh validates output schemas, not input arguments. `sandbox_exec`
  now rejects an empty `command`, a non-string `cwd` and an out-of-range `timeoutMs` before touching a
  backend.
- Output capture is now measured in **UTF-8 bytes**, not characters: a CJK-heavy stream can no
  longer occupy three times the configured budget.
- `systemPrompt` fragments are resolved **per session** (`text(context)`); previously the model could
  be told "off" while the session was on.
- Nullable output fields use `oneOf` instead of a `type` array — the dsh schema subset rejects union
  type arrays, which would have failed at registration time.
- Configuration validation now rejects duplicate backend ids, out-of-range `timeoutMs` / `maxBytes`,
  an unknown `defaultMode` and a non-string `workRoot` at load time.
- Every execution result names its isolation level (`[wsl/vm]`), so `first-ready` selection is visible
  without an extra call.

### Tooling

- `npm run lint` — zero-dependency syntax check over `src`/`test`/`scripts`/`tools`, wired into CI.
