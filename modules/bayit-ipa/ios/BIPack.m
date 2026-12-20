// .ipa apps inside Bayit, the files side:
//   unpack     .ipa -> <root>/<id>/Payload/<Name>.app (+ what the app is)
//   info       what an unpacked app is: name, id, version, kind, its code,
//              frameworks and extensions, whether it is encrypted
//   repack     a copy of Bayit with the apps' code inside, as an .ipa for
//              SwiftIPA: SwiftIPA signs everything with the user's own
//              certificate, so Bayit never needs it
//   installed  which apps' code this installed Bayit carries (and its stamp)
//   readPlist / writePlist  Info.plist and other plists as JSON text
//
// Where the code goes in the repacked Bayit:
//   app's main code  -> Frameworks/BG_<id>.framework/BG_<id>, turned from a
//                       program into a library (BIPatchExecutable) so Bayit
//                       can load it
//   app's Frameworks -> Frameworks/ (same names: the code finds them through
//                       @executable_path/Frameworks, which is now Bayit's)
//   app's extensions -> PlugIns/BG<id>-<name>.appex, renamed under
//                       com.salarypro.app.
// Images, texts and the rest stay in Documents, where the user can edit them
// without reinstalling.

#import <Foundation/Foundation.h>
#import <CommonCrypto/CommonDigest.h>
#import <mach-o/loader.h>
#import <mach-o/fat.h>
#import <sys/mman.h>
#import <fcntl.h>
#import <unistd.h>

@interface BIZip : NSObject
+ (NSString *)unzip:(NSString *)zipPath to:(NSString *)dest;
+ (NSString *)zipFolder:(NSString *)folder prefix:(NSString *)prefix to:(NSString *)zipPath;
@end

@interface BIPack : NSObject
@end

static NSString *plainPath(NSString *p) {
  if ([p hasPrefix:@"file://"]) return [NSURL URLWithString:p].path ?: [p substringFromIndex:7];
  return p;
}

static uint32_t swap32(uint32_t v) { return __builtin_bswap32(v); }

#pragma mark - Mach-O

/// What one 64-bit slice is. encrypted: App Store encryption is on.
static NSDictionary *sliceInfo(const uint8_t *base, uint64_t size) {
  if (size < sizeof(struct mach_header_64)) return nil;
  const struct mach_header_64 *h = (const void *)base;
  if (h->magic != MH_MAGIC_64) return nil;
  BOOL encrypted = NO;
  const uint8_t *p = base + sizeof(*h);
  for (uint32_t i = 0; i < h->ncmds && p + sizeof(struct load_command) <= base + size; i++) {
    const struct load_command *lc = (const void *)p;
    if (lc->cmd == LC_ENCRYPTION_INFO_64 && ((const struct encryption_info_command_64 *)lc)->cryptid != 0) encrypted = YES;
    p += lc->cmdsize;
  }
  return @{ @"cpu": @(h->cputype), @"type": @(h->filetype), @"encrypted": @(encrypted) };
}

/// Calls fn for every arm64 slice of a thin or fat file (mapped writable when write = YES).
static NSString *eachSlice(NSString *path, BOOL write, NSString *(^fn)(uint8_t *base, uint64_t size)) {
  int fd = open(path.fileSystemRepresentation, write ? O_RDWR : O_RDONLY);
  if (fd < 0) return @"open";
  off_t len = lseek(fd, 0, SEEK_END);
  if (len < 4096 / 8) { close(fd); return @"too-small"; }
  uint8_t *m = mmap(NULL, (size_t)len, PROT_READ | (write ? PROT_WRITE : 0), MAP_SHARED, fd, 0);
  close(fd);
  if (m == MAP_FAILED) return @"map";
  NSString *err = nil;
  uint32_t magic = *(uint32_t *)m;
  if (magic == FAT_CIGAM || magic == FAT_MAGIC) {
    BOOL be = magic == FAT_CIGAM;
    struct fat_header *fh = (void *)m;
    uint32_t n = be ? swap32(fh->nfat_arch) : fh->nfat_arch;
    struct fat_arch *fa = (void *)(m + sizeof(*fh));
    BOOL any = NO;
    for (uint32_t i = 0; i < n && !err; i++) {
      uint32_t off = be ? swap32(fa[i].offset) : fa[i].offset;
      uint32_t sz = be ? swap32(fa[i].size) : fa[i].size;
      cpu_type_t cpu = (cpu_type_t)(be ? swap32((uint32_t)fa[i].cputype) : (uint32_t)fa[i].cputype);
      if (cpu != CPU_TYPE_ARM64 || (off_t)off + sz > len) continue;
      any = YES;
      err = fn(m + off, sz);
    }
    if (!any && !err) err = @"no-arm64";
  } else if (magic == MH_MAGIC_64) {
    err = fn(m, (uint64_t)len);
  } else {
    err = @"not-macho";
  }
  if (write) msync(m, (size_t)len, MS_SYNC);
  munmap(m, (size_t)len);
  return err;
}

