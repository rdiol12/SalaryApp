# Native plugins

Compiled code (Swift on iPhone, Kotlin on Android) that SalaryApp loads while
it runs, without a new build of SalaryApp. Apps in "האפליקציות שלי" call a
plugin with `api.plugin("name", { ...input })` and get its answer back.

Each plugin is a folder here:

- `plugin.json`: `{ "name", "version", "description" }`
- `Plugin.swift`: exports `salaryapp_plugin_info`, `salaryapp_plugin_call` and `salaryapp_plugin_free` (C functions, JSON text in and out)
- `Plugin.kt`: the class `salaryapp.plugin.Plugin` with `info(): String` and `call(input: String): String`

The "Build native plugin" workflow compiles a folder into one `<name>.salaryplugin`
file (a zip with `plugin.json`, `ios/plugin.dylib` and `android/plugin.jar`).
Open that file in SalaryApp: האפליקציות שלי ← תוספים.

## Signing on iPhone

iOS only loads code signed with the same certificate (Team ID) as SalaryApp,
the way LiveContainer does it without JIT. The workflow signs the `.dylib`
when the repository has these secrets:

- `IOS_CERT_P12_BASE64`: the certificate you sign SalaryApp with (the .p12 you use in SwiftIPA), as base64
- `IOS_CERT_PASSWORD`: its password

Without them the `.dylib` is only ad-hoc signed, and iOS won't load it.
SalaryApp shows the app's Team ID and the plugin's, so a mismatch is easy to see.
Android needs no signing.

## The plugins here

- `device-info`: model, system version and battery. The smallest example.
- `native-lab`: a bigger one. It covers a system monitor (battery, heat, low power mode, disk, the app's memory, uptime), the flashlight with brightness levels, haptics, SHA-256 (CryptoKit / MessageDigest) and three speed tests. The example app "מעבדה נייטיב" (docs/examples/native-lab) uses all of it, and runs each speed test in JavaScript too to compare.

When you add a new plugin folder, also add its name to the `options` list in `.github/workflows/plugin.yml`, so it shows up in the workflow's menu.
