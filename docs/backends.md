# 选哪个后端

一句话：**Windows 上优先 WSL**；要可复现选 Docker；有现成机器选 SSH；`local` 只在明确知道自己在干什么时用。

---

## 对比

| | `wsl` | `docker` | `ssh` | `local` |
|---|---|---|---|---|
| 隔离等级 | **vm** | container | remote | **process（无隔离）** |
| 文件 | 挂载 `/mnt/<盘符>` | 挂载到 `/workspace` | 不共享 | 就是宿主 |
| 需要 | WSL2 + 发行版 | Docker Desktop | 免密 SSH | 无 |
| 命令装的东西 | **保留** | 每条命令重建 | 保留在远端 | 保留在宿主 |
| 启动开销 | 快 | 每条命令一个容器 | 看网络 | 最快 |
| 适合 | 日常开发 | 可复现构建 | 借别人的机器 | 测试、明确要宿主 |

---

## wsl（推荐）

```yaml
environment:
  backends:
    - id: wsl
      distro: Ubuntu-24.04
```

- 命令通过 `wsl.exe -d <distro> --cd <映射后的路径> -- bash -lc "<命令>"` 执行
- 宿主路径 `D:\work\x` 在 Linux 里是 `/mnt/d/work/x`
- 装包、编译、改 dotfile 都会**留在发行版里**
- 想换发行版：`wsl -l -v` 看名字，填到 `distro`

注意：`automount` 开着时 Linux 能读你的所有盘。要读隔离就进发行版关掉，见 [security.md](security.md)。

---

## docker

```yaml
environment:
  strategy: fixed
  backend: docker
  backends:
    - id: docker
      image: node:22-bookworm
```

- 每条命令一个容器，`--rm` 跑完即毁
- 工作区以 `<cwd>:/workspace` 挂进去，所以 `cwd` 必填
- **镜像要先 pull**，否则第一条命令容易超时
- 想要固定工具链就自己 build 镜像，别在命令里 `apt install`

---

## ssh

```yaml
environment:
  backends:
    - id: ssh
      host: dev@10.0.0.5
```

- 只负责执行，**不会把你的项目同步过去**
- 用 `BatchMode=yes`，所以密码登录会直接失败而不是卡住
- 适合"这台机器上已经有代码和依赖，我只是想借它的算力"

---

## local

```yaml
environment:
  strategy: fixed
  backend: local
  backends:
    - id: local
```

- 就是你的 Windows 宿主，没有任何隔离
- 只允许在 `fixed` 里显式指定，防止"沙箱挂了就偷偷在宿主跑"
- `sandbox_status` 会显示 `capacity: process/shared`，一眼能看出没隔离

---

## 自动选择是怎么工作的

`strategy: first-ready` 会按 `backends` 的顺序探测，用第一个可用的；全都不可用就报 `SANDBOX_NO_BACKEND`，并把每个后端失败的原因列出来：

```text
wsl: WSL_NO_DISTRO (wsl --install -d Ubuntu-24.04); docker: DOCKER_NOT_RUNNING
```

探测结果缓存 30 秒，所以不会每条命令都去查一遍。
