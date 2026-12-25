// Writes targets/widget/BayitIconPictures.swift from assets/widget-icons/*.png:
// the pictures of the apps whose icon is a picture (salary), so the widgets,
// the lock screen and the Dynamic Island can show the app's own icon.
//
// Each picture comes in a few sizes (name-<pixels>.png). A Live Activity may
// fail to start when a picture is bigger than where it is drawn, so the
// widget picks the biggest size that still fits (BayitIconPictures.picture).
// The pictures are in the Swift file itself, so the widget target needs no
// resources (see salaryapp-ios-plugin-targets: every file the plugin adds
// must have a unique name).
//
// Run again after changing a picture: node scripts/make-widget-icons.js
// To make the sizes from src/apps/salary/assets/icon.png:
//   python3 -c "from PIL import Image; im=Image.open('src/apps/salary/assets/icon.png').convert('RGB'); [im.resize((p,p),Image.LANCZOS).save(f'assets/widget-icons/salary-{p}.png') for p in (48,66,90,114)]"
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const dir = path.join(root, "assets/widget-icons");

const pictures = {};
for (const file of fs.readdirSync(dir).sort()) {
  const m = /^([a-z0-9]+)-(\d+)\.png$/.exec(file);
  if (!m) continue;
  (pictures[m[1]] = pictures[m[1]] || []).push({ px: Number(m[2]), b64: fs.readFileSync(path.join(dir, file)).toString("base64") });
}

const lines = [];
for (const name of Object.keys(pictures).sort()) {
  const sizes = pictures[name].sort((a, b) => a.px - b.px);
  lines.push(`    "${name}": [`);
  for (const s of sizes) lines.push(`      (${s.px}, "${s.b64}"),`);
  lines.push("    ],");
}

const swift = `// Made by scripts/make-widget-icons.js from assets/widget-icons. Do not edit.
import UIKit

enum BayitIconPictures {
  /// name: [(pixels, PNG as base64)], smallest first.
  private static let all: [String: [(Int, String)]] = [
${lines.join("\n")}
  ]

  private static let lock = NSLock()
  private static var made: [String: UIImage] = [:]

  /// The picture \`name\` for an icon \`points\` wide: the biggest size that
  /// fits at 3x, or the smallest one. Nil when there is no such picture.
  static func picture(_ name: String?, points: CGFloat) -> UIImage? {
    guard let name = name, let sizes = all[name], let first = sizes.first else { return nil }
    let fits = sizes.last { CGFloat($0.0) <= points * 3 } ?? first
    let key = "\\(name)-\\(fits.0)"
    lock.lock()
    defer { lock.unlock() }
    if let image = made[key] { return image }
    guard let data = Data(base64Encoded: fits.1), let image = UIImage(data: data, scale: 3) else { return nil }
    made[key] = image
    return image
  }
}
`;
fs.writeFileSync(path.join(root, "targets/widget/BayitIconPictures.swift"), swift);
console.log("wrote targets/widget/BayitIconPictures.swift:", Object.keys(pictures).join(", "));
