# 交付变更清单

当前交付版本：tag `v2.0.0-zh.12`（FRED 并发修复，见第 20 章）
上游基线：`3db7068`（calesthio/Crucix）

## 版本链

| 版本 | 提交 | 内容 | 本文档章节 |
|---|---|---|---|
| `v2.0.0-zh.1` | `f95b38c` | 汉化与安全基线、告警与简报接线 | 1–7 |
| `v2.0.0-zh.2` | `586d807` | 实时信息流接入 Hy-MT2 机器翻译，配置持久化 | 8、10 |
| `v2.0.0-zh.3` | `25f33d3` | 宏观与市场新增上证指数、恒生指数 | 9 |
| `v2.0.0-zh.4` | `9c56c73` | GDELT 限流快速失败与查询语法修复 | 12 |
| `v2.0.0-zh.5` | `fc18659` | 核设施站名与地图弹窗中文化 | 11、13 |
| `v2.0.0-zh.6` | `70a119b` | 翻译配置校验、预检与状态链路、数字守卫、响应体超时、界面与部署缺口 | 14 |
| `v2.0.0-zh.7` | `bdc6a0e` | 容器发布范围、缓存质量版本、Safecast 无数据语义、SSE 重连校准、LLM 思路落盘、弹窗转义 | 15 |
| `v2.0.0-zh.8` | `71172fb` | 同轮次版本比较、二维地图刷新、delta 历史契约与阈值接线、容器健康检查端口 | 16 |
| **`v2.0.0-zh.9`** | **`8b989b5`** | **重连版本完整性、翻译配置入口校验、delta 指标注册表与零阈值语义**（含 §17.6 交付文档勘误，代码零改动） | **17** |
| **`v2.0.0-zh.10`** | **`ebfda3b`** | **接入 AIHOT 中文 AI 资讯（方案 A：非注册式采集 + 独立面板 + 默认关闭，D12=甲）** | **18** |
| **`v2.0.0-zh.11`** | **单个初始提交（GitHub 推送准备）** | **代码库整理：中文文档与 macOS 菜单应用纳入仓库、本地路径脱敏、上游 Fork 定位、历史压缩为单提交** | **19** |
| **`v2.0.0-zh.12`** | **待提交** | **FRED 采集修复：移除已下架黄金序列、有界并发 + 独立 HTTP/1.1 连接池、显式错误检查；菜单栏优先选用 Node 22** | **20** |

截至 `v2.0.0-zh.9`，相对上游累计 **73 个文件，+9751 / −733 行**；本轮（`zh.9`）9 个文件 +565 / −26 行（其中 3 个为新增测试文件），交付快照 141 个文件。
`v2.0.0-zh.10`（AIHOT 接入）相对 `zh.9` 共 **26 个文件，+2395 / −13 行**（6 笔提交：A2 `0d28b21`、A3 `7c41db5`、A4 `6290c20`、A5 `d7231a8`、A6 `fc988fe`、验收修复与端到端测试 `ebfda3b`；新增 `lib/aihot/*` 与 `apis/utils/fetch-conditional.mjs` 共 7 个源码模块、10 个 `aihot-*.test.mjs`、1 处既有 `server-revision` 测试兼容适配、更新 `README.md`），相对上游 `3db7068` 累计 **91 个文件，+12143 / −743 行**，交付快照 **158 个文件**，测试由 384 增至 **458 项（457 通过 / 1 跳过 / 0 失败）**。

## `v2.0.0-zh.1` 的提交链（6 笔）

| 提交 | 内容 |
|---|---|
| `28c44ad` | 汉化与安全基线（zh 词条、回环绑定、回归测试） |
| `57b967c` | 默认回环绑定的守卫测试 |
| `77a4fec` | 数据源健康可见性（顶栏 `28/29` 可解释、加载页数量动态化） |
| `b5d766c` | OFAC 改为只读文档头部（首轮交付） |
| **`f95b38c`** | **告警与简报接线、仪表盘残留英文状态、启动横幅数据源数量** |

`zh.1` 合计：相对上游 **25 个文件（9 新增 / 16 修改），+2951 / −577 行**。

## 1. 新增文件

| 文件 | 行数 | 作用 |
|---|---|---|
| `locales/zh.json` | 612 | 简体中文词条，393 个叶子键，与 `en.json` 完全对齐（含 14 条信号说明正文） |
| `lib/alerts/commands.mjs` | 209 | `/status` 与 `/brief` 的中英文渲染（含 tier/confidence/direction 标签映射），从 `server.mjs` 抽出以便无凭据测试 |
| `test/alerts-i18n.test.mjs` | 398 | 告警与简报汉化专项测试（23 项） |
| `test/i18n-zh.test.mjs` | 267 | 汉化专项测试（20 项）：键集合、占位符、回退、无效配置、模板键扫描、内联脚本语法守卫 |
| `test/source-degradation.test.mjs` | 56 | 单源失败隔离测试（4 项） |
| `test/server-config.test.mjs` | 76 | 默认回环绑定与 API 错误接线守卫（8 项） |
| `test/ofac-head-fetch.test.mjs` | 143 | OFAC 头部读取（8 项）：4 MB 响应的字节上限与连接取消、超时、HTTP 错误透出、恰好 2 次请求、头部字段解析、`DateOfIssue` 回退、样本条目、不可达降级 |
| `test/source-health.test.mjs` | 125 | 数据源健康可见性（9 项）：`SOURCE_COUNT` 与 `runSource()` 数量一致、失败明细贯通到 `meta.failedSources`、提示文案（超时 / 非超时 / 旧载荷） |
| `scripts/screenshots.py` | 79 | 中英文视图矩阵截图脚本（Playwright） |

## 2. 修改文件

| 文件 | 变更 | 说明 |
|---|---|---|
| `lib/i18n.mjs` | +77 / −18 | 注册 `zh`；`getLanguage()` 对无效 `CRUCIX_LANG` 输出可识别告警；`t()` 增加英文回退（缺词不再返回键名）；警告去重 |
| `server.mjs` | +91 / −165 | 默认绑定 `127.0.0.1`（`HOST` 可覆盖，非回环时告警）；加载页注入 locale 与数据源数量；`/api/data` 503 走 `t()`；**`/status`、`/brief`、`/sweep`、`/portfolio` 与 Telegram/Discord 命令改为调用 `lib/alerts/commands.mjs`，删除两平台各自硬编码的 60 余行英文**；启动横幅数据源数量改为 `SOURCE_COUNT` |
| `lib/alerts/telegram.mjs` | +62 / −45 | 引入 i18n：命令描述与 `/help`、`/mute`、`/unmute`、`/alerts`、命令失败提示；规则兜底告警的标题/原因/建议动作/交叉印证；告警卡片的 tier、置信度、方向、字段名 |
| `lib/alerts/discord.mjs` | +92 / −72 | 同上：斜杠命令描述、内置命令回执、告警嵌入字段与页脚、可操作思路卡片标签、预测市场角度（Kalshi 文案） |
| `dashboard/public/jarvis.html` | +153 / −183 | 硬编码文案迁入 `t()`；信号说明改为 locale 驱动；区域按钮、信号指标、地图弹窗、太空面板本地化；新增 `applyStaticLocale()`；**修复首屏优先使用内联样例数据的上游缺陷**；**本轮补：抓取中徽标、三维加载失败提示、投影切换提示、三个地图控件悬停提示** |
| `dashboard/public/loading.html` | +35 / −15 | 引入 `t()`，引导行、状态轮播、倒计时、收尾文案全部走词条 |
| `locales/en.json` | +260 / −7 | 补齐 UI 引用但缺失的键；新增 `guide.*`、`loading.*`、`alerts.ruleBased.*`、`alerts.crossCorrelation.*`、`discord.messages/ruleBased/ideas/kalshi`、`bot.status.*Value`、`map.zoomIn/zoomOut/toggleFlights` |
| `crucix.config.mjs` | +3 | 新增 `host` 配置项，默认回环 |
| `.env.example` | +6 | 新增 `HOST`、`CRUCIX_LANG`（默认 `zh`）及注释；说明优先级与重启要求 |
| `.gitignore` | +3 | 忽略本地 `crucix.log` |
| `package.json` | +2 | 新增 `test`、`test:i18n` 脚本（`node --test` 需显式 glob） |
| `package-lock.json` | +86 / −51 | `npm audit fix` 的 semver 安全升级 |
| `apis/briefing.mjs` | +5 / −1 | 新增 `export const SOURCE_COUNT`，替换日志里的硬编码 `29` |
| `apis/utils/fetch.mjs` | +48 | 新增 `fetchHeadText()`（流式读前 N 字节后取消传输）与 `safeFetchHead()` |
| `apis/sources/ofac.mjs` | +52 / −19 | 三个导出改为读 64 KB 头部；去掉重复请求（3 → 2）；样本改取自 `SDN.XML`；`publishDate` 回退解析 `<DateOfIssue>`；失败时返回固定字段形状 |
| `dashboard/inject.mjs` | +11 / −1 | `meta` 改为展开 `crucix` 并附加 `failedSources[{name,ms,error}]`，原有字段不变 |

## 3. 依赖变更（npm audit fix）

| 包 | 变更 | 解决 |
|---|---|---|
| `proxy-addr` | 2.0.7 → 2.0.8 | critical：IPv4-mapped IPv6 信任子网下的 IP 伪造 |
| `path-to-regexp` | 8.3.0 → 8.4.2 | high：可选组 / 通配符 ReDoS |
| `body-parser` | 2.2.2 → 2.4.0 | high：非法 limit 使体积限制失效、压缩体尾部字节 DoS |
| `qs` | 6.15.0 → 6.17.1 | moderate：`qs.stringify` 崩溃型 DoS 等 4 项 |
| `lodash` | 4.17.23 → 4.18.1 | high：`_.template` 代码注入、`_.unset` 原型污染 |
| `undici` / `ws` | 7.30.1 / 8.22.1 | high |
| 传递依赖 | `type-is`、`iconv-lite`、`hasown`、`es-object-atoms`、`side-channel*` + 新增 `content-type` | 随上游连带升级 |

全部在 semver 范围内，无大版本跃迁。交付时 `npm audit` 与 `npm audit --omit=optional` 均为 0 漏洞。

## 4. 行为变更（非纯文案，需知悉）

