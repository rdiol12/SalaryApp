package expo.modules.nativeplugins

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.lang.reflect.Array as JArray
import java.lang.reflect.InvocationTargetException
import java.lang.reflect.Modifier
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * The native bridge for apps in "האפליקציות שלי" on Android: any Java class,
 * method, constructor or field by name, through reflection. Nothing is
 * compiled or loaded. The same JSON shape as SARuntime.m on iOS:
 *
 *   call     {target, method, args}     target: {"class":"android.os.Build"} | {"ref":"o3"} | {"context":true} | {"activity":true}
 *   new      {class, args}
 *   get/set  {target, key, value}       fields (static on a class target)
 *   methods  {class}
 *   exists   {class}
 *   context / activity                  the app's Context or the current Activity, as an object
 *   release  {refs:[...]}  /  releaseAll
 *
 * Plain values pass as JSON; other objects stay here as {"__ref","class","description"}.
 * Runs off the main thread unless the request has "main": true.
 */
object JavaRuntime {
  private val objects = LinkedHashMap<String, Any>()
  private var next = 0L

  @Synchronized
  private fun keep(o: Any): String {
    for ((k, v) in objects) if (v === o) return k
    next += 1
    val id = "o$next"
    objects[id] = o
    return id
  }

  @Synchronized
  private fun lookup(ref: String): Any = objects[ref] ?: throw IllegalArgumentException("The object $ref was released")

  class Fail(message: String) : Exception(message)

  fun handle(json: String, context: Context?, activity: Activity?): String {
    val req = try { JSONObject(json) } catch (e: Exception) { return reply(false, "Bad request") }
    val work = {
      try {
        val value = run(req, context, activity)
        JSONObject().put("ok", true).put("value", value ?: JSONObject.NULL).toString()
      } catch (e: Throwable) {
        val cause = if (e is InvocationTargetException) e.targetException ?: e else e
        reply(false, "${cause.javaClass.simpleName}: ${cause.message ?: ""}".trimEnd(':', ' '))
      }
    }
    if (!req.optBoolean("main", false) || Looper.myLooper() == Looper.getMainLooper()) return work()
    var out = reply(false, "Timed out on the main thread")
    val done = CountDownLatch(1)
    Handler(Looper.getMainLooper()).post { out = work(); done.countDown() }
    done.await(10, TimeUnit.SECONDS)
    return out
  }

  private fun reply(ok: Boolean, error: String) = JSONObject().put("ok", ok).put("error", error).toString()

  private fun loadClass(name: String): Class<*> = when (name) {
    "int" -> Int::class.javaPrimitiveType!!
    "long" -> Long::class.javaPrimitiveType!!
    "boolean" -> Boolean::class.javaPrimitiveType!!
    "double" -> Double::class.javaPrimitiveType!!
    "float" -> Float::class.javaPrimitiveType!!
    else -> try { Class.forName(name) } catch (e: ClassNotFoundException) { throw Fail("No class named $name") }
  }

  private fun target(spec: Any?, context: Context?, activity: Activity?): Pair<Class<*>, Any?> {
    val o = spec as? JSONObject ?: throw Fail("Missing target")
    return when {
      o.has("class") -> loadClass(o.getString("class")) to null
      o.has("ref") -> lookup(o.getString("ref")).let { it.javaClass to it }
      o.optBoolean("context") -> (context ?: throw Fail("No app context")).let { it.javaClass to it }
      o.optBoolean("activity") -> (activity ?: throw Fail("No activity")).let { it.javaClass to it }
      else -> throw Fail("Missing target")
    }
  }

