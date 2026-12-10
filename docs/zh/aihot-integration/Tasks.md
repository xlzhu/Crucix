# Crucix 接入 AIHOT（aihot.news）· 实施步骤

> **状态：已实施 · 已验收（A0–A9 全部完成；v2.0.0-zh.10 / ebfda3b；D1–D12 全部确认，D12=甲）**
> 版本：v2.1 ｜ 编制日期：2026-11-14 ｜ 最近更新：2026-11-21 ｜ 配套文档：[`Plan.md`](Plan.md)
> **实施与交付已完成：A0–A9 全部通过，交付版本 `v2.0.0-zh.10` / `ebfda3b`，测试 458 项（457 通过 / 1 跳过 / 0 失败）。实施起点基线 `v2.0.0-zh.9` / `8b989b5`。**

---

## 0. 编号与执行约定

- 本阶段任务编号 **A0–A9**，与既有 `docs/Task.md` 的 T1–T14 互不冲突；那两份文档是首期至第三阶段的审核基线，不改。
- **编号对照（避免与审核报告混淆）**：第六轮报告的问题编号写作 `A01`–`A10`（两位数字），是本文件的**修订依据**；本文件的任务是 `A0`–`A9`（一位数字）。两者不是同一套编号，引用时请照原样书写。对照如下：

  | 报告项 | 落到本文件 |
  |---|---|
  | A01 持久化出口 | A3（`forPersistence()`）、A4（`context` + 导出边界） |
  | A02 请求调度 | A2（可取消封装）、A3（调度器） |
  | A03 端点级状态与陈旧 | A3 |
  | A04 延迟预算 | A2（超时/取消）、A4（预算接线）、A6（预算断言） |
  | A05 字段契约 | A1（取证）、A3（映射）、A6（契约测试） |
  | A06 URL 策略 | A3（`url.mjs`）、A6（恶意链接用例） |
  | A07 部署校验 | A4（`assertAihotDeployment()`） |
  | A08 验收冲突 | A6、A7（证据边界）、A9（交付） |
  | A09 交付基线 | A9 |
  | A10 版本/章节/基线 | 本文件 A0、A6、A8、A9 的判据与命令 |

- 依赖链：**A0 → A1 → A2 → A3 → A4 → A5 → A6 → A7 → A8 → A9**。禁止跳步；A0 未通过则后续全部冻结。
- 所有任务在代码基线 `v2.0.0-zh.9` / `8b989b5`（`git status --short` 为空）之上执行；实施前先记录起始提交与工作区状态。
- **测试基线冻结值**：该提交上 `npm test` = **384 项（383 通过 / 1 跳过 / 0 失败）**。后续所有"无回归"判据都以此为基准，并须同时报告通过/跳过/失败三项，不得只报总数。
- 每个任务必须留下可追溯证据（命令输出、测试日志、响应样本、截图或变更清单）。外部服务限制导致的未测试项标为「未测试 / 受限」，**不得记为通过**。
- 单个任务失败即停止并回报，不"边猜边改"、不顺手修改与本阶段无关的既有问题。
- 版本约定：本文件当前 **v2.1**，任何实质修订从 **v2.2** 起递增（不得写"v1.1 或更高"这类会与历史冲突的表述）；目录名 / 包名 / 文件名 / `CHANGES.md` 版本链 / 引用文档同步更新。
- **证据目录约定**（A08）：私有审核证据一律放仓库外的 `/tmp/crucix-aihot-evidence/`，A9 完成后删除；仓库内 `test/fixtures/` 只允许合成数据。

### 审核放行检查表（A0 之前由审核人填写）

| # | 检查项 | 结论 |
|---|---|---|
| 1 | `Plan.md` §1 方案 A（非注册式采集 + 独立面板 + 默认关闭）是否批准 | ☑ **批准（2026-11-20，依 D2=A 与 D3=默认关闭确认）** ☐ 修改 ☐ 驳回 |
| 2 | `Plan.md` §3 合规结论与用途范围（决策 D1）是否确认 | ☑ **确认（2026-11-20，仅个人非商业本机测试、不申请书面授权）** ☐ 需书面授权 ☐ 驳回 |
| 3 | 决策 D2–D8 是否逐项给出结论 | ☑ **是（2026-11-20，全部采纳建议：A / 默认关闭 / 完全隐藏 / 仅两端点 / 仅进程内 / 下部网格+Top 10 / 顺延）** ☐ 否（不得开工） |
| 4 | 决策 D9（陈旧上限）/ D10（延迟预算）/ D11（部署范围）是否给出结论 | ☑ **是（2026-11-20，采纳 180 分钟 / 4000 ms / 仅本机原生）** ☐ 否（不得开工） |
| 5 | 验收标准（§6）与验收矩阵（§6.5）是否批准 | ☑ **批准（2026-11-21）** ☐ 修改 ☐ 驳回 |
| 6 | 是否授权在审核通过后开始改代码 | ☑ **授权（2026-11-21，自 A0 起按序实施）** ☐ 不授权 |
| 7 | 决策 D12（服务端过期重算接线范围，R8-02 新增）是否给出结论 | ☑ **甲（五处，读取路径重算；2026-11-21 确认）** ☐ 乙（三处 + 撤回 API 重算承诺） ☐ 未决（不得开工） |

---

## 1. 任务总表

| ID | 任务 | 具体产出 | 涉及文件（预期） | 完成判据 | 依赖 | 状态 |
|---|---|---|---|---|---|---|
| A0 | 合规确认与基线固化 | 审核结论留档、起始提交 / 环境 / 测试基线记录 | 无代码改动；记录写入 `docs/CHANGES.md` **第 18 章**开头 | D1–D12 全部有结论；基线三件套齐全；384 项分项记录 | — | ✅ 已完成（2026-11-21，见 `CHANGES.md` §18.0） |
| A1 | 接口证据固化 | 两端点样本、**合规间隔**下的 200/304 记录、OpenAPI 与条款校验值 | 无代码改动；样本存 `/tmp/crucix-aihot-evidence/` | 两端点各自 ETag 与复验结果、`attribution` 是否存在、`notice`/`schemaVersion` 实测入档 | A0 | ✅ 已完成 |
| A2 | 条件请求封装 | `fetch-conditional.mjs` | `apis/utils/fetch-conditional.mjs`（新增） | 返回 `{status,headers,body}`；可取消；304/429/5xx/超时按 §4.4 分类；不改 `safeFetch` | A1 | ✅ 已完成 |
| A3 | 调度、缓存与采集契约 | `scheduler.mjs` + `collect.mjs` + `url.mjs` | `lib/aihot/scheduler.mjs`、`lib/aihot/collect.mjs`、`lib/aihot/url.mjs`（新增） | 同键合并、许可时间、端点级状态、陈旧上限、字段映射与 §2.3 一致、URL 角色判定 | A2 | ✅ 已完成 |
| A4 | 配置、启动校验与合成接线 | 配置组、`assertAihotDeployment()`、`context` 传参、`forPersistence()`、展示快照接线 | `crucix.config.mjs`、`lib/aihot/config.mjs`（新增）、`lib/aihot/display.mjs`（新增）、`dashboard/inject.mjs`、`server.mjs`（**D12=甲五处**）、`.env.example` | 默认关闭零请求；`export` 上下文不采集且序列化排除；非回环 HOST 启用即 FATAL；读取路径按 D12=甲接展示视图且**外层浅拷贝不污染 `currentData`** | A3 | ✅ 已完成 |
| A5 | 独立面板与双语词条 | 「AI 资讯」面板 + 中英词条 | `dashboard/public/jarvis.html`、`locales/zh.json`、`locales/en.json` | 转义 / 外链 / 时间 / 分类 / 端点状态可读；桌面与窄屏无溢出；中英键集合一致 | A4 | ✅ 已完成 |
| A6 | 自动化测试矩阵 | `test/aihot-*.test.mjs` | 新增测试文件 + 合成 fixture | 覆盖 `Plan.md` §6.5 全部可自动化行；全量 `384 + 新增数`，0 失败 | A2–A5 | ✅ 已完成 |
| A7 | 真实联调与降级验证 | 临时实例记录、端点状态演练、导出边界检查 | 无新增代码；证据存 `/tmp/crucix-aihot-evidence/` | 200/304/失败/禁用实测；CLI 与 `--html` 无正文；延迟在预算内；29 源计数不变 | A6 | ✅ 已完成 |
| A8 | 文档与版本 | 变更清单、配置与排障、数据保留、索引、tag | `docs/CHANGES.md`（第 18 章，B-39 起）、`docs/INSTALL-zh.md`、`docs/DATA-RETENTION-zh.md`、`docs/README.md`、本目录两份文档 | 版本链加入 `v2.0.0-zh.10`（实施时复核）；内外两处文档引用一致；本目录文档版本从 v1.9 递增 | A7 | ✅ 已完成 |
| A9 | 交付产物与复现验证 | 源码快照、补丁、SHA256、解包复跑记录 | `docs/delivery/` | 补丁在**干净 `3db7068` 副本**上 `apply --check` 通过；归档前缀 `crucix/` 与安装文档一致；解包后全量测试通过；最后一行输出绝对路径 | A8 | ✅ 已完成 |

