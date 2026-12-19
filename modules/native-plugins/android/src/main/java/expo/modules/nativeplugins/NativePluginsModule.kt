package expo.modules.nativeplugins

import dalvik.system.DexClassLoader
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * Loads compiled plugins while SalaryApp runs: a .jar with classes.dex that
 * has the class salaryapp.plugin.Plugin with
 *   fun info(): String              // JSON: { name, version, ... }
 *   fun call(input: String): String // JSON in, JSON out
 * and optionally a constructor taking an android.content.Context.
 * Android allows this without a new build; the file is copied in and made
 * read-only first (Android 14 refuses writable code files).
 */
class NativePluginsModule : Module() {
  private val loaded = HashMap<String, Any>()

  override fun definition() = ModuleDefinition {
    Name("NativePlugins")

    Function("appTeamId") { null as String? }

    Function("fileSignature") { _: String -> mapOf("teamId" to null, "identifier" to null, "signed" to false) }

    Function("load") { path: String ->
      try {
        val plugin = open(path)
        val info = plugin.javaClass.methods.firstOrNull { it.name == "info" && it.parameterTypes.isEmpty() }?.invoke(plugin) as String?
        mapOf("ok" to true, "info" to info)
      } catch (e: Throwable) {
        mapOf("ok" to false, "error" to (e.cause?.message ?: e.message ?: e.toString()))
      }
    }

    AsyncFunction("call") { path: String, input: String ->
      val plugin = open(path)
      val m = plugin.javaClass.getMethod("call", String::class.java)
      (m.invoke(plugin, input) as String?) ?: "null"
    }

    /** The runtime bridge (JavaRuntime.kt): any Java class or method by name, with no compiling. */
    AsyncFunction("runtime") { json: String ->
      val ctx = appContext.reactContext
      JavaRuntime.handle(json, ctx, appContext.currentActivity)
    }

    /** The same calls as the iPhone's SwiftKit (CryptoKit's results and formats). */
    AsyncFunction("swift") { name: String, args: Map<String, Any?> ->
      if (name !in SwiftKit.names) throw IllegalArgumentException("Unknown Swift call: $name")
      SwiftKit.run(name, args)
    }

    Constant("swiftNames") { SwiftKit.names }

    /** 2: callbacks, native views and the crash guard. 3: Swift calls. */
    Constant("bridgeVersion") { 3 }

    /** Calls from the phone back into an app (interface proxies made by the bridge). */
    Events("runtimeEvent")

    OnCreate {
      JavaRuntime.emitter = { json -> sendEvent("runtimeEvent", mapOf("json" to json)) }
      appContext.reactContext?.let { JavaRuntime.cacheDir = it.cacheDir }
    }

    /** Shows a native View the bridge holds, inside an app's screen. */
    View(NativeHostView::class) {
      Prop("refId") { view: NativeHostView, refId: String? -> view.attach(refId) }
    }
  }

  @Synchronized
  private fun open(path: String): Any {
    loaded[path]?.let { return it }
    val ctx = appContext.reactContext ?: throw IllegalStateException("No app context")
    val src = File(path.removePrefix("file://"))
    if (!src.exists()) throw IllegalArgumentException("No plugin file at $path")
    val dir = File(ctx.codeCacheDir, "salaryapp-plugins").apply { mkdirs() }
    val dest = File(dir, "${src.nameWithoutExtension}-${src.length()}-${src.lastModified()}.jar")
    if (!dest.exists()) {
      src.copyTo(dest, overwrite = true)
      dest.setReadOnly()
    }
    val loader = DexClassLoader(dest.absolutePath, null, null, ctx.classLoader)
    val cls = loader.loadClass("salaryapp.plugin.Plugin")
    val plugin = try {
      cls.getConstructor(android.content.Context::class.java).newInstance(ctx.applicationContext)
    } catch (e: NoSuchMethodException) {
      cls.getConstructor().newInstance()
    }
    loaded[path] = plugin
    return plugin
  }
}
