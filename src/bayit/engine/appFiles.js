/**
 * An app's code as a folder of files, for the code workspace's side panel:
 *   app.json                      the design (shown, not edited here)
 *   modules/<name>.<ext>          the code modules
 *   screens/<screen>/<block>.<ext> code inside each screen's blocks
 *                                  (scripts, React and HTML blocks)
 * Pure functions: listing the files and writing one back into the app.
 */
import { appFileOf, moduleFileName, cleanModuleName, langFromFileName, setModule, removeModule, CODE_LANGS } from "./miniApps.js";
import { setBlockField } from "./edit.js";

const EXT = { js: "js", ts: "ts", jsx: "jsx", python: "py", lua: "lua", html: "html" };
// Block types that hold code, and in which prop.
const CODE_BLOCKS = {
  script: { key: "code", lang: (p) => p.lang || "js" },
  react: { key: "code", lang: () => "jsx" },
  html: { key: "html", lang: () => "html" },
};

const folderName = (text, fallback) =>
  String(text || "").trim().replace(/[\\/:*?"<>|]/g, "-").slice(0, 40) || fallback;

function walk(block, visit) {
  if (!block) return;
  visit(block);
  (block.children || []).forEach((ch) => walk(ch, visit));
}

/**
 * The app's files, in folder order: [{ path, name, folder, lang, code,
 * readOnly?, kind: "manifest" | "module" | "block", module?, pageId?, blockId?, key? }].
 */
export function listAppFiles(app) {
  const out = [{ path: "app.json", name: "app.json", folder: "", lang: "json", code: JSON.stringify(appFileOf(app), null, 2), readOnly: true, kind: "manifest" }];
  for (const m of app.modules || []) {
    const name = moduleFileName(m);
    out.push({ path: `modules/${name}`, name, folder: "modules", lang: m.lang || "js", code: m.code || "", kind: "module", module: m.name });
  }
  const pages = app.layout?.pages || {};
  const order = [...(app.layout?.tabs || []), ...Object.keys(pages).filter((id) => !(app.layout?.tabs || []).includes(id))];
  const usedFolders = new Set();
  for (const pageId of order) {
    const page = pages[pageId];
    if (!page) continue;
    let folder = folderName(page.title, pageId);
    if (usedFolders.has(folder)) folder = `${folder}-${pageId}`;
    usedFolders.add(folder);
    const counts = {};
    walk(page.root, (b) => {
      const spec = CODE_BLOCKS[b.type];
      if (!spec) return;
      const props = b.props || {};
      const lang = spec.lang(props);
      counts[b.type] = (counts[b.type] || 0) + 1;
      const base = folderName(props.label || props.buttonLabel || props.title, `${b.type}-${counts[b.type]}`);
      let name = `${base}.${EXT[lang] || "txt"}`;
      if (out.some((f) => f.path === `screens/${folder}/${name}`)) name = `${base}-${b.id}.${EXT[lang] || "txt"}`;
      out.push({
        path: `screens/${folder}/${name}`,
        name,
        folder: `screens/${folder}`,
        lang,
        code: String(props[spec.key] ?? ""),
        kind: "block",
        pageId,
        blockId: b.id,
        key: spec.key,
      });
    });
  }
  return out;
}

/** The app with one file's new code written back (by path). */
export function writeAppFile(app, path, code) {
  const file = listAppFiles(app).find((f) => f.path === path);
  if (!file || file.readOnly) {
    // A new module the AI or the user added.
    const m = String(path).match(/^modules\/([^/]+)$/);
    if (!file && m) {
      const lang = langFromFileName(m[1]) || "js";
      return setModule(app, { name: cleanModuleName(m[1]), lang, code });
    }
    return app;
  }
  if (file.kind === "module") {
    const mod = (app.modules || []).find((x) => x.name === file.module);
    return setModule(app, { ...mod, code });
  }
  return { ...app, layout: setBlockField(app.layout, file.pageId, file.blockId, file.key, code) };
}

/** A new module from a file name such as "utils.ts"; returns { app, path } or null. */
export function addModuleFile(app, fileName, code = "") {
  const name = cleanModuleName(fileName);
  if (!name || (app.modules || []).some((m) => m.name === name)) return null;
  const lang = langFromFileName(fileName) || "js";
  const next = setModule(app, { name, lang, code });
  return { app: next, path: `modules/${moduleFileName({ name, lang })}` };
}

export const deleteModuleFile = (app, path) => {
  const file = listAppFiles(app).find((f) => f.path === path);
  return file?.kind === "module" ? removeModule(app, file.module) : app;
};

export const LANG_EXTS = CODE_LANGS.map((l) => l.ext);
