# Contributing

## Run the tests

```bash
node --test
```

That is the whole setup. There are no dependencies to install, and **no backend is required**: every
test injects a fake spawn or a fake child process, so the suite runs on a machine with no WSL, no
Docker and no SSH.

Integration tests (real backends) live under `test/integration/` and are gated:

```bash
# WSL only, opt-in
$env:DSH_SANDBOX_INTEGRATION = '1'
node --test test/integration
```

## Adding a backend

1. Create `src/backends/<id>.js` exporting `createXBackend({ ... })`.
2. Declare `capabilities` honestly: `isolation`, `filesystem`, `network`, `persistence`, `lifecycle`,
   `requires`. If you cannot state the isolation level, do not add the backend.
3. Implement `probe(signal)` so it **returns** `{ ready, reason, hint }` instead of throwing.
4. Implement `run(spec)` using `runCommand` from `../exec.js` so timeouts, truncation and abort behave
   identically everywhere.
5. Add it to `FACTORIES` in `src/index.js`.
6. Add tests that never spawn a real process (see `test/backends.test.mjs`).

## Rules that are not negotiable

- `when` must never throw and must never spawn. A throw aborts step preparation; a spawn costs the
  user 200–500 ms on every model step.
- The `local` backend must stay out of `first-ready` candidate lists. Silent fallback to an
  unisolated backend is the one failure mode we refuse to ship.
- Capability declarations must stay accurate. Overstating isolation is a bug, not marketing.

## Commit messages

Conventional-ish prefixes: `feat:`, `fix:`, `docs:`, `test:`, `chore:`. Keep the subject under 72
characters.

## Pushing in restricted networks

If `git push` cannot reach `github.com:443`, use `tools/push-via-api.mjs` (requires an authenticated
`gh`; it creates the same commit through the REST API):

```bash
node tools/push-via-api.mjs --repo owner/name --message "feat: ..."
```

## Where things live

- **User documentation**: `docs/` — getting-started, usage, configuration, backends, troubleshooting,
  security, FAQ
- **Design and the structure diagram**: `docs/architecture.md`
- **Tests**: `test/` — every test injects a fake spawn, so the suite runs with no backend installed
- **Backend contract** (how to add one): the “Adding a backend” section above
