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


// React mini apps (JSX / TSX). Code is compiled with sucrase. A React
// "session" renders the user's App with React's own reconciler into plain
// objects, and posts the tree to the app after each change; the app draws
// it with real native components and sends events back.
const JSX = String.raw`
(function () {
  if (self.__installLang) self.__installLang("ts");
  var S = self.__sucrase;
  var React = self.__React;
  var HEAD = "var React = require(\"react\");";
  function toJs(code, isModule) {
    try {
      // Everything stays on the user's first line, so line numbers match.
      return isModule
        ? S.transform(HEAD + code, { transforms: ["jsx", "typescript", "imports"], production: true }).code
        : S.transform("(async function (api, require) {" + HEAD + code + "\n})", { transforms: ["jsx", "typescript"], production: true }).code;
    } catch (e) {
      var err = new SyntaxError(String(e.message).replace(/\s*\(\d+:\d+\)\s*$/, ""));
      if (e.loc) err.__line = e.loc.line;
      throw err;
    }
  }
  // sucrase doesn't check that JSX tags match, so check that here: walk
  // the tags (skipping strings, comments and {...}) with a stack.
  function checkTags(code) {
    var stack = [];
    var line = 1;
    var i = 0;
    var n = code.length;
    var BEFORE_TAG = /(^|[(\[{,:?=>&|!;}]|return|\s)\s*$/;
    function err(msg, at) {
      var e = new SyntaxError(msg);
      e.__line = at;
      throw e;
    }
    while (i < n) {
      var c = code[i];
      if (c === "\n") { line++; i++; continue; }
      if (c === "/" && code[i + 1] === "/") { while (i < n && code[i] !== "\n") i++; continue; }
      if (c === "/" && code[i + 1] === "*") {
        i += 2;
        while (i < n && !(code[i] === "*" && code[i + 1] === "/")) { if (code[i] === "\n") line++; i++; }
        i += 2;
        continue;
      }
      if ((c === '"' || c === "'" || c === "\x60") && !stack.length) {
        i++;
        while (i < n && code[i] !== c) { if (code[i] === "\\") i++; else if (code[i] === "\n") line++; i++; }
        i++;
        continue;
      }
      if (c === "<") {
        var close = code[i + 1] === "/";
        var m = /^[A-Za-z][\w.]*/.exec(code.slice(i + (close ? 2 : 1)));
        var fragment = !m && code[i + (close ? 2 : 1)] === ">";
        var tagStart = close || BEFORE_TAG.test(code.slice(Math.max(0, i - 8), i)) || stack.length;
        if ((m || fragment) && tagStart) {
          var name = m ? m[0] : "";
          var at = line;
          // Find the end of this tag, skipping {...} and strings.
          var j = i + 1;
          var depth = 0;
          var q = null;
          for (; j < n; j++) {
            var d = code[j];
            if (d === "\n") line++;
            if (q) { if (d === q) q = null; continue; }
            if (d === '"' || d === "'") q = d;
            else if (d === "{") depth++;
            else if (d === "}") depth--;
            else if (d === ">" && depth === 0) break;
          }
          var selfClosing = code[j - 1] === "/";
          if (close) {
            var top = stack.pop();
            if (!top) err("</" + name + "> בלי <" + name + "> שנפתח", at);
            if (top.name !== name) err("<" + top.name + "> משורה " + top.line + " נסגר ב-</" + name + ">", at);
          } else if (!selfClosing) stack.push({ name: name, line: at });
          i = j + 1;
          continue;
        }
      }
      i++;
    }
    if (stack.length) err("<" + stack[stack.length - 1].name + "> לא נסגר", stack[stack.length - 1].line);
  }

  function runModule(code, api, req) {
    var module = { exports: {} };
    new Function("api", "module", "exports", "require", toJs(code, true))(api, module, module.exports, req);
    return module.exports;
  }

  // What user code gets from "react-native". Components are only names:
  // the app decides what each one draws.
  var COMPONENTS = ["View", "Text", "Image", "ScrollView", "TextInput", "Switch", "Pressable",
    "TouchableOpacity", "Button", "ActivityIndicator", "SafeAreaView", "KeyboardAvoidingView",
    "Modal", "Icon", "LinearGradient", "AnimatedView", "NativeObjectView", "BottomSheet", "SheetHeader", "DatePicker", "SwipeRow", "DrawPad", "TouchArea", "Follow", "SwipeArea", "StackHost", "StackScreen", "Map",
    "Svg", "Path", "Circle", "Rect", "Line", "Polyline", "Polygon", "G", "SvgText", "Ellipse"];
  // Web tags work too: they become the native component closest to them.
  var WEB = {
    div: "View", section: "View", main: "View", header: "View", footer: "View", nav: "View",
    article: "View", aside: "View", ul: "View", ol: "View", li: "View", form: "View", hr: "View",
    span: "Text", p: "Text", label: "Text", strong: "Text", b: "Text", em: "Text", i: "Text",
    small: "Text", a: "Text", h1: "Text", h2: "Text", h3: "Text", h4: "Text", h5: "Text", h6: "Text", br: "Text",
    img: "Image", button: "Pressable", input: "TextInput", textarea: "TextInput",
  };
  var WEB_STYLE = {
    h1: { fontSize: 32, fontWeight: "800" }, h2: { fontSize: 26, fontWeight: "800" }, h3: { fontSize: 22, fontWeight: "700" },
    h4: { fontSize: 18, fontWeight: "700" }, h5: { fontSize: 16, fontWeight: "700" }, h6: { fontSize: 14, fontWeight: "700" },
    strong: { fontWeight: "700" }, b: { fontWeight: "700" }, em: { fontStyle: "italic" }, i: { fontStyle: "italic" },
    small: { fontSize: 12 }, a: { color: "#007AFF", textDecorationLine: "underline" },
    hr: { height: 1, backgroundColor: "#C7C7CC", marginVertical: 8 },
    button: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: 10, backgroundColor: "#E5E5EA", alignItems: "center" },
    input: { borderWidth: 1, borderColor: "#C7C7CC", borderRadius: 8, padding: 8 },
    textarea: { borderWidth: 1, borderColor: "#C7C7CC", borderRadius: 8, padding: 8, minHeight: 80 },
  };
  function cssValue(v) {
    if (typeof v === "string") {
      var m = /^(-?\d+(\.\d+)?)px$/.exec(v.trim());
      if (m) return Number(m[1]);
    }
    return v;
  }
  function flatStyle(st) {
    if (Array.isArray(st)) return st.reduce(function (a, x) { return Object.assign(a, flatStyle(x)); }, {});
    var out = {};
    if (st && typeof st === "object") for (var k in st) out[k] = cssValue(st[k]);
    return out;
  }
  function fakeEvent(extra) {
    return Object.assign({ preventDefault: function () {}, stopPropagation: function () {}, target: {}, currentTarget: {} }, extra || {});
  }
  // style={({ pressed }) => ...}: drawn as not pressed.
  function pressStyle(props) {
    if (typeof props.style !== "function") return props;
    var out = Object.assign({}, props);
    try { out.style = props.style({ pressed: false }); } catch (e) { out.style = undefined; }
    return out;
  }
  function translate(type, props) {
    var to = WEB[type];
    if (!to) return { type: type, props: props };
    var p = {};
    for (var k in props) {
      if (k === "className" || k === "onClick" || k === "onChange" || k === "htmlFor" || k === "src" || k === "alt" || k === "type") continue;
      p[k] = props[k];
    }
    var webStyle = WEB_STYLE[type] || {};
    p.style = Object.assign({}, webStyle, flatStyle(props.style));
    if (typeof props.onClick === "function") {
      var click = props.onClick;
      p.onPress = function () { return click(fakeEvent()); };
    }
    if (type === "img") {
      p.source = { uri: props.src };
      if (props.alt) p.accessibilityLabel = props.alt;
    }
    if (type === "br") p.__text = "\n";
    if (type === "input" && (props.type === "checkbox" || props.type === "radio")) {
      var onCheck = props.onChange;
      p = { value: !!props.checked };
      if (typeof onCheck === "function") p.onValueChange = function (v) { return onCheck(fakeEvent({ target: { checked: v, value: v } })); };
      return { type: "Switch", props: p };
    }
    if (type === "input" || type === "textarea") {
      if (typeof props.onChange === "function") {
        var change = props.onChange;
        var user = props.onChangeText;
        p.onChangeText = function (text) {
          if (user) user(text);
          return change(fakeEvent({ target: { value: text }, currentTarget: { value: text } }));
        };
      }
      if (props.type === "number") p.keyboardType = "numeric";
      if (props.type === "email") p.keyboardType = "email-address";
      if (props.type === "password") p.secureTextEntry = true;
      if (type === "textarea") p.multiline = true;
      if (props.value !== undefined) p.value = String(props.value);
    }
    return { type: to, props: p };
  }

  function nativeModule(start, api) {
    var rn = {};
    COMPONENTS.forEach(function (n) { rn[n] = n; });
    var flatten = function (s) {
      if (!Array.isArray(s)) return s || {};
      return s.reduce(function (a, x) { return Object.assign(a, flatten(x)); }, {});
    };
    rn.StyleSheet = {
      create: function (x) { return x; },
      flatten: flatten,
      compose: function (a, b) { return [a, b]; },
      hairlineWidth: 0.5,
      absoluteFill: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
      absoluteFillObject: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
    };
    rn.Platform = {
      OS: start.os || "ios",
      select: function (o) { return o[start.os] !== undefined ? o[start.os] : o.default; },
    };
    rn.Dimensions = { get: function () { return start.window || { width: 390, height: 844 }; } };
    rn.useWindowDimensions = function () { return start.window || { width: 390, height: 844 }; };
    rn.useColorScheme = function () { return start.scheme || "light"; };
    rn.Alert = { alert: function (title, message) { api.alert([title, message].filter(Boolean).join("\n")); } };
    rn.Vibration = { vibrate: function () { api.haptic("medium"); } };
    rn.Share = { share: function (o) { api.share((o && (o.message || o.url)) || ""); return Promise.resolve({}); } };
    rn.FlatList = FlatList;
    rn.SectionList = FlatList;
    rn.Animated = { View: AnimatedView, Text: "Text", ScrollView: "ScrollView", Image: "Image" };
    rn.LayoutAnimation = { configureNext: function () {}, Presets: {} };
    rn.I18nManager = { isRTL: !!start.rtl };
    return rn;
  }

  // ---- Richer parts, built from the native ones (all run here) ----
  var h = React.createElement;
  function renderPart(c, props) {
    if (!c) return null;
    return typeof c === "function" ? h(c, props || null) : c;
  }
  function omit(o, keys) {
    var out = {};
    for (var k in o) if (keys.indexOf(k) < 0) out[k] = o[k];
    return out;
  }
  // FlatList: every item, in a ScrollView (fine for hundreds of rows).
  function FlatList(p) {
    var data = p.data || (p.sections ? [].concat.apply([], p.sections.map(function (s) { return s.data || []; })) : []);
    var items = data.map(function (item, i) {
      var key = p.keyExtractor ? p.keyExtractor(item, i) : item && item.key != null ? item.key : item && item.id != null ? item.id : i;
      return h(React.Fragment, { key: String(key) },
        p.renderItem({ item: item, index: i }),
        p.ItemSeparatorComponent && i < data.length - 1 ? renderPart(p.ItemSeparatorComponent) : null);
    });
    var rest = omit(p, ["data", "sections", "renderItem", "keyExtractor", "ItemSeparatorComponent", "ListEmptyComponent",
      "ListHeaderComponent", "ListFooterComponent", "numColumns", "extraData", "renderSectionHeader"]);
    return h("ScrollView", rest,
      renderPart(p.ListHeaderComponent),
      data.length ? items : renderPart(p.ListEmptyComponent),
      renderPart(p.ListFooterComponent));
  }
  // An animated box: entering = "fade" | "slide" | "slideBack" | "zoom" | "up" | "down", layout = true to animate changes.
  function AnimatedView(p) { return h("AnimatedView", p); }
  function Icon(p) { return h("Icon", p); }
  // Drawn by the app, so drags and pickers stay smooth:
  // <BottomSheet visible onClose>, <DatePicker value mode onChange>, <SwipeRow actions onAction>.
  function BottomSheet(p) { return h("BottomSheet", p); }
  // <SheetHeader> inside a <BottomSheet>: stays at the top while the rest
  // scrolls, and dragging it always moves the sheet.
  function SheetHeader(p) { return h("SheetHeader", p); }
  function DatePicker(p) { return h("DatePicker", p); }
  function SwipeRow(p) { return h("SwipeRow", p); }
  // The finger is followed by the app itself, with no round trip:
  // <DrawPad strokes color width onStroke>, <TouchArea onMove onDrop><Follow axis="x" /></TouchArea>.
  function DrawPad(p) { return h("DrawPad", p); }
  function TouchArea(p) { return h("TouchArea", p); }
  // <SwipeArea onSwipe={(dir) => ...}>: a sideways swipe, "left" or "right", heard when the finger lifts.
  function SwipeArea(p) { return h("SwipeArea", p); }
  function Follow(p) { return h("Follow", p); }
  // A map (OpenStreetMap, no key; needs the app's internet permission, asked once):
  // <Map region={{ latitude, longitude, zoom }} markers={[{ latitude, longitude, title, color }]}
  //   onPress={(e) => e.nativeEvent.coordinate} onMarkerPress={(i) => ...} />.
  // Code written for react-native-maps works too: <MapView initialRegion>, <Marker coordinate title onPress />.
  function makeMap(api) {
    function Marker() { return null; }
    function MapView(p) {
      React.useEffect(function () {
        if (api.maps && api.maps.allow) api.maps.allow().catch(function () {});
      }, []);
      var pins = [];
      var presses = [];
      React.Children.forEach(p.children, function (c) {
        if (c && c.type === Marker) {
          var q = c.props || {};
          var at = q.coordinate || q;
          pins.push({ latitude: at.latitude, longitude: at.longitude, title: q.title || "", color: q.pinColor || q.color });
          presses.push(q.onPress || null);
        }
      });
      (p.markers || []).forEach(function (m) { pins.push(m); presses.push(null); });
      var onMarkerPress = function (i) {
        if (presses[i]) presses[i]({ nativeEvent: { coordinate: { latitude: pins[i].latitude, longitude: pins[i].longitude } } });
        if (p.onMarkerPress) p.onMarkerPress(i, pins[i]);
      };
      return h("Map", {
        style: p.style,
        region: p.region || p.initialRegion || null,
        markers: pins,
        onPress: p.onPress,
        onMarkerPress: onMarkerPress,
        onRegionChange: p.onRegionChange || p.onRegionChangeComplete,
      });
    }
    return { Map: MapView, MapView: MapView, Marker: Marker };
  }
  // A native view the bridge made (objc / java): <NativeView object={mapView} style={{ height: 300 }} />.
  function NativeView(p) { return h("NativeObjectView", { refId: p.object && p.object.__ref ? p.object.__ref : null, style: p.style }); }

  // Screens with a back button: <Stack screens={{ home: Home, item: Item }} />,
  // and in a screen: const nav = useNav(); nav.push("item", { id }); nav.back().
  var NavContext = React.createContext(null);
  // Every Stack on screen, so the phone's "back" (edge swipe, Android's
  // button) goes one screen back inside the app before it leaves the app.
  var navStacks = [];
  function navBack() {
    for (var i = navStacks.length - 1; i >= 0; i--) {
      var n = navStacks[i].current;
      if (n && n.canGoBack) { n.back(); return true; }
    }
    return false;
  }
  function makeStack(start) {
    var nextKey = 1;
    var entry = function (name, params) { return { key: nextKey++, name: name, params: params || {} }; };
    return function Stack(props) {
      var screens = props.screens || {};
      var names = Object.keys(screens);
      var st = React.useState(function () { return [{ key: 0, name: props.initial || names[0], params: props.initialParams || {} }]; });
      var stack = st[0];
      var setStack = st[1];
      var act = {
        push: function (name, params) { setStack(function (s) { return s.concat([entry(name, params)]); }); },
        back: function () { setStack(function (s) { return s.length > 1 ? s.slice(0, -1) : s; }); },
        replace: function (name, params) { setStack(function (s) { return s.slice(0, -1).concat([entry(name, params)]); }); },
        reset: function (name) { setStack([entry(name || names[0])]); },
      };
      var navOf = function (e, i) {
        return Object.assign({ name: e.name, params: e.params || {}, canGoBack: i > 0, depth: i + 1 }, act);
      };
      var last = stack.length - 1;
      var navRef = React.useRef(null);
      navRef.current = navOf(stack[last], last);
      React.useEffect(function () {
        navStacks.push(navRef);
        return function () { navStacks.splice(navStacks.indexOf(navRef), 1); };
      }, []);
      var tint = props.tint || "#007AFF";
      // Every open screen stays alive, so going back finds it as it was
      // left. The app slides the top one with the finger (see StackScreen).
      var layers = stack.map(function (e, i) {
        var nav = navOf(e, i);
        var Screen = screens[e.name];
        var opts = (props.options || {})[e.name] || {};
        var title = typeof opts.title === "function" ? opts.title(e.params || {}) : opts.title !== undefined ? opts.title : e.name;
        var showHeader = props.header !== false && opts.header !== false;
        var header = showHeader
          ? h("View", { style: Object.assign({ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8, gap: 6, minHeight: 56 }, props.headerStyle || {}) },
              nav.canGoBack
                ? h("Pressable", { onPress: nav.back, hitSlop: 12, style: { flexDirection: "row", alignItems: "center" } },
                    h("Icon", { name: start.rtl ? "chevron-forward" : "chevron-back", size: 26, color: tint }),
                    h("Text", { style: { color: tint, fontSize: 17 } }, props.backLabel || (start.rtl ? "חזרה" : "Back")))
                : null,
              h("Text", { style: Object.assign({ flex: 1, fontSize: nav.canGoBack ? 18 : 30, fontWeight: "800" }, props.titleStyle || {}), numberOfLines: 1 }, title),
              renderPart(opts.right, { nav: nav }))
          : null;
        return h(NavContext.Provider, { key: e.key, value: nav },
          h("StackScreen", { role: i === last ? "top" : i === last - 1 ? "under" : "hidden", swipe: i > 0, animate: i > 0, onBack: act.back, style: props.screenStyle },
            header,
            h("View", { style: { flex: 1 } },
              Screen ? h(Screen, { nav: nav, params: nav.params }) : h("Text", null, "?" + e.name))));
      });
      return h("StackHost", { style: props.style }, layers);
    };
  }
  function useNav() { return React.useContext(NavContext); }

  // Charts drawn with SVG. data: [{ label, value, color? }].
  function chartWidth(start, p) { return p.width || ((start.window && start.window.width) || 390) - 72; }
  function makeCharts(start) {
    function BarChart(p) {
      var data = p.data || [];
      var w = chartWidth(start, p);
      var ht = p.height || 160;
      var max = Math.max.apply(null, data.map(function (d) { return Number(d.value) || 0; }).concat([1]));
      var bw = w / Math.max(data.length, 1);
      var color = p.color || "#007AFF";
      return h("Svg", { width: w, height: ht + 22 },
        data.map(function (d, i) {
          var bh = Math.max(2, ((Number(d.value) || 0) / max) * (ht - 16));
          return h("G", { key: i },
            h("Rect", { x: i * bw + bw * 0.18, y: ht - bh, width: bw * 0.64, height: bh, rx: Math.min(8, bw * 0.2), fill: d.color || color }),
            p.values === false ? null : h("SvgText", { x: i * bw + bw / 2, y: ht - bh - 5, fontSize: 10, fill: "#8E8E93", textAnchor: "middle" }, p.format ? p.format(d.value) : String(Math.round(d.value))),
            h("SvgText", { x: i * bw + bw / 2, y: ht + 16, fontSize: 11, fill: "#8E8E93", textAnchor: "middle" }, String(d.label == null ? "" : d.label)));
        }));
    }
    function LineChart(p) {
      var data = p.data || [];
      var w = chartWidth(start, p);
      var ht = p.height || 160;
      var vals = data.map(function (d) { return Number(d.value) || 0; });
      var max = Math.max.apply(null, vals.concat([1]));
      var min = Math.min.apply(null, vals.concat([0]));
      var step = data.length > 1 ? (w - 20) / (data.length - 1) : 0;
      var pts = vals.map(function (v, i) { return [10 + i * step, 10 + (ht - 30) * (1 - (v - min) / (max - min || 1))]; });
      var line = pts.map(function (q) { return q[0] + "," + q[1]; }).join(" ");
      var area = pts.length ? "M" + pts[0][0] + "," + (ht - 20) + " L" + pts.map(function (q) { return q[0] + "," + q[1]; }).join(" L") + " L" + pts[pts.length - 1][0] + "," + (ht - 20) + " Z" : "";
      var color = p.color || "#34C759";
      return h("Svg", { width: w, height: ht },
        h("Path", { d: area, fill: color, fillOpacity: 0.15 }),
        h("Polyline", { points: line, fill: "none", stroke: color, strokeWidth: 3, strokeLinejoin: "round", strokeLinecap: "round" }),
        pts.map(function (q, i) {
          return h("G", { key: i },
            h("Circle", { cx: q[0], cy: q[1], r: 4, fill: "#fff", stroke: color, strokeWidth: 2 }),
            h("SvgText", { x: q[0], y: ht - 4, fontSize: 10, fill: "#8E8E93", textAnchor: "middle" }, String(data[i].label == null ? "" : data[i].label)));
        }));
    }
    // A ring that fills to value (0..1), with children in the middle.
    function ProgressRing(p) {
      var size = p.size || 140;
      var sw = p.strokeWidth || 14;
      var r = (size - sw) / 2;
      var c = 2 * Math.PI * r;
      var v = Math.max(0, Math.min(1, Number(p.value) || 0));
      return h("View", { style: { width: size, height: size, alignItems: "center", justifyContent: "center" } },
        h("Svg", { width: size, height: size, style: { position: "absolute" } },
          h("Circle", { cx: size / 2, cy: size / 2, r: r, stroke: p.track || "#E5E5EA", strokeWidth: sw, fill: "none" }),
          h("Circle", { cx: size / 2, cy: size / 2, r: r, stroke: p.color || "#007AFF", strokeWidth: sw, fill: "none",
            strokeDasharray: c + " " + c, strokeDashoffset: c * (1 - v), strokeLinecap: "round",
            transform: "rotate(-90 " + size / 2 + " " + size / 2 + ")" })),
        p.children);
    }
    return { BarChart: BarChart, LineChart: LineChart, ProgressRing: ProgressRing };
  }
  var SVG = { __esModule: true, default: "Svg", Svg: "Svg", Path: "Path", Circle: "Circle", Rect: "Rect", Line: "Line",
    Polyline: "Polyline", Polygon: "Polygon", G: "G", Text: "SvgText", Ellipse: "Ellipse" };

  self.__sandboxLangs.jsx = {
    check: function (code, isModule) {
      // A React page is a module (export default function App).
      isModule = isModule || /\bexport\b/.test(code);
      var js = toJs(code, isModule);
      checkTags(String(code));
      // Plain JavaScript mistakes sucrase lets through.
      try { new Function("api", "module", "exports", "require", js); }
      catch (e) { if (e instanceof SyntaxError) throw e; }
    },
    run: function (code, api, req, isModule) {
      if (isModule || /\bexport\b/.test(code)) return runModule(code, api, req);
      return new Function("return " + toJs(code, false))()(api, req);
    },
    // start: { code, modules, data, appStore, os, window, scheme }.
    // post(msg): { type: "tree", tree, patch } | { type: "actions", actions }
    // After the first tree only what changed is sent: a part that is as the
    // app already has it comes as { $: id } (see react/treePatch.js).
    //   | { type: "store", appStore } | { type: "alert", message } | { type: "error", ... }
    session: function (start, post, makeApi) {
      var Reconciler = self.__Reconciler;
      var C = self.__ReconcilerConstants;
      var data = start.data || {};
      var appStore = Object.assign({}, start.appStore || {});
      var dataListeners = [];
      var storeListeners = [];
      var api = makeApi({
        data: function () { return data; },
        store: function () { return appStore; },
        storeChanged: function () {
          post({ type: "store", appStore: appStore });
          storeListeners.forEach(function (f) { f(); });
        },
      });

      // ---- the renderer: instances are plain objects ----
      var nextId = 1;
      var container = { children: [] };
      // Every instance by id (events find their handler here), and which
      // ones changed since the last tree was sent, with the path up to them.
      var instances = {};
      var sentOnce = false;
      var eventAt = 0;
      function touch(i) { while (i) { i.touched = true; i = i.parent; } }
      function remove(list, child) { var i = list.indexOf(child); if (i >= 0) list.splice(i, 1); }
      function insert(list, child, before) {
        remove(list, child);
        var i = list.indexOf(before);
        if (i < 0) list.push(child); else list.splice(i, 0, child);
      }
      // Equal as the app would draw them. Functions count as equal: the app
      // only knows that a handler is there, and the newest one is called.
      function sameValue(a, b, depth) {
        if (a === b) return true;
        var ta = typeof a;
        if (ta !== typeof b) return false;
        if (ta === "function") return true;
        if (ta !== "object" || a === null || b === null || depth > 8) return false;
        if (Array.isArray(a) !== Array.isArray(b)) return false;
        if (depth === 0 || !Array.isArray(a)) {
          var ka = Object.keys(a), kb = Object.keys(b);
          if (ka.length !== kb.length) return false;
          for (var i = 0; i < ka.length; i++) {
            var k = ka[i];
            if (depth === 0 && k === "children") continue;
            if (!Object.prototype.hasOwnProperty.call(b, k) || !sameValue(a[k], b[k], depth + 1)) return false;
          }
          return true;
        }
        if (a.length !== b.length) return false;
        for (var j = 0; j < a.length; j++) if (!sameValue(a[j], b[j], depth + 1)) return false;
        return true;
      }
      function put(p, c, before) {
        c.parent = p;
        if (before === undefined) { remove(p.children, c); p.children.push(c); } else insert(p.children, c, before);
        touch(p);
      }
      function take(p, c) { remove(p.children, c); touch(p); }
      var priority = C.DefaultEventPriority;
      var scheduled = false;
      function schedulePost() {
        if (scheduled) return;
        scheduled = true;
        Promise.resolve().then(function () {
          scheduled = false;
          var patch = sentOnce;
          sentOnce = true;
          var msg = { type: "tree", tree: serialize(!patch), patch: patch };
          // How long the app's own code took for the tap behind this tree.
          if (eventAt) { msg.ms = Date.now() - eventAt; eventAt = 0; }
          post(msg);
        });
      }
      var host = {
        supportsMutation: true,
        supportsPersistence: false,
        supportsHydration: false,
        supportsMicrotasks: true,
        scheduleMicrotask: function (f) { Promise.resolve().then(f); },
        isPrimaryRenderer: true,
        noTimeout: -1,
        scheduleTimeout: setTimeout,
        cancelTimeout: clearTimeout,
        rendererPackageName: "salaryapp-mini",
        rendererVersion: "1",
        getRootHostContext: function () { return {}; },
        getChildHostContext: function (ctx) { return ctx; },
        getPublicInstance: function (i) { return i; },
        shouldSetTextContent: function () { return false; },
        createInstance: function (type, props) {
          var tr = translate(type, pressStyle(props));
          if (typeof tr.type !== "string" || (COMPONENTS.indexOf(tr.type) < 0 && tr.type.indexOf("Native:") !== 0)) {
            throw new Error("אין רכיב בשם " + type + ". אפשר: " + COMPONENTS.join(", ") + ", או תגיות כמו div, span, p, img, button, input");
          }
          var inst = { id: nextId++, type: tr.type, web: type, props: tr.props, children: [], touched: true };
          instances[inst.id] = inst;
          return inst;
        },
        createTextInstance: function (text) { return { id: nextId++, text: String(text) }; },
        appendInitialChild: function (p, c) { c.parent = p; p.children.push(c); },
        finalizeInitialChildren: function () { return false; },
        prepareForCommit: function () { return null; },
        resetAfterCommit: function () { schedulePost(); },
        preparePortalMount: function () {},
        appendChild: function (p, c) { put(p, c); },
        appendChildToContainer: function (p, c) { put(p, c); },
        insertBefore: function (p, c, b) { put(p, c, b); },
        insertInContainerBefore: function (p, c, b) { put(p, c, b); },
        removeChild: function (p, c) { take(p, c); },
        removeChildFromContainer: function (p, c) { take(p, c); },
        clearContainer: function (p) { p.children.length = 0; },
        commitUpdate: function (inst, type, oldProps, newProps) {
          // A redraw in the app's code gives every part new props, most of
          // them equal to the old ones: only a real change is sent.
          var next = translate(type, pressStyle(newProps)).props;
          var same = sameValue(inst.props, next, 0);
          inst.props = next;
          if (!same) touch(inst);
        },
        commitTextUpdate: function (inst, oldText, text) { inst.text = String(text); touch(inst.parent); },
        commitMount: function () {},
        resetTextContent: function () {},
        hideInstance: function (i) { i.hidden = true; touch(i); },
        unhideInstance: function (i) { i.hidden = false; touch(i); },
        hideTextInstance: function (i) { i.hidden = true; touch(i.parent); },
        unhideTextInstance: function (i) { i.hidden = false; touch(i.parent); },
        detachDeletedInstance: function (i) { if (i && i.id) delete instances[i.id]; },
        getInstanceFromNode: function () { return null; },
        beforeActiveInstanceBlur: function () {},
        afterActiveInstanceBlur: function () {},
        prepareScopeUpdate: function () {},
        getInstanceFromScope: function () { return null; },
        setCurrentUpdatePriority: function (p) { priority = p; },
        getCurrentUpdatePriority: function () { return priority; },
        resolveUpdatePriority: function () { return priority || C.DefaultEventPriority; },
        trackSchedulerEvent: function () {},
        resolveEventType: function () { return null; },
        resolveEventTimeStamp: function () { return -1.1; },
        shouldAttemptEagerTransition: function () { return false; },
        requestPostPaintCallback: function () {},
        maySuspendCommit: function () { return false; },
        maySuspendCommitOnUpdate: function () { return false; },
        maySuspendCommitInSyncRender: function () { return false; },
        preloadInstance: function () { return true; },
        startSuspendingCommit: function () {},
        suspendInstance: function () {},
        waitForCommitToBeReady: function () { return null; },
        getSuspendedCommitReason: function () { return null; },
        NotPendingTransition: null,
        HostTransitionContext: React.createContext(null),
        resetFormInstance: function () {},
        bindToConsole: function (fn) { return fn; },
      };
      var R = Reconciler(host);

      // ---- the tree the app draws; functions become handler ids ----
      var sendAll = false;
      function plainValue(v, depth) {
        if (v == null || typeof v === "number" || typeof v === "string" || typeof v === "boolean") return v;
        if (depth > 8 || typeof v === "function" || typeof v === "symbol") return undefined;
        if (Array.isArray(v)) return v.map(function (x) { return plainValue(x, depth + 1); });
        if (typeof v === "object") {
          var o = {};
          for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = plainValue(v[k], depth + 1);
          return o;
        }
        return undefined;
      }
      function node(inst) {
        if (inst.hidden) return null;
        if (inst.text !== undefined) return inst.text;
        // As the app already has it: only its id.
        if (!inst.touched && !sendAll) return { $: inst.id };
        inst.touched = false;
        var props = {};
        var ev = [];
        for (var k in inst.props) {
          if (k === "children" || k === "key" || k === "ref") continue;
          var v = inst.props[k];
          if (typeof v === "function") {
            ev.push(k);
          } else {
            props[k] = plainValue(v, 0);
            // Expo UI modifiers that report back (onTapGesture, onAppear...).
            if (k === "modifiers" && Array.isArray(v)) {
              v.forEach(function (m, i) {
                if (m && typeof m.eventListener === "function") ev.push("modifiers." + i);
              });
            }
          }
        }
        var kids = inst.children.map(node).filter(function (x) { return x !== null; });
        var out = { id: inst.id, type: inst.type, props: props };
        if (ev.length) out.events = ev;
        if (kids.length) out.children = kids;
        return out;
      }
      function serialize(all) {
        sendAll = !!all;
        return container.children.map(node).filter(function (x) { return x !== null; });
      }

      // ---- errors ----
      function report(err, where) {
        post({ type: "error", error: String((err && err.message) || err), line: (err && err.__line) || null,
          module: (err && err.__module) || null, where: where || null });
      }
      var root = R.createContainer(container, C.ConcurrentRoot, null, false, null, "",
        function (e) { report(e, "render"); }, function (e) { report(e, "render"); }, function () {}, function () {});

      // ---- modules and imports ----
      var modules = {};
      (start.modules || []).forEach(function (m) { if (m && m.name) modules[m.name] = m; });
      var loaded = {};
      var LANGS = self.__sandboxLangs;
      // The app's own SQLite database (opened before the first render).
      var noDb = function () { throw new Error("אין מסד נתונים: יש לייבא את db או useQuery מ-salaryapp"); };
      var appDb = start.__db || { all: noDb, get: noDb, run: noDb, exec: noDb, transaction: noDb, subscribe: function () { return function () {}; }, flush: function () {} };
      // Rows that redraw when the database changes: useQuery("SELECT ...", [params]).
      var useQuery = function (sql, params) {
        var st = React.useState(0);
        React.useEffect(function () { return appDb.subscribe(function () { st[1](function (n) { return n + 1; }); }); }, []);
        return appDb.all(sql, params);
      };
      var useData = function () {
        var st = React.useState(0);
        React.useEffect(function () {
          var f = function () { st[1](function (n) { return n + 1; }); };
          dataListeners.push(f);
          return function () { dataListeners.splice(dataListeners.indexOf(f), 1); };
        }, []);
        return data;
      };
      // A value kept in the mini app's store: it is still there next time.
      var useStore = function (key, initial) {
        var st = React.useState(0);
        React.useEffect(function () {
          var f = function () { st[1](function (n) { return n + 1; }); };
          storeListeners.push(f);
          return function () { storeListeners.splice(storeListeners.indexOf(f), 1); };
        }, []);
        var value = appStore[key] === undefined ? initial : appStore[key];
        return [value, function (next) {
          var v = typeof next === "function" ? next(appStore[key] === undefined ? initial : appStore[key]) : next;
          api.store.set(key, v);
        }];
      };
      var builtins = {
        react: React,
        "react-native": nativeModule(start, api),
        salaryapp: Object.assign({ api: api, objc: api.objc, java: api.java, swift: api.swift, kotlin: api.kotlin, BottomSheet: BottomSheet, SheetHeader: SheetHeader, DatePicker: DatePicker, SwipeRow: SwipeRow, DrawPad: DrawPad, TouchArea: TouchArea, Follow: Follow, SwipeArea: SwipeArea, NativeView: NativeView, useData: useData, useStore: useStore, db: appDb, useQuery: useQuery, Icon: Icon, Stack: makeStack(start), useNav: useNav, AnimatedView: AnimatedView }, makeCharts(start), (function () { var m = makeMap(api); return { Map: m.Map, Marker: m.Marker }; })()),
        "react-native-svg": SVG,
        "react-native-maps": (function () { var m = makeMap(api); return { __esModule: true, default: m.MapView, Marker: m.Marker, PROVIDER_DEFAULT: null }; })(),
        "expo-linear-gradient": { LinearGradient: "LinearGradient" },
        "@expo/vector-icons": { Ionicons: Icon },
        "react-native-reanimated": { __esModule: true, default: { View: AnimatedView, Text: "Text", ScrollView: "ScrollView" } },
      };
      // Bundled packages (lodash, dayjs, zustand): no network needed.
      var PKGS = self.__sandboxPackages || {};
      for (var pk in PKGS) builtins[pk] = PKGS[pk];
      // JSX compiled by packages with React's automatic runtime.
      var jsxRt = function (type, props, key) {
        var p = Object.assign({}, props);
        if (key !== undefined) p.key = key;
        return React.createElement(type, p);
      };
      builtins["react/jsx-runtime"] = builtins["react/jsx-dev-runtime"] = { jsx: jsxRt, jsxs: jsxRt, jsxDEV: jsxRt, Fragment: React.Fragment };

      // ---- native packages compiled into this build (engine/native) ----
      // Functions ask the app (they return promises); components are drawn by the app.
      var NATIVE = start.native || {};
      Object.keys(NATIVE).forEach(function (pkg) {
        var d = NATIVE[pkg];
        var call = function (path) { return function () { return api.native(pkg, path, [].slice.call(arguments)); }; };
        var m = { __esModule: true };
        if (d.error) {
          var fail = function () { throw new Error(d.error); };
          builtins[pkg] = new Proxy({}, { get: function () { return fail; } });
          return;
        }
        (d.functions || []).forEach(function (f) { m[f] = call(f); });
        (d.components || []).forEach(function (c) { if (c !== "default") m[c] = "Native:" + pkg + ":" + c; });
        Object.keys(d.values || {}).forEach(function (k) { m[k] = d.values[k]; });
        Object.keys(d.objects || {}).forEach(function (o) {
          var obj = Object.assign({}, d.objects[o].values || {});
          d.objects[o].functions.forEach(function (f) { obj[f] = call(o + "." + f); });
          m[o] = obj;
        });
        if ((d.components || []).indexOf("default") >= 0) m.default = "Native:" + pkg + ":default";
        else if (typeof m.default !== "function") m.default = m;
        builtins[pkg] = m;
      });

      // Expo UI's modifiers (padding(), font()...): plain objects, made right here.
      var EUI = self.__expoUiModifiers;
      if (EUI) {
        builtins["@expo/ui/swift-ui/modifiers"] = Object.assign({ __esModule: true }, EUI.swiftUi);
        builtins["@expo/ui/jetpack-compose/modifiers"] = Object.assign({ __esModule: true }, EUI.compose);
      }

      // ---- npm packages the user installed (packages.js has the same rules) ----
      var PK = start.packages || {};
      var pkCache = {};
      var NODE_ONLY = { fs: 1, path: 1, os: 1, child_process: 1, http: 1, https: 1, net: 1, tls: 1, crypto: 1, stream: 1, zlib: 1, dns: 1, cluster: 1, worker_threads: 1, readline: 1, vm: 1, module: 1 };
      var proc = { env: { NODE_ENV: "production" }, browser: true, platform: "", version: "", versions: {}, argv: [], cwd: function () { return "/"; },
        nextTick: function (f) { var a = [].slice.call(arguments, 1); Promise.resolve().then(function () { f.apply(null, a); }); } };
      var pkName = function (s) { var p = s.split("/"); return s.charAt(0) === "@" ? p.slice(0, 2).join("/") : p[0]; };
      var pkNorm = function (p) {
        var out = [];
        p.split("/").forEach(function (x) { if (!x || x === ".") return; if (x === "..") out.pop(); else out.push(x); });
        return out.join("/");
      };
      var pkFile = function (files, p) {
        p = pkNorm(p);
        var c = [p, p + ".js", p + ".cjs", p + ".mjs", p + ".jsx", p + ".json", p + "/index.js", p + "/index.cjs", p + "/index.mjs", p + "/index.json"];
        for (var i = 0; i < c.length; i++) if (files[c[i]] !== undefined) return c[i];
        if (files[p + "/package.json"] !== undefined) {
          try { var mn = JSON.parse(files[p + "/package.json"]).main; if (mn) return pkFile(files, p + "/" + mn); } catch (e) {}
        }
        return null;
      };
      var COND = ["react-native", "browser", "require", "default", "import"];
      var pkPick = function (tg) {
        if (typeof tg === "string") return tg;
        if (Array.isArray(tg)) { for (var i = 0; i < tg.length; i++) { var r = pkPick(tg[i]); if (r) return r; } return null; }
        if (tg && typeof tg === "object") for (var j = 0; j < COND.length; j++) if (tg[COND[j]] !== undefined) { var r2 = pkPick(tg[COND[j]]); if (r2) return r2; }
        return null;
      };
      var pkEntry = function (pj, files, sub) {
        var ex = pj.exports;
        if (ex && typeof ex === "object" && !Array.isArray(ex) && Object.keys(ex).some(function (k) { return k.charAt(0) === "."; })) {
          var key = sub ? "./" + sub : ".";
          var tg = ex[key];
          if (tg === undefined) {
            Object.keys(ex).some(function (k) {
              var pre = k.split("*")[0];
              if (k.indexOf("*") < 0 || key.indexOf(pre) !== 0) return false;
              var t0 = pkPick(ex[k]);
              if (t0) tg = t0.replace("*", key.slice(pre.length));
              return true;
            });
          }
          var t1 = pkPick(tg);
          var f1 = t1 && pkFile(files, t1);
          if (f1) return f1;
        } else if (!sub && ex) {
          var f2 = pkFile(files, pkPick(ex) || "");
          if (f2) return f2;
        }
        if (sub) return pkFile(files, sub);
        var fields = ["react-native", "browser", "main", "module"];
        for (var i = 0; i < fields.length; i++) if (typeof pj[fields[i]] === "string") { var f3 = pkFile(files, pj[fields[i]]); if (f3) return f3; }
        return pkFile(files, "index");
      };
      // Compiled the first time it is needed: import/export and JSX.
      var pkCompile = function (code, file) {
        if (!/(^|[\n;}])\s*(import|export)\b/.test(code) && !/<[A-Za-z][\w.]*[\s/>]/.test(code) && !/\.mjs$/.test(file)) return code;
        try {
          return S.transform(code, { transforms: /@flow/.test(code) ? ["jsx", "flow", "imports"] : ["jsx", "imports"], production: true, jsxRuntime: "classic" }).code;
        } catch (e) {
          return code; // plain JS that only looked like JSX
        }
      };
      var pkLoad = function (name, file) {
        var key = name + ":" + file;
        if (pkCache[key]) return pkCache[key].exports;
        var files = PK[name].files;
        var module = { exports: {} };
        pkCache[key] = module;
        try {
          if (/\.json$/i.test(file)) module.exports = JSON.parse(files[file]);
          else {
            var dir = file.indexOf("/") >= 0 ? file.slice(0, file.lastIndexOf("/")) : "";
            var localReq = function (spec) {
              spec = String(spec);
              if (spec.charAt(0) === "." || spec.charAt(0) === "/") {
                var f = pkFile(files, spec.charAt(0) === "/" ? spec : dir + "/" + spec);
                if (!f) throw new Error("לא נמצא " + spec + " בתוך " + name);
                return pkLoad(name, f);
              }
              return pkgRequire(spec);
            };
            new Function("module", "exports", "require", "process", "global", "__filename", "__dirname", "React", pkCompile(files[file], file) + "\n//# sourceURL=" + name + "/" + file)(
              module, module.exports, localReq, proc, self, "/" + file, "/" + dir, React);
          }
        } catch (e) {
          delete pkCache[key];
          if (!e.__module) e.__module = name;
          throw e;
        }
        return module.exports;
      };
      function pkgRequire(spec) {
        spec = String(spec).replace(/^node:/, "");
        if (builtins[spec]) return builtins[spec];
        if (NODE_ONLY[spec]) throw new Error("החבילה צריכה את " + spec + " של Node, שאין בטלפון");
        var n = pkName(spec);
        if (!PK[n]) {
          if (builtins[n]) throw new Error("אין " + spec + " בבית");
          throw new Error("החבילה " + n + " לא מותקנת. מוסיפים אותה בדף של האפליקציה, ב\"חבילות\"");
        }
        var sub = spec.slice(n.length + 1);
        var pj = {};
        try { pj = JSON.parse(PK[n].files["package.json"] || "{}"); } catch (e) {}
        var f = sub ? pkEntry(pj, PK[n].files, sub) : PK[n].main || pkEntry(pj, PK[n].files, "");
        if (!f || PK[n].files[f] === undefined) throw new Error("אין ב-" + n + " קובץ בשם " + (sub || "הראשי"));
        return pkLoad(n, f);
      }

      function req(name) {
        var raw = String(name);
        if (builtins[raw]) return builtins[raw];
        if (raw.charAt(0) !== "." && (PK[pkName(raw)] || /\//.test(raw) && raw.charAt(0) !== "." )) {
          if (PK[pkName(raw)] || !modules[raw]) return pkgRequire(raw);
        }
        name = raw.replace(/^\.\//, "").replace(/\.(jsx|tsx|js|ts)$/, "");
        if (builtins[name]) return builtins[name];
        if (loaded[name]) return loaded[name].exports;
        var m = modules[name];
        if (!m) throw new Error('אין מודול בשם "' + name + '". אם זו חבילה מ-npm, מוסיפים אותה בדף של האפליקציה, ב"חבילות"');
        var module = { exports: {} };
        loaded[name] = module;
        try {
          var lang = m.lang || "js";
          if (lang === "jsx") module.exports = runModule(m.code, api, req);
          else if (lang === "js") new Function("api", "module", "exports", "require", '"use strict";\n' + m.code)(api, module, module.exports, req);
          else {
            if (!LANGS[lang] && self.__installLang) self.__installLang(lang);
            var out = LANGS[lang].run(m.code, api, req, true, start.modules || []);
            if (out !== undefined) module.exports = out;
          }
        } catch (e) {
          delete loaded[name];
          if (!e.__module) e.__module = name;
          throw e;
        }
        return module.exports;
      }

      // ---- the app's code: it exports (or defines) App ----
      var App;
      try {
        var mainExports = runModule(start.code, api, req);
        App = typeof mainExports === "function" ? mainExports
          : mainExports && (mainExports.default || mainExports.App);
        if (typeof App !== "function") throw new Error("הקוד צריך export default function App() { ... }");
      } catch (e) {
        report(e, "start");
        return { api: api, event: function () {}, data: function () {}, stop: function () {} };
      }
      function render() {
        R.updateContainer(React.createElement(App, null), root, null, null);
      }
      render();

      return {
        api: api,
        back: navBack,
        event: function (handlerId, args) {
          var inst = instances[handlerId.slice(0, handlerId.indexOf(":"))];
          eventAt = Date.now();
          var prop = handlerId.slice(handlerId.indexOf(":") + 1);
          var isMod = /^modifiers\.\d+$/.test(prop);
          var mods = inst && inst.props && inst.props.modifiers;
          var fn = isMod ? mods && mods[+prop.slice(10)] && mods[+prop.slice(10)].eventListener : inst && inst.props && inst.props[prop];
          if (typeof fn !== "function") return;
          var prev = priority;
          priority = C.DiscreteEventPriority;
          try {
            // Touches and layouts arrive as plain objects; give them the
            // shape React Native code expects (e.nativeEvent.locationX).
            var a = (args || []).map(function (x) {
              if (isMod || !x || typeof x !== "object" || Array.isArray(x) || /^on(Stroke|Move|Drop)$/.test(prop)) return x;
              var ne = /^on(Layout)$/.test(prop) ? { layout: x } : /^onScroll$/.test(prop) ? { contentOffset: x } : x;
              return Object.assign(fakeEvent({ nativeEvent: ne }), x);
            });
            var r = fn.apply(null, a);
            if (r && typeof r.then === "function") r.then(null, function (e) { report(e, "event"); });
          } catch (e) {
            report(e, "event");
          } finally {
            priority = prev;
          }
        },
        data: function (nextData, nextStore) {
          if (nextData) data = nextData;
          if (nextStore) appStore = Object.assign({}, nextStore);
          dataListeners.concat(storeListeners).forEach(function (f) { f(); });
        },
        // The app lost its copy of the tree: send all of it again.
        resync: function () { post({ type: "tree", tree: serialize(true), patch: false }); },
        stop: function () { R.updateContainer(null, root, null, null); },
      };
    },
  };
})();
`;


