import { objc, java } from "salaryapp";

// The phone's own code, called by name: Objective-C on iPhone, Java on
// Android. Nothing here is compiled; SalaryApp's bridge does the calls.
// Every function returns a Promise.

export const isIOS = () => objc.available();
export const isAndroid = () => java.available();

const BAT_STATE = ["לא ידוע", "לא בטעינה", "בטעינה", "מלאה"];
const THERMAL = ["nominal", "fair", "serious", "critical"];

/* ---------------- iPhone (Objective-C) ---------------- */
const ios = {
  async info() {
    const dev = await objc.UIDevice.currentDevice();
    await dev.setBatteryMonitoringEnabled(true);
    const proc = await objc.NSProcessInfo.processInfo();
    const screen = await objc.UIScreen.mainScreen();
    const [model, system, version, level, state, thermal, lowPower, mem, cores, active, uptime, brightness, bounds, scale] = await Promise.all([
      dev.model(), dev.systemName(), dev.systemVersion(), dev.batteryLevel(), dev.batteryState(),
      proc.thermalState(), proc.isLowPowerModeEnabled(), proc.physicalMemory(), proc.processorCount(), proc.activeProcessorCount(), proc.systemUptime(),
      screen.brightness(), screen.bounds(), screen.scale(),
    ]);
    return {
      model, system, version,
      battery: level, charging: state === 2 || state === 3, batteryText: BAT_STATE[state] || "",
      thermal: THERMAL[thermal] || "unknown", lowPower, memoryGB: mem / 1073741824, cores, active, uptime,
      brightness, screen: `${Math.round(bounds.width * scale)}×${Math.round(bounds.height * scale)}`,
    };
  },
  async disk() {
    const fm = await objc.NSFileManager.defaultManager();
    const home = await fm.attributesOfFileSystemForPath_error_("/var/mobile", null).catch(() => fm.attributesOfFileSystemForPath_error_("/", null));
    return { freeGB: home.NSFileSystemFreeSize / 1073741824, totalGB: home.NSFileSystemSize / 1073741824 };
  },
  async torch(on, level) {
    const cam = await objc.AVCaptureDevice.defaultDeviceWithMediaType_("vide");
    if (!cam || !(await cam.hasTorch())) throw new Error("אין פנס");
    await cam.lockForConfiguration_(null);
    try {
      if (on) await cam.setTorchModeOnWithLevel_error_(level, null);
      else await cam.setTorchMode_(0);
    } finally {
      await cam.unlockForConfiguration();
    }
  },
  async setBrightness(v) {
    const screen = await objc.UIScreen.mainScreen();
    await screen.setBrightness_(v);
  },
  async haptic(style) {
    if (["success", "warning", "error"].includes(style)) {
      const g = await objc.UINotificationFeedbackGenerator.new();
      await g.notificationOccurred_(["success", "warning", "error"].indexOf(style));
    } else {
      const g = await objc.UIImpactFeedbackGenerator.new("initWithStyle", { light: 0, medium: 1, heavy: 2, soft: 3, rigid: 4 }[style] ?? 1);
      await g.impactOccurred();
    }
  },
  async keepAwake(on) {
    const app = await objc.UIApplication.sharedApplication();
    await app.setIdleTimerDisabled_(on);
  },
};

/* ---------------- Android (Java) ---------------- */
const android = {
  async info() {
    const ctx = await java.context();
    const Build = java.cls("android.os.Build");
    const Version = java.cls("android.os.Build$VERSION");
    const bm = await ctx.getSystemService("batterymanager");
    const pm = await ctx.getSystemService("power");
    const am = await ctx.getSystemService("activity");
    const mi = await java.cls("android.app.ActivityManager$MemoryInfo").new();
    await am.getMemoryInfo(mi);
    const sdk = await Version.get("SDK_INT");
    const [model, maker, version, level, charging, lowPower, total, cores, uptime] = await Promise.all([
      Build.get("MODEL"), Build.get("MANUFACTURER"), Version.get("RELEASE"),
      bm.getIntProperty(4), bm.isCharging(), pm.isPowerSaveMode(), mi.get("totalMem"),
      (await java.cls("java.lang.Runtime").getRuntime()).availableProcessors(),
      java.cls("android.os.SystemClock").elapsedRealtime(),
    ]);
    const thermal = sdk >= 29 ? ["nominal", "nominal", "fair", "serious", "critical", "critical", "critical"][await pm.getCurrentThermalStatus()] : "unknown";
    const act = await java.activity().catch(() => null);
    let brightness = null;
    if (act) {
      const lp = await (await act.getWindow()).getAttributes();
      brightness = await lp.get("screenBrightness");
    }
    return {
      model: `${maker} ${model}`, system: "Android", version,
      battery: level / 100, charging, batteryText: charging ? "בטעינה" : "לא בטעינה",
      thermal, lowPower, memoryGB: total / 1073741824, cores, active: cores, uptime: uptime / 1000,
      brightness: brightness != null && brightness >= 0 ? brightness : null, screen: "",
    };
  },
  async disk() {
    const ctx = await java.context();
    const path = await (await ctx.getFilesDir()).getAbsolutePath();
    const fs = await java.cls("android.os.StatFs").new(path);
    return { freeGB: (await fs.getAvailableBytes()) / 1073741824, totalGB: (await fs.getTotalBytes()) / 1073741824 };
  },
  async torch(on) {
    const ctx = await java.context();
    const cm = await ctx.getSystemService("camera");
    const ids = await cm.getCameraIdList();
    if (!ids.length) throw new Error("אין פנס");
    await cm.setTorchMode(ids[0], on);
  },
  async setBrightness(v) {
    const act = await java.activity();
    const win = await act.getWindow();
    const lp = await win.getAttributes();
    await lp.set("screenBrightness", v);
    await win.ui.setAttributes(lp);
  },
  async haptic(style) {
    const ctx = await java.context();
    const vib = await ctx.getSystemService("vibrator");
    const ms = { light: 12, soft: 12, medium: 25, heavy: 45, rigid: 45, success: 30, warning: 60, error: 90 }[style] || 25;
    const effect = await java.cls("android.os.VibrationEffect").createOneShot(ms, 255);
    await vib.vibrate(effect);
  },
  async keepAwake(on) {
    const win = await (await java.activity()).getWindow();
    if (on) await win.ui.addFlags(128);
    else await win.ui.clearFlags(128);
  },
};

