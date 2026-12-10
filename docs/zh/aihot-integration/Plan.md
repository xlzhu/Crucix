# Crucix 接入 AIHOT（aihot.news）· 开发计划

> **状态：已实施 · 已验收（A0–A9 全部完成；v2.0.0-zh.10 / ebfda3b；D1–D12 全部确认，D12=甲）**
> 版本：v2.1 ｜ 编制日期：2026-11-14 ｜ 最近更新：2026-11-21 ｜ 适用范围：第四阶段「接入 AIHOT 中文 AI 资讯」
> **实施与交付已完成：A0–A9 全部通过，交付版本 `v2.0.0-zh.10` / `ebfda3b`，测试 458 项（457 通过 / 1 跳过 / 0 失败），交付快照与补丁已落盘 `docs/delivery/` 并完成干净解包复跑与独立驱动器演练验证。**
> 下文保留为方案设计与验收口径基线；实际实施与交付证据见 `docs/CHANGES.md` 第 18 章。

---

## 0. 文档关系与基线

| 项目 | 内容 |
|---|---|
| 目标站点 | `https://aihot.news/agent`（Agent 接入说明页），实际数据入口为 `https://aihot.news/api/v1/*` |
| 本文定位 | 独立于 `docs/Plan.md` 与 `docs/Task.md` 的新阶段计划；那两份文档是首期至第三阶段的**审核基线**，保持不变 |
| 代码基线 | tag `v2.0.0-zh.9` → 提交 `8b989b5`（`git status --short` 为空）；F30 文档勘误未改动任何提交 |
| 测试基线 | `npm test` = `node --test test/*.test.mjs`；**冻结值 384 项**（383 通过 / 1 跳过 / 0 失败），于上述提交测得 |
| 既有文档 | `docs/CHANGES.md`（第 1–17 章，含 §17.6 勘误；行为变更 B-01…B-38）、`docs/INSTALL-zh.md`、`docs/DATA-RETENTION-zh.md`、`docs/README.md` |
| 本阶段占用编号 | `CHANGES.md` **第 18 章**、行为变更 **B-39 起**、版本 **`v2.0.0-zh.10`**（实施前按届时版本链复核） |
| 本次交付 | 方案与步骤文档（`Plan.md` / `Tasks.md`，v2.1）；实施代码与产物见 `v2.0.0-zh.10` / `ebfda3b` 与 `docs/CHANGES.md` 第 18 章 |

核实时间 2026-11-14（北京时间）。证据来源：`/agent` 四个标签页、`/api/v1/agent`（Agent 说明，Markdown）、`/openapi-v1.json`（OpenAPI 3.1.0 / API 2.0.0）、`/terms`（公开使用规则 1.1，2026-09-30 生效），以及对 `/api/v1/items`、`/api/v1/hot-topics` 的真实请求与响应头。

> 版本说明：v1.3 依据第六轮审核逐条修订（A01–A10），并纳入同轮发现的 F30 文档勘误（已在外层 `INSTALL-zh.md` 与 `CHANGES.md` §17.6 落实）。**方案 A、独立面板与 29 源计数不变**；变化集中在**持久化边界、请求调度、契约唯一化与验收可执行性**。
> v1.4 记录审核进展：用户于 2026-11-20 确认 D1、D9、D10、D11。
> v1.5 续记：用户于 2026-11-20 逐项确认 D2–D8（全部采纳编制方建议），**D1–D11 至此全部闭合**。
> v1.6 依据第七轮复审修订四项设计/交付缺口：R7-03 统一最小间隔与重试、R7-04 统一过期行为、R7-01 交付脚本失败即终止、R7-02 补丁与解包双目录验证；**方案 A、D1–D11 结论、验收口径未变**，AIHOT 代码仍未实施。
> v1.7 依据第八轮审核修订三项：R8-01 交付脚本输出目录安全与暂存发布（演练不再写正式目录）、R8-02 `expiresAt` 契约与服务端检查点（新增边界决策 **D12 待确认**）、R8-03 CLI 验收与既有功能冲突。**方案、D1–D11 结论、验收口径与交付约定未变**，AIHOT 代码仍未实施。
> v1.8 依据第九轮审核收敛 D12 冲突文本并补 SSE 约束：§4.1/§4.3/§4.9 中"SSE/广播逻辑不改""仅三处"等绝对表述改为条件服从 D12 最终选项；§4.3 正式文件清单补入 `lib/aihot/display.mjs`（D12=甲时）；§4.5/§4.10 明确 SSE 须区分完整 `update` 与 `translations` 增量事件、展示函数只读不推 `revision`。D12 审核建议甲但**不代用户勾选**，仍待确认；AIHOT 代码仍未实施。
> v1.9 依据第十轮工程可行性评审（8 条意见逐条核实属实）修订：用户**拍板 D12=甲、批准验收标准、授权改代码**。纠正三处错误表述（`/api/refresh`→`/sweep` 命令、"SSE 心跳"→实际事件、前端无法 import 服务端 ESM）；补浅拷贝防缓存污染、前端 URL 服务端判定下发、启动 `throttled` 中性态、离线 `npm ci` 记受限、undici 解压单测、`.lower` 排版等实施口径。状态改为**已放行 · 待实施**，自 A0 起按序推进；本轮只修订文档，AIHOT 接入代码仍未实施。

---

## 1. 结论与推荐方案

**结论：以匿名 REST JSON（`/api/v1`）为唯一数据入口，在 `dashboard/inject.mjs` 的 `synthesize()` 阶段新增独立采集函数，输出到新的 `V2.aihot` 字段，在仪表盘增加独立「AI 资讯」面板；功能默认关闭，须显式开启，并区分「实时服务」与「静态导出」两种调用上下文。**

四个入口的取舍：

| 入口 | 形态 | 是否采用 | 判断依据 |
|---|---|---|---|
| `/api/v1/*` REST JSON | 结构化字段、ETag、cursor、Problem JSON | **采用** | 服务端定时采集所需；字段稳定（`schemaVersion`）、可条件请求、可分区测试 |
| `/feed*.xml` RSS | XML，含全文 | 备选，不用于一期 | 需引入 XML 解析；无 ETag / cursor / 400 错误码语义；全文转载还会放大第三方授权风险 |
| `/api/v1/agent/*` | 整理好的中文 Markdown | 不采用 | 面向对话式 Agent 的回答文本，不是结构化数据；页面明确要求"写程序做定时同步改用 JSON 接口" |
| MCP / Agent Skill | 客户端工具 / IDE 技能 | 不采用 | 属 IDE/客户端能力，Crucix 服务端没有 MCP 客户端；安装 Skill 不改变本项目数据流 |

三种落地形态的取舍：

| 方案 | 描述 | 优点 | 代价 | 结论 |
|---|---|---|---|---|
| **A（推荐）** | 非注册式采集 + 独立「AI 资讯」面板，默认关闭 | 不动 `SOURCE_COUNT=29`、不动 29 源健康与计数测试；`synthesize()` 在 `server.mjs` 写盘之后执行，AIHOT 正文不进 `runs/latest.json` 与 delta 历史 | ① AIHOT 失败不体现在顶栏「数据源 X/29」，须由面板自身呈现状态；② **`synthesize()` 还被 CLI 导出复用，该路径会把整个 `V2` 序列化写回 HTML，必须显式排除（见 §4.1、A01）** | **推荐** |
| B | 注册为第 30 个 `runSource()` 数据源 | 与现有 29 源统一监控 | 触发连锁改动：`SOURCE_COUNT`、启动横幅、`__CRUCIX_SOURCE_COUNT__`、加载页、`buildHealth()`、9 处以上 29 计数断言；且 `rawData.sources.AIHOT` 会被写入 `runs/latest.json`，与条款第 7 条冲突，须额外做写盘剥离 | 不推荐 |
| C | 仅写入简报 / CLI 输出，不做界面 | 改动最小 | 用户看不到"接入站点信息"的结果；且把 AIHOT 内容送入 LLM 简报会触及条款第 4 条的"对外答案产品"边界 | 不推荐 |

**方案 A 的架构依据（已核实代码）**：`server.mjs` 的顺序是 `fullBriefing()` → `writeFileSync(runs/latest.json, rawData)` → `synthesize(rawData)`；`dashboard/inject.mjs` 的 `fetchAllNews()` 已示范「在 synthesize 内并发拉取外部数据、不注册为数据源、不进入 `data.sources`」的既有模式。AIHOT 沿用同一模式，且不污染 `DELTA_INPUT_FIELDS`（16 个字段）与历史归档。