---

## 2. 逐任务执行细项

### A0 · 合规确认与基线固化（无代码改动）

1. 取得审核人对 §0 检查表与 D1–D12 的书面结论；**D1–D11 已于 2026-11-20 全部确认、D12 已于 2026-11-21 拍板=甲，验收标准（#5）与改代码授权（#6）均已批准**（见 §0 检查表与 `Plan.md` §7）。A0 须复核这些结论仍有效并记录在案。**D1 的确认仅限个人非商业本机测试；若指向对外 / 商业 / 公开演示，先取得 `agent@virxact.com` 的书面授权，未取得则整套实施停在此步**。
2. 记录基线（命令与输出存档）：
   ```bash
   cd "<REPO>"
   git status --short
   git rev-parse HEAD && git describe --tags --exact-match HEAD
   node --version && npm --version
   npm test 2>&1 | tail -20        # 期望 # tests 384 / # pass 383 / # skipped 1 / # fail 0
   ```
3. 记录 macOS 版本与架构、默认监听地址 `127.0.0.1:3117`、默认刷新 15 分钟、`SOURCE_COUNT=29`。
4. **完成判据**：审核结论、提交号、环境版本、384 项的**分项**结果（通过/跳过/失败）四项齐全；D1–D11 已全部有明确选择并记录取值（2026-11-20 确认）。
5. **中止条件**：工作区存在未提交改动（先与审核人确认归属）；审核结论缺失或已失效；D1 未闭环（个人测试场景已闭环，对外场景仍阻塞）；§0 检查表任一项结论被撤销（含 D12 非甲、授权撤回）。

### A1 · 接口证据固化（无代码改动）

```bash
EVD=/tmp/crucix-aihot-evidence          # 仓库外，A9 后删除
mkdir -p "$EVD"
UA='aihot-api/2.0.0'

# 第 1 次：取样本与响应头（两个端点各一份 ETag，禁止共用）
for NAME in items hot; do
  case "$NAME" in
    items) URL='https://aihot.news/api/v1/items?mode=selected&window=24h&limit=10' ;;
    hot)   URL='https://aihot.news/api/v1/hot-topics' ;;
  esac
  curl -fsSL --compressed --max-time 20 -A "$UA" -D "$EVD/$NAME-h1.txt" "$URL" -o "$EVD/$NAME.json"
done
curl -fsSL --compressed --max-time 20 -A "$UA" 'https://aihot.news/openapi-v1.json' -o "$EVD/openapi.json"

# 第 2 次：必须等待 ≥60 秒（取 65 s 安全余量）。不得为了拿 304 而立即重取
sleep 65

for NAME in items hot; do
  case "$NAME" in
    items) URL='https://aihot.news/api/v1/items?mode=selected&window=24h&limit=10' ;;
    hot)   URL='https://aihot.news/api/v1/hot-topics' ;;
  esac
  ETAG=$(grep -i '^etag:' "$EVD/$NAME-h1.txt" | tr -d '\r' | sed 's/^[Ee][Tt]ag: //')
  curl -sS --compressed --max-time 20 -A "$UA" -H "If-None-Match: $ETAG" \
    -D "$EVD/$NAME-h2.txt" -o /dev/null \
    -w "$NAME status=%{http_code} size=%{size_download}\n" "$URL"
done

shasum -a 256 "$EVD"/*.json
```

- 逐端点记录：`schemaVersion`、`Cache-Control` / `ETag` / `x-aihot-policy-version` / `x-aihot-commercial-use`、`notice` 是否为空、条目实际条数、**顶层是否存在 `attribution`**（两端点分别记录，不互相推断）、条目是否存在 `discoveredAt` / `selected` / `reason`、热点是否存在 `links.story` / `participantCount` / `sourceNames`。
- 第 2 次结果**如实记录**：返回 200 就记 200，返回 304 就记 304。未取得 304 时标注「未验证」，**不重试刷取、不缩短间隔、不篡改结论**。
- 书面确认：`/api/v1/agent` 为 Markdown 说明、**不是**数据源；`/api/public/*` 与旧域名不得出现在本阶段任何代码中。
- **完成判据**：两端点各一份首样本 + 一次间隔后的复验结果、OpenAPI 与条款版本校验值，以及上一条列出的字段存在性表。
- **中止条件**：上游返回停服公告 / `notice` 提示接口变更，或字段与 `Plan.md` §2.3 不一致 → 回到审核，先更新计划再实施。

### A2 · 条件请求封装（新增 `apis/utils/fetch-conditional.mjs`）

- 职责：设置 `User-Agent: aihot-api/2.0.0`（可选 `aihot-actor/<uuid>`）、`Accept-Encoding`、`If-None-Match`；返回 `{ status, headers, body }`（body 为原始文本或解析结果，由调用方决定）；接受 `AbortSignal`；超时 `AIHOT_REQUEST_TIMEOUT_MS`（默认 3000）。
- **不修改** `apis/utils/fetch.mjs`；不复用其 `retries=1`（429 必须 fail fast）。不在此层做重试——重试属于 A3 调度器，因为要按剩余预算判断。
- 错误分类：`200` / `304`（**空正文不算失败**）/ `429`（带 `Retry-After`）/ `4xx` 其他 / `5xx` / `566-567`（保留 `requestId`）/ 超时 / 非 JSON 正文。
- 测试要点：200、304 空正文、429、5xx、566-567、超时、慢 body（`AbortSignal` 生效）、非 JSON、UA 与压缩头、`If-None-Match` 是否原样发出。
- **完成判据**：`node --test test/aihot-fetch.test.mjs` 通过；`npm test` 既有 384 项无回归。
- **中止条件**：发现必须改动共享 `safeFetch` 才能满足需求 → 停下，回到审核修正方案（该改动影响 29 个源）。

