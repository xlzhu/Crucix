# 第二阶段（实时新闻与 OSINT 卡片翻译）可行性评估

- 评估对象：`docs/Plan.md`「第二阶段：实时新闻与 OSINT 卡片翻译」、`docs/Task.md`「第二阶段任务 T6–T10」
- 评估时间：2026-11-01
- 代码基线：`f95b38c`（tag `v2.0.0-zh.1`）
  - 评估结论针对该基线；实施后的实测见 `T6-model-benchmark-zh.md` 与 `CHANGES.md` 第 8、10 章，当前版本为 `v2.0.0-zh.5`（`fc18659`）
- 评估方式：读代码确认插入点 + 实机测量数据规模 + 实机跑通本机翻译引擎并抽检质量
- 结论：**方案整体可行，但有 1 项阻塞、3 项必须修订**（详见 §5）

---

## 1. 结论摘要

| 维度 | 结论 | 依据 |
|---|---|---|
| 翻译插入点 | 可行 | 服务端 `synthesize()` 之后、`broadcast(update)` 之后追加异步任务即可，不阻塞抓取 |
| 「先翻译后截短」 | 可行但需改数据形状 | 现有 6 处服务端/客户端截短会把句子切断，全文必须先保留（§2.2） |
| 待翻译量 | 可控 | 实测每轮可见条目约 **35 条**（§2.3） |
| 译文增量推送 | 可行，需 2 处修正 | 需新增 `translations` 事件 + 轮次校验；`meta` 不能承载译文状态（§2.4、§2.5） |
| 缓存与归档隔离 | 可行 | `_compactForStorage()` 逐字段拷贝，天然隔离；前提是译文不进 `meta` |
| 本机翻译引擎 | **可用，但现有模型不合格** | 用已缓存 Coder 模型实测：26.1 s/8 条，`Luján→路易斯安那`、`Agents→代理` 等错误（§3） |
| 「英文界面显示原文」 | 单语言进程内可行 | 服务端按 `CRUCIX_LANG` 一次性决定；多语言同服不成立（§2.6） |
| 验收可自动化程度 | 中 | 失败/超时/缓存/竞态可 mock 测；译文质量必须人工抽检 |

**阻塞项（必须先决）**：本机没有可直接用于交付的通用翻译模型（LM Studio 无模型、Ollama 未安装、缓存里只有 Coder 7B）。需要先确认下载哪个模型（2.28 / 4.30 / 4.62 GB 三选一），否则只能交付「未配置引擎时显示原文」的空壳。

---

## 2. 代码事实核查

### 2.1 数据流与插入点

```text
runSweepCycle()                       server.mjs:231
 ├─ fullBriefing()                     → runs/latest.json
 ├─ synthesize(rawData)                inject.mjs:597  ← newsFeed/tg/who 在这里成形
 ├─ memory.addRun(synthesized)         server.mjs:251  ← 历史归档在此落盘（译文须在此之后写入）
 ├─ LLM ideas / 告警
 ├─ currentData = synthesized          server.mjs:302
 └─ broadcast({type:'update'})          server.mjs:305  ← 先发原文
```

译文任务应挂在 `broadcast` 之后：`translateVisible(currentData, roundId)`，内部自行超时、限并发，完成后 `broadcast({type:'translations', roundId, items})`。**不需要改抓取链路**，也不需要等翻译。

### 2.2 截短位置（「翻译先于截短」的实际障碍）

| 位置 | 代码 | 现状 |
|---|---|---|
| RSS 标题 | `inject.mjs:226` `title: item.title.substring(0, 100)` | 全文在此丢失 |
| Telegram 文本 | `inject.mjs:430`、`433` `p.text?.substring(0, 200)` | 全文在此丢失 |
| WHO 标题 | `inject.mjs:436` `w.title?.substring(0, 120)` | 全文在此丢失 |
| GDELT 标题 | `inject.mjs:648` `a.title.substring(0, 100)` | 全文在此丢失 |
| 合并信息流 | `inject.mjs:658`、`667` `text.substring(0, 100)` | 二次截短 |
| 客户端 OSINT | `jarvis.html:1584` `(p.text||'').substring(0,160)` | 展示截短 |

结论：**必须新增独立字段承载全文**（如 `headlineFull` / `textFull`），翻译后再按语言生成展示字段。注意中文与英文的等宽字符密度不同：100 个英文字符约等于 55–65 个汉字，展示截短长度需按语言区分，否则中文卡片会明显变长、挤压逐字滚动布局（`.tk-head` 无固定高度，见 `jarvis.html:245`）。

### 2.3 待翻译条目量（实测）

