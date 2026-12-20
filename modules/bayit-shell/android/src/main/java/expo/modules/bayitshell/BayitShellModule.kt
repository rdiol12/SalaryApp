package expo.modules.bayitshell

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.InputStream
import java.io.OutputStream

/**
 * The terminal of Bayit's code editor on Android: Android lets an app start
 * processes, so each command line runs in the phone's own shell
 * (/system/bin/sh, with toybox: ls, cp, grep, sed, tar, ...). Output comes
 * back as "shellOutput" events, like on iPhone:
 *   { id, stream: "out" | "err", text }  and at the end  { id, done: true, status, cwd }
 * The folder a command ends in (after cd) is kept for the next command.
 */
class BayitShellModule : Module() {
  private val lock = Any()
  private var process: Process? = null
  private var runningId: String? = null
  private var stdin: OutputStream? = null

  override fun definition() = ModuleDefinition {
    Name("BayitShell")

    Constant("kind") { "android" }

    Events("shellOutput")

    Function("start") { id: String, command: String, cwd: String, root: String ->
      synchronized(lock) {
        if (runningId != null) return@Function mapOf("ok" to false, "error" to "Another command is still running")
      }
      val ctx = appContext.reactContext ?: return@Function mapOf("ok" to false, "error" to "Not ready")
      val home = File(plainPath(root).ifEmpty { ctx.filesDir.path })
      var dir = File(plainPath(cwd))
      if (!dir.isDirectory) dir = home
      val pwdFile = File(ctx.cacheDir, "bayit-terminal-pwd")
      pwdFile.delete()
      // The command, then the folder it ended in, for the next command.
      val script = command + "\n__bayit_status=\$?\npwd > '" + pwdFile.path + "' 2>/dev/null\nexit \$__bayit_status\n"
      val builder = ProcessBuilder("/system/bin/sh", "-c", script).directory(dir)
      val env = builder.environment()
      env["HOME"] = home.path
      env["TMPDIR"] = ctx.cacheDir.path
      env["TERM"] = "dumb"
      val p = try {
        builder.start()
      } catch (e: Throwable) {
        return@Function mapOf("ok" to false, "error" to (e.message ?: e.toString()))
      }
      synchronized(lock) {
        process = p
        runningId = id
        stdin = p.outputStream
      }
      val out = pump(p.inputStream, id, "out")
      val err = pump(p.errorStream, id, "err")
      Thread {
        val status = try { p.waitFor() } catch (e: InterruptedException) { -1 }
        out.join()
        err.join()
        val ended = try { pwdFile.readText().trim() } catch (e: Throwable) { "" }
        synchronized(lock) {
          process = null
          runningId = null
          stdin = null
        }
        sendEvent("shellOutput", mapOf("id" to id, "done" to true, "status" to status, "cwd" to ended.ifEmpty { dir.path }))
      }.start()
      mapOf("ok" to true)
    }

    /** Types into the running command; close = Ctrl-D. */
    Function("input") { id: String, text: String, close: Boolean ->
      synchronized(lock) {
        if (runningId != id) return@Function
        val s = stdin ?: return@Function
        try {
          if (text.isNotEmpty()) {
            s.write(text.toByteArray(Charsets.UTF_8))
            s.flush()
          }
          if (close) {
            s.close()
            stdin = null
          }
        } catch (e: Throwable) {
          stdin = null
        }
      }
    }

    /** Stops the running command (Ctrl-C). */
    Function("stop") { id: String ->
      synchronized(lock) {
        if (runningId == id) process?.destroy()
      }
    }

    /** The commands of the phone's toybox (what `toybox` lists). */
    AsyncFunction("commands") {
      try {
        val p = ProcessBuilder("/system/bin/toybox").redirectErrorStream(true).start()
        val text = p.inputStream.bufferedReader().readText()
        p.waitFor()
        text.split(Regex("\\s+")).filter { it.isNotBlank() }.sorted()
      } catch (e: Throwable) {
        emptyList<String>()
      }
    }
  }

  private fun pump(stream: InputStream, id: String, name: String): Thread {
    val t = Thread {
      val buf = ByteArray(8192)
      var pending = ByteArray(0)
      try {
        while (true) {
          val n = stream.read(buf)
          if (n < 0) break
          val all = pending + buf.copyOfRange(0, n)
          val cut = utf8Cut(all)
          pending = all.copyOfRange(cut, all.size)
          if (cut > 0) sendEvent("shellOutput", mapOf("id" to id, "stream" to name, "text" to String(all, 0, cut, Charsets.UTF_8)))
        }
      } catch (e: Throwable) {
        // the process was stopped
      }
      if (pending.isNotEmpty()) sendEvent("shellOutput", mapOf("id" to id, "stream" to name, "text" to String(pending, Charsets.UTF_8)))
    }
    t.start()
    return t
  }

  /** Where the last whole UTF-8 character ends, so a character split between reads isn't broken. */
  private fun utf8Cut(b: ByteArray): Int {
    var i = b.size - 1
    var back = 0
    while (i >= 0 && back < 4) {
      val v = b[i].toInt() and 0xFF
      if (v and 0xC0 != 0x80) {
        val need = when {
          v < 0x80 -> 1
          v >= 0xF0 -> 4
          v >= 0xE0 -> 3
          v >= 0xC0 -> 2
          else -> 1
        }
        return if (back + 1 >= need) b.size else i
      }
      i--
      back++
    }
    return b.size
  }

  private fun plainPath(path: String): String = if (path.startsWith("file://")) path.removePrefix("file://") else path
}