### A3 · 调度、缓存与采集契约

拆成两半，各自有独立判据；若实施中发现单任务过大，可经审核人同意拆为 A3a / A3b，编号不得复用到别处。

#### A3-1 调度与缓存（`lib/aihot/scheduler.mjs`）

- 按 `Plan.md` §4.4 实现：缓存键为规范化 URL；每条记录保存 `etag / body / lastVerifiedAt / contentChangedAt / nextAllowedAt / inflight / lastStatus / lastError / retryAfterMs`。
- 必须行为：同键合并（返回同一 Promise）；未到 `nextAllowedAt` 立即返回 `{status:'throttled', cached}`（**不 sleep**）；`Retry-After` 支持秒数与 HTTP-date；`429` 后推迟且不重试；`5xx` 重试**必须重新经过许可时间检查**（取 `Retry-After` 与 `minIntervalMs` 较大者），本轮内不满足许可即不重试，后续轮次至多一次且预算足够才执行（R7-03）；陈旧上限取 `AIHOT_MAX_STALE_MS`（默认 180 分钟，D9），过期判定按 `expiresAt = lastVerifiedAt + maxStaleMs`（R7-04）。
- 缓存全部在内存，**不写文件、不写 `runs/`**；进程结束即消失。
- 测试：并发两次同键只发一次请求；间隔内第二次返回 `throttled` 且不发请求；`Retry-After: 30` 与 HTTP-date 两种形式；`429` 后本轮不再请求；`5xx` 在虚拟时钟下"至多一次、且第二次真实请求时间 ≥ `nextAllowedAt`（60 s 内不得有第二次请求）、预算不足则不重试"（R7-03）；超过 `expiresAt` 后 `stale=true` 但**正文与 ETag 均保留**、只停止展示，`304` 顺延 / `200` 覆盖均解除 `stale`（R7-04）。

#### A3-2 采集与契约映射（`lib/aihot/collect.mjs` + `lib/aihot/url.mjs`）

- 只调用 `/api/v1/items?mode=selected&window=24h&limit=N` 与 `/api/v1/hot-topics`；参数由配置传入，不拼接未声明参数、不加 `_` 防缓存参数。
- 输出严格按 `Plan.md` §4.7 的结构，字段来源按 §2.3；**两端点独立状态**，允许 `overall='partial'`。
- 硬性规则：`Array.isArray()` 与 `schemaVersion` 校验；非数组 / 缺 `schemaVersion` → `invalid-response`，**不得当作「0 条成功」**；`304` 只复用同一缓存键的正文；冷启动 `304` → `no-cache`；`200` 空数组 → 清空该端点旧列表；`notice` 非空则透出。
- `url.mjs` 实现 `classifyAihotUrl()`：`self` / `story` / `external` / `text` 四类，域名用 `hostname` 精确比较；`javascript:`、`data:`、`blob:`、协议相对、含 userinfo 一律降级为 `text`，保留转义文本。
- `forPersistence(V2)`：返回删除 `aihot` 键的新对象（供 A4 的导出路径使用）。
- 测试：字段映射逐项对照 §2.3；`null` / 缺可选字段 / 未知分类 / 新增未知字段四种输入；`200` 空列表；`304` 冷启动；端点交叉失败；恶意链接用例（`javascript:alert(1)`、`data:text/html,x`、`https://aihot.news.evil.com/x`、`https://evil.com/?u=aihot.news`、`https://user:pass@aihot.news/x`、`//aihot.news/x`）。
- **完成判据**：`node --test test/aihot-scheduler.test.mjs test/aihot-collect.test.mjs test/aihot-url.test.mjs` 通过；`npm test` 既有 384 项无回归。
- **中止条件**：上游字段与 A1 证据不一致 → 停止并回报，不擅自加兼容猜测；需要修改共享模块才能完成 → 回到审核。

### A4 · 配置、启动校验与合成接线

- `crucix.config.mjs` 新增 `aihot` 配置组：`enabled`、`limit`（10）、`window`（24h）、`requestTimeoutMs`（3000）、`totalBudgetMs`（4000）、`maxStaleMs`（180 min）、可选 `actor`。**沿用 F27 的模式**：保留原始字符串，仅对真正未设置的值取默认，非法值交给 `lib/aihot/config.mjs` 报错，不用 `parseInt(x) || default`。
- `lib/aihot/config.mjs` 实现 `assertAihotDeployment(config)`，按 `Plan.md` §4.9：
  - `AIHOT_ENABLED` 仅接受 `true`/`false`（去空格、不区分大小写），其他值 → FATAL；
  - 启用且 `HOST` 非回环 → FATAL；
  - 启用且存在 `/.dockerenv` → FATAL（一期不支持容器内启用）。
- `dashboard/inject.mjs`：`synthesize(data, opts)` 增加 `opts.context`（`'live' | 'export'`，**默认 `'export'`**）；新增 `fetchAIHOT()` 仅在 `config.aihot.enabled && opts.context === 'live'` 时执行；`cliInject()` 传 `{context:'export'}` 并在 `JSON.stringify` 前调用 `forPersistence(V2)`。
- `lib/aihot/display.mjs`（R8-02）：纯函数 `buildAihotDisplay(view, now)`，从内部缓存产出展示视图（`stale`、`expiresAt`、可见条目），不修改缓存；`expiresAt = lastVerifiedAt + maxStaleMs`，无 `lastVerifiedAt` 时为 `null`。
- `server.mjs`：**D12=甲已落定，五处**——① 启动时 `assertAihotDeployment()`；② 启动加载处传 `{context:'live'}`；③ sweep 内传 `{context:'live'}`；④ `/api/data` 读取时；⑤ SSE `update` 发送前，④⑤各调用一次 `buildAihotDisplay()` 并把视图放入响应。**SSE 事件区分（R9）**：仅对携带完整 `V2` 的 `update` 事件附加展示视图；`translations` 为增量事件（只盖章 `revision`、不含完整数据），**不得**附加完整展示数据、不得由展示函数推动 `revision` 或修改内部缓存。**防缓存污染（P1-1，硬性）**：④⑤附加视图一律**外层浅拷贝** `{ ...payload, aihot: buildAihotDisplay(...) }`，严禁原地给 `currentData.aihot` 赋值——`broadcast({type:'update', data: currentData})` 的 `data` 就是 `currentData` 本体；`AIHOT_ENABLED=false` 时不挂载 `aihot` 键。两种情形都不改写盘、`dataRevision` 或广播顺序。
- 不改 `apis/briefing.mjs`：`SOURCE_COUNT` 保持 **29**。
- **完成判据**：
  1. 默认关闭启动一次服务：`/api/data` 与 `V2` **完全无 `aihot` 字段**（与 `Plan.md` §6.1 一致，不保留 `enabled:false` 空壳）、`runs/latest.json` 无 AIHOT 字段、无 `/tmp` 之外的新文件；
  2. CLI 导出边界（R8-03）：在**隔离副本 / 临时 `--html` 文件**上执行 `npm run inject`（或 `node dashboard/inject.mjs --html <临时文件> --no-open`），固定 `runs/latest.json` 与外部响应（mock），断言**无 AIHOT 请求**、序列化数据**无 `aihot` 键或哨兵正文**，且**既有注入行为仍正常**（RSS / 运行数据 / 可选 LLM 结果按原逻辑写入）。真实运行时允许非 AIHOT 数据变化，**不得**用 `git status` 无变化替代正文排除测试；
  3. `AIHOT_ENABLED=maybe` / `AIHOT_ENABLED=true` + `HOST=0.0.0.0` 均以 FATAL 在监听前退出（exit 1）；
  4. 可控时钟验证（R8-02）：不触发新 sweep，把时钟推过 `expiresAt` 后，GET `/api/data`（D12=甲浅拷贝附加视图）与已打开页面按契约一致表现；`304` 顺延后恢复展示。