`curl /api/data`（2026-11-01 22:46，28/29 源）：

| 集合 | 长度 | 实际显示 |
|---|---|---|
| `newsFeed` | 50（48 RSS + 2 Telegram） | 滚动条取前 **20**（`jarvis.html:1378`） |
| `tg.urgent` | 15 | 与 `topPosts` 合并排序后取前 **15**（`jarvis.html:1576-1577`） |
| `tg.topPosts` | 1 | 同上 |
| `who` | 0（本轮无内容） | 取前 **4** |

可见集合 ≈ **35 条/轮**，平均每条 100–200 字符。若不做「按可见集合裁剪」，直接翻 `newsFeed` 全部 50 + `tg` 全部 16 + `who` 10 ≈ 76 条，算力翻倍且用户看不到。**建议抽 `dashboard/visible.mjs`**，让注入与翻译共用同一套切片规则，避免服务端与前端逻辑漂移。

### 2.4 增量推送的两个坑

1. 客户端收到 `update` 时直接 `D = msg.data`（`jarvis.html:1684-1686`），整包替换；后续 `translations` 事件若只改浏览器内存，下一轮 `update` 会抹掉——所以译文必须写回服务端 `currentData`，`/api/data` 也才能对后加入的客户端返回译文。
2. `reinit()` 会重绘顶栏/左栏/下栏/右栏并 `plotMarkers()`（`jarvis.html:1669-1672`），译文到达会让滚动条从头开始、地图重新打点。建议译文事件只重绘两个面板，不要走 `reinit()`。

轮次竞态：以 `meta.timestamp`（每轮唯一）作为 `roundId`，客户端丢弃 `roundId !== 当前` 的译文包即可；服务端广播前也校验一次。

### 2.5 归档隔离：一处必须避开的写法

`memory._compactForStorage()`（`lib/delta/memory.mjs`）逐字段取标量并新构造对象，被拷贝的字符串是值传递，**因此译文写在条目上不会进历史归档 —— 前提是译文在 `addRun()` 之后写入**。但它的 `meta: data.meta` 是**引用传递**，若把 `translationProgress` 之类塞进 `meta`，下一次 `_saveHot()` 就会把状态写进 `hot.json` 与 `cold/*.json`，违反 Plan 第 5 条。译文状态应放**顶层 `translation` 字段**，不进 `meta`。

### 2.6 「中文显译文、英文显原文」的边界

语言由服务端进程级 `CRUCIX_LANG` 决定（`lib/i18n.mjs`），`/api/data` 是全局单份数据。因此：

- 单实例单语言运行：成立，按 `getLanguage() === 'zh'` 决定是否翻译、前端按 locale 取字段。
- 同一实例同时服务中英文客户端：**不成立**，需要在请求侧带语言（`/api/data?lang=zh`）。当前产品形态用不到，但必须写进文档，避免后续误判。

另需注意：现有 `isEnglish()`（`inject.mjs:21`）只过滤西里尔字母。实测 50 条信息流中 13 条含非 ASCII，16 条 Telegram 中 11 条含非 ASCII——面板本来就不是纯英文。Plan 说「`isEnglish()` 暂不改变」可以照办，但提示词必须处理「源文本已是中文则原样返回」，否则模型会把中文再"翻译"一遍。

### 2.7 缓存落点

`runs/` 已被 `.gitignore` 忽略，`npm run clean` 会整目录清理。译文缓存建议放 `runs/cache/translations.json`，并在 `DATA-RETENTION-zh.md` 补一行「清空 `runs/` 会同时丢弃译文缓存，下轮重新翻译」。缓存键建议 `sha1(provider|model|promptVersion|normalizedText)`，避免改提示词后命中旧译文。

---

## 3. 本机引擎实测

### 3.1 环境

| 项 | 值 |
|---|---|
| 系统 | macOS 27.0.1（26A434） |
| 硬件 | Apple M1 / 16 GB / 8 核 |
| 可用运行时 | `mlx_lm.server`（miniconda base，OpenAI 兼容 `/v1/chat/completions`） |
| LM Studio | 0.4.26 已安装，`lms` CLI 可用，**模型目录为空**（0 B），本地服务默认关闭 |
| Ollama | 未安装；`brew info ollama` = 0.40.13（bottled，依赖 `mlx-c`） |
| 网络 | `registry.ollama.ai` 与 `huggingface.co` 均 HTTP 200（约 0.9 s） |
| 已缓存模型 | `mlx-community/Qwen2.5-Coder-7B-Instruct-4bit`，4.0 GB（完整） |

### 3.2 Coder 模型实测（作为下限样本）

