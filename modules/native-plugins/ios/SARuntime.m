// The native bridge for apps in "האפליקציות שלי": calls any Objective-C class
// or method by name while SalaryApp runs, through the Objective-C runtime
// (NSInvocation). Nothing is compiled or loaded, so iOS code signing is not
// involved: this is the same runtime UIKit itself uses.
//
// One entry point, JSON text in and out (called from NativePluginsModule.swift):
//   +[SARuntime handle:@"{\"op\":\"call\", ...}"]  ->  {"ok":true,"value":...} | {"ok":false,"error":"..."}
//
// Ops:
//   call     {target, selector, args}        target: {"class":"UIDevice"} | {"ref":"o3"}
//   new      {class, init, args}              alloc + init in one step (init defaults to "init")
//   get/set  {target, key, value}             key-value coding
//   methods  {class}                          instance and class methods, and properties
//   exists   {class}
//   symbol   {name}                           a global object constant, such as AVMediaTypeVideo
//   release  {refs:[...]}  /  releaseAll
//   block    {callback, shape}               a block (callback) the phone can call: shape lists its
//                                            arguments, such as "@" or "B@" (up to 4 objects/integers
//                                            and 4 doubles); each call is sent as an event
//   delegate {callback, protocols, selectors, returns?, types?}
//                                            an object that answers a delegate protocol; each call
//                                            of one of its selectors is sent as an event
//   loadFramework {name}                     loads an Apple system framework (MapKit, CoreMotion, ...)
//   lastCrash                                what was running if SalaryApp crashed during a call
//
// Values: strings, numbers, booleans, null, arrays and dictionaries pass as
// JSON. Other objects stay here and go back as {"__ref","class","description"};
// pass {"__ref":"o3"} to use one again, and {"__class":"NSString"} for a class.
// Structs CGRect, CGPoint, CGSize, NSRange and UIEdgeInsets are dictionaries;
// any other struct comes back as {"__struct", "__bytes", "values"?} and can be
// passed back as is, or as {"values":[...]} when its fields are all numbers.
// An NSError ** argument passed as null is filled, and a failed call (nil / NO)
// becomes an error with its message. Objective-C exceptions come back as errors.
#import <Foundation/Foundation.h>
#import <CoreGraphics/CoreGraphics.h>
#import <objc/runtime.h>
#import <dlfcn.h>

@interface SARuntime : NSObject
+ (NSString *)handle:(NSString *)json;
+ (void)setEmitter:(id)block;
+ (id)objectForRef:(NSString *)ref;
+ (id)jsonFrom:(id)o depth:(int)depth;
+ (id)jsonFromBuffer:(void *)buf type:(const char *)type selector:(NSString *)sel;
+ (BOOL)fill:(void *)buf type:(const char *)type value:(id)v keep:(NSMutableArray *)keep error:(NSError **)error;
+ (void)emit:(NSDictionary *)event;
+ (void)markInflight:(NSString *)what;
+ (void)clearInflight;
@end

// Swift-only functions by name (SASwiftCall.m).
@interface SASwiftCall : NSObject
+ (id)run:(NSDictionary *)req error:(NSError **)error;
@end

typedef struct { CGFloat top, left, bottom, right; } SAEdgeInsets;

static void (^sEmit)(NSString *json);
static NSMutableDictionary<NSString *, id> *sObjects;
static NSUInteger sNext;
static NSLock *sLock;
static NSString *sOwner;  // the app making the current request, for the crash guard

static NSError *SAError(NSString *text) {
  return [NSError errorWithDomain:@"SARuntime" code:1 userInfo:@{NSLocalizedDescriptionKey: text}];
}

// Skips qualifiers (const, in, out, ...) at the start of a type encoding.
static const char *SAType(const char *t) {
  while (*t && strchr("rnNoORV", *t)) t++;
  return t;
}

// The fields of a flat struct of numbers ("{CMAcceleration=ddd}" -> "ddd"), or nil.
static NSString *SAFlatFields(const char *t) {
  const char *eq = strchr(t, '=');
  if (!eq) return nil;
  NSMutableString *f = [NSMutableString string];
  for (const char *c = eq + 1; *c && *c != '}'; c++) {
    if (!strchr("cCsSiIlLqQfdB", *c)) return nil;
    [f appendFormat:@"%c", *c];
  }
  return f.length ? f : nil;
}

static size_t SAFieldSize(char c) {
  char enc[2] = { c, 0 };
  NSUInteger size = 0, align = 0;
  NSGetSizeAndAlignment(enc, &size, &align);
  return size;
}

// Where the crash guard notes the call that is running.
static NSString *SAInflightPath(void) {
  NSString *dir = NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject ?: NSTemporaryDirectory();
  return [dir stringByAppendingPathComponent:@"salaryapp-native-inflight.json"];
}

@implementation SARuntime

+ (void)initialize {
  if (self == [SARuntime class]) {
    sObjects = [NSMutableDictionary dictionary];
    sLock = [NSLock new];
  }
}

+ (NSString *)keep:(id)obj {
  [sLock lock];
  // The same object keeps the same ref.
  NSString *found = nil;
  for (NSString *k in sObjects) if (sObjects[k] == obj) { found = k; break; }
  if (!found) {
    found = [NSString stringWithFormat:@"o%lu", (unsigned long)++sNext];
    sObjects[found] = obj;
  }
  [sLock unlock];
  return found;
}

