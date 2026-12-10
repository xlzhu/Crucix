# T1 基线与环境检查记录

执行时间：2026-11-01 20:05–20:12（本地，UTC+8）
执行人：WorkBuddy（自动化执行，人工复核）

## 1. 代码基线

| 项 | 值 |
|---|---|
| 来源仓库 | `https://github.com/calesthio/Crucix.git` |
| 工作副本 | `<REPO>`（由本地检出副本克隆，保留完整 git 历史） |
| 起始提交 | `3db7068817e0c815df353fa0f19657c85142789d` |
| 提交时间 | 2026-05-19 17:50:21 -0700 |
| 提交说明 | `Merge pull request #99 from webframp/feat/actionable-idea-alerts` |
| 分支 | `master` |
| 克隆前工作树 | 干净（`git status --short` 无输出） |
| 项目版本 | `package.json` → `2.0.0` |

> 说明：为不污染原始检出目录，交付工作在克隆副本中进行；起始提交与上游一致，未在未记录版本上开发。

## 2. 运行环境（精确版本）

| 项 | 值 |
|---|---|
| 操作系统 | macOS 27.0.1（Build 26A434） |
| 架构 | `arm64`（Apple Silicon） |
| Node.js | `v22.22.2` |
| npm | `10.9.7` |
| 兼容基线 | 项目 `engines`：node >=22、npm >=10；`.nvmrc`：`22` |
| 结论 | 满足项目声明的最低版本要求 |

**端口检查**：执行前 `lsof -nP -iTCP:3117 -sTCP:LISTEN` 无输出 → 端口 3117 空闲。

## 3. 依赖安装

```
npm ci
added 90 packages, and audited 91 packages in 5s
```

- 使用 `npm ci`，未改动锁文件结构（安装后 `git status package-lock.json` 无输出）。
- 可选依赖 `discord.js` 被正常安装（`node_modules/discord.js` 存在）。

## 4. 依赖安全审计

### 4.1 审计前

| 范围 | 结果 |
|---|---|
| `npm audit`（含可选依赖） | 7 项：1 moderate、5 high、1 critical（`body-parser`、`lodash`、`path-to-regexp`、`proxy-addr`、`qs`、`undici`、`ws`） |
| `npm audit --omit=optional` | 4 项：1 moderate（`qs`）、2 high（`path-to-regexp`、`body-parser`）、1 critical（`proxy-addr`） |

与 Plan 文档预设的「4 项（1 中、2 高、1 严重）」一致，已重新执行确认，未沿用历史结论。

### 4.2 处理决定

执行 `npm audit fix`（**非** `--force`）。修复范围经 `--dry-run` 预先核对，全部为 semver 范围内的补丁/次版本升级，**无跨大版本变更**：

```
change ws 8.19.0 => 8.22.1          change qs 6.15.0 => 6.17.1
change undici 7.24.4 => 7.30.1      change proxy-addr 2.0.7 => 2.0.8
change type-is 2.0.1 => 2.1.0       change path-to-regexp 8.3.0 => 8.4.2
change body-parser 2.2.2 => 2.4.0   change lodash 4.17.23 => 4.18.1
(+ iconv-lite、hasown、es-object-atoms、side-channel 等传递依赖)
```

| 严重级别 | 处置 | 结果 |
|---|---|---|
| critical（`proxy-addr` IP 伪造，GHSA-jqcg-44mw-7w3h） | 升级至 2.0.8 | 已消除 |
| high（`path-to-regexp` ReDoS、`body-parser` DoS、`lodash` 注入/原型污染、`undici`、`ws`） | 升级至补丁版本 | 已消除 |
| moderate（`qs` DoS） | 升级至 6.17.1 | 已消除 |

**修复后复审计**：`npm audit` 与 `npm audit --omit=optional` 均为 `found 0 vulnerabilities`。

**锁文件变更**：`package-lock.json` +86 / −51 行，随交付提交一并入库，保证可复现安装。

**风险确认**：升级后立即执行现有测试（46 项，45 通过 / 1 跳过 / 0 失败）与实机启动验证，未观察到功能退化。无「书面接受风险」项。

## 5. 待修问题登记（流转至 T4）

| 编号 | 问题 | 证据 | 归属 |
|---|---|---|---|
| P-01 | 服务默认监听所有网卡（`app.listen(port)` 未指定 host），无鉴权的仪表盘可被局域网访问 | `lsof` 显示 `TCP *:3117 (LISTEN)`；从 `192.168.1.100:3117` 访问 `/api/health` 返回 HTTP 200 | T4 修复 |
| P-02 | 无效 `CRUCIX_LANG` 静默回退 `en`，无警告 | `lib/i18n.mjs:getLanguage()` 直接返回 `DEFAULT_LOCALE` | T4 修复 |
| P-03 | 服务端 `t()` 缺词时返回键名（界面会显示 `guide.title` 之类） | `lib/i18n.mjs:t()` | T4 修复（改为英文回退） |
| P-04 | 加载页未注入 locale，无法本地化 | `server.mjs:240` 使用 `sendFile` | T4 修复 |
| P-05 | `dashboard.visuals/visualsFull/visualsLite` 被引用但 `en.json` 中不存在 | `jarvis.html:593` | T4 修复 |
| P-06 | `t('delta.'+direction)` 拼出的键不存在（direction 取值为 `risk-off/risk-on/mixed`） | `lib/delta/engine.mjs:226-230` vs `en.json` 的 `delta.*` | T4 修复 |
| P-07 | `diag.mjs` 末尾 `import('./server.mjs')` 会实际启动服务，脚本不退出 | `diag.mjs:96` | 文档中说明（不改代码） |
| P-08 | 无 `npm test` 脚本，`node --test test/` 会因把目录当模块而失败 | 实测报 `MODULE_NOT_FOUND` | T4 补充脚本 |

## 6. 复现命令

```bash
git clone <repo> crucix && cd crucix
node -v && npm -v            # 期望 >= v22 / >= v10
lsof -nP -iTCP:3117 -sTCP:LISTEN   # 期望无输出
npm ci
npm audit --omit=optional    # 交付态期望 0 vulnerabilities
```
