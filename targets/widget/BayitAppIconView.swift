// An app's own icon, as the בית home screen draws it: its picture (salary)
// or its emoji on a rounded square of its color. Used by the home screen
// and lock screen widgets and by the Live Activities (lock screen and
// Dynamic Island), so every app shows itself the same way everywhere.
import SwiftUI
import WidgetKit

struct BayitAppIcon: View {
  var emoji: String = ""
  /// The icon's background, "#RRGGBB".
  var color: String? = nil
  /// A picture in BayitIconPictures.swift ("salary"), drawn instead of the emoji.
  var picture: String? = nil
  var size: CGFloat = 34

  var body: some View {
    let shape = RoundedRectangle(cornerRadius: size * 0.225, style: .continuous)
    if let image = BayitIconPictures.picture(picture, points: size) {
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

extension BayitAppIcon {
  /// The salary app's icon.
  static func salary(size: CGFloat) -> BayitAppIcon {
    BayitAppIcon(emoji: "💰", color: "#3E8ED0", picture: "salary", size: size)
  }

  /// An app in the "אפליקציות בית" feed.
  init(app: AppWidgetFeed.App, size: CGFloat) {
    self.init(emoji: app.emoji ?? "", color: app.iconColor ?? app.color, picture: app.icon, size: size)
  }
}
