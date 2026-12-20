// Bayit's own launcher for .ipa apps (no LiveContainer code).
//
// iOS gives a process one app, started by UIApplicationMain once. So to run
// an .ipa app, Bayit restarts into it:
//   1. launch:  saves which app to run (BayitGuestLaunch) and reopens itself
//   2. on the next start, before Bayit's own code (a constructor in Bayit's
//      program), the saved choice is taken (and removed at once, so a crash
//      brings Bayit back next time), and:
//        - HOME/TMPDIR point at the app's own data folder
//        - NSBundle.mainBundle becomes the app's folder in Documents (its
//          images, texts and storyboards, which the user may have edited)
//        - Bayit's Info.plist values are swapped for the app's, except the
//          bundle id that iOS knows Bayit by
//        - the app's code (signed by SwiftIPA inside Bayit, see BIPack.m) is
//          loaded with dlopen and its main() is called. It never returns.
//      If anything fails, Bayit starts as usual and shows why.
//   3. a small "‹ בית" button (draggable) or a three-finger long press
//      (1 s) anywhere in the app comes back to Bayit.
// The app also gets its own NSUserDefaults (suite bayit.guest.<id>).
//
// Limits: one app at a time; the app sees Bayit's permissions, keychain and
// app group; things that look up the app by its installed location (some
// notification and URL scheme features) may not work.

#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <objc/runtime.h>
#import <objc/message.h>
#import <dlfcn.h>
#import <mach-o/dyld.h>
#import <mach-o/loader.h>
#import <crt_externs.h>

static NSString *const kLaunchKey = @"BayitGuestLaunch";
static NSString *const kErrorKey = @"BayitGuestLastError";

static NSBundle *gGuestBundle;
static IMP gOrigMainBundle;
static BOOL gShowBackButton = YES;
static NSUserDefaults *gGuestDefaults;

static NSUserDefaults *guestStandardDefaults(id self, SEL _cmd) { return gGuestDefaults; }

static NSBundle *guestMainBundle(id self, SEL _cmd) { return gGuestBundle; }

@interface BILaunch : NSObject
@end

#pragma mark - Reopening Bayit

/// Asks iOS to open Bayit again, then quits; iOS starts a fresh Bayit.
/// Quitting only after iOS has taken the request makes the reopen reliable;
/// if iOS never answers, Bayit quits anyway after a second (then a tap on
/// its icon opens it).
static void reopenSelf(void) {
  static BOOL going = NO;
  if (going) return;
  going = YES;
  NSString *bid = NSBundle.mainBundle.bundleIdentifier;
  if (gGuestBundle) bid = ((NSBundle *(*)(id, SEL))gOrigMainBundle)(NSBundle.class, @selector(mainBundle)).bundleIdentifier ?: bid;
  Class ws = NSClassFromString(@"LSApplicationWorkspace");
  id workspace = [ws respondsToSelector:NSSelectorFromString(@"defaultWorkspace")]
    ? ((id (*)(id, SEL))objc_msgSend)(ws, NSSelectorFromString(@"defaultWorkspace")) : nil;
  void (^quit)(void) = ^{ dispatch_async(dispatch_get_main_queue(), ^{ exit(0); }); };
  SEL withConfig = NSSelectorFromString(@"openApplicationWithBundleIdentifier:configuration:completionHandler:");
  SEL simple = NSSelectorFromString(@"openApplicationWithBundleID:");
  if (workspace && bid && [workspace respondsToSelector:withConfig]) {
    id config = [[NSClassFromString(@"_LSOpenConfiguration") alloc] init];
    void (^done)(BOOL, NSError *) = ^(BOOL ok, NSError *e) { quit(); };
    ((void (*)(id, SEL, NSString *, id, id))objc_msgSend)(workspace, withConfig, bid, config, done);
  } else if (workspace && bid && [workspace respondsToSelector:simple]) {
    ((BOOL (*)(id, SEL, NSString *))objc_msgSend)(workspace, simple, bid);
  }
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(1.0 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{ exit(0); });
}

/// A small "בית" button over the app, which can be dragged out of the way.
@interface BIBackButton : UIButton
@end
@implementation BIBackButton
- (void)drag:(UIPanGestureRecognizer *)g {
  UIView *v = g.view, *sv = v.superview;
  CGPoint d = [g translationInView:sv];
  CGPoint c = CGPointMake(v.center.x + d.x, v.center.y + d.y);
  CGFloat hw = v.bounds.size.width / 2, hh = v.bounds.size.height / 2;
  c.x = MAX(hw, MIN(sv.bounds.size.width - hw, c.x));
  c.y = MAX(hh + sv.safeAreaInsets.top, MIN(sv.bounds.size.height - hh - sv.safeAreaInsets.bottom, c.y));
  v.center = c;
  [g setTranslation:CGPointZero inView:sv];
}
@end

@implementation BILaunch