+ (id)objectForRef:(NSString *)ref {
  [sLock lock];
  id o = sObjects[ref];
  [sLock unlock];
  return o;
}

#pragma mark JSON -> Objective-C

+ (id)objectFrom:(id)v error:(NSError **)error {
  if (v == nil || v == [NSNull null]) return nil;
  if ([v isKindOfClass:[NSDictionary class]]) {
    NSDictionary *d = v;
    if ([d[@"__ref"] isKindOfClass:[NSString class]]) {
      id o = [self objectForRef:d[@"__ref"]];
      if (!o && error) *error = SAError([NSString stringWithFormat:@"The object %@ was released", d[@"__ref"]]);
      return o;
    }
    if ([d[@"__class"] isKindOfClass:[NSString class]]) {
      Class c = NSClassFromString(d[@"__class"]);
      if (!c && error) *error = SAError([NSString stringWithFormat:@"No class named %@", d[@"__class"]]);
      return c;
    }
    if (d[@"__date"]) return [NSDate dateWithTimeIntervalSince1970:[d[@"__date"] doubleValue] / 1000.0];
    if ([d[@"__data"] isKindOfClass:[NSString class]]) return [[NSData alloc] initWithBase64EncodedString:d[@"__data"] options:0];
    NSMutableDictionary *out = [NSMutableDictionary dictionary];
    for (id k in d) {
      id x = [self objectFrom:d[k] error:error];
      if (error && *error) return nil;
      out[k] = x ?: [NSNull null];
    }
    return out;
  }
  if ([v isKindOfClass:[NSArray class]]) {
    NSMutableArray *out = [NSMutableArray array];
    for (id x in v) {
      id o = [self objectFrom:x error:error];
      if (error && *error) return nil;
      [out addObject:o ?: [NSNull null]];
    }
    return out;
  }
  return v;
}

static double SANum(id v) {
  if ([v isKindOfClass:[NSNumber class]] || [v isKindOfClass:[NSString class]]) return [v doubleValue];
  return 0;
}

// Writes one argument into buf (at least `size` bytes) for the given type.
+ (BOOL)fill:(void *)buf type:(const char *)type value:(id)v keep:(NSMutableArray *)keep error:(NSError **)error {
  const char *t = SAType(type);
  BOOL isNull = (v == nil || v == [NSNull null]);
  switch (*t) {
    case '@': {
      id o = [self objectFrom:v error:error];
      if (error && *error) return NO;
      if (o) [keep addObject:o];
      __unsafe_unretained id u = o;
      memcpy(buf, &u, sizeof(id));
      return YES;
    }
    case '#': {
      Class c = Nil;
      if ([v isKindOfClass:[NSString class]]) c = NSClassFromString(v);
      else c = (Class)[self objectFrom:v error:error];
      memcpy(buf, &c, sizeof(Class));
      return YES;
    }
    case ':': {
      SEL s = isNull ? NULL : NSSelectorFromString([v description]);
      memcpy(buf, &s, sizeof(SEL));
      return YES;
    }
    case 'c': { char x = (char)SANum(v); if ([v isKindOfClass:[NSNumber class]]) x = [v charValue]; memcpy(buf, &x, sizeof x); return YES; }
    case 'C': { unsigned char x = (unsigned char)SANum(v); memcpy(buf, &x, sizeof x); return YES; }
    case 's': { short x = (short)SANum(v); memcpy(buf, &x, sizeof x); return YES; }
    case 'S': { unsigned short x = (unsigned short)SANum(v); memcpy(buf, &x, sizeof x); return YES; }
    case 'i': { int x = (int)SANum(v); memcpy(buf, &x, sizeof x); return YES; }
    case 'I': { unsigned int x = (unsigned int)SANum(v); memcpy(buf, &x, sizeof x); return YES; }
    case 'l': { long x = (long)SANum(v); memcpy(buf, &x, sizeof x); return YES; }
    case 'L': { unsigned long x = (unsigned long)SANum(v); memcpy(buf, &x, sizeof x); return YES; }
    case 'q': { long long x = (long long)SANum(v); memcpy(buf, &x, sizeof x); return YES; }
    case 'Q': { unsigned long long x = (unsigned long long)SANum(v); memcpy(buf, &x, sizeof x); return YES; }
    case 'f': { float x = (float)SANum(v); memcpy(buf, &x, sizeof x); return YES; }
    case 'd': { double x = SANum(v); memcpy(buf, &x, sizeof x); return YES; }
    case 'B': { bool x = [v respondsToSelector:@selector(boolValue)] ? [v boolValue] : NO; memcpy(buf, &x, sizeof x); return YES; }
    case '*': {
      const char *s = isNull ? NULL : [[v description] UTF8String];
      if (!isNull) [keep addObject:[v description]];
      memcpy(buf, &s, sizeof s);
      return YES;
    }
    case '^': {
      // Only null pointers. An NSError ** gets a slot, read after the call.
      if (!isNull) { if (error) *error = SAError(@"Pointer arguments can only be null"); return NO; }
      void *p = NULL;
      if (t[1] == '@') {
        NSMutableData *slot = [NSMutableData dataWithLength:sizeof(void *)];
        [keep addObject:@{@"__outSlot": slot}];
        p = slot.mutableBytes;
      }
      memcpy(buf, &p, sizeof p);
      return YES;
    }
    case '{': {
      NSDictionary *d = [v isKindOfClass:[NSDictionary class]] ? v : @{};
      if (strncmp(t, "{CGRect", 7) == 0) {
        CGRect r = CGRectMake(SANum(d[@"x"]), SANum(d[@"y"]), SANum(d[@"width"]), SANum(d[@"height"]));
        memcpy(buf, &r, sizeof r);
      } else if (strncmp(t, "{CGPoint", 8) == 0) {
        CGPoint p = CGPointMake(SANum(d[@"x"]), SANum(d[@"y"]));
        memcpy(buf, &p, sizeof p);
      } else if (strncmp(t, "{CGSize", 7) == 0) {
        CGSize s = CGSizeMake(SANum(d[@"width"]), SANum(d[@"height"]));
        memcpy(buf, &s, sizeof s);
      } else if (strncmp(t, "{_NSRange", 9) == 0) {
        NSRange r = NSMakeRange((NSUInteger)SANum(d[@"location"]), (NSUInteger)SANum(d[@"length"]));
        memcpy(buf, &r, sizeof r);
      } else if (strncmp(t, "{UIEdgeInsets", 13) == 0 || strncmp(t, "{NSDirectionalEdgeInsets", 24) == 0) {
        SAEdgeInsets e = { SANum(d[@"top"]), SANum(d[@"left"] ?: d[@"leading"]), SANum(d[@"bottom"]), SANum(d[@"right"] ?: d[@"trailing"]) };
        memcpy(buf, &e, sizeof e);
      } else {
        NSUInteger size = 0, align = 0;
        NSGetSizeAndAlignment(t, &size, &align);
        NSString *fields = SAFlatFields(t);
        if ([d[@"__bytes"] isKindOfClass:[NSString class]]) {
          // A struct that came from an earlier call, passed back.
          NSData *bytes = [[NSData alloc] initWithBase64EncodedString:d[@"__bytes"] options:0];
          if (bytes.length != size) { if (error) *error = SAError(@"The struct has the wrong size"); return NO; }
          memcpy(buf, bytes.bytes, size);
        } else if (fields && ([d[@"values"] isKindOfClass:[NSArray class]] || [v isKindOfClass:[NSArray class]])) {
          NSArray *vals = [v isKindOfClass:[NSArray class]] ? v : d[@"values"];
          size_t off = 0;
          for (NSUInteger i = 0; i < fields.length; i++) {
            char c = (char)[fields characterAtIndex:i];
            size_t fs = SAFieldSize(c);
            off = (off + fs - 1) / fs * fs;
            id x = i < vals.count ? vals[i] : @0;
            if (![self fill:(char *)buf + off type:(char[]){c, 0} value:x keep:keep error:error]) return NO;
            off += fs;
          }
        } else {
          if (error) *error = SAError([NSString stringWithFormat:@"Unsupported struct argument %s: pass back one you got, or {values:[...]}", t]);
          return NO;
        }
      }
      return YES;
    }
    default:
      if (error) *error = SAError([NSString stringWithFormat:@"Unsupported argument type %s", t]);
      return NO;
  }
}

