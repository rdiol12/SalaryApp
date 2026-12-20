import { useEffect, useState } from "react";
import { View, Text, Pressable, ScrollView, TextInput, StyleSheet } from "react-native";
import { useStore, api, Icon, Map } from "salaryapp";

// Everything a phone app gets, in one small app:
// - a real map (asks once for the internet, for the map pictures)
// - Siri / Shortcuts actions: "המקום שלי במקומות בבית"
// - the share menu: share a link or text from any app to "בית", then "מקומות"
// - a badge on the tile (places not visited yet), summed on בית's icon
// - a Live Activity on the lock screen while on the way somewhere

const HOME = { latitude: 32.0853, longitude: 34.7818, zoom: 12 };

export default function App() {
  const [places, setPlaces] = useStore("places", []);
  const [trip, setTrip] = useStore("trip", null);
  const [center, setCenter] = useState(HOME);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState(null);
  const [note, setNote] = useState("");

  // Once: what this app offers the phone.
  useEffect(() => {
    api.actions.set([
      { id: "here", title: "המקום שלי" },
      { id: "arrived", title: "הגעתי" },
    ]);
    api.share.accept(["url", "text"]);
  }, []);

  // Opened by Siri, a Shortcut or the Live Activity's button.
  useEffect(() => {
    api.actions.launched().then((a) => {
      if (a === "here") addHere();
      if (a === "arrived") arrive();
    });
    // Things shared to this app from the share menu become places to visit.
    api.share.received().then((shares) => {
      const items = shares.flatMap((s) => s.items);
      if (!items.length) return;
      const added = items.map((i) => ({ id: Date.now() + Math.random(), title: (i.url || i.text || "").slice(0, 60), visited: false }));
      setPlaces([...added, ...places]);
      setNote("נוסף מתפריט השיתוף");
    });
  }, []);

  // The badge: how many places are still to visit.
  useEffect(() => {
    api.badge.set(places.filter((p) => !p.visited).length);
  }, [places]);

  const addHere = async () => {
    try {
      const at = await api.device.location();
      setCenter({ latitude: at.latitude, longitude: at.longitude, zoom: 15 });
      setPlaces([{ id: Date.now(), title: "המקום שלי", latitude: at.latitude, longitude: at.longitude, visited: true }, ...places]);
    } catch (e) {
      setNote(String(e.message || e));
    }
  };

  const save = () => {
    if (!picked) return;
    setPlaces([{ id: Date.now(), title: name || "מקום", latitude: picked.latitude, longitude: picked.longitude, visited: false }, ...places]);
    setName("");
    setPicked(null);
  };

  const go = async (p) => {
    setTrip({ id: p.id, title: p.title, start: new Date().toISOString() });
    try {
      await api.liveActivity.start({
        title: "בדרך ל" + p.title,
        subtitle: "מקומות",
        timer: { start: new Date() },
        button: { label: "הגעתי", action: "arrived" },
        color: "#FF9500",
      });
    } catch (e) {
      setNote(String(e.message || e));
    }
  };

  const arrive = () => {
    api.liveActivity.end();
    setPlaces((list) => list.map((p) => (trip && p.id === trip.id ? { ...p, visited: true } : p)));
    setTrip(null);
  };

  const pins = places.filter((p) => p.latitude != null);

  return (
    <View style={s.screen}>
      <Map
        style={s.map}
        region={center}
        markers={pins.map((p) => ({ latitude: p.latitude, longitude: p.longitude, title: p.title, color: p.visited ? "#34C759" : "#FF9500" }))}
        onPress={(e) => setPicked(e.nativeEvent.coordinate)}
        onMarkerPress={(i) => setNote(pins[i].title)}
      />
      {picked ? (
        <View style={s.row}>
          <TextInput style={s.input} placeholder="שם המקום" value={name} onChangeText={setName} />
          <Pressable style={s.btn} onPress={save}>
            <Text style={s.btnText}>שמירה</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={s.hint}>{note || "נגיעה במפה מוסיפה מקום. אפשר גם לשתף קישור מכל אפליקציה לבית."}</Text>
      )}
      {trip ? (
        <Pressable style={[s.btn, s.trip]} onPress={arrive}>
          <Icon name="flag" size={18} color="#fff" />
          <Text style={s.btnText}>הגעתי ל{trip.title}</Text>
        </Pressable>
      ) : null}
      <ScrollView style={{ flex: 1 }}>
        {places.map((p) => (
          <View key={p.id} style={s.place}>
            <Icon name={p.visited ? "checkmark-circle" : "location"} size={22} color={p.visited ? "#34C759" : "#FF9500"} />
            <Text style={s.title} numberOfLines={1}>{p.title}</Text>
            {!p.visited && !trip ? (
              <Pressable onPress={() => go(p)} style={s.small}>
                <Text style={s.smallText}>יוצאים</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={() => setPlaces(places.filter((x) => x.id !== p.id))}>
              <Icon name="trash-outline" size={20} color="#999" />
            </Pressable>
          </View>
        ))}
      </ScrollView>
      <Pressable style={s.btn} onPress={addHere}>
        <Icon name="navigate" size={18} color="#fff" />
        <Text style={s.btnText}>המקום שלי</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 10, paddingTop: 50 },
  map: { height: 300, borderRadius: 18 },
  row: { flexDirection: "row", gap: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: "#ddd", borderRadius: 12, paddingHorizontal: 12 },
  hint: { color: "#888", fontSize: 13 },
  btn: { flexDirection: "row", gap: 8, backgroundColor: "#FF9500", borderRadius: 14, padding: 14, alignItems: "center", justifyContent: "center" },
  trip: { backgroundColor: "#34C759" },
  btnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  place: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderColor: "#eee" },
  title: { flex: 1, fontSize: 16 },
  small: { backgroundColor: "#FFF1E0", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  smallText: { color: "#FF9500", fontWeight: "700" },
});
