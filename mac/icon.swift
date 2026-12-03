// 1024x1024 uygulama simgesi çizer: mavi kare üzerinde renkli sütunlar
import Cocoa
let s: CGFloat = 1024
let img = NSImage(size: NSSize(width: s, height: s))
img.lockFocus()
let inset: CGFloat = 100, side = s - inset * 2
let bg = NSBezierPath(roundedRect: NSRect(x: inset, y: inset, width: side, height: side), xRadius: 185, yRadius: 185)
NSColor(srgbRed: 0.29, green: 0.37, blue: 0.97, alpha: 1).setFill(); bg.fill()
let cols: [(CGFloat, CGFloat, CGFloat, CGFloat)] = [(1.0, 0.435, 0.639, 0.42), (1.0, 0.788, 0.235, 0.62), (0.122, 0.722, 0.561, 0.50), (1, 1, 1, 0.74)]
let w: CGFloat = 112, gap: CGFloat = 44, total = 4 * w + 3 * gap, x0 = (s - total) / 2, yb: CGFloat = 250
for (i, c) in cols.enumerated() {
    NSColor(srgbRed: c.0, green: c.1, blue: c.2, alpha: 1).setFill()
    let h = (side - 300) * c.3
    NSBezierPath(roundedRect: NSRect(x: x0 + CGFloat(i) * (w + gap), y: yb, width: w, height: h), xRadius: 34, yRadius: 34).fill()
}
img.unlockFocus()
let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
