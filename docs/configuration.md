# 配置

一份配置，五个区。扁平写法（`strategy`、`backends`… 直接写在顶层）也仍然可用。

```yaml
- insert:
    - id: sandbox-router
      name: dsh-sandbox-router
      config:
        version: 1
        environment:          # 在哪跑
          strategy: first-ready
          backends:
            - id: wsl
              distro: Ubuntu-24.04
            - id: docker
              image: ubuntu:24.04
        policy:               # 什么时候开
          defaultMode: auto
          workRoot: 'D:\\dsh\\work'
        limits:               # 一次能花多少
          timeoutMs: 120000
          maxBytes: 262144
        provisioning:         # 里面装什么（0.2 生效）
          profile: dev
        network:              # 出网策略（0.3 生效）
          egress: full
```

写错键名会在加载时直接报错，不会静默失效。

---

## environment

| 键 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `strategy` | `first-ready` / `fixed` | `first-ready` | 按顺序试，还是钉死一个 |
| `backend` | 后端 id | 无 | `strategy: fixed` 时必填 |
| `backends` | 列表 | 空 | 候选后端，id 不能重复 |

后端各自的参数：

| 后端 | 参数 | 说明 |
|---|---|---|
| `wsl` | `distro` | 发行版名；不填且只装了一个就自动识别 |
| `docker` | `image` | 镜像名，默认 `ubuntu:24.04` |
| `ssh` | `host` | `user@host` 或 ssh 别名 |
| `local` | 无 | 无隔离，只能配在 `fixed` 里 |

> `local` 不能出现在 `first-ready` 列表里——否则"沙箱不可用"时会悄悄退化成"直接在宿主跑"。

---

## policy

| 键 | 取值 | 默认 | 说明 |
|---|---|---|---|
| `defaultMode` | `on` / `off` / `auto` | `auto` | 会话没表态时的默认 |
| `workRoot` | 路径 | 空 | 工作目录在此之下，`auto` 时会自动开启 |

`/sandbox off` 会压过 `workRoot`；`/sandbox auto` 恢复自动判定。

---

## limits

| 键 | 默认 | 范围 | 说明 |
|---|---|---|---|
| `timeoutMs` | `120000` | 1000–3600000 | 单条命令的超时（也是上限） |
| `maxBytes` | `262144` | 1024–16777216 | stdout / stderr **各自**的捕获上限（UTF-8 字节） |

---

## provisioning（0.2 生效）

现在只做校验，不会真的装东西。

| 键 | 取值 | 说明 |
|---|---|---|
| `profile` | `minimal` / `dev` / `data` / `none` | 预装包集合 |
| `packages` | 字符串数组 | 在 profile 之上追加 |
| `script` | 路径 | 自定义初始化脚本 |

## network（0.3 生效）

| 键 | 取值 | 说明 |
|---|---|---|
| `egress` | `full` / `allowlist` | 出网策略 |
| `allow` | 字符串数组 | `allowlist` 时必填且非空 |

---

## 哪些设置不在这个文件里

这点值得先知道，免得找了半天：

| 设置 | 实际在哪 | 谁生效 |
|---|---|---|
| `/etc/wsl.conf`（automount、interop） | 发行版内部 | 你，或 0.2 的 provisioning |
| `.wslconfig`（内存、CPU） | `%USERPROFILE%\.wslconfig` | 你（插件改不了） |
| 权限策略（`read-only` 等） | dsh 自己的 `/permission` | dsh 核心 |
| 会话开关（on/off/auto） | 会话记录 | `/sandbox` 或 `sandbox_mode` |

**`automount` 不是本插件的配置项**——它决定沙箱能不能读你的盘，改法是进发行版编辑 `/etc/wsl.conf`。

---

## 示例

`examples/` 目录里有四份可直接抄的配置：

| 文件 | 场景 |
|---|---|
| `minimal-wsl.yml` | 只用 WSL，按目录自动开 |
| `wsl-with-docker-fallback.yml` | WSL 优先，不行退 Docker |
| `docker-only.yml` | 固定 Docker，不可用就报错 |
| `local-no-isolation.yml` | 显式无隔离（测试用） |
| `unified-config.yml` | 五个区都写满的完整示例 |