  private fun run(req: JSONObject, context: Context?, activity: Activity?): Any? {
    val args = req.optJSONArray("args") ?: JSONArray()
    return when (req.optString("op")) {
      "call" -> {
        val (cls, obj) = target(req.opt("target"), context, activity)
        val name = req.getString("method")
        val candidates = cls.methods.filter { it.name == name && it.parameterTypes.size == args.length() && (obj != null || Modifier.isStatic(it.modifiers)) }
        if (candidates.isEmpty()) throw Fail("${cls.name} has no ${if (obj == null) "static " else ""}method $name with ${args.length()} arguments")
        val (i, values) = pick(candidates.map { it.parameterTypes }, name, args, context, activity)
        val m = candidates[i]
        m.isAccessible = true
        toJson(m.invoke(obj, *values), 0)
      }
      "new" -> {
        val cls = loadClass(req.getString("class"))
        val candidates = cls.constructors.filter { it.parameterTypes.size == args.length() }
        if (candidates.isEmpty()) throw Fail("${cls.name} has no constructor with ${args.length()} arguments")
        val (i, values) = pick(candidates.map { it.parameterTypes }, cls.simpleName, args, context, activity)
        toJson(candidates[i].newInstance(*values), 0)
      }
      "get" -> {
        val (cls, obj) = target(req.opt("target"), context, activity)
        val f = cls.getField(req.getString("key"))
        toJson(f.get(obj), 0)
      }
      "set" -> {
        val (cls, obj) = target(req.opt("target"), context, activity)
        val f = cls.getField(req.getString("key"))
        f.set(obj, convert(req.opt("value"), f.type, context, activity) ?: throw Fail("Wrong value type for ${f.name}"))
        null
      }
      "methods" -> {
        val cls = loadClass(req.getString("class"))
        val inst = JSONArray(); val stat = JSONArray(); val fields = JSONArray()
        cls.methods.map { (if (Modifier.isStatic(it.modifiers)) "static " else "") + it.name + "(" + it.parameterTypes.joinToString(", ") { p -> p.simpleName } + "): " + it.returnType.simpleName }
          .distinct().sorted().forEach { if (it.startsWith("static ")) stat.put(it.removePrefix("static ")) else inst.put(it) }
        cls.fields.map { (if (Modifier.isStatic(it.modifiers)) "static " else "") + it.name + ": " + it.type.simpleName }.sorted().forEach { fields.put(it) }
        JSONObject().put("class", cls.name).put("superclass", cls.superclass?.name ?: JSONObject.NULL)
          .put("instanceMethods", inst).put("classMethods", stat).put("properties", fields)
      }
      "context" -> toJson(context ?: throw Fail("No app context"), 0)
      "activity" -> toJson(activity ?: throw Fail("No activity"), 0)
      "exists" -> try { Class.forName(req.getString("class")); true } catch (e: Throwable) { false }
      "release" -> {
        val refs = req.optJSONArray("refs") ?: JSONArray()
        synchronized(this) { for (i in 0 until refs.length()) objects.remove(refs.optString(i)) }
        null
      }
      "releaseAll" -> { synchronized(this) { objects.clear() }; null }
      else -> throw Fail("Unknown op ${req.optString("op")}")
    }
  }

  private val NO = Any()

  /** Picks the overload whose parameters all accept the arguments. */
  private fun pick(candidates: List<Array<Class<*>>>, name: String, args: JSONArray, context: Context?, activity: Activity?): Pair<Int, Array<Any?>> {
    var best: Pair<Int, Array<Any?>>? = null
    var bestScore = -1
    for ((index, params) in candidates.withIndex()) {
      var score = 0
      val values = arrayOfNulls<Any?>(args.length())
      var fits = true
      for (i in 0 until args.length()) {
        val raw = args.opt(i)
        val type = params[i]
        val v = convert(raw, type, context, activity)
        if (v === NO) { fits = false; break }
        values[i] = v
        score += exactness(raw, type)
      }
      if (fits && score > bestScore) { best = index to values; bestScore = score }
    }
    return best ?: throw Fail("No overload of $name takes these arguments: ${candidates.joinToString("; ") { it.joinToString(", ") { p -> p.simpleName } }}")
  }

  private fun exactness(raw: Any?, type: Class<*>): Int = when {
    raw is String && type == String::class.java -> 3
    raw is Boolean && (type == Boolean::class.javaPrimitiveType || type == java.lang.Boolean::class.java) -> 3
    raw is Int && (type == Int::class.javaPrimitiveType || type == Integer::class.java) -> 3
    raw is Number && type.isPrimitive -> 2
    else -> 1
  }

