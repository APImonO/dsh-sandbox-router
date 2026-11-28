# dsh-sandbox-router

**给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的可选、多后端执行沙箱。**

[English](README.md) · [中文](README.zh.md)

> **状态：尚未发布到 npm。** 0.1.0 已实现并通过 100 条单元测试；下面同时给出未来的 npm 安装方式和现在可用的本地方式。

---

## 解决什么问题

dsh 已经能决定**一个进程能写哪里**：`read-only` / `workspace-write` / `danger-full-access`。这是**权限轴**，归核心所有。

它不决定**命令在哪台机器里跑**。一条被允许写工作区的命令，仍然运行在你的 Windows 宿主上，带着你的用户身份、你的网络出口、你的文件系统。

本插件补的就是第二根轴：

| 轴 | 取值 | 归属 |
|---|---|---|
| 权限轴 | `read-only` / `workspace-write` / `danger-full-access` | dsh 核心 |
| **环境轴** | `host` / `wsl` / `docker` / `ssh` | **本插件** |

两轴正交：关掉环境轴不会削弱权限轴，最坏情况就是退回原版 dsh。

---

## 你能得到什么

- **按需获得一台真 Linux**：WSL2 发行版（VM 边界）、容器、或远程主机，且**不强依赖 Docker**。
- **显式开关**：环境关着时 `sandbox_exec` 根本不在工具表里。关掉是"不存在"，不是"建议别用"——零上下文成本，硬调会得到 `unknown tool`。
- **隔离强度说实话**：每个后端都要声明 `isolation`（`vm` / `container` / `process` / `remote`）和文件语义，这些事实出现在 `sandbox_status` 与系统提示里。
- **零第三方运行时依赖**：只用 `node:*`，外加一个可选的 peer 动态导入 `@deepseek-ai/dsh-session`（缺了就退化成仅内存，不报错）。
- **不装任何东西也能开发**：执行层接受注入的 spawn，100 条单测在没装 WSL / Docker / SSH 的机器上照跑。

---

## 快速开始

### 前置条件

| 后端 | 需要 |
|---|---|
| `wsl`（默认） | Windows 10/11 + WSL2 + 一个发行版：`wsl --install -d Ubuntu-24.04`，然后重启 |
| `docker` | Docker Desktop 运行中（WSL2 后端），镜像已拉取 |
| `ssh` | 可达的 POSIX 主机 + 密钥登录 |
| `local` | 什么都不需要——也不提供隔离，必须显式指定 |

### 安装（本地方式，现在可用）

```bash
git clone https://github.com/APImonO/dsh-sandbox-router.git
cd dsh-sandbox-router
node --test            # 100 通过，6 跳过（集成测试）
```

然后接进某个 dsh profile，用 CLI：

```bash
dsh plugin --profile desktop add link:D:/path/to/dsh-sandbox-router
```

或者手写 `cordis.patch.yml`：

```yaml
- insert:
    - id: sandbox-router
      name: dsh-sandbox-router
      config:
        strategy: first-ready
        workRoot: 'D:\\dsh\\work'
        backends:
          - id: wsl
            distro: Ubuntu-24.04
```

重启 dsh。发布到 npm 之后，`link:` 那种写法会换成 `dsh plugin add dsh-sandbox-router`。

### 第一次使用

```text
你   ▸ 在 linux 里跑一下测试
dsh  ▸ （工具表里还没有 sandbox_exec）
       我现在没有 Linux 执行通道。说「/sandbox on」打开沙箱，
       之后的命令会跑在 WSL 里，Windows 侧的命令仍然用 pwsh。

你   ▸ /sandbox on
dsh  ▸ Sandbox: on (source: session)

你   ▸ 现在跑
dsh  ▸ [sandbox_exec] npm test → 42 passing（退出码 0 · 1.8s）
```

`/sandbox off` 关掉；`/sandbox auto` 回到"按目录自动判定"。

---

## 后端

| 后端 | 隔离 | 文件 | 依赖 | 什么时候用 |
|---|---|---|---|---|
| `wsl` | **vm** | 挂载（`/mnt/<盘符>`） | WSL2 + 发行版 | Windows 上的默认选择 |
| `docker` | container | 挂载 | Docker Desktop | 需要可复现镜像 |
| `ssh` | remote | remote | sshd + 密钥 | 在另一台机器跑 |
| `local` | **process** | 共享 | — | 测试，或"我就要在本机跑" |

