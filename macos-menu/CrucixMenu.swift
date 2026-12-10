import AppKit
import Foundation

// MARK: - Configuration
// 菜单栏应用只负责进程的启停与状态显示。所有运行参数（HOST/PORT/AIHOT_*）
// 由项目 .env 决定（server.mjs 经 crucix.config.mjs -> apis/utils/env.mjs 加载），
// 本应用不注入任何会覆盖 .env 的环境变量，避免行为分叉。

enum Config {
    // 代码仓根目录：从 .app 位置动态推导，避免硬编码绝对路径导致项目移动后失效。
    // .app 位于 <工作区>/macos-menu/CrucixMenu.app，向上两级即工作区，其下 crucix/ 为代码仓。
    static var repoRoot: String {
        let bundle = Bundle.main.bundleURL
        let macosMenuDir = bundle.deletingLastPathComponent()
        let workspaceDir = macosMenuDir.deletingLastPathComponent()
        return workspaceDir.appendingPathComponent("crucix").path
    }
    static let serverFile = "server.mjs"
    static let healthURL = URL(string: "http://127.0.0.1:3117/api/health")!
    static let dashboardURL = URL(string: "http://127.0.0.1:3117")!
    static let logDir = NSHomeDirectory() + "/Library/Logs/CrucixMenu"
    static let logFile = logDir + "/server.log"
    static let healthTimeout: TimeInterval = 2.0
    static let startGraceSeconds: TimeInterval = 3.0
    // 启动台启动器通过分布式通知 + 请求文件两条路径请求自动启动服务，
    // 分别覆盖"菜单栏应用已在运行"与"尚未运行"两种情形。
    static let startNotification = "cn.crucix.menu.start"
    static let startRequestFile = NSHomeDirectory() + "/Library/Logs/CrucixMenu/start.requested"
}

// MARK: - Node resolver
// node 可能位于 Homebrew、WorkBuddy 内置运行时或系统路径。逐一探测可执行文件，
// 避免把菜单栏应用绑定到某个会随工具升级而变化的绝对路径。
enum NodeResolver {
    static func resolve() -> String? {
        var candidates: [String] = []
        // WorkBuddy 托管 node 优先。实测 Homebrew 的 Node 26 对 api.stlouisfed.org
        // 的单请求即触发 ERR_HTTP2_STREAM_ERROR（FRED 采集全空），而托管的
        // Node 22 返回 200；故先选托管版本，按 22.x 优先、其余降序排列。
        let wbRoot = NSHomeDirectory() + "/.workbuddy/binaries/node/versions"
        if let dirs = try? FileManager.default.contentsOfDirectory(atPath: wbRoot) {
            let byMajor = { (d: String) -> Int in
                let n = d.split(separator: ".").first.flatMap { Int($0) } ?? 0
                return n == 22 ? 100 : n // Node 22 为本机验证可用的稳定版本
            }
            let sorted = dirs.sorted { a, b in
                let pa = byMajor(a), pb = byMajor(b)
                return pa == pb ? a > b : pa > pb
            }
            for d in sorted {
                candidates.append("\(wbRoot)/\(d)/bin/node")
            }
        }
        // 托管 node 不可用时退回系统 node。
        candidates.append(contentsOf: [
            "/opt/homebrew/bin/node",
            "/usr/local/bin/node",
            "/usr/bin/node",
        ])
        // 最后用 PATH 中的 node。
        if let which = runWhichNode() { candidates.append(which) }

        for c in candidates {
            if FileManager.default.isExecutableFile(atPath: c) { return c }
        }
        return nil
    }

    private static func runWhichNode() -> String? {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/which")
        p.arguments = ["node"]
        let pipe = Pipe()
        p.standardOutput = pipe
        try? p.run()
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        p.waitUntilExit()
        let s = String(data: data, encoding: .utf8)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return s.isEmpty ? nil : s
    }
}

