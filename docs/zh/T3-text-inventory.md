# T3 可见文本盘点与术语表

基线提交：`3db7068817e0c815df353fa0f19657c85142789d`
盘点时间：2026-11-01 20:2x（本地，UTC+8）
盘点范围：`locales/en.json`、`lib/i18n.mjs`、`dashboard/public/jarvis.html`、`dashboard/public/loading.html`、`server.mjs`、`lib/alerts/*.mjs`、`apis/briefing.mjs`

## 1. 现状机制（实测）

| 项 | 现状 | 证据 |
|---|---|---|
| 已支持语言 | `en`、`fr` 两种 | `lib/i18n.mjs:L16 SUPPORTED_LOCALES = ['en','fr']` |
| 语言判定优先级 | `CRUCIX_LANG` > `LANGUAGE` > `LANG` > 默认 `en` | `lib/i18n.mjs:getLanguage()` |
| 无效语言处理 | 静默回退 `en`，无警告 | `getLanguage()` 返回 `DEFAULT_LOCALE`，未输出告警 |
| 词条下发方式 | 服务端读取 locale JSON，注入 `window.__CRUCIX_LOCALE__` | `server.mjs:248-250` |
| 前端取词函数 | `t(keyPath, fallback)`；缺失时返回 `fallback`，无 fallback 时返回键名 | `jarvis.html:378` |
| 服务端取词函数 | `t(keyPath, params)`；缺失时 **返回键名本身** 并 `console.warn` | `lib/i18n.mjs:t()` |
| 缺词回退 | 前端依赖调用处传入英文 fallback；服务端返回键名 | 同上 |
| 加载页 | `sendFile` 直接返回，**未注入 locale** | `server.mjs:240` |
| `en.json` 键总数 | 227 个叶子键 | 脚本遍历统计 |
| 前端实际引用 | 98 个键（含 3 个 `en.json` 中不存在的键） | `grep -o "t('...'"` |
| `en.json` 中未被引用的键 | `bot.*`、`alerts.*`、`discord.*`、`llm.systemPrompt` 等约 129 个 | 与服务端模块无 `import i18n` 相互印证 |

**关键缺口**：`dashboard.visuals`、`dashboard.visualsFull`、`dashboard.visualsLite` 在 `jarvis.html:593` 被引用，但 `en.json` 中不存在（依赖第二参数 fallback）。

## 2. 词条分类清单

### 2.1 A 类：已国际化、仅需补中文（98 键）

`dashboard.*`、`boot.*`、`panels.*`、`layers.*`、`map.*`、`ideas.*`、`regions.*`、`badges.*`、`delta.*`、`metrics.*`、`nuclear.*`、`space.*`。

处理方式：在 `locales/zh.json` 中按同名键提供中文，键集合与 `en.json` 完全一致。

### 2.2 B 类：硬编码于前端、需迁移（共 26 处）

| 位置 | 原文 | 处理 |
|---|---|---|
| `jarvis.html:329` | `TERMINAL ACTIVE` | 迁移到 `dashboard.terminalActive`（键已存在，改为调用 t） |
| `jarvis.html:343` / `:536` / `:702` / `:1147` | `Initializing 3D Globe` | 新增 `map.initializingGlobe` |
| `jarvis.html:345` / `:696` | `SCROLL TO ZOOM · DRAG TO PAN` | 用已有 `map.scrollToZoom` |
| `jarvis.html:351` / `:695` / `:711` | `GLOBE MODE` | 用已有 `map.globeMode` |
| `jarvis.html:712` | `3D LOAD FAILED · FLAT MODE` | 新增 `map.globeFailed` |
| `jarvis.html:725` / `:726` / `:830` / `:831` | `FLAT MODE`、`DRAG TO ROTATE · SCROLL TO ZOOM` | 用已有 `map.flatMode`；新增 `map.dragRotate` |
| `jarvis.html:363-365` | `Signal Guide` / `What the signals actually mean` / `Plain-English interpretation...` | 新增 `guide.kicker/title/sub` |
| `jarvis.html:367` | `aria-label="Close signal guide"` | 新增 `guide.close` |
| `jarvis.html:370` | `Treat these as interpretation guides...` | 新增 `guide.foot` |
| `jarvis.html:588` | `CRUCIX MONITOR` | 保留（品牌名，见 §3） |
| `jarvis.html:589` | `WARTIME STAGFLATION RISK` | 新增 `dashboard.regimeChip` |
| `jarvis.html:625` | `No data` | 用已有 `nuclear.noData` |
| `jarvis.html:656-660` | `New Objects (30d)`、`Military Sats`、`ISS`、`ALT ... km` | 用已有 `space.newLast30d`、`space.satellites`；`ISS`/`ALT`/`km` 保留 |
| `jarvis.html:662` | `mil sats` | 新增 `space.milSats` |
| `jarvis.html:663` | `NO SPACE DATA` | 新增 `space.noData` |
| `jarvis.html:1449-1450` | `LLM NOT CONFIGURED`、`Set LLM_PROVIDER...` | 用已有 `ideas.llmNotConfigured`、`ideas.llmHelp` |
| `jarvis.html:1464/1468/1472` | `INDEXES`、`CRYPTO`、`ENERGY + METALS + MACRO` | 用已有 `metrics.indexes/crypto/energyMacro` |
| `jarvis.html:1479` | `WTI 5-DAY` | 用已有 `metrics.wti5day` |
| `jarvis.html:1486` | `FOR INFORMATIONAL PURPOSES ONLY...` | 用已有 `ideas.disclosure` |
| `jarvis.html:886` | `Status: ... / ANOMALY / Normal / Avg CPM: / Readings:` | 新增 `popup.*`（5 键） |
| `jarvis.html:1635-1638` | `Meaning`、`Why it matters`、`Not proof of`、`Example` | 新增 `guide.labels.*`（4 键） |
| `jarvis.html:592` | `title="Reduce visual effects..."` | 新增 `dashboard.visualsHint` |