- **中止条件**：出现「第 30 个源」需求或 29 源计数变化 → 回到审核（属方案 B）；`export` 路径无法在不改 `server.mjs` 的前提下区分 → 回到审核修订边界。

### A5 · 独立面板与双语词条

- `dashboard/public/jarvis.html`：在下部网格新增独立「AI 资讯」卡片，含精选列表、热点榜、**端点级状态行**（每端点独立显示「正常 / 本轮无变化 / 间隔内未刷新 / 上游限流 / 暂不可用 / 数据格式异常 / 无缓存 / 数据已过期」）、响应级 `notice`、两类时间与「数据来源：AIHOT」及 `links.aihot` 链接。**`throttled`（间隔内未刷新）渲染为中性信息态，不得用警告/异常样式**（P2-2）：启动加载后 `server.mjs:491` 立即触发首轮 sweep，而 `fullBriefing()` 约 20–30s < `minIntervalMs=60s`，正常启动约 30s 后 AIHOT 几乎必然处于 `throttled`，属预期行为而非故障。
- 文本一律走 `escHtml()` / `safePopupHtml()` 口径；**外链角色由服务端 `collect.mjs` 判定并随条目下发**（`role` 字段），前端按下发字段渲染；同时在 `jarvis.html` 内联一份同构轻量 `classifyAihotUrl()` 作二次防御（对下发字段不信任时重判），**不调用** `sanitizeExternalUrl()`。**注**：`jarvis.html` 是传统内联 `<script>`（兼容 `file://`），无法 `import` 服务端 ESM `lib/aihot/url.mjs`（P1-3）；前后端须共用 `Plan.md` §4.8 同一组恶意 URL 用例验证结论一致。`text` 角色不渲染 `<a>`，保留可复制文本。
- **过期展示（R7-04 / R8-02）**：面板依据契约中的**绝对截止时间** `V2.aihot.endpoints.*.expiresAt`（`Date.now() >= Date.parse(expiresAt)`）隐藏正文，`expiresAt === null` 一律不展示；上限从 `V2.aihot.maxStaleMs` 读取用于状态行，**不得写死 180 分钟**。`stale` 仅作服务端计算的状态提示，不作为前端唯一判据。在 **`connected` / `update` 事件到达、`visibilitychange`、本地定时器** 三处触发时重新判定；**当前 `/events` 无周期性心跳事件**（见 `server.mjs:266-281`），不得依赖"SSE 心跳"，本地定时器是断线或静默期到期的唯一兜底。
- 时间按北京时间显示，区分「原文发布时间」「收录时间」「本轮校验时间」；`publishedAt` 为空显示「发布时间未知」，**不得**用 `discoveredAt` 顶替；`score`、`sourceCount` 等数字原样呈现。
- `locales/zh.json` / `locales/en.json` 新增 `panels.aihot*`、分类名（含 `other`）与状态文案；英文界面也展示中文原文（附英文原标题）；检查键集合与占位符一致、缺词回退。
- **未启用时完全隐藏**（D4），不插入占位卡，保证"零界面变化"可被断言。
- 检查桌面与手机窄屏、长中文换行、暗/亮主题可读性；不新增远程图片或 CDN 依赖。
- **完成判据**：中英两版截图、无控制台错误、`scrollWidth === clientWidth`；覆盖「有数据 / 端点部分失败 / 全部失败 / 数据过期」四类状态；数据过期一类须有虚拟时钟证据（页面保持打开、无新 SSE 时到期自动隐藏）。

### A6 · 自动化测试矩阵

新增测试（均在 `crucix/test/`，用 `node --test`），**fixture 一律合成**（假域名用 `example.invalid`，正文用哨兵字符串 `AIHOT-SENTINEL-<uuid>`）：

| 测试文件 | 覆盖 |
|---|---|
| `aihot-fetch.test.mjs` | 200 / 304 空正文 / 429 / 5xx / 566-567 / 超时 / 慢 body 取消 / 非 JSON / UA 与压缩头；服务端返回 gzip 时 `res.text()` 正常解压、手动设置 `Accept-Encoding` 不破坏 undici 默认透明解压（P2-3） |
| `aihot-scheduler.test.mjs` | 同键合并、间隔内 `throttled`、`Retry-After` 双格式、429 不重试、5xx 至多一次且须满足许可时间（虚拟时钟断言请求时间）、`expiresAt` 过期保留正文/ETag 且 `304`/`200` 解除 |
| `aihot-collect.test.mjs` | 契约字段映射、null/缺失/未知分类/未知新增字段、端点交叉失败、200 空列表、304 冷启动、部分成功 |
| `aihot-url.test.mjs` | 四类角色、伪装域名、userinfo、`javascript:` / `data:` / `blob:` / 协议相对 |
| `aihot-export-boundary.test.mjs` | `context='export'` 不发起请求；`forPersistence()` 删除 `aihot`；哨兵不进入 `JSON.stringify` 结果；在临时 `--html` 上既有 RSS / 运行数据 / LLM 注入仍正常（R8-03） |
| `aihot-display.test.mjs` | `buildAihotDisplay()` 纯函数不改写缓存；`expiresAt = lastVerifiedAt + maxStaleMs`、无 `lastVerifiedAt` 时为 `null`；可控时钟下到期隐藏、`304` 顺延恢复；D12=甲读取路径接入（R8-02）；`update` 事件附加展示视图而 `translations` 增量事件不附加、展示函数不推 `revision`（R9）；**浅拷贝断言（P1-1）**：附加视图后 `currentData.aihot` 原对象未按展示视图改写、内部 ETag/正文未被覆盖 |
| `aihot-budget.test.mjs` | 两端点并行、总预算耗尽即取消、额外耗时 ≤ 预算 + 500 ms |
| `aihot-deployment.test.mjs` | 非法布尔值 FATAL、非回环 HOST FATAL、容器内启用 FATAL |
| `aihot-i18n.test.mjs` | 中英键集合、占位符、缺词回退、状态文案无硬编码英文 |
| `aihot-render.test.mjs` | 转义、外链角色、时间标注、端点状态行、未启用时零占位；**前后端 URL 判定一致（P1-3）**：同一组恶意 URL 用例（伪装域名 / userinfo / `javascript:` / `data:` / `blob:` / 协议相对）经服务端 `collect.mjs` 与内联 `classifyAihotUrl()` 得到相同 `role`；`throttled` 用中性态样式（P2-2） |

```bash
cd "<REPO>"
node --test test/aihot-*.test.mjs
npm test 2>&1 | tail -12
```

- **完成判据**：新增用例全通过；全量 `# tests` = **384 + 新增数**，`# fail 0`；报告分列 `# pass` / `# skipped` / `# fail`，并说明新增数量。
- **中止条件**：任一既有计数断言（`source-health`、`alerts-i18n`、`delta-storage-contract` 等 29 处引用）失败 → 停止，说明是否误改了共享路径。

### A7 · 真实联调与降级验证