| # | 变更 | 原因 | 影响 |
|---|---|---|---|
| B-01 | 服务默认只监听 `127.0.0.1` | 仪表盘无鉴权，原版默认暴露到局域网（实测 `192.168.1.100:3117` 返回 200） | 局域网无法直接访问；需要时显式设 `HOST=0.0.0.0` |
| B-02 | 首屏优先使用 `/api/data` | 原版判断 `hasInlineData` 为真即跳过接口请求，导致页面显示 4 月的内联样例数据 | 首屏即为真实抓取结果；接口失败时仍回退内联样例 |
| B-03 | 缺词回退英文 | 原服务端 `t()` 缺词返回键名，界面会出现 `guide.title` 之类 | 任何 locale 都不再泄漏键名 |
| B-04 | 无效 `CRUCIX_LANG` 告警 | 原为静默回退 | 终端出现 `[i18n] Unsupported CRUCIX_LANG "xx"` |
| B-05 | 加载页注入 locale | 原 `sendFile` 无注入 | 加载页可本地化 |
| B-06 | 新增 `npm test` | 原 `node --test test/` 报 `MODULE_NOT_FOUND` | 可一键跑全部测试 |
| B-07 | 顶栏数据源标签可解释 | 只显示 `27/29`，无法判断是"跳过"还是"失败" | 悬停或键盘聚焦显示失败源名与原因；覆盖不足时标签变琥珀色 |
| B-08 | 加载页数据源数量动态化 | 原硬编码 `25`，注册表实际为 `29` | 由 `window.__CRUCIX_SOURCE_COUNT__` 注入 |
| B-09 | OFAC 改为只读文档头部 | 导出文件 122 MB（本机下载 32 s），原实现全文读入后截断，30 s 预算内拉 3 次 → 必然超时 | `30002 ms` 超时 → `3689 ms` 成功，数据源 `27/29 → 28/29` |
| B-10 | `advancedList.publishDate` 现在有值 | ADVANCED 导出为 schema v3，无 `<Publish_Date>`，原解析恒为 `null` | 回退解析 `<DateOfIssue>`，现为 `10/28/2026` |
| B-11 | OFAC 失败返回固定字段形状 | 原错误分支只返回 `{ error }`，调用方读到 `undefined` | 统一返回 `publishDate/entryCount/recordCount/hasData/dataSize` |
| B-12 | **告警与简报在运行时取词条** | 词条早已存在但无人读取：`/status`、`/brief`、`/help` 与两个告警模块全部硬编码英文 | `CRUCIX_LANG=zh` 时聊天机器人与规则兜底告警输出中文；`en` 时与原版逐字符一致（除 B-13） |
| B-13 | **Telegram 告警字段名 `Cross-correlation` → `Cross-Correlation`** | 与 Discord 嵌入字段及词条键 `alerts.fields.crossCorrelation` 统一 | **英文输出唯一一处可见变更**（首字母大写），已记入 T5 §4 |
| B-14 | **仪表盘抓取中徽标可本地化** | SSE `sweep_start` 到达时写死 `SWEEPING...`，中文会话漏出英文 | 中文显示「抓取中…」，英文仍为 `SWEEPING...` |
| B-15 | **地图提示与控件提示可本地化** | 投影切换后的提示、三维加载失败提示、三个控件 `title` 均写死英文 | 中文显示「球体模式/平面模式」「滚动缩放 · 拖拽平移」「放大/缩小/切换航线」 |
| B-16 | **启动横幅数据源数量改为动态** | 横幅写死 `26 Sources`，而注册表为 29 | 显示 `29 Sources`，与顶栏、加载页一致 |
| B-17 | **非法翻译配置在启动时被拒绝** | `parseInt('-1') \|\| 8` 保留 -1，批循环不收敛并阻塞事件循环 | 启动即打印变量名与合法区间并退出，不再带病运行（F13） |
| B-18 | **`npm run clean` 同时清空译文缓存** | 脚本只删 `latest.json` 与 `memory/`，与文档承诺不符；运行中的服务会把文件写回 | 删除范围加入 `runs/cache`，脚本与文档都要求先停服务（F07） |
| B-19 | **容器内默认绑定 `0.0.0.0`** | 容器内 `127.0.0.1` 使映射端口不可达（`ERR_EMPTY_RESPONSE`） | 镜像与 compose 显式设置；本机 `npm start` 仍为回环（F02） |
| B-20 | **指数缺报价不再静默消失** | `mktCard` 返回空串，失败像是布局变化 | 保留卡位，显示 `-- 暂不可用`，悬停给出上游原因（F06） |
| B-21 | **「译」标记显示完整原文** | 读的是 100/160 字符的展示字段 | 改读 `headlineFull`/`textFull`，长文在卡片内滚动（F08） |
| B-22 | **翻译轮次状态细分 `partial`/`skipped`** | 预算耗尽仍报 `ok` | 未送翻条目计入 `skipped` 并显示「原」，状态不再误报（F04/F05） |
| B-23 | **Docker 端口默认只发布到宿主机回环** | `3117:3117` 把无认证仪表盘与 SSE 流发布到所有宿主接口 | 默认 `127.0.0.1:3117:3117`，局域网需 `BIND_ADDR=0.0.0.0`（F16） |
| B-24 | **升级后译文缓存整体失效一次** | 旧缓存条目绕过了新的数字守卫 | 键含 `QUALITY_VERSION`、格式升到 v2，v1 文件加载即丢弃；首轮重新翻译一次（F17） |
| B-25 | **核设施面板不再从"无读数"推出"正常"** | 六站全静默时横幅写 `所有站点正常`，来源仍计成功 | 分 `无任何读数` / `异常` / `N/M 站点有读数` / `正常`，全失败记为来源失败（F18） |
| B-26 | **SSE 重连自动补拉快照** | 断线期间的抓取与译文丢失，页面停留旧轮次 | 握手带轮次号；重连补拉并按时间戳排序，旧数据不回退（F19） |
| B-27 | **LLM 思路写入历史并可跨轮去重** | `previousIdeas` 恒为空，历史不含实际展示的思路 | 归档前读上一轮、生成后回写本轮（F20） |
| B-28 | **地图弹窗正文统一转义** | 上游文本经 `innerHTML` 进入正文 | `safePopupHtml()` 只放行 `<br>`，3D 标签同样转义（§4） |
| B-29 | **同轮次载荷按 `revision` 排序** | 只比 `meta.timestamp`，旧快照会清掉刚到的中文译文 | 服务端每次抓取/译文广播递增版本号，握手与快照都携带；同轮旧版被拒、同版仍接受（F21） |
| B-30 | **数据刷新重绘二维地图** | `reinit` 只更新 3D 地球，二维点位与点击回调停在上一轮 | `refreshMapData()` 按当前模式分派；二维重画前移除旧组并保留用户缩放（F22） |
| B-31 | **`/api/data.health` 覆盖全部来源** | 只列 27 个成功源，失败源缺席，局部 `error` 字段被误判为来源失败 | 以 `timing` + `errors` 为全量名单：29 项，GDELT/Safecast 标红（F23） |
| B-32 | **历史归档保留 `metals` / `health`** | 贵金属变化长期漏报，稳定故障被反复当作新降级 | 压缩字段契约 + `DELTA_INPUT_FIELDS` 测试；历史记录从本版起多两个字段（F23） |
| B-33 | **delta 阈值配置真正生效** | `config.delta.thresholds` 无人消费，改了重启也没用 | 构造时校验并注入 `computeDelta`；非法值启动即报错退出；支持 `DELTA_THRESHOLD_*` JSON（F24） |
| B-34 | **容器健康检查跟随 `PORT`** | 探针写死 3117，改端口后健康容器被判 unhealthy | `scripts/healthcheck.sh` 展开 `${PORT:-3117}`，镜像声明 `ENV PORT`（F25） |
| B-35 | **重连后按基线快照 + 增量重放恢复完整轮次** | `translations` 事件把 `D.revision` 抬到最大版本，含缺失译文的基线 GET 因此被拒 | 分离 `coveredRev` 与显示版本；增量入队按版本重放；握手版本高于基线时重连有界补拉（F26） |
| B-36 | **翻译配置非法值不再被默认值吞掉** | `parseInt(x) \|\| default` 把 0 / 1.5 / garbage / 8garbage 静默改成合法值 | config 保留原始字符串，统一由 `options.mjs` 解析并拒绝；新增 `TRANSLATION_MAX_TOKENS`（F27） |
| B-37 | **delta 阈值名与引擎指标注册表同源校验** | 只校验字符形状，`wtii`、错误大小写、跨组指标被接受却不生效 | 引擎导出 `DELTA_METRIC_KEYS`，校验器按组白名单拒绝并给出跨组提示（F28） |
| B-38 | **零阈值不再把零变化标为 critical** | `Math.abs(0) >= 0` 成立，severity 又因 `0 >= 0*5` 判 critical | 配置层要求 > 0（1 表示任何非零变化）；引擎层要求 `diff !== 0` 并用 `max(threshold,1)` 作 severity 基准（F29） |
| B-39 | **AIHOT 非注册式采集，默认关闭** | 注册为第 30 源会改 `SOURCE_COUNT`、触发 9+ 处计数断言并让正文进 `runs/latest.json` | `synthesize` 内独立 `fetchAIHOT()`，仅 `context='live'` 且 `AIHOT_ENABLED=true` 采集；29 源计数不变、默认零请求/零字段/零界面变化 |
| B-40 | **条件请求与遵守上游限流** | 共享 `safeFetch` 会对 429 静默重试且无 ETag 条件请求 | 独立 `fetch-conditional.mjs`：UA/压缩/`If-None-Match`、429 fail fast、按缓存键 ≥60s 间隔、`Retry-After` 双格式、两端点共享 4000ms 预算；不触碰 29 源共享链路 |
| B-41 | **静态导出序列化排除 AIHOT 正文** | `cliInject()` 把整个 `V2` 写回受版本控制的 `jarvis.html`，落盘即随补丁外流 | `context` 默认 `'export'`（fail-closed）+ `forPersistence(V2)` 删除整个 `aihot` 键；CLI/隔离副本实测无正文 |
| B-42 | **展示快照与内部缓存分离（D12=甲）** | `/api/data` 直返 `currentData`，读取时无法重算过期；原地赋展示视图会污染内部缓存 | `buildAihotDisplay(view,now)` 纯函数按绝对 `expiresAt` 投影；`/api/data` 与 SSE `update` 经**外层浅拷贝**附加，不改 `currentData.aihot`、不推 `revision`；`translations` 增量事件不附加 |
| B-43 | **独立「AI 资讯」面板与双语词条** | 中文资讯混入 `newsFeed` 会被判为"英文"送进翻译队列并破坏来源计数 | 下部网格独立卡片（精选 10 + 热点 Top 10 + 端点状态行）；绝对截止时间本地计时（无 SSE 心跳，靠定时器兜底）；未启用完全隐藏；中英键集合一致 |
| B-44 | **部署范围执行点** | "仅本机启用"只写在文档里无法阻止误用 | `assertAihotDeployment()` 在监听前 FATAL：非法布尔、非回环 HOST、容器内启用（`/.dockerenv`）均拒绝 |

## 5. 交付文档

| 文档 | 内容 |
|---|---|
| `docs/Plan.md`、`docs/Task.md` | 原始计划与任务拆分（审核基线） |
| `docs/T1-baseline.md` | 提交号、精确环境、依赖安装与审计决定、待修问题登记 |
| `docs/T2-original-verification.md` | **原版**运行验证：启动 vs 数据就绪、无密钥来源、降级、15 分钟刷新、监听地址 |
| `docs/T3-text-inventory.md` | 词条分类清单、保留英文清单与理由、时间/数字约定、视图矩阵、术语表 |
| `docs/T5-test-report.md` | 测试明细、告警/简报中英样例、视图矩阵结果、按轮次区分的数据源状态、未测试项、验收对照 |
| `docs/INSTALL-zh.md` | 获取方式（源码快照 / 补丁）、安装、启动、停止、切换语言、日志、故障排查、更新 |
| `docs/DATA-RETENTION-zh.md` | 数据位置、增长实测、清理方式、备份建议 |
| `docs/delivery/` | 当前版本 `crucix-zh-fc18659.tar.gz`（源码快照）、`crucix-zh-3db7068-to-fc18659.patch`（相对上游的补丁）；`zh.1` 的 `crucix-zh-f95b38c.tar.gz` 与 `crucix-zh-3db7068-to-f95b38c.patch` 保留作历史 |
| `docs/screenshots/` | 中英文桌面/手机/加载页/信号说明/弹窗/干净安装/抓取中状态截图 |

## 6. 未改动模块（有意保留）

`lib/delta/**`、`lib/llm/**`、`apis/sources/` 下除 `ofac.mjs` 外的全部采集器、`apis/briefing.mjs` 的抓取编排逻辑。

这些模块属于数据计算与可选 LLM 集成，界面文本不经过它们；改动会显著扩大回归面（T3 §2.6 的处理决定）。

> 上一版此节曾把 `apis/**` 与 `dashboard/inject.mjs` 列为"未改动"，与 B-07/B-09 的实际改动矛盾，本轮已更正。

## 7. 第二阶段：实时内容翻译（新增，提交见交付报告）

首期只汉化了界面，新闻滚动条与 OSINT 面板正文仍是原文。第二阶段补齐这部分，范围与 `Plan.md`「第二阶段」一致：只翻译界面实际显示的条目，源文与链接保持可追溯。

### 7.1 新增文件

| 文件 | 作用 |
|---|---|
| `dashboard/visible.mjs` | 「可见集合」唯一实现：滚动条前 20、OSINT 合并排序后前 15、WHO 前 4；给每个条目分配 `news:0` / `tgU:2` / `who:1` 形式的稳定 id |
| `lib/translate/prompt.mjs` | 系统提示词、行号对齐解析、特殊 token 清洗、数字保留校验、中文源文识别 |
| `lib/translate/engine.mjs` | OpenAI 兼容适配器（mlx_lm.server / Ollama / LM Studio / 托管 API），带超时、重试与质量守卫 |
| `lib/translate/cache.mjs` | 持久缓存（`runs/cache/translations.json`），键含提示词版本与模型名，LRU 上限 3000 条 |
| `lib/translate/service.mjs` | 编排：语言门控、缓存优先、分批并发、轮次竞态守卫、逐批 SSE 推送 |
| `test/translate-prompt.test.mjs` 等 4 个测试文件 | 46 项测试（见 T10 报告） |

### 7.2 修改文件

| 文件 | 改动 |
|---|---|
| `dashboard/inject.mjs` | 新增 `headlineFull` / `textFull` / `titleFull` 保留完整句子；展示字段（100/200/120 字截短）行为不变 |
| `server.mjs` | 启动时创建翻译服务；在 `broadcast(update)` 之后 `startTranslation()`（不 await）；启动横幅增加 `Trans:` 行；注入 `window.__CRUCIX_LANG__` |
| `dashboard/public/jarvis.html` | 中文界面优先取 `headlineZh` / `textZh` / `titleZh`；新增 `译` 标记与点击切换原文；`原` 标记表示回退；`translations` SSE 事件按 `roundId` 校验后就地更新；所有卡片文本改走 `escHtml()` |
| `crucix.config.mjs`、`.env.example` | 新增 `TRANSLATION_*` 独立配置（默认 `off`，与 `LLM_PROVIDER` 解耦） |
| `locales/{en,zh}.json` | 新增 `badges.mt` / `mtHint` / `mtFailed` / `mtRaw` |

### 7.3 行为变更（需知悉）

1. **默认不启用**：`TRANSLATION_PROVIDER=off`，不配置模型时行为与首期完全一致，`/api/data` 多一个 `translation.status='off'` 字段。
2. **卡片文本改为转义输出**：此前 `cleanText()` 只剥标签就插入 HTML，现在统一经过 `escHtml()`。外观不变，但 `&amp;`、`<`、引号等不再可能破坏布局或注入标签——这是安全修正，不是样式调整。
3. **中文卡片截短长度不同**：英文 100/160 字，中文 60/96 字（汉字宽度约为拉丁字母 1.7 倍），否则滚动条会被撑长。
4. **译文状态不进 `meta`**：`memory._compactForStorage()` 对 `meta` 是引用传递，状态若放进 `meta` 会被写进 `hot.json` 与 `cold/*.json`。因此状态放在顶层 `translation` 字段。
5. 告警、简报、去重、地理标注、排序、`isEnglish()` 筛选**全部继续使用原文**，译文只影响显示。

### 7.4 明确未做

- 不翻译整篇文章、历史归档与其它第三方数据（与 `Plan.md` 范围一致）。
- 不改变 `isEnglish()`（只过滤西里尔字母）——该函数不影响翻译管线，但意味着面板可能收到非英文原文，提示词已包含「已是中文则原样返回」。
- 不支持同一实例同时给中英文客户端提供不同内容：语言仍是进程级 `CRUCIX_LANG`。

---

## 8. 翻译引擎改型与质量修正（2026-11-02）

起因：第二阶段默认引擎是通用小模型，实测专名与熟语错误偏多；同时发现本机早已存有腾讯翻译专用模型 `Hy-MT2-7B`，上一轮盘点漏查了 `~/Documents/OLLAMA/`。改用该模型后实测，又暴露出三个与模型无关的产品缺陷，一并修掉。

### 8.1 引擎改型

| 项 | 改前 | 改后 |
|---|---|---|
| 推荐引擎 | `mlx_lm.server` + `Qwen3-4B-Instruct-2507-4bit`（:8081） | `llama-server` + `Hy-MT2-7B-Q4_K_M`（:8082） |
| `TRANSLATION_BASE_URL` 默认值 | `http://127.0.0.1:8081` | `http://127.0.0.1:8082` |
| `TRANSLATION_CONCURRENCY` | 文档写 2 | 代码与文档统一为 **1**（本地服务单槽串行） |
| `TRANSLATION_TIMEOUT_MS` | 文档写 90000 | 统一为 **120000**（实测单批最长 105 秒） |

实测（M1 / 16 GB）：冷轮 35 条 198 秒 / 5 请求 / 0 失败；热缓存 30 条命中时 16 秒。完整对照见 `docs/T6-model-benchmark-zh.md`。

### 8.2 修掉的三个缺陷

1. **数字量级误判（会把好译文丢掉）**：守卫按数字字符串比对，`$50m → 5000万`、`£3bn → 30亿`、`800m → 8亿` 全被判成"数字丢失"，条目回退原文并触发整批对半重试，把一轮时间拖长数倍。现按两侧量值展开后比较：英文识别 `k/m/bn/million/billion/thousand`，中文识别 `亿/千万/百万/万/千`，且量级数字不再走字符串兜底，确保 `$3bn → 3亿美元` 这类数量级错误仍会被拦。
2. **引号不配对（观感错误）**：以引号短语开头的标题常被模型译成只剩一半引号（`无区域可豁免”：…` 或 `存在“可信威胁`），卡片会渲染出孤立引号；另一方面，原「只在一端有引号就删」的规则会误删合法引号对（`⚡️ 巴西选举“乱局”` 两个引号一起消失）。改为整行包裹才剥离，其余交给配对扫描：孤立右引号删除、未闭合左引号删除、成对保留，`O'Brien` 这类撇号按词内位置识别不误伤。
3. **单篇长帖拖垮整批**：Telegram 帖 `textFull` 实测最长 2 880 字符，翻译它要生成约 900 token、耗时 100 秒，还逼近 4 096 上下文上限。送翻前改为只取前 400 字符（词边界截断），整轮总输入从 12 904 字符降到约 5 000 字符；卡片中文只显示 96 字，被截部分不影响展示，`译` 标记切回仍可看完整原文。

### 8.3 配套调整

- `PROMPT_VERSION` 升至 `zh-news-v4`：提示词与输出清洗都变了，必须作废旧译文缓存。
- 翻译进行中即写入 `translation`（`status='running'` + `translated/requests/ms`），每批更新一次，不再等整轮结束才有状态；该字段仍在顶层，不进 `meta`。
- 新增浏览器验证脚本 `scripts/screenshots-translated.py`：断言滚动条首条为中文、`译` 标记点击后切回原文再切回中文、零 console 错误。

