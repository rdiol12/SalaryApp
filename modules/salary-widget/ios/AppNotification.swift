import Foundation
import UserNotifications
#if canImport(Intents)
import Intents
#endif

/// A notification from an app inside Bayit that looks like it came from that
/// app: an iOS "communication notification", where the big round picture on
/// the left is the app's own picture (Bayit's icon shrinks to a small badge
/// on it) and the app's name is the title.
///
/// Needs the Communication Notifications entitlement and INSendMessageIntent
/// in NSUserActivityTypes (plugins/withAppNotifications.js). Without them
/// iOS shows a normal notification, with the picture as an attachment.
///
/// JSON in: { id, name, appId, subtitle, body, sound, threadId, data,
///   imagePath (file:// PNG), trigger: null | { type: "date", date (ms) }
///   | { type: "timeInterval", seconds } | { type: "daily", hour, minute }
///   | { type: "weekly", weekday (1 = Sunday), hour, minute } }
/// Returns { id, communication } where communication says whether iOS took
/// the app's picture as the sender's.
enum AppNotification {
  static func schedule(_ json: String, done: @escaping ([String: Any]?, String?) -> Void) {
    guard let raw = json.data(using: .utf8),
      let o = (try? JSONSerialization.jsonObject(with: raw)) as? [String: Any]
    else { return done(nil, "bad notification") }

    let id = (o["id"] as? String) ?? UUID().uuidString
    let name = (o["name"] as? String) ?? ""
    let appId = (o["appId"] as? String) ?? ""
    let content = UNMutableNotificationContent()
    content.title = name
    if let s = o["subtitle"] as? String, !s.isEmpty { content.subtitle = s }
    content.body = (o["body"] as? String) ?? ""
    if (o["sound"] as? Bool) != false { content.sound = .default }
    if let thread = o["threadId"] as? String { content.threadIdentifier = thread }
    // expo-notifications reads a local notification's data from userInfo.
    if let data = o["data"] as? [String: Any] { content.userInfo = data }

    var imageData: Data? = nil
    var imageURL: URL? = nil
    if let p = o["imagePath"] as? String, let url = URL(string: p), url.isFileURL {
      imageURL = url
      imageData = try? Data(contentsOf: url)
    }

    var shown: UNNotificationContent = content
    var communication = false
    #if canImport(Intents)
    if #available(iOS 15.0, *), let made = communicationContent(content, appId: appId, name: name, image: imageData) {
      shown = made
      communication = true
    }
    #endif
    // No communication notification: the picture goes on the side instead.
    if !communication, let url = imageURL, let copy = copyForAttachment(url, id: id),
      let att = try? UNNotificationAttachment(identifier: "image", url: copy, options: nil)
    {
      content.attachments = [att]
      shown = content
    }

    let request = UNNotificationRequest(identifier: id, content: shown, trigger: trigger(o["trigger"] as? [String: Any]))
    UNUserNotificationCenter.current().add(request) { error in
      if let error = error { return done(nil, error.localizedDescription) }
      done(["id": id, "communication": communication], nil)
    }
  }

  #if canImport(Intents)
  @available(iOS 15.0, *)
  private static func communicationContent(_ content: UNMutableNotificationContent, appId: String, name: String, image: Data?) -> UNNotificationContent? {
    let picture = image.map { INImage(imageData: $0) }
    let sender = INPerson(
      personHandle: INPersonHandle(value: "bayit-app-\(appId)", type: .unknown),
      nameComponents: nil,
      displayName: name,
      image: picture,
      contactIdentifier: nil,
      customIdentifier: "bayit-app-\(appId)"
    )
    let intent = INSendMessageIntent(
      recipients: nil,
      outgoingMessageType: .outgoingMessageText,
      content: content.body,
      speakableGroupName: nil,
      conversationIdentifier: "bayit-app-\(appId)",
      serviceName: nil,
      sender: sender,
      attachments: nil
    )
    if let picture = picture { intent.setImage(picture, forParameterNamed: \.sender) }
    let interaction = INInteraction(intent: intent, response: nil)
    interaction.direction = .incoming
    interaction.donate(completion: nil)
    return try? content.updating(from: intent)
  }
  #endif

  /// iOS moves an attachment's file into its own store: hand it a copy.
  private static func copyForAttachment(_ url: URL, id: String) -> URL? {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("app-notify", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let safe = id.replacingOccurrences(of: "/", with: "_")
    let target = dir.appendingPathComponent("\(safe)-\(UUID().uuidString).\(url.pathExtension.isEmpty ? "png" : url.pathExtension)")
    return (try? FileManager.default.copyItem(at: url, to: target)) != nil ? target : nil
  }

  private static func trigger(_ t: [String: Any]?) -> UNNotificationTrigger? {
    guard let t = t, let type = t["type"] as? String else { return nil }
    let num = { (k: String) -> Int? in (t[k] as? NSNumber)?.intValue }
    switch type {
    case "date":
      guard let ms = (t["date"] as? NSNumber)?.doubleValue else { return nil }
      let seconds = max(1, ms / 1000 - Date().timeIntervalSince1970)
      return UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
    case "timeInterval":
      return UNTimeIntervalNotificationTrigger(timeInterval: max(1, (t["seconds"] as? NSNumber)?.doubleValue ?? 1), repeats: false)
    case "daily":
      var c = DateComponents()
      c.hour = num("hour")
      c.minute = num("minute") ?? 0
      return UNCalendarNotificationTrigger(dateMatching: c, repeats: true)
    case "weekly":
      var c = DateComponents()
      c.weekday = num("weekday")
      c.hour = num("hour")
      c.minute = num("minute") ?? 0
      return UNCalendarNotificationTrigger(dateMatching: c, repeats: true)
    default:
      return nil
    }
  }
}
