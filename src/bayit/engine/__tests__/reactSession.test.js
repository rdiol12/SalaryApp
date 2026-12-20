/**
 * React mini apps: the sandbox renders the user's JSX with React's own
 * reconciler and posts a plain tree; events come back by handler id.
 * Runs here in Node with the same runtimes the phone gets.
 * @jest-environment node
 */
import { SANDBOX_HTML, LANG_SOURCES } from "../scripts/sandboxHtml.js";
import { EXAMPLE_APPS } from "../examples.generated.js";
import { applyTree, treeKeeper } from "../react/treePatch.js";

const src = SANDBOX_HTML.slice(SANDBOX_HTML.indexOf("function sessionMain()"), SANDBOX_HTML.indexOf("  var sessionUrls"));
const runRequestSrc = SANDBOX_HTML.slice(SANDBOX_HTML.indexOf("function runRequest(req)"), SANDBOX_HTML.indexOf("  var workerUrls"));
// eslint-disable-next-line no-new-func
const runRequest = new Function(`${runRequestSrc}; return runRequest;`)();

let out = [];
const keeper = treeKeeper();
beforeAll(() => {
  globalThis.self = globalThis;
  globalThis.location = { href: "file:///sandbox" };
  globalThis.__sandboxLangs = {};
  globalThis.__installLang = (lang) => {
    if (globalThis.__sandboxLangs[lang]) return;
    (0, eval)(LANG_SOURCES[lang]);
  };
  globalThis.postMessage = (m) => {
    keeper.take(m);
    out.push(JSON.parse(JSON.stringify(m)));
  };
  // eslint-disable-next-line no-new-func
  new Function(`${src}; sessionMain();`)();
});
afterEach(() => globalThis.onmessage({ data: { type: "stop" } }));

const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const send = (m) => globalThis.onmessage({ data: m });
// The sandbox sends the whole tree once and then only what changed.
const lastTree = () => keeper.tree();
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
    start('export default () => <canvas />;');
    await wait();
    expect(out.find((m) => m.type === "error").error).toContain("canvas");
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

describe("web tags and packages", () => {
  test("div, h2, button, input and checkbox become native parts that work", async () => {
    start(`import { useState } from "react";
export default function App() {
  const [t, setT] = useState("");
  const [on, setOn] = useState(false);
  return (
    <div style={{ padding: "12px" }}>
      <h2>Hi</h2>
      <input value={t} onChange={(e) => setT(e.target.value)} />
      <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
      <button onClick={(e) => { e.preventDefault(); setT("clicked"); }}><span>go</span></button>
      <p>{t}|{String(on)}</p>
    </div>
  );
}`);
    await wait();
    let tree = lastTree();
    expect(tree[0]).toMatchObject({ type: "View", props: { style: { padding: 12 } } });
    expect(find(tree, (n) => n.type === "Text")).toMatchObject({ props: { style: { fontSize: 26 } }, children: ["Hi"] });
    const input = find(tree, (n) => n.type === "TextInput");
    const box = find(tree, (n) => n.type === "Switch");
    send({ type: "event", h: `${input.id}:onChangeText`, args: ["abc"] });
    send({ type: "event", h: `${box.id}:onValueChange`, args: [true] });
    await wait();
    tree = lastTree();
    expect(find(tree, (n) => n.type === "Text" && n.children?.[1] === "|").children).toEqual(["abc", "|", "true"]);
    const button = find(tree, (n) => n.type === "Pressable");
    send({ type: "event", h: `${button.id}:onPress`, args: [] });
    await wait();
    expect(find(lastTree(), (n) => n.type === "Text" && n.children?.[1] === "|").children[0]).toBe("clicked");
  });

  test("lodash, dayjs and zustand are there, offline", async () => {
    start(`import _ from "lodash";
import dayjs from "dayjs";
import { create } from "zustand";
import { Text } from "react-native";
const useCount = create((set) => ({ n: 2 }));
export default () => <Text>{_.sum([1, 2, 3])}|{dayjs("2026-01-31").add(1, "day").format("DD/MM")}|{useCount((s) => s.n)}</Text>;`);
    await wait();
    expect(lastTree()[0].children).toEqual(["6", "|", "01/02", "|", "2"]);
  });
});

describe("the example apps", () => {
  const data = {
    month: { net: 5114, hours: 120, shifts: [] },
    year: { byMonth: [1, 2, 3, 4, 5, 6, 7].map((m) => ({ label: String(m), value: 4000 + m * 100 })) },
    shift: {},
  };
  test.each(EXAMPLE_APPS.map((e) => [e.id, e]))("%s renders with no error", async (id, ex) => {
    const [main, ...rest] = ex.files;
    expect(main.name).toBe("App.jsx");
    const modules = rest.map((f) => ({ name: f.name.replace(/\.\w+$/, ""), lang: "jsx", code: f.text }));
    const wantsDb = [main, ...rest].some((f) => /\b(useQuery|db)\b/.test(f.text) && /salaryapp/.test(f.text));
    // Expo UI is in every build; here (like on the web) its views don't load.
    const gone = { error: "not here", functions: [], components: [], values: {}, objects: {} };
    const native = { "@expo/ui": gone, "@expo/ui/swift-ui": gone, "@expo/ui/jetpack-compose": gone };
    start(main.text, { modules, data, wantsDb, db: null, native });
    await wait(wantsDb ? 400 : 120);
    expect(out.filter((m) => m.type === "error")).toEqual([]);
    expect(lastTree().length).toBeGreaterThan(0);
  });
});

