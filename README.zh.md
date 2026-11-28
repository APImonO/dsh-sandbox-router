# dsh-sandbox-router

**按需跑 Linux 命令，不用离开你的 Windows 工具链。**

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的可选执行环境插件。

[English](README.md) · [中文](README.zh.md)

> **Alpha 阶段。** 单元测试通过（100 条），但**真实 WSL / Docker / SSH 后端尚未验证**，也还没发布到 npm。
> 目前请从仓库安装。

---

## 解决什么问题

dsh 已经能决定**一个进程能写哪里**：`read-only` / `workspace-write` / `danger-full-access`。
但它不决定**命令在哪台机器上跑**。一条被允许写工作区的命令，仍然跑在你的 Windows 宿主上，带着你的网络、你的凭据、你的文件系统。

这个插件补的就是第二根轴：

| 轴 | 取值 | 归属 |
|---|---|---|
| 权限轴 | `read-only` / `workspace-write` / `danger-full-access` | dsh 核心 |
| **环境轴** | `host` / `wsl` / `docker` / `ssh` | **本插件** |

两者独立。关掉环境不会放宽权限。

---

## 安装

前置：Windows、dsh `0.2.2-rc.5`–`0.2.x`，以及一个后端——多数人用 WSL2（`wsl --install -d Ubuntu-24.04`，然后重启）。

```powershell
dsh plugin --profile web add github:APImonO/dsh-sandbox-router
```

`dsh plugin` 会把参数转发给 pnpm，所以**不用等 npm 发布**也能装。装完按
[快速开始](docs/getting-started.md#装完还要加一段配置) 加一段配置，然后重启 dsh。

> `desktop` profile 由 Electron 独占，CLI 拒绝管理它——请用 `web`，或在应用内置的命令运行时里装。

然后：

```text
/sandbox on         # 之后命令可以进 Linux
/sandbox            # 看当前状态
/sandbox off        # 回到宿主
```

完整步骤：[docs/getting-started.md](docs/getting-started.md)

---

## 你能得到什么

| | |
|---|---|
| **显式开关** | `/sandbox on\|off\|auto`，按会话、按目录。关掉时工具**不在工具表里**——零上下文成本，硬调会得到 `unknown tool`。 |
| **四个后端** | `wsl`（VM）、`docker`（容器）、`ssh`（远程）、`local`（无隔离，仅显式）。 |
| **诚实声明** | 每个后端必须写明隔离等级，这个值会出现在 `sandbox_status` 和系统提示里。 |
| **有界执行** | 单命令超时、按字节的输出上限、取消处理。 |
| **零第三方运行时依赖** | 只用 `node:*`，外加一个可选的 `@deepseek-ai/dsh-session` peer 导入。 |

---

## 文档

| | |
|---|---|
| [快速开始](docs/getting-started.md) | 安装、第一条命令、验证 |
| [使用指南](docs/usage.md) | `/sandbox` 语义、三个工具、典型用法 |
| [配置](docs/configuration.md) | 全部键位，以及哪些东西**故意**不在这里 |
| [后端](docs/backends.md) | 该选哪个，为什么 |
| [排障](docs/troubleshooting.md) | 现象 → 原因 → 修法 |
| [安全](docs/security.md) | 威胁模型，以及**不承诺什么** |
| [架构](docs/architecture.md) | 两轴模型与结构图 |
| [常见问题](docs/faq.md) | 大家真会问的那些 |

---

## 与既有方案的区别

| | `dsh-shell-wsl` | **本插件** |
|---|---|---|
| 机制 | 替换 `ctx.shell` | 新增显式工具，`bash`/`pwsh` 不动 |
| 开关 | 无，装上即常开 | 按会话、按目录 |
| 后端 | 只有 Docker | WSL2 / Docker / SSH / local |
| 是否必需 Docker | 是 | 否 |

如果你想让每条命令都进容器、并且本来就在跑 Docker，那个插件是合理选择。本项目走的是另一头：
**保留宿主工具，需要时才借一台 Linux。**

---

## 安全 —— 信任它之前请先读

它防的是**事故和不可信的项目代码**，不是针对你的定向攻击。

- 决定隔离的是**挂载**，不是标签：`automount` 开着时 Linux 能读 `/mnt/c`
- 没有任何网络策略，所有后端默认可自由出网
- `local` 的隔离等级是 `process`——它就是宿主

细节：[docs/security.md](docs/security.md)

---

## 参与开发

```bash
node --test          # 100 条单测，不需要任何后端
```

代码结构、怎么加后端、设计约束：[CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可

MIT。社区插件，与 DeepSeek 官方无隶属关系，详见 [NOTICE](NOTICE)。