### 8.4 新增文档

| 文件 | 内容 |
|---|---|
| `docs/T6-model-benchmark-zh.md` | 选型与实测：三档模型的吞吐/质量对照、逐步调参过程、三个缺陷的成因与修法 |
| `docs/T10-test-report.md` | 第二阶段验收：测试统计、端到端数据、界面证据 |

---

## 9. 宏观与市场：新增上证指数与恒生指数（2026-11-02）

第三阶段 T11–T14 落地。数据源沿用现有 Yahoo Finance 采集，无新增账号或密钥。

### 9.1 变更

| 项 | 改前 | 改后 |
|---|---|---|
| 采集标的 | 15 个 | 17 个（+ `000001.SS`、`^HSI`） |
| `indexes` 分组 | 4 个美股指数 | 6 个（追加上证、恒生） |
| 卡片单位判据 | `symbol.startsWith('^')` | 按分组 `kind` |
| 报价字段 | `price / change / changePct / history` | 追加 `currency`、`marketState`、`quoteTime` |

### 9.2 修复的采集层缺陷

`fetchQuote()` 在 `chart.result` 为空时返回 `null`，`collect()` 只能记到 `quotes['unknown']`，失败标的的 symbol 丢失，界面无法指出哪一项失败。现返回 `{ symbol, name, error }`；无有效价格返回 `error: 'no price'`，避免 `NaN` 上屏。

### 9.3 界面行为

- 指数点位不加 `$`，加密仍加 `$`，利率保持原样。
- 名称随语言：中文「上证指数 / 恒生指数」，英文「SSE Composite / Hang Seng」。
- 卡片显示报价时间（当日 `HH:MM`，非当日 `MM-DD`）；距报价超过 26 小时标「旧数据 / STALE」。
- 原四个美股指数在周末与隔夜同样标「旧数据」——这是事实陈述，不是故障。

### 9.4 已知限制

Yahoo chart 接口不返回 `marketState`，无法区分「休市」与「延迟」；界面以报价时间为准，不宣称实时。免费接口可能限流或延迟，单项失败已隔离。

### 9.5 新增文件

| 文件 | 内容 |
|---|---|
| `test/market-indexes.test.mjs` | 6 项：采集、涨跌、失败隔离、缺价格、界面规则、词条 |
| `scripts/screenshots-market.py` | 中英文桌面/窄屏浏览器断言与截图 |
| `docs/T11-T14-report.md` | 第三阶段验收报告 |

---

## 10. 修复：翻译配置未持久化导致两个信息流静默变回英文（2026-11-02）

### 10.1 现象与根因

**现象**：首页新闻滚动条与 OSINT 面板全部显示英文，页面无任何报错。

**根因**：`crucix/.env` 里**从未写入** `TRANSLATION_*`，而 `crucix.config.mjs` 的 `translation.provider` 默认值是 `off`。此前所有带翻译的运行都靠命令行临时赋值：

```bash
TRANSLATION_PROVIDER=openai-compatible ... node server.mjs   # 只在这一次生效
```

于是凡是按 `.env` 启动的实例（`npm start`，以及为验证市场面板而显式设 `TRANSLATION_PROVIDER=off` 的 3119/3120）都不翻译。代码链路本身没问题：旧实例 3118 的日志一直是 `[translate] 5 translated, 30 cached, 0 failed`。

**性质**：交付缺陷——验证实例的启动参数被当成了默认配置，配置没有落到用户实际会用到的地方。

### 10.2 修复

| 项 | 内容 |
|---|---|
| `.env` | 写入 `TRANSLATION_PROVIDER=openai-compatible`、`BASE_URL=http://127.0.0.1:8082`、`MODEL`（Hy-MT2-7B GGUF 路径）、`TIMEOUT_MS=120000`、`BATCH_SIZE=8`、`CONCURRENCY=1`；改动前已备份为 `.env.bak-20261102-210334` |
| `scripts/start-engine.sh`（新增） | 幂等拉起 llama-server：检测端口已占用则直接退出 0；校验模型文件；日志写 `runs/engine-8082.log`；轮询 `/v1/models` 最多 120 秒。`--status` 只报告不启动 |
| `docs/INSTALL-zh.md` | 10.2 补脚本用法；10.3 加醒目提示「必须写进 `.env`，命令行赋值只生效一次」；10.4 加一条同时看两个信息流的自查命令；10.6 新增「重启后从中文变回英文」一行 |

### 10.3 验证

- `.env` 生效：启动横幅出现 `Trans: openai-compatible · <MODEL_PATH>…`，`[i18n] Language: zh`
- 数据：`translation.status=ok`，新闻榜单译出 20 条（= 滚动条可见数），OSINT 译出 15/15，指数 6 项（含上证、恒生）
- 界面：`scripts/screenshots-translated.py` 断言首条为中文、70 个 `译` 标记、0 个 `原` 回退、点击可在中文/原文间切换、console 0 错误
- 脚本：`--status` 在引擎停止时返回 1，启动分支 30 秒内就绪
- **自愈**：模拟「本轮预检失败 → 引擎恢复」两轮，第二轮 `status=ok` 且译出 3 条，证明引擎恢复后无需重启 Crucix
- 回归：`node --test test/*.test.mjs` → 182 项，181 通过 / 1 跳过 / 0 失败

### 10.4 已知缺口（未改）

前端不读取 `data.translation` 状态。翻译未生效时界面只有英文、没有提示，用户只能靠肉眼发现——这正是本次「失效」不易察觉的原因。是否加状态条待定，见交付说明。

---

## 11. 核设施监测：站点名称中文化（2026-11-13）

### 11.1 问题

首页左栏「核设施监测」面板的 6 个站点名是英文硬编码（`apis/sources/safecast.mjs` 的 `NUCLEAR_SITES`），中文界面下与已中文化的面板标题、状态行混排。面板内没有可交给机器翻译的句子——需要译的只有 6 个固定专名。

### 11.2 为什么不走机器翻译

1. **专名固定且可枚举**。6 个站点是常量表，不是逐轮变化的新闻文本；机器翻译每轮重算属浪费，且结果按模型与温度浮动。
2. **机器翻译对专名不稳定**。上一阶段实测 Qwen3-4B 把 `Luján` 译成「路易斯安那」；同一专名在不同轮次也可能给出不同音译，界面会自相矛盾。
3. **权威译名必须人工指定**。`Zaporizhzhia` 通行译法是「扎波罗热」，不是按读音直译；这类判断不能交给模型。

因此改为 **i18n 静态映射**：`nuclear.sites.<key>`，`key` 由采集层透传。

### 11.3 译名与依据

| Safecast key | 英文原文 | 中文 | 依据 |
|---|---|---|---|
| `zaporizhzhia` | Zaporizhzhia NPP (Ukraine) | 扎波罗热核电站（乌克兰） | 新华社多篇报道、IAEA 中文表述 |
| `chernobyl` | Chernobyl Exclusion Zone | 切尔诺贝利隔离区 | 新华社「切尔诺贝利核电站隔离区」 |
| `bushehr` | Bushehr NPP (Iran) | 布什尔核电站（伊朗） | 新华社德黑兰电 |
| `yongbyon` | Yongbyon (North Korea) | 宁边核设施（朝鲜） | 新华社「宁边核设施」 |
| `fukushima` | Fukushima Daiichi | 福岛第一核电站 | 新华社「福岛第一核电站」 |
| `dimona` | Dimona (Israel) | 迪莫纳核基地（以色列） | 新华社、国家原子能机构网站；以方官方称「内盖夫核研究中心」 |

国别括注只在英文原文带国别时保留：`chernobyl`、`fukushima` 原文不带，中文亦不加。

### 11.4 改动

| 文件 | 内容 |
|---|---|
| `apis/sources/safecast.mjs` | 无改动（`key` 原本已返回） |
| `dashboard/inject.mjs` | `nuke` 增加 `key` 透传；`site` 仍保留英文原值，避免归档与 delta 比对失配 |
| `locales/{zh,en}.json` | 新增 `nuclear.sites.*`（6 项）、`nuclear.radiationMonitoring` |
| `dashboard/public/jarvis.html` | 新增 `nukeName()`：按 `key` 查词条、缺失回退英文原值；左栏站点行与两处地图弹窗标题改用它；`popMeta` 由硬编码改成 `t()` |
| `test/nuclear-sites-i18n.test.mjs` | 新增 8 项 |
| `scripts/screenshots-nuclear.py` | 新增浏览器验证脚本 |

### 11.5 不译的部分

- **数值与单位**：`43.7 CPM` 原样保留。CPM（counts per minute）是辐射监测的国际通用单位，中文技术文献同样写 CPM，译成「计数每分钟」反而增加理解成本。
- **`nukeSignals`**：API 里有 `ELEVATED RADIATION at …` 英文句，但界面从未渲染（左栏只显示站点行与汇总状态），故不纳入本次范围。若日后上屏需另行模板化。

### 11.6 验证

- 单元：全量 **190 项，189 通过 / 1 跳过 / 0 失败**（新增 8 项）
  - 其中一项断言 `NUCLEAR_SITES` 的 key 与中英词条集合完全一致：未来新增站点若漏译会直接测试失败，而不是静默显示英文
- 界面（中文，1680px）：6 行全部中文、无英文残留、`无数据` 已本地化、CPM 数值格式不变、零 console 错误
- 界面（英文，1680px）：6 行与原英文标签逐字一致，无回归
- 窄屏（390px）：每行 `scrollWidth - clientWidth = 0`，面板与文档均无横向溢出
- 归档：`runs/memory/hot.json` 不含 `key` 字段，delta 比对仍按原 `site` 名进行

### 11.7 顺带发现：切尔诺贝利的「异常」是固定阈值误报（未改）

本次核查读数时发现，判断异常用的是全局常量 `avgCPM > 100`，而切尔诺贝利隔离区实测分布为：

| 站点 | 读数条数 | 最小 | 中位数 | 最大 |
|---|---|---|---|---|
| 切尔诺贝利隔离区 | 25 | 95.0 | 117.0 | 200.0 |
| 扎波罗热核电站 | 25 | 37.0 | 44.0 | 52.0 |
| 福岛第一核电站 | 25 | 13.0 | 30.5 | 49.0 |

隔离区本底整体高于阈值，因此该站点**每轮都会稳定标记「检测到异常」**，与是否真的发生核事件无关。这属于数据判读逻辑，不在本次翻译范围内，未做改动；处理方式待定。

---

## 12. GDELT：限流快速失败、查询语法修复与弹窗本地化（2026-11-13）

### 12.1 现象

顶栏长期稳定在 `数据源 28/29`，悬停提示「GDELT — 超时 30 秒」，每轮 sweep 都恰好卡在 `30,00x ms`。直连 GDELT 文档接口复测，返回的是 **HTTP 429**：

```
Please limit requests to one every 5 seconds or contact kalev.leetaru5@gmail.com for larger queries.
```

进一步核查（本轮新增证据，推翻此前「单纯限流」的结论）发现**第二处缺陷**：采集用的查询串是裸 OR 链（`conflict OR military OR …`，未加括号），GDELT 对此返回 **HTTP 200 + 纯文本报错**：

```
Queries containing OR'd terms must be surrounded by ().
```

`safeFetch` 解析 JSON 失败后按约定退化为 `{ rawText }`，`briefing()` 则把 `all.articles` 当作空数组处理，于是该源以「0 篇文章」被计入 **成功**（曾出现 `29/29 sources OK` 而 GDELT 产出为 0 的一轮）。也就是说：GDELT 在这套代码里从未真正返回过数据，「28/29」既可能是 429 超时，也可能是语法错被静默吞掉。

### 12.2 改动

| 文件 | 变更 |
|---|---|
| `apis/sources/gdelt.mjs` | 新增 `REQUEST_OPTS = { retries: 0, timeout: 15000 }`：不再重试，避免「重试 + 5.5 s 间隔 + geo 请求」吃满 30 s；新增 `isRateLimited()`（同时识别 `HTTP 429` 与 200 正文里的限流提示）与 `RATE_LIMIT_MESSAGE`；`briefing()` 命中限流立即抛出，跳过 rate-limit 间隔与 geo 调用；响应不是文章数组时抛错（带原始正文片段），不再以 0 条计入成功；新增 `orGroup()` 统一为裸 OR 链补括号；独立运行改为输出结构化错误而非堆栈 |
| `apis/utils/fetch.mjs` | 失败时保留 `e.cause`（`UND_ERR_CONNECT_TIMEOUT`、`ECONNRESET` 等）。此前一律显示 `fetch failed`，无法区分连接超时与连接重置 |
| `dashboard/public/jarvis.html` | 数据源提示新增两条分支：`HTTP 429` → 「上游限流（HTTP 429）」、`UND_ERR_*`/`ECONNRESET`/`fetch failed` → 「连接不到上游（网络超时）」；GDELT 地图弹窗（3D 地球 + 平面地图两处）标题、报道数、缺省名改用 `t()` |
| `locales/{zh,en}.json` | 新增 `dashboard.sourcesTip429`、`dashboard.sourcesTipNet`、`map.gdeltReports`、`map.gdeltGeneric` |
| `test/gdelt-rate-limit.test.mjs` | 新增 14 项：429 与 200-正文限流的识别、快速失败不触发 geo/间隔、非文章响应报错、`orGroup()` 行为、两个请求构造器均走该包装、成功路径降级 |
| `test/gdelt-popup-i18n.test.mjs` | 新增 7 项：三处弹窗文案必须经 `t()`、中英词条齐全且占位符一致、不得残留硬编码英文 |
| `test/source-health.test.mjs` | 原「非超时原因原样透出」用例改用 `HTTP 503`（保留原意）；新增 429 与网络失败两条中文化断言 |

### 12.3 验证

- **耗时**：sweep 由 `30,002 ms` 降至 **`18,038 ms`**（-40%）；GDELT 单项由 `30,000 ms` 超时变为 **`11,131 ms`** 明确失败，退居 Space（17.5 s）之后
- **提示**：浏览器实测顶栏 `title` 为「本轮 29 个数据源中有 1 个未返回数据：\n• GDELT — 上游限流（HTTP 429）」，`is-degraded` 生效，控制台 0 错误
- **弹窗**：页面内实测 `t()` 取值为 `GDELT 事件` / `12 篇报道` / `全球事件检测`
- **测试**：全量 **213 项，212 通过 / 1 跳过 / 0 失败**（新增 21 项；第 11 章记录时的 190 项为当时基线）

### 12.4 未完成的验证

括号修复的 **200 成功分支未能取得真实样本**：本轮出口 IP 对 GDELT 持续 429，且数次出现 `UND_ERR_CONNECT_TIMEOUT`（curl 同时段可连、Node 连接超时，属出口链路不稳定）。修复依据为 GDELT 自身返回的报错文本，逻辑已由单元测试覆盖；待出口恢复后，`node apis/sources/gdelt.mjs` 应输出含 `allArticles` 的 JSON，届时可确认地图蓝点与滚动条条目恢复。

### 12.5 仍未处理

- `gdelt.conflicts/economy/health/crisis` 与 `topTitles` 注入后无人消费（前端只读 `geoPoints`），属预留字段，未删除。
- 其余地图弹窗仍有硬编码英文（如 `Space Station (approx.)`、`WHO Outbreak`、`RadNet: …`），不在本次范围内。

