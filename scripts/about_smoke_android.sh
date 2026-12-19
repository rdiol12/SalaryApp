#!/bin/bash
# TEMPORARY: drag the About sheet down on an Android emulator.
set -x
mkdir -p smoke
APK=$(find android/app/build/outputs/apk/release -name "*.apk" | head -n 1)
adb install -r "$APK"
PKG=$(adb shell pm list packages | grep -i salary | head -1 | cut -d: -f2 | tr -d '\r')
adb logcat -c
adb logcat -v time ReactNativeJS:V AndroidRuntime:E '*:S' > smoke/log.txt &
LOGPID=$!
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1
sleep 35
SIZE=$(adb shell wm size | tail -1 | sed 's/.*: //' | tr -d '\r')
W=${SIZE%x*}; H=${SIZE#*x}
X=$((W/2))
adb exec-out screencap -p > smoke/00-open.png
echo "=== header swipe" | tee -a smoke/marks.txt
adb shell input swipe $X $((H*14/100)) $X $((H*70/100)) 500
sleep 2; adb exec-out screencap -p > smoke/01-after-header.png
sleep 9
adb exec-out screencap -p > smoke/02-reopened.png
echo "=== content swipe" | tee -a smoke/marks.txt
adb shell input swipe $X $((H*45/100)) $X $((H*92/100)) 500
sleep 2; adb exec-out screencap -p > smoke/03-after-content.png
sleep 9
echo "=== fast content swipe" | tee -a smoke/marks.txt
adb shell input swipe $X $((H*40/100)) $X $((H*85/100)) 150
sleep 2; adb exec-out screencap -p > smoke/04-after-fast.png
sleep 2
kill $LOGPID || true
grep -E "ABOUTSMOKE|AndroidRuntime" smoke/log.txt | tail -n 300
