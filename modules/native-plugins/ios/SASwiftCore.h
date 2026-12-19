// Calling a Swift function through its address, with no Swift compiler.
//
// Swift has its own calling convention; clang can speak it ("swiftcall"). One
// universal function shape is used for every call: up to 8 whole-number
// registers, up to 8 floating point registers, the "self" register, the error
// register and the address for a big result. A function only reads the
// registers its own signature uses, so the spare ones do no harm.
//
// Plain C, so it can be tested off the phone against a real Swift runtime.
#ifndef SASwiftCore_h
#define SASwiftCore_h

#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>
#include <string.h>
#include <dlfcn.h>
#include <pthread.h>

#define SA_SWIFTCALL __attribute__((swiftcall))
// Whole numbers: 8 travel in registers (6 on Intel), the rest on the stack, in order.
// A value on the stack must be a full word (Int, a pointer, a String half...).
#define SA_MAX_INTS 16
#define SA_MAX_FPS 8

typedef struct { uintptr_t w[4]; } SAWords;
typedef struct { double d[4]; } SADoubles;

typedef struct {
  uintptr_t ints[SA_MAX_INTS];
  int ni;
  double fps[SA_MAX_FPS];
  int nf;
  void *context;   // self (x20)
  void *indirect;  // where a big result is written (x8)
} SACall;

#define SA_REG_PARAMS \
  uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t, \
  uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t, \
  double, double, double, double, double, double, double, double, \
  __attribute__((swift_context)) void *, __attribute__((swift_error_result)) void **
#define SA_REG_ARGS(c, error) \
  (c)->ints[0], (c)->ints[1], (c)->ints[2], (c)->ints[3], (c)->ints[4], (c)->ints[5], (c)->ints[6], (c)->ints[7], \
  (c)->ints[8], (c)->ints[9], (c)->ints[10], (c)->ints[11], (c)->ints[12], (c)->ints[13], (c)->ints[14], (c)->ints[15], \
  (c)->fps[0], (c)->fps[1], (c)->fps[2], (c)->fps[3], (c)->fps[4], (c)->fps[5], (c)->fps[6], (c)->fps[7], \
  (c)->context, (error)

// Three shapes, by where the result comes back: whole-number registers,
// floating point registers, or memory the caller gives (c->indirect).
typedef SA_SWIFTCALL SAWords (*SAFnWords)(SA_REG_PARAMS);
typedef SA_SWIFTCALL SADoubles (*SAFnDoubles)(SA_REG_PARAMS);
typedef SA_SWIFTCALL void (*SAFnIndirect)(__attribute__((swift_indirect_result)) void *, SA_REG_PARAMS);

static inline SAWords SACallWords(void *fn, const SACall *c, void **error) {
  if (c->indirect) {
    SAWords none = {{0, 0, 0, 0}};
    ((SAFnIndirect)fn)(c->indirect, SA_REG_ARGS(c, error));
    return none;
  }
  return ((SAFnWords)fn)(SA_REG_ARGS(c, error));
}

static inline SADoubles SACallDoubles(void *fn, const SACall *c, void **error) {
  return ((SAFnDoubles)fn)(SA_REG_ARGS(c, error));
}

static inline bool SAPushInt(SACall *c, uintptr_t v) {
  if (c->ni >= SA_MAX_INTS) return false;
  c->ints[c->ni++] = v;
  return true;
}

static inline bool SAPushDouble(SACall *c, double v) {
  if (c->nf >= SA_MAX_FPS) return false;
  c->fps[c->nf++] = v;
  return true;
}

static inline bool SAPushFloat(SACall *c, float v) {
  double d = 0;
  memcpy(&d, &v, sizeof v);
  return SAPushDouble(c, d);
}

#pragma mark The Swift runtime, found by name

static inline void *SASwiftSymbol(const char *name) {
  return dlsym(RTLD_DEFAULT, name);
}

