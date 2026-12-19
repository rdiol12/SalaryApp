package expo.modules.nativeplugins

import android.util.Base64
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.Signature
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * The Android side of the iPhone's Swift calls (SwiftKit.swift), so apps use
 * one API on both: swift.crypto.* gives the same results and the same sealed
 * format (nonce, then ciphertext, then tag). Apple Intelligence is iPhone only.
 */
object SwiftKit {
  val names = listOf(
    "crypto.sha256", "crypto.sha384", "crypto.sha512", "crypto.hmac", "crypto.random",
    "crypto.seal", "crypto.open", "crypto.chachaSeal", "crypto.chachaOpen",
    "crypto.signingKey", "crypto.sign", "crypto.verify",
    "crypto.agreementKey", "crypto.agree",
    "ai.status", "ai.respond",
  )

  private val random = SecureRandom()

  fun run(name: String, args: Map<String, Any?>): Map<String, Any?> = when (name) {
    "crypto.sha256" -> bytes(MessageDigest.getInstance("SHA-256").digest(data(args["data"])))
    "crypto.sha384" -> bytes(MessageDigest.getInstance("SHA-384").digest(data(args["data"])))
    "crypto.sha512" -> bytes(MessageDigest.getInstance("SHA-512").digest(data(args["data"])))
    "crypto.hmac" -> {
      val alg = when (args["hash"] as? String) { "sha384" -> "HmacSHA384"; "sha512" -> "HmacSHA512"; else -> "HmacSHA256" }
      bytes(hmac(alg, data(args["key"]), data(args["data"])))
    }
    "crypto.random" -> {
      val n = ((args["count"] as? Number)?.toInt() ?: 32).coerceIn(1, 1024)
      bytes(ByteArray(n).also { random.nextBytes(it) })
    }
    "crypto.seal", "crypto.chachaSeal" -> {
      val key = if (args["key"] == null) ByteArray(32).also { random.nextBytes(it) } else data(args["key"])
      if (key.size !in listOf(16, 24, 32)) throw IllegalArgumentException("A key is 16, 24 or 32 bytes")
      val nonce = ByteArray(12).also { random.nextBytes(it) }
      val cipher = cipher(name == "crypto.seal", Cipher.ENCRYPT_MODE, key, nonce)
      mapOf("key" to b64(key), "sealed" to b64(nonce + cipher.doFinal(data(args["data"]))))
    }
    "crypto.open", "crypto.chachaOpen" -> {
      val key = data(args["key"])
      val sealed = data(args["sealed"])
      if (sealed.size < 28) throw IllegalArgumentException("Too short to be sealed data")
      val cipher = cipher(name == "crypto.open", Cipher.DECRYPT_MODE, key, sealed.copyOfRange(0, 12))
      text(cipher.doFinal(sealed.copyOfRange(12, sealed.size)))
    }
    "crypto.signingKey" -> newPair("Ed25519", ED_PRIV, ED_PUB)
    "crypto.sign" -> {
      val k = KeyFactory.getInstance("Ed25519").generatePrivate(PKCS8EncodedKeySpec(ED_PRIV + raw(args["privateKey"])))
      val s = Signature.getInstance("Ed25519").apply { initSign(k); update(data(args["data"])) }
      mapOf("signature" to b64(s.sign()))
    }
    "crypto.verify" -> {
      val k = KeyFactory.getInstance("Ed25519").generatePublic(X509EncodedKeySpec(ED_PUB + raw(args["publicKey"])))
      val s = Signature.getInstance("Ed25519").apply { initVerify(k); update(data(args["data"])) }
      mapOf("valid" to (try { s.verify(data(args["signature"])) } catch (e: Exception) { false }))
    }
    "crypto.agreementKey" -> newPair("X25519", X_PRIV, X_PUB)
    "crypto.agree" -> {
      val kf = KeyFactory.getInstance("X25519")
      val ka = KeyAgreement.getInstance("X25519")
      ka.init(kf.generatePrivate(PKCS8EncodedKeySpec(X_PRIV + raw(args["privateKey"]))))
      ka.doPhase(kf.generatePublic(X509EncodedKeySpec(X_PUB + raw(args["publicKey"]))), true)
      val salt = if (args["salt"] == null) ByteArray(0) else data(args["salt"])
      val info = if (args["info"] == null) ByteArray(0) else data(args["info"])
      mapOf("key" to b64(hkdf(ka.generateSecret(), salt, info, 32)))
    }
    "ai.status" -> mapOf("available" to false, "reason" to "iPhoneOnly")
    "ai.respond" -> throw IllegalStateException("Apple Intelligence is on the iPhone only")
    else -> throw IllegalArgumentException("Unknown Swift call: $name")
  }

