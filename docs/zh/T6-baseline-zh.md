# T6 实时内容翻译：数据流与质量基线

- 基线提交：`f95b38c`（tag `v2.0.0-zh.1`）
  - 本文是写翻译代码之前的数据流快照，取值固定在 `zh.1`；其后 `zh.2`–`zh.5` 的变化见 `CHANGES.md` 第 8–13 章及 `T6-model-benchmark-zh.md`
- 采样时间：2026-11-01 22:46（服务运行于 `127.0.0.1:3117`，28/29 源成功）
- 采样命令：`curl -s http://127.0.0.1:3117/api/data > /tmp/api-data.json`
- 目的：在写任何翻译代码之前，把「哪个字段、在哪一行被截短、最终显示多少条」固定下来。

## 1. 数据流

```text
apis/briefing.mjs  fullBriefing()
  └─ sources: RSS（由 inject 直接抓）/ GDELT / Telegram / WHO
        ↓
dashboard/inject.mjs::synthesize(data)                    :597
  ├─ fetchAllNews()                                        :178   → V2.news（50 条上限）
  ├─ tg.urgent / tg.topPosts（isEnglish 过滤 + 200 字截短） :429-434
  ├─ who（120 字截短）                                      :436
  └─ buildNewsFeed(news, gdelt, tgUrgent, tgTop)           :632   → V2.newsFeed（50 条上限）
        ↓
server.mjs::runSweepCycle()
  ├─ memory.addRun(synthesized)                            :251   → 历史归档
  ├─ currentData = synthesized                             :302
  └─ broadcast({type:'update'})                            :305   → 浏览器整包替换
        ↓
dashboard/public/jarvis.html
  ├─ ticker:  D.newsFeed.slice(0, 20)                      :1378
  └─ OSINT :  [...urgent,...topPosts] 排序后 slice(0,15)   :1576-1577
              + D.who.slice(0,4)                            :1576
```

## 2. 字段与截短位置

| 集合 | 构造位置 | 字段 | 服务端截短 | 客户端二次截短 |
|---|---|---|---|---|
| `news` | `fetchAllNews` `inject.mjs:226` | `title` | **100 字**（全文在此丢失） | 不渲染 |
| `newsFeed`（rss） | `buildNewsFeed` `:640` | `headline` | 沿用上面 100 字 | 无（`.tk-head` 无固定高度） |
| `newsFeed`（gdelt） | `:648` | `headline` | **100 字** | 无 |
| `newsFeed`（telegram） | `:658`、`:667` | `headline` | **100 字** | 无 |
| `tg.urgent` / `tg.topPosts` | `:429-434` | `text` | **200 字** | OSINT 卡片 **160 字**（`:1584`） |
| `who` | `:436` | `title` / `summary` | **120 / 150 字** | 无 |

**结论**：`title` / `text` 全文在 `synthesize()` 阶段即被丢弃，之后任何环节都拿不到完整句子。要实现 Plan 的「翻译先于截短」，必须先把全文留在条目上（`headlineFull` / `textFull`），再按语言生成展示值。

## 3. 可见集合（决定翻译量的唯一依据）

| 集合 | 服务端长度 | 实际可见 | 说明 |
|---|---|---|---|
| `newsFeed` | 50（48 RSS + 2 Telegram） | **20** | 逐字滚动条只取前 20 条 |
| `tg.urgent` | 15 | 与 `topPosts` 合并后 **15** | 按 `date` 倒序，再截 15 |
| `tg.topPosts` | 1 | 同上 | — |
| `who` | 0（本轮 WHO 无内容） | **4** | 与 OSINT 合并渲染 |

合计 **约 35 条/轮**（WHO 有内容时 39 条）。若无关裁剪直接翻译 `newsFeed` 全量 50 + `tg` 16 + `who` 10，则达 76 条，**算力约为需要的 2.2 倍**，且多出的条目用户永远看不到。

因此新增 `dashboard/visible.mjs`，把「ticker 前 20 / OSINT 前 15 + WHO 前 4」抽成唯一实现，注入侧与翻译侧共用，避免前后端切片规则漂移。

## 4. 本轮样本（原文）

| # | 类型 | 字符数 | 原文 |
|---|---|---|---|
| 1 | rss | 65 | From Montevideo to Luján: Leo XIV's tour of Uruguay and Argentina |
| 2 | rss | 70 | Argentina confirms Bolsonaro crossed via Iguazú before flying to Miami |
| 3 | rss | 100（截断） | Andhra civic polls: Agents blocked from entering booths, says Jagan; YSRCP cadres intimida… |
| 4 | rss | 77 | Mahadev betting app scam: Key accused Saurabh Chandrakar extradited from Oman |
| 5 | rss | 100（截断） | Safety or 'intimidation'? Launch of police unit with military-style rifles sparks human rig… |
| 6 | telegram | 198 | ⚡🇷🇺 Evacuated residents of the settlement of Alyoshki have been transported to Simferopol… |
| 7 | telegram | 194 | Zelensky says Russia fired 1940 strike drones, over 1580 KABs and 44 missiles at Ukraine… |
| 8 | telegram | 196 | 🇺🇸🇰🇵⚡️ — The U.S. Federal Bureau of Investigation (FBI) has accused North Korean… |

第 3、5 条正是「先截短后翻译」的反例：译文若基于截断文本，会把 `intimida…` 这类残句翻成半句中文。

## 5. 原文保留边界（翻译不得参与）

以下逻辑必须继续使用**原文**，译文只用于显示：

- 去重：`fetchAllNews` 的 `title.substring(0,40)` 键（`inject.mjs:220`）、`buildNewsFeed` 的 `type|source|headline|timestamp` 键；
- 地理标注：`geoTagText(title)`（`:223`、`:645`）；
- 紧急程度与排序：`urgentFlags`、按 `date` 倒序；
- 计数与变化检测：`news.length`（`memory.mjs:219`、`engine.mjs:63`）、`server.mjs:308` 日志；
- 告警与简报：`tg.urgent` 文本进入告警评估。

## 6. 语言分布实测

| 集合 | 拉丁 | 中文 | 西里尔 | 阿拉伯 |
|---|---|---|---|---|
| `newsFeed`（50） | 50 | 0 | 0 | 0 |
| `tg`（16） | 16 | 0 | 0 | 0 |

> 本轮采样恰好全为拉丁字母，但 `isEnglish()`（`inject.mjs:21`）**只过滤西里尔字母**，历史轮次中出现过俄语与中文帖文。因此提示词必须含「源文本已是中文则原样返回」，且不能假设输入一定是英文。

## 7. 对实现的约束

1. 全文必须保留：`headlineFull`（news/gdelt/telegram）、`textFull`（tg）、`titleFull`（who）。
2. 展示截短按语言区分：英文 100 字；中文约 60 字（汉字宽度约为拉丁字母 1.7 倍），否则卡片会被撑长。
3. 翻译对象只取可见集合（35 条），并由 `visible.mjs` 统一计算。
4. 译文写回条目（`headlineZh` / `textZh` / `titleZh`），**不写 `meta`**（`meta` 是引用传递，会污染历史归档）。
5. 所有新增字段均可缺省：缺失时前端回退原文，不报错。