---

## 13. 地图弹窗硬编码英文清理（2026-11-13）

### 13.1 范围

第 12 章收尾时列出的 9 处遗留硬编码英文，外加核查中新发现的 3 类同源问题：

| 类别 | 例子 | 成因 |
|---|---|---|
| 弹窗标题/副标题字面量 | `popHead:'Thermal Detection'`、`popMeta:'WHO Outbreak'` | 从未接入 `t()` |
| 弹窗正文的字段名 | `Region:`、`Total:`、`Night:`、`Zone:`、`N in zone`、`State:` | 同上 |
| 机构缩写之外的描述词 | `FIRMS Satellite`、`KiwiSDR Network`、`EPA Radiation Monitor`、`Space Station (approx.)` | 同上；机构缩写本身保留英文 |
| 相对时间 | `just now` / `3h ago` / `2d ago` | `getAge()` 未使用已存在的 `time.*` 词条，影响滚动条、OSINT 面板与地图弹窗三处 |
| **上游封闭枚举** | 海峡名 `Strait of Hormuz`、热点区域 `Middle East`、NOAA `Severe`、ACLED `Explosions/Remote violence` | 采集层常量原样进入弹窗 |
| **循环变量遮蔽** | `D.thermal.forEach(t=>…)` 里的 `t` 覆盖了翻译函数 | 该弹窗此前根本无法本地化 |

### 13.2 设计：为什么用静态映射而不是机器翻译

热点区域、海峡、NOAA 严重级别、ACLED 事件类型都是**封闭且稳定**的枚举（分别 10 / 9 / 5 / 6 项），与第 11 章的核设施站名同理：机器翻译在专名上不稳定（`Strait of Malacca` 可能被译成「马六甲海峡」也可能被译成「马六甲海峡水道」），而这些名称有通行译法。

实现上用**英文原文作为词条子键**：

```
"geo": { "chokepoints": { "Strait of Hormuz": "霍尔木兹海峡", … } }
```

```js
function geoName(group, name){
  if(!name) return '';
  return t('geo.' + group + '.' + name, name);
}
```

好处是 locale 文件本身就是一份对照表，未收录的取值自动回退英文原文（实测 `geoName('regions','Atlantis')` 返回 `Atlantis`），不会渲染出裸 key 路径。测试从 `ships.mjs` 与 `acled.mjs` 直接读取常量集合比对，新增海峡或事件类型而漏译会立刻失败。

`news.region` 是例外：它来自 `inject.mjs` 的 100+ 条关键词表，属于「新闻发生地」标注而非界面文案，且始终与英文新闻标题并排出现，因此保留原文（`Lima · 3 小时前`），不做映射。

### 13.3 改动

| 文件 | 变更 |
|---|---|
| `dashboard/public/jarvis.html` | 新增 `geoName(group,name)`；3D 地球的 12 个点图层与 ACLED 事件环、2D 平面的 13 个图层，其 `popHead`/`popMeta`/`popText` 全部改为 `t()` 或 `geoName()`；`getAge()` 改用 `time.*` 词条；`D.thermal.forEach(t=>…)` 循环变量改为 `th`；去掉 `.replace(' Region','')`（中文标签本就短）；2D 空中活动与 3D 统一用 `popup.airTracked`；2D SDR 弹窗补 `分区：` 标签；WHO 弹窗标题优先取 `titleZh`；SDR 站点名经 `escHtml` |
| `locales/{zh,en}.json` | `popup.*` 新增 20 项（标题、副标题、正文标签、整句模板）；新增 `geo.regions`(14) / `geo.chokepoints`(9) / `geo.chokepointNotes`(9) / `geo.severity`(5) / `geo.acled`(6)；删除已被 `popup.maritimeIntelligence` 取代的 `popup.maritime` |
| `test/map-popup-i18n.test.mjs` | 新增 16 项：中英键集合一致、逐值必须含中文、海峡与注解覆盖 `ships.mjs`、ACLED 覆盖 `EVENT_TYPES`、NOAA 五级、弹窗不得残留字面量、`showPopup(ev,'…` 不得出现、不得再用 `replace(' Region','')`、`getAge` 必须走词条、占位符一致 |

### 13.4 验证

页面内实测（Playwright，`t()` 取值）：

```
热源探测 / FIRMS 卫星 / 海上情报 / SDR 接收站 / KiwiSDR 网络 / WHO 疫情通报
EPA 辐射监测站 / 空间站（近似位置） / 轨道位置估算 / 该区共 7 个 / 1,240 架航空器在跟踪
纬度 51.6° · 经度 -0.1° / 3 小时前 / 2 天前 / 刚刚
霍尔木兹海峡 / 全球石油运输的 20% / 中东 / 「乌克兰 / 东欧」 / 严重 / 「爆炸/远程暴力」
未收录值 geoName('regions','Atlantis') → Atlantis
```

真实弹窗（点击平面地图标记后读取 DOM）：

| 图层 | 标题 | 正文 | 副标题 |
|---|---|---|---|
| 空中活动 | 中东 | 290 架航空器在跟踪 / 无呼号: 7 / 高空: 23 | 空中活动 |
| 咽喉要道 | 霍尔木兹海峡 | 全球石油运输的 20% | 海上情报 |
| SDR | SDR 接收站 | 0-30 MHz SDR \| Cyprus / 分区: 中东 | KiwiSDR 网络 |

- **英文模式无回归**：以 `CRUCIX_LANG=en PORT=3120` 起临时实例复测，同一批弹窗输出 `Middle East` / `292 aircraft tracked` / `Strait of Hormuz` / `20% of world oil` / `Maritime Intelligence`，控制台 0 错误。
- **排版**：1680px 与 390px 均无横向溢出（`scrollWidth === clientWidth`）；平面地图 19 个 `marker-label` 全部中文（中东 290 / 台湾海峡 94 / 南海 118 / 波罗的海 53 / 乌克兰 76 / 朝鲜半岛 35 …），中文比英文标签更短，原有邻近重叠未加重。
- **测试**：全量 **229 项，228 通过 / 1 跳过 / 0 失败**（第 12 章基线 213 项 + 本轮 16 项）。
- 本轮 FIRMS / WHO / NOAA / ACLED / 太空 / EPA 数据为空（对应源未返回数据），这六个弹窗的文案由单元测试与页面内 `t()` 取值覆盖，未取得真实标记点击样本。

### 13.5 仍未处理

- `news.region` 的 100+ 地名保留英文原文（理由见 13.2）。
- 自由文本仍为英文：WHO 摘要、NOAA `event`/`headline`、ACLED `location`/`country`、EPA `location`/`state`、SDR 站点名。这些是数据内容，需走翻译链路而非静态映射。
- `showPopup()` 的正文用 `innerHTML` 插入，上游文本（WHO 摘要、NOAA headline、SDR 站点名）此前未转义。本轮只对新增的 SDR 站点名加了 `escHtml`，其余保持原样，未做统一加固。
- `locales/map.aircraft` 已无引用（2D 空中活动改用 `popup.airTracked`），暂留未删。

## 14. 第二轮审核整改：配置校验、翻译链路、超时与界面缺口（2026-11-13）

基线 `fc18659`（`v2.0.0-zh.5`）。本轮针对《Crucix-第二轮审核报告》的 14 项（F02、F04–F15）逐条复现后修订，分两笔提交：

| 提交 | 内容 | 对应条目 |
|---|---|---|
| `2e0396f` | 翻译配置校验、预检、缓存顺序、去重、轮次核算、数字守卫 | F13、F10、F14、F15、F04、F05、F11 |
| `70a119b` | 响应体超时与信号下传、界面三处、清理脚本、容器绑定、启动脚本 | F12、F06、F08、F07、F02、F09 |

### 14.1 F13（P1）负数批大小触发同步死循环

`Number(config.batchSize || 8)` 保留 `-1`，`chunk()` 的 `for (let i = 0; i < list.length; i += size)` 因此不收敛，且循环体持续向数组追加内容——**整个 Node 事件循环被同步阻塞**，抓取、SSE、仪表盘同时停摆，内存持续增长。「翻译异步不阻塞主抓取」的约定在配置错误面前完全失效。

修复：新增 `lib/translate/options.mjs`，`positiveInt()` 对 `batchSize / concurrency / maxItems / budgetMs / timeoutMs / maxTokens` 统一校验——未设置时仍用默认值（`.env` 保持可选），一旦设置就必须是落在区间内的整数，否则抛 `TranslationConfigError`，消息带环境变量名与实际值。`server.mjs` 在监听端口之前调用 `assertTranslationConfig()`，非法值直接打印：

```
[Crucix] FATAL: invalid translation configuration.
[Crucix] TRANSLATION_BATCH_SIZE must be between 1 and 32 (got -1).
[Crucix] Fix the value in .env (or unset it to use the default), then restart.
```

区间：批大小 1–32、并发 1–8、可见条目 1–400、轮预算 100 ms–1 h、单请求超时 1 s–10 min、`max_tokens` 64–8192。

### 14.2 F10 预检的 URL 与鉴权与实际请求不一致

实际翻译请求接受以 `/v1` 结尾的 base URL 并携带 `Authorization`，预检却在 base URL 后无条件追加 `/v1/models`、且不带 apiKey：`http://mock/v1` 被探到 `http://mock/v1/v1/models`；需要鉴权的模型列表接口直接拒绝裸请求。两者都会让可用引擎被判为 `engine-unreachable`，而 service 在预检失败后根本不进入本可成功的翻译调用。

修复：`apiRoot()` 统一规范化（已以 `/v1` 结尾则不再追加），预检与 `chat/completions` 共用；`_authHeaders` 让预检也带 `Authorization`。同时区分能力缺失与不可达：`404 / 405 / 501` 视为「服务在线但未实现模型列表」，交给真正的翻译请求判定；`5xx` 仍报不可达，并在 `reason` 里带回状态码。`preflight()` 的返回值从布尔改为 `{ok, reachable, models, status, reason}`，service 侧兼容布尔返回值，自定义引擎不受影响。

### 14.3 F14 / F15 / F04 / F05 翻译状态链路

四处独立缺口，一次重构解决：

| 条目 | 原行为 | 现行为 |
|---|---|---|
| F14 | 预检在读取缓存之前，引擎离线时连已命中的译文也不使用 | 先填充并广播缓存命中，只在仍有未命中条目时才预检；不可达时保留命中并如实计数 |
| F15 | `seen` 只按 `news:0`、`tgU:0` 等位置 ID 去重，同一句英文跨面板发两次请求 | 待译文本按 `cacheKey` 聚合，一次请求的结果分发到所有引用它的条目 |
| F04 | 预算耗尽或引擎中止后，剩余条目既不计数也不标记，`status` 仍为 `ok` | 未处理条目计入 `skipped`，`status` 取 `ok / partial / failed / skipped` |
| F05 | `markFailed` 只改内存里的 `translationStatus`，不发事件，浏览器不显示「原」徽标 | 失败的批次广播 `status:'fallback'` 事件 |

新增 `summary.skipped` 与条目上的 `translationSkipped` 标记。`engine-unreachable` 现在也广播 fallback（此前 40 张卡片停在「未翻译」外观，看不出是失败还是尚未开始）。

### 14.4 F11 数字质量守卫放过符号、量级与重复尾数

旧实现把两侧数字抽成「数字字符串集合」再逐个查存在性，于是：`Change: -5%` → `变化：5%`（丢负号）、`$3bn … $3m` → 两处都写 30 亿（量级被改）、`5 people` → `5万人` 全部返回 `true`。

重写为**按出现次数**比较：每个数字归一化为「符号 × 尾数 × 量级」，百分号作为单位保留，源与译文做一对一匹配（多重集合语义）。中文把负号写成动词时（`下跌5%`）允许以否定词替代负号；日期、区间与时刻（`2026-11-13`、`10-15`、`10:00`）不再被误读为带符号数字。保留原有量级换算（`$50m` ≈ `5000万`）与「译文多出数字不判错」。

代码注释与本节都明确：这是**可信度过滤，不是语义认证**——它能发现改数字的错误，不能证明译文意思正确，漏检时仍回退原文。

### 14.5 F12 请求超时只覆盖响应头

`safeFetch` 在 `fetch()` 返回后立即 `clearTimeout`，再读 `res.text()`：服务先 flush 响应头、随后卡住 body 时，超时完全不生效。真实本机复现 `timeout=50` 实测 **229 ms** 并成功返回 `{late:true}`。

修复两层：

1. 定时器清理移入 `finally`，覆盖错误体与正常体的读取。同一复现现在 **50 ms** 中止。
2. 外层 `runSource()` 的超时向下传播：`AbortController` 经由 `AsyncLocalStorage`（`apis/utils/fetch.mjs` 的 `sourceDeadline`）传到该源内部所有 `safeFetch` / `fetchHeadText`，超时即 abort，socket 不再比它的抓取槽活得更久。此前 30 秒 `Promise.race` 只让主流程降级返回，底层请求仍在跑并可能跨轮累积。

### 14.6 F06 / F08 界面

- **F06 指数缺报价**：`mktCard` 在 `q.error || q.price == null` 时直接返回空串，卡片静默消失，失败的指数看起来像布局调整。改为保留卡位，显示 `--` 与「暂不可用 / UNAVAILABLE」，`title` 给出上游原因。
- **F08 完整原文**：文档承诺「点 `译` 可看完整原文」，但切换读的是 `headline` / `text`（注入阶段已截到 100 / 160 字符）。改为读 `headlineFull` / `textFull` / `titleFull`，原文完整写入 `data-orig`；展开时加 `.is-full`，在卡片内滚动（`max-height:132px`），长帖不会撑高滚动条。

### 14.7 F02 / F07 / F09 部署与运维

| 条目 | 问题 | 修订 |
|---|---|---|
| F02 | 容器内 `127.0.0.1` 是容器自身回环，映射端口连不上（`ERR_EMPTY_RESPONSE`） | `Dockerfile` 设 `ENV HOST=0.0.0.0`，compose 同时显式声明；对外暴露仍由 `ports:`/`-p` 决定，本机 `npm start` 默认仍是回环 |
| F07 | `clean.mjs` 只删 `runs/latest.json` 与 `runs/memory`，译文缓存 `runs/cache` 未删；且运行中的服务会把删掉的文件写回来 | 目标加入 `runs/cache`；脚本与 `DATA-RETENTION-zh.md` 都注明「先停服务再清理」 |
| F09 | `start-engine.sh` 默认 `<MODEL_PATH>/...` 与 `/opt/homebrew/bin/llama-server` | 先查 PATH 再查常见前缀；模型权重取 `TRANSLATION_GGUF` 或 `./models/*.gguf`，缺失时给出可执行提示，不留个人路径 |

### 14.8 验证

