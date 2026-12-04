#!/usr/bin/env python3
"""Packs dist/Payload into an IPA that every installer can read.

Usage: pack_ipa.py <folder that holds Payload/> <output.ipa>

`zip -r` adds extra timestamp/uid fields and stores many files
uncompressed; SwiftIPA (ZIPFoundation) refused build 212 packed that way
("This doesn't look like a valid IPA file") while the same app repacked
like this imported fine. Here: directories stored, files deflated, no
extra fields, file modes kept (the app binary must stay executable).
"""
import os
import sys
import zipfile

root, out = sys.argv[1], sys.argv[2]
DATE = (2026, 1, 1, 0, 0, 0)


def add(zf, path, arcname):
    st = os.lstat(path)
    if os.path.isdir(path):
        info = zipfile.ZipInfo(arcname.rstrip("/") + "/", date_time=DATE)
        info.external_attr = (0o40755 << 16) | 0x10
        info.compress_type = zipfile.ZIP_STORED
        zf.writestr(info, b"")
    else:
        info = zipfile.ZipInfo(arcname, date_time=DATE)
        info.external_attr = (st.st_mode & 0xFFFF) << 16
        info.compress_type = zipfile.ZIP_DEFLATED
        with open(path, "rb") as f:
            zf.writestr(info, f.read())
    info.create_system = 3


with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, allowZip64=False) as zf:
    base = os.path.join(root, "Payload")
    add(zf, base, "Payload/")
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames.sort()
        rel = os.path.relpath(dirpath, root)
        for d in dirnames:
            add(zf, os.path.join(dirpath, d), f"{rel}/{d}/")
        for name in sorted(filenames):
            add(zf, os.path.join(dirpath, name), f"{rel}/{name}")

with zipfile.ZipFile(out) as zf:
    bad = zf.testzip()
    if bad:
        sys.exit(f"broken entry: {bad}")
    print(f"{out}: {len(zf.infolist())} entries")
