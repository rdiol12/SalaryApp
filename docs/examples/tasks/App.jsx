// Written with web tags (div, h1, p, span, button, input), plus icons and animations.
import { useState } from "react";
import { useStore, api, Icon, AnimatedView, ProgressRing, SwipeRow } from "salaryapp";

const TAGS = { "דחוף": "#FF3B30", "כסף": "#34C759", "משרד": "#007AFF" };

export default function App() {
  const [tasks, setTasks] = useStore("taskList", [
    { id: 1, text: "לשלוח דוח שעות", done: true, tag: "משרד" },
    { id: 2, text: "לבקש החזר נסיעות", done: false, tag: "כסף" },
    { id: 3, text: "לבדוק תלוש של נובמבר", done: false, tag: "דחוף" },
    { id: 4, text: "לתאם משמרות לחג", done: false, tag: "משרד" },
  ]);
  const [text, setText] = useState("");
  const [tag, setTag] = useState("משרד");
  const [show, setShow] = useState("open");

  const open = tasks.filter((t) => !t.done).length;
  const add = () => {
    if (!text.trim()) return;
    setTasks([{ id: Date.now(), text: text.trim(), done: false, tag }, ...tasks]);
    setText("");
    api.haptic("light");
  };
  const toggle = (id) => {
    setTasks(tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
    api.haptic("success");
  };
  const shown = tasks.filter((t) => show === "all" || !t.done);

  return (
    <div style={{ flex: 1, padding: "20px", paddingTop: "56px", gap: "14px" }}>
      <div style={{ flexDirection: "row", alignItems: "center", gap: "16px" }}>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontSize: "30px" }}>משימות לעבודה</h1>
          <p style={{ color: "#8E8E93", fontSize: "15px" }}>{open ? `${open} פתוחות מתוך ${tasks.length}` : "הכול גמור 🎉"}</p>
        </div>
        <ProgressRing value={tasks.length ? (tasks.length - open) / tasks.length : 0} size={64} strokeWidth={8} color="#007AFF">
          <span style={{ fontWeight: "800", fontSize: "14px" }}>{tasks.length - open}/{tasks.length}</span>
        </ProgressRing>
      </div>

      <div style={{ backgroundColor: "#fff", borderRadius: "20px", padding: "12px", gap: "10px" }}>
        <div style={{ flexDirection: "row", gap: "8px", alignItems: "center" }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="משימה חדשה"
            style={{ flex: 1, flexBasis: 0, minWidth: 0, borderWidth: 0, padding: "10px", fontSize: "17px" }} />
          <button onClick={add} style={{ width: "44px", height: "44px", borderRadius: "22px", backgroundColor: "#007AFF", alignItems: "center", justifyContent: "center" }}>
            <Icon name="arrow-up" size={22} color="#fff" />
          </button>
        </div>
        <div style={{ flexDirection: "row", gap: "8px" }}>
          {Object.keys(TAGS).map((k) => (
            <button key={k} onClick={() => setTag(k)}
              style={{ paddingHorizontal: "12px", paddingVertical: "6px", borderRadius: "14px", backgroundColor: tag === k ? TAGS[k] : TAGS[k] + "1F" }}>
              <span style={{ color: tag === k ? "#fff" : TAGS[k], fontWeight: "600" }}>{k}</span>
            </button>
          ))}
        </div>
      </div>

      <div style={{ flexDirection: "row", backgroundColor: "#E5E5EA", borderRadius: "12px", padding: "3px" }}>
        {[["open", "פתוחות"], ["all", "הכול"]].map(([key, label]) => (
          <button key={key} onClick={() => setShow(key)}
            style={{ flex: 1, padding: "8px", borderRadius: "10px", alignItems: "center", backgroundColor: show === key ? "#fff" : "transparent" }}>
            <span style={{ fontWeight: "600" }}>{label}</span>
          </button>
        ))}
      </div>

      {shown.map((t) => (
        <AnimatedView key={t.id} entering="up" layout>
          <SwipeRow actions={[{ key: "delete", label: "מחיקה", icon: "trash", color: "#FF3B30" }]} onAction={() => { setTasks(tasks.filter((x) => x.id !== t.id)); api.haptic("warning"); }} style={{ borderRadius: 16, overflow: "hidden" }}>
          <button onClick={() => toggle(t.id)}
            style={{ flexDirection: "row", alignItems: "center", gap: "12px", backgroundColor: "#fff", padding: "14px" }}>
            <Icon name={t.done ? "checkmark-circle" : "ellipse-outline"} size={28} color={t.done ? "#34C759" : "#C7C7CC"} />
            <span style={{ flex: 1, fontSize: "17px", color: t.done ? "#8E8E93" : "#000", textDecorationLine: t.done ? "line-through" : "none" }}>{t.text}</span>
            <span style={{ fontSize: "12px", fontWeight: "700", color: TAGS[t.tag], backgroundColor: TAGS[t.tag] + "1F", paddingHorizontal: "8px", paddingVertical: "3px", borderRadius: "8px", overflow: "hidden" }}>{t.tag}</span>
          </button>
          </SwipeRow>
        </AnimatedView>
      ))}
    </div>
  );
}
