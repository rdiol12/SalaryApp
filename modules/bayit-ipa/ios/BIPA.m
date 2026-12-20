// Step 0 of running .ipa files inside Bayit: can this phone load code that
// Bayit signs itself?
//
// An app made from an .ipa runs inside Bayit's own process: Bayit loads the
// app's code like a library. iOS only loads code signed by a certificate it
// trusts and, for a library, by the same team as the app loading it. So Bayit
// re-signs the .ipa's code with the user's own certificate (the .p12 that
// SwiftIPA signs Bayit with). This file:
//   status            what Bayit was signed with (profile, team, get-task-allow)
//   importCertificate checks a .p12 + password and keeps it in the keychain
//   forgetCertificate removes it
//   testLoad          signs a tiny test library (BayitIPATest.bin) with the
//                     certificate and loads it
// Everything happens on the phone. Nothing goes to the internet.
//
// The approach is the one LiveContainer (github.com/LiveContainer, AGPL)
// documents. This is Bayit's own code; nothing is copied from it.

#import <Foundation/Foundation.h>
#import <Security/Security.h>
#import <dlfcn.h>
#import <sys/utsname.h>

// --- Security functions that iOS has but whose headers are macOS only.
// Looked up at run time, so a missing one is an error message, not a crash.
typedef uint32_t BICSFlags;
typedef struct __BICodeSigner *BICodeSignerRef;
typedef const struct __BIStaticCode *BIStaticCodeRef;
typedef struct __BISecTask *BISecTaskRef;

static void *sym(const char *name) {
  static void *security;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    security = dlopen("/System/Library/Frameworks/Security.framework/Security", RTLD_LAZY);
  });
  void *p = security ? dlsym(security, name) : NULL;
  return p ?: dlsym(RTLD_DEFAULT, name);
}

static NSString *IOSVersion(void) {
  NSOperatingSystemVersion v = NSProcessInfo.processInfo.operatingSystemVersion;
  return [NSString stringWithFormat:@"%ld.%ld.%ld", (long)v.majorVersion, (long)v.minorVersion, (long)v.patchVersion];
}

static NSString *const kService = @"bayit.ipa.certificate";
static NSString *const kInflight = @"BayitIPATestInflight";

@interface BIPA : NSObject
@end

@implementation BIPA

#pragma mark - What Bayit was signed with

+ (id)entitlement:(NSString *)key {
  BISecTaskRef (*create)(CFAllocatorRef) = sym("SecTaskCreateFromSelf");
  CFTypeRef (*copy)(BISecTaskRef, CFStringRef, CFErrorRef *) = sym("SecTaskCopyValueForEntitlement");
  if (!create || !copy) return nil;
  BISecTaskRef task = create(kCFAllocatorDefault);
  if (!task) return nil;
  CFTypeRef v = copy(task, (__bridge CFStringRef)key, NULL);
  CFRelease((CFTypeRef)task);
  return v ? CFBridgingRelease(v) : nil;
}

/// embedded.mobileprovision is a signed (CMS) wrapper around a plist.
+ (NSDictionary *)profile {
  NSString *path = [NSBundle.mainBundle pathForResource:@"embedded" ofType:@"mobileprovision"];
  NSData *data = path ? [NSData dataWithContentsOfFile:path] : nil;
  if (!data) return nil;
  NSData *start = [@"<?xml" dataUsingEncoding:NSASCIIStringEncoding];
  NSData *end = [@"</plist>" dataUsingEncoding:NSASCIIStringEncoding];
  NSRange a = [data rangeOfData:start options:0 range:NSMakeRange(0, data.length)];
  NSRange b = [data rangeOfData:end options:NSDataSearchBackwards range:NSMakeRange(0, data.length)];
  if (a.location == NSNotFound || b.location == NSNotFound || b.location < a.location) return nil;
  NSData *plist = [data subdataWithRange:NSMakeRange(a.location, NSMaxRange(b) - a.location)];
  id obj = [NSPropertyListSerialization propertyListWithData:plist options:0 format:NULL error:NULL];
  return [obj isKindOfClass:NSDictionary.class] ? obj : nil;
}

