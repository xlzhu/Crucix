# T5 回归验证与测试报告

交付版本：提交 `f95b38c`（tag `v2.0.0-zh.1`），基线为上游 `3db7068`
> 本文固定记录 `zh.1` 的验收结果，不随后续版本改动。`zh.2`–`zh.9` 的测试与改动见 `CHANGES.md` 第 8–17 章；当前版本为 `v2.0.0-zh.9`（`8b989b5`），全量 384 项（383 通过 / 1 跳过）。
验证环境：macOS 27.0.1（arm64）、Node.js v22.22.2、npm 10.9.7
验证时间：2026-11-01 22:30–22:45（本地，UTC+8），为首轮评审（针对 `b5d766c`）后的修订轮

> 本报告按**轮次**区分原版与交付版结果。§7 专门列出结论会随轮次变化的数据源项，避免把某一轮的失败读成交付版结论。

## 1. 结论摘要

| 项 | 结果 |
|---|---|
| 自动化测试 | **118 项：117 通过 / 0 失败 / 1 跳过**（跳过项为可选 LLM 集成，外部服务不可达） |
| 依赖审计 | `npm audit` 与 `npm audit --omit=optional` 均 **0 vulnerabilities** |
| 简体中文界面 | 通过（桌面、手机、加载页、信号说明、地图弹窗） |
| 英文回归 | 通过（仪表盘文案与原版一致；**唯一刻意变更为告警卡片的 `Cross-correlation` → `Cross-Correlation`**，见 §4） |
| 缺词回退 | 通过（`fr` 缺词自动使用英文） |
| 无效语言配置 | 通过（回退 `en` 并输出 `[i18n] Unsupported CRUCIX_LANG`） |
| 仅本机监听 | 通过（`127.0.0.1:3117`，局域网访问失败） |
| 自动刷新 15 分钟 | 通过（实测 900.28 s） |
| 单源失败降级 | 通过（服务不退出，页面正常，失败源可定位） |
| 失败源可解释 | 通过（悬停 `数据源 28/29` 显示 `GDELT — 超时 30 秒`，中英各验一次） |
| OFAC 抓取修复 | **交付版通过**：`30002 ms` 超时 → `3689 ms` 成功（`recordCount` 19484、样本 10 条）；原版仍为超时，见 §7 |
| **告警与简报汉化** | **通过**：`/status`、`/sweep`、`/brief`、`/help`、`/mute`、`/unmute`、`/alerts` 与规则兜底告警、Discord 嵌入均在运行时取词条，中英样例见 §3 |
| **仪表盘可触发英文状态** | **通过**：`抓取中…`、`三维加载失败 · 已切平面模式`、地图控件提示均已迁移；真实浏览器复现见 §5.1 |
| 干净安装 | 通过（从交付快照解压 → `npm ci` → `npm start` → 中文界面；118 项测试同样通过） |
| 补丁可复现 | 通过（在上游 `3db7068` 上应用补丁后树哈希 `abdbb26`，与交付提交一致，见 §6） |

## 2. 自动化测试明细

```
$ npm test          # node --test test/*.test.mjs
# tests 118  # suites 28  # pass 117  # fail 0  # skipped 1
```

| 测试文件 | 用例 | 说明 |
|---|---|---|
| `test/i18n-zh.test.mjs` | 20 | 键集合一致、占位符一致、无空值、非例外键全部翻译、14 条信号说明中文完整、默认 `en`、`zh-CN` 解析、`CRUCIX_LANG` 优先级、参数插值、`fr` 缺词回退、无效配置回退+告警、`/api/data` 错误中英切换、`zh` 出现在支持列表、前端 `t()` 键全部存在、两页内联脚本语法可解析 |
| `test/alerts-i18n.test.mjs` | **23（新增）** | `/status`、`/brief` 中英文本；tier / confidence / direction 标签；Telegram `/help`、`/mute`、`/unmute`、`/alerts`、规则兜底、告警卡片字段；Discord 内置命令回执、告警嵌入、规则兜底、预测市场角度；四个模块使用的 `t()` 键全部存在于词条；仪表盘三处状态文案与三个地图提示 |
| `test/server-config.test.mjs` | 8 | 默认回环绑定（运行时 + 源码级）、`app.listen(port, host)` 结构守卫、局域网暴露警告、`/api/data` 与加载页走 `t()`/`injectLocale` |
| `test/source-degradation.test.mjs` | 4 | 异步抛错、同步抛错、健康来源不受影响、失败源名可定位 |
| `test/ofac-head-fetch.test.mjs` | 8 | 字节上限与连接取消（对 4 MB 本地服务）、超时、HTTP 错误、恰好 2 次请求、头部字段解析、`DateOfIssue` 回退、样本条目、不可达降级 |
| `test/source-health.test.mjs` | 9 | `SOURCE_COUNT` 与 `runSource()` 调用数一致、`__CRUCIX_SOURCE_COUNT__` 注入、加载页不再硬编码 25、`meta.failedSources` 字段传递、顶栏 `title`/`aria-label` 绑定、提示文案（超时 / 非超时 / 旧载荷 / 全覆盖） |
| `test/llm-*.test.mjs`（原有） | 46 | 可选 LLM 供应商；未改动 |

