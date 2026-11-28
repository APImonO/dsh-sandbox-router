# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Integration tests for real backends, opt-in via `DSH_SANDBOX_INTEGRATION=1`.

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
