# 常见问题

## 它和 dsh 的权限预设是什么关系？

两件事，互不替代：

- **权限预设**（`/permission`）决定**一个进程能写哪里**
- **这个插件**决定**命令在哪台机器上跑**

关掉环境不会放宽权限；开着环境也不等于更安全。两者可以任意组合，组合后果见 [usage.md](usage.md#和权限预设的关系)。

## 和 `dsh-shell-wsl` 有什么区别？

那是一个已有插件，做法是**替换 shell 执行器**：装上之后每条 bash 命令都进容器。取舍不同：

| | dsh-shell-wsl | 本插件 |
|---|---|---|
| 开关 | 装上即常开 | `/sandbox on\|off`，默认关 |
| 依赖 | 必须 Docker Desktop | 只用 WSL2 也可以 |
| 后端 | 只有 Docker | WSL2 / Docker / SSH / 本地 |

如果你要"每条命令都进容器"，用那个；如果你要"需要时才借一台 Linux"，用这个。

## 关掉之后模型还能调用吗？

不能。环境关掉时 `sandbox_exec` **不在工具表里**，模型看不到它。强行调用会得到 `unknown tool "sandbox_exec"`。

这是有意设计的：看不见 = 不占上下文 = 不会误用。

## 为什么用 Docker 后端时，上一条命令装的东西没了？

因为每条命令都是 `docker run --rm`，跑完容器就销毁。要保留就换 `wsl` 后端，或自己 build 一个预装好依赖的镜像。

## 支持 macOS / Linux 吗？

目前不支持，包声明了 `os: ["win32"]`。核心逻辑与平台无关，但目前只有 Windows 后端实现。

## `npm install` 装不了？

因为**还没发布到 npm**（0.1.0 是 alpha）。

但不用等：`dsh plugin` 会把参数转发给 pnpm，所以可以直接从 GitHub 装：

```powershell
dsh plugin --profile web add github:APImonO/dsh-sandbox-router
```

`desktop` profile 是例外——CLI 管不了它，见 [getting-started.md](getting-started.md#3-安装)。

## 会不会误删我的文件？

不会——但前提是你理解它的边界：

- 命令跑在沙箱里，删的是沙箱内的路径
- **但** `automount` 开着时，Linux 能通过 `/mnt/c` 访问你的磁盘
- `local` 后端就是宿主，删什么都是真的

所以：**关掉 automount 才是文件隔离**，见 [security.md](security.md)。

## 为什么标 alpha？

三个原因，都写在 [README](../README.md) 里：

1. 单元测试过了，但**真实后端还没验证**
2. 没有发布到 npm
3. 接口可能在小版本内变动

## 怎么卸载？

```powershell
dsh plugin --profile <name> remove dsh-sandbox-router
```

然后重启 dsh。会话里已经写入的模式记录会保留，但不影响其他功能。

## 能同时用两个后端吗？

不能在一个调用里选两个。`environment.backends` 是有序候选列表，`first-ready` 用第一个可用的；想固定某个后端就用 `strategy: fixed`。
