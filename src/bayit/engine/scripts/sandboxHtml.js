/**
 * The page user scripts run in: a hidden WebView on the phone (an iframe
 * on web). Its content security policy allows no network at all, so a
 * script can't send anything anywhere; it only sees what the app sends it
 * and can only ask the app to do things through the returned `actions`.
 *
 * Each script runs in its own background worker inside this page, so a
 * script stuck in a loop never freezes anything: the page stops the worker
 * after SCRIPT_TIMEOUT_MS. Where workers can't start, the script runs in
 * the page itself, and the app reloads the page on timeout instead.
 *
 * Request  { id, code, data, storage, appStore?, lang?, modules?, check?, format? }
 *   lang: "js" (default), "ts", "python" or "lua"; modules: [{ name, lang, code }];
 *   check: only compile (syntax check), run nothing.
 *   format: tidy the code with Prettier, run nothing ({ id, ok, formatted }).
 * Response { id, ok, result, actions, alerts, logs, storage, appStore } or { id, ok: false, error, logs }
 *   logs: what the script wrote with console.log / info / warn / error, as [{ level, text }].
 */
import { SCRIPT_TIMEOUT_MS } from "./runtime.js";
import { LANG_RUNTIMES } from "./langs/runtimes.generated.js";
import { LANG_ADAPTERS } from "./langs/adapters.js";
import { EXPO_UI_MODIFIERS } from "./langs/expoUiModifiers.generated.js";