static NSNumber *ms(NSDate *d) {
  return d ? @((long long)(d.timeIntervalSince1970 * 1000)) : nil;
}

+ (NSDictionary *)status {
  NSMutableDictionary *out = [NSMutableDictionary dictionary];
  out[@"ok"] = @YES;
  out[@"bundleId"] = NSBundle.mainBundle.bundleIdentifier ?: @"";
  out[@"iosVersion"] = IOSVersion();

  id gta = [self entitlement:@"get-task-allow"];
  out[@"getTaskAllow"] = @([gta respondsToSelector:@selector(boolValue)] && [gta boolValue]);
  id team = [self entitlement:@"com.apple.developer.team-identifier"];
  if ([team isKindOfClass:NSString.class]) out[@"team"] = team;
  id appId = [self entitlement:@"application-identifier"];
  if ([appId isKindOfClass:NSString.class]) out[@"appIdentifier"] = appId;
  id groups = [self entitlement:@"keychain-access-groups"];
  if ([groups isKindOfClass:NSArray.class]) out[@"keychainGroups"] = @([groups count]);

  NSDictionary *p = [self profile];
  if (p) {
    NSMutableDictionary *prof = [NSMutableDictionary dictionary];
    prof[@"name"] = p[@"Name"] ?: @"";
    NSArray *teams = p[@"TeamIdentifier"];
    if ([teams isKindOfClass:NSArray.class] && teams.count) prof[@"team"] = teams[0];
    prof[@"teamName"] = p[@"TeamName"] ?: @"";
    if (ms(p[@"ExpirationDate"])) prof[@"expires"] = ms(p[@"ExpirationDate"]);
    NSDictionary *ent = p[@"Entitlements"];
    BOOL dev = [ent[@"get-task-allow"] boolValue];
    BOOL devices = [p[@"ProvisionedDevices"] isKindOfClass:NSArray.class];
    BOOL all = [p[@"ProvisionsAllDevices"] boolValue];
    // development: Xcode/personal style; adhoc: distribution to listed
    // devices; enterprise: distribution to any device.
    prof[@"type"] = all ? @"enterprise" : (devices ? (dev ? @"development" : @"adhoc") : @"appstore");
    prof[@"certificates"] = @([p[@"DeveloperCertificates"] count]);
    out[@"profile"] = prof;
    if (!out[@"team"] && prof[@"team"]) out[@"team"] = prof[@"team"];
  } else {
    out[@"profile"] = @{ @"missing": @YES };
  }

  NSDictionary *cert = [self storedCertificateInfo];
  if (cert) out[@"certificate"] = cert;

  out[@"testFile"] = @([NSBundle.mainBundle pathForResource:@"BayitIPATest" ofType:@"bin"] != nil);
  NSUserDefaults *ud = NSUserDefaults.standardUserDefaults;
  if ([ud boolForKey:kInflight]) {
    // The last test never finished: the app closed while loading.
    out[@"lastTestCrashed"] = @YES;
    [ud removeObjectForKey:kInflight];
  }
  return out;
}

#pragma mark - The user's certificate (.p12)

+ (SecIdentityRef)copyIdentity:(NSData *)p12 password:(NSString *)password error:(NSString **)error CF_RETURNS_RETAINED {
  CFArrayRef items = NULL;
  NSDictionary *opts = @{ (__bridge id)kSecImportExportPassphrase: password ?: @"" };
  OSStatus st = SecPKCS12Import((__bridge CFDataRef)p12, (__bridge CFDictionaryRef)opts, &items);
  if (st != errSecSuccess || !items || CFArrayGetCount(items) == 0) {
    if (items) CFRelease(items);
    if (error) {
      *error = st == errSecAuthFailed ? @"wrong-password"
             : [NSString stringWithFormat:@"p12-unreadable (%d)", (int)st];
    }
    return NULL;
  }
  NSDictionary *first = ((__bridge NSArray *)items).firstObject;
  SecIdentityRef identity = (__bridge SecIdentityRef)first[(__bridge id)kSecImportItemIdentity];
  if (identity) CFRetain(identity);
  CFRelease(items);
  if (!identity && error) *error = @"no-identity";
  return identity;
}

