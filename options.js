import { api, getSettings, setSettings } from "./common.js";
import { nativeDrives, nativePing } from "./native.js";

const $ = (id) => document.getElementById(id);

function bytesToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function prdMessage(type, payload = {}) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type, ...payload }, (response) => {
      const error = chrome.runtime.lastError;
      if (error) return reject(new Error(error.message));
      if (!response || !response.ok) {
        return reject(new Error(response?.error || "PRD1 operation failed"));
      }
      resolve(response.data);
    });
  });
}

function renderPrdStatus(status) {
  const el = $("prdStatus");
  if (status?.corrupted) {
    el.textContent =
      status.error ||
      "Stored PRD1 record is invalid. Clear it and import the original file again.";
    return;
  }
  if (!status || !status.installed) {
    el.textContent = "No PRD1 file is currently stored.";
    return;
  }
  const date = status.importedAt ? new Date(status.importedAt).toLocaleString() : "unknown";
  const size = (status.size / 1024).toFixed(1);
  el.textContent = `Stored: ${status.name} · ${size} KiB · imported ${date} · certificate section ${status.certificateChainBytes} bytes · private-key section ${status.privateKeyBytes} bytes (not displayed)`;
}

async function refreshPrdStatus() {
  try {
    renderPrdStatus(await prdMessage("prd:status"));
  } catch (err) {
    $("prdStatus").textContent = `Could not read PRD1 status: ${err.message}`;
  }
}

async function importPrdSelection() {
  const file = $("prdFile").files?.[0];
  if (!file) throw new Error("Choose a .prd file first.");
  if (file.size > 2 * 1024 * 1024) throw new Error("PRD1 file exceeds the 2 MiB limit.");
  const base64 = bytesToBase64(await file.arrayBuffer());
  const status = await prdMessage("prd:import", { base64, name: file.name });
  renderPrdStatus(status);
  $("prdFile").value = "";
}

function setBanner(message, kind) {
  const el = $("banner");
  if (!message) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.textContent = message;
  el.className = kind === "info" ? "banner info" : "banner";
}

async function test() {
  const pill = $("health");
  pill.textContent = "checking…";
  pill.className = "pill pill-wait";
  try {
    const h = await api("/api/health");
    const missing = Object.entries(h.tools || {})
      .filter(([, ok]) => !ok)
      .map(([n]) => n);
    pill.textContent = missing.length ? "tools missing" : "api ok";
    pill.className = missing.length ? "pill pill-bad" : "pill pill-ok";
    setBanner(
      missing.length
        ? `Reachable, but these binaries are missing in the container: ${missing.join(", ")}`
        : `Connected. Output dir ${h.out_dir}, ${h.max_jobs} job slot(s), auth ${h.auth_required ? "required" : "disabled"}.`,
      "info"
    );
  } catch (err) {
    pill.textContent = "offline";
    pill.className = "pill pill-bad";
    setBanner(err.message);
  }
}

async function testHelper() {
  const el = $("helperState");
  el.textContent = "checking…";
  try {
    const pong = await nativePing();
    const drives = await nativeDrives();
    const list = drives.drives
      .map((d) => `${d.path}${d.free ? ` (${Math.round(d.free / 1073741824)} GB free)` : ""}`)
      .join("  ");
    el.textContent = `ready — v${pong.version}, python ${pong.python}`;
    setBanner(`Helper reachable. Drives: ${list}`, "info");
  } catch (err) {
    el.textContent = "not reachable";
    setBanner(`${err.message}  —  run native\install.ps1 and restart Brave.`);
  }
}

(async function init() {
  const { apiBase, apiToken, parallel } = await getSettings();
  $("apiBase").value = apiBase;
  $("apiToken").value = apiToken;
  $("parallel").value = parallel;

  $("btnSave").addEventListener("click", async () => {
    await setSettings({
      apiBase: $("apiBase").value.trim() || "http://127.0.0.1:8787",
      apiToken: $("apiToken").value.trim(),
      parallel: Math.max(1, Math.min(8, Number($("parallel").value) || 3)),
    });
    setBanner("Saved.", "info");
    await test();
  });
  $("btnTest").addEventListener("click", test);
  $("btnHelper").addEventListener("click", testHelper);

  $("btnPrdImport").addEventListener("click", async () => {
    const button = $("btnPrdImport");
    button.disabled = true;
    try {
      await importPrdSelection();
      setBanner("PRD1 file imported and structurally validated.", "info");
    } catch (err) {
      setBanner(err.message || String(err));
    } finally {
      button.disabled = false;
      await refreshPrdStatus();
    }
  });

  $("btnPrdClear").addEventListener("click", async () => {
    if (!confirm("Clear the stored PRD1 file?")) return;
    const button = $("btnPrdClear");
    button.disabled = true;
    try {
      await prdMessage("prd:clear");
      renderPrdStatus({ installed: false });
      setBanner("Stored PRD1 file cleared.", "info");
    } catch (err) {
      setBanner(err.message || String(err));
    } finally {
      button.disabled = false;
    }
  });

  await refreshPrdStatus();
  await test();
})();