+ (NSDictionary *)launch:(NSDictionary *)req {
  NSString *gid = req[@"id"];
  NSString *bundle = req[@"bundle"];
  if ([bundle hasPrefix:@"file://"]) bundle = [NSURL URLWithString:bundle].path;
  if (!gid.length || !bundle.length) return @{ @"ok": @NO, @"error": @"bad-request" };
  NSDictionary *list = [NSDictionary dictionaryWithContentsOfFile:
                        [NSBundle.mainBundle.bundlePath stringByAppendingPathComponent:@"BayitGuests.plist"]];
  NSDictionary *found = nil;
  for (NSDictionary *g in list[@"guests"]) if ([g[@"id"] isEqualToString:gid]) found = g;
  if (!found) return @{ @"ok": @NO, @"error": @"not-installed" };
  NSString *exe = [NSBundle.mainBundle.bundlePath stringByAppendingPathComponent:found[@"executable"]];
  if (![NSFileManager.defaultManager fileExistsAtPath:exe]) return @{ @"ok": @NO, @"error": @"not-installed" };

  NSString *data = [NSHomeDirectory() stringByAppendingPathComponent:
                    [NSString stringWithFormat:@"Documents/ipa-data/%@", gid]];
  NSUserDefaults *ud = NSUserDefaults.standardUserDefaults;
  [ud setObject:@{ @"id": gid, @"bundle": bundle, @"exe": found[@"executable"], @"data": data,
                   @"backButton": req[@"backButton"] ?: @YES } forKey:kLaunchKey];
  [ud removeObjectForKey:kErrorKey];
  [ud synchronize];
  dispatch_async(dispatch_get_main_queue(), ^{ reopenSelf(); });
  return @{ @"ok": @YES };
}

+ (NSDictionary *)lastError {
  NSUserDefaults *ud = NSUserDefaults.standardUserDefaults;
  id e = [ud objectForKey:kErrorKey];
  [ud removeObjectForKey:kErrorKey];
  return e ? @{ @"ok": @YES, @"error": e } : @{ @"ok": @YES };
}

#pragma mark - Back to Bayit

+ (void)backToBayit:(UIGestureRecognizer *)g {
  if (g.state == UIGestureRecognizerStateBegan) reopenSelf();
}

+ (void)backTapped:(UIButton *)b {
  reopenSelf();
}

+ (void)addBackButtonTo:(UIWindow *)w {
  for (UIView *v in w.subviews) if ([v isKindOfClass:BIBackButton.class]) return;
  BIBackButton *b = [BIBackButton buttonWithType:UIButtonTypeSystem];
  [b setTitle:@"‹ בית" forState:UIControlStateNormal];
  b.titleLabel.font = [UIFont systemFontOfSize:13 weight:UIFontWeightSemibold];
  [b setTitleColor:UIColor.whiteColor forState:UIControlStateNormal];
  b.backgroundColor = [UIColor colorWithWhite:0 alpha:0.45];
  b.layer.cornerRadius = 14;
  b.layer.zPosition = 10000;
  b.frame = CGRectMake(8, w.safeAreaInsets.top + 4, 64, 28);
  b.accessibilityLabel = @"Back to Bayit";
  [b addTarget:BILaunch.class action:@selector(backTapped:) forControlEvents:UIControlEventTouchUpInside];
  [b addGestureRecognizer:[[UIPanGestureRecognizer alloc] initWithTarget:b action:@selector(drag:)]];
  [w addSubview:b];
  // Keep it on top when the app adds its own views later.
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(1.5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [w bringSubviewToFront:b];
  });
}

+ (void)watchWindows {
  [NSNotificationCenter.defaultCenter addObserverForName:UIWindowDidBecomeKeyNotification object:nil queue:nil
                                              usingBlock:^(NSNotification *n) {
    UIWindow *w = n.object;
    for (UIGestureRecognizer *g in w.gestureRecognizers) if ([g.name isEqualToString:@"bayit-back"]) return;
    UILongPressGestureRecognizer *lp = [[UILongPressGestureRecognizer alloc] initWithTarget:BILaunch.class action:@selector(backToBayit:)];
    lp.name = @"bayit-back";
    lp.numberOfTouchesRequired = 3;
    lp.minimumPressDuration = 1.0;
    lp.cancelsTouchesInView = NO;
    [w addGestureRecognizer:lp];
    if (gShowBackButton) [self addBackButtonTo:w];
  }];
}

@end

#pragma mark - Starting the app

static void fail(NSString *why) {
  NSUserDefaults *ud = NSUserDefaults.standardUserDefaults;
  [ud setObject:why forKey:kErrorKey];
  [ud synchronize];
}

/// The app's entry point: LC_MAIN's offset from the loaded image's header.
static void *entryPoint(const char *exePath) {
  char real[PATH_MAX];
  const char *want = realpath(exePath, real) ? real : exePath;
  for (uint32_t i = 0; i < _dyld_image_count(); i++) {
    const char *name = _dyld_get_image_name(i);
    char r2[PATH_MAX];
    const char *have = (name && realpath(name, r2)) ? r2 : name;
    if (!have || strcmp(have, want) != 0) continue;
    const struct mach_header_64 *h = (const void *)_dyld_get_image_header(i);
    const uint8_t *p = (const uint8_t *)(h + 1);
    for (uint32_t c = 0; c < h->ncmds; c++) {
      const struct load_command *lc = (const void *)p;
      if (lc->cmd == LC_MAIN) return (uint8_t *)h + ((const struct entry_point_command *)lc)->entryoff;
      p += lc->cmdsize;
    }
    return NULL;
  }
  return NULL;
}

