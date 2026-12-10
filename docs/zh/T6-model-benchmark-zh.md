# 翻译模型选型与实测（T6 决策记录）

- 记录时间：2026-11-02
- 硬件：Apple M1（8 核 CPU / 8 核 GPU）、16 GB 统一内存、macOS
- 引擎：`llama.cpp 0.8.0`（`ggml 0.28.0`，Homebrew）的 `llama-server`；对照组为 `mlx_lm.server` + `Qwen3-4B-Instruct-2507-4bit`
- 结论：**改用本机已有的 `Hy-MT2-7B`（腾讯混元翻译专用模型），弃用通用小模型**

---

## 1. 一句话结论

`Hy-MT2-7B` 在同样的 8 条真实标题上，**专名与语义全部正确**，而通用模型 `Qwen3-4B` 出现 2 处硬伤（把 co-pilot 译成"共乘飞行员"、把 savings 译成"节省空间"）和 3 处专名不准；代价是单批慢约 1.4 倍。按整轮 35 条实测，**冷启动 198 秒、热缓存 16 秒**，远在 15 分钟刷新窗口之内，因此**质量优势可以完全兑现，不必迁就速度**。

---

## 2. 为什么重选：上一轮选型的检索盲区

上一轮评估的结论是「本机没有可直接交付的翻译模型」，依据是三条检索路径：

| 检索路径 | 结果 |
|---|---|
| Hugging Face 本地缓存 `~/.cache/huggingface` | 只有 `Qwen2.5-Coder-7B` |
| LM Studio 模型目录 `~/.lmstudio` | 空 |
| `which ollama` | 未安装 |

这三条漏掉了一个显而易见的目录：`~/Documents/OLLAMA/`。用户的 GGUF 就放在那里：

```text
<YOUR_MODEL_PATH>/Hy-MT2-7B-Q4_K_M.gguf   4.3 GB
```

`~/Documents/OLLAMA` 是手工下载 GGUF 的常见存放位置，与 Ollama 程序本身装没装无关。**"没装 Ollama"不等于"本地没有 GGUF"**，这条推理链是本轮返工的直接原因。教训：盘点本机模型时要按文件类型搜（`find ~ -name "*.gguf"`），而不是按运行时软件搜。

`Hy-MT2-7B` 是腾讯混元的**翻译专用**模型（hunyuan-dense 架构，7.5B 参数），与通用对话模型的路子不同：它不做推理、不做解释，输出就是译文，正好匹配"新闻标题批量汉化"这种窄任务。

---

## 3. 测量方法

三条原则，都是为了结论可复现：

1. **同一批数据**：直接从生产实例 `GET /api/data` 取本轮真实可见集合（`visibleItems()` 前 8 条），不使用构造样本。
2. **同一套提示词**：复用产品代码里的 `buildSystemPrompt()` / `buildUserMessage()`，即上线时的真实 prompt，而不是为测评手写的"宽容版"。
3. **同一台机器、同一时段**：两个引擎串行跑，避免 GPU 争抢；`llama-server` 单槽（`-np 1`），mlx 单线程。

测量脚本即产品代码的 `TranslationEngine`，因此测到的耗时包含真实的重试、清洗、质量守卫开销。

---

## 4. 吞吐实测

### 4.1 逐步调参：为什么必须加 `-ngl 99 -fa on`

按 Homebrew 默认参数直接起服务，生成速度只有 **6.36 tok/s**，8 条约 35 秒。用 `llama-bench` 才发现 GPU 一直没吃满：

| 启动参数 | 生成速度 | 8 条短标题批耗时 |
|---|---|---|
| 默认（未指定 `-ngl`） | 6.36 tok/s | 34.8 s |
| `-ngl 99`（全层卸载到 Metal） | 6.36 tok/s | 34.8 s |
| `-ngl 99 -t 6` | 6.36 tok/s | 34.8 s |
| `-ngl 99 -fa on -t 4 -np 1` | **9.33 tok/s** | **26.4 s** |

