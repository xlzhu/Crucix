# 数据保留与清理说明

本文说明 Crucix 在本机产生的数据位置、增长方式与清理方式。**程序不会自动删除任何历史数据**，
所有清理都需要手动执行，并请先自行备份。

## 1. 数据位置

以安装目录 `~/crucix` 为例（实际路径以你的克隆位置为准）：

| 路径 | 内容 | 是否入库（git） |
|---|---|---|
| `runs/latest.json` | 最近一轮抓取的结构化快照（仪表盘数据源） | 否（`.gitignore`） |
| `runs/memory/hot.json` | 近期若干轮的滚动摘要（含 `metals`、`health` 等变化分析输入），用于计算「抓取变化」与告警去重 | 否 |
| `runs/memory/hot.json.bak` | 上一版热存储（原子写入的备份） | 否 |
| `runs/memory/cold/YYYY-MM-DD.json` | 按日期归档的历史摘要（产生轮转后才出现） | 否 |
| `runs/cache/translations.json` | 实时内容翻译缓存（仅在启用第二阶段翻译后出现） | 否 |
| `.env` | 本地配置（端口、语言、可选密钥） | 否 |
| `node_modules/` | 依赖 | 否 |
| `crucix.log`（若手动重定向） | 运行日志 | 否 |

## 2. 增长特征（实测）

- 单轮 `runs/latest.json` 约 **170–180 KB**（29 个数据源）。
- 本轮实测 `runs/` 总体积 **200 KB**（首次抓取 1 轮后）。
- `runs/memory/hot.json` 约 24 KB，随轮次缓慢增长后触发归档到 `cold/`。
- `v2.0.0-zh.8` 起每轮摘要新增 `metals`（金价/银价等标量，不含历史价格数组）与 `health`（约 29 个来源的状态），
  单轮约增加 1–2 KB。升级**前**已归档的旧记录没有这两个字段：第一轮比较仍按「无数据」处理，从第二轮起正常，
  不需要手工迁移或删档；清空归档会连带丢失变化分析的基线。
- 以默认 15 分钟刷新计，**每天约 96 轮**；`cold/` 按日聚合成一个文件，长期增长主要来自每日归档文件。
- `runs/cache/translations.json` 仅在启用翻译后产生：每条缓存约 150–400 字节，上限 3000 条（超出后按最久未用淘汰），**最大约 1 MB**。
- 译文缓存**不写入** `runs/latest.json`、`hot.json` 或 `cold/*.json`，删除缓存不会影响历史归档。

## 3. 清理方式

### 3.1 清空全部采集数据（保留配置与代码）

```bash
cd ~/crucix
# 先备份
tar -czf ~/crucix-runs-backup-$(date +%Y%m%d).tar.gz runs/

# 先停掉服务再清理：译文缓存与 delta 记忆在进程内也有副本，
# 服务运行时删掉文件，下一轮保存会把它们重新写回来。
npm run clean     # 等价于 scripts/clean.mjs：删除 runs/latest.json、runs/memory/ 与 runs/cache/
```

影响范围：仪表盘会回到「加载页 → 等待首轮抓取」状态；历史变化比对（delta）基线丢失，
下一轮抓取会重新建立基线（`delta.baseline`）；译文缓存一并清空，下一轮需重新翻译。

### 3.2 只清理译文缓存（强制重新翻译）

```bash
rm -f runs/cache/translations.json
```

影响范围：下一轮抓取会重新调用翻译引擎，约多花 1–3 分钟；原文、历史归档与界面配置都不受影响。
`runs/` 被整体删除或 `npm run clean` 时，该文件会一并消失。

**升级会自行作废一次**：缓存文件带格式版本（当前为 2）与「质量规则版本」。从 `v2.0.0-zh.6` 及更早版本升级时，
旧文件在加载阶段被判为过期并整体丢弃——旧规则放过的译文不再被信任。表现为升级后第一轮出现中英混排，
与手工删缓存的代价相同，不需要额外操作。

### 3.3 只清理历史归档（保留最近快照）

```bash
cd ~/crucix
rm -rf runs/memory/cold            # 删除按日归档
# 或只删旧归档：
find runs/memory/cold -name '*.json' -mtime +30 -delete
```

影响范围：更早的跨日对比能力丢失；`runs/latest.json` 与 `hot.json` 不受影响。

### 3.4 完整重置（含配置与依赖）

```bash
cd ~/crucix
tar -czf ~/crucix-full-backup-$(date +%Y%m%d).tar.gz runs/ .env
rm -rf runs .env node_modules
npm ci && cp .env.example .env
```

## 4. 备份建议

- 清理前至少备份 `runs/`；如需保留语言/端口配置，一并备份 `.env`。
- `.env` 可能含 API 密钥与 bot token，备份文件请勿提交到代码仓库或共享目录。
- 备份体积很小（单轮约 200 KB），可按月保留。

## 5. 不建议的操作

- 不要在服务运行中删除 `runs/memory/hot.json`：当前进程仍持有内存副本，下一轮会重新写出，
  可能造成一次 delta 基线跳变。先停止服务再清理。
- 不要删除 `runs/` 目录本身（`scripts/clean.mjs` 只删其中内容，服务启动时会自动重建）。
- 本项目不会自动删除用户数据，任何「自动清理」脚本都属于新增功能，需单独评估。

## 6. AIHOT 中文 AI 资讯（`v2.0.0-zh.10`）

AIHOT 内容遵循**本项目自加的最严约束**（比上游条款更严格，见 `docs/aihot-integration/Plan.md` §3）：

| 项 | 说明 |
|---|---|
| 存储位置 | **仅进程内存**。每个端点一条缓存记录（ETag、正文、`lastVerifiedAt`、`contentChangedAt`、`nextAllowedAt`），进程结束即消失 |
| 不落盘 | 不进 `runs/latest.json`、不进 `runs/memory/hot.json` 与 `cold/*.json` 冷热归档、不进 `DELTA_INPUT_FIELDS`、不进翻译缓存、不进日志 |
| 不进静态导出 | `cliInject()` 用 `context='export'`（默认），且序列化前 `forPersistence(V2)` 删除整个 `aihot` 键；`npm run inject` 与 `--html` 两种写法都不含 AIHOT 正文 |
| 陈旧上限 | 默认 180 分钟（`AIHOT_MAX_STALE_MS`）。`expiresAt = lastVerifiedAt + maxStaleMs`；到期只停止展示，**正文与 ETag 不删**，仍可用于同缓存键的 `304` 复用 |
| 删除/撤回同步 | 依赖"下一轮 `200` 覆盖旧条目 + 陈旧上限到期隐藏"。**不是实时一致**：上游撤回后，最迟在一个 sweep 周期（默认 15 分钟）加陈旧上限内反映；不声称实时 |
| 私有审核证据 | `/tmp/crucix-aihot-evidence/` 下的响应样本、截图是**短期私有证据**（条款允许），与产品缓存严格区分，A9 完成后删除，不进任何交付物 |

**验证口径**：合成哨兵 `AIHOT-SENTINEL-*` 贯穿全链路后，逐一检索 `runs/latest.json`、`runs/memory/*`、`jarvis.html`（默认与 `--html`）、日志、交付快照与补丁，均应无正文；仅内存展示路径与 `/tmp` 证据目录允许出现。放宽缓存形态（如将来 D6 改选落盘）属方案变更，须重评删除同步与导出风险。