/** Each extra language's code: its runtime, then how the sandbox runs it. */
export const LANG_SOURCES = Object.fromEntries(
  Object.keys(LANG_ADAPTERS).map((lang) => [
    lang,
    // React apps also get Expo UI's modifiers (SwiftUI / Jetpack Compose).
    `${LANG_RUNTIMES[lang]}\n;${lang === "jsx" ? `${EXPO_UI_MODIFIERS}\n;` : ""}${LANG_ADAPTERS[lang]}`,
  ]),
);
// JSON that is safe inside a <script> tag.
const scriptJson = (v) => JSON.stringify(v).replace(/<\//g, "<\\/");

// The sandbox stops a script itself after this long.
export const WORKER_TIMEOUT_MS = SCRIPT_TIMEOUT_MS;

export const SANDBOX_HTML = `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; worker-src blob:; child-src blob:; connect-src data:">
</head><body><script>
(function () {
  var TIMEOUT_MS = ${WORKER_TIMEOUT_MS};
  // Extra languages (TypeScript, Lua, Python), loaded only when used.
  var LANG_SRC = ${scriptJson(LANG_SOURCES)};
  function installerSource(langs) {
    var src = {};
    langs.forEach(function (l) { if (LANG_SRC[l]) src[l] = LANG_SRC[l]; });
    return "self.__sandboxLangs = self.__sandboxLangs || {};\\n" +
      "var __LANG_SRC = " + JSON.stringify(src) + ";\\n" +
      "self.__installLang = function (l) { if (!self.__sandboxLangs[l] && __LANG_SRC[l]) (0, eval)(__LANG_SRC[l]); };\\n";
  }
  // In this page (used when workers can't start), every language is available.
  (0, eval)(installerSource(Object.keys(LANG_SRC)));
  function langsOf(req) {
    var out = [];
    var add = function (l) { if (l && l !== "js" && out.indexOf(l) < 0) out.push(l); };
    if (req.format) add("prettier");
    else add(req.lang);
    (req.modules || []).forEach(function (m) { add(m && m.lang); });
    // React (JSX) compiles with the TypeScript compiler.
    if (out.indexOf("jsx") >= 0) add("ts");
    return out.sort();
  }
  function send(msg) {
    var text = JSON.stringify(msg);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
    else window.parent.postMessage(text, "*");
  }

  // Runs one request and resolves with the answer. Also copied, as text,
  // into each worker, so it must use nothing from outside itself.
  function runRequest(req) {
    function errorText(err) {
      return String((err && err.message) || err || "שגיאה");
    }
    var PREFIX = '"use strict";\\n';
    // console.log and friends, kept for the editor's console panel.
    var logs = [];
    function show(v) {
      if (typeof v === "string") return v;
      if (v instanceof Error) return String(v.message || v);
      try { var j = JSON.stringify(v); return j === undefined ? String(v) : j; } catch (e) { return String(v); }
    }
    function logger(level) {
      return function () {
        if (logs.length >= 200) return;
        var parts = [];
        for (var i = 0; i < arguments.length; i++) parts.push(show(arguments[i]));
        logs.push({ level: level, text: parts.join(" ").slice(0, 2000) });
      };
    }
    var scriptConsole = { log: logger("log"), info: logger("info"), debug: logger("log"), warn: logger("warn"), error: logger("error") };
    // The line in the user's code where an error happened, when the
    // browser tells us (Safari sets err.line; Chrome has it in the stack).
    function rawLine(e) {
      if (e && typeof e.line === "number") return e.line;
      var m = String((e && e.stack) || "").match(/<anonymous>:(\\d+):\\d+/);
      return m ? Number(m[1]) : null;
    }
    function lineOffset() {
      try { new Function("api", PREFIX + "throw new Error('p')")(); } catch (e) {
        var r = rawLine(e);
        return r == null ? null : r - 1;
      }
      return null;
    }
    var INCOMPLETE = /end of (input|script)|unterminated|unexpected eof|expected .*(\\}|\\))|missing \\}/i;
    function errorLine(err, code) {
      if (err && err.name === "SyntaxError") {
        // Compile longer and longer starts of the code: the first one that
        // fails for a reason other than "it isn't finished" holds the error.
        var lines = String(code).split("\\n");
        for (var k = 1; k <= lines.length; k++) {
          try { new Function("api", PREFIX + lines.slice(0, k).join("\\n")); }
          catch (e) { if (!INCOMPLETE.test(String(e.message))) return k; }
        }
      }
      var raw = rawLine(err);
      var off = lineOffset();
      return raw != null && off != null && raw - off >= 1 ? raw - off : null;
    }
    function fail(err) {
      var code = (err && err.__code) || req.code;
      var lang = (err && err.__lang) || req.lang || "js";
      var line = err && typeof err.__line === "number" ? err.__line : lang === "js" ? errorLine(err, code) : null;
      return { id: req.id, ok: false, error: errorText(err), line: line, module: (err && err.__module) || null, logs: logs };
    }
    // Other languages (TypeScript, Python, Lua) register here when their
    // runtime is loaded into this worker: { check(code), run(code, api, require) }.
    var G = typeof self !== "undefined" ? self : globalThis;
    var LANGS = G.__sandboxLangs || (G.__sandboxLangs = {});
    function langOf(name) {
      var lang = name || "js";
      if (lang !== "js" && !LANGS[lang] && G.__installLang) G.__installLang(lang);
      if (lang === "js" || LANGS[lang]) return lang;
      throw new Error("השפה " + lang + " לא זמינה בגרסה הזו");
    }
    function tag(err, extra) {
      if (err && typeof err === "object") {
        for (var k in extra) if (err[k] === undefined) err[k] = extra[k];
        return err;
      }
      var e = new Error(String(err));
      for (var j in extra) e[j] = extra[j];
      return e;
    }
    function compileJs(code, params) {
      var fn = new Function("console", params || "api", PREFIX + code);
      return function () {
        var args = [scriptConsole];
        for (var i = 0; i < arguments.length; i++) args.push(arguments[i]);
        return fn.apply(this, args);
      };
    }
    // Resolves when the code compiles; rejects with the error.
    function checkCode(lang, code, isModule) {
      return new Promise(function (resolve) {
        if (lang === "js") compileJs(code, "api, module, exports, require");
        resolve(lang === "js" ? null : LANGS[lang].check(code, isModule));
      });
    }
    function plain(value) {
      if (value === undefined || typeof value === "function") return null;
      try { return JSON.parse(JSON.stringify(value)); } catch (e) { return String(value); }
    }
    var actions = [];
    var alerts = [];
    var store = Object.assign({}, req.storage || {});
    // A mini app's store, shared by all its scripts (null outside mini apps).
    var appStore = req.appStore ? Object.assign({}, req.appStore) : null;
    var data = req.data || {};
    var api = {
      data: data,
      shifts: data.shifts || {},
      event: data.event || null,
      action: function (name, args) { actions.push({ action: String(name), args: plain(args) || {} }); },
      saveShift: function (date, shift) { api.action("saveShift", { date: date, shift: shift }); },
      deleteShift: function (date) { api.action("deleteShift", { date: date }); },
      setSetting: function (key, value) { api.action("setSetting", { key: key, value: value }); },
      goTo: function (page) { api.action("goToPage", { page: page }); },
      haptic: function (style) { api.action("haptic", { style: style || "light" }); },
      notify: function (title, body, inSeconds) {
        api.action("notify", { title: title, body: body, inSeconds: inSeconds || 0 });
      },
      share: function (text) { api.action("share", { text: String(text) }); },
      print: function (html) { api.action("print", { html: String(html) }); },
      saveFile: function (name, text) { api.action("saveFile", { name: String(name), text: String(text) }); },
      pickImage: function (key) { api.action("pickImage", { key: String(key) }); },
      openUrl: function (url) { api.action("openUrl", { url: String(url) }); },
      store: {
        get: function (key) { return appStore ? appStore[key] : undefined; },
        set: function (key, value) { if (appStore) appStore[key] = plain(value); },
        remove: function (key) { if (appStore) delete appStore[key]; },
        all: function () { return appStore ? plain(appStore) : {}; },
      },
      alert: function (message) { alerts.push(String(message)); },
      storage: {
        get: function (key) { return store[key]; },
        set: function (key, value) { store[key] = plain(value); },
      },
      block: function (type, props, children) {
        return { type: type, props: props || {}, children: children || undefined };
      },
    };

    // Code modules of the mini app: api.require("name") gives what the
    // module puts in module.exports (JavaScript), or its result (others).
    var modules = {};
    (req.modules || []).forEach(function (m) { if (m && m.name) modules[m.name] = m; });
    var loaded = {};
    function requireModule(name) {
      name = String(name);
      if (loaded[name]) return loaded[name].exports;
      var m = modules[name];
      if (!m) throw new Error('אין מודול בשם "' + name + '"');
      var module = { exports: {} };
      loaded[name] = module;
      var lang;
      try {
        lang = langOf(m.lang);
        if (lang === "js") {
          compileJs(m.code, "api, module, exports, require")(api, module, module.exports, requireModule);
        } else {
          var out = LANGS[lang].run(m.code, api, requireModule, true, req.modules || []);
          if (out !== undefined) module.exports = out;
        }
      } catch (e) {
        delete loaded[name];
        throw tag(e, { __module: name, __code: m.code, __lang: lang || m.lang });
      }
      return module.exports;
    }
    api.require = requireModule;

    // The editor's "format" button: tidy the code, run nothing.
    if (req.format) {
      return new Promise(function (resolve) {
        if (!LANGS.prettier && G.__installLang) G.__installLang("prettier");
        resolve(LANGS.prettier.format(req.code, req.lang));
      }).then(
        function (formatted) { return { id: req.id, ok: true, formatted: formatted }; },
        function (e) {
          var m = String((e && e.message) || e).match(/\\((\\d+):(\\d+)\\)/);
          return { id: req.id, ok: false, error: errorText(e).split("\\n")[0], line: m ? Number(m[1]) : null };
        }
      );
    }

    // Syntax check only: compile every module and the code, run nothing.
    if (req.check) {
      var list = Object.keys(modules).map(function (k) { return modules[k]; });
      var step = Promise.resolve();
      list.forEach(function (m) {
        step = step.then(function () {
          return checkCode(langOf(m.lang), m.code, true).catch(function (e) {
            throw tag(e, { __module: m.name, __code: m.code, __lang: m.lang || "js" });
          });
        });
      });
      if (typeof req.code === "string" && req.code.trim()) {
        step = step.then(function () { return checkCode(langOf(req.lang), req.code, false); });
      }
      return step.then(
        function () { return { id: req.id, ok: true, checked: true }; },
        function (e) { return fail(e); }
      );
    }

    return new Promise(function (resolve) {
      try {
        var lang = langOf(req.lang);
        var fn = lang === "js"
          ? compileJs(req.code)
          : function (a) { return LANGS[lang].run(req.code, a, requireModule, false, req.modules || []); };
        Promise.resolve(fn(api)).then(
          function (result) {
            resolve({ id: req.id, ok: true, result: plain(result), actions: actions, alerts: alerts, logs: logs, storage: store, appStore: appStore });
          },
          function (err) { resolve(fail(err)); }
        );
      } catch (err) {
        resolve(fail(err));
      }
    });
  }

  var workerUrls = {};
  var workersWork = typeof Worker === "function" && typeof Blob === "function";
  // One worker script per set of languages, holding only those runtimes.
  function getWorkerUrl(langs) {
    var key = langs.join(",");
    if (!workerUrls[key]) {
      var src = installerSource(langs) +
        "var runRequest = " + runRequest.toString() + ";\\n" +
        "onmessage = function (e) { runRequest(e.data).then(function (r) { postMessage(r); }); };";
      workerUrls[key] = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    }
    return workerUrls[key];
  }

  function runInPage(req) {
    runRequest(req).then(send);
  }

  function runInWorker(req) {
    var worker;
    try {
      worker = new Worker(getWorkerUrl(langsOf(req)));
    } catch (e) {
      workersWork = false;
      return runInPage(req);
    }
    var done = false;
    function finish(msg) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      worker.terminate();
      if (msg) send(msg);
    }
    var timer = setTimeout(function () {
      finish({ id: req.id, ok: false, timeout: true,
        error: "הסקריפט רץ יותר מ-" + (TIMEOUT_MS / 1000) + " שניות ונעצר" });
    }, TIMEOUT_MS);
    worker.onmessage = function (e) { finish(e.data); };
    worker.onerror = function (e) {
      // The worker could not start (not the script failing: that is caught
      // inside runRequest). Run in the page from now on.
      if (e && e.preventDefault) e.preventDefault();
      workersWork = false;
      finish(null);
      runInPage(req);
    };
    worker.postMessage(req);
  }

  // ---- React mini apps: a long-lived worker per open page ----
  // Runs inside the worker (copied as text).
  function sessionMain() {
    function plain(value) {
      if (value === undefined || typeof value === "function") return null;
      try { return JSON.parse(JSON.stringify(value)); } catch (e) { return String(value); }
    }
    var session = null;
    var openDb = null;
    // Asking the app (or this page) for something that takes time: the
    // internet, a phone feature, a long task. Resolves with its answer.
    var waiting = {};
    var nextRid = 1;
    function request(kind, args) {
      return new Promise(function (resolve, reject) {
        var rid = nextRid++;
        waiting[rid] = { resolve: resolve, reject: reject };
        postMessage({ type: "request", rid: rid, kind: kind, args: plain(args) || {} });
      });
    }
    // The phone's own classes, with nothing compiled (asked through the app,
    // which asks the user once): objc.UIDevice.currentDevice() on iPhone,
    // java.cls("android.os.Build").get("MODEL") on Android. Every call is
    // async. Objects come back as handles you can call again.
    // Callbacks the phone calls (blocks, delegates, listeners), by id.
    var nativeCallbacks = {};
    var nextCallback = 1;
    function addCallback(fn) {
      var id = "cb_" + (nextCallback++) + "_" + Math.random().toString(36).slice(2, 8);
      nativeCallbacks[id] = fn;
      return id;
    }
    function makeBridge(lang) {
      function enc(v) {
        if (v && v.__isHandle) return { __ref: v.__ref };
        if (v && v.__isClass) return { __class: v.__name };
        if (v instanceof Date) return { __date: v.getTime() };
        if (Array.isArray(v)) return v.map(enc);
        if (v && typeof v === "object") {
          var o = {};
          for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = enc(v[k]);
          return o;
        }
        return v === undefined ? null : v;
      }
      function dec(v) {
        if (v && typeof v === "object") {
          if (typeof v.__ref === "string") return handle(v);
          if (typeof v.__class === "string") return cls(v.__class);
          if (typeof v.__date === "number") return new Date(v.__date);
          if (Array.isArray(v)) return v.map(dec);
          var o = {};
          for (var k in v) o[k] = dec(v[k]);
          return o;
        }
        return v;
      }
      function ask(op, req) {
        req.lang = lang;
        req.op = op;
        return request("runtime", req).then(dec);
      }
      // Objective-C: a JS name to a selector, like PyObjC: underscores are
      // colons (setTorchModeOnWithLevel_error_), and one argument adds one.
      function selector(name, n) {
        if (lang !== "objc") return name;
        if (name.indexOf(":") >= 0) return name;
        if (name.indexOf("_") >= 0) return name.split("_").join(":");
        return n > 0 ? name + ":" : name;
      }
      var SKIP = { then: 1, toJSON: 1, constructor: 1, $$typeof: 1, valueOf: 1, inspect: 1, nodeType: 1, "@@__IMMUTABLE_ITERABLE__@@": 1, _reactFragment: 1 };
      // x.ui.method(...) runs on the main (UI) thread; on iPhone every call already does.
      function callable(base, target, main) {
        return new Proxy(base, {
          get: function (t, p) {
            if (p in t) return t[p];
            if (typeof p !== "string" || SKIP[p]) return undefined;
            if (p === "ui" && !main) return callable({}, target, true);
            return function () {
              var args = Array.prototype.slice.call(arguments);
              var req = { target: target, name: selector(p, args.length), args: enc(args) };
              if (main) req.main = true;
              return ask("call", req);
            };
          },
        });
      }
      function handle(info) {
        var target = { ref: info.__ref };
        var base = {
          __isHandle: true,
          __ref: info.__ref,
          className: info["class"],
          description: info.description,
          call: function (name) { var args = Array.prototype.slice.call(arguments, 1); return ask("call", { target: target, name: name, args: enc(args) }); },
          get: function (key) { return ask("get", { target: target, key: String(key) }); },
          set: function (key, value) { return ask("set", { target: target, key: String(key), value: enc(value) }); },
          release: function () { return ask("release", { refs: [info.__ref] }); },
          methods: function () { return ask("methods", { "class": info["class"] }); },
          toString: function () { return "[" + info["class"] + " " + (info.description || "") + "]"; },
        };
        return callable(base, target);
      }
      var classes = {};
      function cls(name) {
        name = String(name);
        if (classes[name]) return classes[name];
        var target = { "class": name };
        var base = {
          __isClass: true,
          __name: name,
          className: name,
          call: function (m) { var args = Array.prototype.slice.call(arguments, 1); return ask("call", { target: target, name: m, args: enc(args) }); },
          // A new object: objc: new() or new("initWithStyle:", 2); java: new(...constructorArgs).
          "new": function () {
            var args = Array.prototype.slice.call(arguments);
            if (lang === "objc") {
              var init = args.length && typeof args[0] === "string" && args[0].indexOf("init") === 0 ? args.shift() : "init";
              return ask("new", { "class": name, init: selector(init, args.length), args: enc(args) });
            }
            return ask("new", { "class": name, args: enc(args) });
          },
          get: function (key) { return ask("get", { target: target, key: String(key) }); },
          set: function (key, value) { return ask("set", { target: target, key: String(key), value: enc(value) }); },
          methods: function () { return ask("methods", { "class": name }); },
          exists: function () { return ask("exists", { "class": name }); },
          toString: function () { return "[class " + name + "]"; },
        };
        classes[name] = callable(base, target);
        return classes[name];
      }
      // Method names of an implementation object, as the phone names them.
      function implNames(impl) {
        var out = [];
        for (var k in impl) if (typeof impl[k] === "function") out.push(k);
        return out;
      }
      var root = {
        cls: cls,
        lang: lang,
        __ask: ask,
        __enc: enc,
        __dec: dec,
        available: function () { return api0.os === (lang === "objc" ? "ios" : "android"); },
        releaseAll: function () { return ask("releaseAll", {}); },
      };
      if (lang === "objc") {
        root.symbol = function (name) { return ask("symbol", { name: String(name) }); };
        // A block (completion handler): objc.block("B@", (ok, error) => ...). Shape letters:
        // @ object, B bool, i/l/q integer, d double, f float; up to 4 objects/integers and 4 doubles.
        root.block = function (shape, fn) {
          var id = addCallback({ fn: fn, decode: dec });
          return ask("block", { callback: id, shape: String(shape || "") });
        };
        // A delegate: objc.delegate(["CLLocationManagerDelegate"], { locationManager_didUpdateLocations_(m, locs) {} }).
        // Keys are selectors with _ for :, like calls. opts: { returns: { selector: value }, types: { selector: "v@:@" } }.
        root.delegate = function (protocols, impl, opts) {
          var o = opts || {};
          var map = {};
          implNames(impl).forEach(function (k) { map[k.indexOf(":") >= 0 ? k : k.indexOf("_") >= 0 ? k.split("_").join(":") : k] = k; });
          var id = addCallback({ impl: impl, map: map, decode: dec });
          return ask("delegate", { callback: id, protocols: [].concat(protocols || []), selectors: Object.keys(map), returns: o.returns || null, types: o.types || null });
        };
        // An Apple framework the app doesn't load by itself: objc.loadFramework("MapKit").
        root.loadFramework = function (name) { return ask("loadFramework", { name: String(name) }); };
      }
      if (lang === "java") {
        root.context = function () { return ask("context", {}); };
        root.activity = function () { return ask("activity", {}); };
        // A listener: java.proxy("android.hardware.SensorEventListener", { onSensorChanged(e) {} }).
        root.proxy = function (interfaces, impl, opts) {
          var o = opts || {};
          var map = {};
          if (typeof impl === "function") map["*"] = "*";
          else implNames(impl).forEach(function (k) { map[k] = k; });
          var id = addCallback({ impl: impl, map: map, decode: dec });
          return ask("proxy", { callback: id, interfaces: [].concat(interfaces || []), returns: o.returns || null });
        };
      }
      // objc.UIDevice is objc.cls("UIDevice").
      return new Proxy(root, {
        get: function (t, p) {
          if (p in t) return t[p];
          if (typeof p !== "string" || SKIP[p]) return undefined;
          return cls(p);
        },
      });
    }
    var api0 = { os: "" };
    function makeApi(h) {
      var pending = [];
      function flush() {
        if (!pending.length) return;
        var a = pending;
        pending = [];
        postMessage({ type: "actions", actions: a });
      }
      var api = {
        action: function (name, args) {
          pending.push({ action: String(name), args: plain(args) || {} });
          Promise.resolve().then(flush);
        },
        saveShift: function (date, shift) { api.action("saveShift", { date: date, shift: shift }); },
        deleteShift: function (date) { api.action("deleteShift", { date: date }); },
        setSetting: function (key, value) { api.action("setSetting", { key: key, value: value }); },
        goTo: function (page) { api.action("goToPage", { page: page }); },
        haptic: function (style) { api.action("haptic", { style: style || "light" }); },
        notify: function (title, body, inSeconds) { api.action("notify", { title: title, body: body, inSeconds: inSeconds || 0 }); },
        // api.share(text) opens the phone's share menu. Things shared TO this app
        // from that menu: api.share.accept(["text", "url", "image", "file"]) once, then
        // api.share.received() gives them ([{ id, at, items }]).
        share: (function () {
          var share = function (text) { api.action("share", { text: String(text) }); };
          share.accept = function (kinds) { return request("share", { op: "accept", kinds: kinds === undefined ? true : kinds }); };
          share.received = function () { return request("share", { op: "received" }); };
          return share;
        })(),
        print: function (html) { api.action("print", { html: String(html) }); },
        saveFile: function (name, text) { api.action("saveFile", { name: String(name), text: String(text) }); },
        pickImage: function (key) { api.action("pickImage", { key: String(key) }); },
        openUrl: function (url) { api.action("openUrl", { url: String(url) }); },
        close: function () { api.action("closeMiniApp", {}); },
        // The internet, only for apps the user allowed (the app asks once).
        fetch: function (url, options) {
          var o = options || {};
          return request("fetch", { url: String(url), method: o.method || "GET", headers: o.headers || {}, body: o.body == null ? null : String(o.body) })
            .then(function (r) {
              return {
                ok: r.status >= 200 && r.status < 300, status: r.status, headers: r.headers || {}, url: r.url,
                text: function () { return Promise.resolve(r.text); },
                json: function () { return Promise.resolve(JSON.parse(r.text)); },
              };
            });
        },
        // Phone features. Each asks the user's permission the first time.
        device: {
          location: function () { return request("location"); },
          motion: function () { return request("motion"); },
          takePhoto: function (key) { return request("takePhoto", { key: key || "" }); },
          pickContact: function () { return request("pickContact"); },
          addToCalendar: function (event) { return request("addToCalendar", event); },
          clipboard: {
            get: function () { return request("clipboardGet"); },
            set: function (text) { return request("clipboardSet", { text: String(text) }); },
          },
        },
        // A compiled plugin (Swift / Kotlin) loaded without a new build: api.plugin("name", input).
        plugin: function (name, input) { return request("plugin", { name: String(name), input: input === undefined ? null : input }); },
        // The phone's own classes by name (see makeBridge).
        objc: makeBridge("objc"),
        java: makeBridge("java"),
        // Swift-only Apple frameworks, compiled into SalaryApp once (CryptoKit,
        // Apple Intelligence). Data is text or { base64 }; bytes come back as base64.
        swift: (function () {
          var call = function (name, a) { return request("swift", { name: name, args: a || {} }); };
          var opt = function (v) { return v === undefined ? null : v; };
          // Keys, sealed boxes and signatures come back as base64 text: they go back in as is.
          var raw = function (v) { return typeof v === "string" ? { base64: v } : opt(v); };
          // Any Swift function by name, with nothing compiled (iPhone, needs the
          // direct access permission). swift.find gives the symbol; the app says
          // what each value is, and what comes back:
          //   swift.fn("$s...", { args: [5, "text", swift.double(1)], returns: "String" })
          var bridge = makeBridge("objc");
          var rt = function (op, req) { return bridge.__ask(op, req); };
          var tag = function (o) { o.__swiftArg = true; return o; };
          var arg = function (a) {
            if (a && a.__isHandle === true) return { k: "object", v: bridge.__enc(a) };
            if (a && a.__swiftArg === true) return a.k === "value" || a.k === "object" ? { k: a.k, type: a.type, pass: a.pass, v: bridge.__enc(a.v) } : a;
            return a;
          };
          var swiftCall = function (op, symbol, o) {
            var auto = op === "swiftAuto";
            var req = { symbol: String(symbol), args: auto ? bridge.__enc(o.args || []) : (o.args || []).map(arg) };
            if (!auto) req.returns = o.returns == null ? null : o.returns;
            if (o.self != null) req.self = auto ? bridge.__enc(o.self) : arg(o.self);
            if (typeof o.owned === "boolean") req.owned = o.owned;
            return new Promise(function (resolve, reject) {
              var id = addCallback({
                decode: bridge.__dec,
                fn: function (answer) {
                  delete nativeCallbacks[id];
                  if (answer && answer.ok) resolve(answer.value);
                  else reject(new Error((answer && answer.error) || "Swift"));
                },
              });
              req.callback = id;
              rt(op, req).then(
                function (v) {
                  if (v && v.__swiftPending === true) return;
                  delete nativeCallbacks[id];
                  resolve(v);
                },
                function (e) { delete nativeCallbacks[id]; reject(e); }
              );
            });
          };
          return {
            call: call,
            find: function (query, o) { o = o || {}; return rt("swiftFind", { query: String(query || ""), image: o.image || o.framework || "", limit: o.limit || 60 }); },
            type: function (name) { return rt("swiftType", { type: String(name) }); },
            conforms: function (type, protocol) { return rt("swiftWitness", { type: String(type), protocol: String(protocol) }); },
            // An async function answers later, through a callback; either way a Promise comes back.
            fn: function (symbol, o) { return swiftCall("swiftCall", symbol, o || {}); },
            // The same, with plain values: the function's own name says what each one is.
            // Works for simple signatures (numbers, text, lists, simple methods); the rest need swift.fn.
            auto: function (symbol, o) { return swiftCall("swiftAuto", symbol, Array.isArray(o) ? { args: o } : o || {}); },
            name: function (symbol) { return rt("swiftName", { symbol: String(symbol) }); },
            "int": function (v) { return tag({ k: "int", v: v }); },
            "double": function (v) { return tag({ k: "double", v: v }); },
            "float": function (v) { return tag({ k: "float", v: v }); },
            bool: function (v) { return tag({ k: "bool", v: v }); },
            object: function (v) { return tag({ k: "object", v: v }); },
            // A value of any Swift type, made from a JS value: swift.value("[String]", ["a"]).
            // pass: "direct" (registers), "indirect" (by address: generics, big or non-frozen types), "doubles".
            value: function (type, v, pass) { return tag({ k: "value", type: String(type), v: v, pass: pass }); },
            // For a generic function: the type itself, and its proof of following a protocol.
            meta: function (type) { return tag({ k: "type", type: String(type) }); },
            witness: function (type, protocol) { return tag({ k: "witness", type: String(type), protocol: String(protocol) }); },
            crypto: {
              sha256: function (data) { return call("crypto.sha256", { data: data }); },
              sha384: function (data) { return call("crypto.sha384", { data: data }); },
              sha512: function (data) { return call("crypto.sha512", { data: data }); },
              hmac: function (key, data, hash) { return call("crypto.hmac", { key: key, data: data, hash: opt(hash) }); },
              random: function (count) { return call("crypto.random", { count: count || 32 }); },
              seal: function (data, key) { return call("crypto.seal", { data: data, key: raw(key) }); },
              open: function (sealed, key) { return call("crypto.open", { sealed: raw(sealed), key: raw(key) }); },
              chachaSeal: function (data, key) { return call("crypto.chachaSeal", { data: data, key: raw(key) }); },
              chachaOpen: function (sealed, key) { return call("crypto.chachaOpen", { sealed: raw(sealed), key: raw(key) }); },
              signingKey: function () { return call("crypto.signingKey"); },
              sign: function (privateKey, data) { return call("crypto.sign", { privateKey: raw(privateKey), data: data }); },
              verify: function (publicKey, data, signature) { return call("crypto.verify", { publicKey: raw(publicKey), data: data, signature: raw(signature) }); },
              agreementKey: function () { return call("crypto.agreementKey"); },
              agree: function (privateKey, publicKey, o) {
                o = o || {};
                return call("crypto.agree", { privateKey: raw(privateKey), publicKey: raw(publicKey), salt: opt(o.salt), info: opt(o.info) });
              },
            },
            // Apple Intelligence on the phone (iOS 26, no network).
            ai: {
              status: function () { return call("ai.status"); },
              respond: function (prompt, instructions) { return call("ai.respond", { prompt: String(prompt), instructions: opt(instructions) }); },
            },
          };
        })(),
        // Reminders at a time or on repeat: api.reminders.add({ id, title, body, at | inSeconds | repeat + hour }).
        reminders: {
          add: function (o) { return request("remind", Object.assign({}, o, { op: "add" })); },
          cancel: function (id) { return request("remind", { op: "cancel", id: id === undefined ? null : id }); },
          list: function () { return request("remind", { op: "list" }); },
        },
        // Notifications with the app's own name and picture (the user turns them on per app):
        // api.notifications.send({ title, body, data }) now; .schedule({ id, title, body, at | inSeconds | repeat + hour }).
        notifications: {
          send: function (o, body) {
            if (typeof o !== "object" || o === null) o = { title: o, body: body };
            return request("remind", Object.assign({}, o, { op: "send" }));
          },
          schedule: function (o) { return request("remind", Object.assign({}, o, { op: "add" })); },
          cancel: function (id) { return request("remind", { op: "cancel", id: id === undefined ? null : id }); },
          list: function () { return request("remind", { op: "list" }); },
          enabled: function () { return request("remind", { op: "status" }); },
          // "Push" with no server: בית looks at an address now and then (also when closed)
          // and notifies when it changes: watch({ id, url, field, every, title, body: "{{value}}" }).
          watch: function (o) { return request("watch", { op: "add", watch: o }); },
          unwatch: function (id) { return request("watch", { op: "remove", id: id === undefined ? null : id }); },
          watches: function () { return request("watch", { op: "list" }); },
        },
        // Sounds: a tone, or a sound file as base64.
        sound: {
          tone: function (frequency, ms, volume) { return request("sound", { op: "tone", frequency: frequency || 880, ms: ms || 200, volume: volume === undefined ? 0.5 : volume }); },
          play: function (base64, type) { return request("sound", { op: "play", base64: String(base64), type: type || "mp3" }); },
        },
        // The phone's code scanner: resolves with { data, type }, or null when closed.
        scanCode: function (types) { return request("scanCode", { types: types || ["qr"] }); },
        // The app's own files, and picking a file from the phone.
        files: {
          write: function (name, text) { return request("files", { op: "write", name: name, text: String(text) }); },
          writeBase64: function (name, base64) { return request("files", { op: "write", name: name, base64: String(base64) }); },
          read: function (name, as) { return request("files", { op: "read", name: name, as: as || "text" }); },
          exists: function (name) { return request("files", { op: "exists", name: name }); },
          list: function () { return request("files", { op: "list" }); },
          delete: function (name) { return request("files", { op: "delete", name: name }); },
          share: function (name) { return request("files", { op: "share", name: name }); },
          pick: function (o) { o = o || {}; return request("files", { op: "pick", types: o.types || null, as: o.as || "text" }); },
        },
        // Other apps: the list, opening one with values, and messages between apps.
        apps: {
          list: function () { return request("apps", { op: "list" }); },
          open: function (app, params) { return request("apps", { op: "open", app: String(app), params: params === undefined ? null : params }); },
          launch: function () { return request("apps", { op: "launch" }); },
          send: function (app, message) { return request("apps", { op: "send", app: String(app), message: message === undefined ? null : message }); },
          inbox: function (keep) { return request("apps", { op: "inbox", keep: keep === true }); },
        },
        // The app's home screen widget: what it shows, filled by בית from the
        // app's store ({{name}} slots), so it stays up to date by itself.
        // api.widget.set({ items: [{ type: "value", text: "{{count}}" }] }).
        widget: {
          set: function (w) { return request("widget", { op: "set", widget: w }); },
          clear: function () { return request("widget", { op: "clear" }); },
          get: function () { return request("widget", { op: "get" }); },
          // The button on the widget that opened the app, or null.
          action: function () {
            return request("apps", { op: "launch" }).then(function (l) {
              return l && l.from && l.from.id === "widget" && l.params ? l.params.action || null : null;
            });
          },
        },
        // The number on the app's tile and quick action; בית's icon shows the sum.
        badge: {
          set: function (n) { return request("badge", { op: "set", value: n }); },
          clear: function () { return request("badge", { op: "set", value: 0 }); },
          get: function () { return request("badge", { op: "get" }); },
        },
        // Things the app does, as Siri / Shortcuts actions: api.actions.set([{ id: "add", title: "הוספת כוס" }]).
        // The one that opened the app: api.actions.launched() (also a widget button or a Live Activity button).
        actions: {
          set: function (list) { return request("actions", { op: "set", list: list || [] }); },
          get: function () { return request("actions", { op: "get" }); },
          launched: function () {
            return request("apps", { op: "launch" }).then(function (l) {
              return l && l.from && l.from.id === "widget" && l.params ? l.params.action || null : null;
            });
          },
        },
        // Lock screen and Dynamic Island (Android: an ongoing notification):
        // api.liveActivity.start({ title, subtitle, value, progress, timer: { start } | { end }, button: { label, action } }).
        liveActivity: {
          start: function (o) { return request("liveActivity", { op: "start", activity: o }); },
          update: function (o) { return request("liveActivity", { op: "start", activity: o }); },
          end: function () { return request("liveActivity", { op: "end" }); },
          supported: function () { return request("liveActivity", { op: "supported" }); },
        },
        // <Map> asks once for the internet (map pictures); this asks the same way.
        maps: {
          allow: function () { return request("map", { op: "allow" }); },
        },
        // Salary values of any month, and the jobs.
        salary: {
          month: function (year, month) { return request("salary", { op: "month", year: year, month: month }); },
          jobs: function () { return request("salary", { op: "jobs" }); },
        },
        // Kotlin functions packed into SalaryApp, by name (Android, with the direct
        // access permission). A top-level Kotlin function lives in a class named
        // after its file: kotlin.fn("kotlin.text.StringsKt", "repeat", "ab", 3).
        kotlin: (function () {
          var bridge = makeBridge("java");
          return {
            find: function (query, o) { o = o || {}; return bridge.__ask("find", { query: String(query || ""), "package": o["package"] || "", limit: o.limit || 60 }); },
            fn: function (className, name) {
              var c = bridge.cls(className);
              return c.call.apply(c, Array.prototype.slice.call(arguments, 1));
            },
            // A suspend function: it gets a Continuation, and answers through it when it is done.
            suspend: function (className, name) {
              var args = Array.prototype.slice.call(arguments, 2);
              var failed = function (v) { return v && v.__isHandle === true && String(v.className).indexOf("kotlin.Result$Failure") === 0; };
              return bridge.cls("kotlin.coroutines.EmptyCoroutineContext").get("INSTANCE").then(function (context) {
                return new Promise(function (resolve, reject) {
                  var settle = function (v) { failed(v) ? reject(new Error(String(v.description || "Kotlin"))) : resolve(v); };
                  bridge.proxy("kotlin.coroutines.Continuation", { resumeWith: settle }, { returns: { getContext: bridge.__enc(context) } }).then(function (continuation) {
                    var c = bridge.cls(className);
                    return c.call.apply(c, [name].concat(args, [continuation])).then(function (v) {
                      // COROUTINE_SUSPENDED: the answer comes later, through resumeWith.
                      if (v && v.__isHandle === true && String(v.className).indexOf("kotlin.coroutines.intrinsics.CoroutineSingletons") === 0) return;
                      settle(v);
                    });
                  }).catch(reject);
                });
              });
            },
          };
        })(),
        // How fast taps come back drawn: { count, last, median, p90 } in ms, and the screen's size in nodes.
        perf: function (reset) { return request("perf", { reset: !!reset }); },
        // A native package compiled into this build: pkg.path(...args), answered by the app.
        native: function (pkg, path, args) { return request("native", { pkg: String(pkg), path: String(path), args: args || [] }); },
        // Heavy work, away from the screen: fn runs in its own worker with
        // only its args (no closures), for up to "seconds" (max 60).
        longTask: function (fn, args, seconds) {
          return request("longTask", { code: String(fn), args: args === undefined ? null : args, seconds: seconds || 30 });
        },
        alert: function (message) { postMessage({ type: "alert", message: String(message) }); },
        store: {
          get: function (key) { return h.store()[key]; },
          set: function (key, value) { h.store()[key] = plain(value); h.storeChanged(); },
          remove: function (key) { delete h.store()[key]; h.storeChanged(); },
          all: function () { return plain(h.store()); },
        },
      };
      Object.defineProperty(api, "data", { get: h.data });
      Object.defineProperty(api, "shifts", { get: function () { return h.data().shifts || {}; } });
      return api;
    }
    onmessage = function (e) {
      var m = e.data || {};
      if (m.type === "ping") return postMessage({ type: "pong" });
      if (m.type === "nativeEvent") {
        // The phone called a block, delegate or listener of this app.
        var cb = nativeCallbacks[m.id];
        if (!cb) return;
        try {
          var args = (m.args || []).map(cb.decode);
          if (cb.fn) cb.fn.apply(null, args);
          else if (typeof cb.impl === "function") cb.impl.apply(null, [m.name].concat(args));
          else {
            var key = cb.map[m.name] || cb.map[String(m.name || "").split(":").join("_")];
            if (key && typeof cb.impl[key] === "function") cb.impl[key].apply(cb.impl, args);
          }
        } catch (err) {
          postMessage({ type: "error", error: String((err && err.message) || err), line: (err && err.__line) || null });
        }
        return;
      }
      if (m.type === "response") {
        var w = waiting[m.rid];
        delete waiting[m.rid];
        if (w) m.ok ? w.resolve(m.value) : w.reject(new Error(m.error || "שגיאה"));
        return;
      }
      try {
        if (m.type === "start") {
          api0.os = String(m.os || "");
          if (self.__installLang) self.__installLang("jsx");
          // fetch() works as on the web, through api.fetch (with permission).
          self.fetch = function (url, o) { return session && session.api ? session.api.fetch(url, o) : Promise.reject(new Error("no app")); };
          var begin = function () { session = self.__sandboxLangs.jsx.session(m, function (msg) { postMessage(msg); }, makeApi); };
          if (m.wantsDb && self.__installLang) {
            // The app keeps a database: open it first, then draw.
            self.__installLang("sql");
            self.__sandboxLangs.sql.open(m.db || null, function (b64) { postMessage({ type: "db", data: b64 }); })
              .then(function (db) { m.__db = db; openDb = db; begin(); }, function (err) {
                postMessage({ type: "error", where: "start", error: String((err && err.message) || err) });
              });
          } else begin();
        } else if (session && m.type === "event") session.event(m.h, m.args);
        else if (session && m.type === "data") session.data(m.data, m.appStore);
        else if (session && m.type === "resync") { if (session.resync) session.resync(); }
        else if (m.type === "navBack") postMessage({ type: "navBack", id: m.id, handled: !!(session && session.back && session.back()) });
        else if (m.type === "stop") {
          if (session) session.stop();
          if (openDb) openDb.flush();
          postMessage({ type: "stopped" });
        }
      } catch (err) {
        postMessage({ type: "error", error: String((err && err.message) || err), line: (err && err.__line) || null, module: (err && err.__module) || null });
      }
    };
  }
  var sessionUrls = {};
  function getSessionUrl(langs) {
    var key = langs.join(",");
    if (!sessionUrls[key]) {
      var src = installerSource(langs) + "(" + sessionMain.toString() + ")();";
      sessionUrls[key] = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    }
    return sessionUrls[key];
  }
  var sessions = {};
  // True when the app's worker hasn't answered for too long. When this check
  // itself comes late, the phone had paused the whole page (SalaryApp was in
  // the background, or the screen was off): the app wasn't stuck, so the
  // count starts again.
  function stuck(s, now) {
    var late = now - s.lastTick > 2500;
    s.lastTick = now;
    if (late) { s.lastPong = Math.max(s.lastPong, now); return false; }
    return now - s.lastPong > TIMEOUT_MS + 1000;
  }
  function onSession(m) {
    var sid = m.session;
    var s = sessions[sid];
    if (m.type === "start") {
      if (s) { clearInterval(s.timer); s.worker.terminate(); }
      var worker;
      try {
        worker = new Worker(getSessionUrl(langsOf({ lang: "jsx", modules: m.modules }).concat(m.wantsDb ? ["sql"] : [])));
      } catch (e) {
        return send({ session: sid, type: "error", fatal: true, error: String(e && e.message || e) });
      }
      // Started late: the first render may load the language runtimes.
      s = sessions[sid] = { worker: worker, lastPong: Date.now() + 3000 };
      worker.onmessage = function (e) {
        if (e.data && e.data.type === "pong") { s.lastPong = Date.now(); return; }
        if (e.data && e.data.type === "request" && e.data.kind === "longTask") return runLongTask(worker, e.data);
        send(Object.assign({ session: sid }, e.data));
      };
      worker.onerror = function (e) {
        if (e && e.preventDefault) e.preventDefault();
        send({ session: sid, type: "error", error: String((e && e.message) || "שגיאה") });
      };
      // A page stuck in a loop stops answering: stop it.
      s.lastTick = Date.now();
      s.timer = setInterval(function () {
        worker.postMessage({ type: "ping" });
        if (stuck(s, Date.now())) {
          clearInterval(s.timer);
          worker.terminate();
          delete sessions[sid];
          send({ session: sid, type: "error", fatal: true,
            error: "האפליקציה נתקעה יותר מ-" + (TIMEOUT_MS / 1000) + " שניות ונעצרה" });
        }
      }, 1000);
      var start = Object.assign({}, m);
      delete start.session;
      worker.postMessage(start);
      return;
    }
    if (!s) return;
    if (m.type === "stop") {
      // The app saves its database first, then says it stopped.
      clearInterval(s.timer);
      delete sessions[sid];
      var w = s.worker;
      var end = setTimeout(function () { w.terminate(); }, 1500);
      w.onmessage = function (e) {
        var d = e.data || {};
        if (d.type === "db") send({ session: sid, type: "db", data: d.data });
        if (d.type === "stopped") { clearTimeout(end); w.terminate(); }
      };
      w.postMessage({ type: "stop" });
      return;
    }
    var fwd = Object.assign({}, m);
    delete fwd.session;
    s.worker.postMessage(fwd);
  }

  // api.longTask: the function's text runs in a worker of its own, which
  // is stopped after its time (at most a minute).
  var LONG_SRC = "onmessage = function (e) { var r; try { r = (0, eval)('(' + e.data.code + ')')(e.data.args); } catch (err) { postMessage({ ok: false, error: String(err && err.message || err) }); return; }" +
    " Promise.resolve(r).then(function (v) { postMessage({ ok: true, value: JSON.parse(JSON.stringify(v === undefined ? null : v)) }); }, function (err) { postMessage({ ok: false, error: String(err && err.message || err) }); }); };";
  var longUrl = null;
  function runLongTask(sessionWorker, req) {
    var reply = function (msg) { sessionWorker.postMessage(Object.assign({ type: "response", rid: req.rid }, msg)); };
    var w;
    try {
      longUrl = longUrl || URL.createObjectURL(new Blob([LONG_SRC], { type: "text/javascript" }));
      w = new Worker(longUrl);
    } catch (e) {
      return reply({ ok: false, error: String(e && e.message || e) });
    }
    var seconds = Math.min(60, Math.max(1, Number(req.args.seconds) || 30));
    var timer = setTimeout(function () {
      w.terminate();
      reply({ ok: false, error: "המשימה רצה יותר מ-" + seconds + " שניות ונעצרה" });
    }, seconds * 1000);
    w.onmessage = function (e) { clearTimeout(timer); w.terminate(); reply(e.data); };
    w.onerror = function (e) {
      if (e && e.preventDefault) e.preventDefault();
      clearTimeout(timer); w.terminate();
      reply({ ok: false, error: String((e && e.message) || "שגיאה") });
    };
    w.postMessage({ code: req.args.code, args: req.args.args });
  }

  function onMessage(event) {
    var req;
    try { req = JSON.parse(event.data); } catch (e) { return; }
    if (req && req.session) return onSession(req);
    if (!req || typeof req.code !== "string") return;
    if (workersWork) runInWorker(req);
    else runInPage(req);
  }
  window.addEventListener("message", onMessage);
  document.addEventListener("message", onMessage);
  send({ ready: true });
})();
</script></body></html>`;
