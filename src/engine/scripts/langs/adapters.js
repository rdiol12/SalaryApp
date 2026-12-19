/**
 * How the sandbox runs each extra language, as code (text) that runs in
 * the sandbox after the language's runtime (runtimes.generated.js). Each
 * registers self.__sandboxLangs[lang] = { check(code, isModule), run(code, api, require, isModule, modules) }.
 * check and run may return promises. Errors carry __line (and __module)
 * so the editor can point at the line.
 *
 * Kept as text: the app's JS engine (Hermes) can't turn functions back
 * into source, and this code only ever runs inside the sandbox.
 */

const TS = String.raw`
(function () {
  var S = self.__sucrase;
  function toJs(code, isModule) {
    try {
      // A script may "return" at the top, so it is wrapped on its first
      // line (line numbers stay the same).
      return isModule
        ? S.transform(code, { transforms: ["typescript", "imports"] }).code
        : S.transform("(async function (api, require) {" + code + "\n})", { transforms: ["typescript"] }).code;
    } catch (e) {
      var err = new SyntaxError(String(e.message).replace(/\s*\(\d+:\d+\)\s*$/, ""));
      if (e.loc) err.__line = e.loc.line;
      throw err;
    }
  }
  self.__sandboxLangs.ts = {
    check: function (code, isModule) { toJs(code, isModule); },
    run: function (code, api, req, isModule) {
      var js = toJs(code, isModule);
      if (isModule) {
        var module = { exports: {} };
        new Function("api", "module", "exports", "require", js)(api, module, module.exports, req);
        return module.exports;
      }
      return new Function("return " + js)()(api, req);
    },
  };
})();
`;

const LUA = String.raw`
(function () {
  var F = self.fengari;
  // Lua side: api with Lua tables turned into JS objects on the way out.
  var PRELUDE = [
    'local js = require "js"',
    'local J = js.global.__luaApi',
    'local function tojs(v)',
    '  if type(v) ~= "table" then return v end',
    '  local n = #v',
    '  local isArray = n > 0',
    '  if isArray then for k in pairs(v) do if type(k) ~= "number" then isArray = false break end end end',
    '  local o',
    '  if isArray then',
    '    o = js.new(js.global.Array)',
    '    for i = 1, n do o:push(tojs(v[i])) end',
    '  else',
    '    o = js.new(js.global.Object)',
    '    for k, x in pairs(v) do o[tostring(k)] = tojs(x) end',
    '  end',
    '  return o',
    'end',
    'local function call(name) return function(...) local a = table.pack(...) for i = 1, a.n do a[i] = tojs(a[i]) end return J[name](J, table.unpack(a, 1, a.n)) end end',
    'local api = { data = J.data, shifts = J.shifts, event = J.event, tojs = tojs }',
    'for _, name in ipairs({ "action", "saveShift", "deleteShift", "setSetting", "goTo", "haptic", "notify", "share", "print", "saveFile", "pickImage", "openUrl", "alert", "require" }) do api[name] = call(name) end',
    'api.block = function(t, props, children) return { type = t, props = props or {}, children = children } end',
    'local function box(obj) return { get = function(k) return obj:get(k) end, set = function(k, v) obj:set(k, tojs(v)) end, remove = function(k) if obj.remove then obj:remove(k) end end } end',
    'api.store = box(J.store)',
    'api.storage = box(J.storage)',
    'print = function(...) local t = {} for i = 1, select("#", ...) do t[#t + 1] = tostring((select(i, ...))) end J:alert(table.concat(t, " ")) end',
    'local chunk, err = load(js.global.__luaSrc, "=code", "t", setmetatable({ api = api }, { __index = _G }))',
    'if not chunk then error(err, 0) end',
    'return tojs(chunk())',
  ].join("\n");
  function luaError(e) {
    var text = String((e && e.message) || e);
    var err = new Error(text.replace(/^code:\d+:\s*/, ""));
    var m = text.match(/code:(\d+):/);
    if (m) err.__line = Number(m[1]);
    return err;
  }
  self.__sandboxLangs.lua = {
    check: function (code) {
      var L = F.L;
      var status = F.lauxlib.luaL_loadbuffer(L, F.to_luastring(code), null, F.to_luastring("=code"));
      var msg = status !== 0 ? F.to_jsstring(F.lua.lua_tostring(L, -1)) : null;
      F.lua.lua_pop(L, 1);
      if (msg) throw luaError(msg);
    },
    run: function (code, api, req) {
      var prevSrc = self.__luaSrc;
      var prevApi = self.__luaApi;
      self.__luaSrc = code;
      self.__luaApi = Object.assign({}, api, { require: req });
      try {
        var out = F.load(PRELUDE)();
        return out === undefined ? null : out;
      } catch (e) {
        throw luaError(e);
      } finally {
        self.__luaSrc = prevSrc;
        self.__luaApi = prevApi;
      }
    },
  };
})();
`;

