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
 * Request  { id, code, data, storage }
 * Response { id, ok, result, actions, alerts, storage } or { id, ok: false, error }
 */
import { SCRIPT_TIMEOUT_MS } from "./runtime.js";

// The sandbox stops a script itself after this long.
export const WORKER_TIMEOUT_MS = SCRIPT_TIMEOUT_MS;

export const SANDBOX_HTML = `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; child-src blob:">
</head><body><script>
(function () {
  var TIMEOUT_MS = ${WORKER_TIMEOUT_MS};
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
      return { id: req.id, ok: false, error: errorText(err), line: errorLine(err, req.code) };
    }
    function plain(value) {
      if (value === undefined || typeof value === "function") return null;
      try { return JSON.parse(JSON.stringify(value)); } catch (e) { return String(value); }
    }
    var actions = [];
    var alerts = [];
    var store = Object.assign({}, req.storage || {});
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
      alert: function (message) { alerts.push(String(message)); },
      storage: {
        get: function (key) { return store[key]; },
        set: function (key, value) { store[key] = plain(value); },
      },
      block: function (type, props, children) {
        return { type: type, props: props || {}, children: children || undefined };
      },
    };
    return new Promise(function (resolve) {
      try {
        var fn = new Function("api", PREFIX + req.code);
        Promise.resolve(fn(api)).then(
          function (result) {
            resolve({ id: req.id, ok: true, result: plain(result), actions: actions, alerts: alerts, storage: store });
          },
          function (err) { resolve(fail(err)); }
        );
      } catch (err) {
        resolve(fail(err));
      }
    });
  }

  var workerUrl = null;
  var workersWork = typeof Worker === "function" && typeof Blob === "function";
  function getWorkerUrl() {
    if (!workerUrl) {
      var src = "var runRequest = " + runRequest.toString() + ";\\n" +
        "onmessage = function (e) { runRequest(e.data).then(function (r) { postMessage(r); }); };";
      workerUrl = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    }
    return workerUrl;
  }

  function runInPage(req) {
    runRequest(req).then(send);
  }

  function runInWorker(req) {
    var worker;
    try {
      worker = new Worker(getWorkerUrl());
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

  function onMessage(event) {
    var req;
    try { req = JSON.parse(event.data); } catch (e) { return; }
    if (!req || typeof req.code !== "string") return;
    if (workersWork) runInWorker(req);
    else runInPage(req);
  }
  window.addEventListener("message", onMessage);
  document.addEventListener("message", onMessage);
  send({ ready: true });
})();
</script></body></html>`;