输入：`/api/data` 中 8 条真实标题（含人名、地名、数字、引语）。单批请求，`temperature` 0.2/0.1，`max_tokens` 900。

| 指标 | 结果 |
|---|---|
| 延迟 | **26.1 s**（188 完成 token，约 **7.2 token/s**） |
| 覆盖 | 8/8 条有输出 |
| 特殊 token | 输出尾部夹带 `<|im_end|>`，必须清洗 |

质量问题（两版提示词均复现）：

| 原文 | 译文 | 问题 |
|---|---|---|
| From Montevideo to **Luján** | 从蒙得维乌到**路易斯安那** | 地名幻觉（应为「卢汉」） |
| **Agents** blocked from entering booths | **代理**被阻止进入投票站 | 词义错误（应为「执法人员」） |
| **Labor** hunts for savings | **工党和劳动党**为 RBA 会议前搜寻节省 | 政党名误译 + 句法崩坏 |
| **Mahadev** betting app scam | 摩德万/希瓦布…（两次不同） | 专名不稳定，同一模型两次输出不一致 |
| 第 8 条 festive start | 节日前夕抗议开始 | 语义丢失 |

**判定：Coder 模型不能作为交付默认引擎。** 它只能用来验证管线，不能用于验收质量。

### 3.3 候选模型（可用于交付）

| 模型 | 体积 | 预期吞吐（M1 16 GB，4bit） | 说明 |
|---|---|---|---|
| `mlx-community/Qwen3-4B-Instruct-2507-4bit` | **2.28 GB** | 约 15–22 token/s | 推荐默认：中文表达明显优于 Coder，40 条约 60–90 s |
| `mlx-community/Qwen2.5-7B-Instruct-4bit` | 4.30 GB | 约 8–10 token/s | 质量更稳，40 条约 150–200 s |
| `mlx-community/Qwen3-8B-4bit-DWQ` | 4.62 GB | 约 7–9 token/s | 质量最好，接近 15 分钟刷新窗口上限 |

> 吞吐为按 3.2 实测线性外推的估算值，**不是实测**；选定模型后需实测填表。
> 上述模型对本机 16 GB 内存安全（4bit 权重 + KV cache < 8 GB），但每轮翻译期间 CPU/GPU 满载 1–3 分钟，风扇与耗电会明显上升——这是「本机模型」的固有代价，需在文档中如实告知。

---

## 4. 逐条对照 Plan 验收标准

| Plan 验收项 | 可达成性 | 备注 |
|---|---|---|
| 两面板显示中文译文，可查看原文与来源链接 | 可达成 | 需新增「译」标识与原文切换；卡片点击已绑定打开链接（`jarvis.html` `data-url`），原文按钮要 `stopPropagation` |
| 英文界面保持原文 | 可达成 | 仅单语言实例成立（§2.6） |
| 未配置/超时/失败回退原文并有可识别状态 | 可达成 | 服务端保留 `status`，前端按状态显示「原文」角标 |
| 跨轮次命中缓存 | 可达成 | 缓存键含提示词/模型版本 |
| 日志含请求量、命中、延迟、失败数 | 可达成 | 复用现有 `console` 风格，写入每轮摘要行 |
| 抓取与刷新不等待翻译 | 可达成 | 挂在 `broadcast` 之后，独立超时 |
| 译文到达后自动更新，旧轮次不覆盖 | 可达成（需 `roundId`） | §2.4 |
| 抽样核对数字/专名/否定/不确定措辞 | 可达成（人工） | 可加自动守卫：数字与货币符号集合必须一致，不一致则回退原文 |
| 桌面与手机卡片无溢出 | 需实测 | 中文密度不同，截短长度要按语言给；移动端「原文」入口不能依赖 hover |
| 报告含资源占用、质量样本、缓存位置 | 可达成 | 需实测填数 |

---

## 5. 必须修订的三处（Plan 原文与代码事实不符）

1. **「翻译应发生在界面截短之前」缺前提**：全文在 `inject.mjs` 构造阶段就被 `substring` 丢弃，不先改数据形状就无法满足。需增加「保留全文字段」的前置任务（原 T6 未列）。
2. **「优先评估 macOS 本机模型」需要给出结论与下载授权**：评估已完成（§3），结论是必须换模型；Plan 未预估模型体积与每轮 1–3 分钟满载成本。
3. **「现有 `isEnglish()` 筛选暂不改变」需补一句**：该函数只过滤西里尔字母，面板本就混有俄/阿/中文，提示词必须包含「已是中文则原样返回」，否则会二次翻译。

---

## 6. 修订后的任务拆分

