// Jürimetre Mac uygulaması: web sürümünü kendi penceresinde açan yerel kabuk.
import Cocoa
import WebKit

let SERVER = URL(string: "https://jurimetre-production.up.railway.app/")!

final class WebWindow: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, NSWindowDelegate {
    let window: NSWindow
    let web: WKWebView
    static var open: [WebWindow] = []

    init(url: URL?, configuration: WKWebViewConfiguration? = nil, title: String = "Jürimetre", size: NSSize = NSSize(width: 1400, height: 900)) {
        let conf = configuration ?? WebWindow.makeConfig()
        web = WKWebView(frame: .zero, configuration: conf)
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                          backing: .buffered, defer: false)
        super.init()
        window.title = title
        window.minSize = NSSize(width: 420, height: 560)
        window.collectionBehavior = [.fullScreenPrimary]
        window.contentView = web
        window.delegate = self
        window.isReleasedWhenClosed = false
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.customUserAgent = nil
        if let url = url { web.load(URLRequest(url: url)) }
        window.center()
        window.setFrameAutosaveName(title == "Jürimetre" ? "AnaPencere" : "")
        window.makeKeyAndOrderFront(nil)
        WebWindow.open.append(self)
    }

    static func makeConfig() -> WKWebViewConfiguration {
        let c = WKWebViewConfiguration()
        c.websiteDataStore = .default()
        c.preferences.isElementFullscreenEnabled = true
        c.preferences.javaScriptCanOpenWindowsAutomatically = true
        c.mediaTypesRequiringUserActionForPlayback = []
        return c
    }

    // Sahne gibi yeni pencere isteyen bağlantılar ayrı pencerede açılır
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = navigationAction.request.url else { return nil }
        if url.host == SERVER.host {
            let w = WebWindow(url: nil, configuration: configuration, title: "Jürimetre Sahne", size: NSSize(width: 1280, height: 760))
            w.web.load(URLRequest(url: url))
            return w.web
        }
        NSWorkspace.shared.open(url)
        return nil
    }

    // Kendi sunucusu dışındaki bağlantılar varsayılan tarayıcıda açılır; CSV indirilir
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = navigationAction.request.url, let host = url.host, host != SERVER.host,
           url.scheme == "https" || url.scheme == "http", navigationAction.targetFrame?.isMainFrame ?? true {
            NSWorkspace.shared.open(url); decisionHandler(.cancel); return
        }
        if navigationAction.shouldPerformDownload { decisionHandler(.download); return }
        decisionHandler(.allow)
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if let r = navigationResponse.response as? HTTPURLResponse,
           let cd = r.value(forHTTPHeaderField: "Content-Disposition"), cd.lowercased().contains("attachment") {
            decisionHandler(.download); return
        }
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let dir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        var dest = dir.appendingPathComponent(suggestedFilename)
        var i = 1
        let base = (suggestedFilename as NSString).deletingPathExtension, ext = (suggestedFilename as NSString).pathExtension
        while FileManager.default.fileExists(atPath: dest.path) { dest = dir.appendingPathComponent("\(base) (\(i)).\(ext)"); i += 1 }
        completionHandler(dest)
    }
    func downloadDidFinish(_ download: WKDownload) {
        NSWorkspace.shared.activateFileViewerSelecting([FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]])
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { showOffline(error) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { showOffline(error) }
    func showOffline(_ error: Error) {
        let e = error as NSError
        if e.code == NSURLErrorCancelled { return }
        let html = "<html><body style='font:16px -apple-system;display:grid;place-items:center;height:90vh;text-align:center;color:#101834'><div><h2>Sunucuya ulaşılamadı</h2><p>İnternet bağlantını kontrol edip yeniden dene.</p><button onclick='location.href=\"\(SERVER.absoluteString)\"' style='font:600 15px -apple-system;padding:12px 22px;border-radius:99px;border:0;background:#4a5ff7;color:#fff'>Yeniden dene</button></div></body></html>"
        web.loadHTMLString(html, baseURL: nil)
    }
    // Sayfanın alert/confirm pencereleri
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = message; a.runModal(); completionHandler()
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "Tamam"); a.addButton(withTitle: "Vazgeç")
        completionHandler(a.runModal() == .alertFirstButtonReturn)
    }
    func windowWillClose(_ notification: Notification) { WebWindow.open.removeAll { $0 === self } }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ n: Notification) {
        buildMenu()
        _ = WebWindow(url: SERVER)
        NSApp.activate(ignoringOtherApps: true)
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { _ = WebWindow(url: SERVER) }
        return true
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    @objc func home() { current()?.web.load(URLRequest(url: SERVER)) }
    @objc func reload() { current()?.web.reload() }
    @objc func back() { current()?.web.goBack() }
    @objc func forward() { current()?.web.goForward() }
    @objc func newWindow() { _ = WebWindow(url: SERVER) }
    @objc func openInBrowser() { if let u = current()?.web.url { NSWorkspace.shared.open(u) } }
    @objc func copyLink() { if let u = current()?.web.url { NSPasteboard.general.clearContents(); NSPasteboard.general.setString(u.absoluteString, forType: .string) } }
    @objc func zoomIn() { if let w = current()?.web { w.pageZoom = min(2, w.pageZoom + 0.1) } }
    @objc func zoomOut() { if let w = current()?.web { w.pageZoom = max(0.5, w.pageZoom - 0.1) } }
    @objc func zoomReset() { current()?.web.pageZoom = 1 }
    @objc func github() { NSWorkspace.shared.open(URL(string: "https://github.com/tumaysolak/jurimetre")!) }
    func current() -> WebWindow? { WebWindow.open.first { $0.window.isKeyWindow } ?? WebWindow.open.last }

    func buildMenu() {
        let main = NSMenu()
        func item(_ t: String, _ s: Selector?, _ k: String = "", _ m: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let i = NSMenuItem(title: t, action: s, keyEquivalent: k); i.keyEquivalentModifierMask = m; return i
        }
        let appM = NSMenu()
        appM.addItem(item("Jürimetre Hakkında", #selector(NSApplication.orderFrontStandardAboutPanel(_:))))
        appM.addItem(.separator())
        appM.addItem(item("Jürimetre'yi Gizle", #selector(NSApplication.hide(_:)), "h"))
        appM.addItem(item("Diğerlerini Gizle", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]))
        appM.addItem(.separator())
        appM.addItem(item("Jürimetre'den Çık", #selector(NSApplication.terminate(_:)), "q"))
        let a = NSMenuItem(); a.submenu = appM; main.addItem(a)

        let fileM = NSMenu(title: "Dosya")
        fileM.addItem(item("Yeni Pencere", #selector(newWindow), "n"))
        fileM.addItem(item("Ana Sayfa", #selector(home), "H", [.command, .shift]))
        fileM.addItem(.separator())
        fileM.addItem(item("Bağlantıyı Kopyala", #selector(copyLink), "l", [.command, .shift]))
        fileM.addItem(item("Tarayıcıda Aç", #selector(openInBrowser), "o", [.command, .shift]))
        fileM.addItem(.separator())
        fileM.addItem(item("Pencereyi Kapat", #selector(NSWindow.performClose(_:)), "w"))
        let f = NSMenuItem(); f.submenu = fileM; main.addItem(f)

        let editM = NSMenu(title: "Düzen")
        editM.addItem(item("Geri Al", Selector(("undo:")), "z"))
        editM.addItem(item("Yinele", Selector(("redo:")), "Z", [.command, .shift]))
        editM.addItem(.separator())
        editM.addItem(item("Kes", #selector(NSText.cut(_:)), "x"))
        editM.addItem(item("Kopyala", #selector(NSText.copy(_:)), "c"))
        editM.addItem(item("Yapıştır", #selector(NSText.paste(_:)), "v"))
        editM.addItem(item("Tümünü Seç", #selector(NSText.selectAll(_:)), "a"))
        let e = NSMenuItem(); e.submenu = editM; main.addItem(e)

        let viewM = NSMenu(title: "Görünüm")
        viewM.addItem(item("Yenile", #selector(reload), "r"))
        viewM.addItem(item("Geri", #selector(back), "["))
        viewM.addItem(item("İleri", #selector(forward), "]"))
        viewM.addItem(.separator())
        viewM.addItem(item("Büyüt", #selector(zoomIn), "+"))
        viewM.addItem(item("Küçült", #selector(zoomOut), "-"))
        viewM.addItem(item("Gerçek Boyut", #selector(zoomReset), "0"))
        viewM.addItem(.separator())
        viewM.addItem(item("Tam Ekran", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]))
        let v = NSMenuItem(); v.submenu = viewM; main.addItem(v)

        let winM = NSMenu(title: "Pencere")
        winM.addItem(item("Küçült", #selector(NSWindow.performMiniaturize(_:)), "m"))
        winM.addItem(item("Büyüt/Küçült", #selector(NSWindow.performZoom(_:))))
        let w = NSMenuItem(); w.submenu = winM; main.addItem(w)
        NSApp.windowsMenu = winM

        let helpM = NSMenu(title: "Yardım")
        helpM.addItem(item("Jürimetre GitHub", #selector(github)))
        let h = NSMenuItem(); h.submenu = helpM; main.addItem(h)
        NSApp.mainMenu = main
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
