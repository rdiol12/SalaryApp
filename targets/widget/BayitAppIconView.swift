// An app's own icon, as the בית home screen draws it: its picture (salary,
// .ipa apps) or its emoji on a rounded square of its color. Used by the home screen
// and lock screen widgets and by the Live Activities (lock screen and
// Dynamic Island), so every app shows itself the same way everywhere.
import SwiftUI
import UIKit
import WidgetKit

struct BayitAppIcon: View {
  var emoji: String = ""
  /// The icon's background, "#RRGGBB".
  var color: String? = nil
  /// A picture in BayitIconPictures.swift ("salary"), drawn instead of the emoji.
  var picture: String? = nil
  var size: CGFloat = 34
  /// Draw the picture as shapes instead of the PNG. The Dynamic Island showed
  /// the PNG as an empty square (build after PR 164) while the lock screen
  /// showed it fine, so the island draws it this way.
  var drawn: Bool = false

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: size * 0.225, style: .continuous)
    if drawn && picture == "salary" {
      SalaryIconDrawn(size: size)
    } else if let image = BayitIconPictures.picture(picture, points: size) ?? Self.file(picture) {
      Image(uiImage: image)
        .resizable()
        .interpolation(.high)
        .aspectRatio(contentMode: .fill)
        .frame(width: size, height: size)
        .clipShape(shape)
    } else {
      ZStack {
        shape.fill(Color(hex: color) ?? Palette.accent)
        Text(emoji.isEmpty ? "📱" : emoji)
          .font(.system(size: size * 0.58))
          .minimumScaleFactor(0.5)
          .lineLimit(1)
      }
      .frame(width: size, height: size)
    }
  }
}

/// The salary icon (src/apps/salary/assets/icon.png) made of shapes: a dark
/// to blue square, a white circle and the ₪ sign.
struct SalaryIconDrawn: View {
  let size: CGFloat

  var body: some View {
    ZStack {
      RoundedRectangle(cornerRadius: size * 0.225, style: .continuous)
        .fill(LinearGradient(
          colors: [Color(red: 10 / 255, green: 31 / 255, blue: 61 / 255),
                   Color(red: 21 / 255, green: 78 / 255, blue: 138 / 255)],
          startPoint: .top, endPoint: .bottom))
      Circle()
        .fill(Color.white)
        .frame(width: size * 0.66, height: size * 0.66)
      Image(systemName: "shekelsign")
        .font(.system(size: size * 0.34, weight: .bold))
        .foregroundColor(Color(red: 21 / 255, green: 78 / 255, blue: 138 / 255))
    }
    .frame(width: size, height: size)
  }
}

extension BayitAppIcon {
  /// An icon picture בית copied into the App Group (.ipa apps; see
  /// modules/salary-widget/ios/BayitAppIconFiles.swift), or nil.
  static func file(_ id: String?) -> UIImage? {
    guard let id = id, !id.isEmpty, let url = SalarySharedGroup.appIconURL(id) else { return nil }
    return UIImage(contentsOfFile: url.path)
  }

  /// The salary app's icon. drawn: shapes instead of the PNG (the Dynamic Island).
  static func salary(size: CGFloat, drawn: Bool = false) -> BayitAppIcon {
    BayitAppIcon(emoji: "💰", color: "#3E8ED0", picture: "salary", size: size, drawn: drawn)
  }

  /// An app in the "אפליקציות בית" feed.
  init(app: AppWidgetFeed.App, size: CGFloat) {
    self.init(emoji: app.emoji ?? "", color: app.iconColor ?? app.color, picture: app.icon, size: size)
  }
}
