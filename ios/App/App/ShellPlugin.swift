import Foundation
import Capacitor
import WebKit

/// The shell's side of the bridge (the page's: web/src/core/phoneapp.ts), given to every page the web view loads.
/// Capacitor sends pages that aren't the app's own to Safari; listed servers and the offline app are its own too
/// (`shouldOverrideLoad`).
@objc(ShellPlugin)
public class ShellPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShellPlugin"
    public let jsName = "Shell"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "servers", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setServers", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "probe", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "launcher", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "snapshot", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "haptic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "download", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "downloads", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeDownload", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPlace", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takePlaces", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "health", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setHealth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resendHealth", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioLoad", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioPlay", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioPause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioSeek", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioRate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "audioSleep", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "localList", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "localRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "localWrite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "localRemove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "localMove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "localFetch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "localInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "localAnswer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openOffline", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setOffline", returnType: CAPPluginReturnPromise),
    ]

    /// What a widget or a shortcut asked for (AppViewController): `command` or `open`, until the page takes it.
    var waiting: [String: String]?
    /// The server whose page the web view is loading, until it's in (AppViewController's `settled`): one that answers
    /// by sending the app to another site is asking for a sign-in.
    var loading: String?
    /// Show a server's sign-in (AppViewController).
    var asksSignIn: ((String) -> Void)?

    @objc func servers(_ call: CAPPluginCall) {
        var answer: [String: Any] = ["servers": Servers.list.map { ["url": $0.url, "name": $0.name] }]
        if let last = Servers.last { answer["last"] = last }
        call.resolve(answer)
    }

    @objc func setServers(_ call: CAPPluginCall) {
        let given = call.getArray("servers", JSObject.self) ?? []
        Servers.list = given.compactMap { s in
            guard let url = s["url"] as? String, let name = s["name"] as? String else { return nil }
            return Servers.Server(url: url, name: name)
        }
        call.resolve()
    }

    /// Whether a Vaultite server answers at `url`: its web app's manifest names it; or `signin`, a sign-in proxy in front
    /// of it (it sends the request on to sign in, or refuses it, over https), which SignInSheet shows when it's opened.
    @objc func probe(_ call: CAPPluginCall) {
        guard let base = call.getString("url"), let url = URL(string: base + "/manifest.webmanifest") else {
            return call.reject("not a web address")
        }
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        Self.probing.dataTask(with: request) { data, response, error in
            if let error { return call.resolve(["ok": false, "error": Servers.say(error)]) }
            let http = response as? HTTPURLResponse, status = http?.statusCode ?? 0
            let named = data.map { String(decoding: $0, as: UTF8.self).contains("Vaultite") } ?? false
            if status == 200 && named { return call.resolve(["ok": true]) }
            let sent = (300..<400).contains(status) && http?.value(forHTTPHeaderField: "Location") != nil
            if url.scheme == "https" && (sent || status == 401 || status == 403) { return call.resolve(["ok": true, "signin": true]) }
            call.resolve(["ok": false, "error": status == 200 ? "That isn't a Vaultite server" : "It answered \(status)"])
        }.resume()
    }

    /// The probe's session: it looks at a redirect rather than following it.
    private static let probing = URLSession(configuration: .default, delegate: NoRedirects(), delegateQueue: nil)

    /// Load a server's app in place of the page asking (one of the list's), remembered as the last one.
    @objc func open(_ call: CAPPluginCall) {
        guard let address = call.getString("url"), let url = URL(string: address), Servers.knows(url) else {
            return call.reject("not a server in the list")
        }
        Servers.last = address
        Push.shared.tell() // this server sends the notifications now
        let load = {
            _ = self.webView?.load(URLRequest(url: url))
            call.resolve()
        }
        if let given = call.getString("accessLink"), let link = URL(string: given) { Servers.redeem(link, for: url, then: load) }
        else { DispatchQueue.main.async(execute: load) }
    }

    /// Back to the first screen, which this time doesn't open the last server by itself.
    @objc func launcher(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let bridge = self.bridge,
                  let url = URL(string: bridge.config.localURL.absoluteString + "/phone.html?pick") else { return call.reject("no first screen") }
            _ = self.webView?.load(URLRequest(url: url))
            call.resolve()
        }
    }

    /// A picture of what the page shows now, as the screen looks (tabShots.ts keeps one per tab for the tab list).
    /// `x`, `y`, `width`, `height`: the part, in CSS pixels; `scaled`: its width in points. A JPEG data URL.
    @objc func snapshot(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let webView = self.webView else { return call.reject("no web view") }
            let config = WKSnapshotConfiguration()
            if let w = call.getDouble("width"), let h = call.getDouble("height"), w > 0, h > 0 {
                // The page's CSS pixels are the web view's points (no zoom), offset by the content inset (none: "never").
                config.rect = CGRect(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0, width: w, height: h)
            }
            if let scaled = call.getDouble("scaled"), scaled > 0 { config.snapshotWidth = NSNumber(value: scaled) }
            // As it's drawn now: no waiting for the next frame, so it's quick and never catches a transition.
            config.afterScreenUpdates = false
            webView.takeSnapshot(with: config) { image, error in
                guard let image, let data = image.jpegData(compressionQuality: CGFloat(call.getDouble("quality") ?? 0.7)) else {
                    return call.reject(error?.localizedDescription ?? "no picture")
                }
                call.resolve(["url": "data:image/jpeg;base64," + data.base64EncodedString()])
            }
        }
    }

    /// A tap from the Taptic Engine (web/src/core/haptics.ts): `weight` is an impact style, a notification or "selection".
    @objc func haptic(_ call: CAPPluginCall) {
        let weight = call.getString("weight") ?? "light"
        DispatchQueue.main.async {
            switch weight {
            case "selection": UISelectionFeedbackGenerator().selectionChanged()
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "warning": UINotificationFeedbackGenerator().notificationOccurred(.warning)
            case "error": UINotificationFeedbackGenerator().notificationOccurred(.error)
            default:
                let styles: [String: UIImpactFeedbackGenerator.FeedbackStyle] = ["medium": .medium, "heavy": .heavy, "soft": .soft, "rigid": .rigid]
                UIImpactFeedbackGenerator(style: styles[weight] ?? .light).impactOccurred()
            }
            call.resolve()
        }
    }

    /// What's waiting (phoneapp.ts takeLinks), taken once.
    @objc func pending(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let p = self.waiting
            self.waiting = nil
            call.resolve(p ?? [:])
        }
    }

    /// Keep a file on this iPhone (Downloads.swift): `url` its bytes on a server in the list, `path` its vault path.
    @objc func download(_ call: CAPPluginCall) {
        guard let address = call.getString("url"), let url = URL(string: address), Servers.knows(url),
              let path = call.getString("path") else { return call.reject("not a file on a server in the list") }
        let server = url.scheme.map { "\($0)://\(url.host ?? "")\(url.port.map { ":\($0)" } ?? "")" } ?? ""
        Downloads.shared.start(url: url, path: path, title: call.getString("title") ?? (path as NSString).lastPathComponent, server: server)
        call.resolve()
    }

    /// What's kept and what's on its way: `file` is where it is on the phone, `got` and `size` how far it is.
    @objc func downloads(_ call: CAPPluginCall) {
        let items: [[String: Any]] = Downloads.shared.list().map { it in
            var o: [String: Any] = ["path": it.path, "title": it.title, "server": it.server, "size": it.size, "got": it.got, "done": it.done]
            if let f = it.file { o["file"] = f }
            if let e = it.error { o["error"] = e }
            return o
        }
        call.resolve(["items": items])
    }

    @objc func removeDownload(_ call: CAPPluginCall) {
        guard let path = call.getString("path") else { return call.reject("no path") }
        Downloads.shared.remove(path: path)
        call.resolve()
    }

    /// Where playback stopped on the first screen (offline), until the server's page takes it.
    @objc func setPlace(_ call: CAPPluginCall) {
        Downloads.shared.setPlace(call.options as? [String: Any] ?? [:])
        call.resolve()
    }

    @objc func takePlaces(_ call: CAPPluginCall) {
        call.resolve(["places": Downloads.shared.takePlaces()])
    }

    /// Apple Health for the server this page is on (Health.swift): what it's doing, and its switch. `route`: where the
    /// server takes what it reads (after /api/).
    @objc func health(_ call: CAPPluginCall) {
        guard let url = pageServer() else { return call.reject("not a server in the list") }
        Task { call.resolve(await Health.shared.status(url)) }
    }

    @objc func setHealth(_ call: CAPPluginCall) {
        guard let url = pageServer() else { return call.reject("not a server in the list") }
        let on = call.getBool("on") ?? false, route = call.getString("route") ?? ""
        if on && route.isEmpty { return call.reject("no route") }
        Task {
            do {
                try await Health.shared.set(url, on: on, route: route)
                call.resolve(await Health.shared.status(url))
            } catch { call.reject(Servers.say(error)) }
        }
    }

    @objc func resendHealth(_ call: CAPPluginCall) {
        guard let url = pageServer() else { return call.reject("not a server in the list") }
        Health.shared.resend(url)
        call.resolve()
    }

    // ---------- the page's audio, played here (Audio.swift): its changes come back as the event `vaultite:audio`

    @objc func audioLoad(_ call: CAPPluginCall) {
        guard let path = call.getString("path"), let address = call.getString("url"), let url = URL(string: address), Servers.knows(url) else {
            return call.reject("not a file on a server in the list")
        }
        let info = Self.info(call)
        DispatchQueue.main.async {
            Audio.shared.load(path: path, url: url, from: call.getString("from"), t: call.getDouble("t"), rate: Float(call.getDouble("rate") ?? 1),
                              title: info.title, artist: info.artist, album: info.album, artwork: info.artwork, chapters: info.chapters)
            call.resolve(Audio.shared.state())
        }
    }
    @objc func audioPlay(_ call: CAPPluginCall) { onAudio(call) { Audio.shared.play() } }
    @objc func audioPause(_ call: CAPPluginCall) { onAudio(call) { Audio.shared.pause() } }
    @objc func audioStop(_ call: CAPPluginCall) { onAudio(call) { Audio.shared.stop() } }
    @objc func audioState(_ call: CAPPluginCall) { onAudio(call) {} }
    @objc func audioSeek(_ call: CAPPluginCall) {
        let t = call.getDouble("t") ?? 0
        onAudio(call) { Audio.shared.seek(t) }
    }
    @objc func audioRate(_ call: CAPPluginCall) {
        let r = Float(call.getDouble("rate") ?? 1)
        onAudio(call) { Audio.shared.setRate(r) }
    }
    @objc func audioInfo(_ call: CAPPluginCall) {
        let info = Self.info(call)
        onAudio(call) { Audio.shared.describe(title: info.title, artist: info.artist, album: info.album, artwork: info.artwork, chapters: info.chapters) }
    }
    @objc func audioSleep(_ call: CAPPluginCall) {
        let until = call.getDouble("until"), chapter = call.getBool("chapter") ?? false
        onAudio(call) { Audio.shared.sleep(until: until, chapter: chapter) }
    }
    private func onAudio(_ call: CAPPluginCall, _ act: @escaping () -> Void) {
        DispatchQueue.main.async { act(); call.resolve(Audio.shared.state()) }
    }
    private static func info(_ call: CAPPluginCall) -> (title: String, artist: String, album: String, artwork: String?, chapters: [(Double, String)]) {
        let chapters: [(Double, String)] = (call.getArray("chapters", JSObject.self) ?? []).compactMap { c in
            guard let t = c["t"] as? Double ?? (c["t"] as? Int).map(Double.init), let title = c["title"] as? String else { return nil }
            return (t, title)
        }
        return (call.getString("title") ?? "", call.getString("artist") ?? "", call.getString("album") ?? "", call.getString("artwork"), chapters)
    }

    // ---------- the phone's copy of a vault (LocalStore.swift): `area` "vault" or "sync", `vault` its id, paths relative

    @objc func localList(_ call: CAPPluginCall) {
        onStore(call) { store in
            let root = try LocalStore.root(area: call.getString("area"), vault: call.getString("vault"))
            return ["files": store.list(root)]
        }
    }

    @objc func localRead(_ call: CAPPluginCall) {
        onStore(call) { store in
            let root = try LocalStore.root(area: call.getString("area"), vault: call.getString("vault"))
            guard let paths = call.getArray("paths", String.self) else { throw LocalStore.Bad("no paths") }
            return ["files": try store.read(root, paths)]
        }
    }

    @objc func localWrite(_ call: CAPPluginCall) {
        onStore(call) { store in
            let root = try LocalStore.root(area: call.getString("area"), vault: call.getString("vault"))
            let file = try LocalStore.file(root, call.getString("path"))
            guard let data = Data(base64Encoded: call.getString("data") ?? "") else { throw LocalStore.Bad("data isn't base64") }
            return try store.write(file, data, append: call.getBool("append") ?? false)
        }
    }

    @objc func localRemove(_ call: CAPPluginCall) {
        onStore(call) { store in
            let root = try LocalStore.root(area: call.getString("area"), vault: call.getString("vault"))
            try store.remove(root, try LocalStore.file(root, call.getString("path")))
            return [:]
        }
    }

    @objc func localMove(_ call: CAPPluginCall) {
        onStore(call) { store in
            let root = try LocalStore.root(area: call.getString("area"), vault: call.getString("vault"))
            return try store.move(root, try LocalStore.file(root, call.getString("from")), try LocalStore.file(root, call.getString("to")))
        }
    }

    @objc func localFetch(_ call: CAPPluginCall) {
        let store = LocalStore.shared
        let file: URL
        do {
            let root = try LocalStore.root(area: call.getString("area"), vault: call.getString("vault"))
            file = try LocalStore.file(root, call.getString("path"))
        } catch { return call.reject(error.localizedDescription) }
        guard let address = call.getString("url"), let url = URL(string: address), url.scheme == "http" || url.scheme == "https" else {
            return call.reject("not a web address")
        }
        var headers: [String: String] = [:]
        for (k, v) in call.getObject("headers") ?? [:] { if let v = v as? String { headers[k] = v } }
        store.fetch(url, headers: headers, to: file) { result in
            switch result {
            case .success(let info): call.resolve(info)
            case .failure(let error): call.reject(error.localizedDescription)
            }
        }
    }

    /// `free`: bytes there's room for (important usage); `wifi`: on Wi-Fi now; `vaults`: the ids with a copy.
    @objc func localInfo(_ call: CAPPluginCall) {
        onStore(call) { store in store.info() }
    }

    private func onStore(_ call: CAPPluginCall, _ work: @escaping (LocalStore) throws -> [String: Any]) {
        let store = LocalStore.shared
        store.queue.async {
            do { call.resolve(try work(store)) } catch { call.reject(error.localizedDescription) }
        }
    }

    // ---------- the offline app (LocalScheme.swift)

    /// The offline page's answer to a request window.__vaultiteLocal.request was given (`body` base64).
    @objc func localAnswer(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("no id") }
        let status = call.getInt("status") ?? 200
        var headers: [String: String] = [:]
        for (k, v) in call.getObject("headers") ?? [:] {
            if let v = v as? String { headers[k] = v } else if let v = v as? NSNumber { headers[k] = v.stringValue }
        }
        guard (100...599).contains(status) else { return call.reject("not a status") }
        var body = Data()
        if let text = call.getString("body") {
            guard let data = Data(base64Encoded: text) else { return call.reject("body isn't base64") }
            body = data
        }
        DispatchQueue.main.async {
            _ = LocalScheme.shared.answer(id, status: status, headers: headers, body: body)
            call.resolve()
        }
    }

    /// Open the offline app on a vault's copy, in place of this page.
    @objc func openOffline(_ call: CAPPluginCall) {
        guard let vault = call.getString("vault"), LocalStore.valid(vault: vault), let url = LocalStore.offlineURL(vault) else {
            return call.reject("not a vault id")
        }
        LocalStore.offlineVault = vault
        DispatchQueue.main.async {
            _ = self.webView?.load(URLRequest(url: url))
            call.resolve()
        }
    }

    /// Which vault a server's app serves, so the app opens its copy when that server can't be reached. No `vault`: none.
    @objc func setOffline(_ call: CAPPluginCall) {
        guard let server = call.getString("server"), LocalStore.origin(server) != nil else { return call.reject("not a server address") }
        let vault = call.getString("vault")
        if let vault, !LocalStore.valid(vault: vault) { return call.reject("not a vault id") }
        LocalStore.setVault(vault, for: server)
        call.resolve()
    }

    /// The server of the list whose page asks.
    private func pageServer() -> String? {
        var url: URL?
        if Thread.isMainThread { url = webView?.url } else { DispatchQueue.main.sync { url = self.webView?.url } }
        return url.flatMap(Servers.of)?.url
    }

    override public func shouldOverrideLoad(_ navigationAction: WKNavigationAction) -> NSNumber? {
        guard let url = navigationAction.request.url else { return nil }
        let main = navigationAction.targetFrame?.isMainFrame == true
        // (WebKit asks again for a redirect, as `other`, before the load it redirects is in)
        if main, let server = loading, navigationAction.navigationType == .other, !Servers.knows(url), url.scheme != LocalScheme.scheme {
            loading = nil
            DispatchQueue.main.async { self.asksSignIn?(server) }
            return true
        }
        guard Servers.knows(url) || url.scheme == LocalScheme.scheme else { return nil }
        if main && !sameDocument(url) { loading = Servers.of(url)?.url }
        return false // allowed, in the app
    }

    private func sameDocument(_ url: URL) -> Bool {
        guard url.fragment != nil, let now = webView?.url else { return false }
        let bare = { (u: URL) -> String in u.absoluteString.components(separatedBy: "#")[0] }
        return bare(now) == bare(url)
    }
}

/// Leaves a redirect unfollowed: its answer is the 3xx itself.
final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
