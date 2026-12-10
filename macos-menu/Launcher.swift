import AppKit
import Foundation

// Launchpad 启动器：本身是一个真实的 .app（有图标、可被 LaunchServices 注册）。
// 点击后：请求菜单栏应用启动服务 → 等待 /api/health 就绪 → 打开仪表盘 → 自行退出。
// 这样既保留"符号链接 + 原地重编译"的维护方式，又能在启动台显示自定义图标。

private func launcherLog(_ message: String) {
    let dir = NSHomeDirectory() + "/Library/Logs/CrucixMenu"
    try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
    let line = "\(ISO8601DateFormatter().string(from: Date())) \(message)\n"
    guard let data = line.data(using: .utf8) else { return }
    let path = dir + "/launcher.log"
    if let handle = FileHandle(forWritingAtPath: path) {
        handle.seekToEndOfFile()
        handle.write(data)
        try? handle.synchronize()
        handle.closeFile()
    } else {
        try? data.write(to: URL(fileURLWithPath: path))
    }
}

class LauncherAppDelegate: NSObject, NSApplicationDelegate {
    private let symlinkPath = "/Applications/CrucixMenu.app"
    private let startNotification = "cn.crucix.menu.start"
    private let startRequestFile = NSHomeDirectory() + "/Library/Logs/CrucixMenu/start.requested"
    private let healthURL = URL(string: "http://127.0.0.1:3117/api/health")!
    private let dashboardURL = URL(string: "http://127.0.0.1:3117")!

    func applicationDidFinishLaunching(_ notification: Notification) {
        let fm = FileManager.default

        // 1) 请求自动启动服务：文件覆盖"应用尚未运行"，通知覆盖"应用已在运行"。
        try? fm.createDirectory(
            atPath: (startRequestFile as NSString).deletingLastPathComponent,
            withIntermediateDirectories: true
        )
        try? "\(ISO8601DateFormatter().string(from: Date()))\n".write(
            toFile: startRequestFile, atomically: true, encoding: .utf8
        )
        DistributedNotificationCenter.default().post(
            name: NSNotification.Name(startNotification),
            object: nil,
            userInfo: nil
        )
        launcherLog("auto-start requested (file + distributed notification)")

        // 2) 跟随 /Applications 符号链接得到真实 .app 路径。
        // destinationOfSymbolicLink 可能返回绝对路径，直接 appendingPathComponent
        // 会拼成 /Applications/Users/...，必须先判断。
        var targets: [String] = []
        if let dest = try? fm.destinationOfSymbolicLink(atPath: symlinkPath) {
            let resolved: String
            if dest.hasPrefix("/") {
                resolved = dest
            } else {
                resolved = (symlinkPath as NSString).deletingLastPathComponent
                    .appending("/\(dest)")
            }
            targets.append((resolved as NSString).standardizingPath)
        }
        targets.append(symlinkPath)
        launcherLog("targets=\(targets.joined(separator: " | "))")

        var opened = false
        for path in targets {
            var isDirectory: ObjCBool = false
            let exists = fm.fileExists(atPath: path, isDirectory: &isDirectory)
            launcherLog("candidate=\(path) exists=\(exists) isDir=\(isDirectory.boolValue)")
            guard exists, isDirectory.boolValue else { continue }

            let proc = Process()
            proc.executableURL = URL(fileURLWithPath: "/usr/bin/open")
            proc.arguments = [path]
            do {
                try proc.run()
                proc.waitUntilExit()
                launcherLog("open status=\(proc.terminationStatus) path=\(path)")
                if proc.terminationStatus == 0 {
                    opened = true
                    break
                }
            } catch {
                launcherLog("open failed: \(error.localizedDescription) path=\(path)")
                continue
            }
        }

        guard opened else {
            launcherLog("no candidate opened; showing alert")
            let alert = NSAlert()
            alert.messageText = "找不到 CrucixMenu.app"
            alert.informativeText = "请确认 /Applications/CrucixMenu.app 符号链接存在，且指向工作区中的 macos-menu/CrucixMenu.app。"
            alert.alertStyle = .warning
            alert.addButton(withTitle: "好")
            _ = alert.runModal()
            NSApp.terminate(nil)
            return
        }

        // 3) 等服务就绪后打开仪表盘；超时也打开，便于用户看到错误信息。
        let ready = waitForHealth(timeout: 20)
        launcherLog("health ready=\(ready); opening dashboard")
        NSWorkspace.shared.open(dashboardURL)
        NSApp.terminate(nil)
    }

    private func healthOK() -> Bool {
        var request = URLRequest(url: healthURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 1.0)
        request.httpMethod = "GET"
        let semaphore = DispatchSemaphore(value: 0)
        var ok = false
        URLSession.shared.dataTask(with: request) { _, response, _ in
            if let http = response as? HTTPURLResponse, http.statusCode == 200 { ok = true }
            semaphore.signal()
        }.resume()
        _ = semaphore.wait(timeout: .now() + 1.2)
        return ok
    }

    private func waitForHealth(timeout: TimeInterval) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if healthOK() { return true }
            Thread.sleep(forTimeInterval: 0.5)
        }
        return false
    }
}

// 使用显式 main：实测 Swift 6 下 @main + NSApplicationDelegate 在本机
// 不会触发 applicationDidFinishLaunching，显式设置 delegate 后才可靠。
let app = NSApplication.shared
let delegate = LauncherAppDelegate()
app.delegate = delegate
app.run()