const PYTHON = String.raw`
(function () {
  // Python talks to the app through JSON, so Python code only ever sees
  // plain dicts and lists. "import api" gives this module:
  var API_PY = [
    'import json',
    'import _app',
    'data = json.loads(_app.data_json)',
    'shifts = data.get("shifts", {})',
    'event = data.get("event")',
    'def _call(name, *args):',
    '    r = _app.call(name, json.dumps(args))',
    '    return json.loads(r) if r else None',
    'def action(name, args=None): _call("action", name, args or {})',
    'def save_shift(date, shift): _call("saveShift", date, shift)',
    'def delete_shift(date): _call("deleteShift", date)',
    'def set_setting(key, value): _call("setSetting", key, value)',
    'def go_to(page): _call("goTo", page)',
    'def haptic(style="light"): _call("haptic", style)',
    'def notify(title, body="", in_seconds=0): _call("notify", title, body, in_seconds)',
    'def share(text): _call("share", str(text))',
    'def print_html(html): _call("print", html)',
    'def save_file(name, text): _call("saveFile", name, text)',
    'def pick_image(key): _call("pickImage", key)',
    'def open_url(url): _call("openUrl", url)',
    'def alert(message): _call("alert", str(message))',
    'def block(type, props=None, children=None):',
    '    b = {"type": type, "props": props or {}}',
    '    if children: b["children"] = children',
    '    return b',
    'class _Box:',
    '    def __init__(self, name): self._n = name',
    '    def get(self, key, default=None):',
    '        v = _call(self._n + ".get", key)',
    '        return default if v is None else v',
    '    def set(self, key, value): _call(self._n + ".set", key, value)',
    '    def remove(self, key): _call(self._n + ".remove", key)',
    'store = _Box("store")',
    'storage = _Box("storage")',
    'def require(name): return _call("require", name)',
  ].join("\n");

  function pyError(e) {
    var text = String((e && e.message) || e).trim();
    var lines = text.split("\n");
    var err = new Error(lines[lines.length - 1]);
    var re = /File "([^"]+)", line (\d+)/g;
    var m;
    var file = null;
    var line = null;
    while ((m = re.exec(text))) { file = m[1]; line = Number(m[2]); }
    if (file === "<stdin>" || file === "<code>") err.__line = line;
    else if (file && /^\/lib\/.+\.py$/.test(file) && !/\/api\.py$/.test(file)) {
      err.__module = file.slice(5, -3);
      err.__line = line;
    }
    return err;
  }

  function jsonOrNull(v) {
    if (v === undefined || typeof v === "function") return "null";
    try { return JSON.stringify(v); } catch (e) { return "null"; }
  }

  function boot(api, modules) {
    var alerts = api && api.alert;
    return self.__loadMicroPython({
      url: self.__mpWasmUrl,
      stdout: function (line) { if (alerts) alerts(line); },
      stderr: function () {},
    }).then(function (mp) {
      try { mp.FS.mkdir("/lib"); } catch (e) {}
      mp.FS.writeFile("/lib/api.py", API_PY);
      (modules || []).forEach(function (m) {
        if (m && m.lang === "python" && m.name !== "api") mp.FS.writeFile("/lib/" + m.name + ".py", String(m.code || ""));
      });
      if (api) {
        var call = function (name, argsJson) {
          var args = JSON.parse(argsJson || "[]");
          var dot = name.indexOf(".");
          var fn = dot > 0 ? api[name.slice(0, dot)][name.slice(dot + 1)] : api[name];
          return jsonOrNull(fn.apply(null, args));
        };
        var dataJson = JSON.stringify(Object.assign({}, api.data || {}, { event: api.event || null }));
        mp.registerJsModule("_app", { call: call, data_json: dataJson });
      }
      return mp;
    });
  }

  self.__sandboxLangs.python = {
    check: function (code) {
      return boot(null, []).then(function (mp) {
        try { mp.runPython("compile(" + JSON.stringify(String(code)) + ", '<code>', 'exec')"); }
        catch (e) { throw pyError(e); }
      });
    },
    // The result is the variable "result" (Python has no top-level return).
    run: function (code, api, req, isModule, modules) {
      return boot(api, modules).then(function (mp) {
        try {
          mp.runPython(String(code) + "\nimport json as __json\n__result = __json.dumps(globals().get('result'))");
        } catch (e) {
          throw pyError(e);
        }
        var out = mp.globals.get("__result");
        return typeof out === "string" ? JSON.parse(out) : null;
      });
    },
  };
})();
`;

export const LANG_ADAPTERS = { ts: TS, lua: LUA, python: PYTHON };
export const EXTRA_LANGS = Object.keys(LANG_ADAPTERS);