**跳过项**：1 项 LLM 集成套件跳过（`MINIMAX_API_KEY` / `MISTRAL_API_KEY` 未设置、Ollama 不可达）。属可选集成，与本次交付能力无关。

## 3. 告警与简报：中英实测对照

以下输出由真实进程渲染（`CRUCIX_LANG=zh|en node`），非人工翻译；数据来自 §5 的同一份抓取结果构造的上下文。

### 3.1 `/status` 与 `/brief`

```text
$ CRUCIX_LANG=zh      /status                        $ CRUCIX_LANG=en
*🖥️ CRUCIX 状态*                                     *🖥️ CRUCIX STATUS*

运行时长: 1 小时 2 分                                  Uptime: 1h 2m
上次抓取: 10:32:44 PM UTC                            Last sweep: 10:32:44 PM UTC
下次抓取: 10:47:44 PM UTC                            Next sweep: 10:47:44 PM UTC
抓取进行中: ⏸️ 否                                     Sweep in progress: ⏸️ No
数据源: 28/29 正常（1 个失败）                          Sources: 28/29 OK (1 failed)
LLM: ❌ 未启用                                        LLM: ❌ Disabled
SSE 客户端: 1                                        SSE clients: 1
仪表盘: http://localhost:3117                        Dashboard: http://localhost:3117
```

```text
$ CRUCIX_LANG=zh      /brief
*📋 CRUCIX 简报*
_2026-11-01 14:37:38 UTC_

📉 方向: *避险* | 6 项变化, 1 严重
📊 VIX: 19.8 | WTI: $61.4 | Brent: $65.2
   Gold: $4088 | Silver: $48.6 | HY Spread: 3.21
   NatGas: $3.05
📡 OSINT: 2 条紧急信号, 148 条帖文
  • Strike reported near the strait
  • Refinery outage confirmed
💡 *重点思路：*
  🛡️ Hedge oil exposure
```

- 指标名（`VIX`/`WTI`/`Gold`…）与 OSINT 帖文正文保留原文：前者是国际通用指标代号，后者是抓取到的第三方文本（T3 §3 已登记）。
- `CRUCIX_LANG=en` 时上述两段与原版逐字符一致（除 §4 记录的那一处字段标签）。

### 3.2 `/help` 与规则兜底告警（中文）

```text
*🤖 CRUCIX 机器人命令*

/status — 查看当前系统健康状态、上次抓取时间与数据源状态
/sweep — 手动触发一轮抓取
/brief — 获取最新情报的精简文本摘要
/portfolio — 显示当前持仓与盈亏（需接入 Alpaca）
/alerts — 显示近期告警历史
/mute — 将告警静音 1 小时（或 /mute 2h、/mute 4h）
/unmute — 恢复告警
/help — 显示可用命令

_提示：命令不区分大小写_
```

```text
🔴 *CRUCIX 特急*

*检测到核异常*

Safecast 辐射监测器已标记异常，此事需要立即关注。

置信度: 🟢 高
方向: 避险
交叉印证: 辐射监测

💡 *建议动作:* 在仪表盘查看受影响站点，并关注第二来源的确认。

*信号:*
• nuke\_anomaly
```

Discord 同一条告警的嵌入字段：`方向=避险`、`置信度=🟢 高`、`交叉印证=辐射监测`、`💡 建议动作`、`信号`，
页脚 `Crucix 情报 · 2026-11-01 14:37:38 UTC`。