describe("asking the app (internet, phone features)", () => {
  test("fetch() goes to the app as a request, and the answer comes back", async () => {
    start(`import { useState } from "react";
import { Text, Pressable } from "react-native";
export default function App() {
  const [v, setV] = useState("-");
  const go = async () => {
    try {
      const r = await fetch("https://example.com/rate.json");
      setV(String((await r.json()).rate) + "/" + r.status);
    } catch (e) { setV("err " + e.message); }
  };
  return <Pressable onPress={go}><Text>{v}</Text></Pressable>;
}`);
    await wait();
    const p = find(lastTree(), (n) => n.type === "Pressable");
    send({ type: "event", h: `${p.id}:onPress`, args: [] });
    await wait();
    const req = out.find((m) => m.type === "request");
    expect(req).toMatchObject({ kind: "fetch", args: { url: "https://example.com/rate.json", method: "GET" } });
    send({ type: "response", rid: req.rid, ok: true, value: { status: 200, text: '{"rate":3.6}' } });
    await wait();
    expect(find(lastTree(), (n) => n.type === "Text").children).toEqual(["3.6/200"]);

    send({ type: "event", h: `${p.id}:onPress`, args: [] });
    await wait();
    const req2 = out.filter((m) => m.type === "request")[1];
    send({ type: "response", rid: req2.rid, ok: false, error: "no internet for this app" });
    await wait();
    expect(find(lastTree(), (n) => n.type === "Text").children).toEqual(["err no internet for this app"]);
  });

  test("phone features are requests too", async () => {
    start(`import { useEffect, useState } from "react";
import { Text } from "react-native";
import { api } from "salaryapp";
export default function App() {
  const [v, setV] = useState("");
  useEffect(() => { api.device.location().then((l) => setV(l.latitude + "," + l.longitude)); }, []);
  return <Text>{v}</Text>;
}`);
    await wait();
    const req = out.find((m) => m.type === "request");
    expect(req.kind).toBe("location");
    send({ type: "response", rid: req.rid, ok: true, value: { latitude: 32.1, longitude: 34.8 } });
    await wait();
    expect(lastTree()[0].children).toEqual(["32.1,34.8"]);
  });
});

describe("only what changed is sent", () => {
  const app = `import { useState } from "react";
import { View, Text, Pressable } from "react-native";
function Counter() {
  const [n, setN] = useState(0);
  return <Pressable testID="add" onPress={() => setN(n + 1)}><Text testID="n">{n}</Text></Pressable>;
}
export default () => (
  <View testID="root">
    <View testID="still"><Text>a</Text><Text>b</Text><Text>c</Text></View>
    <Counter />
  </View>
);`;
  const trees = () => out.filter((m) => m.type === "tree");
  const count = (list) => (list || []).reduce((sum, n) => sum + (typeof n === "object" && n.$ === undefined ? 1 + count(n.children) : 0), 0);

  test("the first tree is whole; a tap sends the changed part and its path, the rest by id", async () => {
    start(app);
    await wait();
    const whole = trees().find((m) => m.tree.length);
    expect(whole.patch).toBe(false);
    expect(count(whole.tree)).toBe(7);
    const before = lastTree();
    const still = find(before, (n) => n.props?.testID === "still");
    send({ type: "event", h: `${find(before, (n) => n.props?.testID === "add").id}:onPress`, args: [] });
    await wait();
    const patch = trees()[trees().length - 1];
    expect(patch.patch).toBe(true);
    // root, the button and its text are sent; the three still texts and their box are not.
    expect(count(patch.tree)).toBe(3);
    expect(patch.tree[0].children[0]).toEqual({ $: still.id });
    expect(find(lastTree(), (n) => n.props?.testID === "n").children).toEqual(["1"]);
    // The handler of a part that was not sent again still works.
    send({ type: "event", h: `${find(lastTree(), (n) => n.props?.testID === "add").id}:onPress`, args: [] });
    await wait();
    expect(find(lastTree(), (n) => n.props?.testID === "n").children).toEqual(["2"]);
  });

  test("a redraw of the whole app sends only the parts whose values changed", async () => {
    start(`import { useState } from "react";
import { View, Text, Pressable } from "react-native";
export default () => {
  const [day, setDay] = useState(1);
  return (
    <View>
      {[1, 2, 3, 4, 5, 6].map((d) => (
        <Pressable key={d} testID={"d" + d} onPress={() => setDay(d)} style={{ padding: 4, backgroundColor: d === day ? "#00f" : "#fff" }}>
          <Text style={{ color: "#000" }}>{d}</Text>
        </Pressable>
      ))}
    </View>
  );
};`);
    await wait();
    send({ type: "event", h: `${find(lastTree(), (n) => n.props?.testID === "d4").id}:onPress`, args: [] });
    await wait();
    const patch = trees()[trees().length - 1];
    // The box, and the two days whose color changed. Not the other four, not the texts.
    expect(count(patch.tree)).toBe(3);
    expect(find(lastTree(), (n) => n.props?.testID === "d4").props.style.backgroundColor).toBe("#00f");
    expect(find(lastTree(), (n) => n.props?.testID === "d1").props.style.backgroundColor).toBe("#fff");
    // A day that was not sent again calls its newest handler.
    send({ type: "event", h: `${find(lastTree(), (n) => n.props?.testID === "d6").id}:onPress`, args: [] });
    await wait();
    expect(find(lastTree(), (n) => n.props?.testID === "d6").props.style.backgroundColor).toBe("#00f");
    expect(find(lastTree(), (n) => n.props?.testID === "d4").props.style.backgroundColor).toBe("#fff");
  });

  test("the app keeps the same objects for what did not change, and can ask for everything", async () => {
    start(app);
    await wait();
    const known = new Map();
    const copy = (m) => JSON.parse(JSON.stringify(m.tree));
    const sent = trees().length;
    let first;
    for (const m of trees()) first = applyTree(known, copy(m), m.patch);
    send({ type: "event", h: `${find(first, (n) => n.props?.testID === "add").id}:onPress`, args: [] });
    await wait();
    const second = applyTree(known, copy(trees()[sent]), true);
    const part = (tree, id) => find(tree, (n) => n.props?.testID === id);
    expect(part(second, "still")).toBe(part(first, "still"));
    expect(part(second, "add")).not.toBe(part(first, "add"));
    expect(part(second, "root")).not.toBe(part(first, "root"));
    // A copy that lost a part gets nothing, until the whole tree comes again.
    expect(applyTree(new Map(), copy(trees()[sent]), true)).toBeNull();
    send({ type: "resync" });
    await wait();
    const again = trees()[trees().length - 1];
    expect(again.patch).toBe(false);
    expect(count(again.tree)).toBe(7);
    expect(part(applyTree(new Map(), copy(again), false), "n").children).toEqual(["1"]);
  });
});

