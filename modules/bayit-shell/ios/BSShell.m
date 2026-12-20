// The terminal of Bayit's code editor on iPhone: real Unix commands (ls, cp,
// grep, sed, awk, tar, ...) from ios_system, the engine behind a-Shell. iOS
// doesn't let an app start processes, so ios_system runs each command as a
// function on its own thread, with its own stdin/stdout/stderr; pipes (|),
// redirects (>, <), ; and && work as in a shell.
//
// Called from BayitShellModule.swift through the Objective-C runtime:
//   +[BSShell setHandler:]   one block that receives every event:
//                            {id, stream:"out"|"err", text} and {id, done:YES, status, cwd}
//   +[BSShell start:]        {id, command, cwd, root} -> {ok} | {ok:NO, error}
//                            One command at a time. root limits cd to one folder (Documents).
//   +[BSShell input:]        {id, text?, close?}  types into the running command
//   +[BSShell stop:]         id: stops the running command (Ctrl-C)
//   +[BSShell commands]      every command this build has
#import <Foundation/Foundation.h>
#import <ios_system/ios_system.h>
#include <unistd.h>
#include <stdio.h>

@interface BSShell : NSObject
@end

static void (^gHandler)(NSDictionary *) = nil;
static dispatch_queue_t gQueue;
static NSString *gRunning = nil;
static int gStdinWrite = -1;
static NSObject *gLock = nil;
static const char kSession[] = "bayit-terminal";

static void emit(NSDictionary *event) {
  void (^h)(NSDictionary *) = gHandler;
  if (h) h(event);
}

// Text from a pipe. A UTF-8 character can be split between two reads, so the
// unfinished end of a read is kept for the next one.
static NSString *takeText(NSMutableData *pending, NSData *data) {
  [pending appendData:data];
  for (NSUInteger cut = 0; cut <= 3 && cut < pending.length; cut++) {
    NSUInteger len = pending.length - cut;
    NSString *text = [[NSString alloc] initWithBytes:pending.bytes length:len encoding:NSUTF8StringEncoding];
    if (text) {
      NSData *rest = [pending subdataWithRange:NSMakeRange(len, cut)];
      [pending setData:rest];
      return text;
    }
  }
  NSString *text = [[NSString alloc] initWithData:pending encoding:NSISOLatin1StringEncoding];
  [pending setLength:0];
  return text ?: @"";
}

static NSFileHandle *pump(int fd, NSString *sid, NSString *stream, dispatch_group_t group) {
  dispatch_group_enter(group);
  NSFileHandle *handle = [[NSFileHandle alloc] initWithFileDescriptor:fd closeOnDealloc:YES];
  NSMutableData *pending = [NSMutableData data];
  handle.readabilityHandler = ^(NSFileHandle *h) {
    NSData *data = h.availableData;
    if (data.length == 0) {
      h.readabilityHandler = nil;
      if (pending.length) {
        NSString *rest = [[NSString alloc] initWithData:pending encoding:NSISOLatin1StringEncoding];
        if (rest.length) emit(@{@"id": sid, @"stream": stream, @"text": rest});
      }
      dispatch_group_leave(group);
      return;
    }
    NSString *text = takeText(pending, data);
    if (text.length) emit(@{@"id": sid, @"stream": stream, @"text": text});
  };
  return handle;
}

static void setUp(void) {
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    sideLoading = false;
    joinMainThread = true;  // ios_system returns when the command has finished
    initializeEnvironment();
    // The command list of this build (offline commands only).
    NSString *list = [[NSBundle mainBundle] pathForResource:@"commandDictionary" ofType:@"plist"];
    if (!list) list = [[NSBundle bundleForClass:[BSShell class]] pathForResource:@"commandDictionary" ofType:@"plist"];
    if (list) addCommandList(list);
    NSString *home = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES).firstObject;
    if (home) {
      ios_setenv("HOME", home.fileSystemRepresentation, 1);
      ios_setenv("PWD", home.fileSystemRepresentation, 1);
    }
    ios_setenv("TERM", "dumb", 1);
    ios_setenv("TMPDIR", NSTemporaryDirectory().fileSystemRepresentation, 1);
  });
}

@implementation BSShell

+ (void)initialize {
  if (self == [BSShell class]) {
    gLock = [NSObject new];
    gQueue = dispatch_queue_create("bayit.terminal", DISPATCH_QUEUE_SERIAL);
  }
}

+ (void)setHandler:(void (^)(NSDictionary *))handler {
  gHandler = [handler copy];
}