### 2.3 C 类：信号说明正文（14 条 × 5 字段 = 70 条）

`signalGuideItems` 数组（`jarvis.html:379-494`）直接内联英文，含 `term/category/meaning/matters/notMeaning/example`。
处理方式：整体迁入 locale 的 `guide.items` 数组，前端改为 `L.guide?.items`，缺失时回退内置英文数组（保证 en 与旧行为一致）。

### 2.4 D 类：加载页（20 条）

`loading.html` 内联引导行、状态轮播、倒计时文案，服务端未注入 locale。
处理方式：`server.mjs` 对 `loading.html` 同样注入 `window.__CRUCIX_LOCALE__`，页面改用 `t()` + 键名回退。

### 2.5 E 类：服务端文本

| 位置 | 文本 | 处理 |
|---|---|---|
| `server.mjs:258` | `No data yet — first sweep in progress` | API 错误，改为 `t('api.errors.noDataYet')`（键已存在） |
| `server.mjs` `/api/health` | `status/uptime/...` 字段名 | **保留英文**（机器可读契约，不属界面文本） |
| `server.mjs:429-433` | 端口占用等启动错误 | **保留英文**（运维日志，见 §3） |
| `lib/i18n.mjs` | `[i18n] Missing translation` 等 | **保留英文**（开发日志） |

### 2.6 F 类：告警与简报文本（**已接线，首轮评审后修订**）

`lib/alerts/telegram.mjs`、`lib/alerts/discord.mjs` 与 `server.mjs` 中的 `/status`、`/sweep`、`/brief` 回执，以及规则型告警的标题、原因、建议动作、卡片字段名，原先全部硬编码英文，两个告警模块**未引入 i18n**；`en.json` 中的 `bot.*`、`alerts.*`、`discord.*` 键当时是死代码。

**首轮处理决定（已废止）**：曾按"可选集成、需凭据才能触发"判断不改写这两个模块。
**现行处理决定**：Plan 首期范围明确包含「内置告警和简报文本」，且"词条存在"不等于"功能已汉化"，因此：

- 抽出 `lib/alerts/commands.mjs` 承载 `/status`、`/brief` 的渲染，使文本可在无凭据条件下断言；
- 两个告警模块引入 `lib/i18n.mjs`，命令描述、内置命令回执、规则兜底文案、tier/置信度/方向标签、嵌入字段与页脚、预测市场角度全部改取词条；
- 新增 `test/alerts-i18n.test.mjs`（23 项）覆盖中英两套输出；
- `server.mjs` 不再保留任何硬编码的英文状态/简报字符串。

保留英文的部分：`llm.systemPrompt` 与 `lib/alerts/*.mjs` 内用于 LLM 的提示词与信号上下文（供模型消费，非用户界面）、日志前缀 `[Crucix]`/`[Telegram]`/`[Discord]`、以及告警 `signals` 里的数据源原始键名（`nuke_anomaly` 等，需与 `/api/data` 对应）。

## 3. 保留英文清单（附理由）

| 类别 | 示例 | 理由 |
|---|---|---|
| 品牌与产品名 | `CRUCIX`、`CRUCIX MONITOR`、`Palantir` | 专有名词，翻译会破坏识别度 |
| 数据源名 | `OPENSKY`、`FIRMS`、`GDELT`、`OFAC`、`CELESTRAK`、`STARLINK`、`ACLED`、`SDR`、`CVE`、`HICP`、`GSCPI`、`WTI`、`VIX`、`HICP` | 机构/协议/指标专名，业界通用原称 |
| 单位与代号 | `km`、`CPM`、`CVSS`、`M`（震级）、`%`、`T`、`ALT`、`ISS` | 国际通用符号，翻译易致误读 |
| 机器契约 | API 字段名、HTTP 状态、日志前缀 `[Crucix]`、`[i18n]` | 面向开发者，翻译会破坏可检索性 |
| 第三方内容 | 新闻标题、OSINT 帖文、地名、人名 | 属外部原始内容，首期不翻译（Plan 明确排除） |
| LLM 提示词 | `llm.systemPrompt` | 保留英文以维持结构化 JSON 输出稳定性；LLM 属可选项 |