`llama-bench` 单测（Metal + Accelerate BLAS、4 线程）：prompt 128 token **123.7 tok/s**，生成 64 token **9.54 tok/s**。M1 只有 8 个 GPU 核（约 2.6 TFLOPS），9–10 tok/s 就是这颗芯片跑 7.5B Q4 的天花板，不是配置问题。

`-fa on`（flash attention）是唯一真正带来提升的开关，约 +47%；`-t 4` 与 `-np 1` 的作用是避免与 GPU 抢线程、避免多槽分 KV。**这三项必须写进文档，否则用户照默认参数启动会以为模型太慢而放弃。**

### 4.2 两种引擎的对照

| 场景 | Hy-MT2-7B | Qwen3-4B（mlx 4bit） |
|---|---|---|
| 8 条短标题（约 660 字符） | 26–28 s | 16.2 s |
| 8 条含 1 篇 2 880 字符长帖（3 402 字符） | 105.0 s | 74.1 s |
| 输出字符数（长帖批） | 1 130 | 1 103 |

长帖批两个引擎都被单篇长文拖住，说明**耗时由输出 token 数决定，与模型"快慢"关系不大**：一篇 2 880 字符的 Telegram 帖译成中文约 900 token，9 tok/s 下就是 100 秒。这直接引出了第 6 节的输入上限改造。

### 4.3 生产整轮（35 条，400 字符输入上限）

| 场景 | 条目 | 请求数 | 耗时 | 失败 |
|---|---|---|---|---|
| 冷启动（空缓存） | 35 | 5 | **198.4 s** | 0 |
| 热缓存（30 命中，仅 5 条新内容） | 35 | 1 | **16.0 s** | 0 |

日志原文：

```text
[translate] 35 translated, 0 cached, 0 failed, 5 requests, 198432 ms (ok)
[translate] 5 translated, 30 cached, 0 failed, 1 requests, 16028 ms (ok)
```

15 分钟刷新窗口 = 900 秒，冷轮 198 秒占 22%，热轮 16 秒可忽略。**结论：速度不再是约束条件。**

---

## 5. 质量实测：同一批 8 条逐条对照

判定标准：专名是否用公认译名、有无语义偏移、有无凭空添加、数字是否保留、引号是否成对。

| # | 原文 | Hy-MT2-7B | Qwen3-4B | 判定 |
|---|---|---|---|---|
| 1 | Andhra Police say school attacker injured in firing | 安得拉邦警方称袭击学校的歹徒在交火中受伤 | 安德拉邦警方称学校袭击者在开火中受伤 | Hy：`Andhra`→安得拉邦（标准译名）；Qwen 少一个"得" |
| 2 | Helicopter operators threaten to suspend Char Dham services over co-pilot rule | 直升机运营商以副驾驶规定为由威胁暂停"四圣地"旅游服务 | 直升机运营商威胁暂停查尔达姆服务，因共乘飞行员规定 | **Qwen 硬伤**：`co-pilot`（副驾驶）译成"共乘飞行员" |
| 3 | Safety or 'intimidation'? … | 安全还是"恐吓"？配备军用步枪的警察部队引发人权担忧 | 安全还是"恐吓"？配备军用步枪的警察单位成立引发人权担忧 | 平 |
| 4 | 'No area exempt': Nothing off limits as Labor hunts for savings ahead of RBA meeting | "无区域可免"：工党在澳储行会议前寻求节省开支，无所不用其极 | "无处可避"：劳工党在央行会议前搜寻节省空间 | **Qwen 硬伤**：`savings`（省钱）译成"节省空间"；`RBA`→"央行"丢掉了"澳" |
| 5 | Trump slams ex-lawyer's $50m deal with pardoned banker's family | 特朗普抨击前律师与获赦银行家家族达成的5000万美元交易 | …达成5000万美元交易 | 平（两者都对，且都触发了数字守卫的量级问题，见 §6.1） |
| 6 | Russia arrests minor after US embassy warns of 'credible threat of a mass casualty event' | 美国大使馆警告存在"大规模伤亡的严重威胁"后，俄罗斯逮捕一名未成年人 | 俄罗斯逮捕一名少年，因美国使馆警告存在"大规模伤亡事件的可信威胁 | **Qwen 引号未闭合**，卡片会渲染出孤立的左引号 |
| 7 | JERUSALEM DAILY: Israel continues siege and arrests in Hebron | 《耶路撒冷日报》：以色列在希伯伦继续实施围困与逮捕行动 | 耶路撒冷日报：以色列继续对希布伦实施封锁并逮捕居民 | Hy：`Hebron`→希伯伦（通用译名）、补了书名号 |
| 8 | ⚡️ Brazil Election Mayhem …（2 880 字符长帖） | ⚡️ 巴西大选乱局：…（全文完整、术语一致） | ⚡️ 巴西大选乱象：…（全文完整） | 平；Hy 对 `militias`/`land grabs` 的处理更贴原文 |