/* ---------------- Callbacks: the phone calls the app ---------------- */
// Motion: calls onSample({ x, y, z }) about 10 times a second; returns stop().
export async function watchMotion(onSample) {
  if (isIOS()) {
    await objc.loadFramework("CoreMotion");
    const mm = await objc.CMMotionManager.new();
    if (!(await mm.isAccelerometerAvailable())) throw new Error("אין חיישן תנועה");
    await mm.setAccelerometerUpdateInterval_(0.1);
    const queue = await objc.NSOperationQueue.mainQueue();
    // A block with two objects: (CMAccelerometerData, NSError).
    const handler = await objc.block("@@", async (data) => {
      if (!data) return;
      const a = await data.acceleration(); // struct CMAcceleration: { values: [x, y, z] }
      data.release();
      onSample({ x: a.values[0], y: a.values[1], z: a.values[2] });
    });
    await mm.startAccelerometerUpdatesToQueue_withHandler_(queue, handler);
    return () => mm.stopAccelerometerUpdates();
  }
  const ctx = await java.context();
  const sm = await ctx.getSystemService("sensor");
  const sensor = await sm.getDefaultSensor(1); // TYPE_ACCELEROMETER
  if (!sensor) throw new Error("אין חיישן תנועה");
  let busy = false;
  const listener = await java.proxy("android.hardware.SensorEventListener", {
    async onSensorChanged(e) {
      if (busy) return;
      busy = true;
      const v = await e.get("values"); // m/s², so divide by g
      busy = false;
      onSample({ x: -v[0] / 9.81, y: -v[1] / 9.81, z: -v[2] / 9.81 });
    },
    onAccuracyChanged() {},
  });
  await sm.registerListener(listener, sensor, 2); // SENSOR_DELAY_UI
  return () => sm.unregisterListener(listener);
}

/* ---------------- A native view inside the app ---------------- */
// iPhone: an Apple map (MapKit) with a pin. Android: the system calendar,
// which tells the app when a day is picked. Returns the view object.
export async function makeNativeView(onEvent) {
  if (isIOS()) {
    await objc.loadFramework("MapKit");
    const map = await objc.MKMapView.new("initWithFrame", { x: 0, y: 0, width: 360, height: 320 });
    const center = { values: [32.0853, 34.7818] }; // CLLocationCoordinate2D, Tel Aviv
    const camera = await objc.MKMapCamera.cameraLookingAtCenterCoordinate_fromDistance_pitch_heading_(center, 2500, 45, 0);
    await map.setCamera_(camera);
    const pin = await objc.MKPointAnnotation.new();
    await pin.setCoordinate_(center);
    await pin.setTitle_("כיכר דיזנגוף");
    await map.addAnnotation_(pin);
    // A delegate: the map tells the app when it moved.
    const del = await objc.delegate(["MKMapViewDelegate"], {
      async mapView_regionDidChangeAnimated_(m) {
        const c = await m.centerCoordinate();
        onEvent(`מרכז: ${c.values[0].toFixed(4)}, ${c.values[1].toFixed(4)}`);
      },
    });
    await map.setDelegate_(del);
    return map;
  }
  const act = await java.activity();
  const cal = await java.cls("android.widget.CalendarView").new(act);
  const listener = await java.proxy("android.widget.CalendarView$OnDateChangeListener", {
    onSelectedDayChange(view, y, m, d) { onEvent(`נבחר: ${d}/${m + 1}/${y}`); },
  });
  await cal.ui.setOnDateChangeListener(listener);
  return cal;
}

export const phone = () => (isIOS() ? ios : isAndroid() ? android : null);

// Classes worth exploring on each phone.
export const SUGGESTED = {
  ios: ["UIDevice", "UIScreen", "NSProcessInfo", "UIApplication", "AVCaptureDevice", "NSFileManager", "NSLocale", "NSTimeZone", "UIPasteboard", "NSUserDefaults"],
  android: ["android.os.Build", "android.os.Build$VERSION", "android.os.SystemClock", "java.lang.Runtime", "java.util.Locale", "java.util.TimeZone", "java.lang.System", "android.os.Environment"],
};
