#!/bin/bash
# TEMPORARY gorhom diagnostics (see src/debug/sheetSmoke.js).
set -x
mkdir -p smoke
APK=$(find android/app/build/outputs/apk/release -name "*.apk" | head -n 1)
adb install -r "$APK"
PKG=$(aapt dump badging "$APK" 2>/dev/null | sed -n "s/package: name='\([^']*\)'.*/\1/p")
[ -z "$PKG" ] && PKG=$(adb shell pm list packages | grep -i salary | head -1 | cut -d: -f2 | tr -d '\r')
echo "package $PKG"
adb logcat -c
adb logcat -v time ReactNativeJS:V ReactNative:V AndroidRuntime:E '*:S' > smoke/log.txt &
LOGPID=$!
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1
for t in $(seq 1 18); do
  sleep 3
  adb exec-out screencap -p > "smoke/t$(printf %02d $t).png" || true
done
kill $LOGPID || true
tail -n 200 smoke/log.txt