/// Turns an app's main program into a library that Bayit can dlopen:
///  - file type MH_EXECUTE -> MH_DYLIB (and not position-dependent)
///  - __PAGEZERO (4 GB reserved at address 0 in a program) shrunk to one
///    page just under 4 GB, so it fits into Bayit's address space
///  - a library name (LC_ID_DYLIB), placed in the free room after the load
///    commands or, if there is none, in place of LC_LOAD_DYLINKER
/// Changing the file breaks its old signature; SwiftIPA signs it again.
NSString *BIPatchExecutable(NSString *path, NSString *libName) {
  const char *name = libName.UTF8String;
  return eachSlice(path, YES, ^NSString *(uint8_t *base, uint64_t size) {
    struct mach_header_64 *h = (void *)base;
    if (h->magic != MH_MAGIC_64) return @"not-64-bit";
    uint8_t *cmds = base + sizeof(*h);
    BOOL hasId = NO;
    struct load_command *dylinker = NULL;
    uint64_t firstData = size; // where the first section's bytes start
    uint8_t *p = cmds;
    for (uint32_t i = 0; i < h->ncmds; i++) {
      struct load_command *lc = (void *)p;
      if (lc->cmd == LC_ID_DYLIB) hasId = YES;
      if (lc->cmd == LC_LOAD_DYLINKER) dylinker = lc;
      if (lc->cmd == LC_ENCRYPTION_INFO_64 && ((struct encryption_info_command_64 *)lc)->cryptid != 0) return @"encrypted";
      if (lc->cmd == LC_SEGMENT_64) {
        struct segment_command_64 *seg = (void *)lc;
        if (strncmp(seg->segname, "__PAGEZERO", 16) == 0 && seg->vmaddr == 0) {
          seg->vmaddr = 0x100000000ULL - 0x4000;
          seg->vmsize = 0x4000;
        }
        struct section_64 *sec = (void *)(seg + 1);
        for (uint32_t s = 0; s < seg->nsects; s++) {
          if (sec[s].offset > 0 && sec[s].offset < firstData) firstData = sec[s].offset;
        }
      }
      p += lc->cmdsize;
    }
    if (h->filetype == MH_EXECUTE) {
      h->filetype = MH_DYLIB;
      h->flags |= MH_NO_REEXPORTED_DYLIBS;
      h->flags &= ~MH_PIE;
    }
    if (hasId) return (NSString *)nil;

    uint32_t nameLen = (uint32_t)strlen(name) + 1;
    uint32_t need = (uint32_t)((sizeof(struct dylib_command) + nameLen + 7) & ~7U);
    uint64_t used = sizeof(*h) + h->sizeofcmds;
    if (firstData >= used + need) {
      // First in the list, like a library built by the linker.
      memmove(cmds + need, cmds, h->sizeofcmds);
      memset(cmds, 0, need);
      struct dylib_command *d = (void *)cmds;
      d->cmd = LC_ID_DYLIB;
      d->cmdsize = need;
      d->dylib.name.offset = sizeof(struct dylib_command);
      d->dylib.timestamp = 1;
      d->dylib.current_version = 0x10000;
      d->dylib.compatibility_version = 0x10000;
      memcpy((uint8_t *)d + sizeof(*d), name, nameLen);
      h->ncmds += 1;
      h->sizeofcmds += need;
      return (NSString *)nil;
    }
    if (dylinker && dylinker->cmdsize >= sizeof(struct dylib_command) + nameLen) {
      uint32_t keep = dylinker->cmdsize;
      memset(dylinker, 0, keep);
      struct dylib_command *d = (void *)dylinker;
      d->cmd = LC_ID_DYLIB;
      d->cmdsize = keep;
      d->dylib.name.offset = sizeof(struct dylib_command);
      d->dylib.timestamp = 1;
      d->dylib.current_version = 0x10000;
      d->dylib.compatibility_version = 0x10000;
      memcpy((uint8_t *)d + sizeof(*d), name, nameLen);
      return (NSString *)nil;
    }
    return @"no-room";
  });
}


/// Renames libraries a program links to, keeping each name's length (so the
/// load commands keep their size): "X.framework/X" -> "Y.framework/Y" or
/// "libX.dylib" -> "libY.dylib". Used when an app's framework has the same
/// name as one Bayit (or another app) already has.
static void renameLinkedLibraries(NSString *path, NSDictionary<NSString *, NSString *> *map) {
  if (!map.count) return;
  eachSlice(path, YES, ^NSString *(uint8_t *base, uint64_t size) {
    struct mach_header_64 *h = (void *)base;
    if (h->magic != MH_MAGIC_64) return (NSString *)nil;
    uint8_t *p = base + sizeof(*h);
    for (uint32_t i = 0; i < h->ncmds; i++) {
      struct load_command *lc = (void *)p;
      uint32_t c = lc->cmd;
      if (c == LC_LOAD_DYLIB || c == LC_LOAD_WEAK_DYLIB || c == LC_REEXPORT_DYLIB || c == LC_LAZY_LOAD_DYLIB ||
          c == LC_LOAD_UPWARD_DYLIB || c == LC_ID_DYLIB) {
        struct dylib_command *d = (void *)lc;
        char *name = (char *)lc + d->dylib.name.offset;
        size_t max = lc->cmdsize - d->dylib.name.offset;
        size_t len = strnlen(name, max);
        for (NSString *from in map) {
          const char *f = from.UTF8String, *t = map[from].UTF8String;
          size_t fl = strlen(f);
          if (fl != strlen(t) || len < fl) continue;
          char *tail = name + len - fl;
          if (memcmp(tail, f, fl) == 0 && (tail == name || tail[-1] == '/')) {
            memcpy(tail, t, fl);
            break;
          }
        }
      }
      p += lc->cmdsize;
    }
    return (NSString *)nil;
  });
}