1. 临时端口启动实例（如 `PORT=3121`），保持 `HOST=127.0.0.1`；用 Playwright 检查中英界面、有数据、端点部分失败、全部失败、数据过期五类页面，截图存 `/tmp/crucix-aihot-evidence/shots/`（**不入仓**）。
2. 记录间隔行为：连续两轮观察，第二轮应显示「间隔内未刷新」或命中 `304`；**如实记录实际结果**，不为凑 304 缩短间隔。
3. 用本地 stub / 注入响应演练 `429`、`5xx`、超时、畸形 JSON、`200` 空列表、冷启动 `304`，验证：不并发重试、不改变 15 分钟主循环、旧值带时间标识、到期隐藏、29 源计数仍为 `X/29`。
4. **导出边界实测（R8-03）**：
   - 在**隔离副本或临时 `--html` 文件**上执行 `npm run inject`（固定 `runs/latest.json` 与外部响应），检索哨兵字符串与真实标题 → 必须均不存在；确认既有注入行为仍正常；
   - **不要求**真实 `jarvis.html` 的 `git status` 无变化——RSS / 运行数据 / LLM 结果的合法变化会写回该文件，这不是 AIHOT 边界的判据。
5. 检查 `runs/latest.json`、`runs/memory/*`、翻译缓存与 delta 归档不含 AIHOT 正文（合规红线）。
6. 记录受限项：实测真实 429 会诱发限流，标为「受限 / 未测试」。
7. **完成判据**：五类状态截图 + 日志证据 + 落盘检查报告 + 导出边界结果；临时实例正常关闭；证据目录规模与清理计划已记录。
8. **中止条件**：AIHOT 正文出现在任何产品持久化文件、`jarvis.html` 或交付数据里 → 立即停止并清除，回到审核。

### A8 · 文档与版本

- `docs/CHANGES.md`：新增 **第 18 章**，列出变更文件、行为变更编号（**B-39 起**）、测试新增数量、真实接口验证结果与受限项；版本链加入 **`v2.0.0-zh.10`**。
- `docs/INSTALL-zh.md`：新增配置说明（`AIHOT_*`）、启用前置条件（仅本机、非容器）、限流/304/`Retry-After`/陈旧过期的故障排查、用途与授权提醒；**安装目录沿用 §归档目录规则（`crucix/`）**，与 A9 的 `--prefix` 一致。
- `docs/DATA-RETENTION-zh.md`：写明「AIHOT 内容仅进程内、受陈旧上限约束、不进 `runs/latest.json` 与冷热归档、不进静态导出 HTML、上游撤回时按新响应同步」；若 D6 改选落盘，须同步写明路径、周期与清理。
- `docs/README.md`：更新当前版本、测试数量、索引行；加入本目录两份文档的链接并标注状态。
- 本目录 `Plan.md` / `Tasks.md`：放行后状态由「待审核」改为「已放行 / 实施中 / 已验收」，**版本号从 v1.9 递增到 v2.0 或更高**，并更新版本记录表。
- **完成判据**：
  - **规范性当前指针**一致：当前版本号、章节号、行为变更编号在 README / INSTALL / CHANGES / 本目录两份文档中互相吻合；
  - **历史记录按事实保留**：旧版本行、旧章节、旧行为编号不删改（不得把"无旧版本引用"当作判据）；
  - 检查范围**同时覆盖内外两处**：
    ```bash
    grep -rn "v2.0.0-zh.10\|第 18 章\|B-39" "<REPO>/docs" --include=*.md | head -20
    git -C "<REPO>" grep -n "v2.0.0-zh.10" -- '*.mjs' '*.json' || true
    grep -rn "/api/public/\|aihot.virxact.com" "<REPO>/docs" "<REPO>" --include=*.mjs --include=*.md --include=*.json | grep -v CHANGES.md || true
    ```

### A9 · 交付产物与复现验证

> 本节脚本经 R7-01/R7-02 建立显式断言框架、R8-01 建立输出目录安全闸与暂存发布，现按 **R9-01 / R9-02** 修订：① 安全闸全部基于 `realpath` 规范化真实路径（解析符号链接与 `..`，目标不存在时按最近已有父目录解析），拒绝指向仓库与正式交付目录的**别名**；② `INJECT` 限定为白名单；③ 正式目录哈希清单读取失败即报错（不再 `|| true` 伪装空清单）；④ 失败注入路径同样执行"正式目录前后哈希不变"后置断言（置于 `EXIT` trap，保存原退出码）；⑤ 测试 / npm-ci / diff 日志一律写入**仓库外审核目录** `EVD`，失败时保留供追溯，不随 `STAGE` 清理，也不发布失败产物。任何步骤失败均以非零退出，且不输出 `AIHOT_PKG=` / `AIHOT_DRILL_PKG=` 成功路径行。

