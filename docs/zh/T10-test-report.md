# T10 第二阶段验收报告（实时新闻与 OSINT 中文翻译）

- 验收时间：2026-11-02 00:05–00:35（本地，UTC+8）
- 验收环境：macOS 27.0.1（arm64 / Apple M1 / 16 GB）、Node.js v22.22.2、`llama.cpp 0.8.0`
- 翻译引擎：`llama-server` + `Hy-MT2-7B-Q4_K_M`（:8082），单槽串行
- 被测实例：`CRUCIX_LANG=zh`、`TRANSLATION_PROVIDER=openai-compatible`，端口 3118（与 3117 并行，互不影响）

## 1. 结论摘要

| 项 | 结果 |
|---|---|
| 自动化测试 | **176 项：175 通过 / 0 失败 / 1 跳过**（跳过项为可选 LLM 集成，未配置外部服务） |
| 端到端冷轮（35 条，空缓存） | **通过**：35/35 译出、0 失败、5 请求、202.4 s |
| 端到端热轮（新闻渐进更新） | **通过**：31 条缓存命中 + 4 条新译、1 请求、11.6 s |
| 译文质量（人工抽检 35 条） | **通过**：无专名硬错、无数量级错、无引号失衡；`$50m → 5000万美元` 保留 |
| 界面显示 | **通过**：滚动条与 OSINT 面板均显示中文，70 个 `译` 标记，0 个 `原` 回退标记 |
| `译` 标记切换原文 | **通过**：点击切回英文原文，再点击恢复中文（真实浏览器断言） |
| 浏览器 console | **通过**：0 error / 0 `pageerror` |
| 不阻塞抓取 | **通过**：抓取 30 s 完成后立即 `broadcast(update)`，译文随后 SSE 补上 |
| 归档隔离 | **通过**：`translation` 在顶层，`runs/memory/hot.json` 无译文与状态字段 |
| 崩溃降级 | **通过**：引擎不可达时 `status=engine-unreachable`，服务与其它面板正常 |

## 2. 自动化测试明细

```
$ node --test test/*.test.mjs
# tests 176  # suites 34  # pass 175  # fail 0  # skipped 1
```

第二阶段新增 4 个测试文件、共 58 项（首期为 118 项，现总计 176 项）：

| 测试文件 | 用例 | 覆盖 |
|---|---|---|
| `test/translate-prompt.test.mjs` | 15 | 提示词规则（专名为保留拉丁写法）、批次编号、特殊 token 清洗、包裹引号剥离、孤立右引号删除、未闭合左引号删除、成对引号保留、撇号不误伤、缺行/多行判失败、千分位与**量级换算**（`$50m→5000万`、`$3bn→30亿`、`3亿` 必须拦下）、回声/跑飞识别、中文源文识别 |
| `test/translate-engine.test.mjs` | 18 | OpenAI 兼容请求形状、`/v1` 自动补全、`apiKey` 头、超时不重试、失败两次后报错、质量守卫触发重试、`fetch` 绑定回归（`Illegal invocation`） |
| `test/translate-service.test.mjs` | 17 | 可见集合切片（20/15/4）、OSINT 按日期排序、缓存优先与先广播、`engine-unreachable`、`timeout` 熔断、整批对半拆分、轮次竞态丢弃、`translation` 不进 `meta` |
| `test/translate-ui.test.mjs` | 8 | 中文取 `headlineZh/textZh/titleZh`、`译`/`原` 标记、截短长度按语言区分、`escHtml()` 转义、`applyTranslations()` 不触发 `reinit()` |

首期 118 项全部仍通过（界面汉化、告警、配置、去重等未受影响）。

## 3. 端到端实测

### 3.1 冷轮（空缓存，35 条）

```text
[translate] 35 translated, 0 cached, 0 failed, 5 requests, 202395 ms (ok)
```

`/api/data` 摘要：

```json
{"status":"ok","items":35,"translated":35,"cached":0,"failed":0,
 "requests":5,"ms":202395,"cache":{"size":75,"hits":0,"misses":35}}
```

- 35 条 = 滚动条前 20 + OSINT 合并排序后 15 + WHO 0（本轮无 WHO 内容）。
- 5 请求 = ⌈35 / 8⌉，与 `TRANSLATION_BATCH_SIZE=8` 一致。
- 202 s 占 15 分钟刷新窗口的 22%，不与下一轮抓取重叠。

### 3.2 热轮（新闻渐进更新）

```text
[translate] 4 translated, 31 cached, 0 failed, 1 requests, 11607 ms (ok)
```

缓存命中率 **88.6%**。真实场景下每 15 分钟只有少数标题变化，稳态开销约 10–20 秒，用户几乎无感。

### 3.3 进度可见性

翻译进行中 `/api/data` 即返回 `status=running` 与计数，不再等整轮结束：

