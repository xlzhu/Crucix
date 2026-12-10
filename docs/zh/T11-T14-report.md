# T11–T14 第三阶段验收报告（上证指数与恒生指数）

- 验收时间：2026-11-02 20:30–21:10（本地，UTC+8）
- 验收环境：macOS 27.0.1（arm64 / Apple M1 / 16 GB）、Node.js v22.22.2
- 数据源：Yahoo Finance chart API（`query1.finance.yahoo.com`，无密钥）
- 被测实例：`CRUCIX_LANG=zh` :3119、`CRUCIX_LANG=en` :3120（翻译关闭，与 :3118 并行互不影响）

## 1. 结论摘要

| 任务 | 结果 |
|---|---|
| T11 报价基线 | **通过**：`000001.SS`、`^HSI` 均 HTTP 200；价格、前收盘、币种、报价时间可用 |
| T12 采集与合成 | **通过**：`SYMBOLS` 15 → 17，`indexes` 4 → 6；真实抓取 17/17 成功 |
| T13 卡片与状态 | **通过**：中文「上证指数 / 恒生指数」、英文「SSE Composite / Hang Seng」；两点位均无 `$`；显示报价时间；陈旧报价标「旧数据」 |
| T14 回归与交付 | **通过**：全量 **182 项 / 181 通过 / 1 跳过 / 0 失败**；桌面中英文与 390 px 窄屏零溢出 |

## 2. T11 报价基线（真实接口）

请求 `range=5d&interval=1d`，2026-11-02 20:35（本地）实测：

| symbol | 名称 | 币种 | 交易所 | 最新价 | 前收盘 | 涨跌额 | 涨跌幅 | regularMarketTime |
|---|---|---|---|---|---|---|---|---|
| `000001.SS` | SSE Composite Index | CNY | SHH | 3638.03 | 3648.30 | −10.27 | −0.28% | 2026-11-02T07:00:14Z |
| `^HSI` | HANG SENG INDEX | HKD | HKG | 23393.32 | 23211.81 | +181.51 | +0.78% | 2026-11-02T08:08:38Z |

关键发现：

1. **涨跌计算正确**。`chartPreviousClose` 可用，`fetchQuote()` 现有公式对两个代码均给出与接口一致的涨跌额与涨跌幅。
2. **`marketState` 返回 `undefined`**。chart 接口的 `meta` 对 SHH / HKG 不提供该字段（美股同样不提供），因此**不能**用 `marketState` 判断休市或延迟。
3. **`regularMarketTime` 可用**，两指数分别对应北京时间 15:00、16:08 的收盘价。时效判断改为基于该时间戳。

## 3. T12 采集与合成

改动：

| 文件 | 改动 |
|---|---|
| `apis/sources/yfinance.mjs` | `SYMBOLS` 增加 `'000001.SS': 'SSE Composite'`、`'^HSI': 'Hang Seng'`；`indexes` 分组追加两个代码；`fetchQuote()` 返回 `quoteTime` |
| `dashboard/inject.mjs` | `markets.indexes` 透传 `currency`、`marketState`、`quoteTime` |

真实抓取（`collect()`）结果：

```
summary: {"totalSymbols":17,"ok":17,"failed":0}
^GSPC      S&P 500          7580.07   -0.57%  USD  qt=2026-10-30T20:47:43Z
^IXIC      Nasdaq Composite 25437     -2%     USD  qt=2026-10-30T21:15:59Z
^DJI       Dow Jones        51770.31  -0.85%  USD  qt=2026-10-30T20:47:53Z
^RUT       Russell 2000     2811.84   +1.29%  USD  qt=2026-10-30T20:30:05Z
000001.SS  SSE Composite    3638.03   -0.28%  CNY  qt=2026-11-02T07:00:14Z
^HSI       Hang Seng        23393.32  +0.78%  HKD  qt=2026-11-02T08:08:38Z
```

**顺带修复的采集层缺陷**：`fetchQuote()` 在 `chart.result` 为空时原本返回 `null`，`collect()` 只能把它记到 `quotes['unknown']`，导致失败标的丢失 symbol、界面无法指出是哪一项失败。现改为返回 `{ symbol, name, error: 'no result' }`；无有效价格时返回 `error: 'no price'`，避免 `NaN` 上屏。

## 4. T13 卡片与状态

原实现用 `q.symbol.startsWith('^')` 判断是否为指数——`000001.SS` 不以 `^` 开头，会被加上 `$`。现改为**由分组决定单位**：

| `kind` | 来源 | 单位 |
|---|---|---|
| `index` | `markets.indexes` | 无货币符号，千分位 + 最多 2 位小数 |
| `crypto` | `markets.crypto` | `$` + `toLocaleString()` |
| `rate` | `markets.rates` | `$`（保持原行为） |

名称本地化通过 `metrics.sseComposite` / `metrics.hangSeng` 词条完成：

- 中文：上证指数 / 恒生指数
- 英文：SSE Composite / Hang Seng

报价时间与陈旧标记：

- 当日报价显示 `· HH:MM`；非当日显示 `· MM-DD`。
- 距报价时间超过 26 小时标「旧数据」（英文 `STALE`），覆盖隔夜、周末与休市。
- 卡片 `title` 含完整信息：`报价 2026-11-02 15:00 · CNY`。

