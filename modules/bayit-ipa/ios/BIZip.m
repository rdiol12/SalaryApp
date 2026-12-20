// .ipa files are zip files. Bayit unpacks them (to show, edit and run an
// app) and packs itself back into one (for SwiftIPA to sign and install).
// Plain zlib, streamed through files, so a 300 MB .ipa never sits in memory.
//
//   unzip  handles stored and deflated entries, zip64 sizes and offsets,
//          folders, Unix permissions and symlinks; refuses paths with ".."
//   zip    writes the layout SwiftIPA accepts (see scripts/pack_ipa.py):
//          folders stored, files deflated, no extra fields, no data
//          descriptors; sizes over 4 GB are refused

#import <Foundation/Foundation.h>
#import <zlib.h>
#import <sys/stat.h>
#import <unistd.h>

@interface BIZip : NSObject
+ (NSString *)unzip:(NSString *)zipPath to:(NSString *)dest;
+ (NSString *)zipFolder:(NSString *)folder prefix:(NSString *)prefix to:(NSString *)zipPath;
@end

static uint16_t rd16(const uint8_t *p) { return (uint16_t)(p[0] | (p[1] << 8)); }
static uint32_t rd32(const uint8_t *p) { return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24); }
static uint64_t rd64(const uint8_t *p) { return (uint64_t)rd32(p) | ((uint64_t)rd32(p + 4) << 32); }

static void wr16(FILE *f, uint16_t v) { uint8_t b[2] = { v & 0xff, v >> 8 }; fwrite(b, 1, 2, f); }
static void wr32(FILE *f, uint32_t v) { uint8_t b[4] = { v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >> 24 }; fwrite(b, 1, 4, f); }

#define CHUNK (256 * 1024)

@implementation BIZip

#pragma mark - Unzip

/// Safe relative path inside dest, or nil.
static NSString *safeJoin(NSString *dest, NSString *name) {
  if (name.length == 0 || [name hasPrefix:@"/"]) return nil;
  for (NSString *part in [name componentsSeparatedByString:@"/"]) {
    if ([part isEqualToString:@".."]) return nil;
  }
  return [dest stringByAppendingPathComponent:name];
}

static BOOL inflateTo(const uint8_t *src, uint64_t srcLen, FILE *out) {
  z_stream zs;
  memset(&zs, 0, sizeof(zs));
  if (inflateInit2(&zs, -MAX_WBITS) != Z_OK) return NO;
  uint8_t *buf = malloc(CHUNK);
  int ret = Z_OK;
  uint64_t left = srcLen;
  const uint8_t *p = src;
  while (ret != Z_STREAM_END) {
    if (zs.avail_in == 0 && left > 0) {
      uInt n = (uInt)MIN(left, (uint64_t)UINT32_MAX / 2);
      zs.next_in = (Bytef *)p;
      zs.avail_in = n;
      p += n;
      left -= n;
    }
    zs.next_out = buf;
    zs.avail_out = CHUNK;
    ret = inflate(&zs, Z_NO_FLUSH);
    if (ret != Z_OK && ret != Z_STREAM_END) break;
    size_t have = CHUNK - zs.avail_out;
    if (have && fwrite(buf, 1, have, out) != have) { ret = Z_ERRNO; break; }
    if (ret == Z_OK && zs.avail_in == 0 && left == 0 && have == 0) break; // truncated
  }
  free(buf);
  inflateEnd(&zs);
  return ret == Z_STREAM_END;
}

