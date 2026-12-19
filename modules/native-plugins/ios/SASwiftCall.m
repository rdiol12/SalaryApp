// Any Swift function, by name, with nothing compiled.
//
// The Objective-C bridge (SARuntime.m) can't reach code that is Swift only.
// This file can: it finds a Swift function among a library's exported names,
// asks the phone's own Swift runtime for the types it needs, and calls the
// function through its address (SASwiftCore.h).
//
// The app has to describe the call (what each argument is, what comes back),
// because nothing in the binary says so in a form that can be trusted for
// every case. async functions answer later, through an event. Limits: 16
// whole-number values (8 for async) and 8 floating point values per call.
//
// Requests arrive through SARuntime (ops swiftFind, swiftName, swiftType, swiftWitness, swiftCall).

#import <Foundation/Foundation.h>
#import <stdlib.h>
#ifndef SA_HAS_MACHO
#define SA_HAS_MACHO __APPLE__
#endif
#if SA_HAS_MACHO
#import <mach-o/dyld.h>
#import <mach-o/loader.h>
#import <mach-o/nlist.h>
#endif
#import "SASwiftCore.h"

@interface SARuntime : NSObject
+ (id)jsonFrom:(id)o depth:(int)depth;
+ (id)objectFrom:(id)v error:(NSError **)error;
+ (void)markInflight:(NSString *)what;
+ (void)clearInflight;
+ (void)emit:(NSDictionary *)event;
@end

@interface SASwiftCall : NSObject
+ (id)run:(NSDictionary *)req error:(NSError **)error;
@end

static NSError *SASwiftError(NSString *text) {
  return [NSError errorWithDomain:@"SARuntime" code:2 userInfo:@{NSLocalizedDescriptionKey: text}];
}

static NSArray<NSString *> *SAStrings(id v) {
  if ([v isKindOfClass:[NSString class]]) return @[v];
  NSMutableArray *out = [NSMutableArray array];
  if ([v isKindOfClass:[NSArray class]]) for (id x in v) if ([x isKindOfClass:[NSString class]]) [out addObject:x];
  return out;
}