/// Swaps the values UIKit reads from the main bundle's Info.plist (through
/// CoreFoundation, which the NSBundle swap doesn't reach).
static void adoptInfo(NSDictionary *guestInfo) {
  CFBundleRef main = CFBundleGetMainBundle();
  NSMutableDictionary *info = (__bridge NSMutableDictionary *)CFBundleGetInfoDictionary(main);
  if (!info) return;
  @try {
    NSString *realId = info[@"CFBundleIdentifier"];
    NSString *realExe = info[@"CFBundleExecutable"];
    [info removeAllObjects];
    [info addEntriesFromDictionary:guestInfo];
    if (realId) info[@"CFBundleIdentifier"] = realId;
    if (realExe) info[@"CFBundleExecutable"] = realExe;
  } @catch (NSException *e) {
    // Not mutable on this iOS: UIKit keeps Bayit's values (storyboard-based
    // apps may then not show their first screen).
  }
}

__attribute__((constructor)) static void BayitStartGuestIfAsked(void) {
  @autoreleasepool {
    NSUserDefaults *ud = NSUserDefaults.standardUserDefaults;
    NSDictionary *req = [ud dictionaryForKey:kLaunchKey];
    if (!req) return;
    [ud removeObjectForKey:kLaunchKey];
    [ud synchronize];

    NSString *bundlePath = req[@"bundle"];
    NSString *exe = [NSBundle.mainBundle.bundlePath stringByAppendingPathComponent:req[@"exe"] ?: @""];
    NSString *data = req[@"data"];
    NSBundle *guest = bundlePath ? [NSBundle bundleWithPath:bundlePath] : nil;
    if (!guest || !guest.infoDictionary) return fail(@"app-folder-missing");

    // The app's own data folder, like its own app container.
    NSFileManager *fm = NSFileManager.defaultManager;
    for (NSString *sub in @[ @"Documents", @"Library/Preferences", @"Library/Caches", @"Library/Application Support", @"tmp" ]) {
      [fm createDirectoryAtPath:[data stringByAppendingPathComponent:sub] withIntermediateDirectories:YES attributes:nil error:NULL];
    }
    NSString *oldHome = NSHomeDirectory();
    const char *oldTmp = getenv("TMPDIR");
    NSString *savedTmp = oldTmp ? @(oldTmp) : nil;
    setenv("HOME", data.fileSystemRepresentation, 1);
    setenv("CFFIXED_USER_HOME", data.fileSystemRepresentation, 1);
    setenv("TMPDIR", [[data stringByAppendingPathComponent:@"tmp"] stringByAppendingString:@"/"].fileSystemRepresentation, 1);

    gGuestBundle = guest;
    Method m = class_getClassMethod(NSBundle.class, @selector(mainBundle));
    gOrigMainBundle = method_setImplementation(m, (IMP)guestMainBundle);

    // The app's own settings (NSUserDefaults), apart from Bayit's and the
    // other apps'. Set before loading: the app's code may read them at once.
    gGuestDefaults = [[NSUserDefaults alloc] initWithSuiteName:[@"bayit.guest." stringByAppendingString:req[@"id"] ?: @"app"]];
    Method du = class_getClassMethod(NSUserDefaults.class, @selector(standardUserDefaults));
    IMP origDefaults = gGuestDefaults ? method_setImplementation(du, (IMP)guestStandardDefaults) : NULL;

    void *h = dlopen(exe.fileSystemRepresentation, RTLD_NOW | RTLD_GLOBAL);
    void *entry = h ? entryPoint(exe.fileSystemRepresentation) : NULL;
    if (!entry) {
      // Put Bayit back the way it was and let it start.
      method_setImplementation(m, gOrigMainBundle);
      if (origDefaults) method_setImplementation(du, origDefaults);
      setenv("HOME", oldHome.fileSystemRepresentation, 1);
      unsetenv("CFFIXED_USER_HOME");
      if (savedTmp) setenv("TMPDIR", savedTmp.fileSystemRepresentation, 1);
      const char *e = dlerror();
      return fail(h ? @"no-entry-point" : [@"load: " stringByAppendingString:e ? @(e) : @"?"]);
    }

    adoptInfo(guest.infoDictionary);
    gShowBackButton = req[@"backButton"] ? [req[@"backButton"] boolValue] : YES;
    [BILaunch watchWindows];

    int (*appMain)(int, char **, char **) = entry;
    int argc = *_NSGetArgc();
    char **argv = *_NSGetArgv();
    char **envp = *_NSGetEnviron();
    exit(appMain(argc, argv, envp));
  }
}