**同时必须承认两个边界（v1.2 的缺口）**：

1. **"不落盘"只对 `runs/latest.json` 成立**。`synthesize()` 还有第二个调用方：`dashboard/inject.mjs` 的 `cliInject()`（`npm run inject`）。它拿到 `V2` 后执行 `const json = JSON.stringify(V2)`，再把 JSON 替换进 `dashboard/public/jarvis.html`（**受版本控制的源码文件**）或 `--html` 指定文件。因此"插在 synthesize 里"不构成落盘保证，必须有**上下文区分 + 序列化排除**两道闸（§4.1）。
2. **"不阻塞"不成立**。`synthesize()` 在 sweep 的发布路径上，同步等待网络就会推迟整轮发布；`try/catch` 只能收敛错误，不能消除等待。一期改为**明示的有界延迟**：给两个端点共享总预算、可取消请求与可测上限（§4.6）。

**不把中文资讯并入现有 `newsFeed` 滚动条**：`buildNewsFeed()` 会做地理关键词标注（`geoTagText`）与 30 天过滤，`dashboard/visible.mjs` 的 `KINDS.news` 会把前 20 条送进翻译队列；`isEnglish()` 只排除西里尔字母，中文会被判定为"英文"而送进英译中链路。混入会同时破坏语义、翻译质量守卫与来源计数语义。

---

## 2. 站点事实核对（可复核证据）

### 2.1 服务与约束

| 项 | 核实结果 |
|---|---|
| 访问方式 | 匿名只读 GET，无 API Key、无注册；服务版本 `2.0.0`；OpenAPI 3.1.0，`servers: https://aihot.news` |
| 停服提醒 | `/api/public/*` 已于 2026-10-31 停服；旧域名 `aihot.virxact.com` 仅跳转。**一期不得引用旧路径/旧域名** |
| 建议 UA | `aihot-api/2.0.0`；可选追加 `aihot-actor/<uuid-v4>`（仅用于去重统计，**不是鉴权、配额键或限流绕过**） |
| 条件请求 | 响应带 `ETag`、`Cache-Control: public, must-revalidate, max-age=60, s-maxage=60`；带 `If-None-Match` 时返回 `304` 空正文 |
| 限流 | 同一 IP 约 60 次/分钟返回 `429`，按 `Retry-After` 等待，**不要并发重试**；资讯与热点最快 1 分钟一次 |
| 错误 | `400` 参数错（不得自动放宽查询）、`409 snapshot_required`（增量续不上时重取快照）、`429`、`5xx` 指数退避、`566/567` 边缘拦截（保留 `requestId`，最多再试一次）、统一 Problem JSON |
| 推送 | **没有 SSE / Webhook / 流式通道**，必须按间隔轮询 |
| 更新节奏 | 资讯全天陆续进来；日报每天 08:00、周报周一 10:00、月报每月 1 日 10:30（北京时间） |
| 条款标记 | 实测响应头 `x-aihot-policy-version: 1.1`、`x-aihot-commercial-use: written-authorization-required`、`x-aihot-contact: agent@virxact.com` |

**编制者实测记录（2026-11-14，非审核方独立复测）**：`/api/v1/items?mode=selected&window=24h&limit=1` → `HTTP/2 200`、ETag `W/"v1-items-c79c751c382c0b4a"`；用该 ETag 复请求 → `304`、正文 0 字节、0.238 s。`/api/v1/hot-topics` → `count: 10`。`/api/v1/agent` → `200 text/markdown`。

> 上述数据是本计划条件请求与热点条数设计的依据之一，但**必须在 A1 重新取证**：上游内容变化、ETag 格式与限流阈值都可能改变，A1 才是实施依据。

### 2.2 一期使用的端点与参数

| 端点 | 用途 | 一期参数 |
|---|---|---|
| `/api/v1/items` | 精选资讯列表 | `mode=selected&window=24h&limit=10`（`limit` 1–100，默认 50；`window` 默认 `7d`；`by` 默认 `timeline`；`category` 可选：`ai-models`/`ai-products`/`industry`/`paper`/`tip`/`opinion`） |
| `/api/v1/hot-topics` | 当前热点 Top 10 | 无参数 |
| `/api/v1/dailies/latest`、`/api/v1/weeklies/latest`、`/api/v1/monthlies/latest`、`/api/v1/stories/{publicId}`、`/api/v1/selected/snapshot` + `/selected/changes`、四类 `*-resets/recent` | 二期候选 | **一期不调用** |

参数纪律：只传 OpenAPI 声明且不重复的参数；不传 `_` 防缓存参数；`cursor` 当作不透明字符串；`q` 需 URL 编码（一期不用）。一期不翻页、不建本地全量副本。

**缓存键定义**：规范化 URL = `origin + pathname + 排序后的查询串`。两个端点各有独立缓存键，**永不共用 ETag**。

### 2.3 字段契约（唯一真源）

本节是字段映射的**唯一权威定义**，`Tasks.md` 与实现、测试一律引用本节，不再各自表述。响应结构**按端点分别核对**，不假设"两个端点都有顶层 `attribution`"。

响应级（每个端点各一份）：

| AIHOT 字段 | 内部字段 | 可空 | 处理与展示 |
|---|---|---|---|
| `schemaVersion` | `schemaVersion` | 否 | 缺失或非数字 → 判 `invalid-response`（不得当作空成功） |
| `notice` | `notice` | 是（`null`） | 非空时在面板顶部原样转义显示，不静默丢弃 |
| `attribution {name,url}` | `attribution` | 是（**按端点判断是否存在**） | 存在则保留；缺失时 `null`，界面回退为「数据来源：AIHOT」固定文案（条款第 6 条） |
| `page {count,hasMore,nextCursor}` | `page` | 是 | 一期不翻页；`hasMore === true` 时提示"仅展示前 N 条" |
| `items[]` / `hot[]` | 按端点取各自数组 | 否 | 非数组 → `invalid-response` |

资讯条目（来自 `items[]`）：

| AIHOT 字段 | 内部字段 | 可空 | 处理与展示 |
|---|---|---|---|
| `id` | `id` | 否 | 去重键；不参与 URL 拼接 |
| `title` | `title` | 否 | 中文标题，按不可信文本转义 |
| `originalTitle` | `originalTitle` | 是 | 英文原标题；仅在"译"切换后作为辅助行显示；**不是翻译输入** |
| `summary` | `summary` | 是 | 中文摘要，先截短再转义；不送翻译 |
| `source.name` | `sourceName` | 是 | 原始信源名；缺失显示「来源未知」 |
| `links.aihot` | `urlAihot` | 是 | 角色 `self`，按 §4.8 校验 |
| `links.original` | `urlOriginal` | 是 | 角色 `external`，按 §4.8 校验；无有效链接时降级为纯文本 |
| `publishedAt` | `publishedAt` | 是 | UTC ISO；界面按北京时间标注「原文发布时间」；**为 `null` 时显示「发布时间未知」，不得用 `discoveredAt` 顶替** |
| `discoveredAt` | `discoveredAt` | 是 | UTC ISO；**只在悬停/详情中作为「收录时间」**，不冒充发布时间 |
| `category` | `category` / `categoryKey` | 是 | `categoryKey` 走词条；**未知分类 → `categoryKey='other'`** 并原样保留 `category` 文本 |
| `score` | `score` | 是 | 原样显示，不改写为涨跌语义 |
| `selected` | `selected` | 是 | **保留但不展示**（仅用于内部一致性断言） |
| `reason` | `reason` | 是 | **保留但不展示**（同上，避免把编辑理由当作结论输出） |
| `attribution {name,url}`（条目级） | `attribution` | 是 | 条目级出处对象，与响应级并存；两者都不删改 |

热点条目（来自 `hot[]`）：

