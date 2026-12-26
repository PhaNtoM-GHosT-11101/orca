import UIKit
@objc(HostScene) final class HostScene: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?
  func scene(_ s: UIScene, willConnectTo _: UISceneSession, options _: UIScene.ConnectionOptions) {
    let w = UIWindow(windowScene: s as! UIWindowScene), vc = Host(); w.backgroundColor = .black; w.rootViewController = vc; w.makeKeyAndVisible(); window = w
  }
}
final class Host: UIViewController {
  let core = Core()
  override var prefersStatusBarHidden: Bool { true }
  override var prefersHomeIndicatorAutoHidden: Bool { true }
  override func viewDidLoad() {
    super.viewDidLoad(); view.backgroundColor = .black; UIApplication.shared.isIdleTimerDisabled = true
    let web = core.make(CGRect(x: 0, y: 70, width: 390, height: 664)); web.scrollView.isScrollEnabled = false; view.addSubview(web)
  }
}
@objc(HostApp) final class HostApp: UIResponder, UIApplicationDelegate {}
UIApplicationMain(CommandLine.argc, CommandLine.unsafeArgv, nil, "HostApp")