+ (NSString *)unzip:(NSString *)zipPath to:(NSString *)dest {
  NSError *err = nil;
  NSData *data = [NSData dataWithContentsOfFile:zipPath options:NSDataReadingMappedAlways error:&err];
  if (!data) return [NSString stringWithFormat:@"read: %@", err.localizedDescription];
  const uint8_t *z = data.bytes;
  uint64_t len = data.length;
  if (len < 22) return @"not-a-zip";

  // End of central directory: the last 0x06054b50 within 64 KB of the end.
  int64_t eocd = -1;
  uint64_t stop = len > 22 + 65535 ? len - 22 - 65535 : 0;
  for (int64_t i = (int64_t)len - 22; i >= (int64_t)stop; i--) {
    if (rd32(z + i) == 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return @"not-a-zip";
  uint64_t count = rd16(z + eocd + 10);
  uint64_t cdOff = rd32(z + eocd + 16);
  if ((count == 0xFFFF || cdOff == 0xFFFFFFFF) && eocd >= 20 && rd32(z + eocd - 20) == 0x07064b50) {
    uint64_t z64 = rd64(z + eocd - 20 + 8);
    if (z64 + 56 <= len && rd32(z + z64) == 0x06064b50) {
      count = rd64(z + z64 + 32);
      cdOff = rd64(z + z64 + 48);
    }
  }

  NSFileManager *fm = NSFileManager.defaultManager;
  [fm createDirectoryAtPath:dest withIntermediateDirectories:YES attributes:nil error:NULL];
  uint64_t p = cdOff;
  for (uint64_t n = 0; n < count; n++) {
    if (p + 46 > len || rd32(z + p) != 0x02014b50) return @"bad-directory";
    const uint8_t *c = z + p;
    uint16_t madeBy = rd16(c + 4);
    uint16_t method = rd16(c + 10);
    uint64_t csize = rd32(c + 20), usize = rd32(c + 24);
    uint16_t nlen = rd16(c + 28), xlen = rd16(c + 30), klen = rd16(c + 32);
    uint32_t xattr = rd32(c + 38);
    uint64_t lho = rd32(c + 42);
    if (p + 46 + nlen + xlen > len) return @"bad-directory";
    // zip64 extra field: values that were 0xFFFFFFFF, in this order.
    const uint8_t *x = c + 46 + nlen, *xe = x + xlen;
    while (x + 4 <= xe) {
      uint16_t id = rd16(x), sz = rd16(x + 2);
      if (id == 0x0001) {
        const uint8_t *q = x + 4;
        if (usize == 0xFFFFFFFF && q + 8 <= x + 4 + sz) { usize = rd64(q); q += 8; }
        if (csize == 0xFFFFFFFF && q + 8 <= x + 4 + sz) { csize = rd64(q); q += 8; }
        if (lho == 0xFFFFFFFF && q + 8 <= x + 4 + sz) { lho = rd64(q); q += 8; }
      }
      x += 4 + sz;
    }
    NSString *name = [[NSString alloc] initWithBytes:c + 46 length:nlen encoding:NSUTF8StringEncoding]
                  ?: [[NSString alloc] initWithBytes:c + 46 length:nlen encoding:NSISOLatin1StringEncoding];
    p += 46 + nlen + xlen + klen;

    if ([name hasPrefix:@"__MACOSX/"]) continue;
    BOOL isDir = [name hasSuffix:@"/"];
    NSString *path = safeJoin(dest, isDir ? [name substringToIndex:name.length - 1] : name);
    if (!path) return [@"unsafe-path: " stringByAppendingString:name ?: @"?"];
    mode_t mode = (madeBy >> 8) == 3 ? (mode_t)(xattr >> 16) : 0;

    if (isDir) {
      [fm createDirectoryAtPath:path withIntermediateDirectories:YES attributes:nil error:NULL];
      continue;
    }
    [fm createDirectoryAtPath:path.stringByDeletingLastPathComponent withIntermediateDirectories:YES attributes:nil error:NULL];

    if (lho + 30 > len || rd32(z + lho) != 0x04034b50) return @"bad-entry";
    uint64_t dataOff = lho + 30 + rd16(z + lho + 26) + rd16(z + lho + 28);
    if (dataOff + csize > len) return @"truncated";
    const uint8_t *src = z + dataOff;

    if (S_ISLNK(mode)) {
      NSString *target = [[NSString alloc] initWithBytes:src length:(NSUInteger)csize encoding:NSUTF8StringEncoding];
      if (method != 0 || !target || [target hasPrefix:@"/"] || [target containsString:@".."]) continue;
      unlink(path.fileSystemRepresentation);
      symlink(target.UTF8String, path.fileSystemRepresentation);
      continue;
    }

    FILE *out = fopen(path.fileSystemRepresentation, "wb");
    if (!out) return [@"write: " stringByAppendingString:name];
    BOOL ok;
    if (method == 0) {
      ok = fwrite(src, 1, (size_t)csize, out) == csize;
    } else if (method == 8) {
      ok = inflateTo(src, csize, out);
    } else {
      ok = NO;
    }
    fclose(out);
    if (!ok) return [NSString stringWithFormat:@"entry (%u): %@", method, name];
    chmod(path.fileSystemRepresentation, (mode & 0777) ? (mode & 0777) : 0644);
    (void)usize;
  }
  return nil;
}

#pragma mark - Zip

static BOOL deflateFile(FILE *in, FILE *out, uint32_t *crc, uint64_t *csize, uint64_t *usize) {
  z_stream zs;
  memset(&zs, 0, sizeof(zs));
  if (deflateInit2(&zs, 6, Z_DEFLATED, -MAX_WBITS, 8, Z_DEFAULT_STRATEGY) != Z_OK) return NO;
  uint8_t *ib = malloc(CHUNK), *ob = malloc(CHUNK);
  uLong c = crc32(0, Z_NULL, 0);
  uint64_t cs = 0, us = 0;
  int flush;
  BOOL ok = YES;
  do {
    size_t n = fread(ib, 1, CHUNK, in);
    if (ferror(in)) { ok = NO; break; }
    c = crc32(c, ib, (uInt)n);
    us += n;
    flush = feof(in) ? Z_FINISH : Z_NO_FLUSH;
    zs.next_in = ib;
    zs.avail_in = (uInt)n;
    do {
      zs.next_out = ob;
      zs.avail_out = CHUNK;
      deflate(&zs, flush);
      size_t have = CHUNK - zs.avail_out;
      if (have && fwrite(ob, 1, have, out) != have) { ok = NO; break; }
      cs += have;
    } while (zs.avail_out == 0);
  } while (ok && flush != Z_FINISH);
  deflateEnd(&zs);
  free(ib);
  free(ob);
  *crc = (uint32_t)c;
  *csize = cs;
  *usize = us;
  return ok;
}

+ (NSString *)zipFolder:(NSString *)folder prefix:(NSString *)prefix to:(NSString *)zipPath {
  NSFileManager *fm = NSFileManager.defaultManager;
  NSMutableArray<NSString *> *items = [NSMutableArray array];
  NSDirectoryEnumerator *en = [fm enumeratorAtPath:folder];
  for (NSString *rel in en) [items addObject:rel];
  [items sortUsingSelector:@selector(compare:)];

  [fm removeItemAtPath:zipPath error:NULL];
  FILE *f = fopen(zipPath.fileSystemRepresentation, "wb");
  if (!f) return @"cannot-create";
  NSMutableData *cd = [NSMutableData data];
  uint32_t entries = 0;
  // A fixed date (1 Jan 2025) keeps the output the same for the same input.
  const uint16_t dosTime = 0, dosDate = (uint16_t)(((2025 - 1980) << 9) | (1 << 5) | 1);
  NSMutableArray *dirs = [NSMutableArray arrayWithObject:@""];
  NSString *error = nil;

  void (^central)(NSString *, uint16_t, uint32_t, uint32_t, uint32_t, uint32_t, uint32_t) =
    ^(NSString *name, uint16_t method, uint32_t crc, uint32_t cs, uint32_t us, uint32_t off, uint32_t ext) {
      NSData *nb = [name dataUsingEncoding:NSUTF8StringEncoding];
      uint8_t h[46] = {0};
      uint32_t v[] = { 0x02014b50 };
      memcpy(h, v, 4);
      h[4] = 30; h[5] = 3;            // made by: Unix, 3.0
      h[6] = 20; h[7] = 0;            // needed: 2.0
      h[8] = 0; h[9] = 0x08;          // flags: UTF-8 names
      h[10] = method & 0xff; h[11] = method >> 8;
      h[12] = dosTime & 0xff; h[13] = dosTime >> 8;
      h[14] = dosDate & 0xff; h[15] = dosDate >> 8;
      for (int i = 0; i < 4; i++) {
        h[16 + i] = (crc >> (8 * i)) & 0xff;
        h[20 + i] = (cs >> (8 * i)) & 0xff;
        h[24 + i] = (us >> (8 * i)) & 0xff;
        h[38 + i] = (ext >> (8 * i)) & 0xff;
        h[42 + i] = (off >> (8 * i)) & 0xff;
      }
      h[28] = nb.length & 0xff; h[29] = nb.length >> 8;
      [cd appendBytes:h length:46];
      [cd appendData:nb];
    };

  BOOL (^local)(NSString *, uint16_t, uint32_t, uint32_t, uint32_t) =
    ^BOOL(NSString *name, uint16_t method, uint32_t crc, uint32_t cs, uint32_t us) {
      NSData *nb = [name dataUsingEncoding:NSUTF8StringEncoding];
      wr32(f, 0x04034b50);
      wr16(f, 20); wr16(f, 0x0800); wr16(f, method);
      wr16(f, dosTime); wr16(f, dosDate);
      wr32(f, crc); wr32(f, cs); wr32(f, us);
      wr16(f, (uint16_t)nb.length); wr16(f, 0);
      return fwrite(nb.bytes, 1, nb.length, f) == nb.length;
    };

  // Folder entries for the prefix itself (Payload/).
  NSMutableArray *all = [NSMutableArray array];
  if (prefix.length) [all addObject:@{ @"dir": @YES, @"name": prefix, @"path": folder }];
  for (NSString *rel in items) {
    NSString *full = [folder stringByAppendingPathComponent:rel];
    struct stat st;
    if (lstat(full.fileSystemRepresentation, &st) != 0) continue;
    NSString *name = [prefix stringByAppendingString:rel];
    if (S_ISDIR(st.st_mode)) [all addObject:@{ @"dir": @YES, @"name": [name stringByAppendingString:@"/"], @"path": full, @"mode": @(st.st_mode) }];
    else [all addObject:@{ @"dir": @NO, @"name": name, @"path": full, @"mode": @(st.st_mode) }];
  }
  (void)dirs;

  for (NSDictionary *it in all) {
    off_t off = ftello(f);
    if (off > 0xFFFFFFF0LL) { error = @"too-big"; break; }
    NSString *name = it[@"name"];
    mode_t mode = (mode_t)[it[@"mode"] unsignedIntValue];
    if ([it[@"dir"] boolValue]) {
      uint32_t ext = ((uint32_t)(mode ? mode : (S_IFDIR | 0755)) << 16) | 0x10;
      if (!local(name, 0, 0, 0, 0)) { error = @"write"; break; }
      central(name, 0, 0, 0, 0, (uint32_t)off, ext);
      entries++;
      continue;
    }
    uint32_t ext = (uint32_t)mode << 16;
    if (S_ISLNK(mode)) {
      char target[PATH_MAX];
      ssize_t n = readlink([it[@"path"] fileSystemRepresentation], target, sizeof(target));
      if (n <= 0) continue;
      uint32_t crc = (uint32_t)crc32(crc32(0, Z_NULL, 0), (const Bytef *)target, (uInt)n);
      if (!local(name, 0, crc, (uint32_t)n, (uint32_t)n) || fwrite(target, 1, (size_t)n, f) != (size_t)n) { error = @"write"; break; }
      central(name, 0, crc, (uint32_t)n, (uint32_t)n, (uint32_t)off, ext);
      entries++;
      continue;
    }
    FILE *in = fopen([it[@"path"] fileSystemRepresentation], "rb");
    if (!in) { error = [@"read: " stringByAppendingString:name]; break; }
    if (!local(name, 8, 0, 0, 0)) { fclose(in); error = @"write"; break; }
    uint32_t crc; uint64_t cs, us;
    BOOL ok = deflateFile(in, f, &crc, &cs, &us);
    fclose(in);
    if (!ok) { error = [@"deflate: " stringByAppendingString:name]; break; }
    if (cs > 0xFFFFFFF0ULL || us > 0xFFFFFFF0ULL) { error = @"too-big"; break; }
    // Go back and fill in the sizes (no data descriptor).
    off_t end = ftello(f);
    fseeko(f, off + 14, SEEK_SET);
    wr32(f, crc); wr32(f, (uint32_t)cs); wr32(f, (uint32_t)us);
    fseeko(f, end, SEEK_SET);
    central(name, 8, crc, (uint32_t)cs, (uint32_t)us, (uint32_t)off, ext);
    entries++;
  }

  if (!error) {
    off_t cdStart = ftello(f);
    if (cdStart > 0xFFFFFFF0LL || entries > 0xFFF0) error = @"too-big";
    else if (fwrite(cd.bytes, 1, cd.length, f) != cd.length) error = @"write";
    else {
      wr32(f, 0x06054b50); wr16(f, 0); wr16(f, 0);
      wr16(f, (uint16_t)entries); wr16(f, (uint16_t)entries);
      wr32(f, (uint32_t)cd.length); wr32(f, (uint32_t)cdStart);
      wr16(f, 0);
    }
  }
  if (fclose(f) != 0 && !error) error = @"write";
  if (error) [fm removeItemAtPath:zipPath error:NULL];
  return error;
}

@end