统计：**Hy 5 胜 3 平 0 负**，且 Qwen 的两处硬伤都属于"读起来通顺但意思错了"，这类错误比机翻腔更危险——它不会被读者察觉。

此外，`Hy-MT2-7B` 对早前测过的 `Luján`（阿根廷城市，标准译名"卢汉"）给出了正确译名，而 `Qwen2.5-Coder-7B` 会自信地译成"路易斯安那"（美国州名）。这正是当初在设计里写死"未知专名保留拉丁原文"规则的原因。

---

## 6. 实测顺带修掉的三个真实缺陷

选型过程中发现的三个问题都不在"模型好坏"范畴，而是**产品代码自身的缺陷**，任何一个都会让用户看到明显错误。

### 6.1 数字守卫把 `$50m → 5000万` 判成"数字丢失"

原实现按**数字字符串**比对：源文 `$50m` 提取出 `50`，译文 `5000万美元` 提取出 `5000`，`50 ≠ 5000` → 判定"数字丢失" → 整条丢弃回退原文。同一批里 `£3bn → 30亿`、`800m → 8亿` 全部中招。

这解释了此前日志里反复出现的 `item 7 failed quality guard`：**模型译得完全正确，是我们的守卫把它扔了**，并且还触发了对半拆分重试，把整轮时间拖长数倍。

修复：两侧都按**量值**展开再比。

| 源文 | 译文 | 修复前 | 修复后 |
|---|---|---|---|
| `a $50m deal` | 一笔5000万美元的交易 | ✗ 丢弃 | ✓ 通过 |
| `posts $3bn profit` | 公布30亿美元利润 | ✗ 丢弃 | ✓ 通过 |
| `posts $3bn profit` | 公布3亿美元利润 | ✗ 丢弃 | ✗ 正确拦截（数量级错） |
| `12 killed` | 造成21人死亡 | ✗ 拦截 | ✗ 仍拦截 |

英文侧识别 `k / m / bn / million / billion / thousand`，中文侧识别 `亿 / 千万 / 百万 / 万 / 千`，浮点用相对误差比较。关键是**量级词修饰的数字不再走字符串兜底**——否则 `$3bn → 3亿美元` 会因为"还含有 3"而蒙混过关。

### 6.2 引号既不配对、又会被误删

模型对"以引号短语开头"的标题（`'No area exempt': …`）经常只吐一半引号：

- `无区域可豁免”：…` —— 只有右引号，句中孤立
- `存在"大规模伤亡事件的可信威胁` —— 只有左引号，永不闭合

同时，原有"只在一端有引号就删掉"的规则会**误伤合法的引号对**：`⚡️ 巴西选举"乱局"` 因为行尾是 `”` 而被删掉右引号，左引号随后变成孤儿，一对引号全没了。

修复后的规则：整行被引号包住才剥离；其余交给配对扫描——**孤立的右引号删掉，没有闭合的左引号也删掉，成对的引号原样保留**，并用"前后都是拉丁字母则视为撇号"保住 `O'Brien` 这类保留原文的名字。

### 6.3 单篇长帖拖垮整批

