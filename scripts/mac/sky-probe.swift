// CI-only macOS WebKit smoke test. No Tauri bridge, real accounts or user data.
import AppKit
import WebKit

final class Probe: NSObject, WKScriptMessageHandler {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let status = message.body as? String else { return }
        if status == "unavailable" {
            print("::warning::This macOS runner has no WebGL 2 context. The interactive sky test was skipped.")
            exit(0)
        }
        print("WKWebView sky probe: " + String(status.prefix(180)))
        exit(status.hasPrefix("PASS ") ? 0 : 1)
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let input = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
let origin = "http://127.0.0.1:" + CommandLine.arguments[1]
let chart = try String(contentsOf: input.appendingPathComponent("probe-chart.json"), encoding: .utf8)
let sky = try String(contentsOf: input.appendingPathComponent("probe-sky.json"), encoding: .utf8)
let test = try String(contentsOfFile: "scripts/mac/sky-probe.js", encoding: .utf8)
let script = "if(location.origin === '" + origin + "') { (" + test + ")(" + chart + "," + sky + ") }"
let config = WKWebViewConfiguration()
config.websiteDataStore = .nonPersistent()
config.userContentController.add(Probe(), name: "skyProbe")
config.userContentController.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
let frame = NSRect(x: 0, y: 0, width: 1360, height: 880)
let window = NSWindow(contentRect: frame, styleMask: [.titled], backing: .buffered, defer: false)
let view = WKWebView(frame: frame, configuration: config)
window.contentView = view
window.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
view.load(URLRequest(url: URL(string: origin + "/")!))
DispatchQueue.main.asyncAfter(deadline: .now() + 80) {
    print("WKWebView sky probe timed out")
    exit(1)
}
app.run()