```bash
#!/usr/bin/env bash
# 输出目录安全闸 + 失败路径可追溯（R8-01 / R9-01 / R9-02）
set -euo pipefail

REPO="<REPO>"
CANON_OUT="<REPO>/docs/delivery"
OUT="${A9_OUT:-$CANON_OUT}"
BASE=3db7068
INJECT="${A9_INJECT:-}"   # 仅用于失败注入验收，正常为空
EVD="${A9_EVD:-/tmp/crucix-aihot-evidence}"   # 仓库外审核目录；失败日志在此保留
DRILL=0
STAGE="" WORK="" BEFORE="" RUN_EVD=""

die(){ echo "FAIL: $*" >&2; exit 1; }

# 规范化为真实路径：解析符号链接与 ..；目标不存在时按最近已有父目录解析
resolve(){ python3 -c 'import os,sys; print(os.path.realpath(os.path.abspath(sys.argv[1])))' "$1"; }

# $1 是否位于 $2 之内或等于 $2（两者均须先 resolve）
is_within(){ case "$1" in "$2"|"$2"/*) return 0 ;; *) return 1 ;; esac; }

# 正式目录文件哈希清单；读取失败必须报错，不用 || true 伪装空清单
canon_hash(){
  local d="$1"
  [ -d "$d" ] || die "哈希目标目录不存在: $d"
  ( cd "$d" && find . -maxdepth 1 -type f -exec shasum -a 256 {} \; | sort )
}

# 退出后置断言：演练无论成败都核对正式目录前后哈希；保留 EVD 日志，仅清理中间目录
cleanup(){
  local rc=$?
  trap - EXIT
  if [ "$DRILL" = 1 ]; then
    local AFTER
    AFTER=$(canon_hash "$CANON_OUT") || { echo "FAIL: 读取正式目录哈希失败" >&2; rc=1; }
    if [ "$BEFORE" != "$AFTER" ]; then
      echo "FAIL: 演练改变了正式交付目录（前后哈希不一致）" >&2
      rc=1
    else
      echo "演练安全断言通过：正式交付目录前后哈希一致" >&2
    fi
  fi
  [ -z "$STAGE" ] || rm -rf -- "$STAGE"
  [ -z "$WORK" ]  || rm -rf -- "$WORK"
  exit "$rc"
}
trap cleanup EXIT

# 0) 安全闸——在任何写入之前完成，全部基于真实路径（R9-01）
OUT_R=$(resolve "$OUT")
case "$INJECT" in
  ''|build|patch|tree|test) : ;;
  *) die "非法 A9_INJECT='$INJECT'（仅允许 空/build/patch/tree/test）" ;;
esac
if is_within "$OUT_R" "$(resolve "$REPO")"; then
  die "OUT 不得位于代码仓库内（含符号链接/.. 别名）: $OUT -> $OUT_R"
fi
if [ -n "$INJECT" ]; then
  [ -n "${A9_OUT:-}" ] || die "注入演练必须显式设置 A9_OUT"
  if is_within "$OUT_R" "$(resolve "$CANON_OUT")"; then
    die "注入演练禁止写入正式交付目录及其别名: $OUT -> $OUT_R"
  fi
  if ! is_within "$OUT_R" "$(resolve /tmp)"; then
    die "注入演练的 A9_OUT 必须位于临时根内: $OUT -> $OUT_R（临时根 $(resolve /tmp)）"
  fi
  DRILL=1
fi

# 0b) 审核目录与正式目录基线（写入前）；日志一律落 EVD，失败时保留
RUN_EVD="$EVD/a9-$(date +%Y%m%d-%H%M%S)-$$"
mkdir -p "$RUN_EVD"
# 仅演练需要"正式目录前后哈希不变"断言；正常构建自定义 A9_OUT 时不读正式目录，避免受无关状态影响（P1-4a）
if [ "$DRILL" = 1 ]; then BEFORE=$(canon_hash "$CANON_OUT"); fi

mkdir -p "$OUT"

# 1) build 注入：在任何产物写入之前触发
if [ "$INJECT" = build ]; then die "[注入] 构建阶段失败（未写入任何产物）"; fi

SHA=$(git -C "$REPO" rev-parse --short=7 HEAD)
STAGE=$(mktemp -d /tmp/crucix-a9-stage-XXXXXX)
WORK=$(mktemp -d /tmp/crucix-a9-XXXXXX)

PKG_S="$STAGE/crucix-zh-${SHA}.tar.gz"
PATCH_S="$STAGE/crucix-zh-${BASE}-to-${SHA}.patch"
LOG="$RUN_EVD/crucix-test-${SHA}.log"
NPMCI="$RUN_EVD/npm-ci-${SHA}.log"
PKGDIFF="$RUN_EVD/pkg-diff-${SHA}.log"

# 2) 产物先写暂存目录，正式目录此时零写入
git -C "$REPO" archive --format=tar --prefix=crucix/ HEAD | gzip -n > "$PKG_S" || die "archive 失败"
git -C "$REPO" diff "$BASE" HEAD > "$PATCH_S" || die "补丁生成失败"
[ -s "$PKG_S" ] || die "源码包为空"
[ -s "$PATCH_S" ] || die "补丁为空"

# 3) 补丁目录：干净 BASE 副本应用并断言 tree
PDIR="$WORK/patch"; mkdir -p "$PDIR"
git -C "$REPO" archive --format=tar --prefix=crucix/ "$BASE" | tar -x -C "$PDIR"
APPLIED=$(
  cd "$PDIR/crucix"
  git init -q
  git add -A
  git -c user.email=verify@local -c user.name=verify commit -q -m baseline
  if [ "$INJECT" = patch ]; then echo "[注入] 补丁阶段失败" >&2; exit 1; fi
  git apply --check "$PATCH_S" || { echo "apply --check 失败" >&2; exit 1; }
  git apply "$PATCH_S" || { echo "补丁应用失败" >&2; exit 1; }
  git add -A
  git write-tree
)
HEAD_TREE=$(git -C "$REPO" rev-parse HEAD^{tree})
if [ "$INJECT" = tree ]; then APPLIED="0000000000000000000000000000000000000000"; fi
[ "$APPLIED" = "$HEAD_TREE" ] || die "tree 不一致: applied=$APPLIED head=$HEAD_TREE"
echo "补丁树断言通过: $APPLIED"

# 4) 交付包目录：真实解包、清单与字节比对、目录内 npm ci + 测试
SDIR="$WORK/ship"; mkdir -p "$SDIR"
tar -xzf "$PKG_S" -C "$SDIR" || die "解包失败"
[ "$(tar -tzf "$PKG_S" | head -1)" = "crucix/" ] || die "归档顶层不是 crucix/"
TAR_FILES=$(tar -tzf "$PKG_S" | grep -vc '/$')
GIT_FILES=$(git -C "$REPO" ls-tree -r --name-only HEAD | wc -l | tr -d ' ')
[ "$TAR_FILES" = "$GIT_FILES" ] || die "文件数不一致: tar=$TAR_FILES git=$GIT_FILES"
RDIR="$WORK/ref"; mkdir -p "$RDIR"
git -C "$REPO" archive --format=tar --prefix=crucix/ HEAD | tar -x -C "$RDIR"
diff -rq "$SDIR/crucix" "$RDIR/crucix" > "$PKGDIFF" 2>&1 || die "交付包字节与 HEAD 归档不一致（日志见 $PKGDIFF）"
echo "交付包比对通过: $TAR_FILES 文件，字节级一致"
(
  cd "$SDIR/crucix"
  npm ci --no-audit --no-fund > "$NPMCI" 2>&1 || { tail -20 "$NPMCI" >&2; exit 1; }
  if [ "$INJECT" = test ]; then echo "[注入] 测试阶段失败" >&2; exit 1; fi
  node --test test/*.test.mjs > "$LOG" 2>&1 || { tail -20 "$LOG" >&2; exit 1; }
)
echo "解包副本测试: $(grep -E '^# (tests|pass|fail|skipped)' "$LOG" | tr '\n' ' ')"

# 5) 校验值与大小（成功路径行之前）
shasum -a 256 "$PKG_S" "$PATCH_S"
ls -lh "$PKG_S" "$PATCH_S" | awk '{print $5, $9}'

# 6) 全部验证通过后，才把暂存产物发布到 OUT（失败路径不发布任何产物）
cp -p "$PKG_S" "$OUT/crucix-zh-${SHA}.tar.gz"
cp -p "$PATCH_S" "$OUT/crucix-zh-${BASE}-to-${SHA}.patch"
cp -p "$LOG" "$OUT/crucix-test-${SHA}.log"
if [ "$DRILL" = 1 ]; then
  echo "AIHOT_DRILL_PKG=$OUT/crucix-zh-${SHA}.tar.gz"
else
  echo "AIHOT_PKG=$OUT/crucix-zh-${SHA}.tar.gz"
fi
```

**注入演练硬性口径（R8-01 + R9-01/R9-02）**：正常构建用 `A9_OUT=<仓库外目录> bash <本节脚本>`；注入演练用 `A9_INJECT=build|patch|tree|test A9_OUT=/tmp/a9-inject bash <本节脚本>`，必须显式给出仓库外临时目录。安全闸在**首次写入前**基于 `realpath` 真实路径校验，须逐项验收：

| # | 反例 | 期望 |
|---|---|---|
| 1 | 不设 `A9_OUT` 且设 `A9_INJECT` | 终止 |
| 2 | `A9_OUT` 指向正式 `docs/delivery` 或其子目录 | 终止 |
| 3 | `A9_OUT` 指向代码仓库内（含 `..` 归一化后落入仓库） | 终止 |
| 4 | `A9_OUT` 为指向正式目录的**符号链接** | 终止（真实路径命中正式目录） |
| 5 | `A9_OUT` 为指向仓库的**符号链接**，或用 `..` 越出 `/tmp` 临时根 | 终止 |
| 6 | `A9_INJECT` 为白名单外非空值（如 `buld`） | 终止（禁止静默落入发布分支） |

四种合法注入 `build|patch|tree|test` 都必须非零退出、日志中**不出现**成功路径行，且正式交付目录前后哈希一致。macOS 下临时根真实路径为 `/private/tmp`（脚本用 `resolve /tmp` 动态取得，不写死字符串前缀）。