Telegram 长帖 `textFull` 最长实测 **2 880 字符**，翻译它要生成约 900 token，占满 100 秒；同一批里另外 7 条标题只需 10 秒。更糟的是 8 条 × 长帖会逼近 4 096 的上下文上限。

修复：**送翻前只取前 400 字符**（在词边界截断）。卡片中文显示 96 字，约对应 200 个英文字符，400 给了 2 倍余量；被截掉的部分不影响展示，`译` 标记切回原文时看到的仍是完整原文。整轮总输入从 12 904 字符降到约 5 000 字符。

---

## 7. 最终建议配置

```bash
# 1) 启动翻译引擎（保持该终端常开）
llama-server \
  -m <YOUR_MODEL_PATH>/Hy-MT2-7B-Q4_K_M.gguf \
  --host 127.0.0.1 --port 8082 \
  -c 4096 --jinja \
  -ngl 99 -fa on -t 4 -np 1
```

```ini
# 2) crucix/.env
TRANSLATION_PROVIDER=openai-compatible
TRANSLATION_BASE_URL=http://127.0.0.1:8082
TRANSLATION_MODEL=<YOUR_MODEL_PATH>/Hy-MT2-7B-Q4_K_M.gguf
TRANSLATION_TIMEOUT_MS=120000
TRANSLATION_BATCH_SIZE=8
TRANSLATION_CONCURRENCY=1
TRANSLATION_MAX_ITEMS=40
TRANSLATION_BUDGET_MS=480000
```

`TRANSLATION_MODEL` 填 `llama-server` 启动时加载的 GGUF 路径（它的 `/v1/models` 就是返回这个路径）。

参数取舍说明：

| 参数 | 取值 | 理由 |
|---|---|---|
| `batchSize` | 8 | 再大则单批输出逼近 `max_tokens`，且一行错位就整批重试；再小则 prefill 开销占比升高 |
| `concurrency` | 1 | `llama-server` 单槽串行，并发只会排队并触发超时 |
| `timeoutMs` | 120000 | 单批实测最长 105 秒（长帖批），留 15 秒余量 |
| `budgetMs` | 480000 | 冷轮 198 秒，即便引擎劣化 2 倍也不会越过刷新窗口 |

---

## 8. 复现步骤

```bash
# 探活
curl -s http://127.0.0.1:8082/v1/models | head -c 200

# 单批对照（同一批 8 条真实标题，输出每条的 SRC/ZH 与耗时）
node /tmp/cmp.mjs hy      # 指向 :8082
node /tmp/cmp.mjs qwen    # 指向 :8081

# 整轮验证：看日志末行与 /api/data 的 translation 摘要
curl -s http://127.0.0.1:3118/api/data | python3 -c "import json,sys; print(json.load(sys.stdin)['translation'])"
```

期望：`status` 为 `ok`，`failed` 为 0，`requests` 为 5（35 条 ÷ 8），`ms` 在 200 秒上下。

---

## 9. 剩余风险与观察项

| 项 | 说明 | 应对 |
|---|---|---|
| 稳态热轮 | 新闻更新是渐进的，实测 35 条里只有 5 条是新内容，热轮 16 秒 | 已由持久缓存覆盖，无需额外优化 |
| 引擎被 `kill` 后残留进程 | `llama-server` 不支持热重载，换模型必须重启 | 启动横幅与 `preflight()` 会报 `engine-unreachable`，不阻塞抓取 |
| 长帖只译前 400 字符 | 极端情况下译文覆盖不到用户滚到的位置 | 卡片只显示 96 字，且可一键切原文 |
| 其他机型 | 本报告数据全部来自 M1 / 16 GB | M 系列 Pro/Max 会更快；Intel Mac 需改用 CPU 参数（`-t 8`、去掉 `-ngl`） |
| 专名兜底规则 | 提示词要求"无公认译名保留拉丁原文"，但 `Hy-MT2-7B` 常自行音译 | 实测音译质量可接受（如 `Saurabh Chandrakar → 索拉布·钱德拉卡尔`），暂不放宽 |
