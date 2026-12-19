// native-lab: a bigger SalaryApp plugin. Plain C functions, JSON text in and out.
// Methods: system, torch, haptic, hash, bench.
import Foundation
import UIKit
import AVFoundation
import CryptoKit

private func reply(_ value: Any) -> UnsafePointer<CChar>? {
  let data = (try? JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])) ?? Data("null".utf8)
  return UnsafePointer(strdup(String(decoding: data, as: UTF8.self)))
}

private func onMain<T>(_ work: () -> T) -> T {
  Thread.isMainThread ? work() : DispatchQueue.main.sync(execute: work)
}

private func now() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1_000_000 }

private func appMemoryMB() -> Double {
  var info = task_vm_info_data_t()
  var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
  let kr = withUnsafeMutablePointer(to: &info) {
    $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count) }
  }
  return kr == KERN_SUCCESS ? Double(info.phys_footprint) / 1_048_576 : -1
}

private func system() -> [String: Any] {
  let p = ProcessInfo.processInfo
  let thermal: String = {
    switch p.thermalState {
    case .nominal: return "nominal"
    case .fair: return "fair"
    case .serious: return "serious"
    case .critical: return "critical"
    @unknown default: return "unknown"
    }
  }()
  var disk: [String: Any] = [:]
  if let a = try? FileManager.default.attributesOfFileSystem(forPath: NSHomeDirectory()) {
    disk["freeGB"] = ((a[.systemFreeSize] as? NSNumber)?.doubleValue ?? 0) / 1_073_741_824
    disk["totalGB"] = ((a[.systemSize] as? NSNumber)?.doubleValue ?? 0) / 1_073_741_824
  }
  let ui: [String: Any] = onMain {
    let d = UIDevice.current
    d.isBatteryMonitoringEnabled = true
    return ["model": d.model, "system": d.systemName, "version": d.systemVersion,
            "battery": Double(d.batteryLevel), "charging": d.batteryState == .charging || d.batteryState == .full,
            "brightness": Double(UIScreen.main.brightness)]
  }
  var out = ui
  out["processors"] = p.processorCount
  out["activeProcessors"] = p.activeProcessorCount
  out["memoryGB"] = Double(p.physicalMemory) / 1_073_741_824
  out["appMemoryMB"] = appMemoryMB()
  out["uptime"] = p.systemUptime
  out["thermal"] = thermal
  out["lowPower"] = p.isLowPowerModeEnabled
  out["disk"] = disk
  out["language"] = "Swift"
  return out
}

private func torch(_ args: [String: Any]) -> [String: Any] {
  guard let dev = AVCaptureDevice.default(for: .video), dev.hasTorch else { return ["ok": false, "error": "no flashlight"] }
  let on = args["on"] as? Bool ?? true
  let level = min(max(args["level"] as? Double ?? 1, 0.05), 1)
  do {
    try dev.lockForConfiguration()
    if on { try dev.setTorchModeOn(level: Float(level)) } else { dev.torchMode = .off }
    dev.unlockForConfiguration()
    return ["ok": true, "on": on, "level": on ? level : 0]
  } catch {
    return ["ok": false, "error": error.localizedDescription]
  }
}

private func haptic(_ args: [String: Any]) -> [String: Any] {
  let style = args["style"] as? String ?? "medium"
  onMain {
    switch style {
    case "success", "warning", "error":
      let g = UINotificationFeedbackGenerator()
      g.notificationOccurred(style == "success" ? .success : style == "warning" ? .warning : .error)
    case "selection":
      UISelectionFeedbackGenerator().selectionChanged()
    default:
      let s: UIImpactFeedbackGenerator.FeedbackStyle = style == "light" ? .light : style == "heavy" ? .heavy : style == "rigid" ? .rigid : style == "soft" ? .soft : .medium
      UIImpactFeedbackGenerator(style: s).impactOccurred()
    }
  }
  return ["ok": true, "style": style]
}

private func hex(_ d: some Sequence<UInt8>) -> String { d.map { String(format: "%02x", $0) }.joined() }

private func hash(_ args: [String: Any]) -> [String: Any] {
  let text = args["text"] as? String ?? ""
  let rounds = max(1, min(args["rounds"] as? Int ?? 1, 1_000_000))
  let t0 = now()
  var data = Data(text.utf8)
  for _ in 0..<rounds { data = Data(SHA256.hash(data: data)) }
  return ["hex": hex(data), "rounds": rounds, "ms": now() - t0]
}

private func bench(_ args: [String: Any]) -> [String: Any] {
  let test = args["test"] as? String ?? "primes"
  let n = args["n"] as? Int ?? 0
  let t0 = now()
  var result: Double = 0
  switch test {
  case "matrix":
    let size = n > 0 ? min(n, 400) : 160
    var a = [Double](repeating: 0, count: size * size), b = a, c = a
    for i in 0..<(size * size) { a[i] = Double(i % 7) * 0.5; b[i] = Double(i % 5) * 0.25 }
    for i in 0..<size { for k in 0..<size { let x = a[i * size + k]; for j in 0..<size { c[i * size + j] += x * b[k * size + j] } } }
    result = c.reduce(0, +)
  case "mandelbrot":
    let w = n > 0 ? min(n, 800) : 300
    var inside = 0
    for py in 0..<w { for px in 0..<w {
      let x0 = Double(px) / Double(w) * 3.5 - 2.5, y0 = Double(py) / Double(w) * 2 - 1
      var x = 0.0, y = 0.0, it = 0
      while x * x + y * y <= 4 && it < 200 { let t = x * x - y * y + x0; y = 2 * x * y + y0; x = t; it += 1 }
      if it == 200 { inside += 1 }
    } }
    result = Double(inside)
  default:
    let limit = n > 0 ? min(n, 50_000_000) : 5_000_000
    var sieve = [Bool](repeating: true, count: limit + 1)
    sieve[0] = false; if limit >= 1 { sieve[1] = false }
    var i = 2
    while i * i <= limit { if sieve[i] { var j = i * i; while j <= limit { sieve[j] = false; j += i } }; i += 1 }
    result = Double(sieve.reduce(0) { $1 ? $0 + 1 : $0 })
  }
  return ["test": test, "result": result, "ms": now() - t0]
}

@_cdecl("salaryapp_plugin_info")
public func salaryappPluginInfo() -> UnsafePointer<CChar>? {
  reply(["name": "native-lab", "version": "1.0.0", "language": "Swift", "methods": ["system", "torch", "haptic", "hash", "bench"]])
}

@_cdecl("salaryapp_plugin_call")
public func salaryappPluginCall(_ input: UnsafePointer<CChar>) -> UnsafePointer<CChar>? {
  let text = String(cString: input)
  let args = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any] ?? [:]
  switch args["method"] as? String ?? "system" {
  case "torch": return reply(torch(args))
  case "haptic": return reply(haptic(args))
  case "hash": return reply(hash(args))
  case "bench": return reply(bench(args))
  default: return reply(system())
  }
}

@_cdecl("salaryapp_plugin_free")
public func salaryappPluginFree(_ text: UnsafePointer<CChar>) {
  free(UnsafeMutablePointer(mutating: text))
}
