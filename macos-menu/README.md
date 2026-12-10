# Crucix 菜单栏控制器（macOS）

一个原生 Swift 菜单栏应用，在 macOS 顶部菜单栏常驻一个图标，通过下拉菜单图形化地启动 / 停止 Crucix 服务、打开仪表盘与查看日志。**不显示 Dock 图标、不抢占前台**。

## 一、功能完成状态（核查于 2026-12-09）

代码库功能**已全部完成并验收**，这是提供本图形菜单的前提：

| 核查项 | 状态 |
|---|---|
| 菜单栏应用版本 | v1.1.5（build 7），含启动台图标、启动器与自动启动服务 |
| 代码提交 | HEAD `b59f26f`（flaky 修复），tag `v2.0.0-zh.10` 交付版本 |
| 全量测试 | 458 项：457 通过 / 1 跳过 / **0 失败** |
| flaky 修复 | `b59f26f` 统一 800ms 墙钟容差、1500ms stall，消除 8 路并行的 CPU 抖动 |
| 交付产物 | `crucix-zh-ebfda3b.tar.gz` + 补丁，SHA256 与 `INSTALL-zh.md` 登记一致 |
| 服务启停 | 实测 `node server.mjs` 1 秒内 `/api/health` 返回 200；SIGTERM 后 1 秒退出、端口释放 |

## 二、文件构成

```
macos-menu/
├── CrucixMenu.swift          # 真实菜单栏应用源码
├── Launcher.swift            # Launchpad 启动器源码（真实 .app，带图标，点开后自动退出）
├── CrucixMenu.app/           # 已编译的 arm64 应用（可直接使用）
│   └── Contents/
│       ├── Info.plist        # LSUIElement=true（隐藏 Dock 图标）
│       ├── MacOS/CrucixMenu
│       └── Resources/CrucixMenu.icns
├── assets/
│   ├── CrucixMenuIcon.svg    # 图标矢量源文件（深色底板 + 菜单栏 + 三台 rack）
│   ├── CrucixMenu.iconset/   # 由 SVG 渲染出的多尺寸 PNG（构建中间产物）
│   └── CrucixMenu.icns       # 最终 macOS 图标（16–1024px）
├── build.sh                  # 一键重建图标、真实应用、符号链接与启动器
└── README.md                 # 本文档

/Applications/
├── CrucixMenu.app -> <工作区>/macos-menu/CrucixMenu.app   # 符号链接（CLI / 登录项 / 启动器跟随）
└── Crucix 菜单栏.app                                   # Launchpad 启动器（有自定义图标）
```

## 三、使用方法

### 启动菜单栏

**日常方式：在启动台点击「Crucix 菜单栏」**（`/Applications/Crucix 菜单栏.app`）。  
点击后会依次完成：请求菜单栏应用自动启动服务 → 打开带 **CX** 文字标识的菜单栏图标 → 轮询 `/api/health` 就绪后自动打开 `http://127.0.0.1:3117` 仪表盘 → 启动器自行退出。状态图标：未运行为斜线方块、启动中为沙漏、运行中为此机架，旁边固定显示 `CX`。

> 若服务已经在运行，启动器只会打开仪表盘，不会重复启动服务。

命令行等价方式：

```bash
open "/Applications/Crucix 菜单栏.app"
# 或
open "/Applications/CrucixMenu.app"
```

> 说明：`/Applications/CrucixMenu.app` 是符号链接，LaunchServices 不会把它单独注册进启动台，因此启动台里看不到它；启动台图标由上面的「Crucix 菜单栏」启动器提供。若使用 BuhoLaunchpad 等第三方启动台且未立刻刷新，重启该应用即可。

### 菜单项

| 菜单项 | 作用 |
|---|---|
| **状态行**（禁用） | 显示 `未运行` / `启动中` / `运行中·HTTP 正常` |
| **启动服务** `S` | 以项目 `.env` 配置运行 `node server.mjs`；node 自动探测（Homebrew → WorkBuddy → PATH） |
| **停止服务** `T` | 发 SIGTERM，3 秒后仍未退出则 SIGKILL |
| **打开仪表盘** `O` | 浏览器打开 `http://127.0.0.1:3117`（仅 HTTP 健康时可用） |
| **查看日志** `L` | 在文本编辑器打开 `~/Library/Logs/CrucixMenu/server.log` |
| **关于 / 说明** | 用途与边界说明 |
| **退出菜单栏** `Q` | 退出菜单栏应用（**不会**关闭正在运行的服务） |

### 设计要点

1. **配置单一来源**：菜单应用不注入任何环境变量。HOST/PORT/AIHOT 等全部由项目 `.env` 决定（`server.mjs` → `crucix.config.mjs` → `apis/utils/env.mjs` 加载），避免两套配置打架。
2. **路径自适配**：代码仓根目录从 `.app` 位置动态推导（`<工作区>/macos-menu/` 的上一级 + `crucix/`）。移动整个工作区后仍然有效。
3. **状态双判定**：进程存活（`Process.isRunning`）+ 每 5 秒 `/api/health` 探测。进程意外退出时自动回收状态并提示。
4. **退出不关服务**：退出菜单栏应用时故意不终止服务，防止误关正在进行的采集。服务由"停止服务"菜单显式控制，或手动 `kill <pid>`。
5. **日志留痕**：stdout/stderr 重定向到 `~/Library/Logs/CrucixMenu/server.log`，含 START/STOP/SIGKILL 时间戳与 PID。