/// A free name of the same length: the last letter of the name changes.
static NSString *sameLengthName(NSString *base, NSString *ext, NSString *dir, NSSet *taken) {
  NSString *abc = @"0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  NSString *stem = base.length > 1 ? [base substringToIndex:base.length - 1] : base;
  for (NSUInteger i = 0; i < abc.length; i++) {
    NSString *cand = [stem stringByAppendingString:[abc substringWithRange:NSMakeRange(i, 1)]];
    if ([cand isEqualToString:base] || [taken containsObject:cand]) continue;
    NSString *full = ext.length ? [cand stringByAppendingPathExtension:ext] : cand;
    if (![NSFileManager.defaultManager fileExistsAtPath:[dir stringByAppendingPathComponent:full]]) return cand;
  }
  return nil;
}

/// Every Mach-O file under a path (or the path itself).
static NSArray<NSString *> *machOFilesUnder(NSString *path) {
  NSMutableArray *out = [NSMutableArray array];
  BOOL isDir = NO;
  NSFileManager *fm = NSFileManager.defaultManager;
  if (![fm fileExistsAtPath:path isDirectory:&isDir]) return out;
  NSArray *files = isDir ? [fm subpathsAtPath:path] : @[ @"" ];
  for (NSString *rel in files) {
    NSString *full = rel.length ? [path stringByAppendingPathComponent:rel] : path;
    FILE *f = fopen(full.fileSystemRepresentation, "rb");
    if (!f) continue;
    uint32_t magic = 0;
    size_t n = fread(&magic, 1, 4, f);
    fclose(f);
    if (n == 4 && (magic == MH_MAGIC_64 || magic == FAT_CIGAM || magic == FAT_MAGIC)) [out addObject:full];
  }
  return out;
}

