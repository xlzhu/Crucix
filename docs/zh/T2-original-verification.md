# T2 英文原版运行验证记录

基线提交：`3db7068817e0c815df353fa0f19657c85142789d`（修改前的源码状态）
验证时间：2026-11-01 20:31–20:52（本地，UTC+8）
配置：`.env` 由 `.env.example` 复制，**未填任何 API 密钥**，`LLM_PROVIDER` 为空。

> 说明：T1 的依赖修复仅调整传递依赖版本，`server.mjs` 的监听与路由逻辑未改动；本记录中的监听地址、接口与降级行为即为原版行为。

## 1. 启动路径

| 步骤 | 命令 | 结果 |
|---|---|---|
| 无密钥配置 | `cp .env.example .env` | 成功，`FRED_API_KEY`、`LLM_PROVIDER` 等均为空 |
| 诊断脚本 | `node diag.mjs` | 全项通过，**末尾 `import('./server.mjs')` 会实际启动服务并使脚本驻留**（登记为 P-07，属原版行为） |
| 启动服务 | `npm run dev` | 成功启动，自动打开浏览器 |

## 2. 服务启动 vs 数据就绪（分别记录）

### 2.1 服务启动证据

```
GET /api/health  → HTTP 200
{"status":"ok","uptime":341,"lastSweep":"2026-11-01T12:35:41.058Z","nextSweep":"2026-11-01T12:50:41.058Z",
 "sweepInProgress":false,"sweepStartedAt":"2026-11-01T12:35:10.626Z",
 "sourcesOk":27,"sourcesFailed":2,"llmEnabled":false,"llmProvider":null,
 "telegramEnabled":false,"refreshIntervalMinutes":15,"language":"en"}
```

- 健康接口返回 200 且 `status: "ok"` → 仅证明**进程与 HTTP 层就绪**，不作为数据就绪证据。

### 2.2 数据就绪证据（首轮抓取完成后）

- 抓取开始 `2026-11-01T12:35:10.626Z` → 完成写入 `2026-11-01T12:35:41.058Z`，耗时约 **30.4 s**。
- `/api/data` → **HTTP 200**，`meta`: `sourcesQueried 29 / sourcesOk 27 / sourcesFailed 2`，`totalDurationMs 30398`。
- 页面实际展示：顶栏显示 `SOURCES 27/29`、`SWEEP 30.4s`，左侧「Air Activity 1092」「World News 50」「OSINT Feed 186」等面板有真实数值（截图见 `docs/screenshots/dashboard-en-desktop.png` 同源数据）。

### 2.3 无密钥数据源成功返回（真实可见）

| 数据源 | 无密钥可用 | 本轮返回 | 页面可见位置 |
|---|---|---|---|
| OpenSky | 是 | 8 个热点区域，如 Middle East `totalAircraft 341` | 左侧「Air Activity」、地图航迹 |
| Space / CelesTrak | 是 | `recentLaunches` 含 `STARLINK-38286` 等，`totalNewObjects 262` | 「Space Activity」 |
| Treasury / BLS / EIA（部分） | 是 | 国债总额、CPI、能源价格 | 「Macro + Markets」 |
| Reddit | **否** | `status: "no_key"`，提示需 OAuth | 面板降级为空 |

结论：至少一个无密钥来源成功返回且页面可见（OpenSky / CelesTrak / Treasury 等多项），满足验收条件。

## 3. 单源失败与降级

- 本轮 2 个数据源失败，均为超时：

```json
"errors": [
  {"name":"GDELT","error":"Source GDELT timed out after 30s"},
  {"name":"OFAC","error":"Source OFAC timed out after 30s"}
]
```

- 服务**未退出**，`/api/health` 持续返回 200；页面正常渲染，其余 27 个来源数据照常展示。
- 失败原因可在 `/api/data` 的 `errors[]` 与 `timing[]`（`status: "error"`）中定位。
- 后续一轮（12:50）中 GDELT 恢复，仅 OFAC 仍失败（`sourcesOk 28`），说明降级是逐次动态的，不阻断整体。

### 3.1 人为制造单源失败的确定性验证

由于外部 API 的失败时机不可控，另以代码级方式验证同一路径：`apis/briefing.mjs:runSource()` 是每个来源的统一包装器。
`test/source-degradation.test.mjs` 用抛错/同步抛错的桩函数验证：

- 失败来源被转换为 `{status:'error', error}` 而非抛出；
- 同一批 `Promise.all` 中的健康来源仍返回 `status:'ok'`；
- 错误条目保留来源名，可在状态输出中定位。

4 项测试全部通过（详见 T5 报告）。

## 4. 默认配置下的自动刷新（约 15 分钟）

| 项 | 值 |
|---|---|
| `REFRESH_INTERVAL_MINUTES` | 15（默认值，未修改） |
| 第 1 轮完成 | `2026-11-01T12:35:41.058Z` |
| 第 2 轮完成 | `2026-11-01T12:50:41.340Z` |
| 实测间隔 | **900.28 s ≈ 15 min 00 s** |
| 第 2 轮耗时 | `totalDurationMs 30027` |
| 下一轮计划 | `2026-11-01T13:05:41.340Z`（`lastSweep + 15min`） |
| 观察方式 | 定时轮询 `/api/health` 的 `lastSweep` / `nextSweep`，并比对 `runs/latest.json` 的 mtime（20:35:41 → 20:50:41） |

第 2 轮完成后 `runs/memory/cold/` 目录被创建（历史归档机制启动），`hot.json` 更新为 20 519 B。

## 5. 原版监听地址（基线问题）

```
$ lsof -nP -iTCP:3117 -sTCP:LISTEN
node  58481  mac  12u  IPv6  TCP *:3117 (LISTEN)
```

- 原版 `app.listen(port)` 未指定 host → 绑定所有网卡（IPv6 通配）。
- 从局域网地址实测可访问：`curl http://192.168.1.100:3117/api/health` → **HTTP 200**。
- 仪表盘无任何鉴权 → 登记为 **P-01（安全缺陷）**，在 T4 修复，**不将 T2 原版验证判为交付安全验收通过**。

修复后复测（T4/T5 阶段）：

```
node  73252  mac  12u  IPv4  TCP 127.0.0.1:3117 (LISTEN)
curl http://192.168.1.100:3117/api/health → HTTP 000（连接失败）
```

## 6. 抓取完整性与存储

| 项 | 值 |
|---|---|
| 来源成功/失败 | 27/29（首轮）、28/29（第三轮） |
| `runs/` 体积 | 200 KB（1 轮后） |
| `runs/latest.json` | 173–177 KB |
| `runs/memory/hot.json` | 20.5 KB |
| 单轮耗时 | 30.0–30.4 s（受 30 s 单源超时上限约束） |

## 7. 遗留问题（流转 T4）

P-01（默认监听全网卡）、P-02（无效语言静默回退）、P-03（服务端缺词返回键名）、P-04（加载页未注入 locale）、P-05（缺失词条键）、P-06（`delta.` 动态键不存在）、P-08（无 `npm test` 脚本）——均已在 T4 修复，详见 T5 报告与变更清单。

P-07（`diag.mjs` 会启动服务）按「不改代码」处理，已在安装说明中警示。
