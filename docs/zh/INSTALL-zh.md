# Crucix 本机部署与使用说明（macOS）

适用于 macOS 上的单机运行。默认**只监听本机回环地址**，界面语言默认**简体中文**。

---

## 1. 前置条件

| 组件 | 要求 | 检查命令 |
|---|---|---|
| macOS | 13 或更高（本次验证：macOS 27.0.1，arm64） | `sw_vers` |
| Node.js | ≥ 22 | `node -v` |
| npm | ≥ 10 | `npm -v` |
| git | 任意较新版本（**仅方式 B 需要**） | `git --version` |

若版本不满足，推荐用 [nvm](https://github.com/nvm-sh/nvm) 安装：

```bash
nvm install 22 && nvm use 22
```

## 2. 获取软件

> ⚠️ **上游仓库 `calesthio/Crucix` 是英文原版，不包含汉化。** 直接克隆上游、或用 `git pull` 更新，得到的都是原版；
> `git pull` 还会覆盖本地的汉化改动。汉化版只能通过本节给出的两种交付物获取。

交付物位于与本文档同级的 `docs/delivery/` 目录。目标版本：提交 `ebfda3b`（tag `v2.0.0-zh.10`，见交付工作副本 `crucix/`），基线为上游 `3db7068`。

| 文件 | 大小 | 内容 |
|---|---|---|
| `crucix-zh-ebfda3b.tar.gz` | 2.5 MB | 完整源码快照（158 个文件），不含 `node_modules`、`.env`、`runs/` |
| `crucix-zh-3db7068-to-ebfda3b.patch` | 725 KB | 相对上游 `3db7068` 的完整补丁 |
| `crucix-test-ebfda3b.log` | 40 KB | 干净解包副本复跑全量 458 项测试的日志 |

同目录还留着 `zh.1`（`f95b38c`）、`zh.5`（`fc18659`）、`zh.6`（`70a119b`）、`zh.7`（`bdc6a0e`）、`zh.8`（`71172fb`）与 `zh.9`（`8b989b5`）的包与补丁，仅用于复核历史版本（见 `CHANGES.md` 的版本链），新装请用上表文件。

> 注意：`zh.1`–`zh.8` 的历史归档前缀是带版本目录的 `crucix-zh-<提交>/`，自 `zh.9` 起的归档改用固定目录 `crucix/`。复核历史包时请按各自的顶层目录 `cd`，不要套用下文的 `crucix/`。

校验值（SHA256）：

```text
fb6b673f0315606942cf7360878d2f5f377e605cb226af4eabb7ad62f9b0a74c  crucix-zh-ebfda3b.tar.gz
d8ebd6c09423eff94dd90a8c8ccd818936f9f57e582bfd3bd99b48957eff66ab  crucix-zh-3db7068-to-ebfda3b.patch
```

任选一种。

> **归档目录规则（两种方式一致）**：源码快照的归档前缀固定为 `crucix/`，解包后目录名就是 `crucix`，**与压缩包文件名里的提交号无关**。版本信息只体现在文件名上，不进目录名。后续步骤（`npm ci`、`npm start`、systemd 的 `WorkingDirectory`）一律按 `crucix/` 书写。

### 方式 A：源码快照（无需 Git，推荐）

```bash
tar -xzf crucix-zh-ebfda3b.tar.gz     # 解出的目录是 crucix/
cd crucix
npm ci                 # 按锁文件精确安装
cp .env.example .env   # 无密钥也可运行
```

解包后不确定目录名时，先看一眼顶层内容，避免照抄命令失败：

```bash
tar -tzf crucix-zh-ebfda3b.tar.gz | head -1   # 期望输出：crucix/
ls -d crucix && test -f crucix/package.json && echo "目录结构正确"
```

### 方式 B：在上游基线上打补丁（需要 Git）

```bash
git clone https://github.com/calesthio/Crucix.git crucix
cd crucix
git checkout 3db7068                                          # 汉化所基于的上游提交
git apply --check <交付目录>/crucix-zh-3db7068-to-ebfda3b.patch  # 先干跑校验，应无输出
git apply <交付目录>/crucix-zh-3db7068-to-ebfda3b.patch
npm ci
cp .env.example .env
```

校验补丁结果与交付版本完全一致（可选）：

```bash
git add -A && git write-tree
# 期望：829542cfdcfd3a4cd0a0468ebc26d40a4f650c83
```

> 方式 A 的快照不含 `.git`，`git rev-parse` 在那里不可用；提交号 `ebfda3b` 只用于标识交付版本。
> 方式 B 得到的是**工作树**，HEAD 仍停在 `3db7068`，上面的 `git write-tree` 就是用来确认"打补丁后的内容与交付版本完全一致"。
> 上游后续若发布新版本，补丁需按新基线重新生成，不要在有本地改动的仓库里直接 `git pull`。

> `npm ci` 会先删除 `node_modules` 再按 `package-lock.json` 安装，结果可复现；不要在正式环境用 `npm install` 替代。

> `.env` 中**同名配置项以第一次出现为准**，后续重复行会被忽略。修改端口或语言时请直接编辑原有行，不要在文件末尾追加。

检查端口是否被占用（默认 3117）：

```bash
lsof -nP -iTCP:3117 -sTCP:LISTEN   # 无输出表示空闲
```

## 3. 启动与停止

```bash
npm start        # 等同 node server.mjs
```

启动成功后终端会打印监听地址、语言、刷新间隔等信息，并自动打开浏览器。
打开 <http://localhost:3117> 即可。**首次启动需要等待一轮全量抓取（约 30–60 秒）**，期间显示加载页，抓取完成后自动进入仪表盘。

停止：

- 前台运行：在终端按 `Ctrl+C`
- 后台运行：`kill $(lsof -ti:3117)`

## 4. 语言切换

界面语言由 `.env` 中的 `CRUCIX_LANG` 决定：

```ini
CRUCIX_LANG=zh   # 简体中文（默认）
CRUCIX_LANG=en   # English
CRUCIX_LANG=fr   # Français
```

规则：

- 优先级：`CRUCIX_LANG` > 系统 `LANGUAGE` > 系统 `LANG` > 默认 `en`。
- **修改后必须重启服务**（语言在进程启动时读取，不支持运行时热切换）。
- 填入不支持的值（如 `CRUCIX_LANG=xx`）时，服务回退到英文，并在终端打印
  `[i18n] Unsupported CRUCIX_LANG "xx" — falling back to "en"`。
- 切换语言只影响界面与切换后新生成的文案，**不会改写已抓取的历史数据**。

验证当前生效语言：

```bash
curl -s http://127.0.0.1:3117/api/locales
```

## 5. 本机监听与局域网访问

默认 `HOST=127.0.0.1`，只有本机能访问：

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3117/api/health   # 期望 200
curl -s -m 3 http://$(ipconfig getifaddr en0):3117/api/health               # 期望失败/超时
```

**必须强调**：仪表盘没有任何身份认证。`HOST=0.0.0.0` 会让同一网络内的任何设备都能读取全部采集数据，
仅在完全可信的网络中使用，启动时终端会打印醒目警告。

如需恢复本机访问：删除 `.env` 中的 `HOST` 行或改回 `127.0.0.1`，然后重启。

**容器例外**：镜像与 `docker-compose.yml` 都把容器内的 `HOST` 设为 `0.0.0.0`。容器内的 `127.0.0.1` 是容器自身的回环，
映射出去的端口没有监听者，浏览器只会得到 `ERR_EMPTY_RESPONSE`。这是**容器内**的监听地址，与"谁能访问"是两件事：

- 默认 `docker compose up` 的端口映射是 `127.0.0.1:${PORT}:${PORT}`，只在宿主机回环上发布，与 `npm start` 的手感一致；
- 需要局域网访问时显式 opt-in：`BIND_ADDR=0.0.0.0 docker compose up`（等价于 `-p 0.0.0.0:3117:3117`）。

仪表盘没有身份认证，`BIND_ADDR=0.0.0.0` 会把全部采集数据和 SSE 流交给同一网络内的任何设备，仅在完全可信的网络中使用。

改 `PORT` 时，镜像的健康检查会跟着变：`scripts/healthcheck.sh` 在容器内展开 `${PORT:-3117}`，
`Dockerfile` 声明了 `ENV PORT=3117`（可被 `env_file` / `-e` 覆盖）。所以 `PORT=3118` 时应用监听 3118、
Compose 发布 3118、探针也访问 3118。`EXPOSE 3117` 只是构建期元数据，不影响运行期端口。

## 6. 查看日志

- 前台启动：日志直接输出到终端。
- 后台启动：

```bash
npm start > crucix.log 2>&1 &
tail -f crucix.log
```

关键日志行：

| 日志 | 含义 |
|---|---|
| `[i18n] Language: zh` | 实际生效语言 |
| `[Crucix] Server running on http://localhost:3117 (bound to 127.0.0.1)` | 监听地址 |
| `[Crucix] Running initial sweep...` | 首轮抓取开始 |
| `Source GDELT timed out after 30s` | 单个数据源超时（不影响整体） |
| `GDELT rate limited (HTTP 429) — upstream allows 1 request per 5s per IP` | 上游按出口 IP 限流；采集器 11 s 左右即放弃本轮，不再拖到 30 s |
| `GDELT request failed — fetch failed (UND_ERR_CONNECT_TIMEOUT)` | 连不上上游（网络层），非本地故障 |
| `[i18n] Missing "zh" translation, using "en": xxx` | 中文缺词，已回退英文 |

## 7. 常见故障

| 现象 | 原因 | 处理 |
|---|---|---|
| `FATAL: Port 3117 is already in use` | 已有实例或其它程序占用 | `kill $(lsof -ti:3117)`，或改 `.env` 的 `PORT` |
| 页面一直停在加载页 | 首轮抓取未完成或全部数据源失败 | 看日志；`curl -s localhost:3117/api/health` 关注 `sweepInProgress` |
| `Cannot find module 'express'` | 依赖未装 | `npm ci` |
| `Node.js >= 22 required` | Node 版本过低 | `nvm use 22` |
| 界面显示英文 | `CRUCIX_LANG` 未设置或被系统语言覆盖 | 在 `.env` 显式写 `CRUCIX_LANG=zh` 并重启 |
| 个别面板空白（如太空、冲突） | 对应数据源被限流/超时 | 正常降级现象，等下一轮刷新；状态徽标会显示 `DEGRADED` |
| `数据源 28/29` 且悬停提示「GDELT — 上游限流（HTTP 429）」 | GDELT 按出口 IP 限流（配额以 5 秒 1 次为粒度，共享出口易被打满） | 属外部限制，代码侧已改为收到 429 立即放弃本轮；待配额恢复自动重试。需要稳定获取时须更换出口 IP |
| `node diag.mjs` 卡住不退出 | 该脚本末尾会 `import('./server.mjs')`，等于启动服务 | 属预期；诊断完按 `Ctrl+C` |
| 地图不显示 | 地图/图形脚本来自外部 CDN，需要联网 | 检查网络；离线环境需另行打包前端资源 |
| 服务起不来，日志 `FATAL: invalid delta configuration` | `crucix.config.mjs` 的阈值或 `DELTA_THRESHOLD_*` 不是合法数值 | 按提示改成有限、非负的数字；留空即用内置默认值 |
| 容器显示 `unhealthy` 但页面能打开 | 旧版本镜像的健康检查写死 3117 | 升级到 `zh.8` 或重建镜像；探针现跟随 `PORT` |

## 8. 更新

汉化版**没有公共远端仓库**，更新通过替换交付物完成；不能用 `git pull` 拉取上游（上游是英文原版，且会覆盖汉化）：

```bash
# 方式 A：解压新快照到并列目录后切换
# 归档前缀固定为 crucix/，若直接解到当前目录会与正在运行的 crucix/ 合并，故先落到暂存目录再改名
STAGE=$(mktemp -d)
tar -xzf crucix-zh-<新提交>.tar.gz -C "$STAGE"     # 解出 $STAGE/crucix
mv "$STAGE/crucix" "../crucix-<新提交>"             # 与旧目录并列，便于回退
cd ../crucix-<新提交>
npm ci
cp ../crucix/.env .    # 沿用旧配置；配置项有增减时按第 4 节核对
kill $(lsof -ti:3117)  # 停止旧进程
npm start
```

> 回退：停掉新进程后 `cd ../crucix`（旧目录仍在）再 `npm start`；确认新版本可用后再删除旧目录与暂存目录。

```bash
# 方式 B：保留原仓库，重新打补丁
cd crucix
git checkout 3db7068              # 回到干净基线（会丢弃本地改动）
git apply <新补丁>
npm ci
kill $(lsof -ti:3117) && npm start
```

`.env` 与 `runs/` 不在交付物内，更新不会覆盖本地配置与历史数据；如需把旧数据带过去，先停止服务再拷贝 `runs/`。

## 9. 数据与清理

见 `docs/DATA-RETENTION-zh.md`。要点：程序**不会自动删除**任何历史数据，清理需要手动执行并自行备份。

`npm run clean` 会删除 `runs/latest.json`、`runs/memory/` 与 `runs/cache/`（含译文缓存）。**请先停掉服务**：
译文缓存与 delta 记忆在进程内也有副本，服务运行期间删掉文件，下一轮保存会把它们重新写回来。

## 10. 实时新闻与 OSINT 中文翻译（可选）

首期只汉化了界面，**新闻滚动条与 OSINT 面板里的正文仍是原文**（RSS 标题、GDELT 标题、Telegram 帖文、WHO 标题）。本节说明如何打开第二阶段的「实时内容翻译」。

### 10.1 行为

- 只翻译**界面实际显示**的条目：滚动条前 20 条、OSINT 面板前 15 条、WHO 前 4 条，每轮约 35 条。
- 原文先显示，译文随后通过 SSE 补上；抓取、告警、15 分钟刷新都**不等待**翻译。
- 中文界面优先显示译文，卡片上出现 `译` 标记，**点击标记可切换回原文**；英文界面始终显示原文。
- 翻译失败、超时或质量校验不通过时，该条回退原文并显示 `原` 标记。
- 默认关闭：`TRANSLATION_PROVIDER=off`。只有 `CRUCIX_LANG=zh` 且显式配置引擎时才会运行。

### 10.2 准备本机模型（推荐：llama.cpp + Hy-MT2-7B）

**推荐方案：llama.cpp `llama-server` + 腾讯混元翻译专用模型 Hy-MT2-7B**

`Hyper-MT` 是专做翻译的 7.5B 模型，实测专名与语义准确率明显高于同尺寸通用模型（对照数据见 `docs/T6-model-benchmark-zh.md`）。GGUF 可从 Hugging Face 的 `tencent/Hy-MT2-7B-GGUF` 下载 Q4_K_M（约 4.3 GB）。

```bash
brew install llama.cpp                     # 已装可跳过

# 保持该终端常开；参数含义见下方表格，缺一不可
llama-server \
  -m ~/Documents/OLLAMA/tencent/Hy-MT2-7B-GGUF/Hy-MT2-7B-Q4_K_M.gguf \
  --host 127.0.0.1 --port 8082 \
  -c 4096 --jinja \
  -ngl 99 -fa on -t 4 -np 1
```

| 参数 | 作用 | 不加会怎样 |
|---|---|---|
| `-ngl 99` | 全部层卸载到 Metal（Apple GPU） | 退回 CPU，慢 3 倍以上 |
| `-fa on` | 开启 flash attention | 实测慢约 47%（9.3 → 6.4 tok/s） |
| `-t 4` | CPU 线程数，避免与 GPU 抢核 | 生成速度抖动 |
| `-np 1` | 单槽，KV 不分片 | 多槽分摊上下文，长批更慢 |
| `--jinja` | 使用模型自带对话模板 | 提示词格式错，输出带模板噪声 |

启动后确认就绪（返回的 `id` 就是 `TRANSLATION_MODEL` 要填的值）：

```bash
curl -s http://127.0.0.1:8082/v1/models | head -c 200
```

**每次开机后启动引擎（推荐用脚本）**

上面那条 `llama-server` 命令是前台进程，关掉终端或重启电脑就没了；引擎不在时 Crucix 不会报错，只是静默显示英文。仓库自带一个幂等脚本，可以随手跑：

```bash
./scripts/start-engine.sh            # 未运行则启动并等到就绪；已在运行则直接退出 0
./scripts/start-engine.sh --status   # 只报告状态，不启动
```

脚本会检查端口占用、模型文件是否存在，把日志写到 `runs/engine-8082.log`，并在 120 秒内轮询 `/v1/models` 确认真的加载完成。`--status` 返回非 0 就说明引擎没在跑。

放在 `npm start` 之前跑一次即可，重复执行没有副作用。

**备选方式 B：mlx-lm（Apple Silicon）**

```bash
python3 -m pip install -U mlx-lm
python3 -m mlx_lm.server \
  --model mlx-community/Qwen3-4B-Instruct-2507-4bit \
  --host 127.0.0.1 --port 8081
```

速度比 Hy-MT2-7B 快约 1.4 倍，但专名与熟语错误更多（实测把 `co-pilot` 译成"共乘飞行员"、`savings` 译成"节省空间"）。只在机器性能不足以跑 7B 时使用。

**备选方式 C：Ollama**

```bash
brew install ollama
ollama serve            # 另开一个终端
ollama pull qwen3:4b
```

对应 `TRANSLATION_BASE_URL=http://127.0.0.1:11434`，`TRANSLATION_MODEL=qwen3:4b`。

**备选方式 D：LM Studio**

在 LM Studio 中加载模型后开启 Local Server（默认 1234 端口），`TRANSLATION_BASE_URL=http://127.0.0.1:1234`，`TRANSLATION_MODEL` 填 LM Studio 显示的模型标识。

### 10.3 配置

```ini
TRANSLATION_PROVIDER=openai-compatible
TRANSLATION_BASE_URL=http://127.0.0.1:8082
# llama-server 用加载的 GGUF 路径作为模型名，照抄 -m 后面的值
TRANSLATION_MODEL=<YOUR_MODEL_PATH>/Hy-MT2-7B-Q4_K_M.gguf
TRANSLATION_API_KEY=            # 本机模型留空；托管 API 才需要
TRANSLATION_TIMEOUT_MS=120000   # 单批超时（实测单批最长 105 秒）
TRANSLATION_BATCH_SIZE=8        # 每次请求翻译几条
TRANSLATION_CONCURRENCY=1       # 本机模型必须为 1
TRANSLATION_MAX_ITEMS=40        # 单轮最多翻译多少条（防御性上限）
TRANSLATION_BUDGET_MS=480000    # 单轮翻译硬预算，超时不再开新批
```

> **必须写进 `.env` 文件，不能只在启动命令前临时赋值。**
> 写成 `TRANSLATION_PROVIDER=openai-compatible node server.mjs` 只在这一次启动生效；下次用 `npm start` 启动时该变量不存在，`provider` 回落到默认值 `off`，两个信息流会安静地变回英文——页面上不会有任何报错。

上表六项数值都有合法区间（批大小 1–32、并发 1–8、条目 1–400、预算 100 ms–1 h、超时 1 s–10 min）。
**非法值会让服务在启动时直接退出并指出变量名**，而不是带着一个越界的值运行：

```text
[Crucix] FATAL: invalid translation configuration.
[Crucix] TRANSLATION_BATCH_SIZE must be between 1 and 32 (got -1).
```

未设置的项目一律用默认值，`.env` 里只写需要改的行即可。

**升级到本版后第一轮会重新翻译一次**：译文缓存的键现在包含"质量规则版本"（`QUALITY_VERSION`），
缓存文件格式也从 1 升到 2。旧格式的文件在启动时被整体丢弃（不会报错、不会阻塞），
因为旧规则放过的译文不该继续按新标准被信任。第一轮最多 3 分钟的中英混排，属预期。`TRANSLATION_BASE_URL` 写成
`http://127.0.0.1:8082` 或 `http://127.0.0.1:8082/v1` 都可以，程序只在缺少 `/v1` 时补上。

改完重启服务，启动横幅应显示：

```text
  ║  Trans:      openai-compatible · <YOUR_MODEL_PATH>…  ║
```

### 10.4 验证

```bash
curl -s http://127.0.0.1:3117/api/data | python3 -c "
import json,sys; d=json.load(sys.stdin)
print(d.get('translation'))
print(d['newsFeed'][0].get('headlineZh'))
"
```

期望看到 `status` 为 `running`（翻译进行中，含 `translated` 计数）或 `ok`，以及第一条的中文标题。翻译进行中也可以直接看进度：

```bash
curl -s http://127.0.0.1:3117/api/data | python3 -c "
import json,sys; t=json.load(sys.stdin)['translation']
print(t['status'], t.get('translated'), '/', t.get('items'), t.get('ms'), 'ms')
"
```

日志中每轮结束会有一行：

```text
[translate] 35 translated, 0 cached, 0 failed, 5 requests, 198432 ms (ok)
```

**最快的自查**——一次看两个信息流各译出多少条：

```bash
curl -s http://127.0.0.1:3117/api/data | python3 -c "
import json,sys
d = json.load(sys.stdin)
t = d.get('translation') or {}
tg = (d.get('tg') or {}).get('urgent', []) + (d.get('tg') or {}).get('topPosts', [])
news = d.get('newsFeed') or []
print('status =', t.get('status'), '| reason =', t.get('reason', '-'))
print('新闻榜单译出', sum(1 for x in news if x.get('headlineZh')), '/', len(news))
print('OSINT 译出 ', sum(1 for x in tg if x.get('textZh')), '/', len(tg))
"
```

正常应为 `status = ok`，两个比例都接近满额。若 `status = off`，先看 `reason`，再按 10.6 处理。

> 新闻那一行是按全部 50 条算的分母，而滚动条只显示前 20 条——只翻可见条目是设计取舍（见 10.1），所以 `20 / 50` 才是正常值；`15 / 15` 说明 OSINT 面板已全部译出。

### 10.5 性能与代价

实测环境：Apple M1（8 核 GPU）/ 16 GB，Hy-MT2-7B Q4_K_M，单槽串行。

| 场景 | 条目 | 请求数 | 耗时 |
|---|---|---|---|
| 冷启动（空缓存） | 35 | 5 | **198 s（约 3.3 分钟）** |
| 热缓存（新闻更新是渐进的，实测 30 条命中） | 35 | 1 | **16 s** |
| 对照：Qwen3-4B / mlx 4bit，同批 8 条 | 8 | 1 | 16 s（Hy 为 26 s） |

- 15 分钟刷新窗口 = 900 秒，冷轮占 22%，不会与下一轮抓取重叠。
- 一轮翻译只跑一次，结果按「模型 + 提示词版本 + 原文前 400 字符」缓存，跨轮次命中后几乎零耗时。
- 送翻前只取每条前 **400 字符**（卡片中文只显示 96 字，约对应 200 个英文字符），避免单篇长帖把整批拖到分钟级。
- 翻译期间 CPU/GPU 会满载，笔记本风扇转速与耗电明显上升；不需要时把 `TRANSLATION_PROVIDER` 改回 `off` 即可。
- **不建议**在电池供电或散热受限时长时间开启。

### 10.6 常见问题

| 现象 | 原因 | 处理 |
|---|---|---|
| 面板一直显示英文，`translation.status=off` | 引擎未配置，或界面语言不是 zh | 看 `reason`：`locale-not-zh` 是语言没设；`engine-not-configured` 是 `TRANSLATION_PROVIDER` 没读到 |
| **重启后从中文变回英文** | 翻译配置只写在命令行里，没写进 `.env`，而 `provider` 默认是 `off` | 把 `TRANSLATION_PROVIDER` 等写进 `.env`（见 10.3） |
| `status=engine-unreachable` | `llama-server` 没启动、端口不对或已崩溃 | `./scripts/start-engine.sh --status`；用 `./scripts/start-engine.sh` 拉起即可，无需重启 Crucix（下一轮自动恢复翻译） |
| `status=failed`，日志 `timeout` | 模型首次加载慢或批次过大 | 调大 `TRANSLATION_TIMEOUT_MS`、调小 `TRANSLATION_BATCH_SIZE` |
| 个别条目显示 `原` | 数字校验或行数对齐失败 | 属预期回退；查看日志中的 `batch of N failed` |
| 译文与原文对不上号 | 模型返回的行数与输入不一致 | 已自动重试一次；仍失败则整批回退，不会错位显示 |
| 换了模型后仍是旧译文 | 缓存键含模型名与提示词版本，旧条目不会被命中 | 旧译文自然失效；缓存文件可随时删除 |
| 长帖只译了开头 | 送翻前按 400 字符截断 | 属设计取舍；点 `译` 标记可看完整原文（`headlineFull`/`textFull`，长文在卡片内滚动） |
| 服务起不来，日志 `TRANSLATION_XXX must be …` | 数值越界或不是整数（如 `-1`、`1.5`） | 按提示改回区间内，或删掉该行用默认值 |
| `status=engine-unreachable`，`reason` 为 `HTTP 401/403` | 服务需要鉴权，但 `TRANSLATION_API_KEY` 为空或无效 | 填上 key；预检已带 `Authorization`，与翻译请求一致 |
| `status=partial` 且 `skipped` 不为 0 | 单轮预算用尽或引擎中途超时，剩余条目未送翻 | 调大 `TRANSLATION_BUDGET_MS` 或减小 `TRANSLATION_MAX_ITEMS`；这些条目标记为「原」 |
| 指数条里出现 `-- 暂不可用` | 该指数上游未返回报价（限流或休市接口异常） | 悬停可看原因；卡片保留占位，不再静默消失 |
| 升级后第一轮译文变回英文 | 缓存格式升到 v2，旧条目按新规则一律作废 | 属预期，首轮重新翻译后恢复；无需手工删缓存 |
| 核设施面板顶部显示 `无任何读数` | Safecast 六个站点的请求全部失败或超时，来源已按失败计入 | 看顶栏 `失败来源` 与行的悬停原因；这是"没有证据"，不是"辐射正常" |
| 核设施面板显示 `3/6 站点有读数` | 部分站点请求失败或该区域无近期读数 | 悬停对应行可看原因；未覆盖的站点不参与"全部正常"判断 |
| 浏览器休眠/断网恢复后数据自动刷新 | 重连握手带轮次号与版本号，页面会补拉当前快照 | 无需手动刷新；旧轮次或旧版本的响应都不会覆盖新数据 |
| 刚出现的中文又变回英文 | 旧版（< `zh.8`）里，同轮次的慢 `/api/data` 响应会盖掉已到达的译文 | 升级到 `zh.8`；快照与译文事件现按 `(roundId, revision)` 排序 |
| 停留在二维地图时点位不更新 | 旧版数据刷新只重绘 3D 地球 | 升级到 `zh.8`；`refreshMapData()` 按当前模式重绘，并保留缩放 |

缓存位置：`runs/cache/translations.json`（见 `DATA-RETENTION-zh.md`）。

## 11. 宏观与市场：指数报价说明

「宏观与市场」面板的指数区包含 6 项：S&P 500、Nasdaq Composite、Dow Jones、Russell 2000、**上证指数（`000001.SS`）**、**恒生指数（`^HSI`）**。数据来自 Yahoo Finance chart 接口，无需密钥。

### 11.1 读数方式

- **点位**：指数按点位显示，带千分位、最多 2 位小数；**不加货币符号**。加密货币仍以 `$` 显示。
- **报价时间**：涨跌幅后面的 `· 15:00` 是**该指数的报价时间**（本地时区），不是页面刷新时间。跨日时显示为 `· 10-31`。
- **旧数据**：距报价时间超过 26 小时会标「旧数据」（英文界面 `STALE`）。周末、隔夜与休市期间出现该标记属正常——它表示展示的是最后一次有效报价，不是实时价格。
- **悬停提示**：把鼠标移到卡片上可看到完整报价时间与币种，例如 `报价 2026-11-02 15:00 · CNY`。

### 11.2 时效与限制

- 免费接口的报价**可能延迟**，界面不宣称严格实时。
- Yahoo 对 A 股、港股的 `marketState` 字段不返回，因此无法区分「休市」与「延迟」；界面统一以报价时间判断时效。
- 单项请求失败不会影响其它指数：失败项不显示数字，其余指数继续展示。
- A 股与港股节假日会返回最后交易日收盘价，同样进入「旧数据」分支。

### 11.3 名称对照

| 代码 | 中文界面 | 英文界面 |
|---|---|---|
| `000001.SS` | 上证指数 | SSE Composite |
| `^HSI` | 恒生指数 | Hang Seng |

---

## 12. 核设施监测：名称与读数

### 12.1 站点名称

左栏「核设施监测」列出 Safecast 覆盖的 6 个核设施。名称**不走机器翻译**，而是词条表——专名固定可枚举，且通行译名需人工指定（模型对同一专名的音译不稳定）。

| Safecast key | 中文界面 | 英文界面 |
|---|---|---|
| `zaporizhzhia` | 扎波罗热核电站（乌克兰） | Zaporizhzhia NPP (Ukraine) |
| `chernobyl` | 切尔诺贝利隔离区 | Chernobyl Exclusion Zone |
| `bushehr` | 布什尔核电站（伊朗） | Bushehr NPP (Iran) |
| `yongbyon` | 宁边核设施（朝鲜） | Yongbyon (North Korea) |
| `fukushima` | 福岛第一核电站 | Fukushima Daiichi |
| `dimona` | 迪莫纳核基地（以色列） | Dimona (Israel) |

改名称只需编辑 `locales/zh.json` 的 `nuclear.sites`，重启生效。新增站点若未加词条，界面自动回退英文原值，不会显示键名或空白。译名对照依据见 `CHANGES.md` 第 11.3 节。

### 12.2 读数含义

| 显示 | 含义 |
|---|---|
| `43.7 CPM` | 该站点半径内最近若干条 Safecast 读数的平均值，单位 CPM（counts per minute） |
| `无数据` | 该半径内近期没有可用读数，例如布什尔、宁边长期无志愿者覆盖 |
| `检测到异常` | 平均 CPM 超过 100（阈值写在 `apis/sources/safecast.mjs`） |

注意两点：

- 这是**公民科学网络的众包数据**，不是各国核监管机构的官方监测值，不能作为事故判定依据。
- CPM 与剂量率（µSv/h）的换算取决于监测仪型号，**不同站点之间不宜直接横向比较**；同一站点看趋势才有意义。

另需注意：异常阈值目前是**全局固定值，未按站点本底校准**。切尔诺贝利隔离区实测分布在 95–200 CPM（中位数 117），整体高于阈值，因此该站点会长期显示「检测到异常」，不代表当期发生核事件。该问题已记录在 `CHANGES.md` 第 11.7 节，尚未处理。

---

## 13. 地图图层：名称与文案

### 13.1 三类文字，三种处理

| 类型 | 存放位置 | 例子 |
|---|---|---|
| 界面文案 | `locales/zh.json` 的 `popup.*`、`time.*` | 热源探测、海上情报、该区共 7 个、3 小时前 |
| 封闭枚举（地区、海峡、级别、事件类型） | `locales/zh.json` 的 `geo.*` | 中东、霍尔木兹海峡、严重、爆炸/远程暴力 |
| 数据内容（新闻标题、WHO 摘要、站点名） | 翻译链路或原文 | BBC 标题走 `headlineZh`；SDR 站点名保留原文 |

机构缩写按惯例保留拉丁字母：WHO、FIRMS、KiwiSDR、ACLED、NOAA/NWS、EPA、RadNet、SDR、GDELT。

新闻点的地名（如 `Lima`、`Delhi`）**不翻译**：它是「新闻发生地」标注，与英文标题并排出现，强行中文化反而割裂；同时它来自 100 多条关键词匹配，没有稳定枚举可依。

### 13.2 名称对照

| 原文 | 中文 |
|---|---|
| Strait of Hormuz | 霍尔木兹海峡 |
| Suez Canal | 苏伊士运河 |
| Strait of Gibraltar | 直布罗陀海峡 |
| Strait of Malacca | 马六甲海峡 |
| Bab el-Mandeb | 曼德海峡 |
| Taiwan Strait | 台湾海峡 |
| Bosphorus | 博斯普鲁斯海峡 |
| Panama Canal | 巴拿马运河 |
| Cape of Good Hope | 好望角 |

热点区域：Middle East 中东、Taiwan Strait 台湾海峡、Ukraine Region 乌克兰、Baltic Region 波罗的海、South China Sea 南海、Korean Peninsula 朝鲜半岛、Caribbean 加勒比地区、Gulf of Guinea 几内亚湾、Cape Route 好望角航线、Horn of Africa 非洲之角、Ukraine / Eastern Europe 乌克兰 / 东欧、Iran 伊朗、Sahel / West Africa 萨赫勒 / 西非。

NOAA 严重级别：Extreme 极端、Severe 严重、Moderate 中等、Minor 轻微、Unknown 未知。

ACLED 事件类型：Battles 战斗、Explosions/Remote violence 爆炸/远程暴力、Violence against civilians 针对平民的暴力、Protests 抗议、Riots 骚乱、Strategic developments 战略动态。

### 13.3 新增一个海峡或热点区域

词条以**英文原文本身**作子键，因此三步即可：

1. 在采集层加常量（海峡在 `apis/sources/ships.mjs` 的 `CHOKEPOINTS`；空中热点区域在 `apis/sources/opensky.mjs`；SDR 分区在 `apis/sources/kiwisdr.mjs` 的 `REGIONS_OF_INTEREST`）；
2. 在 `locales/zh.json` 的 `geo.chokepoints`（或 `geo.regions`）里加上同名键；海峡的注解加在 `geo.chokepointNotes`；
3. `npm test`。`test/map-popup-i18n.test.mjs` 会直接读取采集层的常量集合比对，漏译即失败。

若第 2 步漏做，界面会回退英文原文，不会出现键名或空白——所以漏译是「显示英文」，不是「显示 `geo.chokepoints.xxx`」。

## 14. 变化分析阈值、实时刷新与容器健康检查（`v2.0.0-zh.8`）

### 14.1 delta 阈值：配置如何生效

变化引擎的默认阈值写在 `lib/delta/engine.mjs`（如 VIX 5%、WTI 3%、黄金 2%、紧急帖子 ±2 条）。覆盖有两种方式：

```js
// crucix.config.mjs —— 直接编辑（优先级高于环境变量）
delta: {
  thresholds: {
    numeric: { wti: 10 },      // 油价变动超过 10% 才报
    count:   { urgent_posts: 3 },
  },
},
```

```bash
# 容器 / 不想改文件时用环境变量（JSON 对象）
DELTA_THRESHOLD_NUMERIC='{"wti":10,"vix":3}' npm start
DELTA_THRESHOLD_COUNT='{"urgent_posts":3}' npm start
```

`zh.8` 之前这两个位置都是「注释里的示例」：配置从未传给 `computeDelta()`，改了重启也不生效。现在由
`lib/delta/thresholds.mjs` 校验后注入 `MemoryManager`，每轮比较都使用同一份阈值。校验规则：阈值必须是大于 0 的有限数，只允许 `numeric` / `count` 两组，指标名须与 `lib/delta/engine.mjs` 的指标注册表一致；非法值让服务在监听端口前
打印 `FATAL: invalid delta configuration` 并退出，不会静默回退到默认值。`zh.9` 起校验更严：阈值必须是**大于 0 的有限数**，指标名须与引擎注册表完全一致（详见第 15 章）；`0` 与拼错的名字不再被当作合法配置。

自检：WTI 从 100 变到 104（4%）时，默认阈值 3% 会报 `wti` 变化；设 `{"wti":10}` 后不再报。
本节的「生效」只指程序是否按配置计算告警，不对阈值的投资含义作判断。

### 14.2 历史归档与来源健康

- 从 `zh.8` 起，`runs/memory/hot.json` 的每轮记录新增 `metals`（金价/银价等标量）与 `health`（来源状态）。
  不带历史价格数组，文件增长可忽略。升级前已归档的旧记录没有这两个字段，**第一轮比较仍可能缺数据，
  从第二轮起恢复正常**；属预期，不必手工删归档。
- `/api/data` 的 `health` 现在覆盖全部 29 个查询来源，`err: true` 表示该来源本轮失败。旧版只列成功来源，
  且会把某些来源数据对象里的内部 `error` 字段误判为来源失败。
- 前端的数据源列表目前没有渲染（`srcHtml` 是未使用变量），本节影响的是 API 契约与 `source_degradation`
  告警计算，不是界面显示。

### 14.3 实时刷新：轮次号 + 版本号

`/api/data` 的快照、SSE 的 `connected` 握手、`update` 与 `translations` 事件都带 `revision`。页面按
`(meta.timestamp, revision)` 排序：旧轮次与同轮次的旧版本都不会覆盖新内容；相同版本仍接受，因为重连需要
补拉它正在显示的那一轮的完整快照。断线恢复、首次连接与 SSE 建立之间的翻译增量，都由这个版本号判定。`zh.9` 起进一步区分「完整基线版本」与「已收到的最大增量版本」：重连时先应用完整快照，再按版本重放译文增量（详见 15.3），避免版本号较大而内容不全。

数据刷新还会重绘**当前模式**的地图：3D 走 `plotMarkers()`，二维走 `plotFlatMarkers()`。二维模式会先移除
上一轮的点位与航线层再重画，保留用户缩放，且不重新下载世界地图底图。

### 14.4 容器健康检查端口

镜像的 `HEALTHCHECK` 调用 `scripts/healthcheck.sh`，脚本在容器 shell 内展开 `${PORT:-3117}` 并用 Node 的
`fetch` 探测 `/api/health`（5 秒超时）。`Dockerfile` 声明 `ENV PORT=3117`，可被 `env_file` / `-e` 覆盖；
`EXPOSE 3117` 只是构建期元数据。因此应用、`Compose` 端口映射与探针始终使用同一个 `PORT`。

```bash
# 以 PORT=3120 启动应用后，在容器内验证
PORT=3120 sh scripts/healthcheck.sh; echo $?    # 0
PORT=3199 sh scripts/healthcheck.sh; echo $?    # 1（无人监听）
```


## 15. 配置校验与重连完整性（`v2.0.0-zh.9`）

### 15.1 翻译配置：非法值在启动前拒绝

`crucix.config.mjs` 保留 `TRANSLATION_*` 数值项的**原始字符串**，由 `lib/translate/options.mjs` 统一解析与范围校验。以下值不再被静默替换为默认值，而是打印 `FATAL: invalid translation configuration` 并以退出码 1 结束：`0`、`1.5`、`garbage`、`8garbage`、负数、超出范围（例如 `TRANSLATION_BATCH_SIZE=33`）。变量留空或未设置才使用默认值。

合法范围：`batchSize` 1–32、`concurrency` 1–8、`maxItems` 1–400、`budgetMs` 100–3600000、`timeoutMs` 1000–600000、`maxTokens` 64–8192。新增 `TRANSLATION_MAX_TOKENS`（默认 1200）。服务与引擎内部使用归一化后的整数，配置文件保留字符串不影响运行。

### 15.2 delta 阈值：指标名与零值

- 指标名必须与 `lib/delta/engine.mjs` 的 `numeric` / `count` 注册表完全一致。`wtii`、`WTI`、把 `urgent_posts` 写进 `numeric` 都会在启动前报 `FATAL: invalid delta configuration`，错误信息列出该组合法指标，并在跨组时给出提示。
- 阈值必须是**大于 0 的有限数**。`0` 会被拒绝：想捕捉任何非零变化请用 `1`。旧行为会把没有变化的计数指标也算作 `critical` 信号。
- 引擎层另有防御：即便绕过配置直接传入 `0`，零变化也不会产生信号，severity 不以 0 作倍数基准。

自检：

```bash
DELTA_THRESHOLD_NUMERIC='{"wtii":10}' npm start      # 应立即退出并列出合法指标
DELTA_THRESHOLD_COUNT='{"urgent_posts":0}' npm start # 应提示改用 1
TRANSLATION_BATCH_SIZE=garbage npm start             # 应提示必须是整数
```

### 15.3 SSE 重连：先补基线，再重放增量

断线恢复时，页面把收到的译文增量暂存在内存队列；完整快照到达后先应用快照，再按版本顺序重放版本更高的增量。因此「收到的最大版本号」不再被当作「内容已完整」。若重连握手版本仍高于已应用的完整基线，会再补拉一次快照（最多一次）。这些状态只存在于浏览器内存，不写入 `runs/`。

### 15.4 故障排查补充

| 现象 | 原因 | 处理 |
|---|---|---|
| 启动即 `FATAL: invalid translation configuration` | 某个 `TRANSLATION_*` 数值为 0、分数、文字、尾随字符或越界 | 按报错的变量名改为范围内的整数，或删除该行使用默认值 |
| 启动即 `FATAL: invalid delta configuration` | 指标名拼错 / 大小写不符 / 放错组，或阈值为 0、负数、非数字 | 按错误信息给出的合法指标列表修正；阈值至少为 1 |
| 重连后个别译文短暂缺失 | 上游增量与基线快照到达顺序交错 | 页面会按版本重放并按需补拉一次完整快照；若持续缺失请刷新页面并查看 `runs/crucix.log` |

## 16. AIHOT 中文 AI 资讯（`v2.0.0-zh.10`，可选，默认关闭）

本功能接入 `https://aihot.news` 的公开 REST JSON（`items` 精选 + `hot-topics` 热点），在仪表盘下部新增独立「AI 资讯」面板。它是**非注册式采集**：不占用 29 个数据源、不进 `runs/latest.json`、不进翻译队列、不进静态导出 HTML。

### 16.1 用途与授权（使用前必读）

- **免费范围**：个人非商业、组织内部使用；可为运行/去重做合理私有缓存。本项目的**自加约束更严**：AIHOT 正文仅进程内、受陈旧上限约束、绝不落盘。
- **需书面授权**：对外/商业/公开演示/公开镜像/客户交付/对外 RAG·训练·评测·答案产品。授权以 `agent@virxact.com` 书面回复为准，**仅标注「数据来源：AIHOT」不构成授权**。
- **本项目限定**：仅个人非商业、本机原生部署测试。若转为对外场景，本功能的结论失效，须回到审核并取得书面授权。

### 16.2 启用前置条件

1. `AIHOT_ENABLED=true`（默认 `false`；只接受 `true`/`false`，其他值启动即 `FATAL`）。
2. `HOST` 必须是回环地址（`127.0.0.1` / `::1` / `localhost`）；`HOST=0.0.0.0` 启用即 `FATAL`。
3. 不得在容器内启用（检测到 `/.dockerenv` 即 `FATAL`）——镜像固定 `HOST=0.0.0.0`，与"仅本机"冲突。
4. 需可访问 `aihot.news`（匿名只读，无 API Key）。

### 16.3 配置（写入 `.env`，不要只在命令前临时赋值）

```ini
AIHOT_ENABLED=false              # 默认关闭；改为 true 启用
AIHOT_LIMIT=10                   # 精选条数 1-100
AIHOT_WINDOW=24h                 # 一期固定 24h
AIHOT_REQUEST_TIMEOUT_MS=3000    # 单请求超时（含 body）
AIHOT_TOTAL_BUDGET_MS=4000       # 两端点共享总预算；并行请求
AIHOT_RETRY_MIN_REMAINING_MS=1500 # 剩余预算低于此值放弃重试
AIHOT_MAX_STALE_MS=10800000      # 陈旧上限 180 分钟
AIHOT_ACTOR=                     # 可选 uuid，仅上游去重统计，不是鉴权
```

非法数值（0、分数、文字、尾随字符）在启动前 `FATAL`，不会被默认值静默替换；留空使用该行默认值。

### 16.4 行为要点

- **条件请求**：带 `If-None-Match`，`304` 空正文不计失败；按缓存键至少间隔 60 秒，`429` 按 `Retry-After` 推迟且不并发重试；两端点 ETag 永不共用。
- **有界延迟**：启用后每轮 sweep 最多额外推迟约 4 秒（共享预算）；预算耗尽取消在途请求，返回已取得的部分结果。
- **陈旧与过期**：超过 `AIHOT_MAX_STALE_MS` 后停止展示正文、保留内部缓存（正文与 ETag 不删），`304` 顺延、`200` 覆盖即可恢复；页面在收到 SSE 事件、切回标签页、本地定时器三处按绝对截止时间重判（`/events` 无心跳）。
- **状态行**：两端点各自显示「正常/本轮无变化/间隔内未刷新/无缓存/上游限流/暂不可用/数据格式异常/数据已过期」；启动后约 30 秒常见"间隔内未刷新"属预期（首轮 sweep < 最小间隔），以中性态显示。
- **默认关闭**：`AIHOT_ENABLED=false` 时零请求、零字段、零界面变化；面板完全隐藏，不留占位卡。

### 16.5 验证

```bash
# 默认关闭启动：/api/data 无 aihot 字段
curl -s http://127.0.0.1:3117/api/data | grep -o '"aihot"' || echo "无 aihot 字段（预期）"

# 启用且非回环 HOST：应在监听前 FATAL
AIHOT_ENABLED=true HOST=0.0.0.0 npm start    # 预期 exit 1 + FATAL 提示

# 非法布尔：应 FATAL
AIHOT_ENABLED=maybe npm start                # 预期 exit 1
```

### 16.6 故障排查补充

| 现象 | 原因 | 处理 |
|---|---|---|
| 启动即 `FATAL: invalid AIHOT deployment configuration`（非法布尔/回环/容器） | `AIHOT_ENABLED` 非 true/false，或启用时 HOST 非回环、或在容器内 | 按提示改 `.env`；本机测试用 `HOST=127.0.0.1`，不要在 Docker 内启用 |
| 面板显示「上游限流」 | 60 次/分钟配额或 ≤60s 间隔触发 | 等待下一轮；不要缩短间隔或并发重试；证据样本只在 `/tmp`，不入产品 |
| 面板显示「数据已过期」但条目仍存在内部缓存 | 超过 `AIHOT_MAX_STALE_MS`，仅停止展示 | 等待 `304`（顺延）或 `200`（覆盖）自动恢复；正文未删 |
| 面板显示「无缓存」 | 冷启动收到 304、本地无正文 | 属预期，下一轮 200 会填充；不显示 0 条成功 |
| 命令行 `npm run inject` 后 HTML 无变化（正常） | 静态导出的 `context='export'` 不采集 AIHOT 且序列化前删除 `aihot` 键 | 这是合规设计，不是故障；RSS/运行数据/LLM 注入仍按原逻辑工作 |