// The first of the candidate names that the Swift runtime knows.
static const void *SATypeFrom(id names, NSString **found) {
  static NSMutableDictionary<NSString *, NSValue *> *cache;
  if (!cache) cache = [NSMutableDictionary dictionary];
  for (NSString *name in SAStrings(names)) {
    NSValue *hit = cache[name];
    const void *type = hit ? hit.pointerValue : NULL;
    if (!type) {
      // Only what a mangled type name can hold.
      NSCharacterSet *bad = [[NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$"] invertedSet];
      if (name.length == 0 || name.length > 400 || [name rangeOfCharacterFromSet:bad].location != NSNotFound) continue;
      type = SATypeByMangledName(name.UTF8String);
      if (type) cache[name] = [NSValue valueWithPointer:type];
    }
    if (type) {
      if (found) *found = name;
      return type;
    }
  }
  return NULL;
}

static BOOL SAIsSwiftSymbol(NSString *s) {
  if (![s isKindOfClass:[NSString class]] || s.length < 4 || s.length > 1000) return NO;
  if (![s hasPrefix:@"$s"] && ![s hasPrefix:@"$S"]) return NO;
  NSCharacterSet *bad = [[NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$."] invertedSet];
  return [s rangeOfCharacterFromSet:bad].location == NSNotFound;
}

static const void *SAWitnessFrom(const void *type, id protocols) {
  for (NSString *name in SAStrings(protocols)) {
    if (!SAIsSwiftSymbol(name) || ![name hasSuffix:@"Mp"]) continue;
    void *descriptor = SASwiftSymbol(name.UTF8String);
    if (!descriptor) continue;
    return SAWitness(type, descriptor);
  }
  return NULL;
}

static NSString *SADemangled(NSString *symbol) {
  char *text = SADemangle(symbol.UTF8String);
  if (!text) return nil;
  NSString *out = [NSString stringWithUTF8String:text];
  free(text);
  return out;
}

// A JS value, as Swift's type T, written at "dest". Uses the same casting
// that "as? T" does, so NSString becomes String, NSNumber Int, NSArray [T]...
static BOOL SACastToSwift(id object, const void *type, void *dest) {
  typedef bool (*Fn)(void *, void *, const void *, const void *, size_t);
  static Fn cast;
  static const void *anyObject;
  if (!cast) cast = (Fn)SASwiftSymbol("swift_dynamicCast");
  if (!anyObject) anyObject = SATypeByMangledName("yXl");
  if (!cast || !anyObject || !object) return NO;
  void *source = (__bridge void *)object;
  return cast(dest, &source, anyObject, type, 0);
}

// A Swift value as an object: String is NSString, Int NSNumber, [T] NSArray,
// Data NSData; a type with no such twin comes back boxed, and can be passed on.
static id SABridgeToObject(void *value, const void *type) {
  static void *fn;
  if (!fn) fn = SASwiftSymbol("$ss27_bridgeAnythingToObjectiveCyyXlxlF");
  if (!fn) return nil;
  SACall c;
  memset(&c, 0, sizeof c);
  SAPushInt(&c, (uintptr_t)value);
  SAPushInt(&c, (uintptr_t)type);
  void *error = NULL;
  SAWords r = SACallWords(fn, &c, &error);
  return (__bridge_transfer id)(void *)r.w[0];
}

#pragma mark Finding functions

#if SA_HAS_MACHO
typedef struct {
  __unsafe_unretained NSMutableArray *out;
  __unsafe_unretained NSString *query;
  __unsafe_unretained NSString *image;
  NSUInteger limit;
  long scanned;
} SAFindState;

static bool SAFindVisit(const char *name, void *info) {
  SAFindState *st = info;
  if (name[0] != '_' || name[1] != '$' || (name[2] != 's' && name[2] != 'S')) return true;
  if (++st->scanned > 600000) return false;
  @autoreleasepool {
    NSString *symbol = [NSString stringWithUTF8String:name + 1];
    NSString *text = symbol ? SADemangled(symbol) : nil;
    // Twins and helpers of a function (async function pointer...) aren't functions to call.
    if (!text || [symbol hasSuffix:@"Tu"] || [symbol hasSuffix:@"Tq"]) return true;
    if (st->query.length && [text rangeOfString:st->query options:NSCaseInsensitiveSearch].location == NSNotFound) return true;
    [st->out addObject:@{@"symbol": symbol, @"name": text, @"image": st->image}];
  }
  return st->out.count < st->limit;
}

// The exported names of one loaded library.
static void SAFindInImage(const struct mach_header *mh, intptr_t slide, SAFindState *st) {
  if (mh->magic != MH_MAGIC_64) return;
  const struct mach_header_64 *header = (const struct mach_header_64 *)mh;
  const struct load_command *cmd = (const struct load_command *)(header + 1);
  const struct segment_command_64 *linkedit = NULL;
  uint32_t offset = 0, size = 0;
  for (uint32_t i = 0; i < header->ncmds; i++) {
    if (cmd->cmd == LC_SEGMENT_64) {
      const struct segment_command_64 *seg = (const struct segment_command_64 *)cmd;
      if (strcmp(seg->segname, SEG_LINKEDIT) == 0) linkedit = seg;
    } else if (cmd->cmd == LC_DYLD_EXPORTS_TRIE) {
      const struct linkedit_data_command *d = (const struct linkedit_data_command *)cmd;
      offset = d->dataoff;
      size = d->datasize;
    } else if (cmd->cmd == LC_DYLD_INFO || cmd->cmd == LC_DYLD_INFO_ONLY) {
      const struct dyld_info_command *d = (const struct dyld_info_command *)cmd;
      if (d->export_size) {
        offset = d->export_off;
        size = d->export_size;
      }
    }
    cmd = (const struct load_command *)((const char *)cmd + cmd->cmdsize);
  }
  if (!linkedit || !size || offset < linkedit->fileoff) return;
  const uint8_t *trie = (const uint8_t *)(uintptr_t)(linkedit->vmaddr + (uint64_t)slide + offset - linkedit->fileoff);
  SAWalkExportTrie(trie, size, SAFindVisit, st);
}
#endif

#if SA_HAS_MACHO
// SalaryApp's own functions aren't exported, but the app's symbol list may
// still name them (when the build didn't strip it). visit gets each Swift
// symbol and its address, and returns false to stop.
static void SAWalkSymbols(const struct mach_header *mh, intptr_t slide, bool (^visit)(const char *name, void *address)) {
  if (mh->magic != MH_MAGIC_64) return;
  const struct mach_header_64 *header = (const struct mach_header_64 *)mh;
  const struct load_command *cmd = (const struct load_command *)(header + 1);
  const struct segment_command_64 *linkedit = NULL;
  const struct symtab_command *symtab = NULL;
  for (uint32_t i = 0; i < header->ncmds; i++) {
    if (cmd->cmd == LC_SEGMENT_64) {
      const struct segment_command_64 *seg = (const struct segment_command_64 *)cmd;
      if (strcmp(seg->segname, SEG_LINKEDIT) == 0) linkedit = seg;
    } else if (cmd->cmd == LC_SYMTAB) {
      symtab = (const struct symtab_command *)cmd;
    }
    cmd = (const struct load_command *)((const char *)cmd + cmd->cmdsize);
  }
  if (!linkedit || !symtab || symtab->symoff < linkedit->fileoff || symtab->stroff < linkedit->fileoff) return;
  uintptr_t base = (uintptr_t)(linkedit->vmaddr + (uint64_t)slide - linkedit->fileoff);
  const struct nlist_64 *list = (const struct nlist_64 *)(base + symtab->symoff);
  const char *strings = (const char *)(base + symtab->stroff);
  for (uint32_t i = 0; i < symtab->nsyms; i++) {
    const struct nlist_64 *n = &list[i];
    if ((n->n_type & N_STAB) || (n->n_type & N_TYPE) != N_SECT || n->n_un.n_strx >= symtab->strsize) continue;
    const char *name = strings + n->n_un.n_strx;
    if (name[0] != '_' || name[1] != '$' || (name[2] != 's' && name[2] != 'S')) continue;
    if (!visit(name + 1, (void *)(uintptr_t)(n->n_value + (uint64_t)slide))) return;
  }
}

static BOOL SAIsOwnImage(const char *path) {
  NSString *bundle = [NSBundle mainBundle].bundlePath;
  return path && bundle.length && [[NSString stringWithUTF8String:path] hasPrefix:bundle];
}
#endif

static void *SAResolve(NSString *symbol) {
  void *fn = SASwiftSymbol(symbol.UTF8String);
  if (fn) return fn;
#if SA_HAS_MACHO
  static NSMutableDictionary<NSString *, NSValue *> *known;
  if (!known) known = [NSMutableDictionary dictionary];
  if (known[symbol]) return known[symbol].pointerValue;
  __block void *found = NULL;
  const char *want = symbol.UTF8String;
  uint32_t n = _dyld_image_count();
  for (uint32_t i = 0; i < n && !found; i++) {
    if (!SAIsOwnImage(_dyld_get_image_name(i))) continue;
    SAWalkSymbols(_dyld_get_image_header(i), _dyld_get_image_vmaddr_slide(i), ^bool(const char *name, void *address) {
      if (strcmp(name, want) != 0) return true;
      found = address;
      return false;
    });
  }
  if (found) known[symbol] = [NSValue valueWithPointer:found];
  return found;
#else
  return NULL;
#endif
}

static id SAFind(NSDictionary *req, NSError **error) {
#if SA_HAS_MACHO
  NSString *image = [req[@"image"] isKindOfClass:[NSString class]] ? req[@"image"] : @"";
  NSString *query = [req[@"query"] isKindOfClass:[NSString class]] ? req[@"query"] : @"";
  NSUInteger limit = MIN(MAX([req[@"limit"] integerValue], 1), 500);
  NSMutableArray *out = [NSMutableArray array];
  uint32_t n = _dyld_image_count();
  for (uint32_t i = 0; i < n && out.count < limit; i++) {
    const char *path = _dyld_get_image_name(i);
    if (!path) continue;
    NSString *last = [NSString stringWithUTF8String:path].lastPathComponent;
    BOOL own = SAIsOwnImage(path);
    // With no library named: SalaryApp's own code and the frameworks packed with it.
    BOOL match = image.length ? [last rangeOfString:image options:NSCaseInsensitiveSearch].location != NSNotFound : own;
    if (!match) continue;
    SAFindState st = { out, query, last, limit, 0 };
    NSUInteger before = out.count;
    SAFindInImage(_dyld_get_image_header(i), _dyld_get_image_vmaddr_slide(i), &st);
    if (own && out.count == before) {
      // Nothing exported: read the symbol list instead.
      __block long scanned = 0;
      SAWalkSymbols(_dyld_get_image_header(i), _dyld_get_image_vmaddr_slide(i), ^bool(const char *name, void *address) {
        if (++scanned > 600000) return false;
        // Twins and helpers of a function aren't functions to call.
        size_t len = strlen(name);
        if (len > 2 && name[len - 2] == 'T') return true;
        @autoreleasepool {
          NSString *symbol = [NSString stringWithUTF8String:name];
          NSString *text = symbol ? SADemangled(symbol) : nil;
          if (!text) return true;
          if (query.length && [text rangeOfString:query options:NSCaseInsensitiveSearch].location == NSNotFound) return true;
          [out addObject:@{@"symbol": symbol, @"name": text, @"image": last}];
        }
        return out.count < limit;
      });
    }
  }
  return out;
#else
  *error = SASwiftError(@"Swift search needs an iPhone");
  return nil;
#endif
}

#pragma mark Calling

// What has to be cleaned up after a call: values made for it.
@interface SASwiftTemp : NSObject
@property (nonatomic) void *buffer;
@property (nonatomic) const void *type;
@end
@implementation SASwiftTemp
@end

static void *SAAllocValue(const void *type) {
  void *p = NULL;
  size_t align = MAX(SATypeAlign(type), (size_t)16);
  size_t size = MAX(SATypeStride(type), (size_t)32);
  if (posix_memalign(&p, align, (size + align - 1) / align * align) != 0) return NULL;
  memset(p, 0, size);
  return p;
}

static NSString *SAPassOf(NSDictionary *d, const void *type) {
  NSString *pass = [d[@"pass"] isKindOfClass:[NSString class]] ? d[@"pass"] : @"";
  if ([pass isEqualToString:@"direct"] || [pass isEqualToString:@"indirect"] || [pass isEqualToString:@"doubles"]) return pass;
  // Swift passes a value in registers when it fits in four of them.
  return SATypeSize(type) <= 4 * sizeof(uintptr_t) ? @"direct" : @"indirect";
}

static BOOL SAPushArg(SACall *call, NSDictionary *a, NSMutableArray<SASwiftTemp *> *temps, NSMutableArray *keep, BOOL isSelf, NSError **error) {
  if (![a isKindOfClass:[NSDictionary class]]) { *error = SASwiftError(@"Bad argument"); return NO; }
  NSString *k = [a[@"k"] description];
  id v = a[@"v"];
  NSMutableArray<NSNumber *> *ints = [NSMutableArray array];
  NSMutableArray<NSNumber *> *doubles = [NSMutableArray array];
  BOOL isFloat = NO;
  if ([k isEqualToString:@"int"]) {
    // A string keeps all 64 bits ("18446744073709551615").
    uintptr_t n = [v isKindOfClass:[NSString class]] ? (uintptr_t)strtoull([v UTF8String], NULL, 0) : (uintptr_t)[v longLongValue];
    [ints addObject:@(n)];
  } else if ([k isEqualToString:@"bool"]) {
    [ints addObject:@([v boolValue] ? 1 : 0)];
  } else if ([k isEqualToString:@"double"]) {
    [doubles addObject:@([v doubleValue])];
  } else if ([k isEqualToString:@"float"]) {
    [doubles addObject:@([v doubleValue])];
    isFloat = YES;
  } else if ([k isEqualToString:@"string"]) {
    const void *type = SATypeByMangledName("SS");
    uintptr_t words[2] = {0, 0};
    NSString *text = [v isKindOfClass:[NSString class]] ? v : [v description] ?: @"";
    if (!type || !SAMakeString(text.UTF8String, words)) { *error = SASwiftError(@"Swift strings aren't available"); return NO; }
    SASwiftTemp *t = [SASwiftTemp new];
    t.buffer = SAAllocValue(type);
    t.type = type;
    memcpy(t.buffer, words, sizeof words);
    [temps addObject:t];
    [ints addObject:@(words[0])];
    [ints addObject:@(words[1])];
  } else if ([k isEqualToString:@"object"]) {
    id o = [SARuntime objectFrom:v error:error];
    if (*error) return NO;
    if (o) [keep addObject:o];
    [ints addObject:@((uintptr_t)(__bridge void *)o)];
  } else if ([k isEqualToString:@"type"]) {
    const void *type = SATypeFrom(a[@"type"], NULL);
    if (!type) { *error = SASwiftError([NSString stringWithFormat:@"No Swift type named %@", [SAStrings(a[@"type"]).firstObject description]]); return NO; }
    [ints addObject:@((uintptr_t)type)];
  } else if ([k isEqualToString:@"witness"]) {
    const void *type = SATypeFrom(a[@"type"], NULL);
    const void *w = type ? SAWitnessFrom(type, a[@"protocol"]) : NULL;
    if (!w) { *error = SASwiftError([NSString stringWithFormat:@"%@ doesn't follow %@", [SAStrings(a[@"type"]).firstObject description], [SAStrings(a[@"protocol"]).firstObject description]]); return NO; }
    [ints addObject:@((uintptr_t)w)];
  } else if ([k isEqualToString:@"value"]) {
    const void *type = SATypeFrom(a[@"type"], NULL);
    if (!type) { *error = SASwiftError([NSString stringWithFormat:@"No Swift type named %@", [SAStrings(a[@"type"]).firstObject description]]); return NO; }
    id o = [SARuntime objectFrom:v error:error];
    if (*error) return NO;
    SASwiftTemp *t = [SASwiftTemp new];
    t.buffer = SAAllocValue(type);
    t.type = type;
    if (!t.buffer || !SACastToSwift(o, type, t.buffer)) {
      free(t.buffer);
      *error = SASwiftError([NSString stringWithFormat:@"The value can't become %@", [SAStrings(a[@"type"]).firstObject description]]);
      return NO;
    }
    [temps addObject:t];
    NSString *pass = SAPassOf(a, type);
    size_t size = SATypeSize(type);
    if ([pass isEqualToString:@"indirect"]) {
      [ints addObject:@((uintptr_t)t.buffer)];
    } else if (size > 4 * sizeof(uintptr_t)) {
      *error = SASwiftError(@"A value this big is passed by address (pass: \"indirect\")");
      return NO;
    } else if ([pass isEqualToString:@"doubles"]) {
      for (size_t i = 0; i < size / sizeof(double); i++) [doubles addObject:@(((double *)t.buffer)[i])];
    } else {
      for (size_t i = 0; i < (size + sizeof(uintptr_t) - 1) / sizeof(uintptr_t); i++) [ints addObject:@(((uintptr_t *)t.buffer)[i])];
    }
  } else {
    *error = SASwiftError([NSString stringWithFormat:@"Unknown kind of argument: %@", k]);
    return NO;
  }
  if (isSelf) {
    // "self" travels in its own register, and that holds one word.
    if (ints.count != 1 || doubles.count) { *error = SASwiftError(@"self must be one word: an object, a type, or a value passed by address. A bigger self goes last in args."); return NO; }
    call->context = (void *)(uintptr_t)ints[0].unsignedLongLongValue;
    return YES;
  }
  for (NSNumber *n in ints) {
    if (!SAPushInt(call, (uintptr_t)n.unsignedLongLongValue)) { *error = SASwiftError(@"Too many arguments (16 whole-number values at most)"); return NO; }
  }
  for (NSNumber *n in doubles) {
    BOOL ok = isFloat ? SAPushFloat(call, n.floatValue) : SAPushDouble(call, n.doubleValue);
    if (!ok) { *error = SASwiftError(@"Too many decimal arguments (8 at most)"); return NO; }
  }
  return YES;
}

// A function's address: an exported one by name, or one of SalaryApp's own from its symbol list.
static void *SAResolve(NSString *symbol);

// One call, from the request to the answer.
@interface SASwiftPlan : NSObject {
 @public
  SACall call;
  SAAsyncCall async;
}
@property (nonatomic) void *fn;
@property (nonatomic, copy) NSString *text;
@property (nonatomic, copy) NSString *callback;
@property (nonatomic, copy) NSString *owner;
@property (nonatomic) NSMutableArray<SASwiftTemp *> *temps;
@property (nonatomic) NSMutableArray *keep;
@property (nonatomic, copy) NSString *resultKind;
@property (nonatomic, copy) NSString *resultPass;
@property (nonatomic) const void *resultType;
@property (nonatomic) void *resultBuffer;
@property (nonatomic) BOOL owned;
@property (nonatomic) BOOL throws;
@property (nonatomic) BOOL isAsync;
@end

@implementation SASwiftPlan

- (void)cleanup:(BOOL)destroy {
  for (SASwiftTemp *t in self.temps) {
    if (destroy) SADestroyValue(t.buffer, t.type);
    free(t.buffer);
  }
  [self.temps removeAllObjects];
}

// What came back, as JSON for the app.
- (id)finish:(SAWords)words doubles:(SADoubles)doubles thrown:(void *)thrown error:(NSError **)error {
  [self cleanup:!self.owned];
  NSString *rk = self.resultKind;
  void *rbuf = self.resultBuffer;
  const void *rtype = self.resultType;
  self.resultBuffer = NULL;
  if (thrown) {
    // A thrown Swift error is also an NSError.
    NSError *e = (__bridge_transfer NSError *)thrown;
    free(rbuf);
    NSString *why = [e isKindOfClass:[NSError class]] ? [NSString stringWithFormat:@"%@ (%@ %ld)", e.localizedDescription, e.domain, (long)e.code] : @"error";
    *error = SASwiftError([NSString stringWithFormat:@"Swift threw: %@", why]);
    return nil;
  }
  if ([rk isEqualToString:@"void"]) return [NSNull null];
  if ([rk isEqualToString:@"int"]) return @((long long)(intptr_t)words.w[0]);
  if ([rk isEqualToString:@"uint"]) return [NSString stringWithFormat:@"%llu", (unsigned long long)words.w[0]];
  if ([rk isEqualToString:@"bool"]) return (words.w[0] & 1) ? @YES : @NO;
  if ([rk isEqualToString:@"double"]) return @(doubles.d[0]);
  if ([rk isEqualToString:@"float"]) {
    float f = 0;
    memcpy(&f, &doubles.d[0], sizeof f);
    return @(f);
  }
  if ([rk isEqualToString:@"object"]) {
    id o = (__bridge_transfer id)(void *)words.w[0];
    return [SARuntime jsonFrom:o depth:0];
  }
  if (rtype && rbuf) {
    BOOL indirect = [self.resultPass isEqualToString:@"indirect"];
    if ([self.resultPass isEqualToString:@"doubles"]) memcpy(rbuf, doubles.d, MIN(SATypeSize(rtype), sizeof doubles.d));
    else if (!indirect) memcpy(rbuf, words.w, MIN(SATypeSize(rtype), sizeof words.w));
    id o = SABridgeToObject(rbuf, rtype);
    SADestroyValue(rbuf, rtype);
    free(rbuf);
    return [SARuntime jsonFrom:o depth:0];
  }
  free(rbuf);
  *error = SASwiftError([NSString stringWithFormat:@"Unknown kind of result: %@", rk]);
  return nil;
}

@end

static SASwiftPlan *SAMakePlan(NSDictionary *req, NSError **error) {
  NSString *symbol = req[@"symbol"];
  if (!SAIsSwiftSymbol(symbol)) { *error = SASwiftError(@"A Swift function is named by its symbol ($s...). swift.find gives it."); return nil; }
  SASwiftPlan *plan = [SASwiftPlan new];
  plan.text = SADemangled(symbol) ?: symbol;
  void *twin = SAResolve([symbol stringByAppendingString:@"Tu"]);
  plan.isAsync = twin != NULL;
  if (plan.isAsync) {
    void *fn = NULL;
    uint32_t size = 0;
    SAAsyncInfo(twin, &fn, &size);
    plan.fn = fn;
    plan->async.fn = fn;
    plan->async.contextSize = size;
  } else {
    plan.fn = SAResolve(symbol);
  }
  if (!plan.fn) { *error = SASwiftError([NSString stringWithFormat:@"No Swift function with the symbol %@", symbol]); return nil; }
  if ([req[@"callback"] isKindOfClass:[NSString class]]) plan.callback = req[@"callback"];
  if (plan.isAsync && !plan.callback.length) { *error = SASwiftError(@"An async Swift function needs somewhere to answer"); return nil; }
  // An initializer takes ownership of what it is given; everything else only borrows.
  plan.owned = [req[@"owned"] isKindOfClass:[NSNumber class]] ? [req[@"owned"] boolValue] : [plan.text rangeOfString:@"init("].location != NSNotFound;
  plan.throws = [plan.text rangeOfString:@" throws"].location != NSNotFound;
  plan.temps = [NSMutableArray array];
  plan.keep = [NSMutableArray array];

  NSArray *args = [req[@"args"] isKindOfClass:[NSArray class]] ? req[@"args"] : @[];
  for (NSUInteger i = 0; i < args.count; i++) {
    if (!SAPushArg(&plan->call, args[i], plan.temps, plan.keep, NO, error)) {
      *error = SASwiftError([NSString stringWithFormat:@"Argument %lu: %@", (unsigned long)i + 1, (*error).localizedDescription]);
      [plan cleanup:YES];
      return nil;
    }
  }
  if ([req[@"self"] isKindOfClass:[NSDictionary class]] && !SAPushArg(&plan->call, req[@"self"], plan.temps, plan.keep, YES, error)) {
    [plan cleanup:YES];
    return nil;
  }

  NSDictionary *ret = [req[@"returns"] isKindOfClass:[NSDictionary class]] ? req[@"returns"] : @{@"k": @"void"};
  plan.resultKind = [ret[@"k"] description];
  if ([plan.resultKind isEqualToString:@"string"]) plan.resultType = SATypeByMangledName("SS");
  if ([plan.resultKind isEqualToString:@"value"]) {
    plan.resultType = SATypeFrom(ret[@"type"], NULL);
    if (!plan.resultType) {
      *error = SASwiftError([NSString stringWithFormat:@"No Swift type named %@", [SAStrings(ret[@"type"]).firstObject description]]);
      [plan cleanup:YES];
      return nil;
    }
    NSString *pass = SAPassOf(ret, plan.resultType);
    if (![pass isEqualToString:@"indirect"] && SATypeSize(plan.resultType) > 4 * sizeof(uintptr_t)) pass = @"indirect";
    plan.resultPass = pass;
  }
  if (plan.resultType) {
    plan.resultBuffer = SAAllocValue(plan.resultType);
    if ([plan.resultPass isEqualToString:@"indirect"]) plan->call.indirect = plan.resultBuffer;
  }
  return plan;
}

// An async call is over (on some thread of Swift's): the answer goes to the app as an event.
static void SAAsyncFinished(SAAsyncCall *st) {
  SASwiftPlan *plan = (__bridge_transfer SASwiftPlan *)st->info;
  dispatch_async(dispatch_get_main_queue(), ^{
    NSError *e = nil;
    id value = [plan finish:plan->async.words doubles:plan->async.doubles thrown:plan.throws ? plan->async.error : NULL error:&e];
    NSDictionary *answer = e ? @{@"ok": @NO, @"error": e.localizedDescription ?: @"Error"} : @{@"ok": @YES, @"value": value ?: [NSNull null]};
    [SARuntime emit:@{@"callback": plan.callback ?: @"", @"args": @[answer]}];
  });
}

static id SACallSwift(NSDictionary *req, NSError **error) {
  SASwiftPlan *plan = SAMakePlan(req, error);
  if (!plan) return nil;
  BOOL fp = [plan.resultKind isEqualToString:@"double"] || [plan.resultKind isEqualToString:@"float"] || [plan.resultPass isEqualToString:@"doubles"];

  if (plan.isAsync) {
    // Registers only, and a big result's address goes first, as a normal argument.
    SAAsyncCall *a = &plan->async;
    int n = 0;
    if (plan->call.indirect) a->ints[n++] = (uintptr_t)plan->call.indirect;
    if (plan->call.ni + n > SA_ASYNC_INTS) {
      [plan cleanup:YES];
      free(plan.resultBuffer);
      *error = SASwiftError(@"Too many arguments for an async function (8 registers at most)");
      return nil;
    }
    for (int i = 0; i < plan->call.ni; i++) a->ints[n++] = plan->call.ints[i];
    memcpy(a->fps, plan->call.fps, sizeof a->fps);
    a->context = plan->call.context;
    a->done = SAAsyncFinished;
    a->info = (__bridge_retained void *)plan;
    if (!SAAsyncStart(a)) {
      (void)(__bridge_transfer SASwiftPlan *)a->info;
      [plan cleanup:YES];
      free(plan.resultBuffer);
      *error = SASwiftError(@"Swift's async runtime isn't available");
      return nil;
    }
    return @{@"__swiftPending": @YES};
  }

  void *thrown = NULL;
  SAWords words = {{0, 0, 0, 0}};
  SADoubles doubles = {{0, 0, 0, 0}};
  [SARuntime markInflight:[NSString stringWithFormat:@"swift %@", plan.text]];
  if (fp) doubles = SACallDoubles(plan.fn, &plan->call, &thrown);
  else words = SACallWords(plan.fn, &plan->call, &thrown);
  [SARuntime clearInflight];
  return [plan finish:words doubles:doubles thrown:thrown error:error];
}

@implementation SASwiftCall

+ (id)run:(NSDictionary *)req error:(NSError **)error {
  NSString *op = req[@"op"];
  if (!SASwiftSymbol("swift_getTypeByMangledNameInContext")) { *error = SASwiftError(@"The Swift runtime isn't available"); return nil; }
  if ([op isEqualToString:@"swiftFind"]) return SAFind(req, error);
  if ([op isEqualToString:@"swiftType"]) {
    NSString *found = nil;
    const void *type = SATypeFrom(req[@"type"], &found);
    if (!type) return [NSNull null];
    // A class's first word is its own class (a pointer); other kinds have a small number there.
    uintptr_t kind = *(const uintptr_t *)type;
    return @{
      @"isClass": @(kind == 0 || kind > 0x7FF),
      @"mangled": found ?: @"",
      @"size": @(SATypeSize(type)),
      @"stride": @(SATypeStride(type)),
      @"plain": @(SATypeIsPlainData(type)),
      @"registers": @(SATypeSize(type) <= 4 * sizeof(uintptr_t)),
    };
  }
  if ([op isEqualToString:@"swiftWitness"]) {
    const void *type = SATypeFrom(req[@"type"], NULL);
    return (type && SAWitnessFrom(type, req[@"protocol"])) ? @YES : @NO;
  }
  if ([op isEqualToString:@"swiftName"]) {
    NSString *symbol = req[@"symbol"];
    if (!SAIsSwiftSymbol(symbol)) return [NSNull null];
    NSString *text = SADemangled(symbol);
    if (!text || !SAResolve(symbol)) return [NSNull null];
    return @{@"name": text, @"async": @(SAResolve([symbol stringByAppendingString:@"Tu"]) != NULL)};
  }
  if ([op isEqualToString:@"swiftCall"]) return SACallSwift(req, error);
  *error = SASwiftError([NSString stringWithFormat:@"Unknown op %@", op]);
  return nil;
}

@end
