// A SalaryApp plugin: plain C functions, JSON text in and out.
import Foundation
import UIKit

private func reply(_ value: Any) -> UnsafePointer<CChar>? {
  let data = (try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])) ?? Data("null".utf8)
  return UnsafePointer(strdup(String(decoding: data, as: UTF8.self)))
}

@_cdecl("salaryapp_plugin_info")
public func salaryappPluginInfo() -> UnsafePointer<CChar>? {
  reply(["name": "device-info", "version": "1.0.0", "language": "Swift", "methods": ["device", "battery"]])
}

@_cdecl("salaryapp_plugin_call")
public func salaryappPluginCall(_ input: UnsafePointer<CChar>) -> UnsafePointer<CChar>? {
  let text = String(cString: input)
  let args = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any] ?? [:]
  let method = args["method"] as? String ?? "device"
  // UIKit wants the main thread.
  var out: Any = NSNull()
  let work = {
    let d = UIDevice.current
    switch method {
    case "battery":
      d.isBatteryMonitoringEnabled = true
      out = ["level": d.batteryLevel, "charging": d.batteryState == .charging || d.batteryState == .full]
    default:
      out = ["model": d.model, "system": d.systemName, "version": d.systemVersion, "name": d.name,
             "processors": ProcessInfo.processInfo.processorCount,
             "memoryGB": Double(ProcessInfo.processInfo.physicalMemory) / 1_073_741_824]
    }
  }
  if Thread.isMainThread { work() } else { DispatchQueue.main.sync(execute: work) }
  return reply(out)
}

@_cdecl("salaryapp_plugin_free")
public func salaryappPluginFree(_ text: UnsafePointer<CChar>) {
  free(UnsafeMutablePointer(mutating: text))
}