describe("richer parts", () => {
  test("Stack screens: push shows the next screen with a back button, back returns", async () => {
    start(`import { Text, Pressable } from "react-native";
import { Stack, useNav } from "salaryapp";
function Home() {
  const nav = useNav();
  return <Pressable testID="go" onPress={() => nav.push("item", { id: 7 })}><Text>home</Text></Pressable>;
}
function Item({ params }) { return <Text testID="item">item {params.id}</Text>; }
export default () => <Stack screens={{ home: Home, item: Item }} options={{ home: { title: "Main" }, item: { title: "Detail" } }} />;`, { rtl: true });
    await wait();
    let tree = lastTree();
    expect(find(tree, (n) => n.type === "Text" && n.children?.[0] === "Main")).toBeTruthy();
    expect(find(tree, (n) => n.type === "Icon")).toBeNull();
    send({ type: "event", h: `${find(tree, (n) => n.props?.testID === "go").id}:onPress`, args: [] });
    await wait();
    tree = lastTree();
    expect(find(tree, (n) => n.props?.testID === "item").children).toEqual(["item ", "7"]);
    expect(find(tree, (n) => n.type === "Icon").props.name).toBe("chevron-forward");
    // The first screen stays alive under the new one, which can be swiped back.
    const roles = () => lastTree()[0].children.map((n) => [n.type, n.props.role, !!n.props.swipe]);
    expect(lastTree()[0].type).toBe("StackHost");
    expect(roles()).toEqual([["StackScreen", "under", false], ["StackScreen", "top", true]]);
    expect(find(tree, (n) => n.props?.testID === "go")).toBeTruthy();
    const back = find(tree, (n) => n.type === "Pressable" && find(n.children, (c) => c.type === "Icon"));
    send({ type: "event", h: `${back.id}:onPress`, args: [] });
    await wait();
    expect(find(lastTree(), (n) => n.props?.testID === "go")).toBeTruthy();
    expect(roles()).toEqual([["StackScreen", "top", false]]);
  });

  test("Stack: a screen keeps what it held while another is open, and a swipe goes back", async () => {
    start(`import { useState } from "react";
import { Text, Pressable } from "react-native";
import { Stack, useNav } from "salaryapp";
function Home() {
  const nav = useNav();
  const [n, setN] = useState(0);
  return <>
    <Pressable testID="add" onPress={() => setN(n + 1)}><Text testID="n">{n}</Text></Pressable>
    <Pressable testID="go" onPress={() => nav.push("item")}><Text>go</Text></Pressable>
  </>;
}
function Item() { return <Text testID="item">item</Text>; }
export default () => <Stack screens={{ home: Home, item: Item }} />;`);
    await wait();
    const press = async (id) => {
      send({ type: "event", h: `${find(lastTree(), (n) => n.props?.testID === id).id}:onPress`, args: [] });
      await wait();
    };
    await press("add");
    await press("add");
    await press("go");
    await press("go");
    expect(lastTree()[0].children.map((n) => n.props.role)).toEqual(["hidden", "under", "top"]);
    // The swipe is finished on the phone's side, which then says "back".
    const top = lastTree()[0].children[2];
    expect(top.events).toContain("onBack");
    send({ type: "event", h: `${top.id}:onBack`, args: [] });
    await wait();
    send({ type: "event", h: `${lastTree()[0].children[1].id}:onBack`, args: [] });
    await wait();
    expect(lastTree()[0].children.length).toBe(1);
    expect(find(lastTree(), (n) => n.props?.testID === "n").children).toEqual(["2"]);
  });

  test("DrawPad, TouchArea and Follow reach the phone, and send back plain values", async () => {
    start(`import { useState } from "react";
import { Text } from "react-native";
import { DrawPad, TouchArea, Follow } from "salaryapp";
export default () => {
  const [strokes, setStrokes] = useState([]);
  const [x, setX] = useState(0);
  return <>
    <DrawPad strokes={strokes} color="#f00" width={5} onStroke={(s) => setStrokes([...strokes, s])} />
    <TouchArea startX={10} onMove={(p) => setX(p.x)}><Follow axis="x" offsetX={-4}><Text testID="x">{x}</Text></Follow></TouchArea>
  </>;
};`);
    await wait();
    const pad = find(lastTree(), (n) => n.type === "DrawPad");
    expect(pad.props).toMatchObject({ strokes: [], color: "#f00", width: 5 });
    send({ type: "event", h: `${pad.id}:onStroke`, args: [{ c: "#f00", w: 5, p: [[1, 2], [3, 4]] }] });
    await wait();
    expect(find(lastTree(), (n) => n.type === "DrawPad").props.strokes).toEqual([{ c: "#f00", w: 5, p: [[1, 2], [3, 4]] }]);
    const area = find(lastTree(), (n) => n.type === "TouchArea");
    expect(find(area.children, (n) => n.type === "Follow").props).toMatchObject({ axis: "x", offsetX: -4 });
    send({ type: "event", h: `${area.id}:onMove`, args: [{ x: 120, y: 8 }] });
    await wait();
    expect(find(lastTree(), (n) => n.props?.testID === "x").children).toEqual(["120"]);
  });

  test("FlatList draws every row, with separators and an empty message", async () => {
    start(`import { FlatList, Text, View } from "react-native";
export default () => (
  <View>
    <FlatList testID="a" data={[{ id: "x", t: "one" }, { id: "y", t: "two" }]} renderItem={({ item }) => <Text>{item.t}</Text>}
      ItemSeparatorComponent={() => <View testID="sep" />} />
    <FlatList testID="b" data={[]} renderItem={() => null} ListEmptyComponent={<Text>empty</Text>} />
  </View>
);`);
    await wait();
    const tree = lastTree();
    const a = find(tree, (n) => n.props?.testID === "a");
    expect(a.type).toBe("ScrollView");
    expect(a.children.map((c) => c.children?.[0] ?? c.props?.testID)).toEqual(["one", "sep", "two"]);
    expect(find(tree, (n) => n.props?.testID === "b").children[0].children).toEqual(["empty"]);
  });

  test("charts, icons, gradients, SVG and modals come through as parts", async () => {
    start(`import { View, Text, Modal, Pressable } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { BarChart, LineChart, ProgressRing, Icon } from "salaryapp";
export default () => (
  <LinearGradient colors={["#000", "#333"]}>
    <Ionicons name="cash" size={20} color="#fff" />
    <Icon name="star" />
    <Svg width={10} height={10}><Circle cx={5} cy={5} r={4} fill="red" /></Svg>
    <BarChart data={[{ label: "א", value: 3 }, { label: "ב", value: 6 }]} />
    <LineChart data={[{ label: "1", value: 1 }, { label: "2", value: 4 }]} />
    <ProgressRing value={0.5}><Text>50%</Text></ProgressRing>
    <Modal visible transparent><Text>pop</Text></Modal>
    <Pressable style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}><Text>p</Text></Pressable>
  </LinearGradient>
);`);
    await wait();
    expect(out.filter((m) => m.type === "error")).toEqual([]);
    const tree = lastTree();
    expect(tree[0]).toMatchObject({ type: "LinearGradient", props: { colors: ["#000", "#333"] } });
    expect(find(tree, (n) => n.type === "Icon").props).toMatchObject({ name: "cash", size: 20 });
    expect(find(tree, (n) => n.type === "Circle").props.fill).toBe("red");
    const rects = [];
    find(tree, (n) => { if (n.type === "Rect") rects.push(n); return false; });
    expect(rects).toHaveLength(2);
    expect(rects[1].props.height).toBeGreaterThan(rects[0].props.height);
    expect(find(tree, (n) => n.type === "Polyline")).toBeTruthy();
    expect(find(tree, (n) => n.type === "SvgText" && n.children?.[0] === "ב")).toBeTruthy();
    expect(find(tree, (n) => n.type === "Modal").props).toMatchObject({ visible: true, transparent: true });
    expect(find(tree, (n) => n.type === "Pressable").props.style).toEqual({ opacity: 1 });
  });

  test("touches reach the app with where the finger is", async () => {
    start(`import { useState } from "react";
import { View, Text } from "react-native";
export default function App() {
  const [x, setX] = useState(0);
  return <View testID="pad" onTouchMove={(e) => setX(e.nativeEvent.pageX + e.locationX)}><Text>{x}</Text></View>;
}`);
    await wait();
    const pad = find(lastTree(), (n) => n.props?.testID === "pad");
    send({ type: "event", h: `${pad.id}:onTouchMove`, args: [{ pageX: 120, locationX: 3, locationY: 0, pageY: 0 }] });
    await wait();
    expect(find(lastTree(), (n) => n.type === "Text").children).toEqual(["123"]);
  });

  test("an app's SQLite database: queries, redraws on change, and is saved", async () => {
    const code = `import { Text, Pressable } from "react-native";
import { db, useQuery } from "salaryapp";
db.exec("CREATE TABLE IF NOT EXISTS tips (id INTEGER PRIMARY KEY, amount REAL)");
export default function App() {
  const rows = useQuery("SELECT COUNT(*) AS n, SUM(amount) AS total FROM tips");
  return <Pressable testID="add" onPress={() => db.run("INSERT INTO tips (amount) VALUES (?)", [25])}><Text>{rows[0].n}:{rows[0].total}</Text></Pressable>;
}`;
    start(code, { wantsDb: true, db: null });
    await wait(400);
    expect(out.filter((m) => m.type === "error")).toEqual([]);
    expect(find(lastTree(), (n) => n.type === "Text").children).toEqual(["0", ":"]);
    send({ type: "event", h: `${find(lastTree(), (n) => n.props?.testID === "add").id}:onPress`, args: [] });
    await wait(500);
    expect(find(lastTree(), (n) => n.type === "Text").children).toEqual(["1", ":", "25"]);
    const saved = [...out].reverse().find((m) => m.type === "db");
    expect(saved.data.length).toBeGreaterThan(100);
    // Opened again from the saved bytes, the row is still there.
    globalThis.onmessage({ data: { type: "stop" } });
    start(code, { wantsDb: true, db: saved.data });
    await wait(400);
    expect(find(lastTree(), (n) => n.type === "Text").children).toEqual(["1", ":", "25"]);
  });
});

