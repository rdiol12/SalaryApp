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
//
// Values: strings, numbers, booleans, null, arrays and dictionaries pass as
// JSON. Other objects stay here and go back as {"__ref","class","description"};
// pass {"__ref":"o3"} to use one again, and {"__class":"NSString"} for a class.
// Structs CGRect, CGPoint, CGSize, NSRange and UIEdgeInsets are dictionaries.
// Objective-C exceptions come back as errors. Blocks (callbacks) are not supported.
#import <Foundation/Foundation.h>
#import <CoreGraphics/CoreGraphics.h>
#import <objc/runtime.h>
#import <dlfcn.h>

@interface SARuntime : NSObject
+ (NSString *)handle:(NSString *)json;
@end

typedef struct { CGFloat top, left, bottom, right; } SAEdgeInsets;

static NSMutableDictionary<NSString *, id> *sObjects;
static NSUInteger sNext;
static NSLock *sLock;

static NSError *SAError(NSString *text) {
  return [NSError errorWithDomain:@"SARuntime" code:1 userInfo:@{NSLocalizedDescriptionKey: text}];
}

// Skips qualifiers (const, in, out, ...) at the start of a type encoding.
static const char *SAType(const char *t) {
  while (*t && strchr("rnNoORV", *t)) t++;
  return t;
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
      // Only null pointers, such as NSError ** you don't need.
      if (!isNull) { if (error) *error = SAError(@"Pointer arguments can only be null"); return NO; }
      void *p = NULL;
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
        if (error) *error = SAError([NSString stringWithFormat:@"Unsupported struct argument %s", t]);
        return NO;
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
    if (o == (id)kCFBooleanTrue || o == (id)kCFBooleanFalse) return o;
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
      return @{@"__struct": [NSString stringWithUTF8String:t]};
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
  @try {
    [inv invoke];
  } @catch (NSException *e) {
    *error = SAError([NSString stringWithFormat:@"%@: %@", e.name, e.reason ?: @""]);
    return nil;
  }
  if (sig.methodReturnLength > 0) [inv getReturnValue:rbuf.mutableBytes];
  // An init method returns a retained object.
  return [self jsonFromBuffer:rbuf.mutableBytes type:rtype selector:isInit ? @"new" : selName];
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

+ (id)run:(NSDictionary *)req error:(NSError **)error {
  NSString *op = req[@"op"];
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

+ (NSString *)handle:(NSString *)json {
  NSDictionary *req = [NSJSONSerialization JSONObjectWithData:[json dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
  if (![req isKindOfClass:[NSDictionary class]]) return [self reply:@{@"ok": @NO, @"error": @"Bad request"}];
  __block id value = nil;
  __block NSError *error = nil;
  void (^work)(void) = ^{
    @autoreleasepool {
      @try {
        NSError *e = nil;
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
