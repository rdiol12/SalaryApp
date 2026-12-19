#!/bin/sh
# Checks the Swift caller (modules/native-plugins/ios/SASwiftCore.h) against a
# real Swift runtime, off the phone. Needs a Swift toolchain (swift.org) on
# Linux or a Mac:   SWIFT=/path/to/toolchain/usr sh scripts/swift-call-test/run.sh
set -e
here=$(cd "$(dirname "$0")" && pwd)
core="$here/../../modules/native-plugins/ios"
out=$(mktemp -d)
: "${SWIFT:?Set SWIFT to the toolchain's usr folder}"
"$SWIFT/bin/swiftc" -emit-library -module-name Test -O "$here/sample.swift" -o "$out/libTest.so"
lib="$SWIFT/lib/swift/linux"
[ -d "$lib" ] || lib="$SWIFT/lib/swift/macosx"
"$SWIFT/bin/clang" -O2 -Wall -I"$core" "$here/test.c" -o "$out/test" -L"$out" -lTest -L"$lib" -lswiftCore -lswift_Concurrency -ldl -lpthread
LD_LIBRARY_PATH="$out:$lib" DYLD_LIBRARY_PATH="$out:$lib" "$out/test"
