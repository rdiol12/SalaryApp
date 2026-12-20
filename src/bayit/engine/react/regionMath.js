/** Where a <Map> looks and its markers, checked (MapPart.js). Pure, for tests. */
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

/** { lat, lng, zoom } from a region: zoom, or latitudeDelta like react-native-maps. Pure. */
export function regionView(region) {
  const r = region && typeof region === "object" ? region : {};
  const lat = Math.min(Math.max(num(r.latitude, 31.778), -85), 85);
  const lng = Math.min(Math.max(num(r.longitude, 35.235), -180), 180);
  let zoom = num(r.zoom, NaN);
  if (!Number.isFinite(zoom)) {
    const delta = num(r.latitudeDelta, 0.05);
    zoom = Math.log2(360 / Math.max(delta, 0.0001));
  }
  return { lat, lng, zoom: Math.round(Math.min(Math.max(zoom, 1), 19)) };
}

/** Markers, checked: only real coordinates, short text, "#RRGGBB" colors. Pure. */
export function cleanMarkers(list) {
  if (!Array.isArray(list)) return [];
  return list
    .slice(0, 300)
    .map((m, i) => ({
      i,
      lat: num(m?.latitude ?? m?.coordinate?.latitude, NaN),
      lng: num(m?.longitude ?? m?.coordinate?.longitude, NaN),
      title: String(m?.title ?? "").slice(0, 80),
      color: /^#[0-9a-f]{6}$/i.test(m?.color || m?.pinColor || "") ? m.color || m.pinColor : "#3E8ED0",
    }))
    .filter((m) => Number.isFinite(m.lat) && Number.isFinite(m.lng));
}
