// Each app's icon picture, copied into the App Group so the widgets, the
// lock screen and the Live Activities can show it (they can't open בית's
// own files). Used for .ipa apps, whose icon is a picture; apps built in
// בית are drawn by the widget from their emoji and color.
//
// JSON in: { "<app id>": "file:///…/icon.png" }. Every picture is redrawn at
// 120x120 (small enough for a widget, and .ipa icons may be in Apple's
// own PNG variant), written only when it changed. Pictures of apps that are
// gone are removed. Reloads the "אפליקציות בית" widget when anything changed.
import Foundation
import UIKit
#if canImport(WidgetKit)
import WidgetKit
#endif

enum BayitAppIconFiles {
  static let pixels: CGFloat = 120

  static func save(_ json: String) -> Bool {
    guard let raw = json.data(using: .utf8),
      let map = (try? JSONSerialization.jsonObject(with: raw)) as? [String: String],
      let folder = SalarySharedGroup.appIconURL("x")?.deletingLastPathComponent()
    else { return false }
    let fm = FileManager.default
    try? fm.createDirectory(at: folder, withIntermediateDirectories: true)
    var changed = false
    var keep = Set<String>()
    for (id, source) in map {
      let name = SalarySharedGroup.appIconFileName(id)
      keep.insert(name)
      let path = source.hasPrefix("file:") ? (URL(string: source)?.path ?? "") : source
      guard !path.isEmpty, let image = UIImage(contentsOfFile: path), let png = small(image) else { continue }
      let dest = folder.appendingPathComponent(name)
      if (try? Data(contentsOf: dest)) == png { continue }
      do {
        try png.write(to: dest, options: .atomic)
        changed = true
      } catch {
        NSLog("BayitAppIconFiles: could not save the icon of \(id): \(error)")
      }
    }
    for file in (try? fm.contentsOfDirectory(atPath: folder.path)) ?? [] where !keep.contains(file) {
      try? fm.removeItem(at: folder.appendingPathComponent(file))
      changed = true
    }
    #if canImport(WidgetKit)
    if changed, #available(iOS 14.0, *) {
      WidgetCenter.shared.reloadTimelines(ofKind: "BayitApps")
    }
    #endif
    return true
  }

  private static func small(_ image: UIImage) -> Data? {
    let size = CGSize(width: pixels, height: pixels)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = false
    return UIGraphicsImageRenderer(size: size, format: format).pngData { _ in
      image.draw(in: CGRect(origin: .zero, size: size))
    }
  }
}