+ (NSArray *)commands {
  setUp();
  NSArray *all = commandsAsArray();
  return [all sortedArrayUsingSelector:@selector(compare:)] ?: @[];
}

+ (NSDictionary *)start:(NSDictionary *)req {
  NSString *sid = req[@"id"];
  NSString *command = req[@"command"];
  NSString *cwd = req[@"cwd"];
  NSString *root = req[@"root"];
  if (![sid isKindOfClass:[NSString class]] || ![command isKindOfClass:[NSString class]]) {
    return @{@"ok": @NO, @"error": @"A command is missing"};
  }
  if (![cwd isKindOfClass:[NSString class]]) cwd = nil;
  if (![root isKindOfClass:[NSString class]]) root = nil;

  int inPipe[2], outPipe[2], errPipe[2];
  @synchronized(gLock) {
    if (gRunning) return @{@"ok": @NO, @"error": @"Another command is still running"};
    if (pipe(inPipe) != 0) return @{@"ok": @NO, @"error": @"Could not open the terminal"};
    if (pipe(outPipe) != 0) {
      close(inPipe[0]); close(inPipe[1]);
      return @{@"ok": @NO, @"error": @"Could not open the terminal"};
    }
    if (pipe(errPipe) != 0) {
      close(inPipe[0]); close(inPipe[1]); close(outPipe[0]); close(outPipe[1]);
      return @{@"ok": @NO, @"error": @"Could not open the terminal"};
    }
    gRunning = sid;
    gStdinWrite = inPipe[1];
  }
  const int inRead = inPipe[0], outRead = outPipe[0], outWrite = outPipe[1], errRead = errPipe[0], errWrite = errPipe[1];

  dispatch_async(gQueue, ^{
    setUp();
    ios_switchSession(kSession);
    if (root.length) ios_setMiniRoot(root);
    if (cwd.length) ios_setDirectoryURL([NSURL fileURLWithPath:cwd isDirectory:YES]);

    FILE *fin = fdopen(inRead, "rb");
    FILE *fout = fdopen(outWrite, "wb");
    FILE *ferr = fdopen(errWrite, "wb");
    setvbuf(fout, NULL, _IONBF, 0);
    setvbuf(ferr, NULL, _IONBF, 0);

    dispatch_group_t group = dispatch_group_create();
    NSFileHandle *outHandle = pump(outRead, sid, @"out", group);
    NSFileHandle *errHandle = pump(errRead, sid, @"err", group);

    ios_setStreams(fin, fout, ferr);
    int status = ios_system(command.UTF8String);
    fflush(fout);
    fflush(ferr);
    ios_setStreams(stdin, stdout, stderr);
    fclose(fout);  // the reading side sees the end
    fclose(ferr);
    @synchronized(gLock) {
      if (gStdinWrite >= 0) close(gStdinWrite);
      gStdinWrite = -1;
    }
    fclose(fin);

    NSString *pwd = ios_getLogicalPWD(kSession);
    if (!pwd.length) pwd = [[NSFileManager defaultManager] currentDirectoryPath];
    dispatch_group_notify(group, dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
      (void)outHandle;
      (void)errHandle;
      @synchronized(gLock) {
        gRunning = nil;
      }
      emit(@{@"id": sid, @"done": @YES, @"status": @(status), @"cwd": pwd ?: @""});
    });
  });
  return @{@"ok": @YES};
}

+ (void)input:(NSDictionary *)req {
  NSString *text = req[@"text"];
  BOOL closeIt = [req[@"close"] boolValue];
  @synchronized(gLock) {
    if (gStdinWrite < 0) return;
    if ([text isKindOfClass:[NSString class]] && text.length) {
      NSData *data = [text dataUsingEncoding:NSUTF8StringEncoding];
      const uint8_t *bytes = data.bytes;
      NSUInteger left = data.length;
      while (left > 0) {
        ssize_t n = write(gStdinWrite, bytes, left);
        if (n <= 0) break;
        bytes += n;
        left -= (NSUInteger)n;
      }
    }
    if (closeIt) {
      close(gStdinWrite);
      gStdinWrite = -1;
    }
  }
}

+ (void)stop:(NSString *)sid {
  @synchronized(gLock) {
    if (!gRunning || (sid && ![gRunning isEqualToString:sid])) return;
    if (gStdinWrite >= 0) {
      close(gStdinWrite);
      gStdinWrite = -1;
    }
  }
  ios_switchSession(kSession);
  ios_kill();
}

@end