describe("npm packages", () => {
  const pkgs = {
    "greet-kit": {
      version: "1.0.0",
      main: "dist/index.mjs",
      user: true,
      deps: ["tiny-helper"],
      files: {
        "package.json": JSON.stringify({ name: "greet-kit", exports: { ".": { import: "./dist/index.mjs" }, "./badge": "./dist/badge.js" } }),
        "dist/index.mjs": 'import { shout } from "tiny-helper";\nimport data from "./data.json";\nexport const greet = (n) => shout(data.hello + " " + n);\nexport default greet;',
        "dist/data.json": JSON.stringify({ hello: "shalom" }),
        "dist/badge.js": 'import { Text } from "react-native";\nexport function Badge({ label }) { return <Text testID="badge">{"[" + label + "]" + process.env.NODE_ENV}</Text>; }',
      },
    },
    "tiny-helper": {
      version: "2.1.0",
      main: "index.js",
      user: false,
      deps: [],
      files: {
        "package.json": JSON.stringify({ name: "tiny-helper", main: "index.js" }),
        "index.js": 'var jsx = require("react/jsx-runtime");\nexports.shout = function (s) { return require("./lib/up").up(s) + "!"; };\nexports.el = function () { return jsx.jsx("Text", { children: "x" }); };',
        "lib/up.js": "module.exports.up = function (s) { return s.toUpperCase(); };",
      },
    },
  };
  test("an installed package is compiled and found by import, with its files and dependencies", async () => {
    start(`import greet from "greet-kit";
import { Badge } from "greet-kit/badge";
import { el } from "tiny-helper";
import { Text, View } from "react-native";
export default function App() { return <View><Text testID="g">{greet("ron")}</Text><Badge label="ok" />{el()}</View>; }`, { packages: pkgs });
    await wait();
    const tree = lastTree();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    expect(find(tree, (n) => n.props?.testID === "g").children).toEqual(["SHALOM RON!"]);
    expect(find(tree, (n) => n.props?.testID === "badge").children).toEqual(["[ok]production"]);
  });
  test("a package that isn't installed says how to add it", async () => {
    start(`import confetti from "canvas-confetti";\nexport default function App() { confetti(); return null; }`, { packages: {} });
    await wait();
    expect(out.find((m) => m.type === "error").error).toMatch(/canvas-confetti.*חבילות/);
  });
});