## 5. 自动化测试

```
$ node --test test/*.test.mjs
# tests 182  # pass 181  # fail 0  # skipped 1
```

第三阶段新增 `test/market-indexes.test.mjs` 6 项：

| 用例 | 覆盖 |
|---|---|
| collect() puts SSE Composite and Hang Seng in the indexes group | 17 个标的、6 个指数顺序、价格/涨跌/币种/报价时间 |
| the four original indexes and other groups are unchanged | 原有 4 指数与 rates/commodities/crypto/volatility 分组无回归 |
| a single failing index does not remove the rest of the group | 单项失败隔离，失败项保留 symbol |
| a quote without a usable price reports an error instead of NaN | 缺价格返回 `no price` |
| the market card formats by group, never by a ^ prefix | 界面源码断言：无 `startsWith('^')`，显式传入 kind |
| both locales define the new market strings | 中英文词条齐备且非空 |

## 6. 界面验证（真实浏览器）

脚本：`scripts/screenshots-market.py <port> <outdir> <lang>`

| 检查 | zh（:3119） | en（:3120） |
|---|---|---|
| 上证/恒生卡片存在 | ✅ | ✅ |
| 点位无 `$` 前缀 | ✅ | ✅ |
| 显示报价时间（`·`） | ✅ 15:00 / 16:08 | ✅ 15:00 / 16:08 |
| 陈旧指数标「旧数据」/`STALE` | ✅ | ✅ |
| 加密卡片仍带 `$` | ✅ | ✅ |
| console 错误 | 0 | 0 |

窄屏（390 × 844）：

```json
{ "panelOverflow": 0, "docOverflow": 0, "offenders": [] }
```

证据截图：

- `docs/screenshots/dashboard-zh-indexes.png`
- `docs/screenshots/dashboard-en-indexes.png`
- `docs/screenshots/dashboard-zh-indexes-mobile.png`

## 7. 验收标准逐条对照（Plan 第三阶段）

| 验收项 | 结果 |
|---|---|
| 两项指数出现在指数区，点位/涨跌额/涨跌幅与接口一致，无 `$` | **通过**。数值与 §2 接口返回逐项一致 |
| 中英文名称、点位单位、报价时间、延迟或休市提示清楚 | **通过**。名称随语言切换；时间与「旧数据 / STALE」可见 |
| 单项失败、休市或数据陈旧时状态明确，其它指数继续显示 | **通过**。失败项保留 symbol 且不渲染；陈旧项标时间与「旧数据」；其余指数不受影响 |
| 采集、合成、显示路径有针对性测试 | **通过**。6 项自动化 + 中英文桌面/窄屏浏览器断言 |
| 记录真实接口结果、时效限制与未测试项 | **通过**。见 §2、§8 |

## 8. 已知限制

1. **无法区分「休市」与「延迟」**：Yahoo chart 接口不返回 `marketState`，只能依据报价时间判断时效。界面用「报价时间 + 超过 26 小时标旧数据」，不宣称实时。
2. **免费接口可能限流或延迟**：`collect()` 对单项失败做了隔离，失败项不显示虚构数字；失败原因记录在 `summary.failed` 与日志。
3. **周末/隔夜出现「旧数据」属预期**：美股在亚洲白天显示上一交易日收盘价并标「旧数据」，这是事实陈述，不是故障。
4. **未做跨交易日长期观察**：本次验收只覆盖单一交易日的两轮抓取，未连续观察 15 分钟自动刷新跨日行为。
5. **A 股/港股节假日**：接口在节假日返回最后交易日收盘价，同样进入「旧数据」分支；未单独核对节假日日历。

## 9. 复现步骤

```bash
cd crucix

# 1) 中文实例（翻译关闭，聚焦市场面板）
PORT=3119 CRUCIX_LANG=zh TRANSLATION_PROVIDER=off node server.mjs

# 2) 英文实例
PORT=3120 CRUCIX_LANG=en TRANSLATION_PROVIDER=off node server.mjs

# 3) 采集层真实接口核对
node --input-type=module -e "
import { collect } from './apis/sources/yfinance.mjs';
const d = await collect();
console.log(d.summary, d.indexes.map(q => [q.symbol, q.price, q.changePct, q.currency, q.quoteTime]));
"

# 4) 自动化测试
node --test test/*.test.mjs

# 5) 界面断言与截图（需 python3 + playwright）
python3 scripts/screenshots-market.py 3119 ../docs/screenshots zh
python3 scripts/screenshots-market.py 3120 ../docs/screenshots en
```

## 10. 本阶段交付文件

| 类型 | 文件 |
|---|---|
| 采集 | `apis/sources/yfinance.mjs` |
| 合成 | `dashboard/inject.mjs` |
| 界面 | `dashboard/public/jarvis.html` |
| 词条 | `locales/zh.json`、`locales/en.json` |
| 测试 | `test/market-indexes.test.mjs` |
| 验证脚本 | `scripts/screenshots-market.py` |
| 报告 | `docs/T11-T14-report.md`、`docs/CHANGES.md` 第 9 章 |
| 截图 | `docs/screenshots/dashboard-{zh,en}-indexes.png`、`dashboard-zh-indexes-mobile.png` |
