// בית in the phone's share menu. Whatever is shared (text, a link, pictures,
// files) is saved in the App Group's Inbox folder, and בית is opened to ask
// which of its apps gets it (src/bayit/hooks/useMiniAppLinks.js,
// BayitSystem.takeShared). Nothing leaves the phone.
//
// Opening בית from here is not something iOS promises an extension: when it
// doesn't open, the card says so, and בית picks the share up the next time
// it opens.
import UIKit
import UniformTypeIdentifiers

@objc(BayitShareViewController)
final class BayitShareViewController: UIViewController {
  private let card = UIView()
  private let titleLabel = UILabel()
  private let detailLabel = UILabel()
  private let openButton = UIButton(type: .system)
  private var shareId = ""
  private var started = false

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = UIColor.black.withAlphaComponent(0.25)
    card.backgroundColor = .systemBackground
    card.layer.cornerRadius = 22
    card.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(card)

    titleLabel.text = "שולחים לבית…"
    titleLabel.font = .systemFont(ofSize: 19, weight: .bold)
    titleLabel.textAlignment = .center
    detailLabel.text = ""
    detailLabel.font = .systemFont(ofSize: 15)
    detailLabel.textColor = .secondaryLabel
    detailLabel.numberOfLines = 0
    detailLabel.textAlignment = .center
    openButton.setTitle("פתיחת בית", for: .normal)
    openButton.titleLabel?.font = .systemFont(ofSize: 17, weight: .semibold)
    openButton.isHidden = true
    openButton.addTarget(self, action: #selector(openTapped), for: .touchUpInside)
    let close = UIButton(type: .system)
    close.setTitle("סגירה", for: .normal)
    close.addTarget(self, action: #selector(closeTapped), for: .touchUpInside)

    let stack = UIStackView(arrangedSubviews: [titleLabel, detailLabel, openButton, close])
    stack.axis = .vertical
    stack.spacing = 12
    stack.translatesAutoresizingMaskIntoConstraints = false
    card.addSubview(stack)
    NSLayoutConstraint.activate([
      card.centerXAnchor.constraint(equalTo: view.centerXAnchor),
      card.centerYAnchor.constraint(equalTo: view.centerYAnchor),
      card.widthAnchor.constraint(equalTo: view.widthAnchor, multiplier: 0.82),
      stack.topAnchor.constraint(equalTo: card.topAnchor, constant: 22),
      stack.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -16),
      stack.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 18),
      stack.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -18),
    ])
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    guard !started else { return }
    started = true
    collect { [weak self] count in
      guard let self = self else { return }
      if count == 0 {
        self.titleLabel.text = "אין מה לשלוח"
        self.detailLabel.text = "לא נמצא כאן טקסט, קישור, תמונה או קובץ."
        return
      }
      self.titleLabel.text = "נשמר בבית"
      if self.openBayit() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.finish() }
      } else {
        self.detailLabel.text = "פותחים את בית ובוחרים לאיזו אפליקציה לשלוח."
        self.openButton.isHidden = false
      }
    }
  }

  @objc private func openTapped() {
    if openBayit() { finish() }
  }

  @objc private func closeTapped() {
    finish()
  }

  private func finish() {
    extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
  }

  // MARK: Opening בית

  private func openBayit() -> Bool {
    guard let url = URL(string: "salarypro://share?id=\(shareId)") else { return false }
    // Up the responder chain to the application, then its open(_:options:completionHandler:),
    // called by name because extensions may not use UIApplication directly.
    var responder: UIResponder? = self
    let selector = NSSelectorFromString("openURL:options:completionHandler:")
    while let r = responder {
      if r is UIApplication, r.responds(to: selector) {
        typealias Open = @convention(c) (AnyObject, Selector, NSURL, NSDictionary, AnyObject?) -> Void
        let imp = r.method(for: selector)
        let open = unsafeBitCast(imp, to: Open.self)
        open(r, selector, url as NSURL, NSDictionary(), nil)
        return true
      }
      responder = r.next
    }
    return false
  }

  // MARK: Saving what was shared

  private struct Item {
    var kind: String
    var text: String? = nil
    var url: String? = nil
    var file: String? = nil
    var name: String? = nil
    var mime: String? = nil
    var size: Int? = nil

    var json: [String: Any] {
      var d: [String: Any] = ["kind": kind]
      if let text = text { d["text"] = text }
      if let url = url { d["url"] = url }
      if let file = file { d["file"] = file }
      if let name = name { d["name"] = name }
      if let mime = mime { d["mime"] = mime }
      if let size = size { d["size"] = size }
      return d
    }
  }

  private func inboxFolder() -> URL? {
    guard let group = SalarySharedGroup.resolve(),
          let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    else { return nil }
    let stamp = String(format: "%013.0f", Date().timeIntervalSince1970 * 1000)
    shareId = "\(stamp)-\(UUID().uuidString.prefix(8))"
    let folder = container.appendingPathComponent("Inbox", isDirectory: true).appendingPathComponent(shareId, isDirectory: true)
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    return folder
  }

  private func collect(_ done: @escaping (Int) -> Void) {
    guard let folder = inboxFolder() else {
      titleLabel.text = "אין גישה לבית"
      detailLabel.text = "ההתקנה לא אפשרה שיתוף נתונים (App Group)."
      return
    }
    let providers = (extensionContext?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
    var items = [Item?](repeating: nil, count: providers.count)
    let lock = NSLock()
    let group = DispatchGroup()
    let fm = FileManager.default

    func keepFile(_ src: URL, index: Int, type: UTType?) -> Item? {
      let name = src.lastPathComponent.isEmpty ? "file-\(index)" : src.lastPathComponent
      let safe = "\(index)-\(name)"
      let dest = folder.appendingPathComponent(safe)
      try? fm.removeItem(at: dest)
      guard (try? fm.copyItem(at: src, to: dest)) != nil else { return nil }
      let t = type ?? UTType(filenameExtension: src.pathExtension)
      let size = (try? fm.attributesOfItem(atPath: dest.path)[.size] as? NSNumber)?.intValue
      let isImage = t?.conforms(to: .image) ?? false
      return Item(kind: isImage ? "image" : "file", file: safe, name: name, mime: t?.preferredMIMEType, size: size)
    }

    for (i, p) in providers.enumerated() {
      group.enter()
      // The loaders answer on their own threads.
      let finish = { (item: Item?) in
        lock.lock()
        items[i] = item
        lock.unlock()
        group.leave()
      }
      if p.hasItemConformingToTypeIdentifier(UTType.url.identifier) && !p.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
        p.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { value, _ in
          let url = (value as? URL) ?? (value as? NSURL).map { $0 as URL }
          finish(url.map { Item(kind: "url", url: $0.absoluteString) })
        }
      } else if let type = [UTType.image, .movie, .pdf, .data, .item].first(where: { p.hasItemConformingToTypeIdentifier($0.identifier) && !p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) }) {
        p.loadFileRepresentation(forTypeIdentifier: type.identifier) { url, _ in
          guard let url = url else {
            finish(nil)
            return
          }
          let declared = p.registeredTypeIdentifiers.compactMap { UTType($0) }.first { $0.conforms(to: type) }
          finish(keepFile(url, index: i, type: declared ?? type))
        }
      } else if p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
        p.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { value, _ in
          let text = (value as? String) ?? (value as? NSAttributedString)?.string
          finish(text.map { Item(kind: "text", text: $0) })
        }
      } else {
        finish(nil)
      }
    }

    group.notify(queue: .main) {
      let kept = items.compactMap { $0 }
      if kept.isEmpty {
        try? fm.removeItem(at: folder)
        done(0)
        return
      }
      let share: [String: Any] = [
        "id": self.shareId,
        "at": Int(Date().timeIntervalSince1970 * 1000),
        "items": kept.map { $0.json },
      ]
      if let data = try? JSONSerialization.data(withJSONObject: share) {
        try? data.write(to: folder.appendingPathComponent("share.json"))
      }
      done(kept.count)
    }
  }
}