+ (NSDictionary *)infoForIdentity:(SecIdentityRef)identity {
  NSMutableDictionary *info = [NSMutableDictionary dictionary];
  SecCertificateRef cert = NULL;
  if (SecIdentityCopyCertificate(identity, &cert) != errSecSuccess || !cert) return info;
  NSString *name = CFBridgingRelease(SecCertificateCopySubjectSummary(cert));
  info[@"name"] = name ?: @"";
  // "Apple Development: Name (ABCDE12345)" / "iPhone Distribution: Company"
  NSString *lower = name.lowercaseString ?: @"";
  info[@"kind"] = ([lower containsString:@"development"] || [lower containsString:@"developer"]) ? @"development"
                : ([lower containsString:@"distribution"] ? @"distribution" : @"unknown");

  CFArrayRef (*copyOU)(SecCertificateRef) = sym("SecCertificateCopyOrganizationalUnit");
  if (copyOU) {
    NSArray *ou = CFBridgingRelease(copyOU(cert));
    if ([ou isKindOfClass:NSArray.class] && ou.count) info[@"team"] = ou.firstObject;
  }
  CFAbsoluteTime (*notAfter)(SecCertificateRef) = sym("SecCertificateNotValidAfter");
  if (notAfter) {
    CFAbsoluteTime t = notAfter(cert);
    if (t > 0) info[@"expires"] = @((long long)((t + kCFAbsoluteTimeIntervalSince1970) * 1000));
  }
  // Is this the certificate Bayit itself was signed with (it is listed in
  // Bayit's provisioning profile)?
  NSData *der = CFBridgingRelease(SecCertificateCopyData(cert));
  NSArray *profCerts = [self profile][@"DeveloperCertificates"];
  if ([profCerts isKindOfClass:NSArray.class]) info[@"inProfile"] = @([profCerts containsObject:der]);
  CFRelease(cert);
  return info;
}