#pragma mark Objective-C -> JSON

+ (id)jsonFrom:(id)o depth:(int)depth {
  if (o == nil || o == [NSNull null]) return [NSNull null];
  if (object_isClass(o)) return @{@"__class": NSStringFromClass(o)};
  if ([o isKindOfClass:[NSString class]]) return [o copy];
  if ([o isKindOfClass:[NSNumber class]]) {
    if (o == (__bridge id)kCFBooleanTrue || o == (__bridge id)kCFBooleanFalse) return o;
    double d = [o doubleValue];
    return (isnan(d) || isinf(d)) ? [NSNull null] : o;
  }
  if ([o isKindOfClass:[NSDate class]]) return @{@"__date": @([o timeIntervalSince1970] * 1000.0)};
  if ([o isKindOfClass:[NSURL class]]) return [o absoluteString];
  if ([o isKindOfClass:[NSData class]] && [o length] <= 1024 * 1024) return @{@"__data": [o base64EncodedStringWithOptions:0]};
  if (depth < 4 && [o isKindOfClass:[NSArray class]] && [o count] <= 2000) {
    NSMutableArray *out = [NSMutableArray array];
    for (id x in o) [out addObject:[self jsonFrom:x depth:depth + 1]];
    return out;
  }
  if (depth < 4 && [o isKindOfClass:[NSSet class]] && [o count] <= 2000) return [self jsonFrom:[o allObjects] depth:depth];
  if (depth < 4 && [o isKindOfClass:[NSDictionary class]] && [o count] <= 2000) {
    BOOL plainKeys = YES;
    for (id k in o) if (![k isKindOfClass:[NSString class]]) { plainKeys = NO; break; }
    if (plainKeys) {
      NSMutableDictionary *out = [NSMutableDictionary dictionary];
      for (NSString *k in o) out[k] = [self jsonFrom:o[k] depth:depth + 1];
      return out;
    }
  }
  NSString *desc = @"";
  @try { desc = [[o description] description] ?: @""; } @catch (__unused NSException *e) {}
  if (desc.length > 300) desc = [[desc substringToIndex:300] stringByAppendingString:@"…"];
  return @{@"__ref": [self keep:o], @"class": NSStringFromClass([o class]) ?: @"?", @"description": desc};
}

