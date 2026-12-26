// The game in a window of its own. Every file comes from inside the app, so it needs no connection.
import Cocoa
import UniformTypeIdentifiers
import WebKit

let home = URL(string: "cadence://game/index.html")!

final class Files: NSObject, WKURLSchemeHandler {
    let root = Bundle.main.resourceURL!.appendingPathComponent("game").standardizedFileURL

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url!
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!)
            task.didFinish()
            return
        }
        let type = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let headers = ["Content-Type": type, "Content-Length": String(data.count), "Cache-Control": "no-store"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class Window: NSWindow {
    // Keys the page has already used would otherwise come back here and beep.
    override func keyDown(with event: NSEvent) {}
}

final class Game: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var window: Window!
    var view: WKWebView!

    func applicationDidFinishLaunching(_ notification: Notification) {
        let setup = WKWebViewConfiguration()
        setup.setURLSchemeHandler(Files(), forURLScheme: "cadence")
        setup.mediaTypesRequiringUserActionForPlayback = []
        view = WKWebView(frame: .zero, configuration: setup)
        view.navigationDelegate = self
        view.uiDelegate = self
        view.underPageBackgroundColor = NSColor(red: 0.063, green: 0.098, blue: 0.145, alpha: 1)
        window = Window(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 800), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "cadence."
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = view.underPageBackgroundColor
        window.titlebarAppearsTransparent = true
        window.minSize = NSSize(width: 480, height: 480)
        window.collectionBehavior = .fullScreenPrimary
        window.contentView = view
        window.center()
        window.setFrameAutosaveName("game")
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(view)
        NSApp.activate()
        view.load(URLRequest(url: home))
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    // Links in the credits open in the browser; saved pictures go to Downloads.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { return decisionHandler(.download) }
        guard let url = action.request.url, url.scheme?.hasPrefix("http") == true else { return decisionHandler(.allow) }
        NSWorkspace.shared.open(url)
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, url.scheme?.hasPrefix("http") == true { NSWorkspace.shared.open(url) }
        return nil
    }

    // Choosing music to import, or a performance or chart someone sent.
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.beginSheetModal(for: window) { answer in completionHandler(answer == .OK ? panel.urls : nil) }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.load(URLRequest(url: home))
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping @MainActor (URL?) -> Void) {
        let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let name = suggestedFilename as NSString
        var file = folder.appendingPathComponent(suggestedFilename)
        var copy = 2
        while FileManager.default.fileExists(atPath: file.path) {
            file = folder.appendingPathComponent("\(name.deletingPathExtension) \(copy).\(name.pathExtension)")
            copy += 1
        }
        completionHandler(file)
    }
}

func menus() -> NSMenu {
    let bar = NSMenu()
    func add(_ title: String, _ items: [(String, Selector, String, NSEvent.ModifierFlags)]) {
        let menu = NSMenu(title: title)
        for (name, action, key, flags) in items {
            menu.addItem(withTitle: name, action: action, keyEquivalent: key).keyEquivalentModifierMask = flags
        }
        let holder = NSMenuItem()
        holder.submenu = menu
        bar.addItem(holder)
    }
    add("cadence.", [
        ("About cadence.", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), "", []),
        ("Hide cadence.", #selector(NSApplication.hide(_:)), "h", .command),
        ("Quit cadence.", #selector(NSApplication.terminate(_:)), "q", .command),
    ])
    add("Edit", [
        ("Undo", Selector(("undo:")), "z", .command),
        ("Redo", Selector(("redo:")), "z", [.command, .shift]),
        ("Cut", #selector(NSText.cut(_:)), "x", .command),
        ("Copy", #selector(NSText.copy(_:)), "c", .command),
        ("Paste", #selector(NSText.paste(_:)), "v", .command),
        ("Select All", #selector(NSText.selectAll(_:)), "a", .command),
    ])
    add("Window", [
        ("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m", .command),
        ("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ("Close", #selector(NSWindow.performClose(_:)), "w", .command),
    ])
    return bar
}

let app = NSApplication.shared
let game = Game()
app.delegate = game
app.mainMenu = menus()
app.setActivationPolicy(.regular)
app.run()
