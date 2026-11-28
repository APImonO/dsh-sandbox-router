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
- 69 unit tests, runnable with `node --test` and no backend installed.