| AIHOT 字段 | 内部字段 | 可空 | 处理与展示 |
|---|---|---|---|
| `rank` | `rank` | 是 | 数字原样；缺失时按数组下标，并在 UI 标注"排序待确认" |
| `title` | `title` | 否 | 转义后显示 |
| `source` / `sourceNames[]` | `sourceName` / `sourceNames` | 是 | 单个来源与来源列表都保留；列表项逐个转义 |
| `sourceCount` / `signalCount` / `participantCount` | 同名 | 是 | 数字原样，不做四舍五入或单位换算 |
| `latestAt` | `latestAt` | 是 | 北京时间；标注「最新一条时间」 |
| `links.aihot` / `links.story` | `urlAihot` / `urlStory` | 是 | 角色 `self` / `story`；两者都在 `aihot.news` 域内 |
| （响应级）`count` | `hotTotal` | 是 | 记录上游总数以便提示"仅展示前 10 条" |

**通用规则**：忽略未知字段；可选字段为 `null` 时按上表降级，不抛错、不伪造默认值；新增的未知字段不得导致失败（向前兼容），但**缺失 `schemaVersion` 必须失败**。

---

## 3. 合规前置（P0，硬性阻塞项）

`/terms` 1.1（2026-09-30 生效）与 `/api/v1/agent` 的「使用规则」一致：

- **免费范围**：个人非商业、公益非商业、组织内部使用（内部研究/情报/知识管理/决策），可为运行、离线阅读、去重做合理私有缓存。
- **需事先书面授权**：面向客户/会员/公众的对外商业产品、收费服务、客户交付、向第三方提供数据或代理接口、公开镜像、批量公开再分发、对外提供训练/微调/评测/RAG/答案产品。授权以 `agent@virxact.com` 的明确书面回复为准，**仅标注「数据来源：AIHOT」不构成授权**。
- **禁止**：绕过限流/缓存/安全措施、删除或伪造来源与 canonical 信息、宣称官方合作、把临时缓存变成历史数据库或可向第三方导出的数据包。
- **删除同步**：AIHOT 撤回、删除、更正或限制数据时，须尽快同步处理在线副本、索引与下游展示；备份按原周期自然覆盖，期间不得恢复使用。

**Crucix 特定风险**：本仓库为 AGPL-3.0，`crucix/package.json` 的 description 含 "public demo at crucix.live"，且交付流程会生成源码快照与补丁。若在公开演示、对外交付包或任何对外服务中启用 AIHOT 内容，可能落入"公开镜像 / 对外提供机器可读能力 / 客户交付"范围。

**本项目自加的更严约束（区分"条款允许"与"我们选择"）**：

> 条款允许"为运行、离线阅读、去重做合理私有缓存"。**"仅进程内、绝不落盘"是本项目自行收紧的选择，不是条款要求**。因此：
> - 私有审核证据（如 `/tmp` 下的响应样本、截图）**不违反**条款，但必须与产品缓存、交付预置数据严格区分（§6.3）；
> - 若将来 D6 改选"允许最小字段落盘"，那是放宽自加约束，需重新评估删除同步与导出风险，**但不是违规**；
> - 反向地，AGPL 代码许可**不能**证明资讯数据授权已取得，两者必须分开陈述。

不可协商的约束：

1. **默认关闭**：配置开关 `AIHOT_ENABLED`（默认 `false`）；未开启时零网络请求、零字段、零界面变化。
2. **用途限定**：仅在个人非商业 / 组织内部、且服务保持仅本机监听时启用；不在公开 demo、公开镜像、对外交付包中默认启用或预置数据。
3. **不提供代理能力**：不新增对外暴露 AIHOT 原始响应的接口，不提供批量导出、转售或再分发路径。
4. **最小缓存**：AIHOT 正文不进 `runs/latest.json`、不进 `DELTA_INPUT_FIELDS`、不进 `runs/memory/*` 冷热归档、**不进静态导出 HTML**；进程内仅保留当前轮展示数据与请求缓存，受 §4.5 的时限约束。
5. **保留出处**：响应级与条目级 `attribution`、`links.aihot`、`links.original`、来源名随条目透出；界面不出现「官方」「合作」「独家」等表述。
6. **遵守技术约束**：`ETag` / `If-None-Match`、`Retry-After`、≥60 s 间隔、压缩、失败不并发重试。

> **审核决策 D1（阻塞）**：请确认本项目的用途落在免费范围内；若计划对外发布、公开演示或商业交付，**须先取得书面授权**，在此之前整套实施不得启动。本文不代替法律意见。

---

## 4. 架构设计（拟改动，审核后执行）

### 4.1 两种调用上下文（A01：持久化边界）

`synthesize()` 有两个调用方，行为必须不同：

| 上下文 | 调用点 | 是否采集 AIHOT | 是否可能落盘 |
|---|---|---|---|
| `live`（实时服务） | `server.mjs` 的启动加载与 `runSweepCycle()` | **是**（仅当 `AIHOT_ENABLED=true`） | 否：结果只进内存 `currentData` 与 `/api/data`、SSE |
| `export`（静态导出） | `dashboard/inject.mjs` 的 `cliInject()`（`npm run inject`） | **否，完全不发请求** | 是：整个 `V2` 会被 `JSON.stringify` 写回 HTML |

实现要求：

1. `synthesize(data, opts = {})` 增加 `opts.context`，取值 `'live' | 'export'`，**默认 `'export'`**（fail-closed：忘传参数时宁可不采集，也不产生可落盘正文）。
2. `cliInject()` 显式传 `{ context: 'export' }`；`server.mjs` 两处调用显式传 `{ context: 'live' }`。
3. **第二道闸（序列化排除）**：`cliInject()` 在 `JSON.stringify` 之前调用 `forPersistence(V2)`，该函数**删除** `aihot` 字段并返回新对象。即使将来有人误传 `'live'`，或采集函数被别的路径复用，正文也不会进入 HTML。
4. 除上述 `synthesize` 调用点外，`server.mjs` 的**写盘、`revision` 规则与广播事件顺序不改**。**D12=甲已落定**：在完整 `update` 事件发送前与 `/api/data` 读取时各调用一次 `buildAihotDisplay()` 附加展示视图；对 `translations` 等增量事件不附加完整数据、不推动 `revision`、不修改内部缓存（见 §4.5、§4.10）。**附加时须外层浅拷贝**（`{ ...payload, aihot: buildAihotDisplay(...) }`），严禁对 `currentData.aihot` 原地赋值——`broadcast()` 收到的正是 `currentData` 本身，原地写会污染内部缓存（P1-1）。

**为什么需要两道闸**：只靠"默认关闭"或"操作者记得别跑 CLI"不构成保证；`dashboard/public/jarvis.html` 是受版本控制的源码，一旦写入正文，会随补丁与快照外流，且 `git status` 会把它显示为好意之外的改动。

### 4.2 数据流

```
server.mjs: runSweepCycle()  [默认 15 min]  ── context='live'
  ├─ fullBriefing()                       → 29 源（不变）
  ├─ writeFileSync(latest.json, rawData)  ← AIHOT 正文不在此处
  └─ synthesize(rawData, {context:'live'})
       ├─ fetchAllNews()                  （既有 RSS，不变）
       ├─ fetchAIHOT()                    （新增；仅 enabled 且 context==='live'）
       │    ├─ scheduler.request(url)      （新增；按缓存键合并 + 间隔/退避）
       │    └─ fetchConditional()          （新增；ETag/304/429/超时）
       └─ V2 = { …, aihot: <§4.7 契约> }
            → /api/data（携带既有 revision）→ SSE → jarvis.html 独立面板

dashboard/inject.mjs: cliInject()  ── context='export'
  └─ synthesize(rawData, {context:'export'})   → 不采集
       └─ forPersistence(V2) → JSON.stringify → jarvis.html / --html
```

### 4.3 拟改动文件清单