// A type from its mangled name ("SS", "Si", "10Foundation4DataV", "SaySSG").
static inline const void *SATypeByMangledName(const char *name) {
  typedef SA_SWIFTCALL const void *(*Fn)(const char *, size_t, const void *, const void *const *);
  static Fn fn;
  if (!fn) fn = (Fn)SASwiftSymbol("swift_getTypeByMangledNameInContext");
  if (!fn || !name || !*name) return NULL;
  return fn(name, strlen(name), NULL, NULL);
}

// The table of a type's basic operations sits one word before its metadata:
// 8 functions, then size, stride, flags.
static inline void *const *SAValueWitnesses(const void *type) {
  return ((void *const *const *)type)[-1];
}
static inline size_t SATypeSize(const void *type) { return (size_t)SAValueWitnesses(type)[8]; }
static inline size_t SATypeStride(const void *type) { return (size_t)SAValueWitnesses(type)[9]; }
static inline uint32_t SATypeFlags(const void *type) { return (uint32_t)(uintptr_t)SAValueWitnesses(type)[10]; }
static inline size_t SATypeAlign(const void *type) { return (size_t)(SATypeFlags(type) & 0xFF) + 1; }
static inline bool SATypeIsPlainData(const void *type) { return (SATypeFlags(type) & 0x00010000) == 0; }

static inline void SADestroyValue(void *value, const void *type) {
  typedef void (*Fn)(void *, const void *);
  ((Fn)SAValueWitnesses(type)[1])(value, type);
}

static inline void SACopyValue(void *dest, void *src, const void *type) {
  typedef void *(*Fn)(void *, void *, const void *);
  ((Fn)SAValueWitnesses(type)[2])(dest, src, type);
}

// A type's proof that it follows a protocol ("witness table"), or NULL.
static inline const void *SAWitness(const void *type, const void *protocolDescriptor) {
  typedef const void *(*Fn)(const void *, const void *);
  static Fn fn;
  if (!fn) fn = (Fn)SASwiftSymbol("swift_conformsToProtocol");
  if (!fn || !type || !protocolDescriptor) return NULL;
  return fn(type, protocolDescriptor);
}

// String(cString:), in two registers.
static inline bool SAMakeString(const char *utf8, uintptr_t out[2]) {
  static void *fn;
  if (!fn) fn = SASwiftSymbol("$sSS7cStringSSSPys5UInt8VG_tcfC");
  if (!fn) return false;
  SACall c;
  memset(&c, 0, sizeof c);
  SAPushInt(&c, (uintptr_t)utf8);
  void *error = NULL;
  SAWords r = SACallWords(fn, &c, &error);
  out[0] = r.w[0];
  out[1] = r.w[1];
  return true;
}

static inline void SAReleaseError(void *error) {
  typedef void (*Fn)(void *);
  static Fn fn;
  if (!fn) fn = (Fn)SASwiftSymbol("swift_errorRelease");
  if (fn && error) fn(error);
}

// "$s4Test3addyS2i_SitF" to "Test.add(Swift.Int, Swift.Int) -> Swift.Int"; free() the answer.
static inline char *SADemangle(const char *symbol) {
  typedef char *(*Fn)(const char *, size_t, char *, size_t *, uint32_t);
  static Fn fn;
  if (!fn) fn = (Fn)SASwiftSymbol("swift_demangle");
  if (!fn || !symbol) return NULL;
  return fn(symbol, strlen(symbol), NULL, NULL, 0);
}

#pragma mark async functions

// An async Swift function doesn't return to its caller: it gets a "context"
// (its own memory, with the address to continue at when it is done), and it
// must run inside a task. So: a task is made, the task's first step calls the
// function with a context that continues at SAAsyncReturned, and that hands
// the result to "done" (on whatever thread Swift chose).
//
// Arguments travel in registers only here (this convention has the function
// clean the stack itself, so nothing extra may be put there).
#define SA_ASYNC __attribute__((swiftasynccall))
#define SA_ACTX __attribute__((swift_async_context))
#define SA_SELF __attribute__((swift_context))
#if defined(__x86_64__)
#define SA_ASYNC_INTS 6
#define SA_AINT_PARAMS uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t,
#define SA_AINT_ARGS(i) i[0], i[1], i[2], i[3], i[4], i[5],
#else
#define SA_ASYNC_INTS 8
#define SA_AINT_PARAMS uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t, uintptr_t,
#define SA_AINT_ARGS(i) i[0], i[1], i[2], i[3], i[4], i[5], i[6], i[7],
#endif