| ID | 任务 | 相对原计划的改动 | 主要产出 |
|---|---|---|---|
| T6 | 数据与质量基线 | 新增「全文字段改造」子项 | `docs/T6-baseline-zh.md`：字段流、截短点、可见集合、35 条样本对照表 |
| T6b | **（新增）全文字段与可见集合抽取** | 原计划没有 | `dashboard/visible.mjs`；`headlineFull`/`textFull`；注入侧改为按语言生成展示字段 |
| T7 | 翻译引擎与队列 | 明确默认 provider 与模型 | `lib/translate/{index,queue,prompt,normalize}.mjs`；`TRANSLATION_*` 配置；特殊 token 清洗、行号对齐校验 |
| T8 | 缓存与接线 | 增加 `roundId` 竞态守卫与顶层 `translation` 字段 | `lib/translate/cache.mjs`；`server.mjs` 挂载异步任务；`translations` SSE 事件 |
| T9 | 双语卡片界面 | 增加移动端「原文」入口 | `jarvis.html` 卡片、角标、原文切换、按语言截短 |
| T10 | 验证与交付 | 增加自动质量守卫 | 约 30 项新测试；`docs/T10-report.md`；安装/清理文档补节 |

工作量估计：T6+T6b 半天，T7 一天，T8 一天，T9 一天，T10 一天，合计 **4–5 人日**；测试从 118 项增至约 150 项。

---

## 7. 风险清单

| 风险 | 影响 | 对策 |
|---|---|---|
| 译文质量不达新闻可读标准 | 高 | 选定 4B/7B 后先做 30 条盲评，未达标改 7B/8B；仍不达标则只翻 OSINT（短句）不翻标题 |
| 每轮满载 1–3 分钟 | 中 | 默认 `TRANSLATION_PROVIDER=off`；仅在 zh 且显式开启时运行；队列并发 2、单批 8 |
| 中文卡片撑破滚动布局 | 中 | 按语言给截短长度；桌面/手机各截一张图验收 |
| 服务端与前端切片逻辑漂移 | 中 | 抽 `visible.mjs` 单一实现 |
| 模型下载 2.3–4.6 GB | 中 | 先决，需用户确认 |
| `<|im_end|>` 等脏输出 | 低 | 统一清洗 + 行数校验，失败回退原文 |
| 译文写入历史归档 | 低 | 译文不进 `meta`，且只在 `addRun` 之后写 |

---

## 8. 待决事项

1. 引擎与模型：`mlx_lm.server` + Qwen3-4B（2.28 GB，最快）／Qwen2.5-7B（4.30 GB，更稳）／Qwen3-8B（4.62 GB，最准）／装 Ollama ／在线 API。
2. 首轮范围：T6–T10 全量，还是先做 T6+T6b+T7+T8（服务端译好、`/api/data` 可见）再接界面。
3. 可接受的质量下限：是否接受「专名无通行译名时保留原文拉丁写法」这一策略（可显著降低幻觉，但中文可读性下降）。

---

## 9. 修订记录

### 9.1 2026-11-02：阻塞项已解除，引擎改用本机 Hy-MT2-7B

本节修正上文中的两处判断，正文保留原样以存档评估当时的依据。

| 上文位置 | 原文结论 | 现状 |
|---|---|---|
| §1「阻塞项」 | 本机没有可直接交付的翻译模型，需先下载（2.28 / 4.30 / 4.62 GB 三选一） | **不成立**。本机 `~/Documents/OLLAMA/tencent/Hy-MT2-7B-GGUF/` 下已有 `Hy-MT2-7B-Q4_K_M.gguf`（4.3 GB），上一轮盘点只查了 Hugging Face 缓存与 LM Studio，漏掉了手工 GGUF 目录 |
| §1「本机翻译引擎」 | 「可用，但现有模型不合格」 | 只对**通用小模型**成立。翻译专用模型实测：8 条真实标题 0 错误，整轮 35 条 202 秒、0 失败 |

§8「待决事项」的三项此时均已定：

1. **引擎与模型** → `llama-server` + `Hy-MT2-7B-Q4_K_M`（:8082）。备选 mlx-lm + Qwen3-4B 保留，仅在跑不动 7B 时使用。
2. **首轮范围** → T6–T10 全量，已完成并通过验收（见 `T10-test-report.md`）。
3. **质量下限** → 保留「专名无通行译名时保留原文拉丁写法」策略。实测 Hy-MT2-7B 自行音译的质量可接受（`Saurabh Chandrakar → 索拉布·钱德拉卡尔`、`Luján → 卢汉`），该规则仍作为通用模型的兜底。

实测细节、同批质量对照与调参过程见 **`docs/T6-model-benchmark-zh.md`**。
