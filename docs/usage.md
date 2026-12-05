# 使用指南

装好之后，日常只会用到四个东西：三个工具 + 一个命令。

---

## `/sandbox` —— 开关

```text
/sandbox            # 看当前状态
/sandbox on         # 本会话开启
/sandbox off        # 本会话关闭（会压过目录规则）
/sandbox auto       # 回到自动判定（按工作目录）
```

状态只有三个值：`on` / `off` / `auto`。判断顺序：

```
1. 会话里显式设过 on/off  → 用它
2. 会话工作目录在 workRoot 下 → auto 时自动开
3. 都没有 → 用配置里的 defaultMode
```

**为什么 `off` 会压过目录规则**：你在 `D:\work\x` 里说"关掉"，如果目录规则还能把它打开，那这个"关"就没意义。

---

## `sandbox_exec` —— 执行

```json
{
  "command": "npm test",
  "cwd": "D:\\work\\proj",
  "timeoutMs": 120000
}
```

返回：

```json
{
  "exitCode": 0,
  "stdout": "…",
  "stderr": "…",
  "truncated": false,
  "durationMs": 812,
  "backendId": "wsl",
  "isolation": "vm"
}
```

要点：

- **非零退出不是错误**：命令失败会正常返回 `exitCode: 1`，不会抛异常
- **超时与取消**：`exitCode` 为 `null`，结果里能看到被截断的原因
- **输出上限**：stdout / stderr 各自最多 256 KB（UTF-8 字节），超了标 `truncated: true`
- **工具不存在时**：环境关掉后，模型调用会得到 `unknown tool "sandbox_exec"`

`cwd` 用 **Windows 路径**写，插件会自己映射成 `/mnt/d/...`。不传就用 `workRoot`。

---

## `sandbox_mode` —— 给模型用的开关

和 `/sandbox` 等价，但走工具调用。适用场景：用户说"开一下沙箱"，模型自己调。

```json
{ "mode": "on" }
```

---

## `sandbox_status` —— 状态与体检

```json
{
  "mode": "on",
  "source": "session",
  "strategy": "first-ready",
  "activeBackend": "wsl",
  "capacity": "vm/mounted",
  "persistence": "record",
  "failed": ""
}
```

三个值得看的字段：

- `capacity`：**真实隔离等级**（`vm` / `container` / `remote` / `process`）
- `strategy`：自动选后端时，它告诉你规则是什么
- `failed`：后端探测失败的原因，逐条列出

---

## 界面

插件带一个浏览器半边（Web / 桌面版都生效）：

**输入框左侧的「沙箱」胶囊**

```
[ ● 沙箱 · 关  ▾ ]        ← 关
[ ● 沙箱 · wsl ▾ ]        ← 开，当前后端 wsl
```

- 点**主体**：开 / 关
- 点**箭头**：展开菜单，可以给「本会话」指定后端（wsl / docker / ssh），或选「跟随配置顺序」
- 菜单底部会显示失败原因（比如 `WSL_NOT_AVAILABLE`），不用去翻日志

状态不自己存：每次展开和切换后都向宿主读一次 `/sandbox` 与 `/sandbox backends`，所以界面不会和会话真实状态脱节。

**设置页**

插件声明了配置表单，dsh 会自动生成可编辑字段：

| 字段 | 作用 |
|---|---|
| 策略 | `first-ready`（按顺序探测）或 `fixed`（钉死一个） |
| 后端列表 | 每项可填 `distro`（WSL）、`image`（Docker）、`host`（SSH） |
| 工作目录 | 在此目录下的会话自动开启 |
| 默认模式 | `auto` / `on` / `off` |
| 超时、输出上限 | 单条命令的时间与字节预算 |

改完写进 profile 配置，**对之后的新会话生效**；当前会话请用胶囊或 `/sandbox`。

界面能做的和命令行完全等价——headless 场景不依赖 UI。

## 典型用法

### 跑一次性的 Linux 命令

```text
/sandbox on
在沙箱里 apt install -y jq && jq --version
```

注意：`docker` 后端每条命令都是新容器，装的东西**下一条命令就没了**；`wsl` 后端是常驻的，装了就一直在。

### 让某个项目默认在沙箱里

把 `workRoot` 指向项目父目录，之后在该目录下的会话自动开启：

```yaml
policy:
  workRoot: 'D:\\work'
```

### 需要可复现的环境

用 Docker 后端并钉死镜像：

```yaml
environment:
  strategy: fixed
  backend: docker
  backends:
    - id: docker
      image: node:22-bookworm
```

`fixed` 的含义是：这个后端不可用就直接报错，**不会悄悄换别的**。

---

## 和权限预设的关系

dsh 自己的 `/permission`（`read-only` / `workspace-write` / `danger-full-access`）管的是**能写哪里**；这个插件管的是**在哪台机器里跑**。两者独立。

常见组合：

| 权限 | 环境 | 结果 |
|---|---|---|
| `workspace-write` | `off` | 和不用插件一样（推荐默认） |
| `workspace-write` | `on` | 命令进 Linux，只能写工作区 |
| `read-only` | `on` | Linux 里只读 —— 但 **automount 开着时仍能读宿主**，别把"只读"当隔离 |

---

## 下一步

- 配置项：[configuration.md](configuration.md)
- 选后端：[backends.md](backends.md)
- 边界与风险：[security.md](security.md)