+ (id)jsonFromBuffer:(void *)buf type:(const char *)type selector:(NSString *)sel {
  const char *t = SAType(type);
  switch (*t) {
    case 'v': return [NSNull null];
    case '@': {
      void *p = NULL;
      memcpy(&p, buf, sizeof p);
      if (!p) return [NSNull null];
      // alloc / new / copy / mutableCopy hand over a retained object.
      BOOL owned = [sel hasPrefix:@"alloc"] || [sel hasPrefix:@"new"] || [sel hasPrefix:@"copy"] || [sel hasPrefix:@"mutableCopy"];
      id o = owned ? (__bridge_transfer id)p : (__bridge id)p;
      return [self jsonFrom:o depth:0];
    }
    case '#': { Class c; memcpy(&c, buf, sizeof c); return c ? @{@"__class": NSStringFromClass(c)} : [NSNull null]; }
    case ':': { SEL s; memcpy(&s, buf, sizeof s); return s ? NSStringFromSelector(s) : [NSNull null]; }
    case 'c': { char x; memcpy(&x, buf, sizeof x); return @(x); }
    case 'C': { unsigned char x; memcpy(&x, buf, sizeof x); return @(x); }
    case 's': { short x; memcpy(&x, buf, sizeof x); return @(x); }
    case 'S': { unsigned short x; memcpy(&x, buf, sizeof x); return @(x); }
    case 'i': { int x; memcpy(&x, buf, sizeof x); return @(x); }
    case 'I': { unsigned int x; memcpy(&x, buf, sizeof x); return @(x); }
    case 'l': { long x; memcpy(&x, buf, sizeof x); return @(x); }
    case 'L': { unsigned long x; memcpy(&x, buf, sizeof x); return @(x); }
    case 'q': { long long x; memcpy(&x, buf, sizeof x); return @(x); }
    case 'Q': { unsigned long long x; memcpy(&x, buf, sizeof x); return @(x); }
    case 'f': { float x; memcpy(&x, buf, sizeof x); return (isnan(x) || isinf(x)) ? [NSNull null] : @(x); }
    case 'd': { double x; memcpy(&x, buf, sizeof x); return (isnan(x) || isinf(x)) ? [NSNull null] : @(x); }
    case 'B': { bool x; memcpy(&x, buf, sizeof x); return @(x); }
    case '*': { char *s; memcpy(&s, buf, sizeof s); return s ? [NSString stringWithUTF8String:s] ?: [NSNull null] : [NSNull null]; }
    case '{': {
      if (strncmp(t, "{CGRect", 7) == 0) { CGRect r; memcpy(&r, buf, sizeof r); return @{@"x": @(r.origin.x), @"y": @(r.origin.y), @"width": @(r.size.width), @"height": @(r.size.height)}; }
      if (strncmp(t, "{CGPoint", 8) == 0) { CGPoint p; memcpy(&p, buf, sizeof p); return @{@"x": @(p.x), @"y": @(p.y)}; }
      if (strncmp(t, "{CGSize", 7) == 0) { CGSize s; memcpy(&s, buf, sizeof s); return @{@"width": @(s.width), @"height": @(s.height)}; }
      if (strncmp(t, "{_NSRange", 9) == 0) { NSRange r; memcpy(&r, buf, sizeof r); return @{@"location": @(r.location), @"length": @(r.length)}; }
      if (strncmp(t, "{UIEdgeInsets", 13) == 0) { SAEdgeInsets e; memcpy(&e, buf, sizeof e); return @{@"top": @(e.top), @"left": @(e.left), @"bottom": @(e.bottom), @"right": @(e.right)}; }
      NSUInteger size = 0, align = 0;
      NSGetSizeAndAlignment(t, &size, &align);
      NSMutableDictionary *out = [@{@"__struct": [NSString stringWithUTF8String:t],
                                    @"__bytes": [[NSData dataWithBytes:buf length:size] base64EncodedStringWithOptions:0]} mutableCopy];
      NSString *fields = SAFlatFields(t);
      if (fields) {
        NSMutableArray *vals = [NSMutableArray array];
        size_t off = 0;
        for (NSUInteger i = 0; i < fields.length; i++) {
          char c = (char)[fields characterAtIndex:i];
          size_t fs = SAFieldSize(c);
          off = (off + fs - 1) / fs * fs;
          [vals addObject:[self jsonFromBuffer:(char *)buf + off type:(char[]){c, 0} selector:@""]];
          off += fs;
        }
        out[@"values"] = vals;
      }
      return out;
    }
    default:
      return @{@"__unsupported": [NSString stringWithUTF8String:t]};
  }
}

#pragma mark Calls

+ (id)targetFrom:(id)spec error:(NSError **)error {
  if (![spec isKindOfClass:[NSDictionary class]]) { *error = SAError(@"Missing target"); return nil; }
  if ([spec[@"class"] isKindOfClass:[NSString class]]) {
    Class c = NSClassFromString(spec[@"class"]);
    if (!c) *error = SAError([NSString stringWithFormat:@"No class named %@", spec[@"class"]]);
    return c;
  }
  if ([spec[@"ref"] isKindOfClass:[NSString class]]) {
    id o = [self objectForRef:spec[@"ref"]];
    if (!o) *error = SAError([NSString stringWithFormat:@"The object %@ was released", spec[@"ref"]]);
    return o;
  }
  *error = SAError(@"Missing target");
  return nil;
}