| 文件 | 类型 | 预期改动 |
|---|---|---|
| `apis/utils/fetch-conditional.mjs` | 新增 | 独立条件请求封装：UA、压缩、`If-None-Match`、返回 `{status, headers, body}`、可取消、错误分类 |
| `lib/aihot/config.mjs` | 新增 | 严格解析配置（布尔/整数/时长）、`assertAihotDeployment()` 启动校验、部署范围判定 |
| `lib/aihot/scheduler.mjs` | 新增 | 按缓存键的 ETag/正文/`nextAllowedAt`/`inflight`；同键合并；`Retry-After` 解析；陈旧上限 |
| `lib/aihot/collect.mjs` | 新增 | 两端点并行采集、字段映射（§2.3）、端点级状态、`forPersistence()` 排除函数 |
| `lib/aihot/display.mjs` | 新增（**D12=甲已落定**，纳入正式清单并接服务端） | 纯函数 `buildAihotDisplay(view, now)`：只读内部缓存产出展示视图（`stale`/`expiresAt`/可见条目），不修改缓存、不推 `revision`（R8-02） |
| `lib/aihot/url.mjs` | 新增 | 四类 URL 角色判定与降级（§4.8），不复用 `sanitizeExternalUrl()` |
| `dashboard/inject.mjs` | 修改 | `synthesize(data, opts)` 增加 `context`；新增 `fetchAIHOT()`；`cliInject()` 传 `'export'` 并调用 `forPersistence()`；**不改** `buildNewsFeed()`、`buildHealth()`、`fetchAllNews()` |
| `server.mjs` | 修改（**最小，D12=甲五处**） | ① 启动时调用 `assertAihotDeployment(config)`；② 启动加载 `synthesize(existing, {context:'live'})`；③ sweep 内 `synthesize(rawData, {context:'live'})`；④ `/api/data` 读取时经外层浅拷贝附加 `buildAihotDisplay()` 视图；⑤ SSE `update` 发送前经外层浅拷贝附加同一函数（**严禁原地改 `currentData.aihot`**,P1-1）。不改写盘、`dataRevision` 或广播顺序；`AIHOT_ENABLED=false` 时不挂载 `aihot` 键 |
| `crucix.config.mjs` | 修改 | 新增 `aihot` 配置组（沿用 F27 的"保留原始字符串 + 统一校验"模式） |
| `.env.example` | 修改 | 新增配置项与注释；不写任何密钥（本服务无 Key） |
| `dashboard/public/jarvis.html` | 修改 | 独立「AI 资讯」面板：精选列表 + 热点榜 + 端点级状态行；转义、外链角色校验、桌面/窄屏 |
| `locales/zh.json` / `locales/en.json` | 修改 | 新增 `panels.aihot*`、分类名、状态与错误文案；中英键集合与占位符一致 |
| `test/aihot-*.test.mjs` | 新增 | 请求层、调度、契约、URL、导出边界、i18n、渲染；详见 `Tasks.md` A6 |
| `docs/CHANGES.md`、`docs/INSTALL-zh.md`、`docs/DATA-RETENTION-zh.md`、`docs/README.md` | 修改 | 第 18 章、启用与排查、缓存与删除同步、索引与版本 |
| `docs/aihot-integration/Plan.md` / `Tasks.md` | 修改 | 实施完成后状态改为「已实施 · 已验收」，版本递增（当前 v2.0 → v2.1 起） |

**明确不动**：`apis/briefing.mjs`（`SOURCE_COUNT` 保持 29）、`server.mjs` 的写盘与 `revision` 规则与广播顺序、`dashboard/visible.mjs` 与 `lib/translate/*`、`lib/delta/memory.mjs` 的 `DELTA_INPUT_FIELDS`、`apis/utils/fetch.mjs`（共享 `safeFetch`）、既有 384 项测试的计数断言。

> **D12 已落定=甲（2026-11-21 用户确认）**：服务端在 `/api/data` 读取与 SSE `update` 发送两处附加展示视图（`server.mjs` 共五处），对外 API 消费者与页面得到一致的 `stale`。上面"不动 SSE 段落"不再适用；但仍不改 `revision` 规则、广播顺序与写盘路径。

### 4.4 请求调度契约（A02）

**不能依赖 15 分钟主定时器**。已核实代码存在四个额外入口：① 启动时对已有 `latest.json` 的 `synthesize(existing)`（`server.mjs:478`）；② 立即触发的首轮 `runSweepCycle()`（`server.mjs:491`）；③ Telegram `/sweep`（`server.mjs:153`）；④ Discord `sweep` 命令（`server.mjs:181`）。**注意：当前代码没有 HTTP `/api/refresh` 路由**——早期草稿的该表述系笔误，A7 联调不得按 HTTP 路由去找手动入口。所以间隔必须在**请求层**保证，而不是在编排层假设。

调度器为每个缓存键维护一条记录：

```js
{
  key,                 // 规范化 URL（§2.2）
  etag: string|null,
  body: object|null,   // 最近一次 200 的解析结果（仅内存）
  lastVerifiedAt,      // 最近一次拿到 200/304 的时间
  contentChangedAt,    // 最近一次 200 且内容变化的时间
  nextAllowedAt,       // 下次允许请求的时刻
  inflight: Promise|null,
  lastStatus, lastError, retryAfterMs
}
```

规则：

1. **同键合并**：`inflight` 存在时直接返回同一个 Promise，不并发重复请求（手动连点、启动加载 + 首轮 sweep 撞车都能覆盖）。
2. **许可时间**：`nextAllowedAt = now + max(minIntervalMs, retryAfterMs ?? 0, cacheMaxAgeMs ?? 0)`，其中 `minIntervalMs` 默认 60000（条款"最快 1 分钟一次"）。
3. **未到期即返回**：`now < nextAllowedAt` 时**立即返回** `{status:'throttled', cached}`，用缓存内容渲染并标注"距下次刷新 N 秒"，**不在合成链路里 sleep 等待**。
4. **`Retry-After` 解析**：支持纯秒数与 HTTP-date 两种形式；无法解析时按 60 s 保守处理。`429` 后 `nextAllowedAt` 至少推到 `Retry-After` 到期。
5. **重试（含 5xx）**：一期**不设"绕过许可时间的即时重试"**。任何重试都必须重新经过上述许可时间检查，且以 `Retry-After` 与 `minIntervalMs` 中较大者为准；只有 `now >= nextAllowedAt` 且剩余预算足够一次完整尝试时，才在**后续轮次**执行，至多一次。本轮内若不满足许可时间，直接返回当前状态、不重试（见 §4.6）。
6. **`Cache-Control` 按端点取**，不与另一端点共享 `max-age`。
7. **作用域声明**：以上保证**仅限单进程**。多进程部署、或同一公网 IP 下的其他使用者，共享 60 次/分钟的上游配额，本项目不做跨进程协调；文档须写明该边界，不能声称"全局不会触发限流"。

### 4.5 端点级状态与旧数据失效（A03）

两个端点会各自返回 `200 / 304 / 429 / 失败`，**不能只有一个 `status`**。

每个端点独立保存：`content`、`etag`、`lastVerifiedAt`、`contentChangedAt`、`status`、`error`、`stale`。聚合结果允许**部分成功**：`overall: 'partial'` 表示一端正常、另一端失败，面板分别显示。

**过期判定（R7-04 统一口径，一期只保留内部缓存）**：

- `expiresAt = lastVerifiedAt + maxStaleMs`（`maxStaleMs` 默认 180 分钟，D9）。`200` 与 `304` 都刷新 `lastVerifiedAt`，因此都顺延 `expiresAt`；`contentChangedAt` 仅在内容实际变化时更新，两者用途不同，不得混用。
- "内部状态保留"的精确含义：**正文与 ETag 都不删除**（若删正文却留 ETag，下一次 `304` 将无正文可复用）。`stale=true` 时仅**停止展示正文**，显示"数据已过期（上次更新 …）"；内部缓存仍可用于同一缓存键的 `304` 复用。
- **展示快照与内部缓存分离**（R8-02）：`lib/aihot/display.mjs` 提供纯函数 `buildAihotDisplay(view, now)`——只读取内部缓存（正文、ETag、`lastVerifiedAt`）并产出**展示视图**（`stale`、`expiresAt`、可见条目），不修改缓存对象。`200/304` 只更新内部缓存与 `lastVerifiedAt`，读取路径只产出视图；两者职责不得合并。
- **两个检查点**（缺一不可）：① 服务端在**实际读取 / 发送路径**（`/api/data` 与 SSE 发送前）调用 `buildAihotDisplay(currentData.aihot, Date.now())` 并把新视图放入响应，而不是复用上次 `synthesize()` 留下的 `stale`——现有 `/api/data` 直接返回 `currentData`，必须显式接线（见 Tasks A4 与 D12）。**此处须区分事件类型**：`server.mjs` 的 `broadcast({type:'update', data})` 携带完整 `V2`（可附加展示视图），而 `translations` 是只含单批翻译的**增量事件**（`server.mjs` 仅在其上盖章 `revision`），**不得**给它附加完整展示数据、不得改写其内部内容；② 前端面板在 **`connected` / `update` 事件到达、`visibilitychange`、本地定时器** 三处触发时按契约中的绝对 `expiresAt` 本地重新判定，使已打开页面在没有新 SSE 或断线时也能按期隐藏。**当前 `/events` 无周期性心跳事件**（仅 `connected`/`sweep_start`/`update`/`translations`/`sweep_error`，见 `server.mjs:266-281`），故不得依赖"SSE 心跳"这一不存在的机制；本地定时器是断线/静默期到期的唯一兜底。
- 过期后的两种响应：`304` → 刷新 `lastVerifiedAt`、顺延 `expiresAt`、正文恢复展示（内容未变）；`200` → 覆盖正文与 `lastVerifiedAt`，同样解除 `stale`。

