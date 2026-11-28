# Documentation

Start with whichever question you actually have.

| You are asking… | Read |
|---|---|
| "What is this and should I install it?" | [../README.md](../README.md) |
| "How do I turn it on and use it?" | [configuration.md](configuration.md) |
| "Which backend should I pick, and what do they actually do?" | [backends.md](backends.md) |
| "Why is it built this way?" | [architecture.md](architecture.md) |
| "Will it work on my dsh version?" | [compatibility.md](compatibility.md) |
| "Is it safe? What does it not protect me from?" | [security.md](security.md) |
| "It broke, what now?" | [troubleshooting.md](troubleshooting.md) |
| "Why WSL2 instead of Docker? Why a new tool instead of the shell seam?" | [decisions/](decisions/) |

## Reference material

- [Architecture diagram](architecture.png) — layered view of the plugin inside dsh
  (source: [architecture.drawio](architecture.drawio), vector: [architecture.svg](architecture.svg))
- [Configuration reference](configuration.md) — every key, every default, the `auto` precedence table

## Conventions in these docs

- Statements about dsh behaviour name the file they were verified against, usually in
  [compatibility.md](compatibility.md).
- Anything the plugin deliberately does **not** do is written down rather than left implicit; see
  [security.md](security.md).
- Example configs live in [../examples/](../examples/) and are copy-pasteable.
