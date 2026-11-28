# 文档

按你现在想做的事选一篇。

| 你现在想… | 看这篇 |
|---|---|
| 装上并跑通第一条命令 | [getting-started.md](getting-started.md) |
| 搞清楚 `/sandbox on/off/auto` 到底怎么判断 | [usage.md](usage.md) |
| 改配置（超时、输出上限、工作目录…） | [configuration.md](configuration.md) |
| 决定用 WSL 还是 Docker 还是 SSH | [backends.md](backends.md) |
| 报错了，想快点修好 | [troubleshooting.md](troubleshooting.md) |
| 知道它到底能防什么、不能防什么 | [security.md](security.md) |
| 看它内部怎么组织的（两轴模型、结构图） | [architecture.md](architecture.md) |
| 常见疑问 | [faq.md](faq.md) |

## 一句话概括

- **它管什么**：命令跑在哪台机器里（WSL2 / Docker / SSH / 本地）
- **它不管什么**：文件权限（那是 dsh 的 `/permission`）、网络策略、抗攻击

## 参与开发

代码结构、测试方式、加后端的写法见 [CONTRIBUTING.md](../CONTRIBUTING.md)。
