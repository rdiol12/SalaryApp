/**
 * The code editor's AI helper. Two ways, both chosen by the user:
 *  - Direct: the user's own Claude or OpenAI key. The app goes online only
 *    when the user taps send, and only to that provider. Off until turned on.
 *  - Offline: the request is copied as text, the user asks any AI app, then
 *    pastes the answer back. Nothing leaves the phone by itself.
 * Either way the AI answers with whole new file contents as JSON, which the
 * editor shows before anything changes.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

export const AI_PROVIDERS = {
  claude: { label: "Claude", model: "claude-opus-5-5" },
  openai: { label: "OpenAI (GPT)", model: "gpt-5" },
};

const SETTINGS_KEY = "ai_helper_settings";
const KEY_PREFIX = "ai_helper_key_";

// The answer's shape, also given to Claude as a JSON schema.
export const ANSWER_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", description: "One or two short sentences on what changed, in the user's language." },
    files: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string", description: "The whole new content of the file." },
        },
        required: ["path", "content"],
        additionalProperties: false,
      },
    },
  },
  required: ["summary", "files"],
  additionalProperties: false,
};

const LANG_NAMES = { js: "JavaScript", ts: "TypeScript", jsx: "React (JSX)", python: "Python (MicroPython)", lua: "Lua", html: "HTML" };

/**
 * The request as { system, user } text. `active` is the open file
 * ({ path, lang, code }); `files` are other files of the app it may read
 * and change.
 */
export function buildPrompt({ request, active, files = [] }) {
  const system = [
    "You edit code inside Bayit (בית), a phone app where users build their own small apps.",
    "Scripts run offline in a sandbox and get an `api` object (api.data, api.saveShift, api.store, api.require(\"module\"), api.block(type, props), api.alert, ...). A script's top level may `return` a value or a block to show.",
    "React apps import from \"react\", \"react-native\" and \"salaryapp\" ({ api, useData, useStore }).",
    "Keep the user's style and language. Change only what the request needs.",
    'Answer with JSON only: {"summary": "...", "files": [{"path": "...", "content": "whole new file"}]}. List only files you changed, each with its full new content. Use the paths given; a new module goes under modules/.',
    "Write the summary in the same language as the request.",
  ].join("\n");
  const block = (f) => `--- ${f.path} (${LANG_NAMES[f.lang] || f.lang || "code"}) ---\n${f.code ?? ""}\n--- end ${f.path} ---`;
  const user = [
    `Request: ${request}`,
    "",
    "Open file:",
    block(active),
    ...(files.length ? ["", "Other files of the app:", ...files.map(block)] : []),
  ].join("\n");
  return { system, user };
}

/** Everything as one text, for pasting into any AI app. */
export function promptForCopy(prompt) {
  return `${prompt.system}\n\n${prompt.user}\n\nReply with the JSON only.`;
}

/**
 * Reads the AI's answer: JSON, alone or in a ``` block, or wrapped in text.
 * Returns { summary, changes: [{ path, content }] } or throws.
 */
