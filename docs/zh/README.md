# Crucix 简体中文版 · 交付文档索引

当前交付版本：tag `v2.0.0-zh.10` → 提交 `ebfda3b`（版本链见 [`CHANGES.md`](CHANGES.md) 开头）
上游基线：`3db7068`（calesthio/Crucix，**英文原版，不含汉化**）

## 阅读顺序

| # | 文档 | 内容 | 读者 |
|---|---|---|---|
| 1 | [`INSTALL-zh.md`](INSTALL-zh.md) | 获取（快照/补丁）、安装、启动、停止、切换语言、日志、故障排查、更新、AIHOT 接入配置 | 使用者 |
| 2 | [`DATA-RETENTION-zh.md`](DATA-RETENTION-zh.md) | 数据位置、增长实测、清理与备份、AIHOT 仅进程内缓存与删除同步 | 运维 |
| 3 | [`CHANGES.md`](CHANGES.md) | 变更文件清单、依赖升级、行为变更（B-01…B-44） | 评审 |
| 4 | [`T5-test-report.md`](T5-test-report.md) | 测试明细、告警/简报中英样例、视图矩阵、按轮次区分的数据源状态、验收对照 | 评审 |
| 5 | [`T1-baseline.md`](T1-baseline.md) | 提交号、精确环境、依赖审计决定 | 评审 |
| 6 | [`T2-original-verification.md`](T2-original-verification.md) | **原版**运行验证：数据就绪、降级、15 分钟刷新、监听地址 | 评审 |
| 7 | [`T3-text-inventory.md`](T3-text-inventory.md) | 词条清单、保留英文清单、术语表、视图矩阵 | 评审/后续翻译 |
| 8 | [`T6-baseline-zh.md`](T6-baseline-zh.md)、[`T6-feasibility.md`](T6-feasibility.md) | 第二阶段的**前置**材料：字段流、6 处截短点、可见集合、可行性结论（取值固定在 `zh.1`） | 评审/后续翻译 |
| 9 | [`T6-model-benchmark-zh.md`](T6-model-benchmark-zh.md) | 4 个候选模型的对照实测、提示词取舍、哪些错误被修复到哪一层 | 评审 |
| 10 | [`T10-test-report.md`](T10-test-report.md) | 第二阶段验收：实时翻译的时序、性能、中英对照样本 | 评审 |
| 11 | [`T11-T14-report.md`](T11-T14-report.md) | 第三阶段验收：上证指数与恒生指数 | 评审 |
| 12 | [`aihot-integration/Plan.md`](aihot-integration/Plan.md)、[`aihot-integration/Tasks.md`](aihot-integration/Tasks.md) | 第四阶段「接入 AIHOT 中文 AI 资讯」方案与实施步骤（v2.1，已实施 · 已验收） | 评审/实施 |
| 13 | [`Plan.md`](Plan.md)、[`Task.md`](Task.md) | 原始计划与任务拆分（首期至第三阶段审核基线） | 存档 |

> 第 8–11 项是阶段报告，正文固定在各自的验收时点，不随版本回填；后续变化一律以 `CHANGES.md` 对应章节为准。

## 仓库结构

本仓库是 `calesthio/Crucix` 上游 `3db7068` 的简体中文维护分支，采用 AGPL-3.0 许可证并保留原作者署名。

- 仓库根目录 — 代码（含新增测试与 `locales/zh.json`）
- `docs/` — 上游原有截图（英文版 README 引用）
- `docs/zh/` — 本目录，简体中文维护文档
- `macos-menu/` — macOS 菜单栏应用源码（Swift + 图标资源 + 构建脚本）

交付快照（`*.tar.gz`）、相对上游的补丁（`*.patch`）与验收截图因体积较大未纳入公开仓库，仅在本地工作区保留；需要时可按 [`CHANGES.md`](CHANGES.md) 的版本链与提交号重建。

## 一句话结论

简体中文界面已覆盖仪表盘、加载页、信号说明、地图弹窗、API 错误提示，以及**内置告警与简报**（`/status`、`/brief`、`/help`、`/mute`、`/alerts`、规则兜底告警、Discord 嵌入）；
服务默认仅监听本机；自动化测试 **458 项（457 通过、1 项因缺少可选 LLM 凭据跳过、0 失败）**；依赖审计 0 漏洞；
数据源 28/29（唯一失败项 GDELT 受上游按出口 IP 限流，已改为收到 429 立即失败并显示「上游限流」，sweep 由 30 s 降至 18 s），OFAC 已从 30 s 超时修复为 3.7 s 完成；
第五轮（F26–F29）修复重连版本缺口、翻译配置入口校验与 delta 阈值语义，见 [`CHANGES.md`](CHANGES.md) 第 17 章；
第四阶段（`v2.0.0-zh.10` / `ebfda3b`）以非注册式采集 + 独立面板 + 默认关闭方式接入 AIHOT 中文 AI 资讯（D1–D12 全部闭环，D12=甲，29 源计数不变，AIHOT 正文仅进程内存不落盘），见 [`CHANGES.md`](CHANGES.md) 第 18 章与 [`aihot-integration/Plan.md`](aihot-integration/Plan.md)。
本分支已按 AGPL-3.0 要求保留上游署名；完整演进历史与版本 tag 在 GitHub 推送准备时按维护者决定压缩为单个初始提交，版本链与提交号仍以 [`CHANGES.md`](CHANGES.md) 文字记录为准。