typedef struct SAAsyncCall {
  void *fn;
  uint32_t contextSize;
  uintptr_t ints[SA_ASYNC_INTS];  // a big result's address goes first, as a normal argument
  double fps[SA_MAX_FPS];
  void *context;                  // self
  SAWords words;                  // what came back
  SADoubles doubles;
  void *error;                    // only meaningful for a function that throws
  void (*done)(struct SAAsyncCall *);
  void *info;
  struct SAAsyncCall *next;
} SAAsyncCall;

typedef SA_ASYNC void (*SAAsyncFn)(SA_ACTX void *, SA_AINT_PARAMS double, double, double, double, double, double, double, double, SA_SELF void *);
typedef SA_ASYNC void (*SAAsyncResume)(SA_ACTX void *);

// Calls waiting for their task to start. A task gets no pointer of its own
// (Swift would treat it as an object and release it), so it takes the next call.
static pthread_mutex_t sSAAsyncLock = PTHREAD_MUTEX_INITIALIZER;
static SAAsyncCall *sSAAsyncFirst, *sSAAsyncLast;

// The function is done: it continues here with its own context and its result.
SA_ASYNC static void SAAsyncReturned(SA_ACTX void *calleeContext, uintptr_t r0, uintptr_t r1, uintptr_t r2, uintptr_t r3,
                                     double d0, double d1, double d2, double d3, SA_SELF void *error) {
  typedef SA_SWIFTCALL void (*Dealloc)(void *);
  void **mine = (void **)((void **)calleeContext)[0];
  SAAsyncCall *st = (SAAsyncCall *)mine[2];
  st->words.w[0] = r0; st->words.w[1] = r1; st->words.w[2] = r2; st->words.w[3] = r3;
  st->doubles.d[0] = d0; st->doubles.d[1] = d1; st->doubles.d[2] = d2; st->doubles.d[3] = d3;
  st->error = error;
  ((Dealloc)SASwiftSymbol("swift_task_dealloc"))(calleeContext);
  st->done(st);
  // Our own step is done too: the task ends.
  ((SAAsyncResume)mine[1])(mine);
}

// The task's first step.
SA_ASYNC static void SAAsyncEntry(SA_ACTX void *context, SA_SELF void *unused) {
  typedef SA_SWIFTCALL void *(*Alloc)(size_t);
  pthread_mutex_lock(&sSAAsyncLock);
  SAAsyncCall *st = sSAAsyncFirst;
  if (st) sSAAsyncFirst = st->next;
  if (!sSAAsyncFirst) sSAAsyncLast = NULL;
  pthread_mutex_unlock(&sSAAsyncLock);
  if (!st) {
    ((SAAsyncResume)((void **)context)[1])(context);
    return;
  }
  void **callee = (void **)((Alloc)SASwiftSymbol("swift_task_alloc"))(st->contextSize);
  callee[0] = context;                    // who called
  callee[1] = (void *)SAAsyncReturned;    // where to continue
  ((void **)context)[2] = st;
  const uintptr_t *i = st->ints;
  const double *f = st->fps;
  ((SAAsyncFn)st->fn)(callee, SA_AINT_ARGS(i) f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7], st->context);
}

// An async function has a twin symbol ending in "Tu": where its code is
// (relative to the twin) and how big a context it needs.
static inline bool SAAsyncInfo(const void *twin, void **fn, uint32_t *contextSize) {
  if (!twin) return false;
  const int32_t *p = (const int32_t *)twin;
  *fn = (void *)((intptr_t)p + p[0]);
  *contextSize = (uint32_t)p[1];
  return true;
}