  /** A JSON value as the given parameter type, or NO when it doesn't fit. */
  private fun convert(raw: Any?, type: Class<*>, context: Context?, activity: Activity?): Any? {
    if (raw == null || raw == JSONObject.NULL) return if (type.isPrimitive) NO else null
    if (raw is JSONObject) {
      val o = when {
        raw.has("__ref") -> lookup(raw.getString("__ref"))
        raw.has("__class") -> loadClass(raw.getString("__class"))
        raw.optBoolean("__context") -> context
        raw.optBoolean("__activity") -> activity
        raw.has("__data") -> Base64.decode(raw.getString("__data"), Base64.DEFAULT)
        else -> if (type.isAssignableFrom(HashMap::class.java)) toMap(raw, context, activity) else return NO
      }
      return if (o != null && (boxed(type).isInstance(o))) o else NO
    }
    if (raw is JSONArray) {
      if (type.isArray) {
        val comp = type.componentType!!
        val arr = JArray.newInstance(comp, raw.length())
        for (i in 0 until raw.length()) {
          val v = convert(raw.opt(i), comp, context, activity)
          if (v === NO) return NO
          JArray.set(arr, i, v)
        }
        return arr
      }
      if (type.isAssignableFrom(ArrayList::class.java)) return (0 until raw.length()).map { toPlain(raw.opt(it), context, activity) }.toCollection(ArrayList())
      return NO
    }
    val t = boxed(type)
    return when (raw) {
      is String -> when {
        t == String::class.java || t == CharSequence::class.java || t == Any::class.java -> raw
        t == Character::class.java && raw.length == 1 -> raw[0]
        else -> NO
      }
      is Boolean -> if (t == java.lang.Boolean::class.java || t == Any::class.java) raw else NO
      is Number -> when (t) {
        Integer::class.java -> raw.toInt()
        java.lang.Long::class.java -> raw.toLong()
        java.lang.Double::class.java -> raw.toDouble()
        java.lang.Float::class.java -> raw.toFloat()
        java.lang.Short::class.java -> raw.toShort()
        java.lang.Byte::class.java -> raw.toByte()
        Number::class.java, Any::class.java -> raw
        else -> NO
      }
      else -> NO
    }
  }

  private fun toPlain(raw: Any?, context: Context?, activity: Activity?): Any? = when (raw) {
    null, JSONObject.NULL -> null
    is JSONObject -> convert(raw, Any::class.java, context, activity).let { if (it === NO) toMap(raw, context, activity) else it }
    is JSONArray -> (0 until raw.length()).map { toPlain(raw.opt(it), context, activity) }
    else -> raw
  }

  private fun toMap(o: JSONObject, context: Context?, activity: Activity?): HashMap<String, Any?> {
    val m = HashMap<String, Any?>()
    for (k in o.keys()) m[k] = toPlain(o.opt(k), context, activity)
    return m
  }

  private fun boxed(c: Class<*>): Class<*> = when (c) {
    Int::class.javaPrimitiveType -> Integer::class.java
    Long::class.javaPrimitiveType -> java.lang.Long::class.java
    Double::class.javaPrimitiveType -> java.lang.Double::class.java
    Float::class.javaPrimitiveType -> java.lang.Float::class.java
    Boolean::class.javaPrimitiveType -> java.lang.Boolean::class.java
    Short::class.javaPrimitiveType -> java.lang.Short::class.java
    Byte::class.javaPrimitiveType -> java.lang.Byte::class.java
    Char::class.javaPrimitiveType -> Character::class.java
    else -> c
  }

  private fun toJson(v: Any?, depth: Int): Any? = when {
    v == null -> JSONObject.NULL
    v is String || v is Boolean -> v
    v is Char -> v.toString()
    v is Number -> if (v is Double && (v.isNaN() || v.isInfinite())) JSONObject.NULL else if (v is Float && (v.isNaN() || v.isInfinite())) JSONObject.NULL else v
    v is CharSequence -> v.toString()
    v is Enum<*> -> v.name
    v is Class<*> -> JSONObject().put("__class", v.name)
    v is ByteArray && v.size <= 1024 * 1024 -> JSONObject().put("__data", Base64.encodeToString(v, Base64.NO_WRAP))
    depth < 4 && v.javaClass.isArray && JArray.getLength(v) <= 2000 -> JSONArray().also { a -> for (i in 0 until JArray.getLength(v)) a.put(toJson(JArray.get(v, i), depth + 1)) }
    depth < 4 && v is Collection<*> && v.size <= 2000 -> JSONArray().also { a -> v.forEach { a.put(toJson(it, depth + 1)) } }
    depth < 4 && v is Map<*, *> && v.size <= 2000 && v.keys.all { it is String } -> JSONObject().also { o -> v.forEach { (k, x) -> o.put(k as String, toJson(x, depth + 1)) } }
    else -> {
      val desc = try { v.toString() } catch (e: Throwable) { "" }
      JSONObject().put("__ref", keep(v)).put("class", v.javaClass.name).put("description", if (desc.length > 300) desc.take(300) + "…" else desc)
    }
  }
}