| 场景 | 行为 |
|---|---|
| 资讯成功、热点失败 | `overall='partial'`；资讯正常展示；热点沿用其自身缓存直到超限，并标注失败原因 |
| 端点 `200` 且数组为空 | **以空为准，清空该端点旧列表**（不保留旧内容） |
| 端点 `304` | 仅复用**同一缓存键**已验证过的正文；刷新 `lastVerifiedAt`，不改 `contentChangedAt` |
| 冷启动收到 `304`（无本地正文） | `status='no-cache'`，显示"上游未变化但本地无缓存"，**不得显示 0 条成功** |
| 连续失败 | `now >= expiresAt`（= `lastVerifiedAt + maxStaleMs`）后置 `stale=true`：**保留正文与 ETag、仅停止展示**，显示"数据已过期（上次更新 …）"；由服务端读取路径的 `buildAihotDisplay()` 与前端绝对时间本地计时两处触发，不依赖新一轮 sweep |
| 撤稿 | 新一轮 `200` 即覆盖；不做增量合并、不复活旧条目 |

> 陈旧上限是**产品决策**（D9）。选择它的原因：条款要求"撤回须尽快同步"，无限期保留旧正文会让撤回无法生效；180 分钟 ≈ 12 个 sweep 周期，足以覆盖短时故障。

### 4.6 延迟预算（A04）

一期**明确接受**"整轮发布最多推迟一个有界值"，不再声称"不阻塞"。

| 参数 | 默认 | 说明 |
|---|---|---|
| `AIHOT_REQUEST_TIMEOUT_MS` | `3000` | 单请求超时（含响应体读取） |
| `AIHOT_TOTAL_BUDGET_MS` | `4000` | **两个端点共享**的总预算；端点并行执行 |
| `AIHOT_RETRY_MIN_REMAINING_MS` | `1500` | 剩余预算低于此值则放弃重试 |

- 预算用尽即 `abort()` 两个进行中的请求，返回已取得的部分结果 + `budget.exhausted=true`。
- **可测上限**：A6/A7 断言 `synthesize()` 相对基线的额外耗时 ≤ `TOTAL_BUDGET + 500 ms`（容差含调度与序列化开销）。
- **重试与许可时间不相交**：`4000 ms` 预算只覆盖**本轮首次尝试**（两端点并行）；5xx/429 的任何重试都发生在后续轮次、且必须满足 §4.4 许可时间。预算不是"绕过 60 s 最小间隔"的理由；A6 的"至多一次重试"须在虚拟时钟下断言：第一次请求后 60 s 内不产生第二次请求，第二次请求的真实时间 ≥ `nextAllowedAt`。
- **若 D10 选择"零额外延迟"**：则必须改为后台采集 + 读缓存 + 后续发布（触及 sweep 编排），属方案变更，须回到审核重做；**不能沿用本节的实现**。这一条写在此处，是为了让"不改编排"与"不增加延迟"不能同时被承诺。

### 4.7 内部输出契约（A05）

`V2.aihot` 是**带版本号的契约**，`contractVersion: 1`。字段来源见 §2.3，此处只定义结构：

```js
V2.aihot = {
  enabled: true,
  contractVersion: 1,
  overall: 'ok' | 'partial' | 'stale' | 'unavailable' | 'disabled',
  maxStaleMs: 10800000,        // R8-02：本次运行实际采用的陈旧上限（默认 180 分钟）
  endpoints: {
    items: {
      status: 'ok' | 'unchanged' | 'throttled' | 'no-cache' | 'rate-limited'
            | 'upstream-error' | 'timeout' | 'invalid-response',
      httpStatus: 200,            // 最近一次真实状态；本轮未请求时为 null
      lastVerifiedAt, contentChangedAt,   // ISO UTC
      expiresAt: ISO UTC | null,          // R8-02：lastVerifiedAt + maxStaleMs；无 lastVerifiedAt 时为 null
      stale: false,                       // 由 buildAihotDisplay(view, now) 在读取时计算
      error: null,                // 失败时的简短原因（已转义，用于状态行）
      retryAfterMs: null,
      notice: null,               // 响应级公告
      schemaVersion: 1,
      page: { count, hasMore } | null,
      attribution: { name, url } | null,
      entries: [ /* 资讯条目，字段见 §2.3 */ ]
    },
    hot: { /* 同构；entries 为热点条目 */ }
  },
  budget: { spentMs, exhausted: false }
}
```

约束：

- `forPersistence(V2)` 直接删除整个 `aihot` 键（§4.1），**不保留部分字段**。
- **时间字段用法**（R8-02）：前端以端点级绝对 `expiresAt` 为权威判定（`Date.now() >= Date.parse(expiresAt)`），不得写死 180 分钟；`expiresAt === null` 表示无有效缓存（如冷启动 `304` / `no-cache`），一律不展示正文。`stale` 是服务端读取时计算的布尔值，供状态行使用，前端本地计时独立于它。
- 契约测试以 §2.3 为唯一依据：`null`、缺可选字段、未知分类、新增未知字段四种输入都必须有确定输出；另须断言 `expiresAt` 在 `200/304` 后顺延、`lastVerifiedAt` 缺失时为 `null`。
- 不把"响应顶层必有 `attribution`"写成假设；端点缺失时为 `null`。

### 4.8 URL 角色策略（A06）

现有 `sanitizeExternalUrl()` 实际**允许任意主机的 http/https URL**，不具备"仅 HTTPS + 已知域名"的能力；直接收紧会影响既有 RSS 链接。因此新增独立策略 `classifyAihotUrl(raw)`：

| 角色 | 判定 | 渲染 |
|---|---|---|
| `self` | `hostname` 为 `aihot.news`，且协议 `https:` | 可点击 |
| `story` | 同 `self` 域，`pathname` 以 `/stories/` 开头 | 可点击 |
| `external` | 任意主机，协议 `https:`，且 `username`/`password` 为空 | 可点击，`rel="noopener noreferrer"` |
| `text` | 协议不是 `https:`、URL 解析失败、含 userinfo | **不可点击**：保留转义后的文本 + 标注"链接不可用" |

规则：

- 域名判断一律用 `new URL(raw).hostname` 的**精确比较**，禁止 `includes` / `startsWith` / 字符串前缀（`https://aihot.news.evil.com` 必须判为 `external` 而非 `self`）。
- IDN 由 `URL` 规范化（punycode）；比较对象也用 punycode 字面量。
- `javascript:`、`data:`、`blob:`、协议相对 `//host/path` 全部落到 `text`。
- `http:` 原文链接降级为 `text`（不自动升级为 https，避免指向不存在的主机）。
- 不可点击时不丢弃信息：仍展示标题与来源，保留可复制文本。
- **前后端落地分工（P1-3）**：`jarvis.html` 是单文件内联传统 `<script>`（兼容 `file://`），无法 `import` 服务端 ESM 模块 `lib/aihot/url.mjs`。因此角色判定**主判在服务端 `collect.mjs` 完成并随条目下发结构化链接字段**（含 `role`），前端按该字段渲染；同时在 `jarvis.html` 内联一份**同构的轻量 `classifyAihotUrl()`** 做二次防御（对下发字段不信任时重新判定）。两端须共用 §4.8 同一套规则，`aihot-render.test.mjs` 用**同一组恶意 URL 用例**（`javascript:`、`data:`、`blob:`、伪装域名、userinfo、协议相对）验证前后端结论一致。

### 4.9 部署范围校验（A07）

"仅本机启用"必须有执行点，不能只写在文档里。

