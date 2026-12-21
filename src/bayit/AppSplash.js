/**
 * The screen shown while בית starts straight into an app (its home screen
 * icon): the app's own splash when it has one, else its icon on its color.
 * With no app (בית itself), בית's own icon.
 */
import React, { useEffect, useState } from "react";
import { View, Image, Text, StyleSheet, Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import { SPLASH_FILE, cleanSplash, splashImageUri } from "./engine/appSplash.js";
import { MINI_APPS_DIR } from "./engine/miniAppFiles.js";
import { darkTheme as T } from "../shared/theme.js";

const appDirOf = (id) => (MINI_APPS_DIR && id ? `${MINI_APPS_DIR}${id}/` : null);

/**
 * app: { id, name, emoji, color, splash } of a user-built app; or
 * icon: a picture URI (the salary app's, בית's), with color behind it.
 */
export default function AppSplash({ app, icon, color }) {
  const splash = cleanSplash(app?.splash);
  const dir = appDirOf(app?.id);
  const [fileImage, setFileImage] = useState(null);

  // No splash in app.json: a splash.png in the app's folder, if it has one.
  useEffect(() => {
    if (!dir || splash?.image || Platform.OS === "web") return;
    let alive = true;
    FileSystem.getInfoAsync(`${dir}${SPLASH_FILE}`)
      .then((info) => alive && info.exists && setFileImage(`${dir}${SPLASH_FILE}`))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [dir]);

  const image = splashImageUri(splash?.image, dir) || fileImage;
  const bg = splash?.backgroundColor || (image ? "#000000" : T.bg);

  if (image) {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: bg }]} testID="app-splash">
        <Image source={{ uri: image }} style={StyleSheet.absoluteFill} resizeMode={splash?.resizeMode || "contain"} />
      </View>
    );
  }
  return (
    <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: bg }]} testID="app-splash">
      {icon ? (
        <Image source={{ uri: icon }} style={[styles.tile, { backgroundColor: color || "transparent" }]} />
      ) : app ? (
        <View style={[styles.tile, styles.center, { backgroundColor: app.color || T.accent }]}>
          <Text style={{ fontSize: 52 }}>{app.emoji || "📱"}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  tile: { width: 96, height: 96, borderRadius: 23, overflow: "hidden" },
});