- **全量测试**：267 项，**266 通过 / 1 跳过 / 0 失败**（`zh.5` 基线 229 项 + 本轮 38 项）。新增 4 个文件：`translate-config`（6）、`translate-round-accounting`（5）、`fetch-timeout`（6）、`runtime-gaps`（10）；既有 4 个文件补 11 项。
- **F13**：负值、0、小数、文字、超界在构造即抛错；`batchSize=1` 时 3 条新闻 3 次请求正常收敛。
- **F10**：`http://mock/v1` → 探针 `http://mock/v1/models`、请求 `http://mock/v1/chat/completions`；带 key 时探针含 `Authorization`；404 → `ok:true, models:false`；500 → `ok:false, reason:'HTTP 500'`。
- **F14/F15/F04/F05**：同一句英文去重后 `requests=1`、`translated=2`；引擎离线且缓存命中时 `cached=1`、`headlineZh` 保留；全部命中时不发探针；`budgetMs=100` + 单批 150 ms 时 `translated=1 / skipped=3 / status=partial`；失败批次广播 fallback。
- **F11**：审核报告三行反例全部由 `true` 转 `false`；`预算30亿美元，援助300万美元`、`下跌5%`、`2026年11月13日10时`、`10至15个地点` 均判通过。
- **F12**：真实 `node:http` 服务（flushHeaders 后 300 ms 才发 body）→ 50 ms 中止；错误响应体同样；上层 abort 后 `safeFetch` 62 ms 结束、不再重试；`fetchHeadText` 同样生效。
- **页面实测**（Playwright，临时实例 :3118，首轮 28/29 源）：18 张指数卡、0 控制台错误、`scrollWidth === clientWidth`（1680 px）；把首张指数改成 `{error:'HTTP 429'}` 后卡位保留为 `^GSPC | -- | 暂不可用`，tooltip 为上游原因；把首条 `headlineFull` 填成 876 字符后点「译」，卡片正文由 35 字符变为 875 字符，`class="tk-head is-full"`、`scrollHeight 356 / clientHeight 132 / overflow-y auto`。

### 14.9 仍未处理

- 自由文本仍为英文：WHO 摘要、NOAA `headline`/`event`、ACLED `location`/`country`、EPA `location`/`state`、SDR 站点名——这些要走翻译链路，不是映射表（与 13.5 同）。
- `showPopup()` 正文仍用 `innerHTML`，除 SDR 站点名外未做统一转义。
- 数字守卫是可信度过滤：方向词（`rose` → `下跌`）不在检查范围，语义正确性不由此保证。
- `gdelt.conflicts/economy/health/crisis`、`topTitles` 仍无消费者；`locales/map.aircraft` 已无引用（2D 改用 `popup.airTracked`），均保留未删。
- 未做：真实 API key / 付费模型、Docker 实机构建、Node 22 干净安装、联网漏洞审计。

## 15. 第三轮审核整改：发布范围、缓存升级、数据语义与重连（2026-11-13）

基线 `70a119b`（`v2.0.0-zh.6`）。本轮针对《Crucix-第三轮审核报告》的 5 项新发现（F16–F20）、第 3 节的 F06 收尾与第 4 节的弹窗转义遗留逐条复现后修订，分两笔提交：

| 提交 | 内容 | 对应条目 |
|---|---|---|
| `8d69432` | 端口映射收敛到宿主机回环、缓存键纳入质量规则版本 | F16、F17 |
| `bdc6a0e` | Safecast 状态语义、SSE 重连校准、LLM 思路落盘、市场错误透传、弹窗转义 | F18、F19、F20、F06、§4 |

### 15.1 F16（P1）默认 Compose 把无认证仪表盘发布到所有宿主机接口

上一轮把容器内 `HOST` 改成 `0.0.0.0`，解决了映射端口无人监听的问题，但端口映射仍是 `"${PORT:-3117}:${PORT:-3117}"`——**不带宿主机地址，等于发布在 `0.0.0.0`**。项目没有身份认证，且把全部采集数据与 SSE 流交给浏览器；能不能被局域网访问变成"取决于宿主防火墙"，这不是本项目能担保的边界。

修订：

```yaml
ports:
  - "${BIND_ADDR:-127.0.0.1}:${PORT:-3117}:${PORT:-3117}"
```

容器内仍绑 `0.0.0.0`（回环在容器内不可达），宿主机默认只发布回环。需要局域网访问时显式 opt-in：

```bash
BIND_ADDR=0.0.0.0 docker compose up
```

测试同时断言两件事：`Dockerfile` 的 `ENV HOST=0.0.0.0`、compose 的 `HOST: 0.0.0.0`（容器内），以及端口映射里宿主机侧为 `127.0.0.1`、且不再存在裸 `"${PORT}:${PORT}"` 形式。此前只断言"存在 HOST 与 ports"，无法发现这一层。

### 15.2 F17（P2）旧的错误译文缓存绕过了新的数字校验

`numbersPreserved()` 在 `zh.6` 重写为按出现次数比较符号与量级，但缓存键只含 `PROMPT_VERSION='zh-news-v4'`，缓存格式版本也是 1。于是升级前的条目仍是有效命中，`service.run()` 命中后直接写入 `headlineZh` 并置 `ok`，**根本不会再过一遍新守卫**：新生成的译文与历史缓存执行了两套接受标准。

修订两层：

1. `lib/translate/prompt.mjs` 新增 `QUALITY_VERSION = 'zh-numbers-2'`，语义是"决定一条译文是否合格"的规则版本（数字守卫、文字/长度启发式）。规则一改就递增。
2. `cacheKey()` 把 `promptVersion`、`qualityVersion`、`model` 与原文一起哈希；`FORMAT_VERSION` 升到 2，加载到 v1 文件时整体丢弃。

为什么整份丢弃而不是只换键：旧键在新方案下永远不再命中，条目会变成再也用不到、却每次 `save()` 都重新写回磁盘的死尾。代价是升级后第一轮要重新翻译一次（约 3 分钟），`zh.7` 之前的译文不会复用。

测试用一个 v1 文件复现报告里的场景——原文 `Budget $3bn and aid $3m`、错误译文 `预算30亿美元，援助30亿美元` 存在旧键下：纯函数判 `false`，加载后 `cache.size === 0`，运行 `TranslationService` 得到 `cached=0 / translated=1`，引擎被重新调用；另有用例确认 v2 文件能正常命中、写回后 `qualityVersion` 落盘。

### 15.3 F18（P1）Safecast 全部请求失败仍报告来源成功与"所有站点正常"

```js
const measurements = Array.isArray(data) ? data : [];   // 错误对象 → 空数组
```

`safeFetch` 失败时返回 `{ error }`、响应不是 JSON 时返回 `{ rawText }`，两者都被压成空读数。六个站点因此全是 `recentReadings: 0, anomaly: false`，`briefing()` 正常 resolve，`runSource` 记为 `status: 'ok'`，前端再用 `D.nuke.every(s=>!s.anom)` 得出 `true`——**把缺失证据变成了"全部正常"**（顺带：`[].every(...)` 也是 `true`）。

修订：

- 每个站点区分 `ok`（有数值读数）、`no-data`（请求成功但区域无近期读数）、`unavailable`（请求本身失败），并各自带 `error` 原因。
- **全部站点无读数时抛错**，由 `runSource` 记为 `status: 'error'`，`28/29` 这类成功率不再把故障算作成功。
- 部分站点有数据时输出 `coverage`，signals 不再无条件宣称全部正常：`Only 2 of 6 nuclear sites returned readings (3 unavailable, 1 without recent data) — normal levels cannot be confirmed for the rest`；若同时有异常，异常信号之后补一句"覆盖 1/6 站点"。
- 合成层新增 `buildNuke()`：保留每站 `status`/`error`，输出 `nukeMeta`（`total / withData / unavailable / error / complete`），`complete` 显式要求"有站点且每站都有读数"。
- 前端左栏改为四态横幅：`无任何读数` / `检测到异常` / `N 个站点有读数…`（`{n}/{total}`）/ `所有站点正常`；每行悬停显示该站的上游失败原因；2D/3D 弹窗的状态位也改为"有无读数"而非"是否异常"。

实测（Playwright，注入三种数据）：6 站全无读数 → 横幅 `⚠ 无任何读数`、六行 `无数据`；3 站有数据且有 1 站异常 → `⚠ 检测到异常`；2/6 有读数且无异常 → `● 2/6 站点有读数`。真实一轮中 Safecast 30 秒超时，现在明确计入失败来源（27/29），而不再贡献"成功 + 全站正常"。

### 15.4 F19（P2）SSE 重连不补发快照

服务端只写 `data: {"type":"connected"}`，没有事件 ID、没有重放；浏览器 `onerror` 关闭旧连接、5 秒后重连，既不重新拉 `/api/data`，也不处理握手。断线期间完成的抓取与翻译全部丢失，页面继续渲染旧轮次，译文停在英文，直到下一次完整抓取。

修订：

- 服务端握手带轮次号与抓取状态：`{"type":"connected","roundId":"<meta.timestamp>","sweepInProgress":…,"serverTime":…}`。
- 客户端新增 `roundTs()` / `applyRound(next, flash)` / `resync()`：
  - 首次连接：只在 `roundId` 与页面当前轮次不一致（首屏 GET 与建立 SSE 之间完成了新一轮）时才补拉；
  - 重连：无条件补拉，因为同轮次的译文只存在于服务端那份数据里；
  - 所有载荷（SSE `update` 与补拉结果）都按 `meta.timestamp` 比较，**旧数据不会覆盖新数据**，避免慢 GET 把页面回退一轮。
- `translations` 事件的轮次过滤保持不变。

测试用 `node:vm` 执行 jarvis.html 里**真实的** `connectSSE`（假的 `EventSource` + `fetch`）：首连同轮次不发请求；首连异轮次补拉并替换；断线后重连（同轮次）补拉一次；旧快照不覆盖；旧 `update` 被忽略、新的生效；旧轮次译文事件被丢弃。

### 15.5 F20（P2）LLM 思路在生成前归档，`previousIdeas` 实际为空

`synthesize()` 初始化 `ideas: []`，`server.mjs` 先 `memory.addRun(synthesized)`——`addRun` 把本轮 unshift 进 `hot.runs`，压缩保存的就是空 ideas。随后 `memory.getLastRun()?.ideas` 取到的正是**刚插入的本轮**，永远是空数组；LLM 生成后只改 `synthesized.ideas`，没有回写已归档的记录。

修订：

- 在 `addRun()` **之前**读取 `previousIdeas`（上一轮已落盘的真实思路）。
- `MemoryManager.updateRunIdeas(timestamp, ideas)`：按轮次号找到归档记录写入压缩后的 ideas 并 `_saveHot()`；抽出的 `compactIdeas()` 让 `addRun` 与回写在形状上完全一致。
- `server.mjs` 在生成成功后调用回写，hot/cold 历史因此记录仪表盘实际展示的思路。

测试：两轮连续——第一轮归档为空、回写后 `getLastRun().ideas` 有一条；第二轮在 `addRun` 之前读到该条；`hot.json` 落盘且重载后仍在；未知轮次号返回 `false` 且不改历史。另有源码顺序断言（`previousIdeas` 读在 `addRun` 之前、回写在生成之后）。

### 15.6 F06 收尾：上游失败原因被合成层丢弃

上一轮把 `mktCard` 改成保留卡位并显示 `q.error`，但 `dashboard/inject.mjs` 的 indexes / rates / commodities / crypto 映射没有复制 `error`，真实接口失败进入合成层后只剩通用文案——CHANGES 14.6 里直接往浏览器写 `{error:'HTTP 429'}` 的验证绕过了这一层。

修订：抽出 `buildMarkets(yfData)`，四组报价统一保留 `error`，并新增 `markets.unavailable`（失败条数）。实测把首张指数改成 `error: 'HTTP 429: Too Many Requests'` 后，卡片为 `S&P 500 | -- | 暂不可用`，悬停显示该原因。

### 15.7 弹窗转义（第 4 节遗留）

`showPopup()` 的正文走 `innerHTML`，而十余处正文来自上游文本（WHO 摘要、NOAA `headline`、Telegram 帖子、ACLED `location`/`country`、EPA 站点字段）。修订：

- 新增 `safePopupHtml()`，在**汇点**上只保留 `<br>`、其余 `<` 一律转义（`<br onclick=…>` 这类带属性的写法同样被转义）；调用方仍可自由用 `<br>` 排版。
- 3D `pointLabel()` 的 `popHead`/`popMeta` 加 `escHtml()`。
- `.pp-head` 与 `.pp-meta` 原本已是 `textContent`，保持不变。

### 15.8 验证

- **全量测试**：310 项，**309 通过 / 1 跳过 / 0 失败**（`zh.6` 基线 267 项 + 本轮 43 项）。新增 5 个文件：`safecast-status`（12）、`sse-reconnect`（7）、`llm-ideas-memory`（7）、`translate-cache-upgrade`（7）、`map-popup-escape`（8）；`runtime-gaps` +3、`translate-engine` 断言改用 `FORMAT_VERSION`。
- **交付物双验证**：解包 130 个文件与 `git ls-tree` 完全一致；补丁在干净 `3db7068` 基线上 `git apply --check` 通过，应用后 `git write-tree` = `53dd477213d07e8b9387366f5fb2eb40760cf1dd`，与 `bdc6a0e` 的树哈希一致；解包快照再跑全量测试仍为 309 通过 / 1 跳过。
- **页面实测**（Playwright，临时实例 :3119，首轮 27/29 源）：三种核设施状态横幅与逐站 tooltip 正确、0 控制台错误、`scrollWidth === clientWidth`；市场占位卡显示上游原因。
- **SSE 握手**：`curl /events` 首帧为 `{"type":"connected","roundId":"2026-11-13T15:41:36.596Z","sweepInProgress":true,…}`。

### 15.9 仍未处理

- 外层交付文档（`docs/`、`docs/delivery/`）仍在 `crucix/` Git 管理边界之外，源码包能固定代码、不能固定这些报告；是否并入仓库会改变交付包结构，等确认（F03 残留）。
- CI 仍只构建发布镜像，没有 `npm test` 门禁；`Dockerfile` 仍用 `npm install --production`（有 lockfile，可改 `npm ci`）。本轮未改构建流程。
- 自由文本仍为英文：WHO 摘要、NOAA `headline`/`event`、ACLED `location`/`country`、EPA `location`/`state`、SDR 站点名——需走翻译链路而非映射表（与 13.5、14.9 同）。
- 数字守卫仍是可信度过滤：方向词（`rose` → `下跌`）不在检查范围，语义正确性不由此保证。
- `gdelt.conflicts/economy/health/crisis`、`topTitles` 仍无消费者；`locales/map.aircraft` 已无引用，均保留未删。
- 未做：Docker 实机构建与局域网探测、Node 22 干净安装、联网漏洞审计、真实浏览器断网端到端。

## 16. 第四轮审核整改：实时显示一致性与历史数据契约（2026-11-14）

基线 `bdc6a0e`（`v2.0.0-zh.7`）。本轮针对《Crucix-第四轮审核报告》的 5 项新发现（F21–F25）逐条复现后修订，分两笔提交：

| 提交 | 内容 | 对应条目 |
|---|---|---|
| `4f3697b` | 同轮次 SSE 版本比较、二维地图按模式刷新 | F21、F22 |
| `71172fb` | delta 历史字段与阈值接线、容器健康检查端口 | F23、F24、F25 |

本轮 15 个文件 +1078 / −24 行；其中 `server.mjs` 的两组改动按 hunk 分入两笔，中间态（39 项相关测试）与终态（全量 350 项）均通过。