// MARK: - App Delegate
class AppDelegate: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem!
    private var serverProcess: Process?
    private var logHandle: FileHandle?
    private var healthTimer: Timer?
    private var isStarting = false
    private var lastHealthOK = false

    private enum State { case stopped, starting, running }
    private var state: State = .stopped

    func applicationDidFinishLaunching(_ aNotification: Notification) {
        // 纯菜单栏应用：不显示 Dock 图标、不激活为前台应用。
        NSApp.setActivationPolicy(.accessory)

        // 使用可变长度并固定显示 "CX" 文字：即使 SF Symbol 因系统主题/空间问题
        // 不明显，也能在菜单栏稳定看到标识。
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        updateIcon()

        let menu = NSMenu()
        menu.autoenablesItems = false
        statusItem.menu = menu
        rebuildMenu()

        // 定时做健康检查：既反映端口状态，也能发现进程意外退出。
        healthTimer = Timer.scheduledTimer(withTimeInterval: 5.0, repeats: true) { [weak self] _ in
            self?.refresh()
        }
        healthTimer?.tolerance = 1.0
        RunLoop.current.add(healthTimer!, forMode: .common)

        refresh()

        // 启动台启动器可能在应用已运行时请求启动服务。
        DistributedNotificationCenter.default().addObserver(
            forName: NSNotification.Name(Config.startNotification),
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.requestStartIfNeeded()
        }
        // 应用刚启动时，处理启动器写入的请求文件 / 命令行 --start。
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in
            self?.consumeStartRequest()
        }
    }

    func applicationWillTerminate(_ aNotification: Notification) {
        healthTimer?.invalidate()
        // 退出菜单栏应用时，不擅自关闭服务：服务是独立进程，
        // 由用户通过菜单「停止服务」显式控制，避免误关正在进行的采集。
        closeLog()
    }

    // MARK: State / UI
    private func transition(to new: State) {
        guard state != new else { return }
        state = new
        updateIcon()
        rebuildMenu()
    }

    private func updateIcon() {
        guard let button = statusItem.button else { return }
        let symbol: String
        switch state {
        case .stopped:  symbol = "square.stack.3d.up.slash"
        case .starting: symbol = "hourglass"
        case .running:  symbol = "server.rack"
        }
        if #available(macOS 11.0, *) {
            button.image = NSImage(systemSymbolName: symbol, accessibilityDescription: "Crucix 服务")
            button.image?.isTemplate = true
        }
        // 固定文字标识：即便图标被系统折叠或 SF Symbol 在小尺寸下不清晰，
        // 菜单栏仍可见 "CX"。imagePosition 保证图文并排。
        button.title = " CX"
        button.imagePosition = .imageLeft
        button.font = NSFontManager.shared.convert(NSFont.menuBarFont(ofSize: 12), toHaveTrait: .boldFontMask)
        button.toolTip = tooltip()
    }

    private func tooltip() -> String {
        switch state {
        case .stopped:  return "Crucix 服务：未运行\n点击菜单启动"
        case .starting: return "Crucix 服务：启动中…"
        case .running:  return "Crucix 服务：运行中\nhttp://127.0.0.1:3117"
        }
    }

    private func rebuildMenu() {
        let menu = NSMenu()
        menu.autoenablesItems = false

        // 状态行（禁用）
        let statusTitle: String
        switch state {
        case .stopped:  statusTitle = "状态：未运行"
        case .starting: statusTitle = "状态：启动中…"
        case .running:  statusTitle = lastHealthOK ? "状态：运行中 · HTTP 正常" : "状态：进程存活 · HTTP 未就绪"
        }
        let status = NSMenuItem(title: statusTitle, action: nil, keyEquivalent: "")
        status.isEnabled = false
        menu.addItem(status)
        menu.addItem(NSMenuItem.separator())

        let start = NSMenuItem(title: "启动服务", action: #selector(startService), keyEquivalent: "s")
        start.target = self
        start.isEnabled = state == .stopped
        menu.addItem(start)

        let stop = NSMenuItem(title: "停止服务", action: #selector(stopService), keyEquivalent: "t")
        stop.target = self
        stop.isEnabled = state == .running || state == .starting
        menu.addItem(stop)

        menu.addItem(NSMenuItem.separator())

        let dashboard = NSMenuItem(title: "打开仪表盘", action: #selector(openDashboard), keyEquivalent: "o")
        dashboard.target = self
        dashboard.isEnabled = lastHealthOK
        menu.addItem(dashboard)

        let log = NSMenuItem(title: "查看日志", action: #selector(openLog), keyEquivalent: "l")
        log.target = self
        log.isEnabled = true
        menu.addItem(log)

        menu.addItem(NSMenuItem.separator())

        let about = NSMenuItem(title: "关于 / 说明", action: #selector(showAbout), keyEquivalent: "")
        about.target = self
        menu.addItem(about)

        let quit = NSMenuItem(title: "退出菜单栏", action: #selector(quitApp), keyEquivalent: "q")
        quit.target = self
        menu.addItem(quit)

        statusItem.menu = menu
    }

    // MARK: Health / refresh
    private func refresh() {
        // 进程存活判定
        let procAlive = serverProcess.map { $0.isRunning } ?? false
        if !procAlive && serverProcess != nil && !isStarting {
            // 进程已退出：回收句柄与状态。
            closeLog()
            serverProcess = nil
            lastHealthOK = false
            transition(to: .stopped)
        }

        // HTTP 健康检查（仅进程存活时）
        guard let proc = serverProcess, proc.isRunning else {
            if lastHealthOK { lastHealthOK = false; rebuildMenu() }
            return
        }
        var req = URLRequest(url: Config.healthURL)
        req.timeoutInterval = Config.healthTimeout
        URLSession.shared.dataTask(with: req) { [weak self] _, resp, _ in
            let ok = (resp as? HTTPURLResponse)?.statusCode == 200
            DispatchQueue.main.async {
                guard let self = self else { return }
                if self.lastHealthOK != ok {
                    self.lastHealthOK = ok
                    if self.state == .running { self.rebuildMenu() }
                }
            }
        }.resume()
    }

    // MARK: Auto-start from Launchpad launcher
    private func requestStartIfNeeded() {
        guard state == .stopped, !isStarting else { return }
        startService()
    }

    private func consumeStartRequest() {
        let fm = FileManager.default
        let requested = CommandLine.arguments.contains("--start") || fm.fileExists(atPath: Config.startRequestFile)
        if fm.fileExists(atPath: Config.startRequestFile) {
            try? fm.removeItem(atPath: Config.startRequestFile)
        }
        if requested {
            writeLog("AUTO-START requested at \(isoNow())\n")
            requestStartIfNeeded()
        }
    }

    // MARK: Actions
    @objc private func startService() {
        guard state == .stopped, !isStarting else { return }
        guard let node = NodeResolver.resolve() else {
            alert("找不到 node", "未能定位可执行的 node。请检查 Homebrew 或 WorkBuddy 运行时安装。")
            return
        }
        let repo = URL(fileURLWithPath: Config.repoRoot)
        guard FileManager.default.fileExists(atPath: repo.appendingPathComponent(Config.serverFile).path) else {
            alert("路径错误", "未找到 \(Config.repoRoot)/\(Config.serverFile)。请检查 Config.repoRoot 配置。")
            return
        }

        isStarting = true
        transition(to: .starting)

        prepareLog()
        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: node)
        proc.arguments = [Config.serverFile]
        proc.currentDirectoryURL = repo
        // 不修改环境：沿用菜单栏应用继承的环境 + server 内部加载的 .env。
        if let handle = logHandle {
            proc.standardOutput = handle
            proc.standardError = handle
        } else {
            proc.standardOutput = nil
            proc.standardError = nil
        }
        proc.terminationHandler = { [weak self] p in
            DispatchQueue.main.async {
                guard let self = self, self.serverProcess === p else { return }
                self.closeLog()
                self.serverProcess = nil
                self.lastHealthOK = false
                self.isStarting = false
                self.transition(to: .stopped)
                self.notice("服务已退出", "进程退出码 \(p.terminationStatus)。详见日志。")
            }
        }

        do {
            try proc.run()
            serverProcess = proc
            writeLog("\n===== START \(isoNow()) pid=\(proc.processIdentifier) =====\n")
        } catch {
            isStarting = false
            transition(to: .stopped)
            alert("启动失败", "无法启动 node：\(error.localizedDescription)")
            return
        }

        // 给服务一段启动宽限期，随后进入运行态并做首轮健康检查。
        DispatchQueue.main.asyncAfter(deadline: .now() + Config.startGraceSeconds) { [weak self] in
            guard let self = self, self.isStarting else { return }
            self.isStarting = false
            self.transition(to: .running)
            self.refresh()
        }
    }

    @objc private func stopService() {
        guard let proc = serverProcess else { return }
        isStarting = false
        writeLog("\n===== STOP requested \(isoNow()) pid=\(proc.processIdentifier) =====\n")

        if proc.isRunning {
            // terminate() 向进程发 SIGTERM，触发 server 的正常退出路径并释放端口。
            proc.terminate()
            DispatchQueue.main.asyncAfter(deadline: .now() + 3.0) { [weak self] in
                guard let self = self else { return }
                if proc.isRunning {
                    self.writeLog("===== SIGKILL after 3s \(self.isoNow()) =====\n")
                    kill(Int32(proc.processIdentifier), SIGKILL)
                }
            }
        }
        // terminationHandler 会负责把状态切回 stopped。
    }

    @objc private func openDashboard() {
        NSWorkspace.shared.open(Config.dashboardURL)
    }

    @objc private func openLog() {
        prepareLog()
        NSWorkspace.shared.open(URL(fileURLWithPath: Config.logFile))
    }

    @objc private func showAbout() {
        alert("Crucix 菜单栏控制器", """
        Crucix Intelligence Engine 的本机启停控制器。

        • 启动服务：以项目 .env 配置运行 node server.mjs
        • 停止服务：向进程组发 SIGTERM（必要时 SIGKILL）
        • 打开仪表盘：http://127.0.0.1:3117
        • 查看日志：~/Library/Logs/CrucixMenu/server.log

        服务默认仅监听回环地址；如需对外访问请在 .env 显式设置 HOST。
        AIHOT 功能同由 .env 的 AIHOT_ENABLED 控制（默认关闭）。
        """)
    }

    @objc private func quitApp() {
        NSApp.terminate(nil)
    }

    // MARK: Helpers
    private func prepareLog() {
        do {
            try FileManager.default.createDirectory(atPath: Config.logDir, withIntermediateDirectories: true)
            if !FileManager.default.fileExists(atPath: Config.logFile) {
                FileManager.default.createFile(atPath: Config.logFile, contents: nil)
            }
            if logHandle == nil { logHandle = try FileHandle(forWritingTo: URL(fileURLWithPath: Config.logFile)) }
        } catch {
            NSLog("prepareLog failed: \(error)")
        }
    }

    private func writeLog(_ s: String) {
        prepareLog()
        guard let handle = logHandle, let data = s.data(using: .utf8) else { return }
        try? handle.seekToEnd()
        try? handle.write(contentsOf: data)
        try? handle.synchronize()
    }

    private func closeLog() {
        try? logHandle?.close()
        logHandle = nil
    }

    private func isoNow() -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f.string(from: Date())
    }

    private func alert(_ title: String, _ message: String) {
        NSApp.setActivationPolicy(.regular)
        let a = NSAlert()
        a.alertStyle = .informational
        a.messageText = title
        a.informativeText = message
        a.runModal()
        NSApp.setActivationPolicy(.accessory)
    }

    private func notice(_ title: String, _ message: String) {
        let n = NSUserNotification()
        n.title = title
        n.informativeText = message
        NSUserNotificationCenter.default.deliver(n)
    }
}

// 使用显式 main：本机 Swift 6 下 @main + NSApplicationDelegate 未触发
// applicationDidFinishLaunching，导致状态项未创建（菜单栏看不到图标）。
// 显式设置 delegate 后 applicationDidFinishLaunching 正常执行。
let app = NSApplication.shared
let appDelegate = AppDelegate()
app.delegate = appDelegate
app.run()