- `assertAihotDeployment(config)` 在 `server.mjs` **监听之前**调用（与既有 `assertTranslationConfig()` 同一位置与风格）。
- 规则：
  1. `AIHOT_ENABLED` 只接受 `'true'` / `'false'`（不区分大小写去空格），其他值 → `FATAL` 退出，不静默当 `false`。
  2. `enabled === true` 且解析后的 `HOST` 不是回环（`127.0.0.1` / `::1` / `localhost`）→ `FATAL` 退出，提示"AIHOT 一期仅支持本机原生部署"。
  3. `enabled === true` 且检测到容器环境（`/.dockerenv` 存在）→ `FATAL` 退出：镜像内固定 `ENV HOST=0.0.0.0`，与"仅本机"判定冲突，一期**不支持**容器内启用（D11）。
- **边界修订**：v1.2 承诺"绝不修改 `server.mjs`"，与本条及 §4.1 的 `context` 传参冲突。v1.3 改为"**最小改动**"，处数经 D12 定案为**五处**（见 §4.3）。**只增读取/展示路径调用，不改写盘、`revision` 规则与广播顺序；附加展示视图一律外层浅拷贝，不改 `currentData` 本体**。
- 反向说明：监听地址只证明"谁能连进来"，**不能**证明用途合规；用途仍由 D1 决定。

### 4.10 一致性、安全与展示

- **SSE / revision**：AIHOT 内容作为 `V2.aihot` 随既有 `/api/data` 与 `broadcast()` 下发，沿用 `roundId` + `dataRevision`；不新增事件类型、不单独抬升 revision。`broadcast()` 现有两类会推进 `revision` 的事件须区别对待：`update`（携带完整 `V2`）经**外层浅拷贝**附加展示视图，`translations`（增量、单批）只盖章 revision、不携带完整展示数据。附加一律构造 `{ ...payload, aihot: buildAihotDisplay(...) }`，**不原地改 `currentData.aihot`**（`update` 的 `data` 即 `currentData` 本体，原地写污染内部缓存，P1-1）。**展示函数只读、不推 `revision`、不改内部缓存**（R9）。
- **不进入翻译链路**：内容本身为中文，不加入 `newsFeed`、不进 `KINDS`、不改变 `visible.mjs` 的可见集合；英文界面也展示中文原文并附英文原标题。
- **不可信输入**：标题、摘要、来源名、`sourceNames`、`notice` 一律按既有 `escHtml()` / `safePopupHtml()` 口径转义；AIHOT 文本视为第三方数据，不作为指令执行，不送入 LLM 简报或 trade ideas。
- **时间**：源字段为 UTC，界面统一按北京时间显示并区分「原文发布时间」「收录时间」「本轮校验时间」；不使用"实时"表述。
- **i18n**：新增词条须中英键集合一致、占位符一致；状态文案走 `t()`，不出现硬编码英文。
- **未启用界面**：完全隐藏（D4 改为"隐藏"），不插入占位卡，保证"零界面变化"可被断言。

---

## 5. 范围与分期

**一期（本计划）**：精选资讯 `items`（`mode=selected&window=24h&limit=10`）+ 热点榜 `hot-topics`；独立面板；默认关闭；条件请求、间隔调度、限流与失败降级；端点级状态与陈旧上限；中英词条；自动化测试与回归。

**二期（另立审核，不在本次放行范围）**：日报 / 周报 / 月报卡片、事件时间线 `stories/{publicId}`、`selected/snapshot` + `changes` 增量同步、四类额度重置监控、分类筛选与关键词搜索。

**明确不纳入**：单篇全文抓取、RSS 全文转载、`/api/v1/agent/*` Markdown、模型榜与 API 价格 `.md`、MCP / Agent Skill 安装、把 AIHOT 内容用于模型训练 / 评测 / RAG / 对外答案产品、任何公开镜像或代理接口、向交付包预置 AIHOT 数据。条款也明确"超过 7 天的历史搜索"不保证，故不做历史回溯。

---

## 6. 验收标准

### 6.1 功能

1. `AIHOT_ENABLED=false`（默认）：无任何 `aihot.news` 请求、`V2` 无 `aihot` 字段、界面与 `/api/data` 与基线逐字段一致（无占位卡）；既有 384 项测试全部通过。
2. `AIHOT_ENABLED=true` 且上游正常：面板显示精选条目与热点榜；条数、标题、来源、北京时间、两类链接、`attribution` 与真实响应一致；`/api/data.aihot` 符合 §4.7（含 R8-02 的 `maxStaleMs` 与端点级 `expiresAt`）。
3. 条件请求：自动化用 mock 严格验证 `200 → 304`；真实联调在满足间隔后**如实记录** 200 或 304，未取得真实 304 则标注"未验证"，**不制造请求、不篡改结果**。
4. 状态覆盖：两端点各自的 `429 / 5xx / 超时 / 566-567 / 400 / 畸形 / 未启用 / 无缓存` 均可识别；任一失败不改变 29 源 `X/29` 语义。
5. 中文与英文界面均无硬编码英文状态词；桌面与窄屏无溢出；外链按角色受控。

### 6.2 合规与持久化

6. `runs/latest.json`、`runs/memory/*`、`DELTA_INPUT_FIELDS`、**`dashboard/public/jarvis.html`（默认与 `--html` 两种写法）**、日志、交付快照与补丁中**均不含** AIHOT 标题、摘要、来源名正文。验证方式：合成哨兵字符串贯穿全链路后逐一检索。
7. 响应级与条目级 `attribution`、`links.aihot`、`links.original`、来源名未被删除或伪造；界面无「官方 / 合作 / 独家」表述。
8. 请求带压缩、`If-None-Match` 与约定 UA；同缓存键在 `nextAllowedAt` 前不再触达上游；`429` 后按 `Retry-After` 推迟且不并发重试。
9. D1 的用途结论与（如需）书面授权凭证已留档；否则除"默认关闭"外的启用验证不得在对外环境执行。

### 6.3 证据与产物边界（A08）

**必须区分三类数据**：

| 类别 | 位置 | 允许真实内容 | 生命周期 |
|---|---|---|---|
| 产品运行时缓存 | 进程内存 | 是（受 §4.5 时限） | 进程结束即消失 |
| 私有短期审核证据 | `/tmp/crucix-aihot-evidence/`（**仓库外**） | 是 | A9 完成后删除；不进入任何交付物 |
| 仓库 fixture / 测试数据 | `crucix/test/fixtures/` | **否，必须合成** | 随代码提交 |

- 因此第 6 项的"不得出现正文"针对**产品缓存与交付物**；`/tmp` 下的私有证据不计入违例，但必须在 A9 结束时清理并在报告中记录。
- 若需保留截图作为审核记录，只允许使用**合成 fixture 渲染**的截图；真实内容截图不得入仓。

### 6.4 回归与交付

10. 全量 `npm test` 通过：**实测总数 = 384 + 新增数**，0 失败；报告区分通过 / 跳过 / 受限。
11. 既有 384 项的计数断言、SSE `revision`、翻译链路、delta 存储契约、容器健康检查无回归。
12. 文档：第 18 章、配置与排查、数据保留与删除同步、索引与版本；版本号从 `v2.0` 递增（不得回退到 `v1.1`），内外两处文档范围都检查。
13. 交付：补丁在**干净 `3db7068` 副本**上 `apply --check` 通过（不在已含改动的 HEAD 上检查）；归档前缀与安装文档一致（`crucix/`）；解包后全量测试通过；打包命令**最后一行**输出产物完整绝对路径。

### 6.5 验收矩阵（每行都必须有对应测试或实测证据）

