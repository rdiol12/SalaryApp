#!/bin/bash
# TEMPORARY: taps beside the open side menu on an Android emulator.
set -x
mkdir -p smoke
APK=$(find android/app/build/outputs/apk/release -name "*.apk" | head -n 1)
adb install -r "$APK"
PKG=$(adb shell pm list packages | grep -i salary | head -1 | cut -d: -f2 | tr -d '\r')
adb logcat -c
adb logcat -v time ReactNativeJS:V AndroidRuntime:E '*:S' > smoke/log.txt &
LOGPID=$!
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1
sleep 30
SIZE=$(adb shell wm size | tail -1 | sed 's/.*: //' | tr -d '\r')
W=${SIZE%x*}; H=${SIZE#*x}
adb exec-out screencap -p > smoke/00-open.png
i=1
for fy in 50 25 85; do
  adb shell input tap $((W*95/100)) $((H*fy/100))
  sleep 2
  adb exec-out screencap -p > "smoke/0${i}-after-tap.png"
  sleep 7
  i=$((i+1))
done
kill $LOGPID || true
tail -n 200 smoke/log.txt
