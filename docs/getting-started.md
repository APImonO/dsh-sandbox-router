# 快速开始

十分钟内让 `sandbox_exec` 出现在你的工具表里。

---

## 1. 先确认你要用它做什么

这个插件解决一件事：**让某些命令跑在另一个环境里**（WSL2、Docker、SSH），而不是直接跑在你的 Windows 宿主上。

它**不适合**这些场景：

- 你只是想跑 PowerShell —— 用官方 `pwsh` 工具就行
- 你需要强隔离或防外传 —— 见 [security.md](security.md)，它明确不提供这些
- 你在 Linux / macOS 上 —— 目前只支持 Windows（`os: win32`）

---

## 2. 环境要求

| 项 | 要求 |
|---|---|
| 操作系统 | Windows 10 / 11（x64） |
| dsh | `0.2.2-rc.5` 及以上，`< 0.3.0` |
| Node | 只在开发时需要（`>= 20`）；运行插件不需要你装 Node |

按后端再加：

| 后端 | 还需要 |
|---|---|
| `wsl`（推荐） | WSL2 + 一个发行版：`wsl --install -d Ubuntu-24.04`，然后重启 |
| `docker` | Docker Desktop 正在运行，镜像已 `docker pull` |
| `ssh` | 一台能免密登录的 POSIX 主机 |
| `local` | 不需要任何东西（但也没有隔离） |

检查 WSL 是否可用：

```powershell
wsl -l -v      # 应列出 VERSION 2 的发行版
```

---

## 3. 安装

> **状态提醒**：0.1.0 目前是 alpha，**还没有发布到 npm**。所以现在只能从仓库装。

```powershell
git clone https://github.com/APImonO/dsh-sandbox-router.git
cd dsh-sandbox-router
```

把它挂进你的 dsh profile（以 `desktop` 为例）：

```powershell
dsh plugin --profile desktop add link:D:/path/to/dsh-sandbox-router
```

不想用 CLI 的话，手工加到 `cordis.patch.yml`：

```yaml
- insert:
    - id: sandbox-router
      name: dsh-sandbox-router
      config:
        environment:
          backends:
            - id: wsl
              distro: Ubuntu-24.04
        policy:
          workRoot: 'D:\\dsh\\work'
```

然后**重启 dsh**（插件在启动时装配）。

---

## 4. 验证装对了

在会话里输入：

```text
/sandbox
```

应该看到类似：

```text
Sandbox: off (source: default)
```

再输入：

```text
/sandbox on
```

返回 `Sandbox: on (source: session)`，并且**从下一条消息起**，工具表里会多出 `sandbox_exec`。

让模型跑一条命令：

```text
在沙箱里执行 uname -a
```

返回里应该带 `[wsl/vm]` 前缀和退出码。

---

## 5. 日常怎么用

- **不想每次手动开**：把会话工作目录放在 `policy.workRoot` 下面（默认 `D:\dsh\work`），进这个目录就自动开
- **临时关一下**：`/sandbox off`，会同时压过目录规则
- **恢复自动**：`/sandbox auto`

完整语义见 [usage.md](usage.md)。

---

## 6. 出问题了

先看 [troubleshooting.md](troubleshooting.md)，里面按报错码列了原因和解法。

最常遇到的三个：

| 现象 | 原因 |
|---|---|
| `/sandbox` 是未知命令 | 插件没加载成功，看 dsh 日志 |
| 工具不出现 | 环境是关的，或 `when` 判定没命中 |
| `SANDBOX_NO_BACKEND` | 后端探测全挂，返回信息里会逐条写原因 |

---

## 装完想改配置？

- 配置项全部在 [configuration.md](configuration.md)
- 选哪个后端看 [backends.md](backends.md)