// Sends sel to target. When initTarget is set, sel is an init method and
// target was just allocated (see op "new").
+ (id)send:(id)target selector:(NSString *)selName args:(NSArray *)args isInit:(BOOL)isInit error:(NSError **)error {
  SEL sel = NSSelectorFromString(selName);
  if (!isInit && ([selName hasPrefix:@"init"] || [selName isEqualToString:@"dealloc"] || [selName isEqualToString:@"release"] || [selName isEqualToString:@"autorelease"] || [selName isEqualToString:@"retain"])) {
    *error = SAError([NSString stringWithFormat:@"Use new(...) for %@", selName]);
    return nil;
  }
  if (![target respondsToSelector:sel]) {
    *error = SAError([NSString stringWithFormat:@"%@ does not respond to %@", object_isClass(target) ? NSStringFromClass(target) : NSStringFromClass([target class]), selName]);
    return nil;
  }
  NSMethodSignature *sig = [target methodSignatureForSelector:sel];
  if (!sig) { *error = SAError([NSString stringWithFormat:@"No signature for %@", selName]); return nil; }
  NSUInteger want = sig.numberOfArguments - 2;
  if (args.count != want) {
    *error = SAError([NSString stringWithFormat:@"%@ takes %lu arguments, got %lu", selName, (unsigned long)want, (unsigned long)args.count]);
    return nil;
  }
  NSInvocation *inv = [NSInvocation invocationWithMethodSignature:sig];
  inv.target = target;
  inv.selector = sel;
  NSMutableArray *keep = [NSMutableArray array];
  for (NSUInteger i = 0; i < want; i++) {
    const char *type = [sig getArgumentTypeAtIndex:i + 2];
    NSUInteger size = 0, align = 0;
    NSGetSizeAndAlignment(type, &size, &align);
    NSMutableData *buf = [NSMutableData dataWithLength:MAX(size, 16)];
    [keep addObject:buf];
    if (![self fill:buf.mutableBytes type:type value:args[i] keep:keep error:error]) {
      NSString *why = *error ? (*error).localizedDescription : @"Bad argument";
      *error = SAError([NSString stringWithFormat:@"Argument %lu: %@", (unsigned long)i + 1, why]);
      return nil;
    }
    [inv setArgument:buf.mutableBytes atIndex:i + 2];
  }
  const char *rtype = sig.methodReturnType;
  NSUInteger rsize = 0, ralign = 0;
  NSGetSizeAndAlignment(rtype, &rsize, &ralign);
  NSMutableData *rbuf = [NSMutableData dataWithLength:MAX(rsize, 16)];
  // Crash guard: if SalaryApp dies inside this call, the next launch knows which app did it.
  NSString *what = [NSString stringWithFormat:@"%@ %@", object_isClass(target) ? NSStringFromClass(target) : NSStringFromClass([target class]), selName];
  NSData *mark = [NSJSONSerialization dataWithJSONObject:@{@"owner": sOwner ?: @"", @"call": what} options:0 error:nil];
  [mark writeToFile:SAInflightPath() atomically:NO];
  @try {
    [inv invoke];
  } @catch (NSException *e) {
    [[NSFileManager defaultManager] removeItemAtPath:SAInflightPath() error:nil];
    *error = SAError([NSString stringWithFormat:@"%@: %@", e.name, e.reason ?: @""]);
    return nil;
  }
  [[NSFileManager defaultManager] removeItemAtPath:SAInflightPath() error:nil];
  if (sig.methodReturnLength > 0) [inv getReturnValue:rbuf.mutableBytes];
  // An init method returns a retained object.
  id result = [self jsonFromBuffer:rbuf.mutableBytes type:rtype selector:isInit ? @"new" : selName];
  // A failed call (nil / NO / 0) that filled an NSError ** becomes an error.
  BOOL failed = result == [NSNull null] || ([result isKindOfClass:[NSNumber class]] && [result doubleValue] == 0);
  if (failed) {
    for (id k in keep) {
      if (![k isKindOfClass:[NSDictionary class]] || !k[@"__outSlot"]) continue;
      void *p = *(void **)[k[@"__outSlot"] mutableBytes];
      if (!p) continue;
      id e = (__bridge id)p;
      if ([e isKindOfClass:[NSError class]]) {
        *error = SAError([e localizedDescription] ?: @"Error");
        return nil;
      }
    }
  }
  return result;
}

+ (NSDictionary *)methodsOf:(Class)cls {
  NSMutableArray *inst = [NSMutableArray array], *stat = [NSMutableArray array], *props = [NSMutableArray array];
  unsigned int n = 0;
  Method *m = class_copyMethodList(cls, &n);
  for (unsigned int i = 0; i < n; i++) [inst addObject:NSStringFromSelector(method_getName(m[i]))];
  free(m);
  m = class_copyMethodList(object_getClass(cls), &n);
  for (unsigned int i = 0; i < n; i++) [stat addObject:NSStringFromSelector(method_getName(m[i]))];
  free(m);
  objc_property_t *p = class_copyPropertyList(cls, &n);
  for (unsigned int i = 0; i < n; i++) [props addObject:[NSString stringWithUTF8String:property_getName(p[i])]];
  free(p);
  Class sup = class_getSuperclass(cls);
  return @{
    @"class": NSStringFromClass(cls),
    @"superclass": sup ? NSStringFromClass(sup) : [NSNull null],
    @"instanceMethods": [inst sortedArrayUsingSelector:@selector(compare:)],
    @"classMethods": [stat sortedArrayUsingSelector:@selector(compare:)],
    @"properties": [props sortedArrayUsingSelector:@selector(compare:)],
  };
}