### 16.1 F21（P2）SSE 只排序抓取轮次，无法保护同轮次的译文增量

`applyRound()` 只拒绝 `incoming < current` 的轮次时间戳，而**翻译持续修改内容时 `meta.timestamp` 不变**。已用 VM 执行页面真实函数复现：对同一轮发起一个挂起的 `/api/data` GET → SSE 先推送该轮中文译文（`headlineZh` 已写入）→ 旧 GET 随后返回同时间戳、无译文的快照 → `applyRound` 接受它，中文被清掉，且之后没有同条译文事件可恢复。首次连接还有变体：首屏 GET 与 SSE 建立之间完成翻译时，hello 的 `roundId` 仍相同，原设计不 resync，间隙里的译文同样漏掉——旧测试「首连同轮次不发请求」恰好把这个遗漏固定为预期行为。

修订（服务端 + 客户端两层）：

- 服务端新增单调计数器 `dataRevision`：每次 `update` / `translations` 广播递增，并把版本号写进 `currentData` 与事件顶层；`/api/data` 在**响应时**用 `{...currentData, revision: dataRevision}` 盖章；`connected` 握手带 `revision`。
- 客户端按 `(roundId, revision)` 比较：轮次号仍优先，同轮次拒绝 revision 更小的载荷；`translations` 事件把 `D.revision` 抬到事件版本；hello 的 revision 与页面不一致时也触发 resync（打通首次连接间隙）。
- **同 revision 仍接受**：重连必须能应用它正在显示的那一轮的完整快照。报告提醒的「单纯把 `<` 改成 `<=`」会拒绝这种快照，因此没有采用。

复现测试从失败转通过：`test/sse-revision.test.mjs` 用可挂起的 fetch + 会真正写 `D` 的 `applyTranslations`，覆盖慢 GET、首连间隙、版本盖章、同轮旧 update、同版接受、新一轮优先；`test/server-revision.test.mjs` 在 VM 里执行真实的 `roundHello()` / `broadcast()`，跨两轮抓取与两批译文检查计数器递增。真实实例上 `/api/data` 与 `/events` 首帧同为 `revision: 1`、`roundId` 一致；浏览器里注入旧版快照被拒（`rejected=false`）、同版快照接受（`accepted=true`），`D.revision` 不变。

### 16.2 F22（P2）自动数据刷新未重绘二维地图

`SSE update` 与重连 `resync` 都经 `applyRound → reinit`，而 `reinit` 重绘四个面板后只调 `plotMarkers()`；后者在 `globe` 未初始化时直接 `return`。二维标记 `plotFlatMarkers()` 只由 `drawFlatMap()` 调用（初始化、模式切换、视口变化），不在普通数据刷新路径上。VM 复现：设 `isFlat=true, globe=null` 执行真实 `reinit`，四个面板都渲染，二维绘制次数为 0。

修订：

- 新增 `refreshMapData()`，按 `isFlat` 分派到 `plotFlatMarkers()` 或 `plotMarkers()`；底图尚未加载时（`flatSvg` / `flatProjection` 为空）跳过，`drawFlatMap()` 的世界地图返回后会用**最新 D** 自行绘制。
- `plotFlatMarkers()` 现在先移除旧的 `g.markers` 与 `g.corridors-layer` 再追加，避免每轮累积点位与点击回调；末尾用 `d3.zoomTransform()` 把当前缩放 `k` 重新应用到新圆点与标签（位置变换本来就在 `flatG` 上，不受影响）。**底图不重新请求**。

实测（Playwright，1680px，页面默认二维模式）：19 个 `marker-label`、1 个 `g.markers`；把 `D.air[0].total` 改为 `98765` 并调用真实 `reinit()` 后，标签出现 `中东 98765`，`g.markers` 仍为 1 个，0 控制台错误、`scrollWidth === clientWidth`。测试 `flat-map-refresh.test.mjs` 用链式 d3 替身执行真实 `reinit` / `plotFlatMarkers`，断言两轮标签内容不同、旧组被移除、底图未就绪时不抛错。

### 16.3 F23（P2）历史压缩丢失变化分析所需的 metals 与 health

两层缺陷，先复现再一起修：

```text
DIRECT : gold, silver
STORED : source_degradation
COMPACT metals: undefined   health: undefined
```

1. `_compactForStorage()` 既没有 `metals` 也没有 `health`，而下一轮比较的 `previous` 正是这份压缩记录。于是贵金属变化长期漏报；两轮都有同样 3 个失败源时，上一轮被当成「0 个失败」，再次误报 `source_degradation`。
2. 更上游：`synthesize()` 用 `Object.entries(data.sources)` 构造 `health`，而 `fullBriefing()` 只把 `status === 'ok'` 的源放进 `data.sources`。当前归档实测 `crucix.sourcesFailed=2`（GDELT、Safecast）、`timing` 有 29 项，但 `health` 只有 27 项、真正失败的源**完全缺席**；反倒是 FRED / EIA / Space 因为各自数据对象里带内部 `error` 字段被标成 `err`。`err` 与「该来源是否失败」并不是一回事。

修订：`buildHealth(data)` 以 `timing`（全量名单）为主，合并 `errors` 中的名字，旧归档无 `timing` 时回退 `sources`；`err` 由来源状态/错误列表判定，`stale` 仍取源数据。`_compactForStorage()` 补 `metals`（只存标量，不存 `goldRecent`/`silverRecent` 数组以免 `hot.json` 膨胀）与 `health`（`n/err/stale`）。新增导出常量 `DELTA_INPUT_FIELDS`，列出引擎读取的全部 16 个顶层字段，由契约测试逐项核对压缩结果。

结果：`/api/data` 的 `health` 为 **29 项，`err = GDELT, Safecast`**。测试覆盖「完整数据直算 vs 经存储/重载」语义一致、失败集合真的扩大时仍能报一次降级、旧格式归档回退。

> 如实说明：`dashboard/public/jarvis.html` 里的 `srcHtml` 变量目前没有被插入 DOM（数据源列表不渲染）。本轮修正影响的是 `/api/data` 契约与 `source_degradation` 告警，不改变现有界面；该未使用变量列在 16.7 保留项中。

### 16.4 F24（P2）配置中的 delta 阈值没有传入实际运行路径

静态确认 + 运行复现：`server.mjs` 只用 `new MemoryManager(RUNS_DIR)`，`MemoryManager.addRun()` 恒以 `computeDelta(..., {}, ...)` 调用引擎，`config.delta.thresholds` 没有任何消费者。

```text
computeDelta with {wti:10} : []
computeDelta with defaults  : ["wti"]
MemoryManager.addRun         : ["wti"]   (引擎拿到 {})
```

修订：新增 `lib/delta/thresholds.mjs`，`normalizeThresholds()` 校验 `numeric` / `count` 两组——有限数、≥ 0、组名与指标名合法，否则抛 `DeltaConfigError`；`MemoryManager(runsDir, { thresholds })` 构造时校验并保存，每轮把 `this.thresholds` 传给 `computeDelta`；`server.mjs` 注入 `config.delta?.thresholds`，非法值在监听端口之前打印变量名并退出（与翻译配置一致）。`crucix.config.mjs` 保留手写示例，并新增容器友好的 `DELTA_THRESHOLD_NUMERIC` / `DELTA_THRESHOLD_COUNT`（JSON 对象）覆盖。

测试 `delta-threshold-wiring.test.mjs` 从 **env → config → normalize → MemoryManager → 两轮 delta** 走通：设 `{"wti":10}` 后 WTI 100→104 不触发，未配置时默认 3% 仍触发；`count` 组同样生效；重载 `hot.json` 后仍生效；8 种非法值（负数、字符串、Infinity、NaN、拼错的组名、带空格的指标名、数组、标量）逐一被拒；另有源码接线断言。

### 16.5 F25（P2）Docker 健康检查写死 3117

应用与 Compose 都允许改 `PORT`，镜像的 `HEALTHCHECK` 却始终请求 `http://localhost:3117/api/health`；`PORT=3118` 时服务正常但容器被标为 unhealthy。

修订：新增 `scripts/healthcheck.sh`，在容器 shell 里展开 `${PORT:-3117}`，用 Node 自带的 `fetch`（5 秒 abort，不依赖 busybox wget 的行为差异）探测 `/api/health`；`Dockerfile` 声明 `ENV PORT=3117` 并让 `HEALTHCHECK` 调用该脚本。`EXPOSE 3117` 是构建期元数据，不影响运行期端口，已在注释中说明；对外映射仍由 `ports:` / `-p` 决定。

实测：真实应用起在 `PORT=3120` 时 `sh scripts/healthcheck.sh` 返回 0，换成无人监听的 3199 返回 1；测试 `docker-healthcheck.test.mjs` 另用临时端口起一个真实 HTTP `/api/health` 端点验证脚本，并断言 Dockerfile / Compose / config 三者共用 `PORT`。

### 16.6 验证

- **全量测试**：350 项，**349 通过 / 1 跳过 / 0 失败**（`zh.7` 310 项 + 本轮 40 项）。新增 6 个文件：`sse-revision`(6)、`server-revision`(4)、`flat-map-refresh`(5)、`delta-storage-contract`(6)、`delta-threshold-wiring`(15)、`docker-healthcheck`(4)。按报告建议，新增测试以**真实函数的跨轮状态变化**为主：挂起的 GET 与 SSE 增量并发、两轮标签内容、两轮历史比较、配置经多次重载生效，而非只检查函数或字符串是否存在。
- **中间态**：第一笔提交后的暂存树跑 39 项相关测试全通过；第二笔提交后跑全量 350 项通过。
- **交付物双验证**：解包 **138 个文件**与 `git ls-tree` 逐项一致；补丁在干净 `3db7068` 副本上 `git apply --check` 通过，应用后 `git write-tree` = `8afcbe3e85c1f30abd9a6ff42c24e3911fe4b4f4`，与 `71172fb` 的树哈希一致；解包快照复跑 350 项仍为 349 通过 / 1 跳过。
- **真实实例**（临时 `:3120`）：`/api/data` 与 `/events` 首帧 `roundId` / `revision` 一致；`health` 29 项、失败源 2 个；非默认端口探针成功、错误端口失败。
- **浏览器实测**（Playwright，1680px）：二维地图两轮刷新后标签更新且 markers 不叠加；旧 revision 快照被拒、同 revision 被接受；0 控制台错误、无横向溢出。

### 16.7 仍未处理

- 外层交付文档（`docs/`、`docs/delivery/`）仍在 `crucix/` Git 管理边界之外；源码包能固定代码、不能固定这些报告（F03 残留）。CI 仍缺 `npm test` 门禁，`Dockerfile` 仍用 `npm install --production`（有 lockfile，可改 `npm ci`）——本轮未改构建流程。
- 前端 `srcHtml` 是未使用变量，数据源列表未在界面渲染；本轮只修正了 `health` 的数据契约（见 16.3 注）。
- `DELTA_INPUT_FIELDS` 是人工维护的清单：契约测试能拦住「压缩时漏字段」，但不能自动发现引擎新增的 `extract` 路径，新增指标时需同步两处。
- 自由文本仍为英文：WHO 摘要、NOAA `headline`/`event`、ACLED `location`/`country`、EPA `location`/`state`、SDR 站点名——需走翻译链路而非映射表（与 13.5、14.9、15.9 同）。
- 数字守卫仍是可信度过滤：方向词（`rose` → `下跌`）不在检查范围；`gdelt.conflicts/economy/health/crisis`、`topTitles` 仍无消费者；`locales/map.aircraft` 已无引用，均保留未删。
- 未做：Docker 实机构建与局域网探测、真实浏览器断网端到端、Node 22 干净安装、联网漏洞审计、付费/真实模型集成。


## 17. 第五轮审核整改：重连版本完整性、配置入口与阈值语义（2026-11-14）

基线 `71172fb`（`v2.0.0-zh.8`）。本轮针对《Crucix-第五轮审核报告》的 4 项 P2（F26–F29）逐条在本机复现、确认根因后再修订，分两笔提交：

| 提交 | 内容 | 对应条目 |
|---|---|---|
| `3232921` | 重连基线快照 + 增量重放、缺口有界重拉 | F26 |
| `8b989b5` | 翻译配置原始值校验、delta 指标白名单与零阈值语义 | F27、F28、F29 |

本轮 9 个文件 +565 / −26 行（3 个新增测试文件）；全量测试由 350 项增至 **384 项（383 通过 / 1 跳过 / 0 失败）**。

### 17.1 F26（P2）把「收到的最大版本」误当作「内容已完整」

复现（Node VM 执行页面真实 SSE 函数）：客户端停在 revision 1，断线期间错过 revision 2 的「译文甲」；重连握手给出 revision 2，GET 携带含「译文甲」的完整 revision-2 快照但被挂起；此时 revision 3 的「译文乙」经 SSE 先到，客户端只写入乙却把 `D.revision` 抬到 3，随后到达的 revision-2 基线被 `applyRound()` 以「同轮次旧版本」拒绝。复现输出 `finalRevision: 3`、`newsFeed[0]` 无译文、`missed: true`，与报告证据一致。

根因：`translations` 是**增量**，只含一个批次，其版本号不代表该版本之前的全部增量都已到达。`zh.8` 用 `D.revision`（显示版本）同时承担「排序依据」与「完整覆盖依据」，两者语义不同。

修订（`dashboard/public/jarvis.html`）：

- 新增 `coveredRev`：只有完整快照（GET 响应或 `update` 载荷）能推进；`D.revision` 仍表示已显示到的最高版本。`applyRound()` 改为与 `coveredRev` 比较，同版本仍接受（重连补完整快照所需）。
- `translations` 事件写入有界队列（上限 200 条），完整快照应用后按**版本号升序**重放 `revision > coveredRev` 的增量，并丢弃已被快照包含的事件；切换轮次时清空队列。
- 重连时 `resync(expectedRev, attempt, allowGapRetry)`：若**完整基线**仍低于握手版本，再补拉一次完整快照（最多一次）。判据用 `coveredRev` 而非 `D.revision`，避免部分增量掩盖缺口；首次连接不做此补拉，保持 `zh.8` 的既有行为。

验证：报告反例转为两条译文都在；另覆盖乱序增量按版本重放、缺口有界补拉、部分增量不掩盖落后基线、旧轮次增量不污染新轮次、同轮旧快照仍被拒。既有 `sse-revision` / `sse-reconnect` / `server-revision` 共 17 项无回归。

### 17.2 F27（P2）config 在校验前销毁原始环境变量

复现（独立进程加载真实 config 后调用真实 `assertTranslationConfig`）：`TRANSLATION_BATCH_SIZE` 取 `0 / 1.5 / garbage / 8garbage` 时校验全部通过，实际值分别被改成 `8 / 1 / 8 / 8`；`-1` 仍被拒，合法 `4` 正常。根因是 `crucix.config.mjs` 的 `parseInt(process.env.X) || 默认值`，`server.mjs:71` 的无条件启动校验拿到的是已丢失语义的数字。