  // Ed25519 / X25519 keys are 32 raw bytes, like CryptoKit's; Java wants them wrapped.
  private val ED_PRIV = hex("302e020100300506032b657004220420")
  private val ED_PUB = hex("302a300506032b6570032100")
  private val X_PRIV = hex("302e020100300506032b656e04220420")
  private val X_PUB = hex("302a300506032b656e032100")

  private fun newPair(alg: String, privPrefix: ByteArray, pubPrefix: ByteArray): Map<String, Any?> {
    val pair = try {
      KeyPairGenerator.getInstance(alg).generateKeyPair()
    } catch (e: Exception) {
      throw IllegalStateException("$alg needs a newer Android")
    }
    val priv = pair.private.encoded
    val pub = pair.public.encoded
    return mapOf(
      "privateKey" to b64(priv.copyOfRange(privPrefix.size, priv.size)),
      "publicKey" to b64(pub.copyOfRange(pubPrefix.size, pub.size)),
    )
  }

  private fun cipher(aes: Boolean, mode: Int, key: ByteArray, nonce: ByteArray): Cipher =
    if (aes) {
      Cipher.getInstance("AES/GCM/NoPadding").apply { init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(128, nonce)) }
    } else {
      try {
        Cipher.getInstance("ChaCha20-Poly1305").apply { init(mode, SecretKeySpec(key, "ChaCha20"), IvParameterSpec(nonce)) }
      } catch (e: java.security.GeneralSecurityException) {
        if (e is javax.crypto.AEADBadTagException) throw e
        throw IllegalStateException("ChaCha20-Poly1305 needs a newer Android")
      }
    }

  private fun hmac(alg: String, key: ByteArray, msg: ByteArray): ByteArray =
    Mac.getInstance(alg).apply { init(SecretKeySpec(if (key.isEmpty()) ByteArray(1) else key, alg)) }.doFinal(msg)

  // HKDF with SHA-256 (RFC 5869), as CryptoKit's hkdfDerivedSymmetricKey.
  private fun hkdf(secret: ByteArray, salt: ByteArray, info: ByteArray, size: Int): ByteArray {
    val prk = hmacRaw(if (salt.isEmpty()) ByteArray(32) else salt, secret)
    var t = ByteArray(0)
    var out = ByteArray(0)
    var i = 1
    while (out.size < size) {
      t = hmacRaw(prk, t + info + byteArrayOf(i.toByte()))
      out += t
      i++
    }
    return out.copyOfRange(0, size)
  }

  private fun hmacRaw(key: ByteArray, msg: ByteArray): ByteArray =
    Mac.getInstance("HmacSHA256").apply { init(SecretKeySpec(key, "HmacSHA256")) }.doFinal(msg)

  private fun raw(v: Any?): ByteArray {
    val d = data(v)
    if (d.size != 32) throw IllegalArgumentException("A key is 32 bytes")
    return d
  }

  private fun data(v: Any?): ByteArray = when (v) {
    is String -> v.toByteArray(Charsets.UTF_8)
    is Map<*, *> -> (v["base64"] as? String)?.let { Base64.decode(it, Base64.DEFAULT) }
      ?: throw IllegalArgumentException("Expected text or { base64 }")
    is List<*> -> ByteArray(v.size) { ((v[it] as? Number)?.toInt() ?: 0).toByte() }
    else -> throw IllegalArgumentException("Expected text or { base64 }")
  }

  private fun b64(b: ByteArray) = Base64.encodeToString(b, Base64.NO_WRAP)

  private fun bytes(b: ByteArray) = mapOf("hex" to b.joinToString("") { "%02x".format(it) }, "base64" to b64(b))

  private fun text(b: ByteArray): Map<String, Any?> {
    val s = String(b, Charsets.UTF_8)
    return mapOf("base64" to b64(b), "text" to (if (s.toByteArray(Charsets.UTF_8).contentEquals(b)) s else null))
  }

  private fun hex(s: String) = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
}