> 语言在**进程启动时**确定（`CRUCIX_LANG`）；告警文本在发送时取词条，因此同一进程内切换语言不可用，需重启。

### 3.3 语言回退与无效配置（本轮复测）

```text
$ CRUCIX_LANG=fr node -e "…"
[i18n] Language: fr
[i18n] Missing "fr" translation, using "en": guide.title
guide.title -> What the signals actually mean

$ CRUCIX_LANG=xx node -e "…"
[i18n] Unsupported CRUCIX_LANG "xx" — falling back to "en". Supported: en, fr, zh
[i18n] Language: en
dashboard.title -> CRUCIX — Intelligence Terminal
```

- `fr` 缺词回退英文，且告警/简报同样受益（`fr` 缺少本轮新增键，会逐条回退并在终端告警一次）。
- 无效值回退 `en` 并打印可识别的警告，不会启动失败。

## 4. 英文输出差异（只有一处，如实登记）

| 位置 | 原版 | 交付版 | 原因 |
|---|---|---|---|
| Telegram 告警卡片 | `Cross-correlation: market + conflict` | `Cross-Correlation: market + conflict` | 与 Discord 嵌入字段、词条键 `alerts.fields.crossCorrelation` 统一；仅首字母大小写差异 |

其余英文文案未改动：`/status`、`/brief`、`/help`、`/mute`、`/alerts` 输出与原版逐字符一致；
仪表盘 `SWEEPING...`、`GLOBE MODE`、`SCROLL TO ZOOM · DRAG TO PAN`、`Zoom in` 等在 `CRUCIX_LANG=en` 下仍为原样（§5.1 实测）。

## 5. 视图与页面矩阵结果

| # | 视图 | 中文 | 英文 | 证据 |
|---|---|---|---|---|
| V1 | 首次加载页 | 通过：标题「CRUCIX — 初始化中」、7 行引导文案、「预计约 36 秒后就绪」 | 通过：与原版文案逐字一致 | `loading-zh-desktop.png` / `loading-en-desktop.png` |
| V2 | 仪表盘桌面 1440×900 | 通过：顶栏、七面板、信号指标、区域按钮全中文 | 通过：与原版一致 | `dashboard-zh-desktop.png` / `dashboard-en-desktop.png` |
| V3 | 仪表盘手机 390×844 | 通过：`scrollWidth == clientWidth == 390`，无横向溢出 | 通过：同左 | `dashboard-zh-mobile.png` / `dashboard-en-mobile.png` |
| V4 | 信号说明弹层 | 通过：标题/副标题/14 条正文/字段标签/脚注全中文 | 通过 | `guide-zh-desktop.png` / `guide-en-desktop.png` |
| V5 | 地图弹窗 | 通过：`pp-head` 为站点名，`pp-meta` 显示「辐射」，冲突类显示「12 死亡人数」 | 通过：Radiation / fatalities | `popup-zh-desktop.png` |
| V6 | 状态与错误提示 | 通过：`/api/data` 503 → `{"error":"暂无数据 — 首次抓取进行中"}` | 通过：`No data yet — first sweep in progress` | §6 |
| V7 | **内置告警与简报** | **通过（运行时）**：`/status`、`/brief`、`/help`、`/mute`、`/unmute`、`/alerts`、规则兜底告警、Discord 嵌入均输出中文 | 通过：与原版一致（§4 的字段标签除外） | §3 + `test/alerts-i18n.test.mjs` |
| V8 | `/api/locales`、`/api/health` | 通过：`current: zh`，`supported` 含 `zh / 简体中文`，`health.language: zh` | 通过：`language: en` | §6 |
| V9 | 缺词回退 | 通过（以 `fr` 验证同一代码路径） | — | §3.3 |
| V10 | 无效语言配置 | — | 通过：回退 en + 告警 | §3.3 |
| V11 | **抓取进行中徽标** | **通过**：SSE `sweep_start` 到达时顶栏徽标显示「抓取中…」 | 通过：`SWEEPING...` | `dashboard-zh-sweeping.png`，§5.1 |
| V12 | **地图控件** | **通过**：投影按钮「球体模式/平面模式」、提示「滚动缩放 · 拖拽平移」、悬停「放大/缩小/切换航线」 | 通过：`GLOBE MODE`、`SCROLL TO ZOOM · DRAG TO PAN`、`Zoom in` | §5.1 |

