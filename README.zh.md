# dsh-sandbox-router

> **开发中 —— v0.1.0 尚未发布。** 接口、目录与文档边写边公开。

[English](README.md) · [中文](README.zh.md)

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（`dsh`）的**可选开启、多后端执行沙箱**。

它回答权限预设回答不了的那个问题：**命令在哪台机器里跑。**

官方已有的是「能写哪里」：

| 轴 | 取值 | 归属 |
|---|---|---|
| 权限轴 | `read-only` / `workspace-write` / `danger-full-access` | dsh 核心（已有） |
| **环境轴** | `host` / `wsl` / `docker` / `ssh` | **本插件** |

两轴正交：关掉沙箱不会削弱权限策略，最坏情况就是回到今天。

## 状态

| 阶段 | 状态 |
|---|---|
| 仓库骨架、许可、CI | 完成 |
| 后端接口 + 路由 | 完成 |
| `local` / `wsl` 后端 | 完成 |
| 单元测试（69 条） | 完成 —— `node --test` |
| 集成测试（真 WSL/Docker/SSH） | 已写，用 `DSH_SANDBOX_INTEGRATION=1` 开启 |
| `docker` / `ssh` 后端 | 完成（0.1.0 即带，需显式选用） |
| 每任务一次性环境 | 计划 0.3.0 |

## 为什么不是「替换 shell 执行器」

社区已有插件这么做了（见 `docs/decisions/0002-*`）。替换 `ctx.shell` 是**全局单开关**：装上之后每条命令都改道。本项目不动官方 `bash`/`pwsh`，只增加一个**显式开关**的环境轴——默认关闭，关闭时零上下文成本。

## 设计原则

1. **可选、从不静默**：绝不自动回落到无隔离后端；`local` 必须显式点名。
2. **能力诚实**：每个后端声明隔离等级与文件语义，并原样出现在 `sandbox_status` 与模型提示里。
3. **零运行时依赖**：只用 Node 内置测试运行器与 `node:*`。
4. **不装任何东西也能开发**：执行层接受注入的 transport，全部测试无需 WSL / Docker / SSH。

## 文档

- [docs/architecture.md](docs/architecture.md) — 两轴模型、状态模型、`when` 的两条铁律
- [docs/compatibility.md](docs/compatibility.md) — dsh 版本、前置条件、失败文案
- [docs/security.md](docs/security.md) — 威胁模型与**明确不承诺什么**
- [docs/decisions/](docs/decisions/) — 架构决策记录

## 许可

MIT。社区插件，与 DeepSeek 官方无隶属关系，详见 [NOTICE](NOTICE)。