// The crash guard's note, for calls made outside this file.
+ (void)markInflight:(NSString *)what {
  NSData *mark = [NSJSONSerialization dataWithJSONObject:@{@"owner": sOwner ?: @"", @"call": what ?: @""} options:0 error:nil];
  [mark writeToFile:SAInflightPath() atomically:NO];
}

+ (void)clearInflight {
  [[NSFileManager defaultManager] removeItemAtPath:SAInflightPath() error:nil];
}

+ (id)run:(NSDictionary *)req error:(NSError **)error {
  NSString *op = req[@"op"];
  if ([op isKindOfClass:[NSString class]] && [op hasPrefix:@"swift"]) return [SASwiftCall run:req error:error];
  NSArray *args = [req[@"args"] isKindOfClass:[NSArray class]] ? req[@"args"] : @[];
  if ([op isEqualToString:@"call"]) {
    id target = [self targetFrom:req[@"target"] error:error];
    if (!target) return nil;
    return [self send:target selector:[req[@"selector"] description] args:args isInit:NO error:error];
  }
  if ([op isEqualToString:@"new"]) {
    Class cls = NSClassFromString([req[@"class"] description]);
    if (!cls) { *error = SAError([NSString stringWithFormat:@"No class named %@", req[@"class"]]); return nil; }
    NSString *init = [req[@"init"] isKindOfClass:[NSString class]] ? req[@"init"] : @"init";
    if (![init hasPrefix:@"init"]) { *error = SAError(@"The initializer must start with init"); return nil; }
    id obj = [cls alloc];
    // init consumes the allocated object and returns a retained one.
    CFBridgingRetain(obj);
    return [self send:obj selector:init args:args isInit:YES error:error];
  }
  if ([op isEqualToString:@"get"] || [op isEqualToString:@"set"]) {
    id target = [self targetFrom:req[@"target"] error:error];
    if (!target) return nil;
    NSString *key = [req[@"key"] description];
    @try {
      if ([op isEqualToString:@"get"]) return [self jsonFrom:[target valueForKey:key] depth:0];
      id v = [self objectFrom:req[@"value"] error:error];
      if (*error) return nil;
      [target setValue:v forKey:key];
      return [NSNull null];
    } @catch (NSException *e) {
      *error = SAError([NSString stringWithFormat:@"%@: %@", e.name, e.reason ?: @""]);
      return nil;
    }
  }
  if ([op isEqualToString:@"methods"]) {
    Class cls = NSClassFromString([req[@"class"] description]);
    if (!cls) { *error = SAError([NSString stringWithFormat:@"No class named %@", req[@"class"]]); return nil; }
    return [self methodsOf:cls];
  }
  if ([op isEqualToString:@"exists"]) return @(NSClassFromString([req[@"class"] description]) != nil);
  if ([op isEqualToString:@"block"]) return [self makeBlock:req error:error];
  if ([op isEqualToString:@"delegate"]) return [self makeDelegate:req error:error];
  if ([op isEqualToString:@"loadFramework"]) {
    NSString *name = [req[@"name"] description];
    NSRegularExpression *ok = [NSRegularExpression regularExpressionWithPattern:@"^[A-Za-z0-9]{2,60}$" options:0 error:nil];
    if ([ok numberOfMatchesInString:name options:0 range:NSMakeRange(0, name.length)] != 1) { *error = SAError(@"Bad framework name"); return nil; }
    NSString *path = [NSString stringWithFormat:@"/System/Library/Frameworks/%@.framework/%@", name, name];
    if (!dlopen(path.UTF8String, RTLD_NOW | RTLD_GLOBAL)) {
      const char *e = dlerror();
      *error = SAError([NSString stringWithFormat:@"Could not load %@: %s", name, e ? e : "unknown"]);
      return nil;
    }
    return @YES;
  }
  if ([op isEqualToString:@"lastCrash"]) {
    NSData *d = [NSData dataWithContentsOfFile:SAInflightPath()];
    if (!d) return [NSNull null];
    [[NSFileManager defaultManager] removeItemAtPath:SAInflightPath() error:nil];
    return [NSJSONSerialization JSONObjectWithData:d options:0 error:nil] ?: [NSNull null];
  }
  if ([op isEqualToString:@"symbol"]) {
    NSString *name = [req[@"name"] description];
    // Only names that look like Apple's object constants (FooBarKey, AVMediaTypeVideo).
    NSRegularExpression *ok = [NSRegularExpression regularExpressionWithPattern:@"^[A-Z][A-Za-z0-9_]{2,80}$" options:0 error:nil];
    if ([ok numberOfMatchesInString:name options:0 range:NSMakeRange(0, name.length)] != 1) { *error = SAError(@"Bad symbol name"); return nil; }
    __unsafe_unretained id *p = (__unsafe_unretained id *)dlsym(RTLD_DEFAULT, name.UTF8String);
    if (!p) { *error = SAError([NSString stringWithFormat:@"No symbol named %@", name]); return nil; }
    return [self jsonFrom:*p depth:0];
  }
  if ([op isEqualToString:@"release"]) {
    [sLock lock];
    for (id r in ([req[@"refs"] isKindOfClass:[NSArray class]] ? req[@"refs"] : @[])) [sObjects removeObjectForKey:[r description]];
    [sLock unlock];
    return [NSNull null];
  }
  if ([op isEqualToString:@"releaseAll"]) {
    [sLock lock];
    [sObjects removeAllObjects];
    [sLock unlock];
    return [NSNull null];
  }
  *error = SAError([NSString stringWithFormat:@"Unknown op %@", op]);
  return nil;
}