### 5.1 真实浏览器探针（Chromium，1440×900）

用注入的假 `EventSource` 触发一次真实的 `sweep_start` 消息，其余全部走页面自身代码路径：

| 探针 | 中文实例 | 英文实例 |
|---|---|---|
| `document.title` | CRUCIX — 情报终端 | CRUCIX — Intelligence Terminal |
| `.alert-badge`（常态） | 高级别告警 | HIGH ALERT |
| `.alert-badge`（收到 `sweep_start`） | **抓取中…** | **SWEEPING...** |
| `#projToggle` | 球体模式 | GLOBE MODE |
| `#projToggle` 点击一次后 | 平面模式，提示变「拖拽旋转 · 滚动缩放」 | FLAT MODE，提示变 `DRAG TO ROTATE · SCROLL TO ZOOM` |
| `#mapHint` | 滚动缩放 · 拖拽平移 | SCROLL TO ZOOM · DRAG TO PAN |
| `#mapZoomIn[title]` | 放大 | Zoom in |
| `#mapZoomOut[title]` | 缩小 | Zoom out |
| `#flightToggle[title]` | 切换航线 | Toggle flight routes |
| `console.error` / `pageerror` | 0 条 | 0 条 |

## 6. 接口、运行时与可复现性证据

```text
# 中文实例（本轮）
GET /api/health   → {"status":"ok", …, "sourcesOk":28,"sourcesFailed":1,"language":"zh"}
GET /api/locales  → {"current":"zh","supported":[…,{"code":"zh","nativeName":"简体中文"}]}
GET /api/data     → {"meta":{"sourcesOk":28,"sourcesQueried":29,"sourcesFailed":1,
                             "failedSources":[{"name":"GDELT","ms":30003,
                                               "error":"Source GDELT timed out after 30s"}]}}

# 监听与网络边界
lsof -nP -iTCP:3117  → TCP 127.0.0.1:3117 (LISTEN)
curl http://127.0.0.1:3117/api/health        → 200
curl http://192.168.1.100:3117/api/health    → HTTP 000（连接失败）
```

```text
# 干净安装（交付快照，本轮复验）
$ tar -xzf crucix-zh-f95b38c.tar.gz && cd crucix-zh-f95b38c
（确认无 node_modules / .env / runs）
$ npm ci          → 0 vulnerabilities
$ cp .env.example .env
$ npm start       → [i18n] Language: zh
                    [Crucix] Server running on http://localhost:3118 (bound to 127.0.0.1)
                    ║  Local Palantir · 29 Sources  ║
$ npm test        → # tests 118  # pass 117  # fail 0  # skipped 1

# 补丁复现（在上游基线上）
$ git clone … && git checkout 3db7068
$ git apply --check crucix-zh-3db7068-to-f95b38c.patch     → 无输出（可应用）
$ git apply crucix-zh-3db7068-to-f95b38c.patch && git add -A && git write-tree
  → abdbb2643520035e489179f25836f84cda17dd28               → 与交付提交 f95b38c 的树哈希一致
```

## 7. 数据源状态：按轮次区分（原版 vs 交付版）

| 数据源 | 原版 `3db7068`（20:31–20:52） | 交付版 `b5d766c` / `f95b38c`（21:00 后） | 说明 |
|---|---|---|---|
| GDELT | 首轮 `timed out after 30s`；后续轮次恢复 | 稳定 `timed out after 30s`（`ms: 30003`） | 上游按出口 IP 限流，单次请求返回 HTTP 429；代码无法绕过，属外部限制。同一台机器原版曾恢复，说明与出口 IP 的时段配额有关 |
| OFAC | `timed out after 30s`（122 MB 全量导出，单次 32 s） | **成功 3689 ms**（三次 4.44 / 4.53 / 4.54 s） | 交付版只读导出文件头部 64 KB 并中止传输，改动见 `CHANGES.md` B-09 |
| 其余 27 个来源 | 27/29 中正常 | 28/29 中正常 | 无变化 |

结论：原版与交付版的整体成功率分别是 **27/29（后续轮 28/29）** 与 **28/29**；交付版唯一失败项是 GDELT，
且失败原因可在顶栏悬停提示与 `/api/data` 的 `meta.failedSources` 中定位。