static NSString *sha256File(NSString *path) {
  NSInputStream *in = [NSInputStream inputStreamWithFileAtPath:path];
  if (!in) return @"";
  [in open];
  CC_SHA256_CTX ctx;
  CC_SHA256_Init(&ctx);
  uint8_t buf[64 * 1024];
  NSInteger n;
  while ((n = [in read:buf maxLength:sizeof(buf)]) > 0) CC_SHA256_Update(&ctx, buf, (CC_LONG)n);
  [in close];
  unsigned char d[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256_Final(d, &ctx);
  NSMutableString *s = [NSMutableString string];
  for (int i = 0; i < 8; i++) [s appendFormat:@"%02x", d[i]];
  return s;
}

@implementation BIPack

#pragma mark - What an app is

+ (NSString *)appIn:(NSString *)folder {
  NSString *payload = [folder stringByAppendingPathComponent:@"Payload"];
  for (NSString *n in [NSFileManager.defaultManager contentsOfDirectoryAtPath:payload error:NULL]) {
    if ([n.pathExtension isEqualToString:@"app"]) return [payload stringByAppendingPathComponent:n];
  }
  return nil;
}

+ (NSString *)iconIn:(NSString *)app info:(NSDictionary *)info {
  NSFileManager *fm = NSFileManager.defaultManager;
  NSMutableArray *names = [NSMutableArray array];
  NSArray *files = info[@"CFBundleIcons"][@"CFBundlePrimaryIcon"][@"CFBundleIconFiles"];
  if ([files isKindOfClass:NSArray.class]) [names addObjectsFromArray:files];
  NSString *one = info[@"CFBundleIcons"][@"CFBundlePrimaryIcon"][@"CFBundleIconName"];
  if ([one isKindOfClass:NSString.class]) [names addObject:one];
  [names addObject:@"AppIcon"];
  NSArray *all = [fm contentsOfDirectoryAtPath:app error:NULL];
  NSString *best = nil;
  unsigned long long bestSize = 0;
  for (NSString *base in names) {
    for (NSString *f in all) {
      if (![f hasPrefix:base] || ![f.pathExtension.lowercaseString isEqualToString:@"png"]) continue;
      unsigned long long sz = [[fm attributesOfItemAtPath:[app stringByAppendingPathComponent:f] error:NULL] fileSize];
      if (sz > bestSize) { bestSize = sz; best = f; }
    }
  }
  return best ? [app stringByAppendingPathComponent:best] : nil;
}

+ (NSDictionary *)info:(NSString *)appPath {
  appPath = plainPath(appPath);
  NSFileManager *fm = NSFileManager.defaultManager;
  NSDictionary *info = [NSDictionary dictionaryWithContentsOfFile:[appPath stringByAppendingPathComponent:@"Info.plist"]];
  if (!info) return @{ @"ok": @NO, @"error": @"no-info-plist" };
  NSMutableDictionary *out = [NSMutableDictionary dictionary];
  out[@"ok"] = @YES;
  out[@"appPath"] = appPath;
  out[@"name"] = info[@"CFBundleDisplayName"] ?: info[@"CFBundleName"] ?: appPath.lastPathComponent.stringByDeletingPathExtension;
  out[@"bundleId"] = info[@"CFBundleIdentifier"] ?: @"";
  out[@"version"] = info[@"CFBundleShortVersionString"] ?: info[@"CFBundleVersion"] ?: @"";
  out[@"minimumOS"] = info[@"MinimumOSVersion"] ?: @"";
  NSString *exe = info[@"CFBundleExecutable"];
  if (exe) out[@"executable"] = exe;
  NSString *icon = [self iconIn:appPath info:info];
  if (icon) out[@"icon"] = icon;

  // What its main code is.
  NSString *exePath = exe ? [appPath stringByAppendingPathComponent:exe] : nil;
  __block BOOL encrypted = NO, arm64 = NO;
  if (exePath && [fm fileExistsAtPath:exePath]) {
    eachSlice(exePath, NO, ^NSString *(uint8_t *base, uint64_t size) {
      NSDictionary *s = sliceInfo(base, size);
      if (s) arm64 = YES;
      if ([s[@"encrypted"] boolValue]) encrypted = YES;
      return (NSString *)nil;
    });
    out[@"codeStamp"] = sha256File(exePath);
  }
  out[@"encrypted"] = @(encrypted);
  out[@"arm64"] = @(arm64);

  // Web or JS parts that Bayit can run without any code signing.
  NSString *kind = @"native";
  NSString *web = nil;
  for (NSString *rel in @[ @"public/index.html", @"www/index.html" ]) { // Capacitor, Cordova
    if ([fm fileExistsAtPath:[appPath stringByAppendingPathComponent:rel]]) { web = rel; break; }
  }
  if (web) { kind = @"web"; out[@"webEntry"] = web; }
  else if ([fm fileExistsAtPath:[appPath stringByAppendingPathComponent:@"main.jsbundle"]]) kind = @"react-native";
  else if ([fm fileExistsAtPath:[appPath stringByAppendingPathComponent:@"Frameworks/App.framework/flutter_assets"]]) kind = @"flutter";
  out[@"kind"] = kind;

  NSMutableArray *fw = [NSMutableArray array];
  for (NSString *n in [fm contentsOfDirectoryAtPath:[appPath stringByAppendingPathComponent:@"Frameworks"] error:NULL]) [fw addObject:n];
  out[@"frameworks"] = fw;
  NSMutableArray *ext = [NSMutableArray array];
  for (NSString *n in [fm contentsOfDirectoryAtPath:[appPath stringByAppendingPathComponent:@"PlugIns"] error:NULL]) {
    if ([n.pathExtension isEqualToString:@"appex"]) [ext addObject:n];
  }
  out[@"extensions"] = ext;

  // Frameworks with the same name as one of Bayit's own: Bayit's wins, which
  // may not be the version the app was built with.
  NSString *own = [NSBundle.mainBundle.bundlePath stringByAppendingPathComponent:@"Frameworks"];
  NSMutableArray *clash = [NSMutableArray array];
  for (NSString *n in fw) {
    if ([fm fileExistsAtPath:[own stringByAppendingPathComponent:n]] && ![self isGuestFile:n]) [clash addObject:n];
  }
  out[@"clashes"] = clash;

  unsigned long long total = 0;
  NSDirectoryEnumerator *en = [fm enumeratorAtPath:appPath];
  for (NSString *rel in en) {
    (void)rel;
    total += en.fileAttributes.fileSize;
  }
  out[@"size"] = @(total);
  return out;
}

+ (BOOL)isGuestFile:(NSString *)name {
  NSString *list = [NSBundle.mainBundle.bundlePath stringByAppendingPathComponent:@"BayitGuests.plist"];
  NSDictionary *d = [NSDictionary dictionaryWithContentsOfFile:list];
  for (NSDictionary *g in d[@"guests"]) {
    if ([g[@"frameworks"] containsObject:name]) return YES;
  }
  return NO;
}

+ (NSDictionary *)unpack:(NSString *)ipa to:(NSString *)folder {
  ipa = plainPath(ipa);
  folder = plainPath(folder);
  NSFileManager *fm = NSFileManager.defaultManager;
  [fm removeItemAtPath:folder error:NULL];
  NSString *err = [BIZip unzip:ipa to:folder];
  if (err) {
    [fm removeItemAtPath:folder error:NULL];
    return @{ @"ok": @NO, @"error": err };
  }
  NSString *app = [self appIn:folder];
  if (!app) {
    [fm removeItemAtPath:folder error:NULL];
    return @{ @"ok": @NO, @"error": @"no-app-inside" };
  }
  return [self info:app];
}

#pragma mark - Repack

+ (NSDictionary *)installed {
  NSString *list = [NSBundle.mainBundle.bundlePath stringByAppendingPathComponent:@"BayitGuests.plist"];
  NSDictionary *d = [NSDictionary dictionaryWithContentsOfFile:list];
  NSMutableArray *out = [NSMutableArray array];
  NSFileManager *fm = NSFileManager.defaultManager;
  for (NSDictionary *g in d[@"guests"] ?: @[]) {
    NSString *exe = [NSBundle.mainBundle.bundlePath stringByAppendingPathComponent:g[@"executable"] ?: @""];
    NSMutableDictionary *m = [g mutableCopy];
    m[@"present"] = @([fm fileExistsAtPath:exe]);
    [out addObject:m];
  }
  return @{ @"ok": @YES, @"guests": out, @"builtAt": d[@"builtAt"] ?: @0 };
}

/// guests: [{ id, appPath }]. Writes the new .ipa to outPath.
+ (NSDictionary *)repack:(NSArray *)guests options:(NSDictionary *)opts {
  NSFileManager *fm = NSFileManager.defaultManager;
  NSString *outPath = plainPath(opts[@"out"] ?: @"");
  BOOL withExtensions = opts[@"extensions"] ? [opts[@"extensions"] boolValue] : YES;
  if (!outPath.length) return @{ @"ok": @NO, @"error": @"no-output" };

  NSString *work = [NSTemporaryDirectory() stringByAppendingPathComponent:@"bayit-repack"];
  [fm removeItemAtPath:work error:NULL];
  NSString *bayit = [work stringByAppendingPathComponent:NSBundle.mainBundle.bundlePath.lastPathComponent];
  [fm createDirectoryAtPath:work withIntermediateDirectories:YES attributes:nil error:NULL];
  NSError *e = nil;
  if (![fm copyItemAtPath:NSBundle.mainBundle.bundlePath toPath:bayit error:&e]) {
    return @{ @"ok": @NO, @"error": [@"copy-bayit: " stringByAppendingString:e.localizedDescription ?: @""] };
  }
  // Take out what an earlier repack added, and the old signature/receipts.
  NSDictionary *old = [NSDictionary dictionaryWithContentsOfFile:[bayit stringByAppendingPathComponent:@"BayitGuests.plist"]];
  for (NSDictionary *g in old[@"guests"] ?: @[]) {
    for (NSString *rel in g[@"files"] ?: @[]) [fm removeItemAtPath:[bayit stringByAppendingPathComponent:rel] error:NULL];
  }
  for (NSString *rel in @[ @"_CodeSignature", @"SC_Info", @"BayitGuests.plist" ]) {
    [fm removeItemAtPath:[bayit stringByAppendingPathComponent:rel] error:NULL];
  }

  NSString *bayitId = NSBundle.mainBundle.bundleIdentifier ?: @"com.salarypro.app";
  NSMutableArray *record = [NSMutableArray array];
  NSMutableArray *problems = [NSMutableArray array];
  for (NSDictionary *g in guests) {
    NSString *gid = g[@"id"];
    NSString *app = plainPath(g[@"appPath"] ?: @"");
    NSDictionary *info = [NSDictionary dictionaryWithContentsOfFile:[app stringByAppendingPathComponent:@"Info.plist"]];
    NSString *exe = info[@"CFBundleExecutable"];
    if (!gid.length || !info || !exe) { [problems addObject:@{ @"id": gid ?: @"", @"error": @"not-found" }]; continue; }
    NSMutableArray *files = [NSMutableArray array];
    NSMutableArray *addedFw = [NSMutableArray array];

    NSString *fwName = [NSString stringWithFormat:@"BG_%@", gid];
    NSString *fwDir = [NSString stringWithFormat:@"Frameworks/%@.framework", fwName];
    NSString *fwAbs = [bayit stringByAppendingPathComponent:fwDir];
    [fm createDirectoryAtPath:fwAbs withIntermediateDirectories:YES attributes:nil error:NULL];
    NSString *exeDst = [fwAbs stringByAppendingPathComponent:fwName];
    if (![fm copyItemAtPath:[app stringByAppendingPathComponent:exe] toPath:exeDst error:&e]) {
      [problems addObject:@{ @"id": gid, @"error": @"copy-code" }];
      [fm removeItemAtPath:fwAbs error:NULL];
      continue;
    }
    NSString *perr = BIPatchExecutable(exeDst, [@"g" stringByAppendingString:[gid substringToIndex:MIN((NSUInteger)6, gid.length)]]);
    if (perr) {
      [problems addObject:@{ @"id": gid, @"error": perr }];
      [fm removeItemAtPath:fwAbs error:NULL];
      continue;
    }
    NSString *stamp = sha256File([app stringByAppendingPathComponent:exe]);
    NSDictionary *fwInfo = @{
      @"CFBundleExecutable": fwName,
      @"CFBundleIdentifier": [NSString stringWithFormat:@"%@.g%@", bayitId, gid],
      @"CFBundleName": fwName,
      @"CFBundlePackageType": @"FMWK",
      @"CFBundleInfoDictionaryVersion": @"6.0",
      @"CFBundleShortVersionString": @"1.0",
      @"CFBundleVersion": @"1",
      @"MinimumOSVersion": info[@"MinimumOSVersion"] ?: @"16.4",
      @"CFBundleSupportedPlatforms": @[ @"iPhoneOS" ],
    };
    [fwInfo writeToFile:[fwAbs stringByAppendingPathComponent:@"Info.plist"] atomically:YES];
    [files addObject:fwDir];

    // The app's own frameworks and libraries. One with the same name as
    // one already there (Bayit's own, or another app's) gets a new name of
    // the same length, and every library that links to it is changed to match.
    NSString *gfw = [app stringByAppendingPathComponent:@"Frameworks"];
    NSString *ownFw = [bayit stringByAppendingPathComponent:@"Frameworks"];
    NSMutableDictionary *renames = [NSMutableDictionary dictionary];
    NSMutableSet *taken = [NSMutableSet set];
    for (NSString *n in [fm contentsOfDirectoryAtPath:gfw error:NULL]) {
      NSString *src = [gfw stringByAppendingPathComponent:n];
      NSString *name = n;
      if ([fm fileExistsAtPath:[ownFw stringByAppendingPathComponent:n]]) {
        NSString *ext = n.pathExtension, *base = n.stringByDeletingPathExtension;
        NSString *nb = sameLengthName(base, ext, ownFw, taken);
        if (!nb) {
          [problems addObject:@{ @"id": gid, @"error": @"same-name", @"file": n }];
          continue;
        }
        [taken addObject:nb];
        name = ext.length ? [nb stringByAppendingPathExtension:ext] : nb;
        if ([ext isEqualToString:@"framework"]) {
          NSDictionary *fi = [NSDictionary dictionaryWithContentsOfFile:[src stringByAppendingPathComponent:@"Info.plist"]];
          NSString *bin = fi[@"CFBundleExecutable"] ?: base;
          NSString *nbin = [bin isEqualToString:base] ? nb : bin;
          renames[[NSString stringWithFormat:@"%@/%@", n, bin]] = [NSString stringWithFormat:@"%@/%@", name, nbin];
        } else {
          renames[n] = name;
        }
        [problems addObject:@{ @"id": gid, @"error": @"renamed", @"file": n, @"to": name }];
      }
      NSString *dst = [ownFw stringByAppendingPathComponent:name];
      if (![fm copyItemAtPath:src toPath:dst error:NULL]) continue;
      if (![name isEqualToString:n] && [n.pathExtension isEqualToString:@"framework"]) {
        NSString *plist = [dst stringByAppendingPathComponent:@"Info.plist"];
        NSMutableDictionary *fi = [[NSDictionary dictionaryWithContentsOfFile:plist] mutableCopy] ?: [NSMutableDictionary dictionary];
        NSString *base = n.stringByDeletingPathExtension, *nb = name.stringByDeletingPathExtension;
        NSString *bin = fi[@"CFBundleExecutable"] ?: base;
        if ([bin isEqualToString:base]) {
          [fm moveItemAtPath:[dst stringByAppendingPathComponent:bin] toPath:[dst stringByAppendingPathComponent:nb] error:NULL];
          fi[@"CFBundleExecutable"] = nb;
        }
        fi[@"CFBundleIdentifier"] = [NSString stringWithFormat:@"%@.g%@", fi[@"CFBundleIdentifier"] ?: base, gid];
        [fi writeToFile:plist atomically:YES];
      }
      [files addObject:[@"Frameworks" stringByAppendingPathComponent:name]];
      [addedFw addObject:name];
    }

    // Its extensions, as Bayit's own.
    if (withExtensions) {
      NSString *gpl = [app stringByAppendingPathComponent:@"PlugIns"];
      for (NSString *n in [fm contentsOfDirectoryAtPath:gpl error:NULL]) {
        if (![n.pathExtension isEqualToString:@"appex"]) continue;
        NSString *rel = [NSString stringWithFormat:@"PlugIns/BG%@-%@", gid, n];
        NSString *dst = [bayit stringByAppendingPathComponent:rel];
        [fm createDirectoryAtPath:dst.stringByDeletingLastPathComponent withIntermediateDirectories:YES attributes:nil error:NULL];
        if (![fm copyItemAtPath:[gpl stringByAppendingPathComponent:n] toPath:dst error:NULL]) continue;
        NSString *plist = [dst stringByAppendingPathComponent:@"Info.plist"];
        NSMutableDictionary *xi = [[NSDictionary dictionaryWithContentsOfFile:plist] mutableCopy];
        NSString *xid = xi[@"CFBundleIdentifier"] ?: n.stringByDeletingPathExtension;
        NSString *last = [[xid componentsSeparatedByString:@"."].lastObject
                          stringByReplacingOccurrencesOfString:@" " withString:@""];
        xi[@"CFBundleIdentifier"] = [NSString stringWithFormat:@"%@.g%@%@", bayitId, gid, last];
        [xi writeToFile:plist atomically:YES];
        [files addObject:rel];
      }
    }

    // Point the app's code at the renamed libraries.
    if (renames.count) {
      for (NSString *rel in files) {
        for (NSString *f in machOFilesUnder([bayit stringByAppendingPathComponent:rel])) renameLinkedLibraries(f, renames);
      }
    }

    [record addObject:@{
      @"id": gid,
      @"bundleId": info[@"CFBundleIdentifier"] ?: @"",
      @"name": info[@"CFBundleDisplayName"] ?: info[@"CFBundleName"] ?: gid,
      @"executable": [fwDir stringByAppendingPathComponent:fwName],
      @"stamp": stamp,
      @"files": files,
      @"frameworks": addedFw,
    }];
  }

  NSDictionary *list = @{ @"guests": record, @"builtAt": @((long long)(NSDate.date.timeIntervalSince1970 * 1000)) };
  [list writeToFile:[bayit stringByAppendingPathComponent:@"BayitGuests.plist"] atomically:YES];

  [fm createDirectoryAtPath:outPath.stringByDeletingLastPathComponent withIntermediateDirectories:YES attributes:nil error:NULL];
  NSString *err = [BIZip zipFolder:work prefix:@"Payload/" to:outPath];
  [fm removeItemAtPath:work error:NULL];
  if (err) return @{ @"ok": @NO, @"error": err, @"problems": problems };
  unsigned long long size = [[fm attributesOfItemAtPath:outPath error:NULL] fileSize];
  return @{ @"ok": @YES, @"path": outPath, @"size": @(size), @"guests": record, @"problems": problems };
}

#pragma mark - Plists

+ (NSDictionary *)readPlist:(NSString *)path {
  NSData *data = [NSData dataWithContentsOfFile:plainPath(path)];
  if (!data) return @{ @"ok": @NO, @"error": @"read" };
  NSPropertyListFormat fmt;
  id obj = [NSPropertyListSerialization propertyListWithData:data options:0 format:&fmt error:NULL];
  if (!obj) return @{ @"ok": @NO, @"error": @"not-a-plist" };
  id json = [self toJSON:obj];
  NSData *out = [NSJSONSerialization dataWithJSONObject:json options:NSJSONWritingPrettyPrinted | NSJSONWritingSortedKeys error:NULL];
  return @{ @"ok": @YES, @"json": [[NSString alloc] initWithData:out encoding:NSUTF8StringEncoding] ?: @"{}",
            @"binary": @(fmt == NSPropertyListBinaryFormat_v1_0) };
}

// Plist types JSON lacks: dates and data are written as tagged objects
// { "$date": ms } and { "$data": base64 } and turned back on save.
+ (id)toJSON:(id)o {
  if ([o isKindOfClass:NSDictionary.class]) {
    NSMutableDictionary *d = [NSMutableDictionary dictionary];
    [o enumerateKeysAndObjectsUsingBlock:^(id k, id v, BOOL *stop) { d[[k description]] = [self toJSON:v]; }];
    return d;
  }
  if ([o isKindOfClass:NSArray.class]) {
    NSMutableArray *a = [NSMutableArray array];
    for (id v in o) [a addObject:[self toJSON:v]];
    return a;
  }
  if ([o isKindOfClass:NSDate.class]) return @{ @"$date": @((long long)([o timeIntervalSince1970] * 1000)) };
  if ([o isKindOfClass:NSData.class]) return @{ @"$data": [o base64EncodedStringWithOptions:0] };
  return o;
}

+ (id)fromJSON:(id)o {
  if ([o isKindOfClass:NSDictionary.class]) {
    if ([o count] == 1 && o[@"$date"]) return [NSDate dateWithTimeIntervalSince1970:[o[@"$date"] doubleValue] / 1000];
    if ([o count] == 1 && o[@"$data"]) return [[NSData alloc] initWithBase64EncodedString:o[@"$data"] options:0] ?: [NSData data];
    NSMutableDictionary *d = [NSMutableDictionary dictionary];
    [o enumerateKeysAndObjectsUsingBlock:^(id k, id v, BOOL *stop) { d[k] = [self fromJSON:v]; }];
    return d;
  }
  if ([o isKindOfClass:NSArray.class]) {
    NSMutableArray *a = [NSMutableArray array];
    for (id v in o) [a addObject:[self fromJSON:v]];
    return a;
  }
  return o;
}

+ (NSDictionary *)writePlist:(NSDictionary *)req {
  NSString *path = req[@"path"] ?: @"", *json = req[@"json"] ?: @"";
  NSNumber *binary = req[@"binary"] ?: @NO;
  NSData *data = [json dataUsingEncoding:NSUTF8StringEncoding];
  NSError *e = nil;
  id obj = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:&e] : nil;
  if (!obj) return @{ @"ok": @NO, @"error": e.localizedDescription ?: @"bad-json" };
  NSData *out = [NSPropertyListSerialization dataWithPropertyList:[self fromJSON:obj]
                                                          format:binary.boolValue ? NSPropertyListBinaryFormat_v1_0 : NSPropertyListXMLFormat_v1_0
                                                         options:0 error:&e];
  if (!out) return @{ @"ok": @NO, @"error": e.localizedDescription ?: @"plist" };
  if (![out writeToFile:plainPath(path) atomically:YES]) return @{ @"ok": @NO, @"error": @"write" };
  return @{ @"ok": @YES };
}