+ (NSString *)reply:(NSDictionary *)d {
  NSData *data = nil;
  @try {
    data = [NSJSONSerialization dataWithJSONObject:d options:NSJSONWritingFragmentsAllowed error:nil];
  } @catch (__unused NSException *e) {}
  if (!data) return @"{\"ok\":false,\"error\":\"The answer could not be turned into JSON\"}";
  return [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
}

+ (void)setEmitter:(id)block {
  sEmit = [block copy];
}

+ (void)emit:(NSDictionary *)event {
  void (^e)(NSString *) = sEmit;
  if (e) e([self reply:event]);
}

// A block the phone can call. All arguments are read as 4 integer/pointer
// registers and 4 floating point registers (that's how arm64 passes them),
// then picked by the shape: @ object, B bool, c char, i/l/q integer,
// I/L/Q unsigned, d double, f float.
+ (id)makeBlock:(NSDictionary *)req error:(NSError **)error {
  NSString *cb = [req[@"callback"] description];
  NSString *shape = [req[@"shape"] isKindOfClass:[NSString class]] ? req[@"shape"] : @"";
  NSUInteger ints = 0, floats = 0;
  for (NSUInteger i = 0; i < shape.length; i++) {
    unichar c = [shape characterAtIndex:i];
    if (c == 'd' || c == 'f') floats++;
    else if (c < 128 && strchr("@BciIlLqQ", (char)c)) ints++;
    else { *error = SAError([NSString stringWithFormat:@"Unknown shape letter %C (use @ B c i l q I L Q d f)", c]); return nil; }
  }
  if (ints > 4 || floats > 4) { *error = SAError(@"A block can take up to 4 objects/integers and 4 doubles"); return nil; }
  if (cb.length == 0) { *error = SAError(@"Missing callback"); return nil; }
  NSString *shapeCopy = [shape copy];
  void (^block)(void *, void *, void *, void *, double, double, double, double) =
    ^(void *a0, void *a1, void *a2, void *a3, double d0, double d1, double d2, double d3) {
      void *ps[4] = { a0, a1, a2, a3 };
      double ds[4] = { d0, d1, d2, d3 };
      NSUInteger pi = 0, di = 0;
      NSMutableArray *args = [NSMutableArray array];
      @autoreleasepool {
        for (NSUInteger i = 0; i < shapeCopy.length; i++) {
          unichar c = [shapeCopy characterAtIndex:i];
          switch (c) {
            case '@': [args addObject:[SARuntime jsonFrom:(__bridge id)ps[pi++] depth:0]]; break;
            case 'B': case 'c': [args addObject:@(((uintptr_t)ps[pi++] & 0xff) != 0)]; break;
            case 'i': [args addObject:@((int)(intptr_t)ps[pi++])]; break;
            case 'I': [args addObject:@((unsigned int)(uintptr_t)ps[pi++])]; break;
            case 'l': case 'q': [args addObject:@((long long)(intptr_t)ps[pi++])]; break;
            case 'L': case 'Q': [args addObject:@((unsigned long long)(uintptr_t)ps[pi++])]; break;
            case 'd': { double x = ds[di++]; [args addObject:(isnan(x) || isinf(x)) ? [NSNull null] : @(x)]; break; }
            case 'f': { double raw = ds[di++]; float x; memcpy(&x, &raw, sizeof x); [args addObject:(isnan(x) || isinf(x)) ? [NSNull null] : @(x)]; break; }
          }
        }
        [SARuntime emit:@{@"callback": cb, @"args": args}];
      }
    };
  id heap = [block copy];
  return @{@"__ref": [self keep:heap], @"class": @"NSBlock", @"description": [NSString stringWithFormat:@"block(%@)", shape]};
}

+ (id)makeDelegate:(NSDictionary *)req error:(NSError **)error {
  Class cls = NSClassFromString(@"SADelegate");
  NSMutableArray *protocols = [NSMutableArray array];
  for (id name in ([req[@"protocols"] isKindOfClass:[NSArray class]] ? req[@"protocols"] : @[])) {
    Protocol *p = objc_getProtocol([[name description] UTF8String]);
    if (!p) { *error = SAError([NSString stringWithFormat:@"No protocol named %@ (load its framework first)", name]); return nil; }
    [protocols addObject:p];
  }
  NSArray *selectors = [req[@"selectors"] isKindOfClass:[NSArray class]] ? req[@"selectors"] : @[];
  NSString *cb = [req[@"callback"] description];
  if (cb.length == 0 || selectors.count == 0) { *error = SAError(@"Missing callback or selectors"); return nil; }
  id d = [cls new];
  [d setValue:cb forKey:@"callback"];
  [d setValue:protocols forKey:@"protocols"];
  [d setValue:[NSSet setWithArray:[selectors valueForKey:@"description"]] forKey:@"selectors"];
  [d setValue:([req[@"returns"] isKindOfClass:[NSDictionary class]] ? req[@"returns"] : @{}) forKey:@"returns"];
  [d setValue:([req[@"types"] isKindOfClass:[NSDictionary class]] ? req[@"types"] : @{}) forKey:@"types"];
  // Every selector needs a signature, from a protocol or from "types".
  for (NSString *sel in selectors) {
    if (![d methodSignatureForSelector:NSSelectorFromString(sel)]) {
      *error = SAError([NSString stringWithFormat:@"%@ is not in these protocols; give its types", sel]);
      return nil;
    }
  }
  return [self jsonFrom:d depth:0];
}

+ (NSString *)handle:(NSString *)json {
  NSDictionary *req = [NSJSONSerialization JSONObjectWithData:[json dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
  if (![req isKindOfClass:[NSDictionary class]]) return [self reply:@{@"ok": @NO, @"error": @"Bad request"}];
  NSString *owner = [req[@"owner"] isKindOfClass:[NSString class]] ? req[@"owner"] : @"";
  __block id value = nil;
  __block NSError *error = nil;
  void (^work)(void) = ^{
    @autoreleasepool {
      @try {
        NSError *e = nil;
        sOwner = owner;
        value = [self run:req error:&e];
        error = e;
      } @catch (NSException *ex) {
        error = SAError([NSString stringWithFormat:@"%@: %@", ex.name, ex.reason ?: @""]);
      }
    }
  };
  // UIKit wants the main thread; {"main": false} runs on the caller's thread.
  BOOL main = ![req[@"main"] isEqual:@NO];
  if (!main || [NSThread isMainThread]) work();
  else dispatch_sync(dispatch_get_main_queue(), work);
  if (error) return [self reply:@{@"ok": @NO, @"error": error.localizedDescription ?: @"Error"}];
  return [self reply:@{@"ok": @YES, @"value": value ?: [NSNull null]}];
}

@end

// An object that answers a delegate protocol for an app: each call of one of
// its selectors becomes an event; a return value comes from "returns" (or 0 / nil).
@interface SADelegate : NSObject
@property (nonatomic, copy) NSString *callback;
@property (nonatomic, strong) NSArray *protocols;
@property (nonatomic, strong) NSSet<NSString *> *selectors;
@property (nonatomic, strong) NSDictionary *returns;
@property (nonatomic, strong) NSDictionary *types;
@end

@implementation SADelegate

- (BOOL)respondsToSelector:(SEL)s {
  return [self.selectors containsObject:NSStringFromSelector(s)] || [super respondsToSelector:s];
}

- (BOOL)conformsToProtocol:(Protocol *)p {
  for (Protocol *q in self.protocols) if (q == p || protocol_conformsToProtocol(q, p)) return YES;
  return [super conformsToProtocol:p];
}

- (NSMethodSignature *)methodSignatureForSelector:(SEL)s {
  NSMethodSignature *sig = [super methodSignatureForSelector:s];
  if (sig) return sig;
  for (Protocol *p in self.protocols) {
    for (int required = 0; required < 2; required++) {
      struct objc_method_description d = protocol_getMethodDescription(p, s, required == 1, YES);
      if (d.types) return [NSMethodSignature signatureWithObjCTypes:d.types];
    }
  }
  NSString *types = self.types[NSStringFromSelector(s)];
  if ([types isKindOfClass:[NSString class]]) return [NSMethodSignature signatureWithObjCTypes:types.UTF8String];
  return nil;
}

- (void)forwardInvocation:(NSInvocation *)inv {
  NSString *name = NSStringFromSelector(inv.selector);
  if (![self.selectors containsObject:name]) {
    [super forwardInvocation:inv];
    return;
  }
  NSMethodSignature *sig = inv.methodSignature;
  NSMutableArray *args = [NSMutableArray array];
  for (NSUInteger i = 2; i < sig.numberOfArguments; i++) {
    const char *type = [sig getArgumentTypeAtIndex:i];
    NSUInteger size = 0, align = 0;
    NSGetSizeAndAlignment(type, &size, &align);
    NSMutableData *buf = [NSMutableData dataWithLength:MAX(size, 16)];
    [inv getArgument:buf.mutableBytes atIndex:i];
    const char *t = SAType(type);
    // Blocks and pointers can't be shown to the app.
    if (t[0] == '@' && t[1] == '?') [args addObject:[NSNull null]];
    else if (t[0] == '^') [args addObject:[NSNull null]];
    else [args addObject:[SARuntime jsonFromBuffer:buf.mutableBytes type:type selector:@""]];
  }
  [SARuntime emit:@{@"callback": self.callback ?: @"", @"selector": name, @"args": args}];
  if (sig.methodReturnLength > 0) {
    NSMutableData *rbuf = [NSMutableData dataWithLength:MAX(sig.methodReturnLength, 16)];
    id value = self.returns[name];
    NSMutableArray *keep = [NSMutableArray array];
    if (value) [SARuntime fill:rbuf.mutableBytes type:sig.methodReturnType value:value keep:keep error:nil];
    [inv setReturnValue:rbuf.mutableBytes];
  }
}

@end
