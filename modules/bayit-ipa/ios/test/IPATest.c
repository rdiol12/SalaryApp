// The file the IPA check loads (BayitIPATest.bin in the app). CI builds it
// with only a plain (ad hoc) signature, which iOS refuses. Bayit signs a
// copy with the user's own certificate and loads it: if that works, Bayit
// can load the code of an .ipa the same way.
#include <dlfcn.h>
#include <stdlib.h>

__attribute__((constructor)) static void bayit_ipa_test_loaded(void) {
  Dl_info info;
  if (dladdr((const void *)bayit_ipa_test_loaded, &info) && info.dli_fname) {
    setenv("BAYIT_IPA_TEST_LOADED", info.dli_fname, 1);
  } else {
    setenv("BAYIT_IPA_TEST_LOADED", "1", 1);
  }
}

int bayit_ipa_test_answer(void) { return 42; }
