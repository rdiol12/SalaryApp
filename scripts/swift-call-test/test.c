#include <stdio.h>
#include <stdlib.h>
#include <semaphore.h>
#include "SASwiftCore.h"
static int bad = 0;
#define OK(name, cond) do { if (cond) printf("ok   %s\n", name); else { printf("FAIL %s\n", name); bad++; } } while (0)
static void *sym(const char *n) { void *p = SASwiftSymbol(n); if (!p) { printf("no symbol %s\n", n); exit(2); } return p; }
static SACall fresh(void) { SACall c; memset(&c, 0, sizeof c); return c; }
static void asyncDone(SAAsyncCall *st) { sem_post((sem_t *)st->info); }
static SAAsyncCall *runAsync(const char *symbol, SAAsyncCall *st) {
  char twin[300]; snprintf(twin, sizeof twin, "%sTu", symbol);
  sem_t s; sem_init(&s, 0, 0); st->done = asyncDone; st->info = &s;
  if (!SAAsyncInfo(SASwiftSymbol(twin), &st->fn, &st->contextSize) || !SAAsyncStart(st)) { printf("cannot start %s\n", symbol); exit(2); }
  sem_wait(&s); return st;
}
static SAAsyncCall freshAsync(void) { SAAsyncCall a; memset(&a, 0, sizeof a); return a; }
int main(void) {
  void *err = NULL; SACall c; SAWords r; SADoubles d;
  c = fresh(); SAPushInt(&c, 20); SAPushInt(&c, 22);
  r = SACallWords(sym("$s4Test7addIntsyS2i_SitF"), &c, &err); OK("ints", r.w[0] == 42 && !err);
  c = fresh(); SAPushInt(&c, 2); SAPushDouble(&c, 1.5); SAPushInt(&c, 3); SAPushDouble(&c, 0.25);
  d = SACallDoubles(sym("$s4Test3mixySdSi_SdSiSdtF"), &c, &err); OK("mixed ints and doubles", d.d[0] == 3.75);
  c = fresh(); for (int i = 1; i <= 8; i++) SAPushInt(&c, i);
  r = SACallWords(sym("$s4Test4manyyS2i_S7itF"), &c, &err); OK("eight ints", r.w[0] == 204);
  c = fresh(); SAPushInt(&c, 1); SAPushFloat(&c, 2.5f);
  d = SACallDoubles(sym("$s4Test4flagySfSb_SftF"), &c, &err); float f; memcpy(&f, &d.d[0], 4); OK("bool and float", f == 5.0f);

  const void *tString = SATypeByMangledName("SS"), *tInt = SATypeByMangledName("Si");
  OK("types", tString && tInt && SATypeSize(tString) == 16 && SATypeSize(tInt) == 8 && SATypeIsPlainData(tInt) && !SATypeIsPlainData(tString));
  OK("unknown type", SATypeByMangledName("4Test5NopeXV") == NULL);
  uintptr_t s[2]; OK("make string", SAMakeString("שלום ron", s));
  c = fresh(); SAPushInt(&c, s[0]); SAPushInt(&c, s[1]);
  r = SACallWords(sym("$s4Test6strLenySiSSF"), &c, &err); OK("string arg", r.w[0] == 12);
  c = fresh(); SAPushInt(&c, s[0]); SAPushInt(&c, s[1]);
  r = SACallWords(sym("$s4Test5greetyS2SF"), &c, &err);
  uintptr_t g[2] = { r.w[0], r.w[1] };
  c = fresh(); SAPushInt(&c, g[0]); SAPushInt(&c, g[1]);
  r = SACallWords(sym("$s4Test6strLenySiSSF"), &c, &err); OK("string result", r.w[0] == 7 + 12 + 51);
  // a method on a 2-word struct: self goes last, in normal registers
  c = fresh(); SAPushInt(&c, 3); SAPushInt(&c, s[0]); SAPushInt(&c, s[1]);
  r = SACallWords(sym("$sSS4TestE5shoutySSSiF"), &c, &err);
  uintptr_t sh[2] = { r.w[0], r.w[1] };
  c = fresh(); SAPushInt(&c, sh[0]); SAPushInt(&c, sh[1]);
  r = SACallWords(sym("$s4Test6strLenySiSSF"), &c, &err); OK("struct method", r.w[0] == 36);
  SADestroyValue(sh, tString); SADestroyValue(g, tString);

  const void *tBig = SATypeByMangledName("4Test3BigV"); OK("struct type", tBig && SATypeSize(tBig) == 40);
  intptr_t big[5] = {0};
  c = fresh(); c.indirect = big; SAPushInt(&c, 10);
  SACallWords(sym("$s4Test7makeBigyAA0C0VSiF"), &c, &err); OK("big result", big[0] == 10 && big[4] == 14);
  c = fresh(); SAPushInt(&c, (uintptr_t)big);
  r = SACallWords(sym("$s4Test6sumBigySiAA0C0VF"), &c, &err); OK("big arg", r.w[0] == 60);
  c = fresh(); SAPushDouble(&c, 1); SAPushDouble(&c, 2); SAPushDouble(&c, 3);
  d = SACallDoubles(sym("$s4Test5scaleyAA2PtVAD_SdtF"), &c, &err); OK("doubles struct", d.d[0] == 3 && d.d[1] == 6);

  c = fresh(); SAPushInt(&c, 21);
  r = SACallWords(sym("$s4Test5failsyS2iKF"), &c, &err); OK("throws: fine", r.w[0] == 42 && !err);
  c = fresh(); SAPushInt(&c, (uintptr_t)-1);
  SACallWords(sym("$s4Test5failsyS2iKF"), &c, &err); OK("throws: error", err != NULL); SAReleaseError(err); err = NULL;

  const void *tCounter = SATypeByMangledName("4Test7CounterC"); OK("class type", tCounter != NULL);
  c = fresh(); SAPushInt(&c, 100); c.context = (void *)tCounter;
  r = SACallWords(sym("$s4Test7CounterC5startACSi_tcfC"), &c, &err); void *obj = (void *)r.w[0];
  c = fresh(); SAPushInt(&c, 5); c.context = obj;
  r = SACallWords(sym("$s4Test7CounterC4bump2byS2i_tF"), &c, &err);
  c = fresh(); SAPushInt(&c, 5); c.context = obj;
  r = SACallWords(sym("$s4Test7CounterC4bump2byS2i_tF"), &c, &err); OK("class init and method", r.w[0] == 110);
  SADestroyValue(&obj, tCounter);

  const void *w = SAWitness(tInt, sym("$ss23CustomStringConvertibleMp")); OK("witness", w != NULL);
  OK("no witness", SAWitness(tBig, sym("$ss23CustomStringConvertibleMp")) == NULL);
  intptr_t n = 1234;
  c = fresh(); SAPushInt(&c, (uintptr_t)&n); SAPushInt(&c, (uintptr_t)tInt); SAPushInt(&c, (uintptr_t)w);
  r = SACallWords(sym("$s4Test8describeySSxs23CustomStringConvertibleRzlF"), &c, &err);
  uintptr_t ds[2] = { r.w[0], r.w[1] };
  c = fresh(); SAPushInt(&c, ds[0]); SAPushInt(&c, ds[1]);
  r = SACallWords(sym("$s4Test6strLenySiSSF"), &c, &err); OK("generic with protocol", r.w[0] == 6);
  uintptr_t copy[2] = {0};
  c = fresh(); c.indirect = copy; SAPushInt(&c, (uintptr_t)s); SAPushInt(&c, (uintptr_t)tString);
  SACallWords(sym("$s4Test8identityyxxlF"), &c, &err);
  c = fresh(); SAPushInt(&c, copy[0]); SAPushInt(&c, copy[1]);
  r = SACallWords(sym("$s4Test6strLenySiSSF"), &c, &err); OK("generic result", r.w[0] == 12);
  SADestroyValue(copy, tString); SADestroyValue(s, tString);
  c = fresh(); SAPushInt(&c, 7);
  r = SACallWords(sym("$s4Test4pairySi_SStSiF"), &c, &err);
  uintptr_t ps[2] = { r.w[1], r.w[2] };
  c = fresh(); SAPushInt(&c, ps[0]); SAPushInt(&c, ps[1]);
  SAWords r2 = SACallWords(sym("$s4Test6strLenySiSSF"), &c, &err); OK("tuple result", r.w[0] == 7 && r2.w[0] == 3);
  // more values than registers: the rest go on the stack
  uintptr_t ls[2]; SAMakeString("abc", ls);
  c = fresh(); for (int i = 1; i <= 12; i++) SAPushInt(&c, i); SAPushDouble(&c, 1000.5); SAPushInt(&c, ls[0]); SAPushInt(&c, ls[1]);
  r = SACallWords(sym("$s4Test4lotsyS2i_S11iSdSStF"), &c, &err); OK("14 values, some on the stack", r.w[0] == 650 + 1000 + 3);
  OK("no room for a 17th", ({ SACall f = fresh(); bool ok = true; for (int i = 0; i < 17; i++) ok = SAPushInt(&f, i); !ok; }));

  // async
  SAAsyncCall a = freshAsync(); a.ints[0] = 20; a.ints[1] = 22;
  OK("async ints", runAsync("$s4Test7slowAddyS2i_SitYaF", &a)->words.w[0] == 42);
  a = freshAsync(); a.fps[0] = 9;
  OK("async double", runAsync("$s4Test8slowHalfyS2dYaF", &a)->doubles.d[0] == 4.5);
  uintptr_t as[2]; SAMakeString("ron", as);
  a = freshAsync(); a.ints[0] = as[0]; a.ints[1] = as[1]; runAsync("$s4Test9slowGreetyS2SYaKF", &a);
  uintptr_t ag[2] = { a.words.w[0], a.words.w[1] };
  c = fresh(); SAPushInt(&c, ag[0]); SAPushInt(&c, ag[1]);
  r = SACallWords(sym("$s4Test6strLenySiSSF"), &c, &err); OK("async string, no error", r.w[0] == 6 && a.error == NULL);
  uintptr_t ae[2]; SAMakeString("", ae);
  a = freshAsync(); a.ints[0] = ae[0]; a.ints[1] = ae[1]; runAsync("$s4Test9slowGreetyS2SYaKF", &a);
  OK("async throws", a.error != NULL); SAReleaseError(a.error);
  intptr_t abig[5] = {0};
  a = freshAsync(); a.ints[0] = (uintptr_t)abig; a.ints[1] = 7; runAsync("$s4Test7slowBigyAA0C0VSiYaF", &a);
  OK("async big result", abig[0] == 7 && abig[4] == 5);
  c = fresh(); c.context = (void *)SATypeByMangledName("4Test4BankC");
  void *bank = (void *)SACallWords(sym("$s4Test4BankCACycfC"), &c, &err).w[0];
  for (int i = 0; i < 3; i++) { a = freshAsync(); a.ints[0] = 5; a.context = bank; runAsync("$s4Test4BankC3addyS2iYaF", &a); }
  OK("async actor method", a.words.w[0] == 15);
  long total = 0;
  for (int i = 0; i < 500; i++) { a = freshAsync(); a.ints[0] = (uintptr_t)i; a.ints[1] = 1; total += (long)runAsync("$s4Test7slowAddyS2i_SitYaF", &a)->words.w[0]; }
  OK("500 async calls in a row", total == 125250);
  OK("not async", SASwiftSymbol("$s4Test7addIntsyS2i_SitFTu") == NULL);

  char *dm = SADemangle("$s4Test5failsyS2iKF"); OK("demangle", dm && strstr(dm, "Test.fails(Swift.Int) throws")); printf("     %s\n", dm ? dm : "-"); free(dm);
  printf(bad ? "%d FAILED\n" : "all passed\n", bad);
  return bad;
}
