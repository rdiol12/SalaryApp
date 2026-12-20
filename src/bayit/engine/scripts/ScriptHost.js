/**
 * Runs user scripts in the sandbox (ScriptFrame), one shared for the app.
 *
 * run(code, { data, storage }) resolves with the sandbox's answer. The
 * sandbox stops a script that runs past SCRIPT_TIMEOUT_MS itself; if it
 * doesn't answer a second after that (no workers there, and the script is
 * stuck in the page), the sandbox is reloaded, which stops it.
 *
 * Each script block keeps its own small storage (api.storage), saved on
 * the phone under "script_storage".
 *
 * session(start, onMessage) starts a React mini app page that keeps
 * running (see sandboxHtml.js) and returns { send(msg), stop() }.
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import ScriptFrame from "./ScriptFrame";
import { SCRIPT_TIMEOUT_MS } from "./runtime.js";
import { t as tr } from "../../../shared/i18n";

const STORAGE_KEY = "script_storage";
const ScriptHostContext = createContext(null);
export const useScriptHost = () => useContext(ScriptHostContext);

let nextId = 1;

// One app's own sandbox WebView.
function OwnFrame({ sid, own, onMessage }) {
  const setRef = useCallback(
    (r) => {
      const f = own.current.get(sid);
      if (f) f.frame = r;
    },
    [sid, own],
  );
  const handle = useCallback((text) => onMessage(sid, text), [sid, onMessage]);
  return <ScriptFrame ref={setRef} onMessage={handle} />;
}

export function ScriptHostProvider({ children }) {
  const frame = useRef(null);
  const ready = useRef(false);
  const queue = useRef([]);
  const pending = useRef(new Map());
  const [generation, setGeneration] = useState(0);
  const storage = useRef({});
  const sessions = useRef(new Map());

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) storage.current = JSON.parse(raw) || {};
      })
      .catch(() => {});
  }, []);

  const onMessage = useCallback((text) => {
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (msg?.ready) {
      ready.current = true;
      queue.current.splice(0).forEach((t) => frame.current?.post(t));
      // A reloaded sandbox lost its running pages: start them again.
      sessions.current.forEach((s) => s.restart?.());
      return;
    }
    if (msg?.session) {
      sessions.current.get(msg.session)?.onMessage(msg);
      return;
    }
    const waiting = pending.current.get(msg?.id);
    if (!waiting) return;
    clearTimeout(waiting.timer);
    pending.current.delete(msg.id);
    waiting.resolve(msg);
  }, []);

  const run = useCallback(
    (code, { data = {}, storage: store = {}, appStore = null, lang, modules, check, format } = {}) =>
      new Promise((resolve) => {
        const id = nextId++;
        const text = JSON.stringify({ id, code: String(code || ""), data, storage: store, appStore, lang, modules, check: !!check, format: !!format });
        const timer = setTimeout(() => {
          pending.current.delete(id);
          resolve({ id, ok: false, error: tr("הסקריפט רץ יותר מ-{0} שניות ונעצר", SCRIPT_TIMEOUT_MS / 1000) });
          // Reload the sandbox: the only way to stop a script that never ends.
          ready.current = false;
          setGeneration((g) => g + 1);
        }, SCRIPT_TIMEOUT_MS + 1000);
        pending.current.set(id, { resolve, timer });
        if (ready.current) frame.current?.post(text);
        else queue.current.push(text);
      }),
    [],
  );

  const getStorage = useCallback((blockId) => storage.current[blockId] || {}, []);
  const saveStorage = useCallback((blockId, value) => {
    storage.current = { ...storage.current, [blockId]: value || {} };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(storage.current)).catch(() => {});
  }, []);

  const post = useCallback((msg) => {
    const text = JSON.stringify(msg);
    if (ready.current) frame.current?.post(text);
    else queue.current.push(text);
  }, []);

  // Sandboxes of their own: an app that asks for one ({ own: true }) runs in
  // a separate WebView (its own web process on the phone), so a crash or a
  // heavy app never touches another app's page or the shared sandbox.
  const [ownFrames, setOwnFrames] = useState([]); // [sid]
  const own = useRef(new Map()); // sid -> { frame, ready, queue }
  const ownMessage = useCallback((sid, text) => {
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    const f = own.current.get(sid);
    if (!f) return;
    if (msg?.ready) {
      const again = f.ready;
      f.ready = true;
      f.queue.splice(0).forEach((t) => f.frame?.post(t));
      // The WebView's process was restarted by the phone: start the app again.
      if (again) sessions.current.get(sid)?.restart?.();
      return;
    }
    if (msg?.session === sid) sessions.current.get(sid)?.onMessage(msg);
  }, []);

  const session = useCallback(
    (start, onMessage, options = {}) => {
      const sid = `s${nextId++}`;
      const isOwn = options.own === true;
      const send = isOwn
        ? (msg) => {
            const f = own.current.get(sid);
            if (!f) return;
            const text = JSON.stringify(msg);
            if (f.ready && f.frame) f.frame.post(text);
            else f.queue.push(text);
          }
        : post;
      if (isOwn) {
        own.current.set(sid, { frame: null, ready: false, queue: [] });
        setOwnFrames((l) => [...l, sid]);
      }
      let started = false;
      const entry = {
        onMessage,
        restart: () => {
          if (started) send({ ...start, session: sid, type: "start" });
        },
      };
      sessions.current.set(sid, entry);
      send({ ...start, session: sid, type: "start" });
      started = true;
      return {
        own: isOwn,
        send: (msg) => send({ ...msg, session: sid }),
        stop: () => {
          // A closing app may still save its database: only that gets
          // through, for a moment.
          entry.restart = null;
          entry.onMessage = (msg) => (msg.type === "db" ? onMessage(msg) : undefined);
          send({ session: sid, type: "stop" });
          setTimeout(() => {
            if (sessions.current.get(sid) === entry) sessions.current.delete(sid);
            if (isOwn) {
              own.current.delete(sid);
              setOwnFrames((l) => l.filter((x) => x !== sid));
            }
          }, 3000);
        },
      };
    },
    [post],
  );

  const value = useRef({ run, session, getStorage, saveStorage }).current;

  return (
    <ScriptHostContext.Provider value={value}>
      {children}
      <ScriptFrame key={generation} ref={frame} onMessage={onMessage} />
      {ownFrames.map((sid) => (
        <OwnFrame key={sid} sid={sid} own={own} onMessage={ownMessage} />
      ))}
    </ScriptHostContext.Provider>
  );
}