// Starts the call. st must stay alive until st->done ran.
static inline bool SAAsyncStart(SAAsyncCall *st) {
  typedef struct { void *task; void *context; } Pair;
  typedef SA_SWIFTCALL Pair (*Create)(size_t, void *, const void *, void *, void *, size_t);
  Create create = (Create)SASwiftSymbol("swift_task_create_common");
  if (!create || !st->fn || !SASwiftSymbol("swift_task_alloc") || !SASwiftSymbol("swift_task_dealloc")) return false;
  st->next = NULL;
  pthread_mutex_lock(&sSAAsyncLock);
  if (sSAAsyncLast) sSAAsyncLast->next = st;
  else sSAAsyncFirst = st;
  sSAAsyncLast = st;
  pthread_mutex_unlock(&sSAAsyncLock);
  // Priority "default" (0x15), and start right away (bit 12). The context holds
  // the two standard words and one of ours.
  create(0x15 | (1 << 12), NULL, NULL, (void *)SAAsyncEntry, NULL, 3 * sizeof(void *));
  return true;
}

#pragma mark The list of exported names of a loaded library

// Walks a Mach-O "export trie" (a compact tree of every exported name) and
// hands each full name to the callback, which returns false to stop.
// Returns the number of names seen.
typedef bool (*SATrieVisit)(const char *name, void *info);

static inline bool SAReadUleb(const uint8_t **p, const uint8_t *end, uint64_t *out) {
  uint64_t v = 0;
  int shift = 0;
  while (*p < end && shift < 64) {
    uint8_t b = *(*p)++;
    v |= (uint64_t)(b & 0x7F) << shift;
    if (!(b & 0x80)) { *out = v; return true; }
    shift += 7;
  }
  return false;
}

static inline long SAWalkExportTrie(const uint8_t *start, size_t size, SATrieVisit visit, void *info) {
  enum { MAX_DEPTH = 256, MAX_NAME = 2048, MAX_NODES = 4000000 };
  // One entry per level: where its list of children continues, how many are left, and its name length.
  struct Level { const uint8_t *next; uint32_t left; uint32_t nameLen; };
  static struct Level stack[MAX_DEPTH];
  static char name[MAX_NAME];
  const uint8_t *end = start + size;
  long seen = 0, nodes = 0;
  int depth = 0;
  const uint8_t *node = start;
  uint32_t nameLen = 0;
  if (!start || size == 0) return 0;
  for (;;) {
    // Enter "node": a name ends here when the first number isn't zero.
    const uint8_t *p = node;
    uint64_t terminal = 0;
    if (++nodes > MAX_NODES || !SAReadUleb(&p, end, &terminal) || terminal > (uint64_t)(end - p)) return seen;
    if (terminal > 0) {
      name[nameLen] = 0;
      seen++;
      if (!visit(name, info)) return seen;
    }
    p += terminal;
    if (p >= end) return seen;
    uint32_t left = *p++;
    if (depth >= MAX_DEPTH) return seen;
    stack[depth].next = p;
    stack[depth].left = left;
    stack[depth].nameLen = nameLen;
    depth++;
    // The next child, going back up while a level has none left.
    for (;;) {
      struct Level *lv = &stack[depth - 1];
      if (lv->left == 0) {
        if (--depth == 0) return seen;
        continue;
      }
      lv->left--;
      const uint8_t *q = lv->next;
      nameLen = lv->nameLen;
      while (q < end && *q) {
        if (nameLen + 1 >= MAX_NAME) return seen;
        name[nameLen++] = (char)*q++;
      }
      if (q >= end) return seen;
      q++;
      uint64_t offset = 0;
      if (!SAReadUleb(&q, end, &offset) || offset >= size) return seen;
      lv->next = q;
      node = start + offset;
      break;
    }
  }
}

#endif