## 四、可选：开机自启

在系统设置 → `通用` → `登录项与扩展` → `登录项` 中，把 `/Applications/CrucixMenu.app`（符号链接）添加为登录项。应用为纯菜单栏（LSUIElement），登录后自动出现在菜单栏，不弹出窗口。  
不要把启动台启动器「Crucix 菜单栏.app」当登录项：它打开真实应用后会自行退出，不适合常驻。

> 若希望开机后**服务也自动启动**，需在登录项中另外配置"启动服务"，或把 `node server.mjs` 做成 LaunchAgent——这超出本菜单应用范围（设计上刻意把"菜单栏常驻"与"服务运行"解耦）。

## 五、修改源码后重编译

```bash
chmod +x "<REPO>/macos-menu/build.sh"
"<REPO>/macos-menu/build.sh"
# 脚本会一次性：渲染 .icns → 重编译真实应用 → 重建 /Applications 符号链接
#              → 重建带图标的启动台启动器 → 注册到 LaunchServices

# 若菜单栏图标仍在用旧进程，先退出旧实例：
pkill -f "CrucixMenu.app/Contents/MacOS/CrucixMenu"
open "/Applications/Crucix 菜单栏.app"
```

## 六、故障排查

| 现象 | 原因 / 处理 |
|---|---|
| 菜单栏看不到图标 | 应用未运行：`pgrep -fl CrucixMenu`；被系统折叠：检查菜单栏是否有 `⌃⌥⌘` 隐藏区 |
| 点"启动服务"报"找不到 node" | node 不在 Homebrew / WorkBuddy / PATH 候选路径；手动 `ln -s $(which node) /opt/homebrew/bin/node` |
| 启动后状态一直"HTTP 未就绪" | 服务需 20–30 秒完成首轮 sweep；或 `.env` 配置错误，查看日志 |
| 停止后端口仍被占用 | 极少数情况子进程残留：`lsof -i :3117` 找到 pid 后 `kill -9` |
| `open` 被 Gatekeeper 拦截 | 本机编译无 quarantine 属性，通常不会；若提示，右键 → 打开 |

## 七、验证记录

- 编译：Swift 6.4.2 / arm64，`swiftc -O -target arm64-apple-macosx13.0`（两个 app 均不用 `-parse-as-library`），无 error。
- Bundle：`plutil -lint` OK、Mach-O arm64、无 quarantine。
- 运行：应用常驻，`pgrep` 可见、无崩溃日志、CPU 0%。
- 启停链路：node 解析命中 `/opt/homebrew/bin/node`（v26.14.0）；`node server.mjs` 1 秒 `/api/health`=200；SIGTERM 后 1 秒退出、端口释放（`curl` 返回 000）。
- 辅助功能：System Events 无辅助功能授权，无法通过 AppleScript 模拟菜单点击；核心动作逻辑按同一命令逐项验证通过。
- 图标：`rsvg-convert` 渲染 10 档尺寸 → `iconutil -c icns`，产物 `ic12` 类型、1024×1024，已放入两个 app 的 `Contents/Resources/`。
- 启动台：LaunchServices 注册记录可见 `cn.crucix.menu.launcher` / v1.1.5 / `CFBundleIconFile=CrucixMenu.icns`；`/Applications/CrucixMenu.app` 符号链接本身不单独注册。
- 启动器实测（v1.1.5）：`open "/Applications/Crucix 菜单栏.app"` → 写入自动启动请求 → 打开真实 `.app` → `server.log` 出现 `AUTO-START requested` 与 `===== START … pid=31865` → `/api/health` 2 秒内返回 200 → 打开仪表盘 → 启动器退出；菜单栏应用 PID 31858 常驻。

## 八、版本记录

| 版本 | 构建 | 改动 |
|---|---|---|
| v1.0.0 | 1 | 初版菜单栏应用（启停服务 / 仪表盘 / 日志 / 状态探测）。 |
| v1.1.0 | 2 | 新增 SVG 图标与 `.icns`；新增 `/Applications/Crucix 菜单栏.app` 启动台启动器；版本号写入两个 bundle。 |
| v1.1.1 | 3 | 修复符号链接目标为绝对路径时的错误拼接；改用 `/usr/bin/open` 打开真实应用。 |
| v1.1.2 | 4 | 启动器增加 `~/Library/Logs/CrucixMenu/launcher.log` 诊断日志（路径解析 / 打开状态）。 |
| v1.1.3 | 5 | 修复 Swift 6 下 `@main + NSApplicationDelegate` 未触发 `applicationDidFinishLaunching` 的问题（启动器），改为显式设置 delegate 并 `app.run()`。 |
| v1.1.4 | 6 | 启动器新增"请求启动服务 + 等待 `/api/health` + 自动打开仪表盘"；菜单栏图标旁固定显示 `CX` 文字。 |
| v1.1.5 | 7 | 同因修复**真实菜单栏应用**：`@main` 未触发 delegate 导致状态项未创建（菜单栏看不到图标）；改用显式 main。端到端验证自动启动服务与仪表盘打开成功。 |
