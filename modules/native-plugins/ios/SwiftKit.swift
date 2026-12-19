import Foundation
import CryptoKit
#if canImport(FoundationModels)
import FoundationModels
#endif

/// Apple frameworks that exist only in Swift (no Objective-C), so the runtime
/// bridge (SARuntime.m) can't reach them. They are compiled into SalaryApp
/// once, here, and apps call them by name with plain values:
///
///   swift.crypto.sha256("text")            -> { hex, base64 }
///   swift.crypto.seal(data, key?)          -> { key, sealed }      (AES-GCM)
///   swift.ai.respond("prompt")             -> { text }             (Apple Intelligence, on the phone)
///
/// Data comes in as text, or as { base64 } for bytes; bytes go out as base64.
enum SwiftKit {
  struct Failure: LocalizedError {
    let message: String
    var errorDescription: String? { message }
  }

  static let names = [
    "crypto.sha256", "crypto.sha384", "crypto.sha512", "crypto.hmac", "crypto.random",
    "crypto.seal", "crypto.open", "crypto.chachaSeal", "crypto.chachaOpen",
    "crypto.signingKey", "crypto.sign", "crypto.verify",
    "crypto.agreementKey", "crypto.agree",
    "ai.status", "ai.respond",
  ]

  static func run(_ name: String, _ args: [String: Any]) async throws -> [String: Any] {
    switch name {
    case "crypto.sha256": return digest(SHA256.hash(data: try data(args["data"])))
    case "crypto.sha384": return digest(SHA384.hash(data: try data(args["data"])))
    case "crypto.sha512": return digest(SHA512.hash(data: try data(args["data"])))
    case "crypto.hmac":
      let key = SymmetricKey(data: try data(args["key"]))
      let msg = try data(args["data"])
      switch (args["hash"] as? String) ?? "sha256" {
      case "sha384": return bytes(Data(HMAC<SHA384>.authenticationCode(for: msg, using: key)))
      case "sha512": return bytes(Data(HMAC<SHA512>.authenticationCode(for: msg, using: key)))
      default: return bytes(Data(HMAC<SHA256>.authenticationCode(for: msg, using: key)))
      }
    case "crypto.random":
      let count = min(max((args["count"] as? Int) ?? 32, 1), 1024)
      return bytes(SymmetricKey(size: SymmetricKeySize(bitCount: count * 8)).withUnsafeBytes { Data($0) })
    case "crypto.seal", "crypto.chachaSeal":
      let key = try optionalKey(args["key"])
      let msg = try data(args["data"])
      let sealed: Data
      if name == "crypto.seal" {
        guard let c = try AES.GCM.seal(msg, using: key).combined else { throw Failure(message: "AES-GCM failed") }
        sealed = c
      } else {
        sealed = try ChaChaPoly.seal(msg, using: key).combined
      }
      return ["key": key.withUnsafeBytes { Data($0) }.base64EncodedString(), "sealed": sealed.base64EncodedString()]
    case "crypto.open", "crypto.chachaOpen":
      let key = SymmetricKey(data: try data(args["key"]))
      let sealed = try data(args["sealed"])
      let plain = name == "crypto.open"
        ? try AES.GCM.open(AES.GCM.SealedBox(combined: sealed), using: key)
        : try ChaChaPoly.open(ChaChaPoly.SealedBox(combined: sealed), using: key)
      return text(plain)
    case "crypto.signingKey":
      let k = Curve25519.Signing.PrivateKey()
      return ["privateKey": k.rawRepresentation.base64EncodedString(), "publicKey": k.publicKey.rawRepresentation.base64EncodedString()]
    case "crypto.sign":
      let k = try Curve25519.Signing.PrivateKey(rawRepresentation: try data(args["privateKey"]))
      return ["signature": try k.signature(for: try data(args["data"])).base64EncodedString()]
    case "crypto.verify":
      let k = try Curve25519.Signing.PublicKey(rawRepresentation: try data(args["publicKey"]))
      return ["valid": k.isValidSignature(try data(args["signature"]), for: try data(args["data"]))]
    case "crypto.agreementKey":
      let k = Curve25519.KeyAgreement.PrivateKey()
      return ["privateKey": k.rawRepresentation.base64EncodedString(), "publicKey": k.publicKey.rawRepresentation.base64EncodedString()]
    case "crypto.agree":
      // A shared key both sides get from their own private key and the other's public key.
      let mine = try Curve25519.KeyAgreement.PrivateKey(rawRepresentation: try data(args["privateKey"]))
      let theirs = try Curve25519.KeyAgreement.PublicKey(rawRepresentation: try data(args["publicKey"]))
      let secret = try mine.sharedSecretFromKeyAgreement(with: theirs)
      let salt = args["salt"] == nil ? Data() : try data(args["salt"])
      let info = args["info"] == nil ? Data() : try data(args["info"])
      let key = secret.hkdfDerivedSymmetricKey(using: SHA256.self, salt: salt, sharedInfo: info, outputByteCount: 32)
      return ["key": key.withUnsafeBytes { Data($0) }.base64EncodedString()]
    case "ai.status": return aiStatus()
    case "ai.respond": return try await aiRespond(args)
    default: throw Failure(message: "Unknown Swift call: \(name)")
    }
  }

