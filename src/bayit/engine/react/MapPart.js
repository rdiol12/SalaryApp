/**
 * <Map> for the apps inside בית: a real, draggable map with markers, with
 * no Google key and no account. Leaflet (bundled, leaflet.generated.js)
 * draws OpenStreetMap pictures in a web view, the same on iPhone and Android.
 *
 * The map pictures come from the internet, so a map only loads in an app
 * the user allowed to use the internet (asked once, like api.fetch). בית
 * itself stays offline.
 *
 * Props (from the app, see adapters.js MapView):
 *   region: { latitude, longitude, zoom } or { latitude, longitude, latitudeDelta }
 *   markers: [{ latitude, longitude, title, color }]
 *   onPress({ nativeEvent: { coordinate } }), onMarkerPress(index), style
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import Text from "../../../shared/i18n/Text";
import { t } from "../../../shared/i18n";
import { LEAFLET_JS, LEAFLET_CSS } from "./leaflet.generated.js";
import { regionView, cleanMarkers } from "./regionMath.js";

const page = (view, markers, rtl) => `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>${LEAFLET_CSS}
html,body,#map{margin:0;height:100%;background:#e5e3df}
.pin{width:18px;height:18px;border-radius:9px;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)}
.leaflet-control-attribution{font-size:9px}</style></head>
<body dir="${rtl ? "rtl" : "ltr"}"><div id="map"></div>
<script>${LEAFLET_JS}</script>
<script>
var post=function(m){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(m));};
var map=L.map('map',{zoomControl:false,attributionControl:true}).setView([${view.lat},${view.lng}],${view.zoom});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
var layer=L.layerGroup().addTo(map);
window.setMarkers=function(list){layer.clearLayers();list.forEach(function(m){
var icon=L.divIcon({className:'',html:'<div class="pin" style="background:'+m.color+'"></div>',iconSize:[24,24],iconAnchor:[12,12]});
var mk=L.marker([m.lat,m.lng],{icon:icon}).addTo(layer);
if(m.title)mk.bindTooltip(m.title.replace(/[<>&]/g,''),{direction:'top',offset:[0,-10]});
mk.on('click',function(){post({type:'marker',i:m.i});});});};
window.setView=function(v){map.setView([v.lat,v.lng],v.zoom);};
window.setMarkers(${JSON.stringify(markers)});
map.on('click',function(e){post({type:'press',lat:e.latlng.lat,lng:e.latlng.lng});});
map.on('moveend',function(){var c=map.getCenter();post({type:'move',lat:c.lat,lng:c.lng,zoom:map.getZoom()});});
</script></body></html>`;

export default function AppMap({ region, markers, onPress, onMarkerPress, onRegionChange, style, allowNet, rtl }) {
  const view = useMemo(() => regionView(region), [JSON.stringify(region || null)]);
  const pins = useMemo(() => cleanMarkers(markers), [JSON.stringify(markers || null)]);
  const ref = useRef(null);
  const [html] = useState(() => page(view, pins, rtl));
  const shown = useRef({ view, pins });

  // Later changes go into the page, so the map doesn't start over.
  useEffect(() => {
    if (!ref.current) return;
    if (shown.current.view !== view) ref.current.injectJavaScript(`window.setView(${JSON.stringify(view)});true;`);
    if (shown.current.pins !== pins) ref.current.injectJavaScript(`window.setMarkers(${JSON.stringify(pins)});true;`);
    shown.current = { view, pins };
  }, [view, pins]);

  if (!allowNet) {
    return (
      <View style={[{ height: 240, alignItems: "center", justifyContent: "center", backgroundColor: "#e5e3df", padding: 16 }, style]}>
        <Text style={{ color: "#555", textAlign: "center" }}>{t("המפה צריכה אינטרנט. אפשר לאשר לאפליקציה הזו גישה לאינטרנט ב\"האפליקציות שלי\".")}</Text>
      </View>
    );
  }
  let WebView = null;
  try {
    WebView = require("react-native-webview").WebView;
  } catch {
    WebView = null;
  }
  if (!WebView) return <View style={[{ height: 240, backgroundColor: "#e5e3df" }, style]} />;
  const onMessage = (e) => {
    let m;
    try {
      m = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (m.type === "press") onPress?.({ nativeEvent: { coordinate: { latitude: m.lat, longitude: m.lng } } });
    else if (m.type === "marker") onMarkerPress?.(m.i);
    else if (m.type === "move") onRegionChange?.({ latitude: m.lat, longitude: m.lng, zoom: m.zoom });
  };
  return (
    <View style={[{ height: 240, overflow: "hidden" }, style]}>
      <WebView
        ref={ref}
        source={{ html, baseUrl: "https://bayit.app/" }}
        originWhitelist={["*"]}
        onMessage={onMessage}
        javaScriptEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
        style={{ flex: 1, backgroundColor: "#e5e3df" }}
      />
    </View>
  );
}