**独立演练驱动器（R9-02，验收必备）**：不能只检查"脚本里有哈希断言代码"。演练须由**驱动器脚本在子脚本外部**执行，对每个注入点：① 先记录正式目录哈希 → ② 执行本节脚本（即使非零退出也不中断驱动器）→ ③ 再记录正式目录哈希并比对 → ④ 把非零退出区分为**预期失败**（日志命中对应注入标记，如 `[注入] 构建阶段失败`）与**异常失败**（非预期退出，判为演练不通过）。失败日志保留在 `$EVD` 的子目录中供追溯，不发布失败产物，也不因 `EXIT` trap 清理 `STAGE`/`WORK` 而消失。哈希读取失败必须令驱动器报错，不得用 `|| true` 得到空清单后伪装成"前后一致"。

- 解包后先确认顶层目录是 `crucix/`（`tar -tzf "$PKG_S" | head -1`），再进入；`npm ci` 与 `npm test` 均在该目录执行。
- **交付产物中不得含 AIHOT 正文或预置启用配置**；快照与补丁只含代码、词条、测试与文档。
- **外层 `docs/` 不在 `git archive HEAD` 范围内**（F03 未关闭）：如需交付文档，单独打包并给出清单与哈希，**不得声称源码快照包含文档**。
- **打包命令输出的最后一行必须是产物完整绝对路径 + 文件名**，其后不得再输出摘要、校验值或日志。
- **完成判据**：`apply --check` 在干净基线通过、应用后 `git write-tree` 与 HEAD 树等值断言通过、交付包真实解包清单/字节比对通过且在其中 `npm ci` + 全量测试通过、`384 + 新增数` 全通过、SHA256 与路径行留档、归档前缀与安装文档一致、四种合法注入经独立驱动器验证均为预期失败、上表 6 类越界均在写入前被拒、演练前后正式目录哈希一致、失败日志在 `$EVD` 中可追溯。

**历史演练记录（v1.7 旧脚本，仅为编制者留档，不作为本版验收证据）**：

- 2026-11-20 针对旧脚本的正常路径演练曾得补丁树 `dd87a56f…`、交付包 141 文件字节一致、`# tests 384 / # pass 383 / # fail 0 / # skipped 1`。**该脚本已按 R9-01/R9-02 改写（安全闸、哈希断言、日志落点均变化），上述结论不得沿用为本版验收结果**，v1.8 起须以独立演练驱动器对当前脚本重跑并留新证据。
- 若某环境无法执行干净 `npm ci`（离线、无缓存）：该项记为**未验证 / 受限**，脚本以非零退出、**不得**用软链 `node_modules` 后仍声称"干净复现通过"。

---

## 3. 全局中止条件与回滚

出现以下任一情形立即停止并回报，不继续后续任务、不自行"顺手修复"：

1. D1 用途未确认或需书面授权而未取得（对外场景）；D9–D12 任一结论被撤销。
2. 上游字段 / 端点 / 条款与 A1 证据不一致。
3. AIHOT 正文进入 `runs/latest.json`、`runs/memory/*`、翻译缓存、**静态导出 HTML（默认或 `--html`）**、交付快照或补丁。
4. 29 源计数、SSE `revision`、翻译链路、delta 存储契约或容器健康检查出现回归。
5. 新增或既有测试失败且原因未定位。
6. 需要改动共享 `safeFetch` / `apis/briefing.mjs`，或需要对已批准的 D12=甲 五处边界再做扩展（属方案变更，须回到审核）。
7. `AIHOT_ENABLED=true` 时整轮额外延迟超过 `AIHOT_TOTAL_BUDGET_MS + 500 ms`。

回滚方式：本阶段以独立提交（建议按 A2–A4、A5–A6、A7–A8 分组）推进；回滚时按提交逆序移除本次改动并复跑全量测试。**禁止用 `reset --hard` 覆盖审核人/用户未提交的改动**；`runs/` 与 `.env` 属用户数据，不随回滚删除。回滚后须把 `Plan.md` / `Tasks.md` 状态与版本号同步更新。

---

## 4. 审核关口

A0 完成前，A1–A9 全部冻结；A0 的结论须覆盖 §0 检查表与 D1–D12。**审核与改代码授权已于 2026-11-21 收齐（#5/#6 批准、D12=甲），冻结解除；A0 完成后按序推进。** 若后续审核人撤回任一授权，本文件所有命令立即恢复为仅作说明，**不得执行任何写入代码库的操作**。

---

## 5. 版本记录

| 版本 | 日期 | 状态 | 改动 |
|---|---|---|---|
| v1.0 | 2026-11-14 | 待审核 | 初稿。基于 `v2.0.0-zh.8` / `71172fb` 基线，拆分为 A0–A9 共 10 项任务，给出执行细项、验证命令、中止条件、回滚与交付约定；未修订任何代码。 |
| v1.1 | 2026-11-14 | 待审核 | 仅同步第五轮整改后的代码基线（`v2.0.0-zh.9` / `8b989b5`）与测试总数（384 项）。方案、决策点 D1–D8、任务拆分与验收口径**均未改动**；AIHOT 接入代码仍未实施，放行前须按届时基线重新核对。 |
| v1.2 | 2026-11-14 | 待审核 | 补齐版本一致性：第五轮整改已占用 `v2.0.0-zh.9`、`CHANGES.md` 第 17 章与 B-35…B-38，故 A8 的交付版本/章节/编号顺延为 `v2.0.0-zh.10` / 第 18 章 / B-39 起。方案与任务拆分仍未改动；AIHOT 接入代码仍未实施。 |
| **v1.3** | 2026-11-14 | 待审核 | 依据第六轮审核（`A01`–`A10`）逐条落实：① 新增报告项↔任务编号对照表，消除 `A01` 与 `A1` 的混淆；② A1 改为**合规间隔**取证（等待 ≥65 s，不再首取后立即条件重取），并要求两端点分别记录 ETag 与 `attribution` 存在性；③ A2 明确可取消、重试下沉到 A3；④ A3 拆为 A3-1（调度与缓存：同键合并/许可时间/`Retry-After` 双格式/陈旧上限）与 A3-2（采集与契约映射、URL 角色、`forPersistence()`）；⑤ A4 增加 `assertAihotDeployment()`、`context` 传参与导出边界，`server.mjs` 改动限定为三处；⑥ A6 测试矩阵补 `scheduler`/`url`/`export-boundary`/`budget`/`deployment` 五个文件，fixture 全部合成并引入哨兵字符串；⑦ A7 证据目录移到仓库外 `/tmp/crucix-aihot-evidence/` 并新增导出边界实测；⑧ A8 的版本判据改为"从 v1.3 递增"、检查覆盖内外两处、区分规范性指针与历史记录（不再要求"无旧版本引用"）；⑨ A9 改为在**隔离基线副本**校验补丁、用清单比对与隔离索引做树校验、明确外层 docs 不随源码包交付、最后一行输出绝对路径。方案 A、独立面板与 29 源计数不变；AIHOT 接入代码仍未实施。 |
| **v1.4** | 2026-11-20 | 待审核（审核进行中） | 记录审核进展：用户确认 D1、D9、D10、D11；§0 放行检查表 #2/#4 勾选，A0 的步骤/判据/中止条件相应细化。**任务顺序、文件清单、测试矩阵、验收口径与交付方式均未改**，D2–D8、验收批准与改代码授权仍待确认；AIHOT 接入代码仍未实施。另修正 A9 一处列表换行。 |
| **v1.5** | 2026-11-20 | 待审核（审核进行中） | 用户逐项确认 D2–D8，全部采纳编制方建议；D1–D11 闭合，§0 检查表 #1（依 D2/D3）/#3 勾选，A0 步骤/判据/中止条件同步更新。**任务顺序、文件清单、测试矩阵、验收口径与交付方式均未改**；仅剩验收标准批准与改代码授权两项待批，AIHOT 接入代码仍未实施。 |
| **v1.6** | 2026-11-20 | 待审核（审核进行中） | 依据第七轮复审修订四项：R7-03（A3-1/A6 重试须过许可时间、虚拟时钟断言）、R7-04（A3-1/A5/A6 `expiresAt` 过期保留正文/ETag 与两处检查点）、R7-01/R7-02（A9 整段重写为显式断言脚本 + 补丁/解包双目录 + 失败注入验收）。**任务顺序、文件清单、验收口径与交付约定未变**；D1–D11 结论保持，AIHOT 接入代码仍未实施。 |