+ (NSDictionary *)loadStored {
  NSDictionary *q = @{
    (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
    (__bridge id)kSecAttrService: kService,
    (__bridge id)kSecReturnData: @YES,
    (__bridge id)kSecMatchLimit: (__bridge id)kSecMatchLimitOne,
  };
  CFTypeRef out = NULL;
  if (SecItemCopyMatching((__bridge CFDictionaryRef)q, &out) != errSecSuccess || !out) return nil;
  NSData *data = CFBridgingRelease(out);
  id obj = [NSPropertyListSerialization propertyListWithData:data options:0 format:NULL error:NULL];
  return [obj isKindOfClass:NSDictionary.class] ? obj : nil;
}

+ (NSDictionary *)storedCertificateInfo {
  NSDictionary *stored = [self loadStored];
  if (!stored) return nil;
  SecIdentityRef identity = [self copyIdentity:stored[@"p12"] password:stored[@"password"] error:NULL];
  if (!identity) return @{ @"broken": @YES };
  NSDictionary *info = [self infoForIdentity:identity];
  CFRelease(identity);
  return info;
}

+ (NSDictionary *)importCertificate:(NSString *)path password:(NSString *)password {
  if ([path hasPrefix:@"file://"]) path = [NSURL URLWithString:path].path ?: path;
  NSData *p12 = [NSData dataWithContentsOfFile:path];
  if (!p12.length) return @{ @"ok": @NO, @"error": @"no-file" };
  NSString *err = nil;
  SecIdentityRef identity = [self copyIdentity:p12 password:password error:&err];
  if (!identity) return @{ @"ok": @NO, @"error": err ?: @"p12-unreadable" };
  NSDictionary *info = [self infoForIdentity:identity];
  CFRelease(identity);

  NSData *blob = [NSPropertyListSerialization dataWithPropertyList:@{ @"p12": p12, @"password": password ?: @"" }
                                                            format:NSPropertyListBinaryFormat_v1_0 options:0 error:NULL];
  [self forgetCertificate];
  NSDictionary *add = @{
    (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
    (__bridge id)kSecAttrService: kService,
    (__bridge id)kSecAttrAccount: @"p12",
    (__bridge id)kSecAttrAccessible: (__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    (__bridge id)kSecValueData: blob,
  };
  OSStatus st = SecItemAdd((__bridge CFDictionaryRef)add, NULL);
  if (st != errSecSuccess) return @{ @"ok": @NO, @"error": [NSString stringWithFormat:@"keychain (%d)", (int)st] };
  NSMutableDictionary *out = [info mutableCopy];
  out[@"ok"] = @YES;
  return out;
}

+ (NSDictionary *)forgetCertificate {
  NSDictionary *q = @{
    (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
    (__bridge id)kSecAttrService: kService,
  };
  SecItemDelete((__bridge CFDictionaryRef)q);
  return @{ @"ok": @YES };
}

#pragma mark - Signing

/// The Apple intermediate (WWDR G3) has to be known for the signature to be
/// built. It ships inside Bayit (Resources/AppleWWDRCAG3.cer).
+ (void)addAppleIntermediate {
  NSString *path = [NSBundle.mainBundle pathForResource:@"AppleWWDRCAG3" ofType:@"cer"];
  NSData *der = path ? [NSData dataWithContentsOfFile:path] : nil;
  if (!der) return;
  SecCertificateRef c = SecCertificateCreateWithData(NULL, (__bridge CFDataRef)der);
  if (!c) return;
  NSDictionary *add = @{ (__bridge id)kSecClass: (__bridge id)kSecClassCertificate, (__bridge id)kSecValueRef: (__bridge id)c };
  SecItemAdd((__bridge CFDictionaryRef)add, NULL);
  CFRelease(c);
}

/// Signs one Mach-O file in place. nil = signed.
+ (NSString *)sign:(NSString *)path identity:(SecIdentityRef)identity {
  OSStatus (*create)(CFDictionaryRef, BICSFlags, BICodeSignerRef *) = sym("SecCodeSignerCreate");
  OSStatus (*addSig)(BICodeSignerRef, BIStaticCodeRef, BICSFlags, CFErrorRef *) = sym("SecCodeSignerAddSignatureWithErrors");
  OSStatus (*staticCode)(CFURLRef, BICSFlags, CFDictionaryRef, BIStaticCodeRef *) = sym("SecStaticCodeCreateWithPathAndAttributes");
  CFStringRef *kIdentity = sym("kSecCodeSignerIdentity");
  CFStringRef *kIdentifier = sym("kSecCodeSignerIdentifier");
  if (!create || !addSig || !staticCode || !kIdentity || !kIdentifier) return @"signer-missing";

  NSDictionary *params = @{
    (__bridge id)*kIdentity: (__bridge id)identity,
    (__bridge id)*kIdentifier: NSBundle.mainBundle.bundleIdentifier ?: @"com.salarypro.app",
  };
  NSString *result = nil;
  for (int attempt = 0; attempt < 2; attempt++) {
    BICodeSignerRef signer = NULL;
    OSStatus st = create((__bridge CFDictionaryRef)params, 0, &signer);
    if (st != errSecSuccess || !signer) return [NSString stringWithFormat:@"signer-create (%d)", (int)st];
    BIStaticCodeRef code = NULL;
    st = staticCode((__bridge CFURLRef)[NSURL fileURLWithPath:path], 0, (__bridge CFDictionaryRef)@{}, &code);
    if (st != errSecSuccess || !code) {
      CFRelease((CFTypeRef)signer);
      return [NSString stringWithFormat:@"open-file (%d)", (int)st];
    }
    CFErrorRef cfErr = NULL;
    st = addSig(signer, code, 0, &cfErr);
    CFRelease((CFTypeRef)code);
    CFRelease((CFTypeRef)signer);
    NSError *e = CFBridgingRelease(cfErr);
    if (st == errSecSuccess) return nil;
    result = [NSString stringWithFormat:@"sign (%d) %@", (int)st, e.localizedDescription ?: @""];
    if (st != errSecInternalComponent || attempt > 0) break;
    [self addAppleIntermediate];
  }
  return result;
}

#pragma mark - The test

+ (NSDictionary *)testLoad {
  NSMutableDictionary *out = [NSMutableDictionary dictionary];
  NSString *src = [NSBundle.mainBundle pathForResource:@"BayitIPATest" ofType:@"bin"];
  if (!src) return @{ @"ok": @NO, @"error": @"no-test-file" };
  NSDictionary *stored = [self loadStored];
  if (!stored) return @{ @"ok": @NO, @"error": @"no-certificate" };
  NSString *err = nil;
  SecIdentityRef identity = [self copyIdentity:stored[@"p12"] password:stored[@"password"] error:&err];
  if (!identity) return @{ @"ok": @NO, @"error": err ?: @"p12-unreadable" };

  NSFileManager *fm = NSFileManager.defaultManager;
  NSString *dir = [NSTemporaryDirectory() stringByAppendingPathComponent:
                   [@"bayit-ipa-test-" stringByAppendingString:NSUUID.UUID.UUIDString]];
  [fm createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:NULL];
  NSString *unsignedCopy = [dir stringByAppendingPathComponent:@"unsigned.dylib"];
  NSString *signedCopy = [dir stringByAppendingPathComponent:@"signed.dylib"];
  [fm copyItemAtPath:src toPath:unsignedCopy error:NULL];
  [fm copyItemAtPath:src toPath:signedCopy error:NULL];

  NSUserDefaults *ud = NSUserDefaults.standardUserDefaults;
  [ud setBool:YES forKey:kInflight];
  [ud synchronize];

  // 1. Without Bayit's signature iOS should refuse it. That shows the test
  //    means something.
  unsetenv("BAYIT_IPA_TEST_LOADED");
  void *h0 = dlopen(unsignedCopy.fileSystemRepresentation, RTLD_NOW | RTLD_LOCAL);
  if (h0) {
    out[@"unsignedLoaded"] = @YES;
  } else {
    const char *e = dlerror();
    out[@"unsignedLoaded"] = @NO;
    out[@"unsignedError"] = e ? @(e) : @"";
  }
  unsetenv("BAYIT_IPA_TEST_LOADED");

  // 2. Signed with the user's certificate, it should load.
  NSString *signErr = [self sign:signedCopy identity:identity];
  CFRelease(identity);
  if (signErr) {
    out[@"signed"] = @NO;
    out[@"signError"] = signErr;
  } else {
    out[@"signed"] = @YES;
    void *h = dlopen(signedCopy.fileSystemRepresentation, RTLD_NOW | RTLD_LOCAL);
    if (h) {
      int (*answer)(void) = dlsym(h, "bayit_ipa_test_answer");
      const char *flag = getenv("BAYIT_IPA_TEST_LOADED");
      out[@"loaded"] = @(answer && answer() == 42 && flag != NULL);
    } else {
      const char *e = dlerror();
      out[@"loaded"] = @NO;
      out[@"loadError"] = e ? @(e) : @"";
    }
  }
  [ud removeObjectForKey:kInflight];
  out[@"ok"] = @([out[@"loaded"] boolValue]);
  return out;
}

@end
