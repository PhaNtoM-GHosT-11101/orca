import WebKit
import Metal
/// argv: <engine before|after> <mode> <dir>. Page results go to files; host requests are answered by run.mjs.
final class Core: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
  let dir: URL, engine: String, mode: String
  var web: WKWebView!
  var seq = 0
  override init() {
    let a = ProcessInfo.processInfo.arguments
    engine = a[1]; mode = a[2]; dir = URL(fileURLWithPath: a[3])
    super.init()
  }
  func make(_ frame: CGRect) -> WKWebView {
    let c = WKWebViewConfiguration()
    c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "host")
    let r = Bundle.main.resourceURL!
    func js(_ n: String) -> String { try! String(contentsOf: r.appendingPathComponent(n), encoding: .utf8) }
    let pre = "window.__MODE=\"\(mode)\";window.__ENGINE=\"\(engine)\";"
    c.userContentController.addUserScript(WKUserScript(source: pre + js("hooks.js"), injectionTime: .atDocumentStart, forMainFrameOnly: true))
    c.userContentController.addUserScript(WKUserScript(source: js("fixtures.js") + js("driver.js"), injectionTime: .atDocumentEnd, forMainFrameOnly: true))
    web = WKWebView(frame: frame, configuration: c)
    web.navigationDelegate = self
    put("metal.txt", Data((MTLCreateSystemDefaultDevice()?.name ?? "no metal device").utf8))
    web.loadHTMLString(js(engine + ".html"), baseURL: nil)
    return web
  }
  func put(_ n: String, _ d: Data) { try! d.write(to: dir.appendingPathComponent(n), options: .atomic) }
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { put("webcontent-terminated.txt", Data("yes".utf8)) }
  func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
    let b = m.body as! [String: Any]
    switch b["t"] as! String {
    case "file":
      let s = b["data"] as! String
      put(b["name"] as! String, (b["b64"] as? Bool ?? false) ? Data(base64Encoded: s)! : Data(s.utf8)); replyHandler("ok", nil)
    case "size":
      web.frame = CGRect(x: web.frame.minX, y: web.frame.minY, width: b["w"] as! Double, height: b["h"] as! Double); replyHandler("ok", nil)
    case "snapshot":
      web.takeSnapshot(with: nil) { img, e in
        #if os(macOS)
        if let t = img?.tiffRepresentation, let p = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) { self.put(b["name"] as! String, p) }
        #endif
        replyHandler("ok", nil)
      }
    default:
      seq += 1; let n = seq
      put("req-\(n).json", try! JSONSerialization.data(withJSONObject: b))
      let res = dir.appendingPathComponent("res-\(n).txt")
      Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { t in
        guard let s = try? String(contentsOf: res, encoding: .utf8) else { return }
        t.invalidate(); replyHandler(s, nil)
      }
    }
  }
}