#pragma mark - Zip, data, bytes

/// { folder, prefix?, out }: zips a folder (an edited app as an .ipa, an
/// app's data as a backup).
+ (NSDictionary *)zip:(NSDictionary *)req {
  NSString *folder = plainPath(req[@"folder"] ?: @""), *out = plainPath(req[@"out"] ?: @"");
  if (![NSFileManager.defaultManager fileExistsAtPath:folder]) return @{ @"ok": @NO, @"error": @"not-found" };
  [NSFileManager.defaultManager createDirectoryAtPath:out.stringByDeletingLastPathComponent withIntermediateDirectories:YES attributes:nil error:NULL];
  NSString *err = [BIZip zipFolder:folder prefix:req[@"prefix"] ?: @"" to:out];
  if (err) return @{ @"ok": @NO, @"error": err };
  return @{ @"ok": @YES, @"path": out, @"size": @([[NSFileManager.defaultManager attributesOfItemAtPath:out error:NULL] fileSize]) };
}

/// { zip, folder, clear? }: unzips into a folder (restoring an app's data).
+ (NSDictionary *)unzip:(NSDictionary *)req {
  NSString *zip = plainPath(req[@"zip"] ?: @""), *folder = plainPath(req[@"folder"] ?: @"");
  NSString *tmp = [folder stringByAppendingString:@".restore"];
  [NSFileManager.defaultManager removeItemAtPath:tmp error:NULL];
  NSString *err = [BIZip unzip:zip to:tmp];
  if (err) {
    [NSFileManager.defaultManager removeItemAtPath:tmp error:NULL];
    return @{ @"ok": @NO, @"error": err };
  }
  if ([req[@"clear"] boolValue]) [NSFileManager.defaultManager removeItemAtPath:folder error:NULL];
  if ([NSFileManager.defaultManager fileExistsAtPath:folder]) {
    for (NSString *n in [NSFileManager.defaultManager contentsOfDirectoryAtPath:tmp error:NULL]) {
      NSString *d = [folder stringByAppendingPathComponent:n];
      [NSFileManager.defaultManager removeItemAtPath:d error:NULL];
      [NSFileManager.defaultManager moveItemAtPath:[tmp stringByAppendingPathComponent:n] toPath:d error:NULL];
    }
    [NSFileManager.defaultManager removeItemAtPath:tmp error:NULL];
  } else {
    [NSFileManager.defaultManager moveItemAtPath:tmp toPath:folder error:NULL];
  }
  return @{ @"ok": @YES };
}