describe("native packages of this build", () => {
  const native = {
    "fake-maps": { version: "1.2.3", functions: ["ping"], components: ["default", "Marker"], values: { MAX: 5 }, objects: { Sensors: { functions: ["read"], values: { hz: 60 } } } },
    gone: { version: "1.0.0", error: "gone failed to load", functions: [], components: [], values: {}, objects: {} },
  };
  test("components are drawn by the app, functions ask the app", async () => {
    start(`import MapView, { Marker, MAX, Sensors, ping } from "fake-maps";
import { Text } from "react-native";
export default function App() {
  return <MapView style={{ flex: 1 }} onRegionChange={() => {}}><Marker coordinate={{ latitude: 32, longitude: 34 }} /><Text testID="v">{MAX + Sensors.hz}</Text></MapView>;
}
ping(1, "a"); Sensors.read();`, { native });
    await wait();
    const tree = lastTree();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    expect(tree[0].type).toBe("Native:fake-maps:default");
    expect(tree[0].events).toContain("onRegionChange");
    expect(find(tree, (n) => n.type === "Native:fake-maps:Marker").props.coordinate).toEqual({ latitude: 32, longitude: 34 });
    expect(find(tree, (n) => n.props?.testID === "v").children).toEqual(["65"]);
    const reqs = out.filter((m) => m.type === "request" && m.kind === "native").map((m) => m.args);
    expect(reqs).toEqual([{ pkg: "fake-maps", path: "ping", args: [1, "a"] }, { pkg: "fake-maps", path: "Sensors.read", args: [] }]);
  });
  test("objc / java: the phone's classes by name, with handles", async () => {
    start(
      `import { useEffect, useState } from "react";
import { Text } from "react-native";
import { objc } from "salaryapp";
export default function App() {
  const [v, setV] = useState("…");
  useEffect(() => {
    (async () => {
      const dev = await objc.UIDevice.currentDevice();
      await dev.setBatteryMonitoringEnabled(true);
      const level = await dev.batteryLevel();
      const torch = await objc.AVCaptureDevice.defaultDeviceWithMediaType_("vide");
      await torch.setTorchModeOnWithLevel_error_(0.5, null);
      const g = await objc.UIImpactFeedbackGenerator.new("initWithStyle", 2);
      await g.impactOccurred();
      setV(dev.className + " " + level + " " + g.className + " " + String(objc.then) + " " + String(dev.then));
    })().catch((e) => setV("error " + e.message));
  }, []);
  return <Text testID="v">{v}</Text>;
}`,
      { os: "ios" },
    );
    const answers = [
      { __ref: "o1", class: "UIDevice", description: "<UIDevice>" },
      null,
      0.75,
      { __ref: "o2", class: "AVCaptureDevice", description: "Back Camera" },
      true,
      { __ref: "o3", class: "UIImpactFeedbackGenerator", description: "" },
      null,
    ];
    for (const a of answers) {
      await wait(20);
      const req = [...out].reverse().find((m) => m.type === "request" && m.kind === "runtime" && !m.answered);
      req.answered = true;
      send({ type: "response", rid: req.rid, ok: true, value: a });
    }
    await wait();
    const reqs = out.filter((m) => m.type === "request" && m.kind === "runtime").map((m) => m.args);
    expect(reqs).toEqual([
      { lang: "objc", op: "call", target: { class: "UIDevice" }, name: "currentDevice", args: [] },
      { lang: "objc", op: "call", target: { ref: "o1" }, name: "setBatteryMonitoringEnabled:", args: [true] },
      { lang: "objc", op: "call", target: { ref: "o1" }, name: "batteryLevel", args: [] },
      { lang: "objc", op: "call", target: { class: "AVCaptureDevice" }, name: "defaultDeviceWithMediaType:", args: ["vide"] },
      { lang: "objc", op: "call", target: { ref: "o2" }, name: "setTorchModeOnWithLevel:error:", args: [0.5, null] },
      { lang: "objc", op: "new", class: "UIImpactFeedbackGenerator", init: "initWithStyle:", args: [2] },
      { lang: "objc", op: "call", target: { ref: "o3" }, name: "impactOccurred", args: [] },
    ]);
    expect(find(lastTree(), (n) => n.props?.testID === "v").children).toEqual(["UIDevice 0.75 UIImpactFeedbackGenerator undefined undefined"]);
  });
  test("swift: any function by name, with what goes in and out", async () => {
    start(
      `import { useEffect, useState } from "react";
import { Text } from "react-native";
import { swift } from "salaryapp";
export default function App() {
  const [v, setV] = useState("…");
  useEffect(() => {
    (async () => {
      const found = await swift.find("SHA256", { framework: "CryptoKit" });
      const up = await swift.fn("$sSS10uppercasedSSyF", { args: ["shalom"], returns: "String" });
      const url = await swift.fn("$sFake", { args: [swift.int(7), 2.5, swift.value("[String]", ["a"]), swift.meta("Int"), swift.witness("Int", "Hashable")], self: swift.meta("Foo.Bar"), returns: { type: "Foundation.URL", pass: "indirect" } });
      const n = await swift.fn("$sFake2", { args: [url], returns: "Int" });
      setV(found.length + " " + up + " " + url.className + " " + n);
    })().catch((e) => setV("error " + e.message));
  }, []);
  return <Text testID="v">{v}</Text>;
}`,
      { os: "ios" },
    );
    const answers = [[{ symbol: "$sX", name: "CryptoKit.SHA256.init() -> CryptoKit.SHA256" }], "SHALOM", { __ref: "o9", class: "NSURL", description: "x" }, 4];
    for (const a of answers) {
      await wait(20);
      const req = [...out].reverse().find((m) => m.type === "request" && m.kind === "runtime" && !m.answered);
      req.answered = true;
      send({ type: "response", rid: req.rid, ok: true, value: a });
    }
    await wait();
    // Cleaned the way the app does before the phone gets it (native/runtime.js).
    const { cleanSwiftArg, cleanSwiftReturn } = require("../native/swiftNames.js");
    const fail = (x) => "bad " + x;
    const clean = (a) =>
      a.op !== "swiftCall" ? a : { op: a.op, symbol: a.symbol, args: a.args.map((x) => cleanSwiftArg(x, fail)), returns: cleanSwiftReturn(a.returns, fail), ...(a.self ? { self: cleanSwiftArg(a.self, fail) } : {}) };
    const reqs = out.filter((m) => m.type === "request" && m.kind === "runtime").map((m) => clean(m.args));
    expect(reqs).toEqual([
      { lang: "objc", op: "swiftFind", query: "SHA256", image: "CryptoKit", limit: 60 },
      { op: "swiftCall", symbol: "$sSS10uppercasedSSyF", args: [{ k: "string", v: "shalom" }], returns: { k: "string" } },
      {
        op: "swiftCall",
        symbol: "$sFake",
        args: [{ k: "int", v: 7 }, { k: "double", v: 2.5 }, { k: "value", type: ["SaySSG"], v: ["a"] }, { k: "type", type: ["Si"] }, { k: "witness", type: ["Si"], protocol: ["$sSHMp"] }],
        self: { k: "type", type: ["3Foo3BarV", "3Foo3BarC", "3Foo3BarO"] },
        returns: { k: "value", type: ["10Foundation3URLV", "10Foundation3URLC", "10Foundation3URLO"], pass: "indirect" },
      },
      { op: "swiftCall", symbol: "$sFake2", args: [{ k: "object", v: { __ref: "o9" } }], returns: { k: "int" } },
    ]);
    expect(find(lastTree(), (n) => n.props?.testID === "v").children).toEqual(["1 SHALOM NSURL 4"]);
  });
  test("swift: an async function answers later, and auto sends plain values", async () => {
    start(
      `import { useEffect, useState } from "react";
import { Text } from "react-native";
import { swift } from "salaryapp";
export default function App() {
  const [v, setV] = useState("…");
  useEffect(() => {
    (async () => {
      const a = await swift.fn("$sSlow", { args: [1], returns: "Int" });
      const b = await swift.auto("$sFast", { self: "shalom" });
      const c = await swift.fn("$sBad", {}).catch((e) => e.message);
      setV(a + " " + b + " " + c);
    })().catch((e) => setV("error " + e.message));
  }, []);
  return <Text testID="v">{v}</Text>;
}`,
      { os: "ios" },
    );
    const next = async () => {
      await wait(20);
      const req = [...out].reverse().find((m) => m.type === "request" && m.kind === "runtime" && !m.answered);
      req.answered = true;
      return req;
    };
    // An async function: the request says "pending", and the answer arrives as an event.
    let req = await next();
    expect(req.args).toMatchObject({ lang: "objc", op: "swiftCall", symbol: "$sSlow", args: [1], returns: "Int" });
    expect(req.args.callback).toMatch(/^cb_/);
    send({ type: "response", rid: req.rid, ok: true, value: { __swiftPending: true } });
    await wait(20);
    send({ type: "nativeEvent", id: req.args.callback, args: [{ ok: true, value: 42 }] });
    // A plain one answers right away.
    req = await next();
    expect(req.args).toMatchObject({ op: "swiftAuto", symbol: "$sFast", args: [], self: "shalom" });
    send({ type: "response", rid: req.rid, ok: true, value: "SHALOM" });
    // An async one that throws.
    req = await next();
    send({ type: "response", rid: req.rid, ok: true, value: { __swiftPending: true } });
    await wait(20);
    send({ type: "nativeEvent", id: req.args.callback, args: [{ ok: false, error: "Swift threw: Oops" }] });
    await wait();
    expect(find(lastTree(), (n) => n.props?.testID === "v").children).toEqual(["42 SHALOM Swift threw: Oops"]);
  });
  test("kotlin: functions by name, and a suspend function", async () => {
    start(
      `import { useEffect, useState } from "react";
import { Text } from "react-native";
import { kotlin } from "salaryapp";
export default function App() {
  const [v, setV] = useState("…");
  useEffect(() => {
    (async () => {
      const found = await kotlin.find("repeat", { package: "kotlin.text" });
      const r = await kotlin.fn("kotlin.text.StringsKt", "repeat", "ab", 3);
      const s = await kotlin.suspend("kotlinx.coroutines.DelayKt", "delay", 300);
      setV(found.length + " " + r + " " + s);
    })().catch((e) => setV("error " + e.message));
  }, []);
  return <Text testID="v">{v}</Text>;
}`,
      { os: "android" },
    );
    const answers = [
      [{ class: "kotlin.text.StringsKt", name: "repeat" }],
      "ababab",
      { __ref: "o1", class: "kotlin.coroutines.EmptyCoroutineContext" },
      { __ref: "o2", class: "$Proxy1" },
      { __ref: "o3", class: "kotlin.coroutines.intrinsics.CoroutineSingletons", description: "COROUTINE_SUSPENDED" },
    ];
    for (const a of answers) {
      await wait(20);
      const req = [...out].reverse().find((m) => m.type === "request" && m.kind === "runtime" && !m.answered);
      req.answered = true;
      send({ type: "response", rid: req.rid, ok: true, value: a });
    }
    await wait(20);
    const reqs = out.filter((m) => m.type === "request" && m.kind === "runtime").map((m) => m.args);
    expect(reqs[0]).toEqual({ lang: "java", op: "find", query: "repeat", package: "kotlin.text", limit: 60 });
    expect(reqs[1]).toEqual({ lang: "java", op: "call", target: { class: "kotlin.text.StringsKt" }, name: "repeat", args: ["ab", 3] });
    expect(reqs[3]).toMatchObject({ op: "proxy", interfaces: ["kotlin.coroutines.Continuation"], returns: { getContext: { __ref: "o1" } } });
    expect(reqs[4]).toEqual({ lang: "java", op: "call", target: { class: "kotlinx.coroutines.DelayKt" }, name: "delay", args: [300, { __ref: "o2" }] });
    // Suspended: the answer comes through the Continuation.
    send({ type: "nativeEvent", id: reqs[3].callback, name: "resumeWith", args: ["done"] });
    await wait();
    expect(find(lastTree(), (n) => n.props?.testID === "v").children).toEqual(["1 ababab done"]);
  });
  test("the phone's back goes one screen back inside the app first", async () => {
    start(
      `import { Text, Pressable } from "react-native";
import { Stack } from "salaryapp";
const Home = ({ nav }) => <Pressable testID="go" onPress={() => nav.push("Detail")}><Text testID="v">home</Text></Pressable>;
const Detail = () => <Text testID="v">detail</Text>;
export default function App() { return <Stack screens={{ Home, Detail }} header={false} />; }`,
    );
    await wait();
    const text = () => find([find(lastTree(), (n) => n.props?.role === "top")], (n) => n.props?.testID === "v").children;
    const back = async (id) => {
      send({ type: "navBack", id });
      await wait();
      return out.find((m) => m.type === "navBack" && m.id === id);
    };
    // On the first screen there is nowhere to go back to: the app is left.
    expect(await back(1)).toMatchObject({ handled: false });
    const go = find(lastTree(), (n) => n.props?.testID === "go");
    send({ type: "event", h: `${go.id}:onPress`, args: [] });
    await wait();
    expect(text()).toEqual(["detail"]);
    expect(await back(2)).toMatchObject({ handled: true });
    expect(text()).toEqual(["home"]);
    expect(await back(3)).toMatchObject({ handled: false });
  });
  test("java: handles go back as refs, and the context", async () => {
    start(
      `import { java } from "salaryapp";
export default function App() { return null; }
(async () => {
  const ctx = await java.context();
  const cm = await ctx.getSystemService("camera");
  await cm.setTorchMode("0", true);
  await java.cls("android.os.Build").get("MODEL");
  await java.cls("java.util.ArrayList").new();
  await cm.call("equals", ctx);
})();`,
      { os: "android" },
    );
    const answers = [{ __ref: "o1", class: "android.app.Application" }, { __ref: "o2", class: "android.hardware.camera2.CameraManager" }, null, "Pixel", { __ref: "o3", class: "java.util.ArrayList" }, false];
    for (const a of answers) {
      await wait(20);
      const req = [...out].reverse().find((m) => m.type === "request" && m.kind === "runtime" && !m.answered);
      req.answered = true;
      send({ type: "response", rid: req.rid, ok: true, value: a });
    }
    await wait();
    const reqs = out.filter((m) => m.type === "request" && m.kind === "runtime").map((m) => m.args);
    expect(reqs).toEqual([
      { lang: "java", op: "context" },
      { lang: "java", op: "call", target: { ref: "o1" }, name: "getSystemService", args: ["camera"] },
      { lang: "java", op: "call", target: { ref: "o2" }, name: "setTorchMode", args: ["0", true] },
      { lang: "java", op: "get", target: { class: "android.os.Build" }, key: "MODEL" },
      { lang: "java", op: "new", class: "java.util.ArrayList", args: [] },
      { lang: "java", op: "call", target: { ref: "o2" }, name: "equals", args: [{ __ref: "o1" }] },
    ]);
  });
  test("callbacks: blocks, delegates and listeners get the phone's calls", async () => {
    start(
      `import { useEffect, useState } from "react";
import { Text } from "react-native";
import { objc, java, NativeView } from "salaryapp";
export default function App() {
  const [log, setLog] = useState([]);
  const [map, setMap] = useState(null);
  const add = (x) => setLog((l) => [...l, x]);
  useEffect(() => {
    (async () => {
      const done = await objc.block("B@", (ok, err) => add("block " + ok + " " + (err === null)));
      const del = await objc.delegate(["CLLocationManagerDelegate"], {
        locationManager_didUpdateLocations_(mgr, locs) { add("locs " + mgr.className + " " + locs.length); },
        locationManagerDidChangeAuthorization(mgr) { add("auth"); },
      }, { returns: { x: 1 } });
      add("made " + done.className + " " + del.className);
      setMap(del);
    })().catch((e) => add("error " + e.message));
  }, []);
  return <><Text testID="log">{log.join("|")}</Text>{map ? <NativeView object={map} style={{ height: 200 }} /> : null}</>;
}`,
      { os: "ios" },
    );
    const answer = async (value) => {
      await wait(20);
      const req = [...out].reverse().find((m) => m.type === "request" && m.kind === "runtime" && !m.answered);
      req.answered = true;
      send({ type: "response", rid: req.rid, ok: true, value });
      return req.args;
    };
    const b = await answer({ __ref: "o1", class: "NSBlock" });
    expect(b).toEqual({ lang: "objc", op: "block", callback: expect.stringMatching(/^cb_/), shape: "B@" });
    const d = await answer({ __ref: "o2", class: "SADelegate" });
    expect(d).toMatchObject({
      lang: "objc",
      op: "delegate",
      protocols: ["CLLocationManagerDelegate"],
      selectors: ["locationManager:didUpdateLocations:", "locationManagerDidChangeAuthorization"],
      returns: { x: 1 },
    });
    await wait();
    send({ type: "nativeEvent", id: b.callback, args: [true, null] });
    send({ type: "nativeEvent", id: d.callback, name: "locationManager:didUpdateLocations:", args: [{ __ref: "o3", class: "CLLocationManager" }, [{ __ref: "o4", class: "CLLocation" }]] });
    send({ type: "nativeEvent", id: d.callback, name: "locationManagerDidChangeAuthorization", args: [{ __ref: "o3", class: "CLLocationManager" }] });
    send({ type: "nativeEvent", id: "cb_unknown", args: [] });
    await wait();
    expect(find(lastTree(), (n) => n.props?.testID === "log").children).toEqual(["made NSBlock SADelegate|block true true|locs CLLocationManager 1|auth"]);
    expect(find(lastTree(), (n) => n.type === "NativeObjectView").props).toEqual({ refId: "o2", style: { height: 200 } });
  });
  test("java.proxy: a listener's methods get the calls", async () => {
    start(
      `import { java } from "salaryapp";
export default function App() { return null; }
(async () => {
  const l = await java.proxy("android.hardware.SensorEventListener", { onSensorChanged(e) { api.alert("got " + e.className); } });
})();
import { api } from "salaryapp";`,
      { os: "android" },
    );
    await wait(20);
    const req = out.find((m) => m.type === "request" && m.kind === "runtime");
    expect(req.args).toEqual({ lang: "java", op: "proxy", callback: expect.stringMatching(/^cb_/), interfaces: ["android.hardware.SensorEventListener"], returns: null });
    send({ type: "response", rid: req.rid, ok: true, value: { __ref: "o1", class: "$Proxy1" } });
    await wait();
    out = [];
    send({ type: "nativeEvent", id: req.args.callback, name: "onSensorChanged", args: [{ __ref: "o2", class: "android.hardware.SensorEvent" }] });
    await wait();
    expect(JSON.stringify(out)).toContain("got android.hardware.SensorEvent");
  });
  test("SwiftUI through Expo UI: views, modifiers and their events", async () => {
    const ui = { version: "58.2", functions: [], components: ["Host", "VStack", "Text", "Toggle"], values: {}, objects: {} };
    start(
      `import { useState } from "react";
import { Host, VStack, Text, Toggle } from "@expo/ui/swift-ui";
import { padding, font, onTapGesture } from "@expo/ui/swift-ui/modifiers";
import { api } from "salaryapp";
export default function App() {
  const [on, setOn] = useState(false);
  return (
    <Host matchContents>
      <VStack spacing={8} modifiers={[padding({ all: 16 })]}>
        <Text modifiers={[font({ size: 22, weight: "bold" }), onTapGesture(() => api.alert("tapped"))]}>Hello</Text>
        <Toggle isOn={on} onIsOnChange={setOn} label={on ? "on" : "off"} />
      </VStack>
    </Host>
  );
}`,
      { native: { "@expo/ui/swift-ui": ui } },
    );
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    const tree = lastTree();
    expect(tree[0].type).toBe("Native:@expo/ui/swift-ui:Host");
    const stack = find(tree, (n) => n.type === "Native:@expo/ui/swift-ui:VStack");
    expect(stack.props.modifiers).toEqual([{ $type: "padding", all: 16 }]);
    const text = find(tree, (n) => n.type === "Native:@expo/ui/swift-ui:Text");
    expect(text.children).toEqual(["Hello"]);
    expect(text.props.modifiers).toEqual([{ $type: "font", size: 22, weight: "bold" }, { $type: "onTapGesture" }]);
    expect(text.events).toEqual(["modifiers.1"]);
    out = [];
    send({ type: "event", h: `${text.id}:modifiers.1`, args: [{}] });
    await wait();
    expect(JSON.stringify(out)).toContain("tapped");
    const toggle = find(tree, (n) => n.type === "Native:@expo/ui/swift-ui:Toggle");
    send({ type: "event", h: `${toggle.id}:onIsOnChange`, args: [true] });
    await wait();
    expect(find(lastTree(), (n) => n.type === "Native:@expo/ui/swift-ui:Toggle").props.label).toBe("on");
  });
  test("swift: CryptoKit and Apple Intelligence are asked through the app", async () => {
    start(`import { swift } from "salaryapp";
export default function App() { return null; }
swift.crypto.sha256("hi"); swift.crypto.seal({ base64: "AQI=" }); swift.crypto.open("c2VhbGVk", "a2V5"); swift.ai.respond("Say hi", "Be short");`);
    await wait();
    const reqs = out.filter((m) => m.type === "request" && m.kind === "swift").map((m) => m.args);
    expect(reqs).toEqual([
      { name: "crypto.sha256", args: { data: "hi" } },
      { name: "crypto.seal", args: { data: { base64: "AQI=" }, key: null } },
      { name: "crypto.open", args: { sealed: { base64: "c2VhbGVk" }, key: { base64: "a2V5" } } },
      { name: "ai.respond", args: { prompt: "Say hi", instructions: "Be short" } },
    ]);
  });
  test("sheets, date pickers, swipe rows and the new requests", async () => {
    start(`import { useState } from "react";
import { Text } from "react-native";
import { api, BottomSheet, DatePicker, SwipeRow } from "salaryapp";
export default function App() {
  const [day, setDay] = useState("2026-12-19");
  const [open, setOpen] = useState(true);
  return (
    <>
      <SwipeRow actions={[{ key: "del", label: "מחיקה", icon: "trash" }]} onAction={(k) => api.alert("action " + k)}><Text>row</Text></SwipeRow>
      <BottomSheet visible={open} onClose={() => setOpen(false)}>
        <DatePicker value={day} mode="date" onChange={(v) => setDay(v.date)} />
        <Text testID="day">{day}</Text>
      </BottomSheet>
    </>
  );
}
api.reminders.add({ id: "daily", title: "t", repeat: "daily", hour: 8 }); api.sound.tone(440, 100); api.scanCode();
api.files.write("a.txt", "hi"); api.apps.open("Two", { x: 1 }); api.salary.month(2026, 12);`);
    await wait();
    expect(out.find((m) => m.type === "error")).toBeUndefined();
    const tree = lastTree();
    const row = find(tree, (n) => n.type === "SwipeRow");
    expect(row.props.actions).toEqual([{ key: "del", label: "מחיקה", icon: "trash" }]);
    const sheet = find(tree, (n) => n.type === "BottomSheet");
    expect(sheet.props.visible).toBe(true);
    const picker = find(tree, (n) => n.type === "DatePicker");
    expect(picker.props).toEqual({ value: "2026-12-19", mode: "date" });
    const reqs = out.filter((m) => m.type === "request").map((m) => [m.kind, m.args]);
    expect(reqs).toEqual([
      ["remind", { id: "daily", title: "t", repeat: "daily", hour: 8, op: "add" }],
      ["sound", { op: "tone", frequency: 440, ms: 100, volume: 0.5 }],
      ["scanCode", { types: ["qr"] }],
      ["files", { op: "write", name: "a.txt", text: "hi" }],
      ["apps", { op: "open", app: "Two", params: { x: 1 } }],
      ["salary", { op: "month", year: 2026, month: 12 }],
    ]);
    out = [];
    send({ type: "event", h: `${picker.id}:onChange`, args: [{ date: "2026-12-25", time: "00:00" }] });
    send({ type: "event", h: `${row.id}:onAction`, args: ["del"] });
    send({ type: "event", h: `${sheet.id}:onClose`, args: [] });
    await wait();
    expect(JSON.stringify(out)).toContain("action del");
    const after = lastTree();
    expect(find(after, (n) => n.props?.testID === "day").children).toEqual(["2026-12-25"]);
    expect(find(after, (n) => n.type === "BottomSheet").props.visible).toBe(false);
  });
  test("compiled plugins are asked through the app", async () => {
    start(`import { api } from "salaryapp";\nexport default function App() { return null; }\napi.plugin("device-info", { method: "battery" });`);
    await wait();
    expect(out.find((m) => m.type === "request" && m.kind === "plugin").args).toEqual({ name: "device-info", input: { method: "battery" } });
  });
});

