# 0002 — A new tool, not a replacement for `ctx.shell`

- Status: accepted
- Date: 2026-11-28

## Context

`ctx.shell` is a single service per context: `ShellExecutor` subclasses register as `ctx.shell`, and
loading a second one throws (cordis duplicate-service behaviour). The community plugin
`dsh-shell-wsl` replaces `ctx.shell` so that the official `bash` tool transparently runs in a
container.

That design has a property we cannot accept: **it is a global switch**. Once installed, every command
goes elsewhere, and there is no per-session or per-directory way to turn it off.

## Decision

Add an explicit `sandbox_exec` tool instead of replacing `ctx.shell`. Keep `bash` and `pwsh` exactly as
they are.

## Consequences

- The environment can be toggled per session (`/sandbox on|off|auto`) and per directory
  (`workRoot`). When off, the tool is absent from the model's tool list and costs zero prompt tokens.
- The model has to choose between `pwsh` (host) and `sandbox_exec` (sandbox). This is a real cost, and
  it is why the tool description and the system-prompt fragment both state which world is active.
- File tools (`read` / `write`) keep operating on Windows paths. Unifying them into a Linux view would
  require replacing `ctx.fs` as well — deliberately out of scope for 0.1.
- If dsh later introduces an environment seam of its own, this plugin can become one provider behind
  it without changing its user-facing surface.
