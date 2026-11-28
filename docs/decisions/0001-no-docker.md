# 0001 — WSL2 is the default backend, not Docker

- Status: accepted
- Date: 2026-11-28

## Context

On Windows, the obvious way to run Linux commands is a container. The existing community plugin
`dsh-shell-wsl` does exactly that: every command becomes a `docker run` against a disposable
container with the workspace bind-mounted.

Docker Desktop is a heavy dependency: several hundred MB, a background daemon, licensing constraints
for larger organisations, and its own WSL2 integration to maintain.

## Decision

Ship the **WSL2 backend as the default**, and keep Docker as an optional adapter.

## Consequences

- Users need only WSL2 (a Windows feature) to get a real Linux environment.
- Per-command startup is a process spawn instead of a container pull/start, which is faster on a warm
  distro.
- Docker remains available for users who want reproducible images; it is a one-line config change.
- The project cannot claim "identical environment every time" by default — the distro accumulates
  state. That is what the `per-task` lifecycle in a later milestone is for.