  // MARK: Apple Intelligence (Foundation Models), on the phone, no network.

  static func aiStatus() -> [String: Any] {
    #if canImport(FoundationModels)
    if #available(iOS 26.0, *) {
      switch SystemLanguageModel.default.availability {
      case .available: return ["available": true]
      case .unavailable(let reason): return ["available": false, "reason": String(describing: reason)]
      @unknown default: return ["available": false, "reason": "unknown"]
      }
    }
    return ["available": false, "reason": "needsIOS26"]
    #else
    return ["available": false, "reason": "notInThisBuild"]
    #endif
  }

  static func aiRespond(_ args: [String: Any]) async throws -> [String: Any] {
    #if canImport(FoundationModels)
    if #available(iOS 26.0, *) {
      guard let prompt = args["prompt"] as? String, !prompt.isEmpty else { throw Failure(message: "Missing prompt") }
      let session: LanguageModelSession
      if let instructions = args["instructions"] as? String, !instructions.isEmpty {
        session = LanguageModelSession(instructions: instructions)
      } else {
        session = LanguageModelSession()
      }
      let response = try await session.respond(to: prompt)
      return ["text": response.content]
    }
    throw Failure(message: "Apple Intelligence needs iOS 26")
    #else
    throw Failure(message: "Apple Intelligence isn't in this build")
    #endif
  }

  // MARK: values in and out

  static func data(_ v: Any?) throws -> Data {
    if let s = v as? String { return Data(s.utf8) }
    if let d = v as? [String: Any], let b = d["base64"] as? String, let out = Data(base64Encoded: b) { return out }
    if let a = v as? [Any] {
      return Data(a.compactMap { ($0 as? NSNumber).map { UInt8(truncatingIfNeeded: $0.intValue) } })
    }
    throw Failure(message: "Expected text or { base64 }")
  }

  static func optionalKey(_ v: Any?) throws -> SymmetricKey {
    if v == nil || v is NSNull { return SymmetricKey(size: .bits256) }
    let d = try data(v)
    guard [16, 24, 32].contains(d.count) else { throw Failure(message: "A key is 16, 24 or 32 bytes") }
    return SymmetricKey(data: d)
  }

  static func digest<D: Digest>(_ d: D) -> [String: Any] { bytes(Data(d)) }

  static func bytes(_ d: Data) -> [String: Any] {
    ["hex": d.map { String(format: "%02x", $0) }.joined(), "base64": d.base64EncodedString()]
  }

  static func text(_ d: Data) -> [String: Any] {
    var out: [String: Any] = ["base64": d.base64EncodedString()]
    if let s = String(data: d, encoding: .utf8) { out["text"] = s }
    return out
  }
}