修订：新增 `translationEnv(name, fallback)`，仅对**真正缺失或空值**给出文档默认值，其余保留原始字符串；6 个数值项（含新增的 `maxTokens`）统一由 `lib/translate/options.mjs` 的 `positiveInt()` 解析与范围校验。`TranslationService` / `TranslationEngine` 内部本就调用 `normalizeServiceOptions()` / `normalizeEngineOptions()`，因此 config 保留字符串不影响运行值。`timeoutMs` 的文档默认值 120000 保持不变。`.env.example` 补上错误示例、`TRANSLATION_MAX_TOKENS` 与「0/分数/文字会启动失败」的说明。

验证：4 组非法值加负数、越界值在 env→config→校验链路上全部拒绝；合法 4 归一化后 service 得到整数 4；未设置回落 8；另有静态断言防止 `parseInt(process.env.TRANSLATION_` 回潮。真实进程实测 4 组非法配置均在监听端口前 `FATAL` 并以退出码 1 结束。

### 17.3 F28 / F29（P2）阈值校验的「存在性」与「零」语义

- **F28**：`KEY_RE = /^[a-z0-9_]+$/i` 只检查字符形状，`normalizeThresholds({numeric:{wtii:10}})` 原样返回，`computeDelta()` 却按真实键取阈值，配置静默失效。改为由 `lib/delta/engine.mjs` 导出 `DELTA_METRIC_KEYS`（直接由 `NUMERIC_METRICS` / `COUNT_METRICS` 生成，单一事实来源），`thresholds.mjs` 按组做白名单校验，并在指标属于另一组时给出提示。近似拼写、错误大小写、跨组放错均被拒。
- **F29**：`Math.abs(diff) >= threshold` 在 `threshold=0, diff=0` 时成立，severity 又因 `0 >= 0*5` 判 `critical`，复现输出 `{"key":"urgent_posts","change":0,"severity":"critical"}`。修订为两层：配置层要求**大于 0 的有限数**（`1` 已表示「任何非零变化」）；引擎层要求 `diff !== 0`，且 severity 倍数基准取 `max(threshold, 1)`（numeric 组同样处理），即使调用方绕过 `normalizeThresholds` 也不会把零变化标为 critical。

验证：白名单与 `DEFAULT_*_THRESHOLDS` 键集合同源断言；5 组非法名称、4 组非法数值被拒；零/正/负变化 × 零阈值/默认阈值/阈值 1 共 5 种组合中，零变化无信号，真实变化仍产生非 critical 信号。真实进程实测 `{"urgent_posts":0}` 与 `{"wtii":10}` 均启动失败。

### 17.4 验证与交付

- **全量测试**：384 项，383 通过 / 1 跳过 / 0 失败（`zh.8` 350 项 + 本轮 34 项）。新增 3 个文件：`sse-revision-gap.test.mjs`（6）、`translate-env-config.test.mjs`（14）、`delta-threshold-boundaries.test.mjs`（14）。中间态（第一笔提交后）23 项 SSE 相关测试全通过。
- **真实实例**（临时 `:3122`，`TRANSLATION_PROVIDER=off`）：首轮抓取后 `/api/data` = HTTP 200、`revision: 1`、`health` 29 项；`/events` 首帧 `connected` 的 `roundId` / `revision` 与快照一致；服务以 SIGTERM 正常退出。4 组非法环境配置均在监听前 `FATAL` 退出。
- **交付物双验证**：`crucix-zh-8b989b5.tar.gz` 解包 141 个普通文件与 `git ls-tree` 一致；`crucix-zh-3db7068-to-8b989b5.patch` 在干净 `3db7068` 导出副本上 `git apply --check` 通过，应用后 `git write-tree` = `dd87a56f0bf2e6cbaa3a7131c40988e842e53c22`，与 `8b989b5` 的树哈希一致；解包副本复跑全量 384 项通过。SHA256 见 `INSTALL-zh.md` 第 2 节。

### 17.5 仍未处理

- 外层交付文档（`docs/`、`docs/delivery/`）仍在 `crucix/` Git 管理边界之外（F03 残留）；CI 仍缺 `npm test` 门禁，`Dockerfile` 仍用 `npm install --production`。
- 未做真实浏览器断网端到端、Docker 实机构建与局域网探测、Node 22 干净安装、联网漏洞审计、真实模型或消息平台集成；F26 的重连行为由 VM 执行真实前端函数 + 真实实例握手验证，**不声称覆盖所有浏览器网络时序**。
- `DELTA_INPUT_FIELDS` 仍是人工维护清单；自由文本英文、数字守卫不做方向语义、`gdelt.*` 预留字段与 `locales/map.aircraft` 未删等历史项保持不变。
- `docs/aihot-integration/Plan.md` 与 `Tasks.md` 仍为**待审核**状态，其编制时的代码基线为 `zh.8`。本轮只同步了这两份文档中的基线数值与测试总数（文档自身版本升至 v1.2），**方案与决策点未改、AIHOT 接入代码未实施**；放行后须按届时基线重新核对。

### 17.6 交付文档勘误：安装目录与归档前缀错配（F30，代码零改动）

第六轮审核发现一处**只影响交付文档、不影响代码**的错误，在此单独登记，不改动版本号与交付产物。

- **现象**：`INSTALL-zh.md` 的方式 A 安装命令为 `tar -xzf crucix-zh-8b989b5.tar.gz` + `cd crucix-zh-8b989b5`，但 `crucix-zh-8b989b5.tar.gz` 的真实顶层目录是 `crucix/`；在干净目录照抄会在 `cd` 处失败。第 8 节更新示例（`cd crucix-zh-<新提交>`）沿用同一错误假设。
- **根因**：`zh.1`–`zh.8` 的归档前缀一直是带版本目录的 `crucix-zh-<提交>/`（已逐个核对历史包：`f95b38c`、`fc18659`、`71172fb` 均如此），`zh.9` 打包时前缀改成了固定的 `crucix/`，而安装文档仍按旧约定书写。文档与产物各自内部一致，**两者之间失配**。
- **修订**：不改动已交付的压缩包（代码内容与哈希均正确），改为让文档与产物对齐，并把规则写死，避免再次漂移：
  1. 方式 A 安装命令改为 `cd crucix`，并加注"解包目录是 `crucix/`，与文件名中的提交号无关"。
  2. 新增「归档目录规则」：归档前缀固定 `crucix/`，版本只体现在文件名，不进目录名；后续 `npm ci` / `npm start` / systemd `WorkingDirectory` 一律按 `crucix/` 书写。
  3. 历史包说明处补注：`zh.1`–`zh.8` 是版本化前缀，复核历史包时按各自顶层目录 `cd`，不要套用新规则。
  4. 第 8 节更新示例改为"解到暂存目录再改名并列"的三行流程（固定前缀下直接解包会与正在运行的 `crucix/` 合并），并补回退说明。
  5. 方式 A 后增加自检命令（`tar -tzf … | head -1` 期望 `crucix/`）。
- **未改动**：`T5-test-report.md` 第 205 行的 `cd crucix-zh-f95b38c` **是当时正确执行的记录**（该包前缀确实是 `crucix-zh-f95b38c/`），属历史证据，按事实保留，不做追溯性改写。
- **验证（实机演练，非纸面）**：在干净临时目录按新方式 A 执行 → 顶层 `crucix/`、`test -f crucix/package.json` 通过、解包普通文件 **141 个**与 `git ls-tree` 的 141 个一致；第 8 节"暂存 + 改名 + 沿用 `.env`"流程演练通过（含回退目录保留）。两次演练的临时目录均已清理。
- **影响面**：仅 `docs/INSTALL-zh.md` 三处文本与一处新增规则/自检。`crucix/` 工作树、tag `v2.0.0-zh.9`、快照与补丁 SHA256 全部不变（外层 `docs/` 本就不在 `git archive HEAD` 范围内，见 F03）。

> 版本处理说明：本条为对 `zh.9` 自身交付文档的勘误，**不产生新代码版本**，故不新增 tag、不重打快照（代码零改动，重打只会让同名文件出现两个哈希）。若后续希望文档修正也占用独立版本号，可在下一轮一并升级版本链。

---

## 18. 接入 AIHOT 中文 AI 资讯（2026-11-21 起，实施中）

本章记录方案 A（非注册式采集 + 独立「AI 资讯」面板 + 默认关闭）的接入实施。计划与步骤见 `docs/aihot-integration/Plan.md` / `Tasks.md`（v1.9 已放行，D1–D12 全部确认、D12=甲、验收标准与改代码授权已批）。任务按 A0 → A9 顺序推进，逐任务留证；任一中止条件成立即停止回报。

### 18.0 A0 · 合规确认与基线固化（2026-11-21，无代码改动）

- **放行复核**：放行检查表 #1–#7 全勾；D1–D12 结论有效。D1 限个人非商业本机测试（不申请书面授权；转对外/商业/公开演示即失效）；D12=甲（`server.mjs` 五处 + 外层浅拷贝）。
- **Git 基线**：工作树干净；HEAD `8b989b52007f868b7cd718fc35eccee4635bf4db` / tag `v2.0.0-zh.9`（exact-match）。
- **环境**：Node `v22.22.2`、npm `10.9.7`、macOS 27.2.1 (26B131) arm64。（第十轮评审方报告的 v26.13.1 / npm 11.20.0 与本机实测不同，以本机为准，均满足 `engines >=22/>=10`。）
- **测试基线**：`npm test` = `# tests 384 / # pass 383 / # skipped 1 / # fail 0`，与冻结值一致。
- **常量**：`SOURCE_COUNT=29`、默认 `127.0.0.1:3117`、刷新 15 分钟；`lib/aihot/` 尚不存在（AIHOT 代码零改动）。
- **证据**：`/tmp/crucix-aihot-evidence/A0-baseline.md`、`a0-baseline-test.log`（仓库外，A9 后清理）。
- **结论**：A0 完成判据四项齐全、无中止条件触发，放行进入 A1。

### 18.1 A1 · 接口证据固化（2026-11-21，无代码改动）

- 合规间隔实测：首取 22:56:49、复验 22:57:54（65s），两端点**均取得真实 304**（items `0.89s`、hot `0.27s`，0 字节）。首取均 200（items 4641B、hot 2473B）。
- 响应头（两端点一致）：`Cache-Control: max-age=60, s-maxage=60, must-revalidate`、`x-aihot-policy-version: 1.1`、`x-aihot-commercial-use: written-authorization-required`、`x-aihot-contact: agent@virxact.com`。
- 字段存在性：items 顶层 `{items,page,query,schemaVersion}`（**无顶层 attribution/notice**）、条目字段与 §2.3 全部吻合；hot 顶层 `{count,items,schemaVersion}`，**数组在 `items` 键**（文档示意 `hot[]`，§2.3 原文为"按端点取各自数组"），热点 `links.story` 实际路径为 `/story/<uuid>`（单数，文档 §4.8 写 `/stories/`）——两者均为实现映射细节，采集层已按实测对齐，不触发中止条件。
- `/api/v1/agent` 确为 Markdown 使用说明（非数据源）；OpenAPI 3.1.0/API 2.0.0；本阶段代码不引用 `/api/public/*` 与旧域名。
- 证据：`a1-fetch.log`、`A1-contract.md`、`*.json` 样本（仓库外）。

### 18.2 A2 · 条件请求封装（提交 `0d28b21`）

- 新增 `apis/utils/fetch-conditional.mjs`：UA `aihot-api/2.0.0`（可选 `aihot-actor/<uuid>`）、`Accept-Encoding`、`If-None-Match`、`AbortSignal` + 超时；返回 `{status,headers,body,category,ok,error,retryAfterMs,requestId}`。
- 错误分类：200/304（空正文不算失败）/429（带 Retry-After，fail fast 不重试）/5xx/566-567（保留 requestId）/超时/中断/网络/非 JSON。**不改**共享 `safeFetch`。
- `Retry-After` 支持 delta-seconds 与 HTTP-date；超时/中断优先于泛化网络错误。
- 11 项测试（`aihot-fetch.test.mjs`），含 undici gzip 透明解压（含手动设 `Accept-Encoding`，验证 P2-3 在当前 Node 22 版本不破坏解压）。

### 18.3 A3 · 调度、缓存与采集契约（提交 `7c41db5`）

- `lib/aihot/url.mjs`：`self/story/external/text` 四类；`hostname` 精确比较（伪装域名/查询串/userinfo 全降级）；兼容 `/story/` 与 `/stories/`。
- `lib/aihot/scheduler.mjs`：按规范化 URL 的进程内缓存；同键合并返回同一 Promise；未到 `nextAllowedAt` 立即返回 `throttled`（不 sleep、不发请求）；`Retry-After` 双格式；429 本轮不重试；5xx 仅后续轮次过许可时间且预算足够时至多一次；`expiresAt=lastVerifiedAt+maxStaleMs`，过期保留正文与 ETag、仅停展示；时钟与 request 可注入。
- `lib/aihot/collect.mjs`：仅调两端点；字段映射逐项对照 §2.3（未知字段忽略、缺可选降级、缺 `schemaVersion`/非数组判 `invalid-response`）；端点级状态与 `overall=partial`；304/throttled 复用缓存正文重建条目；冷启动 304 → `no-cache`；`forPersistence()` 删除整个 `aihot` 键。
- 22 项测试（url 5 + scheduler 8 + collect 9）。

### 18.4 A4 · 配置、启动校验与合成接线（提交 `6290c20`）

- `crucix.config.mjs`/`.env.example`：新增 `aihot` 配置组（保留原始字符串、仅缺省给默认、默认关闭）。
- `lib/aihot/config.mjs`：严格布尔/整数解析（拒绝 `0`/分数/文字/尾随垃圾）；`assertAihotDeployment()` 在监听前 FATAL——非法布尔、启用+非回环 HOST、启用+容器（`/.dockerenv`）。
- `lib/aihot/display.mjs`（R8-02/D12=甲）：纯函数 `buildAihotDisplay(view,now)` 按绝对 `expiresAt` 投影；无截止时间一律不展示；`withDisplayView()` 外层浅拷贝。
- `dashboard/inject.mjs`：`synthesize(data,opts)` 增 `opts.context`（默认 `export`）；`fetchAIHOT()` 仅 live+enabled 采集；`cliInject()` 传 `export` 且序列化前 `forPersistence(V2)`。
- `server.mjs` **五处接线**：① 启动部署校验；②③ 启动加载与 sweep 传 `{context:'live'}`；④ `/api/data` 读取、⑤ SSE `update` 发送前经外层浅拷贝附加展示视图；`translations` 增量事件不附加、不推 revision、不改 `currentData.aihot`（P1-1）。不改写盘/`dataRevision`/广播顺序。
- 16 项测试（deployment 6 + display 7 + export-boundary 3）+ 既有 `server-revision` 测试兼容适配（`typeof` 守卫与读取路径正则扩展，不削弱原断言）。

### 18.5 A5 · 独立面板与双语词条（提交 `d7231a8`）

