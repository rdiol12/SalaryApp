// Web tags work too: div, h2, p, button, input.
import { useState } from "react";
import { useStore } from "salaryapp";

export default function App() {
  const [tasks, setTasks] = useStore("tasks", [
    { text: "לשלוח דוח שעות", done: true },
    { text: "לבקש החזר נסיעות", done: false },
    { text: "לבדוק תלוש של נובמבר", done: false },
  ]);
  const [text, setText] = useState("");
  const [show, setShow] = useState("all");

  const add = () => {
    if (!text.trim()) return;
    setTasks([...tasks, { text: text.trim(), done: false }]);
    setText("");
  };
  const toggle = (i) => setTasks(tasks.map((t, k) => (k === i ? { ...t, done: !t.done } : t)));
  const shown = tasks.map((t, i) => ({ ...t, i })).filter((t) => show === "all" || !t.done);

  return (
    <div style={{ padding: "20px", gap: "12px" }}>
      <h2 style={{ marginTop: "24px" }}>✅ משימות לעבודה</h2>
      <p style={{ color: "#8E8E93" }}>{tasks.filter((t) => !t.done).length} פתוחות מתוך {tasks.length}</p>
      <div style={{ flexDirection: "row", gap: "8px" }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="משימה חדשה"
          style={{ flex: 1, flexBasis: 0, minWidth: 0, backgroundColor: "#fff", borderWidth: 0, borderRadius: "12px", padding: "12px", fontSize: "16px" }} />
        <button onClick={add} style={{ backgroundColor: "#007AFF", borderRadius: "12px", justifyContent: "center" }}>
          <span style={{ color: "#fff", fontWeight: "700" }}>הוספה</span>
        </button>
      </div>
      <div style={{ flexDirection: "row", gap: "8px" }}>
        <button onClick={() => setShow("all")} style={{ backgroundColor: show === "all" ? "#000" : "#E5E5EA", borderRadius: "16px" }}>
          <span style={{ color: show === "all" ? "#fff" : "#000" }}>הכול</span>
        </button>
        <button onClick={() => setShow("open")} style={{ backgroundColor: show === "open" ? "#000" : "#E5E5EA", borderRadius: "16px" }}>
          <span style={{ color: show === "open" ? "#fff" : "#000" }}>פתוחות</span>
        </button>
      </div>
      {shown.map((t) => (
        <div key={t.i} style={{ flexDirection: "row", alignItems: "center", gap: "12px", backgroundColor: "#fff", borderRadius: "12px", padding: "12px" }}>
          <input type="checkbox" checked={t.done} onChange={() => toggle(t.i)} />
          <span style={{ fontSize: "16px", color: t.done ? "#8E8E93" : "#000", textDecorationLine: t.done ? "line-through" : "none" }}>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
