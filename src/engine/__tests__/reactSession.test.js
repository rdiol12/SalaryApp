/**
 * React mini apps: the sandbox renders the user's JSX with React's own
 * reconciler and posts a plain tree; events come back by handler id.
 * Runs here in Node with the same runtimes the phone gets.
 * @jest-environment node
 */
import { SANDBOX_HTML, LANG_SOURCES } from "../scripts/sandboxHtml.js";

const src = SANDBOX_HTML.slice(SANDBOX_HTML.indexOf("function sessionMain()"), SANDBOX_HTML.indexOf("  var sessionUrls"));
const runRequestSrc = SANDBOX_HTML.slice(SANDBOX_HTML.indexOf("function runRequest(req)"), SANDBOX_HTML.indexOf("  var workerUrls"));
// eslint-disable-next-line no-new-func
const runRequest = new Function(`${runRequestSrc}; return runRequest;`)();

let out = [];
beforeAll(() => {
  globalThis.self = globalThis;
  globalThis.location = { href: "file:///sandbox" };
  globalThis.__sandboxLangs = {};
  globalThis.__installLang = (lang) => {
    if (globalThis.__sandboxLangs[lang]) return;
    (0, eval)(LANG_SOURCES[lang]);
  };
  globalThis.postMessage = (m) => out.push(JSON.parse(JSON.stringify(m)));
  // eslint-disable-next-line no-new-func
  new Function(`${src}; sessionMain();`)();
});
afterEach(() => globalThis.onmessage({ data: { type: "stop" } }));

const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const send = (m) => globalThis.onmessage({ data: m });
const lastTree = () => [...out].reverse().find((m) => m.type === "tree")?.tree;
const find = (nodes, pred) => {
  for (const n of nodes || []) {
    if (typeof n === "object" && n) {
      if (pred(n)) return n;
      const f = find(n.children, pred);
      if (f) return f;
    }
  }
  return null;
};
const start = (code, extra = {}) => {
  out = [];
  send({ type: "start", code, data: { month: { net: 5000 } }, appStore: {}, modules: [], ...extra });
};

const COUNTER = `import { useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useData, useStore } from "salaryapp";

export default function App() {
  const [n, setN] = useState(0);
  const [saved, setSaved] = useStore("saved", 1);
  const data = useData();
  return (
    <View style={styles.box}>
      <Text>{"net " + data.month.net}</Text>
      <Text testID="count">{n} / {saved}</Text>
      <Pressable testID="add" onPress={() => { setN(n + 1); setSaved((s) => s * 2); }}>
        <Text>add</Text>
      </Pressable>
    </View>
  );
}
const styles = StyleSheet.create({ box: { padding: 10 } });`;

describe("React mini apps", () => {
  test("renders a plain tree with real component names and styles", async () => {
    start(COUNTER);
    await wait();
    const tree = lastTree();
    expect(tree[0]).toMatchObject({ type: "View", props: { style: { padding: 10 } } });
    expect(find(tree, (n) => n.props?.testID === "count").children).toEqual(["0", " / ", "1"]);
    expect(find(tree, (n) => n.props?.testID === "add").events).toEqual(["onPress"]);
  });

  test("events run handlers, state changes redraw, and the store is saved", async () => {
    start(COUNTER);
    await wait();
    const add = find(lastTree(), (n) => n.props?.testID === "add");
    send({ type: "event", h: `${add.id}:onPress`, args: [] });
    await wait();
    expect(find(lastTree(), (n) => n.props?.testID === "count").children).toEqual(["1", " / ", "2"]);
    expect(out.find((m) => m.type === "store")).toEqual({ type: "store", appStore: { saved: 2 } });
  });

  test("new data from the app redraws", async () => {
    start(COUNTER);
    await wait();
    send({ type: "data", data: { month: { net: 7000 } } });
    await wait();
    expect(find(lastTree(), (n) => n.type === "Text").children).toEqual(["net 7000"]);
  });

  test("api actions reach the app", async () => {
    start(`import { Button } from "react-native";
import { api } from "salaryapp";
export default () => <Button title="go" onPress={() => api.haptic("heavy")} />;`);
    await wait();
    const b = find(lastTree(), (n) => n.type === "Button");
    send({ type: "event", h: `${b.id}:onPress`, args: [] });
    await wait();
    expect(out.find((m) => m.type === "actions").actions).toEqual([{ action: "haptic", args: { style: "heavy" } }]);
  });

  test("components from modules, in JSX and TypeScript", async () => {
    const modules = [
      { name: "Title", lang: "jsx", code: 'import { Text } from "react-native";\nexport default function Title({ children }) { return <Text style={{ fontSize: 20 }}>{children}</Text>; }' },
      { name: "math", lang: "ts", code: "export const twice = (n: number): number => n * 2;" },
    ];
    start('import Title from "./Title";\nimport { twice } from "math";\nexport default () => <Title>{twice(21)}</Title>;', { modules });
    await wait();
    expect(lastTree()[0]).toMatchObject({ type: "Text", props: { style: { fontSize: 20 } }, children: ["42"] });
  });

  test("errors give the message, and the line for syntax errors", async () => {
    start("export default function App() {\n  return <View>;\n}");
    await wait();
    expect(out.find((m) => m.type === "error")).toMatchObject({ line: 2 });
    start('export default () => { throw new Error("boom"); };');
    await wait();
    expect(out.find((m) => m.type === "error").error).toContain("boom");
    start('export default () => <div />;');
    await wait();
    expect(out.find((m) => m.type === "error").error).toContain("div");
  });
});

describe("React (JSX) in the syntax check", () => {
  test("a JSX module with a mistake is caught with its line", async () => {
    const modules = [{ name: "Card", lang: "jsx", code: "export default () => (\n  <View>\n    <Text>hi</Txt>\n  </View>\n);" }];
    const r = await runRequest({ id: 1, code: "", check: true, modules });
    expect(r).toMatchObject({ ok: false, module: "Card", line: 3 });
  });
  test("good JSX passes", async () => {
    const r = await runRequest({ id: 1, code: "export default () => <View />;", lang: "jsx", check: true });
    expect(r).toMatchObject({ ok: true });
  });
  test("comparisons, generics, fragments and strings are not mistaken for tags", async () => {
    const code = [
      'import { useState } from "react";',
      "export default function App() {",
      "  const [n, setN] = useState<number>(0);",
      "  const list: Array<string> = ['a<b', \"c>d\"];",
      "  const ok = n < 3 && n > -1;",
      "  return (",
      "    <>",
      "      {ok ? <Text>yes, it's ok</Text> : null}",
      "      <View style={{ flex: 1 }}><Image source={{ uri: 'data:,' }} /></View>",
      "    </>",
      "  );",
      "}",
    ].join("\n");
    const r = await runRequest({ id: 1, code, lang: "jsx", check: true });
    expect(r).toMatchObject({ ok: true });
  });
  test("an unclosed tag is caught", async () => {
    const r = await runRequest({ id: 1, code: "export default () => (\n  <View>\n    <Text>hi</Text>\n);", lang: "jsx", check: true });
    expect(r).toMatchObject({ ok: false });
  });
});