选择方式是有序探测（`strategy: first-ready`）或钉死（`strategy: fixed`），探测结果缓存 30 秒。

**`local` 被禁止出现在 `first-ready` 列表里**——静默回落到无隔离后端，是本项目唯一拒绝发货的失败模式。

写自己的后端、以及每个后端的细节：[docs/backends.md](docs/backends.md)。

---

## 工具

| 工具 | 签名 | 说明 |
|---|---|---|
| `sandbox_exec` | `{ command, cwd?, timeoutMs? }` → `{ exitCode, stdout, stderr, truncated, durationMs, backendId }` | 仅环境开启时可见 |
| `sandbox_mode` | `{ mode: 'on' \| 'off' \| 'auto' }` → `{ mode, source, effective }` | 永远可见，防止开关失联 |
| `sandbox_status` | `{}` → `{ mode, source, effective, activeBackend, capacity, failed }` | 永远可见，含真实隔离等级 |
| `/sandbox` | `on` / `off` / `auto` / 空 | `sandbox_mode` 的斜杠命令等价物 |

**非零退出是结果，不是错误。** 超时与中止返回 `exitCode: null` 并带 `timedOut` / `aborted`；输出**每个流各按 256 KB 的 UTF-8 字节数**截断（不是字符数——中文流不会因此超预算三倍），命中上限时标 `truncated: true`。每条结果的末尾都会写明后端与隔离等级：

```text
[stdout…]
[wsl/vm] exit code 0 · 812ms
```

---

## 配置

一份配置，五个区。0.1.0 的扁平键仍然能用，但分区写法更适合长期生长：

```yaml
- id: sandbox-router
  name: dsh-sandbox-router
  config:
    version: 1
    environment:                 # 哪个后端执行
      strategy: first-ready      # 或 "fixed"
      backends:
        - id: wsl
          distro: Ubuntu-24.04   # null = 唯一发行版时自动识别
        - id: docker
          image: ubuntu:24.04
    policy:                      # 什么时候开启
      defaultMode: auto          # on | off | auto
      workRoot: 'D:\\dsh\\work'
    limits:
      timeoutMs: 120000
      maxBytes: 262144           # 每个流，UTF-8 字节
    provisioning:                # 现在声明，0.2 生效
      profile: dev
    network:                     # 现在声明，0.3 生效
      egress: full
```

全部键位、扁平→分区的迁移表、以及**哪些东西注定不能写在这里**（`/etc/wsl.conf`、`.wslconfig`、权限轴）：[docs/configuration.md](docs/configuration.md)。

---

## 与既有方案的区别

| | `dsh-shell-wsl`（已有） | **dsh-sandbox-router** |
|---|---|---|
| 机制 | 替换 `ctx.shell` | 新增显式工具，`bash`/`pwsh` 不动 |
| 开关 | 无，装上即常开 | 按会话、按目录 |
| 后端 | 只有 Docker | WSL2 / Docker / SSH / local |
| 是否必需 Docker | 是 | 否 |
| 面向版本 | `0.1.0-rc.6` | `0.2.2-rc.5+` |
| 文件工具 | 被搬进容器 | 不变（仍是 Windows 路径） |

如果你想让每条命令都进容器、并且本来就在跑 Docker，那个插件是合理选择。本项目走的是另一头的取舍：**保留宿主工具，需要时才借一台 Linux。**

---

## 安全

把任何不可信的东西交给它之前，先读 [docs/security.md](docs/security.md)。一句话版：

- 它防的是**事故和不可信的项目代码**，不是针对你的定向攻击。
- 决定隔离的是**挂载**，不是标签：`automount` 开着时，Linux 能读 `/mnt/c`。
- 没有任何网络策略，所有后端默认可自由出网。
- `local` 的隔离等级是 `process`——它就是宿主。

---

## 开发

```bash
node --test                                  # 单测，不需要任何后端
$env:DSH_SANDBOX_INTEGRATION = '1'; node --test test/integration   # 真后端（Windows）
```

架构：[docs/architecture.md](docs/architecture.md) · 兼容性：[docs/compatibility.md](docs/compatibility.md) ·
排障：[docs/troubleshooting.md](docs/troubleshooting.md) · 决策记录：[docs/decisions/](docs/decisions/)

## 许可

MIT。社区插件，与 DeepSeek 官方无隶属关系，详见 [NOTICE](NOTICE)。