## 4. 时间、数字、单位约定

| 项 | 现状 | 首期决定 |
|---|---|---|
| 顶栏日期 | `toLocaleDateString('en-US',{month:'short'...})` | **保留原格式**（不随语言切换），避免因本地化改变时间解读 |
| 顶栏时间 | `toLocaleTimeString('en-US',{hour12:true})` | 保留 12 小时制 + `AM/PM` |
| 时区 | 跟随运行机器本地时区 | 保留 |
| 相对时间 | `{hours}h ago` / `{days}d ago` / `just now` | 中文改为 `{hours} 小时前` 等，语义不变 |
| 数字与百分比 | `toLocaleString()`、`toFixed()` | 保留原实现，不引入千分位差异 |
| 单位后缀 | `$..T`、`%`、`km` | 保留 |

> 说明：日期/时间格式**不**随 `CRUCIX_LANG` 改变，属有意保留项，已在此登记；因此中英文回归测试对时间显示断言相同。

## 5. 视图与页面验证矩阵（T5 人工检查依据）

| # | 视图 | 验证要点 | 中 | 英 |
|---|---|---|---|---|
| V1 | 首次加载页 | 引导行、状态轮播、倒计时 | ☐ | ☐ |
| V2 | 仪表盘 · 桌面 1440px | 顶栏、七面板、披露声明 | ☐ | ☐ |
| V3 | 仪表盘 · 手机 390px | 单列布局、无溢出遮挡 | ☐ | ☐ |
| V4 | 信号说明弹层 | 标题、14 条正文、脚注 | ☐ | ☐ |
| V5 | 地图弹窗 | 无呼号/核设施/地震各类 popup | ☐ | ☐ |
| V6 | 状态与错误提示 | `/api/data` 503 文案、降级徽标 | ☐ | ☐ |
| V7 | 内置告警与简报 | 规则型告警标题（代码级验证，不实发） | ☐ | ☐ |
| V8 | `/api/locales`、`/api/health` | `language` 字段与实际一致 | ☐ | ☐ |
| V9 | 缺词回退 | 人为删除中文键后显示英文 | ☐ | — |
| V10 | 无效语言配置 | `CRUCIX_LANG=xx` 回退 en + 警告 | — | ☐ |

## 6. 术语表（中英对照）

| 英文 | 中文 | 说明 |
|---|---|---|
| sweep | 抓取 | 一轮全量数据采集，不用「扫描/巡检」 |
| source | 数据源 | 单个 OSINT 接口 |
| delta | 变化 | 与上轮对比的差异集 |
| signal | 信号 | 单一指标衍生的观察结论 |
| cross-source signal | 跨源信号 | 多来源相互印证的信号 |
| OSINT | OSINT | 保留原文 |
| thermal spike | 热异常峰值 | FIRMS 火点/热源异常 |
| chokepoint | 咽喉要道 | 海上战略通道 |
| theater | 热点区域 | 地图上的地理作战区 |
| regime | 市场状态 | 宏观状态判定 |
| risk-off / risk-on | 避险 / 风险偏好 | 资金流向状态 |
| hedge | 对冲 | 思路类型 |
| horizon | 时限 | 交易思路有效窗口 |
| rationale | 依据 | 思路论证 |
| confidence | 置信度 | HIGH/MEDIUM/LOW → 高/中/低 |
| degraded | 降级 | 数据源部分失败 |
| baseline | 基线 | 无历史对比的首轮 |
| disclosure | 免责声明 | 固定法律文本 |
| globe / flat mode | 球体 / 平面模式 | 地图投影 |
| loading page | 加载页 | 首次抓取前的等待页 |
| briefing | 简报 | 文本摘要产物 |

## 7. 影响评估

- 需修改文件：`locales/zh.json`（新增）、`locales/en.json`（补 3 个缺失键 + guide 段）、`lib/i18n.mjs`、`server.mjs`、`dashboard/public/jarvis.html`、`dashboard/public/loading.html`、`test/`（新增测试）。
- 不改动：`apis/**`、`lib/delta/**`、`lib/llm/**`、`lib/alerts/**`、`dashboard/inject.mjs`。
- 风险点：`jarvis.html` 单文件 1782 行，改动集中在字符串替换，须以 `git diff` 逐条复核，避免破坏模板字面量与 `t()` 的 fallback 语义。
