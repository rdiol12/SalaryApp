#!/bin/bash
# TEMPORARY: taps beside the open side menu on an iPhone simulator.
set -x
mkdir -p smoke
UDID=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; print([x['udid'] for k in sorted(d, reverse=True) if 'iOS' in k for x in d[k] if x['name'].startswith('iPhone')][0])")
xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b
APP=$(find build/Build/Products/Release-iphonesimulator -maxdepth 1 -name "*.app" | head -n 1)
BUNDLE=$(/usr/libexec/PlistBuddy -c "Print CFBundleIdentifier" "$APP/Info.plist")
xcrun simctl install "$UDID" "$APP"
xcrun simctl spawn "$UDID" log stream --level debug --style compact --predicate 'eventMessage CONTAINS "DRAWERSMOKE"' > smoke/log.txt 2>&1 &
LOGPID=$!
sleep 2
xcrun simctl launch "$UDID" "$BUNDLE"
idb connect "$UDID" || true
idb describe --udid "$UDID" || true
sleep 25
xcrun simctl io "$UDID" screenshot smoke/00-open.png
# points: beside the menu (right edge), at several heights
i=1
for p in "370 450" "370 200" "370 700" "340 450"; do
  idb ui tap --udid "$UDID" $p || echo "idb tap failed"
  sleep 2
  xcrun simctl io "$UDID" screenshot "smoke/0${i}-after-tap-${p// /x}.png"
  sleep 7
  xcrun simctl io "$UDID" screenshot "smoke/0${i}-reopened.png"
  i=$((i+1))
done
# a tap on a menu row (should open a page, not close)
idb ui tap --udid "$UDID" 150 450 || true
sleep 2
xcrun simctl io "$UDID" screenshot smoke/09-row-tap.png
kill $LOGPID || true
tail -n 200 smoke/log.txt