// ---- SQLite for apps (sql.js, runs in the sandbox) ----
// open(base64 or null, onSave) resolves to the app's database. Every change
// is saved a moment later as one base64 file, through onSave.
const SQL = String.raw`
(function () {
  function fromB64(b64) {
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function toB64(bytes) {
    var s = "";
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  var lib = null;
  self.__sandboxLangs = self.__sandboxLangs || {};
  self.__sandboxLangs.sql = {
    open: function (b64, onSave) {
      lib = lib || self.__initSqlJs({ wasmBinary: fromB64(self.__sqlWasm) });
      return lib.then(function (SQL) {
        var raw;
        try { raw = b64 ? new SQL.Database(fromB64(b64)) : new SQL.Database(); }
        catch (e) { raw = new SQL.Database(); }
        var listeners = [];
        var timer = null;
        function changed() {
          listeners.slice().forEach(function (f) { try { f(); } catch (e) {} });
          clearTimeout(timer);
          timer = setTimeout(function () { timer = null; onSave(toB64(raw.export())); }, 300);
        }
        function args(p) { return p === undefined || p === null ? [] : p; }
        function all(sql, params) {
          var st = raw.prepare(String(sql));
          try {
            st.bind(args(params));
            var out = [];
            while (st.step()) out.push(st.getAsObject());
            return out;
          } finally { st.free(); }
        }
        var inTx = 0;
        var db = {
          all: all,
          get: function (sql, params) { return all(sql, params)[0] || null; },
          run: function (sql, params) {
            raw.run(String(sql), args(params));
            var res = { changes: raw.getRowsModified(), lastId: (all("SELECT last_insert_rowid() AS id")[0] || {}).id };
            if (!inTx) changed();
            return res;
          },
          exec: function (sql) { raw.exec(String(sql)); if (!inTx) changed(); },
          transaction: function (fn) {
            raw.exec("BEGIN");
            inTx++;
            try { var r = fn(db); inTx--; raw.exec("COMMIT"); changed(); return r; }
            catch (e) { inTx--; try { raw.exec("ROLLBACK"); } catch (x) {} throw e; }
          },
          subscribe: function (f) {
            listeners.push(f);
            return function () { var i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1); };
          },
          // Saves now (the app also saves a moment after each change).
          flush: function () { if (timer) { clearTimeout(timer); timer = null; onSave(toB64(raw.export())); } },
        };
        return db;
      });
    },
  };
})();
`;

// Not a language: the code editor's "format" button, run with Prettier.
// format(code, lang) resolves with the tidied code.
const PRETTIER = String.raw`
(function () {
  var P = self.__prettier;
  self.__sandboxLangs.prettier = {
    format: function (code, lang) {
      return P.format(String(code), {
        parser: lang === "ts" ? "babel-ts" : "babel",
        plugins: P.plugins,
        printWidth: 60,
        tabWidth: 2,
      });
    },
  };
})();
`;

export const LANG_ADAPTERS = { ts: TS, lua: LUA, python: PYTHON, jsx: JSX, sql: SQL, prettier: PRETTIER };
export const EXTRA_LANGS = Object.keys(LANG_ADAPTERS);