## 8. 未测试 / 受限项（如实登记）

| 项 | 状态 | 原因 |
|---|---|---|
| 告警**实际投递**到 Telegram / Discord | **未测试** | 需 bot token 与 chat/guild 配置，属可选集成。本轮验证到"渲染文本正确"为止：以真实进程渲染 + 23 项断言覆盖，未向真实平台发送 |
| LLM 生成的告警/思路正文 | **未测试** | 未配置 `LLM_PROVIDER`；`llm.systemPrompt` 有意保留英文（LLM 返回的自然语言正文不翻译，只有字段标签与固定文案取自词条） |
| GDELT 数据完整性 | **受限** | 上游按出口 IP 限流（HTTP 429），非本地安装问题 |
| Reddit / Bluesky 内容 | **受限** | Reddit 需 OAuth（`status: no_key`）；Bluesky 公开接口返回空主题 |
| 完全离线运行 | **未覆盖** | 地图/图形脚本依赖外部 CDN，Plan 已明确排除 |
| 局域网/公网部署 | **未覆盖** | 默认仅本机；如需暴露须另行评估鉴权 |
| 移动端真机（iOS/Android） | **未测试** | 仅用 Chromium 390×844 视口模拟 |
| Docker 交付 | **未覆盖** | Plan 首期未纳入 |

## 9. 已知遗留与建议

1. **`diag.mjs` 会启动完整服务**（`import('./server.mjs')`），脚本不自动退出。已在安装文档中标注，未改代码（避免偏离上游行为）。
2. **`fr.json` 落后 112 个键**（本轮新增键未翻译），运行法语界面时会回退英文并打印告警。属既有翻译债，非本次范围。
3. **顶栏日期/时间固定 en-US 格式**：`NOV 1, 2026 08:51 PM`，中文界面同样如此。这是 Plan「默认保留项目原有时区与格式」的落地选择，如需 24 小时制或 `2026年11月1日` 格式，应作为独立需求并补中英双语回归。
4. **规则兜底告警的"报价/标的"字段仍为英文**：`signals` 里是数据源原始键名或指标标签（如 `nuke_anomaly`、`VIX`），属机器标识，翻译会破坏与 `/api/data` 的对应关系。
5. **`runs/memory/cold/` 会按日累积**：清理方式见 `DATA-RETENTION-zh.md`，程序不自动删除用户数据。

## 10. 验收标准对照

| 验收项 | 结论 |
|---|---|
| 从交付提交干净安装并启动 | 通过（§6，快照解压 → `npm ci` → `npm start`） |
| `/api/health` 200 且不等于数据就绪 | 通过（T2 §2.1） |
| 首轮抓取后 `/api/data` 有数据且页面展示 | 通过（28/29 来源，页面真实数值；并修复了首屏显示内联样例数据的上游缺陷） |
| 无密钥至少一个来源成功且可见 | 通过（OpenSky / CelesTrak / Treasury 等） |
| 单源失败不退出、可定位 | 通过（GDELT 429 超时 + 代码级测试） |
| 默认配置约 15 分钟自动刷新 | 通过（900.28 s） |
| 仅本机访问 | 通过（127.0.0.1，局域网 000） |
| `CRUCIX_LANG=zh` 界面为简体中文、无缺词键名 | 通过（键集合 393/393 一致；无键名泄漏） |
| 切回 `en` 正常 | 通过（§4、§5） |
| 缺词回退英文 / 无效配置回退并告警 | 通过（§3.3） |
| 历史内容不被改写 | 通过（切换语言不影响 `runs/`，语言仅在渲染层生效） |
| **服务端告警、简报中英验证** | **通过**：`/status`、`/brief`、`/help`、`/mute`、`/unmute`、`/alerts`、规则兜底、Discord 嵌入全部接线并断言（§3、§4） |
| 现有测试 + 新增测试通过 | 通过（118 项，117 通过 / 1 项外部服务跳过） |
| 依赖问题有处理决定 | 通过（T1 §4） |
| 安装、启动、停止、切换语言、日志、更新、清理文档 | 通过（`INSTALL-zh.md`、`DATA-RETENTION-zh.md`）；更新路径已改为交付快照/补丁，不再依赖上游 `git pull` |