/// { path }: the size of a file or a whole folder.
+ (NSDictionary *)sizeOf:(NSDictionary *)req {
  NSString *path = plainPath(req[@"path"] ?: @"");
  NSFileManager *fm = NSFileManager.defaultManager;
  BOOL dir = NO;
  if (![fm fileExistsAtPath:path isDirectory:&dir]) return @{ @"ok": @YES, @"size": @0 };
  if (!dir) return @{ @"ok": @YES, @"size": @([[fm attributesOfItemAtPath:path error:NULL] fileSize]) };
  unsigned long long total = 0;
  NSDirectoryEnumerator *en = [fm enumeratorAtPath:path];
  for (NSString *rel in en) {
    (void)rel;
    total += en.fileAttributes.fileSize;
  }
  return @{ @"ok": @YES, @"size": @(total) };
}

/// { path, offset, length }: bytes of a file as base64 (for the hex view).
+ (NSDictionary *)readBytes:(NSDictionary *)req {
  NSString *path = plainPath(req[@"path"] ?: @"");
  NSFileHandle *fh = [NSFileHandle fileHandleForReadingAtPath:path];
  if (!fh) return @{ @"ok": @NO, @"error": @"read" };
  unsigned long long size = [fh seekToEndOfFile];
  unsigned long long off = MIN((unsigned long long)[req[@"offset"] longLongValue], size);
  [fh seekToFileOffset:off];
  NSData *d = [fh readDataOfLength:(NSUInteger)MIN([req[@"length"] unsignedLongLongValue], (unsigned long long)1 << 20)];
  [fh closeFile];
  return @{ @"ok": @YES, @"base64": [d base64EncodedStringWithOptions:0] ?: @"", @"size": @(size), @"offset": @(off) };
}

/// { path, offset, base64 }: writes bytes in place (the hex view's edits).
+ (NSDictionary *)writeBytes:(NSDictionary *)req {
  NSString *path = plainPath(req[@"path"] ?: @"");
  NSData *d = [[NSData alloc] initWithBase64EncodedString:req[@"base64"] ?: @"" options:0];
  NSFileHandle *fh = [NSFileHandle fileHandleForUpdatingAtPath:path];
  if (!fh || !d) return @{ @"ok": @NO, @"error": @"write" };
  [fh seekToFileOffset:(unsigned long long)[req[@"offset"] longLongValue]];
  [fh writeData:d];
  [fh synchronizeFile];
  [fh closeFile];
  return @{ @"ok": @YES };
}

@end