```json
{"status":"running","items":35,"translated":16,"requests":2,"ms":50496}
```

## 4. 界面验证（真实浏览器）

`scripts/screenshots-translated.py` 的断言结果：

```json
{
  "badges": 70,
  "rawBadges": 0,
  "first_ticker": "安得拉邦警方称电锯学校袭击者在交火中受伤",
  "first_ticker_is_zh": true,
  "after_toggle_1": "Andhra Police say chainsaw school attacker injured in firing",
  "toggle_shows_original": true,
  "after_toggle_2": "安得拉邦警方称电锯学校袭击者在交火中受伤",
  "toggle_back_is_zh": true,
  "console_errors": []
}
```

截图：

| 文件 | 内容 |
|---|---|
| `docs/screenshots/dashboard-zh-translated.png` | 中文仪表盘全景：滚动条与 OSINT 面板均为中文，卡片带 `译` 标记 |
| `docs/screenshots/dashboard-zh-toggle-original.png` | 点击首条 `译` 标记后，该条切回英文原文，其余保持中文 |

## 5. 验收标准逐条对照（Plan 第二阶段）

| 验收项 | 结果 | 证据 |
|---|---|---|
| 滚动条标题显示中文 | 通过 | §4 `first_ticker_is_zh=true` |
| OSINT 面板正文显示中文 | 通过 | 截图；`textZh` 写入 15/15 |
| 卡片可切回原文 | 通过 | §4 `toggle_shows_original=true` |
| 英文界面不受影响 | 通过 | `LANG !== 'zh'` 时不取 `*Zh` 字段，服务端 `status=off` 且 `reason=locale-not-zh` |
| 翻译失败回退原文 | 通过 | 质量守卫/超时 → `translationStatus='fallback'`，卡片显示 `原` 标记 |
| 不阻塞抓取与告警 | 通过 | `startTranslation()` 在 `broadcast(update)` 之后 fire-and-forget |
| 译文不污染历史归档 | 通过 | `translation` 置顶层；`_compactForStorage()` 逐字段拷贝，`hot.json` 无该字段 |
| 界面上不出现错位译文 | 通过 | 行号对齐解析 + 缺行/多行判失败 + 整批对半拆分，绝不按顺序硬配 |
| 引擎崩溃不影响主流程 | 通过 | 引擎不可达 → `engine-unreachable`；超时 → 熔断本轮剩余批次 |

## 6. 已知限制

| 限制 | 说明 |
|---|---|
| 长帖只译前 400 字符 | 卡片中文仅显示 96 字（约对应 200 英文字符），400 已有 2 倍余量；`译` 标记可看完整原文 |
| 单语言实例 | 语言仍是进程级 `CRUCIX_LANG`，同一实例不能同时给中英文客户端不同内容 |
| 译文不覆盖归档与简报 | 告警、`/brief`、历史归档继续使用原文（与 `Plan.md` 范围一致） |
| 首次冷启动慢 | 空缓存一轮约 3.4 分钟；新闻更新后为增量，稳态 10–20 秒 |
| 模型需常驻 | `llama-server` 不支持热重载，换模型须重启；重启后 Crucix 无需重启 |

## 7. 复现步骤

```bash
# 1) 翻译引擎（终端常开）
llama-server -m ~/Documents/OLLAMA/tencent/Hy-MT2-7B-GGUF/Hy-MT2-7B-Q4_K_M.gguf \
  --host 127.0.0.1 --port 8082 -c 4096 --jinja -ngl 99 -fa on -t 4 -np 1

# 2) 被测实例
cd crucix
PORT=3118 CRUCIX_LANG=zh TRANSLATION_PROVIDER=openai-compatible \
TRANSLATION_BASE_URL=http://127.0.0.1:8082 \
TRANSLATION_MODEL=$HOME/Documents/OLLAMA/tencent/Hy-MT2-7B-GGUF/Hy-MT2-7B-Q4_K_M.gguf \
node server.mjs

# 3) 自动化测试
node --test test/*.test.mjs

# 4) 界面断言与截图
python3 scripts/screenshots-translated.py 3118 ../docs/screenshots
```

## 8. 本阶段交付文件

| 文件 | 状态 |
|---|---|
| `dashboard/visible.mjs` | 新增 |
| `lib/translate/{prompt,engine,cache,service}.mjs` | 新增 |
| `scripts/screenshots-translated.py` | 新增 |
| `test/translate-{prompt,engine,service,ui}.test.mjs` | 新增（58 项） |
| `dashboard/inject.mjs`、`server.mjs`、`dashboard/public/jarvis.html` | 修改 |
| `crucix.config.mjs`、`.env.example`、`locales/{en,zh}.json` | 修改 |
| `docs/{T6-feasibility,T6-baseline-zh,T6-model-benchmark-zh,INSTALL-zh,DATA-RETENTION-zh,CHANGES}.md` | 新增或更新 |