- `jarvis.html` 下部网格新增 `.lp-aihot` 独立卡片：精选 10 + 热点 Top 10 + 端点状态行 + 响应级 notice + 三类时间（北京时间）+ 数据来源；未启用完全隐藏（零占位）。
- 内联同构 `classifyAihotUrl()` 作二次防御（传统 `<script>` 无法 import 服务端 ESM，P1-3）；所有文本走 `escHtml()`；`throttled` 渲染中性态（P2-2）；绝对 `expiresAt` 在 `connected`/`update`、`visibilitychange`、30s 本地定时器三处重判（`/events` 无心跳，定时器是断线兜底）。
- `locales/zh.json`/`en.json` 新增 `panels.aihot*` 与 `aihot.status/category`，键集合与占位符一致；英文界面也显示中文原文并附英文原标题。
- 9 项渲染测试（含 11 组恶意 URL 前后端一致、过期隐藏、throttled 中性态、XSS 转义）。

### 18.6 A6 · 自动化测试矩阵与验收审计修复（提交 `fc988fe` + `ebfda3b`）

- `lib/aihot/budget.mjs` 提取共享预算（可注入时钟/定时器/控制器）；`fetchAIHOT` 改用它，行为不变。
- 新增 `aihot-budget.test.mjs`（4）与 `aihot-i18n.test.mjs`（5）。
- **验收审计修复（提交 `ebfda3b`）**：
  1. `lib/aihot/collect.mjs` 将 `scheduler.mjs` 输出的毫秒时间戳统一规范化为 ISO UTC 字符串（修复 `display.mjs` 与前端 `Date.parse()` 因收到 number 而恒判过期隐藏的 P0 缺陷）；`throttled` 时 `httpStatus` 归为 `null`；失败分支调用 `entriesFromCache()` 保留未超 180 分钟的已验证旧缓存；按 `config.limit` 截断而非硬编码 10 条。
  2. `dashboard/inject.mjs` 维护进程级 `aihotProcessScheduler` 单例跨 `synthesize()` 轮次复用（修复每轮新建空 Map 导致 ETag/304、60s 间隔防抖、同键合并与 429 退避失效的 P0 缺陷），并导出 `resetAihotScheduler()` 供测试清理。
  3. `lib/aihot/scheduler.mjs` 从响应头动态解析按端点的 `Cache-Control: max-age`，并将 `requestTimeoutMs` 与 `actor` 透传至 `fetchConditional()`；`lib/aihot/config.mjs` 补齐 `AIHOT_LIMIT <= 100` 上界校验。
  4. `lib/aihot/display.mjs` 修复合法 `200` 空列表误置 `visible=false` 的问题，并在读取时按各端点状态重算 `overall`（含 `'stale'`）。
  5. `dashboard/public/jarvis.html` 与 `locales/{zh,en}.json` 修复中文界面热点指标硬编码英文键、`latestAt` 标「最新一条时间」、原文外链标「原文」、展示摘要/评分/排名/条目级出处、区分合法空列表（「暂无条目」）与过期隐藏，并将 `setInterval(aihotTimerTick, 30000)` 移入 `!booted` 保护块内。
  6. `test/aihot-export-boundary.test.mjs` 解除对 `runs/latest.json` 存在的硬依赖以支持干净解包目录复跑，并补齐 7 项端到端串联与跨轮调度器复用测试；同步提交 `crucix/README.md` 并更新 tag `v2.0.0-zh.10` 至 `ebfda3b`。
- **全量 458 项 = 384（基线）+ 74（新增 10 个 `aihot-*.test.mjs`）**，457 通过 / 1 跳过 / 0 失败；既有 29 源计数断言无回归。

### 18.7 A7 · 真实联调与降级验证（无代码改动）

- **默认关闭实例（`:3196`，`AIHOT_ENABLED=false`）**：`/api/data` 无 `aihot`、`revision=1`、`sourcesQueried=29/sourcesOk=28`；启动加载后立即触发首轮 sweep。
- **真实开启态两轮实测（`:3197`，`AIHOT_ENABLED=true`，提交 `ebfda3b`）**：
  - R1（启动加载 `latest.json`，`revision=1`）：`sourcesQueried=29`、`overall="ok"`、`itemsStatus="ok"`（`httpStatus=200`、`entries=10`、`visible=true`、`expiresAt` 为 ISO UTC）、`hotStatus="ok"`（`entries=10`）、两端点并行耗时 `339ms`（远低于 4000ms 预算）；
  - R2（~30s 后首轮 sweep 完成，`revision=2`）：`sourcesQueried=29`、`overall="ok"`、`itemsStatus="throttled"`、`hotStatus="throttled"`、`httpStatus=null`、**均保留 `entries=10`、`visible=true`**、`spentMs=0` —— 实证进程级调度器跨轮复用与 60s 间隔防抖在真实服务生效；
  - 落盘红线检查：`runs/latest.json` 与 `runs/memory/hot.json` 均无 `"aihot"` 键及真实首条标题。
- Playwright chromium 五类状态（disabled/data/partial/allfail/expired）× 桌面 1440 + 窄屏 390 共 10 组 **ALL_PASS**；导出边界（CLI `--html` 临时文件、`AIHOT_ENABLED=true`）无 AIHOT 请求/无 `aihot` 键。
- **受限**：真实 429 会诱发限流，标「未测试/受限」，不制造请求；真实浏览器长时间静默期到期自动隐藏未做（由虚拟时钟单测 + 过期态 fixture 覆盖）。

### 18.8 A8 · 文档与版本

- 版本链加入 `v2.0.0-zh.10` / tag `ebfda3b` / 第 18 章 / 行为变更 B-39–B-44；`CHANGES.md`、`INSTALL-zh.md`、`DATA-RETENTION-zh.md`、`README.md` 与 `docs/aihot-integration/` 两份文档同步；内外两处引用一致，历史记录按事实保留。
- `docs/aihot-integration/Plan.md`/`Tasks.md` 随最终验收交付递增至 **v2.1**。

### 18.9 A9 · 交付产物与复现验证（交付验证）

使用 `Tasks.md` §2 A9 脚本（含 R9-01/R9-02 安全闸与暂存发布）及外部独立演练驱动器对 `ebfda3b`（tag `v2.0.0-zh.10`）执行真实构建与复现验证：

- **交付产物**（位于 `docs/delivery/`）：
  - `crucix-zh-ebfda3b.tar.gz`（2.5 MB，158 个文件，归档前缀 `crucix/`）— SHA256 `fb6b673f0315606942cf7360878d2f5f377e605cb226af4eabb7ad62f9b0a74c`
  - `crucix-zh-3db7068-to-ebfda3b.patch`（725 KB，相对上游 `3db7068`）— SHA256 `d8ebd6c09423eff94dd90a8c8ccd818936f9f57e582bfd3bd99b48957eff66ab`
  - `crucix-test-ebfda3b.log`（40 KB，干净解包副本复跑日志）
- **双目录复现验证**：
  - 补丁目录：在干净 `3db7068` 归档副本上 `git apply --check` 与 `git apply` 均通过，`git write-tree` = `829542cfdcfd3a4cd0a0468ebc26d40a4f650c83`，与 `ebfda3b^{tree}` 完全一致；
  - 交付包目录：真实解包顶层为 `crucix/`，158 个普通文件与 `git ls-tree` 数量一致、`diff -rq` 字节级一致；干净目录内执行 `npm ci` + `node --test test/*.test.mjs`：**`tests 458 / pass 457 / skipped 1 / fail 0`**（无 `runs/latest.json` 依赖）；
  - 打包脚本最后一行精确输出 `AIHOT_PKG=<REPO>/docs/delivery/crucix-zh-ebfda3b.tar.gz`。
- **独立驱动器安全闸与失败注入验收（R9-01 / R9-02）**：
  - 6 类越界反例（缺 `A9_OUT`、指向正式目录子目录、指向仓库含 `..`、指向正式目录符号链接、指向仓库符号链接与 `..` 越出 `/tmp` 临时根、白名单外 `A9_INJECT=buld`）均在写入前以 `rc=1` 拒绝且正式目录哈希不变；
  - 4 种合法注入（`build`/`patch`/`tree`/`test`）均命中预期 `[注入]`/`tree 不一致` 标记、以 `rc=1` 退出、无成功路径行、正式目录前后哈希一致、失败日志保留在仓库外 `$EVD`。
- **证据目录清理**：A9 完成后已删除仓库外 `/tmp/crucix-aihot-evidence/`，工作区 `git status --short` 为空。

### 18.10 验证汇总与受限项

- **测试**：384 → 458 项（+74），457 通过 / 1 跳过 / 0 失败；6 笔代码提交，工作区与干净解包副本均全绿。
- **合规**：AIHOT 正文仅进程内；产品持久化文件、静态导出 HTML、交付快照与补丁均无正文与预置启用；私有证据目录 `/tmp/crucix-aihot-evidence/` 已于 A9 完成后清理；D1 限个人非商业本机测试。
- **受限/未验证**：真实 429 限流不主动诱发；真实上游删除同步依赖"下一轮 200 覆盖 + 180 分钟陈旧上限"，非实时；多进程共享上游 IP 配额不协调；真实浏览器长时间静默期到期自动隐藏未做长时实测。以上均不记为通过。

## 19. GitHub 推送准备与代码库整理（2026-12-10）

本轮为**交付前整理**，不改动任何业务功能；代码行为、`v2.0.0-zh.10` 的测试结论与 AIHOT 设计约束保持不变。

### 19.1 仓库定位

- 定位为上游 [`calesthio/Crucix`](https://github.com/calesthio/Crucix)（`3db7068`）的**简体中文维护分支**，保留 AGPL-3.0 与原作者署名；README 顶部新增中文入口与上游声明。
- `package.json` 新增 `repository`（指向上游）与 `homepage` 元数据；未指定 HTTP 传输地址，推送时由维护者设置 `origin`。

### 19.2 纳入范围

- `docs/zh/`：从本地交付文档精选纳入（排除体积较大的 `delivery/` 交付包、`screenshots/` 截图），索引文件 `README.md` 已改为仓库相对结构说明。
- `macos-menu/`：纳入 macOS 菜单栏应用源码（`CrucixMenu.swift`、`Launcher.swift`、`build.sh`、`README.md`）与图标源（`CrucixMenuIcon.svg`、`CrucixMenu.icns`）；未纳入编译产物 `.app`。
- 按维护者决定，历史压缩为**单个初始提交**，作者统一为当前维护者，隐藏历史中的 `workbuddy@local` 邮箱；旧版本 tag 随压缩移除，版本链与提交号以本文字记录为准。

### 19.3 安全与隐私

- 全历史扫描确认无任何真实 API Key / Token；`.env` 自始未被跟踪，`.gitignore` 已覆盖 `.env`、`.env.bak*`、`runs/`、`node_modules/`。
- 工作区中的 `.env.bak-20261102-210334`（含真实配置）、`crucix.log`、`runs/engine-8082.log` 已移出至工作区外的备份目录，未进入仓库。
- 纳入文档与源码中的个人主目录路径已全部替换为 `<REPO>`、`<HOME>`、`<YOUR_MODEL_PATH>` 等占位符；`.env.example` 中的模型路径示例同样改为占位符，全仓扫描零残留。

### 19.4 验证

- 暂存区 28 个变更条目，敏感文件检查通过；`package.json` JSON 合法。
- 中文索引 22 条相对链接全部可解析，无断链。

## 20. FRED 采集修复：有界并发与下架序列移除（2026-12-10）

本轮修复 FRED 数据源在 sweep 中静默返回空数据的问题。起因为用户配置有效 `FRED_API_KEY` 后，仪表盘宏观模块仍无数据。

### 20.1 根因

- `apis/sources/fred.mjs` 用 `Promise.all` 一次性并发 20+ 个序列请求；`safeFetch` 对每个失败请求再自动重试一次，峰值约 42 个请求挤在同一条 HTTP/2 连接上，触发 `ERR_HTTP2_STREAM_ERROR`，全部请求失败。
- `safeFetch` 失败时返回 `{ error, source }` 对象而非抛异常，原 `briefing()` 未检查该字段，将其当作"无观测值"处理，最终产出空的 `indicators`，且 `timing.FRED = ok`，无任何错误提示。
- 独立单源调用因请求量小、连接独占而正常，故问题只在 29 源并发 sweep 中复现，排查时需注入请求探针捕获真实 HTTP 状态才定位。

### 20.2 改动

- 移除 `GOLDAMGBD228NLBM`（伦敦金定盘价）：FRED 已下架该序列，接口返回 HTTP 400 `series does not exist`；指标数由 21 降为 20，`README.md` 数据源表由"22 key indicators"更正为"20 key indicators"。
- 新增 `mapWithConcurrency(items, limit, worker)` 有界并发助手，结果顺序与输入一致，`limit` 夹取到 `[1, items.length]`；默认 `MAX_CONCURRENCY = 4`（实测连续两轮 20/20 成功的安全值）。
- `briefing(apiKey, deps)` 新增可注入的 `fetcher` 与 `concurrency` 参数（便于测试）；`getSeriesLatest` 显式识别 `safeFetch` 返回的 `error` 对象；`briefing` 将失败序列汇总到可选 `errors` 字段，不再静默吞错。
- 无失败时不附加 `errors` 字段，保持既有下游契约（`inject.mjs` 仅消费 `indicators` / `signals`）。

### 20.3 真正根因：Node 26 网络栈（诊断补充）

- 首轮修复（有界并发）部署后仍失败，深挖发现决定性差异：`/opt/homebrew/bin/node` 为 **Node 26**，对 `api.stlouisfed.org` 的**单个请求即触发 `ERR_HTTP2_STREAM_ERROR`**；而 WorkBuddy 托管的 **Node 22** 同一请求返回 200 / 5 条观测。并发数不是主因，Node 26 的 HTTP/2 实现才是。
- 排查过程中另发现菜单栏启动器与命令行残留两个 server 进程同时占用 3117 端口，导致多次"重启"新进程因端口冲突退出、测试一直连到旧的 Node 26 进程——这是多数复现 experiments 结果矛盾的来源。清理残留进程后结论才收敛。
- 修复：`macos-menu/CrucixMenu.swift` 的 `NodeResolver` 改为**优先选用托管的 Node 22**（按主版本号排序，22 优先），系统 node 降为回退；菜单栏应用版本由 v1.1.5/build 7 递增到 **v1.1.6/build 8**，两处源码副本同步。
- FRED 采集器改用 undici 独立 keep-alive Agent（HTTP/1.1 连接池）并显式声明 `undici` 依赖，作为对共享 HTTP/2 连接的额外隔离；有界并发与错误检查保留为防御性改进。
- 同步 `package-lock.json`：根节点显式声明 `undici@^7.24.4`，并移除其仅作为可选传递依赖的标记，确保 `npm ci` 在干净环境中可重现安装。`package.json` 的 `engines.node` 原已为 `>=22`，满足 undici 7 的要求，无需调整。

### 20.4 验证

- 新增 `test/fred-concurrency.test.mjs` 8 项测试：并发上限、顺序保持、limit 夹取、默认并发值、黄金序列移除、错误对象记录、派生信号、无 Key 结构化错误；全部通过。
- 全量 `npm test`：466 项，465 通过 / 1 跳过 / 0 失败（另有 2 项已知 flaky 首轮偶发，单独与全量复跑通过）。
- 通过启动器端到端验证：服务端运行在 Node 22.23.4，`/api/data` 的 `fred` 数组非空，`indicators` = 20，`errors` 为空，数据源 28/29 成功（唯一失败为 GDELT 429，与本修复无关）；`/api/health` 200。