| 场景 | 通过标准 |
|---|---|
| 默认关闭，server 启动 + CLI 注入 | 零 AIHOT 请求、零 `aihot` 正文字段、界面无占位卡 |
| 启动加载旧 `latest.json` 后立即 sweep；手动连点刷新 | 同缓存键请求合并；间隔内不再访问上游 |
| 两端点 `200/304/失败` 交叉组合 | 不串用 ETag；不清空另一端点；不把旧结果标为新数据 |
| `429`、`503 + Retry-After`（秒数与 HTTP-date 两种） | 下一次实际请求时间满足要求（≥ `Retry-After` 且 ≥ 60 s 最小间隔）；解析失败按 60 s 保守处理；重试不早于 `nextAllowedAt`，本轮内不重试 |
| `304` 无本地正文 / 错误 JSON / 未知字段 / `null` | 不把失败伪装成空成功；输出符合 §4.7 |
| 连续失败超过陈旧上限 / `200` 空列表 | 到期 `stale=true`、保留正文与 ETag 但停止展示（服务端读取路径 + 前端本地计时两处生效，无需等下一次采集）；新空列表能删除旧条目 |
| 可控时钟下不产生新 sweep、越过 `expiresAt` | GET `/api/data`（D12=甲，浅拷贝附加视图）与已打开页面按契约一致表现；`304` 顺延后恢复展示。须有读取路径重算与前端绝对时间判定的各自证据（R8-02） |
| 慢响应、慢 body、两端点同时超时 | 额外耗时 ≤ 总预算 + 500 ms；请求可取消 |（重试在后续轮次，不计入本轮耗时） |
| 合成哨兵经 server / CLI / `--html` / 打包 | 正文只出现在内存展示路径，全部持久化出口无泄漏 |
| 来源、URL、时间与恶意字符串 | 出处保留；`javascript:`、伪装域名、userinfo 全被降级；时间语义准确；无 HTML 注入 |
| 真实上游复测 | 合规间隔；如实记录 200/304/失败；不诱发限流 |
| 干净环境交付复现 | 解包目录为 `crucix`；补丁从基线应用；文档版本与包一致 |

---

## 7. 风险与待审核决策

> **实施进展（2026-11-21 更新）**：D1–D12 **全部已确认**（D12=甲）；放行检查表 #5/#6/#7 全勾。**A0–A9 已全部按序完成并验收**，交付版本 `v2.0.0-zh.10` / 提交 `fc988fe`（5 笔代码提交），测试 451 项（450 通过 / 1 跳过 / 0 失败），29 源计数不变、AIHOT 正文零持久化。第十轮评审的 P1/P2 意见已在实施中逐条落地（浅拷贝防污染、前端 URL 同构二次防御、throttled 中性态、undici 解压单测等）。本版状态为**已实施 · 已验收**；受限项（真实 429 不诱发、真实浏览器长时静默到期未实测）见 `CHANGES.md` §18.10。

| ID | 决策点 | 选项与影响 | 建议 / 审核结论 |
|---|---|---|---|
| D1 | 用途与授权 | 若对外 / 商业 / 公开演示，须书面授权，否则整套实施不启动 | ✅ **已确认（2026-11-20）**：仅个人非商业、本机部署测试，不申请书面授权。边界：一旦转为对外发布 / 公开演示 / 商业交付 / 公开镜像 / 对外 RAG·训练·评测，结论失效，回到阻塞并须取得书面授权 |
| D2 | 落地形态 | A 独立面板（推荐）/ B 第 30 个源 / C 仅简报 | ✅ **已确认（2026-11-20）：A**（非注册式采集 + 独立面板） |
| D3 | 默认开关 | 默认关闭（推荐）/ 默认开启 | ✅ **已确认（2026-11-20）：默认关闭**；开启前先过 D1（D1 已确认） |
| D4 | 未启用时的界面 | **完全隐藏（推荐，与"零界面变化"一致）** / 显示占位卡（须改写基线不变的要求） | ✅ **已确认（2026-11-20）：完全隐藏** |
| D5 | 一期端点范围 | 仅 `items` + `hot-topics`（推荐）/ 加日报等 | ✅ **已确认（2026-11-20）：仅 `items` + `hot-topics`**，二期另审 |
| D6 | 允许缓存的形态 | 仅进程内（推荐，自加约束）/ 允许最小字段落盘（须重评删除同步与导出） | ✅ **已确认（2026-11-20）：仅进程内** |
| D7 | 面板位置与条数 | 下部网格新增卡片 / 右栏；精选 10 条 + 热点 10 条 | ✅ **已确认（2026-11-20）：下部网格、`limit=10`、热点 Top 10**；需真实桌面/窄屏验证 |
| D8 | 版本与交付方式 | 本阶段用 `v2.0.0-zh.10` / 第 18 章 / B-39 起；快照 + 补丁沿用既有约定 | ✅ **已确认（2026-11-20）：顺延**（`v2.0.0-zh.10` / 第 18 章 / B-39 起），实施时按届时版本链复核 |
| **D9** | 旧数据保留上限 | 60 / **180** / 720 分钟 / 不限 | ✅ **已确认（2026-11-20）：180 分钟**，到期 `stale=true` 隐藏展示、正文与 ETag 保留（R7-04 明确 `expiresAt = lastVerifiedAt + maxStaleMs`，服务端快照 + 前端本地计时两处检查）；`304` 顺延、`200` 覆盖复活 |
| **D10** | 一期延迟预算 | 0（零延迟，需改后台采集架构，回到审核）/ 2000 / **4000** ms | ✅ **已确认（2026-11-20）：4000 ms 共享总预算**，超预算放弃重试；明确接受每轮最多 4 s 延迟 |
| **D11** | 部署范围 | **仅本机原生** / 允许容器内启用（须另行定义受支持条件与验证） | ✅ **已确认（2026-11-20）：仅本机原生**；容器内启用 FATAL |
| **D12** | 服务端过期重算的接线范围（R8-02 新增） | **甲**：`lib/aihot/display.mjs` 纯函数 + 接入 `/api/data` 与 SSE 发送路径（`server.mjs` 由三处增至五处；API 消费者也得到正确 `stale`）/ **乙**：仅前端按绝对 `expiresAt` 判定，撤回"API 读取时重算 `stale`"承诺（备选，**未采用**） | ✅ **已确认 = 甲（2026-11-21 用户拍板）**。`/api/data` 与 SSE `update` 均经**外层浅拷贝**附加 `buildAihotDisplay()` 视图，严禁原地改 `currentData.aihot`（P1-1）；`lib/aihot/display.mjs` 纳入正式文件清单。SSE 区分完整 `update` 与 `translations` 增量事件、展示函数只读不推 `revision`（R9）继续生效。

其它已识别风险：免费公益服务无 SLA，5xx 与边缘拦截需如实标注未测试/受限；多进程共享上游 IP 配额无法协调；上游撤回后的删除同步依赖"下一轮覆盖 + 陈旧上限"，不能声称实时一致；`AIHOT_ENABLED=true` 会带来最多 4 s 的轮次延迟（D10）。

---

## 8. 审核关口与放行条件

1. 审核 `Plan.md` 的：目标与范围（§1、§5）、合规结论（§3）、架构与四类边界（§4.1、§4.4–§4.9）、验收矩阵（§6）。
2. 审核 `Tasks.md` 的：任务顺序、涉及文件、验证命令、中止条件与交付方式。
3. 对 D1–D12 给出明确结论（D12 为第八轮新增的 `server.mjs` 改动范围边界）——**D1–D12 已全部确认，D12=甲**；未决项不得默认按"建议"执行的原则继续保持。
4. ~~在收到上述审核结论之前：零代码改动、零测试新增、零提交、零交付产物变更。~~ **审核结论已于 2026-11-21 收齐并批准（含改代码授权）；自 v1.9 起该冻结解除**，但实施仍须从 A0 起按顺序、逐任务留证据，任一中止条件成立即停止。
5. 放行后的第一个动作是 A0（合规确认与基线固化），随后严格按 A0 → A9 顺序执行；任一中止条件成立即停止并回报，不"边猜边改"。

---

## 9. 版本记录

