import UIKit
import WebKit

/// Which top-level navigations a sign-in through a server's proxy follows (SECURITY.md, "A sign-in proxy"): the rules of
/// electron/remotesignin.ts, whose tests walk them. Only https sites, a few at most, until the server's app answers.
struct SignInFlow {
    static let maxSites = 4
    enum Hop { case app, signIn, stop(String) }

    let server: String
    private(set) var sites: [String] = []

    init(server: URL) { self.server = Self.origin(server) ?? "" }

    static func origin(_ url: URL) -> String? {
        guard let scheme = url.scheme?.lowercased(), let host = url.host?.lowercased() else { return nil }
        return "\(scheme)://\(host):\(url.port ?? (scheme == "https" ? 443 : 80))"
    }

    mutating func hop(_ url: URL) -> Hop {
        guard let origin = Self.origin(url) else { return .stop("The sign-in went to \(url.absoluteString), which isn't a web address") }
        if origin == server { return .app }
        guard url.scheme?.lowercased() == "https", url.user == nil, url.password == nil, let host = url.host else {
            return .stop("The sign-in went to \(url.scheme ?? "")://\(url.host ?? ""), which isn't a plain https address")
        }
        if !sites.contains(origin) {
            if sites.count >= Self.maxSites { return .stop("The sign-in went through more than \(Self.maxSites) sites (\(host) was one more)") }
            sites.append(origin)
        }
        return .signIn
    }

    /// The server's app itself answered: the sign-in is done.
    func done(_ response: URLResponse) -> Bool {
        guard let http = response as? HTTPURLResponse, let url = http.url, Self.origin(url) == server else { return false }
        return (200..<300).contains(http.statusCode) && (url.path.isEmpty || url.path == "/" || url.path == "/index.html")
    }
}

/// A server's sign-in proxy, in a sheet of its own: a web view with no bridge (the app's gives every page it shows the
/// shell's methods), sharing the app's cookies, so the proxy's session is the app's. The bar names the site being signed
/// in at, which the page can't change.
final class SignInSheet: UIViewController, WKNavigationDelegate, WKUIDelegate {
    enum Done { case signedIn, cancelled, stopped(String) }

    private let server: URL
    private var flow: SignInFlow
    private let finished: (Done) -> Void
    private var over = false
    private let web: WKWebView = {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        return WKWebView(frame: .zero, configuration: config)
    }()
    private let site = UILabel()

    init(server: URL, finished: @escaping (Done) -> Void) {
        self.server = server
        self.flow = SignInFlow(server: server)
        self.finished = finished
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { nil }

    override func loadView() { view = web }

    override func viewDidLoad() {
        super.viewDidLoad()
        web.navigationDelegate = self
        web.uiDelegate = self
        navigationItem.prompt = "Signing in to \(server.host ?? "your server")"
        navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .cancel, primaryAction: UIAction { [weak self] _ in self?.finish(.cancelled) })
        let lock = UIImageView(image: UIImage(systemName: "lock.fill"))
        lock.tintColor = .secondaryLabel
        lock.preferredSymbolConfiguration = UIImage.SymbolConfiguration(textStyle: .footnote)
        site.font = .preferredFont(forTextStyle: .headline)
        site.lineBreakMode = .byTruncatingHead
        let title = UIStackView(arrangedSubviews: [lock, site])
        title.spacing = 4
        title.alignment = .center
        navigationItem.titleView = title
        show(server)
        web.load(URLRequest(url: server))
    }

    private func show(_ url: URL?) {
        site.text = url?.host ?? ""
        site.accessibilityLabel = "Signing in at \(site.text ?? "")"
        navigationItem.titleView?.sizeToFit()
    }

    private func finish(_ done: Done) {
        guard !over else { return }
        over = true
        web.stopLoading()
        dismiss(animated: true) { self.finished(done) }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard navigationAction.targetFrame?.isMainFrame == true, let url = navigationAction.request.url else { return decisionHandler(.allow) }
        switch flow.hop(url) {
        case .app, .signIn: decisionHandler(.allow)
        case .stop(let why):
            decisionHandler(.cancel)
            finish(.stopped(why))
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if navigationResponse.isForMainFrame && flow.done(navigationResponse.response) {
            decisionHandler(.cancel)
            return finish(.signedIn)
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { show(webView.url) }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }

    private func failed(_ error: Error) {
        let e = error as NSError
        // (-999: another load took over; WebKit's 102: a load this sheet's policy cancelled)
        if (e.domain == NSURLErrorDomain && e.code == NSURLErrorCancelled) || (e.domain == "WebKitErrorDomain" && e.code == 102) { return }
        finish(.stopped(Servers.say(error)))
    }

    /// A new window (a link to the provider's help, its terms): in Safari, never here.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, url.scheme == "https", navigationAction.navigationType == .linkActivated { UIApplication.shared.open(url) }
        return nil
    }
}

extension Servers {
    /// The web view's cookies for the servers in the list (a proxy's session), copied where the app's own requests and
    /// the share extension's find them: never another site's.
    static func keepCookies() {
        let hosts = list.compactMap { URL(string: $0.url)?.host?.lowercased() }
        WKWebsiteDataStore.default().httpCookieStore.getAllCookies { all in
            for c in all {
                let domain = c.domain.lowercased(), bare = domain.hasPrefix(".") ? String(domain.dropFirst()) : domain
                if hosts.contains(where: { $0 == bare || $0.hasSuffix("." + bare) }) { cookies.setCookie(c) }
            }
        }
    }
}

extension Servers {
    /// A sign-in proxy's access link for `server` (its own address, https), asked with no page to show it: nothing of it
    /// is kept but the cookies the proxy sets for the server. Redirects are followed only on the server's address.
    static func redeem(_ link: URL, for server: URL, then: @escaping () -> Void) {
        let origin = SignInFlow.origin(server), store = WKWebsiteDataStore.default().httpCookieStore
        let session = URLSession(configuration: .ephemeral, delegate: NoRedirects(), delegateQueue: nil)
        func finish() {
            session.finishTasksAndInvalidate()
            DispatchQueue.main.async { keepCookies(); then() }
        }
        func ask(_ at: URL, _ hops: Int) {
            guard hops < SignInFlow.maxSites, at.scheme == "https", SignInFlow.origin(at) == origin else { return finish() }
            session.dataTask(with: URLRequest(url: at, cachePolicy: .reloadIgnoringLocalAndRemoteCacheData, timeoutInterval: 15)) { _, response, _ in
                guard let http = response as? HTTPURLResponse else { return finish() }
                let got = HTTPCookie.cookies(withResponseHeaderFields: http.allHeaderFields as? [String: String] ?? [:], for: at)
                let next = (300..<400).contains(http.statusCode) ? http.value(forHTTPHeaderField: "Location").flatMap { URL(string: $0, relativeTo: at)?.absoluteURL } : nil
                DispatchQueue.main.async {
                    let set = DispatchGroup()
                    for c in got { set.enter(); store.setCookie(c) { set.leave() } }
                    set.notify(queue: .main) { if let next { ask(next, hops + 1) } else { finish() } }
                }
            }.resume()
        }
        ask(link, 0)
    }
}
