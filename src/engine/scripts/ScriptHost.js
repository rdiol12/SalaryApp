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
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import ScriptFrame from "./ScriptFrame";
import { SCRIPT_TIMEOUT_MS } from "./runtime.js";
import { t as tr } from "../../i18n";

const STORAGE_KEY = "script_storage";
const ScriptHostContext = createContext(null);
export const useScriptHost = () => useContext(ScriptHostContext);

let nextId = 1;

export function ScriptHostProvider({ children }) {
  const frame = useRef(null);
  const ready = useRef(false);
  const queue = useRef([]);
  const pending = useRef(new Map());
  const [generation, setGeneration] = useState(0);
  const storage = useRef({});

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
      return;
    }
    const waiting = pending.current.get(msg?.id);
    if (!waiting) return;
    clearTimeout(waiting.timer);
    pending.current.delete(msg.id);
    waiting.resolve(msg);
  }, []);

  const run = useCallback(
    (code, { data = {}, storage: store = {}, appStore = null, lang, modules, check } = {}) =>
      new Promise((resolve) => {
        const id = nextId++;
        const text = JSON.stringify({ id, code: String(code || ""), data, storage: store, appStore, lang, modules, check: !!check });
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

  const value = useRef({ run, getStorage, saveStorage }).current;

  return (
    <ScriptHostContext.Provider value={value}>
      {children}
      <ScriptFrame key={generation} ref={frame} onMessage={onMessage} />
    </ScriptHostContext.Provider>
  );
}