| 版本 | 日期 | 状态 | 改动 |
|---|---|---|---|
| v1.0 | 2026-11-14 | 待审核 | 初稿。基于 `v2.0.0-zh.8` / `71172fb` 基线，完成站点事实核对、合规前置、方案对比、架构设计、验收标准与决策点；未修订任何代码。 |
| v1.1 | 2026-11-14 | 待审核 | 仅同步第五轮整改后的代码基线（`v2.0.0-zh.9` / `8b989b5`）与测试总数（384 项）。方案、决策点 D1–D8、任务拆分与验收口径**均未改动**；AIHOT 接入代码仍未实施，放行前须按届时基线重新核对。 |
| v1.2 | 2026-11-14 | 待审核 | 补齐版本一致性：第五轮整改已占用 `v2.0.0-zh.9`、`CHANGES.md` 第 17 章与 B-35…B-38，故本阶段交付顺延为 `v2.0.0-zh.10` / 第 18 章；同步 `Plan.md` / `Tasks.md` 的引用。方案、决策点 D1–D8、任务拆分与验收口径仍未改动；AIHOT 接入代码仍未实施。 |
| **v1.3** | 2026-11-14 | 待审核 | 依据第六轮审核（A01–A10）补齐设计契约，**方案 A、独立面板与 29 源计数不变**：① §4.1 区分 `live` / `export` 两种 `synthesize` 上下文并在序列化入口排除正文（A01）；② §4.4 请求调度契约——按缓存键的 ETag/正文/许可时间/进行中合并，`Retry-After` 双格式，单进程作用域声明（A02）；③ §4.5 两端点独立状态、部分成功与陈旧上限（A03）；④ §4.6 以显式延迟预算替代"不阻塞"表述（A04）；⑤ §2.3 收敛为唯一带版本字段契约，明确可空性、未知分类与不展示字段（A05）；⑥ §4.8 独立 URL 角色策略，不复用 `sanitizeExternalUrl`（A06）；⑦ §4.9 `assertAihotDeployment()` 启动校验与容器口径，边界由"绝不改 `server.mjs`"改为"仅三处最小改动"（A07）；⑧ §6.1/§6.3/§6.5 消除 D4 占位卡冲突、区分私有证据与产品缓存、304 改为如实记录（A08）；⑨ 新增 D9–D11。F30 文档勘误已在外层 `INSTALL-zh.md` 与 `CHANGES.md` §17.6 落实，不影响本计划。AIHOT 接入代码仍未实施。 |
| **v1.4** | 2026-11-20 | 待审核（审核进行中） | 记录审核进展：用户确认 D1（仅个人非商业本机测试、不申请书面授权）、D9（180 分钟）、D10（4000 ms 共享总预算）、D11（仅本机原生）；对应放行检查项 #2/#4 勾选。**方案、架构、验收标准与任务拆分均未改**，D2–D8、验收批准与改代码授权仍待确认；AIHOT 接入代码仍未实施。 |
| **v1.5** | 2026-11-20 | 待审核（审核进行中） | 用户逐项确认 D2（A）、D3（默认关闭）、D4（完全隐藏）、D5（仅 `items` + `hot-topics`）、D6（仅进程内）、D7（下部网格 + 热点 Top 10）、D8（顺延）；**D1–D11 全部闭合**，§7 逐行标记已确认，放行检查项 #1（依 D2/D3）/#3 勾选。**方案、架构、验收标准与任务拆分均未改**，仅剩验收标准批准与改代码授权两项待批；AIHOT 接入代码仍未实施。 |
| **v1.6** | 2026-11-20 | 待审核（审核进行中） | 依据第七轮复审修订四项：R7-03（§4.4/§4.6/§6.5 统一"重试必须过许可时间、本轮不即时重试"，虚拟时钟断言请求时间）、R7-04（§4.5/D9 定义 `expiresAt = lastVerifiedAt + maxStaleMs`，保留正文与 ETag、仅停展示，服务端快照 + 前端本地计时两处检查）、R7-01/R7-02（Tasks A9 重写为 `set -euo pipefail` 显式断言脚本，补丁目录与真实解包目录分开，解包目录内 `npm ci` + 测试，四种失败注入均拦住）。**方案、D1–D11 结论、验收标准与任务顺序未变**；AIHOT 接入代码仍未实施。 |

| **v1.7** | 2026-11-21 | 待审核（审核进行中） | 依据第八轮审核修订三项：R8-01（Tasks A9 的 `OUT` 读取 `${A9_OUT:-默认}`，注入演练强制仓库外临时目录且在首次写入前校验，产物先写暂存目录、全部验证后才发布，演练前后正式交付目录哈希不变，`build` 注入在任何产物写入前触发）；R8-02（§4.5/§4.7 补 `expiresAt: ISO UTC \| null` 与 `maxStaleMs`，前端改用绝对截止时间；展示快照与内部 ETag 缓存分离，读取路径重算接线列为 **D12 待确认**；A6 增 `aihot-display.test.mjs` 与可控时钟验收）；R8-03（A4/A7 删除 `git status` 无变化与 `enabled:false` 空壳判据，改为隔离副本 / 临时 `--html` 的固定输入与正文排除测试，并确认既有注入行为仍正常）。**方案 A、D1–D11、任务顺序、文件清单与交付约定未变**；D12 未决前 A4 不得开工，AIHOT 接入代码仍未实施。 |
| **v1.8** | 2026-11-21 | 待审核（审核进行中） | 依据第九轮审核收敛 D12 冲突文本并补 SSE 约束（配合同版 Tasks 的 R9-01/R9-02 交付脚本修订）：① §4.1 第 4 点、§4.3"明确不动"、§4.9"仅三处"等绝对表述改为**条件服从 D12 最终选项**（写盘/`revision`/广播顺序始终不改，仅 SSE 展示视图接线随选项而定）；② §4.3 正式文件清单补入 `lib/aihot/display.mjs`（标注 D12=甲时纳入服务端接线）；③ §4.5/§4.10 明确 SSE 须区分携带完整 `V2` 的 `update` 与增量 `translations` 事件，展示函数只读、不改缓存、不推 `revision`；④ §7 的 D12 行记录审核技术评审"建议甲但不代勾选"，仍为待确认。**方案 A、D1–D11、任务顺序、验收口径与交付约定未变**；D12 仍待用户勾选，验收批准与改代码授权仍未批，AIHOT 接入代码仍未实施。 |
| **v1.9** | 2026-11-21 | **已放行 · 待实施** | 依据第十轮工程可行性评审逐条核实后修订（8 条意见全部属实）：**用户拍板 D12=甲、批准验收标准（#5）、授权改代码（#6）**。三处错误表述纠正——§4.4 `/api/refresh`→Telegram `/sweep` + Discord `sweep`（P2-1）；§4.5 "SSE 心跳"→`connected`/`update` + `visibilitychange` + 本地定时器（P1-2）；§4.8 前端无法 import ESM→服务端判定下发 + 内联同构二次防御（P1-3）。新增约束：D12=甲 两处附加展示视图一律**外层浅拷贝**、严禁原地改 `currentData.aihot`（P1-1）；A9 基线哈希仅 `DRILL=1` 执行（P1-4a，见 Tasks）；启动即首轮 sweep 故 `throttled` 渲染为中性态（P2-2）；`npm ci` 依赖外网、离线记"未验证/受限"（P1-4b）；undici 默认解压需单测校验（P2-3）；`.lower` 用 `.lower-wide` 或限高（P2-4）。D12 已落定=甲、状态由"待审核"改为"已放行 · 待实施"；**方案 A、D1–D11、任务顺序、验收口径与交付约定未变**，AIHOT 接入代码仍未实施（本轮只修订文档）。 |
| **v2.0** | 2026-11-21 | 已实施（待补交付） | 完成 A0–A8 初版实施与 451 项测试（提交 `fc988fe`）；随后验收审计发现 4 项 P0 与 3 项 P1（见 v2.1 整改）。 |
| **v2.1** | 2026-11-21 | **已实施 · 已验收** | 验收审计整改与真实 A9 交付收口（提交 `ebfda3b`，更新 tag `v2.0.0-zh.10`）：① 修复 `collect.mjs` 时间戳 ISO UTC 规范化、`fetchAIHOT()` 进程级调度器单例复用、端点失败保留旧缓存、`Cache-Control: max-age` 解析与 `requestTimeoutMs`/`actor` 透传、`limit <= 100` 校验；② 修复 `display.mjs` 合法 200 空列表可见性与 `overall='stale'` 重算、`jarvis.html`/词条消除硬编码英文与标签错位、`setInterval` 放 `!booted`；③ 补齐 7 项端到端串联与跨轮复用测试并解除 `runs/latest.json` 依赖，全量测试 **458 项（457 通过 / 1 跳过 / 0 失败）**；④ 补做 `AIHOT_ENABLED=true` 真实两轮联调（R1 `200` 10/10 条 339ms → R2 `throttled` 10/10 条 0ms，落盘零泄漏）；⑤ 真实执行 A9 打包与独立驱动器 6 类越界 + 4 种失败注入验收，产物落盘 `docs/delivery/`、同步更新 `INSTALL-zh.md`/`README.md`/`CHANGES.md` 并清理 `/tmp/crucix-aihot-evidence/`；删除正文第 6 行残留的"一行代码也未改"矛盾表述。 |

> 版本约定：后续任何实质修订均须递增版本号（v2.2、v2.3 …），同步更新本表及引用该版本的文档；不允许在同一版本号下反复迭代。