export function parseAnswer(text) {
  const raw = String(text || "").trim();
  if (!raw) throw new Error("empty");
  const candidates = [];
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) candidates.push(fence[1]);
  candidates.push(raw);
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  if (first >= 0 && last > first) candidates.push(raw.slice(first, last + 1));
  for (const cand of candidates) {
    let data;
    try {
      data = JSON.parse(cand);
    } catch (e) {
      continue;
    }
    if (!data || typeof data !== "object" || !Array.isArray(data.files)) continue;
    const changes = data.files
      .filter((f) => f && typeof f.path === "string" && typeof f.content === "string")
      .map((f) => ({ path: f.path.trim().replace(/^\.?\//, ""), content: f.content }));
    return { summary: typeof data.summary === "string" ? data.summary : "", changes };
  }
  throw new Error("not-json");
}

/** Lines added and removed, roughly, for the preview. */
export function lineChanges(before, after) {
  const count = (text) => {
    const m = new Map();
    String(text || "").split("\n").forEach((l) => m.set(l, (m.get(l) || 0) + 1));
    return m;
  };
  const a = count(before);
  const b = count(after);
  let added = 0;
  let removed = 0;
  b.forEach((n, l) => {
    added += Math.max(0, n - (a.get(l) || 0));
  });
  a.forEach((n, l) => {
    removed += Math.max(0, n - (b.get(l) || 0));
  });
  return { added, removed };
}

// ---------- settings (the key stays in the phone's secure storage) ----------

function secureStore() {
  try {
    // eslint-disable-next-line global-require
    const SS = require("expo-secure-store");
    return SS && SS.getItemAsync ? SS : null;
  } catch (e) {
    return null;
  }
}

export async function loadAiSettings() {
  let s = {};
  try {
    s = JSON.parse((await AsyncStorage.getItem(SETTINGS_KEY)) || "{}") || {};
  } catch (e) {
    s = {};
  }
  const provider = AI_PROVIDERS[s.provider] ? s.provider : "claude";
  const keys = {};
  for (const p of Object.keys(AI_PROVIDERS)) {
    try {
      const SS = secureStore();
      keys[p] = (SS ? await SS.getItemAsync(KEY_PREFIX + p) : await AsyncStorage.getItem(KEY_PREFIX + p)) || "";
    } catch (e) {
      keys[p] = "";
    }
  }
  return { enabled: !!s.enabled, provider, models: s.models || {}, keys };
}

export async function saveAiSettings({ enabled, provider, models, keys }) {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify({ enabled: !!enabled, provider, models: models || {} }));
  const SS = secureStore();
  for (const p of Object.keys(AI_PROVIDERS)) {
    const k = (keys || {})[p] || "";
    if (SS) {
      if (k) await SS.setItemAsync(KEY_PREFIX + p, k);
      else await SS.deleteItemAsync(KEY_PREFIX + p);
    } else if (k) await AsyncStorage.setItem(KEY_PREFIX + p, k);
    else await AsyncStorage.removeItem(KEY_PREFIX + p);
  }
}

export const modelOf = (settings, provider = settings.provider) =>
  (settings.models || {})[provider]?.trim() || AI_PROVIDERS[provider].model;

// ---------- the online request (only when the user taps send) ----------

class AiError extends Error {
  constructor(kind, detail) {
    super(detail || kind);
    this.kind = kind; // "auth" | "rate" | "refusal" | "network" | "other"
  }
}
export { AiError };

async function askClaude({ key, model, system, user }) {
  // eslint-disable-next-line global-require
  const Anthropic = require("@anthropic-ai/sdk").default;
  const client = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 5 * 60 * 1000 });
  let res;
  try {
    res = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      // A refusal on this model is retried on a fallback model by the API.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: ANSWER_SCHEMA } },
      system,
      messages: [{ role: "user", content: user }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError("auth", e.message);
    if (e instanceof Anthropic.RateLimitError) throw new AiError("rate", e.message);
    if (e instanceof Anthropic.APIConnectionError) throw new AiError("network", e.message);
    if (e instanceof Anthropic.APIError) throw new AiError("other", e.message);
    throw new AiError("network", e?.message);
  }
  if (res.stop_reason === "refusal") throw new AiError("refusal", res.stop_details?.explanation || "");
  return res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
}

async function askOpenAi({ key, model, system, user }) {
  let r;
  try {
    r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: { type: "json_object" },
      }),
    });
  } catch (e) {
    throw new AiError("network", e?.message);
  }
  let body = null;
  try {
    body = await r.json();
  } catch (e) {
    body = null;
  }
  if (r.status === 401 || r.status === 403) throw new AiError("auth", body?.error?.message);
  if (r.status === 429) throw new AiError("rate", body?.error?.message);
  if (!r.ok) throw new AiError("other", body?.error?.message || `HTTP ${r.status}`);
  return body?.choices?.[0]?.message?.content || "";
}

/** Sends the request to the chosen provider and returns the answer's text. */
export function askAi(settings, prompt) {
  const provider = settings.provider;
  const key = (settings.keys || {})[provider];
  if (!key) throw new AiError("auth", "no key");
  const args = { key, model: modelOf(settings), system: prompt.system, user: prompt.user };
  return provider === "openai" ? askOpenAi(args) : askClaude(args);
}
