# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Repository skeleton: license, notice, editor config, CI workflow.
- Backend interface (`probe` / `run` / optional `create`) with explicit capability declarations.

## [0.1.0] - TBD

### Added

- `sandbox_exec`, `sandbox_mode`, `sandbox_status` tools.
- `/sandbox on|off|auto` command.
- Session-scoped environment mode (`sandbox-env/mode` event + `sandboxEnvMode` projection).
- `local` and `wsl` backends; `first-ready` and `fixed` routing strategies.
- System prompt fragment stating the active backend and its isolation level.