| **v1.7** | 2026-11-21 | 待审核（审核进行中） | 依据第八轮审核修订三项：R8-01（A9 脚本 `OUT=${A9_OUT:-默认}`、输出目录安全闸、暂存发布、正式目录哈希不变断言；四种失败注入与三种越界演练均实测拦住）；R8-02（A4 增 `lib/aihot/display.mjs` 与 server.mjs 三处/五处分支、A5 前端绝对 `expiresAt`、A6 增 display 测试、A0 与全局中止条件加 D12）；R8-03（A4/A7 删除 `git status` 无变化与空壳判据，改隔离副本与正文排除测试，确认既有注入仍正常）。**任务顺序、文件清单、验收口径与交付约定未变**；D12 待确认，AIHOT 接入代码仍未实施。 |
| **v1.8** | 2026-11-21 | 待审核（审核进行中） | 依据第九轮审核修订两项 P2 缺口并收敛 D12 冲突文本：R9-01（A9 安全闸改用 `resolve()`/`realpath` 规范化真实路径，拒绝指向仓库与正式目录的符号链接及 `..` 越界；`A9_INJECT` 限定白名单；macOS `/tmp`→`/private/tmp` 按真实临时根判定；验收表由 3 类扩为 6 类越界，独立复现确认均在写入前被拒）；R9-02（哈希清单去掉 `|| true`、读取失败报错；失败注入经 `EXIT` trap 后置断言同样核对正式目录前后哈希；日志移入仓库外 `$EVD` 不再被 trap 删除；新增独立演练驱动器口径，区分预期/异常失败，旧演练记录标注为 v1.7 历史证据不作本版验收）；D12 收敛（A4/A6 补 SSE 区分完整 `update` 与 `translations` 增量事件、展示函数只读不推 `revision`）。**方案 A、D1–D12 结论、任务顺序、验收口径与交付约定未变**；D12 仍待用户勾选（审核建议甲但不代勾选），验收批准与改代码授权仍未批，AIHOT 接入代码仍未实施。 |
| **v1.9** | 2026-11-21 | **已放行 · 待实施** | 依据第十轮工程可行性评审（8 条意见逐条核实属实）修订；**用户拍板 D12=甲、批准验收标准 #5、授权改代码 #6**，状态由"待审核"改为"已放行 · 待实施"。三处错误表述纠正：A5/§过期展示"SSE 心跳"→`connected`/`update` + `visibilitychange` + 本地定时器（P1-2）；A5 外链由服务端 `collect.mjs` 判定下发 + 内联同构 `classifyAihotUrl()` 二次防御、不再声称前端 import ESM（P1-3）；§4.4 `/api/refresh`→Telegram `/sweep` + Discord `sweep`（P2-1，Plan）。新增约束：A4 `server.mjs` D12=甲五处、④⑤附加展示视图一律外层浅拷贝、严禁原地改 `currentData.aihot`（P1-1），A6 增浅拷贝断言；A9 基线哈希仅 `DRILL=1` 执行（P1-4a）；A5 `throttled` 中性态（P2-2）；A6 fetch 测试加 undici gzip 解压（P2-3）、render 测试加前后端 URL 判定一致（P1-3）、排版用 `.lower-wide` 或限高（P2-4）。检查表 #5/#6/#7 全勾。**方案 A、D1–D12、任务顺序、验收口径与交付约定未变**，AIHOT 接入代码仍未实施（本轮只修订文档，实施自 A0 起）。 |

| **v2.0** | 2026-11-21 | **已实施 · 已验收** | **A0–A9 全部按序完成**（无中止条件触发）：A0 基线固化（8b989b5/v2.0.0-zh.9、384 项分项记录）；A1 合规间隔取证（两端点真实 200→304，65s 间隔）；A2 条件请求封装（11 项）；A3 调度/缓存/URL/采集契约（22 项）；A4 配置/部署校验/合成接线/D12=甲五处外层浅拷贝（16 项 + server-revision 兼容适配）；A5 独立面板/双语词条（9 项）；A6 自动化矩阵（budget 4 + i18n 5）；A7 真实联调（五类状态×桌面/窄屏浏览器 ALL_PASS、落盘无正文）；A8 文档与版本（CHANGES 第 18 章 + B-39…B-44、tag `v2.0.0-zh.10`）；A9 交付产物见 `CHANGES.md` §18.9。`server-revision` 既有测试作兼容扩展（`typeof` 守卫 + 读取路径正则），不削弱原断言。**全量 451 项 = 384 + 67，450 通过 / 1 跳过 / 0 失败**；29 源计数不变；5 笔代码提交（0d28b21/7c41db5/6290c20/d7231a8/fc988fe）。受限：真实 429 不诱发、真实浏览器长时静默到期未实测（均由单测/fixture 覆盖）。方案 A、D1–D12、任务顺序与验收口径未变。 |
| **v2.1** | 2026-11-21 | **已实施 · 已验收（交付收口）** | 验收审计修复与真实 A9 交付（提交 `ebfda3b`，更新 tag `v2.0.0-zh.10`）：① 修复 4 项 P0（`collect.mjs` 时间戳 ISO UTC 规范化、`inject.mjs` 进程级调度器单例复用、端点失败分支保留旧缓存、补齐真实 A9 产物与清理）与 3 项 P1（`Cache-Control: max-age` 解析与 `requestTimeoutMs`/`actor` 透传、`limit <= 100`、`display.mjs` 合法空列表可见性与 `overall='stale'`、`jarvis.html`/词条本地化与 `!booted` 定时器保护）；② `aihot-export-boundary.test.mjs` 解除 `runs/latest.json` 硬依赖并新增 7 项端到端串联与跨轮复用测试，**全量 458 项（457 通过 / 1 跳过 / 0 失败）**；③ 补做 `AIHOT_ENABLED=true` 真实两轮联调（R1 `200` 10/10 条 339ms → R2 `throttled` 10/10 条 0ms，落盘零泄漏）；④ 真实执行 A9 打包与独立驱动器 6 类越界 + 4 种失败注入验收，`crucix-zh-ebfda3b.tar.gz`（158 文件）与补丁树 `829542cf…` 双验证通过，干净解包 `npm ci` + 458 项全绿；⑤ 同步更新 `INSTALL-zh.md`/`README.md`/`CHANGES.md` §18.9 并清理 `/tmp/crucix-aihot-evidence/`。 |

> 版本约定：后续任何实质修订均须递增版本号（v2.2、v2.3 …），同步更新本表及引用该版本的文档；不允许在同一版本号下反复迭代。
