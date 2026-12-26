import AppKit
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let core = Core()
let win = NSWindow(contentRect: NSRect(x: 40, y: 40, width: 800, height: 700), styleMask: [.borderless], backing: .buffered, defer: false)
win.contentView!.addSubview(core.make(NSRect(x: 0, y: 0, width: 390, height: 664)))
win.orderFrontRegardless()
app.run()
