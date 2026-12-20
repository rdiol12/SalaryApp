<div align="center">

<a href="https://www.buymeacoffee.com/rdiol12" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="45"></a>

<br><br>

<img src="assets/icon.png" alt="בית" width="110">

# בית (Bayit) · האפליקציה שמריצה את האפליקציות שלך

**אפליקציה אחת שמריצה אפליקציות: שכר ומשמרות, ואפליקציות שבונים בטלפון עצמו ב-React, Python, Lua, ואפילו Swift. בלי שרת ובלי אינטרנט.**

<sub>Bayit: a host app for iOS and Android that runs apps inside it. Salary tracking with Israeli net pay is the first one; you build the rest on the phone. React Native + Expo.</sub>

<br>

<img src="https://img.shields.io/badge/Expo%20SDK-58-2b3137?style=for-the-badge" alt="Expo SDK 58"> <img src="https://img.shields.io/badge/iOS%20%7C%20Android-2b3137?style=for-the-badge" alt="iOS | Android"> <img src="https://img.shields.io/badge/Open%20Source-2b3137?style=for-the-badge" alt="Open Source">

<br><br>

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/bayit-home.png" alt="מסך הבית" width="230"><br><sub><b>מסך הבית</b></sub></td>
    <td align="center"><img src="docs/screenshots/react-apps.gif" alt="אפליקציה שנבנתה בתוך בית" width="230"><br><sub><b>אפליקציה משלכם</b></sub></td>
    <td align="center"><img src="docs/screenshots/tour.gif" alt="אפליקציית השכר" width="230"><br><sub><b>אפליקציית השכר</b></sub></td>
  </tr>
</table>

</div>

---

<div dir="rtl" align="right">

## תוכן עניינים

- [מסך הבית](#מסך-הבית)
- [האפליקציות של בית: בונים אפליקציה בתוך האפליקציה](#האפליקציות-של-בית-בונים-אפליקציה-בתוך-האפליקציה)
- [אפליקציית השכר](#אפליקציית-השכר)
- [התקנה והרצה](#התקנה-והרצה)
- [בנייה (Build)](#בנייה-build)
- [טכנולוגיות](#טכנולוגיות)
- [מבנה הפרויקט](#מבנה-הפרויקט)

## מסך הבית

<div align="center">
<img src="docs/screenshots/bayit-home.png" alt="מסך הבית של בית: שכר, אפליקציות שנבנו בתוך בית, והאפליקציות שלי" width="270">
</div>

בית נפתח במסך שבו כל אפליקציה היא אריח: **שכר** ראשונה, אחריה האפליקציות שבניתם או טענתם, ובסוף **"האפליקציות שלי"** ליצירה ועריכה.

- נגיעה באריח פותחת את האפליקציה, וסגירה שלה מחזירה לבית.
- לחיצה ארוכה על אריח: בית ייפתח ישר באפליקציה הזו (ברק קטן מסמן אותה). לחיצה ארוכה נוספת מחזירה את הפתיחה למסך הבית.
- הכול נשאר בטלפון ועובד בלי אינטרנט. רק אפליקציה שאישרתם לה יכולה להשתמש באינטרנט.

## האפליקציות של בית: בונים אפליקציה בתוך האפליקציה

<div align="center">
<img src="docs/screenshots/mini-apps.gif" alt="בניית אפליקציה: עיצוב, מודול קוד עם בדיקת תחביר, שמירה ואייקון במסך הבית" width="320">
</div>

במסך הבית, **"האפליקציות שלי"** בונה אפליקציה שלמה בתוך בית: מסכים משלה, נתונים משלה, קוד משלה ועיצוב משלה. היא מקבלת אריח במסך הבית של בית, ואפשר להוסיף לה גם אייקון משלה במסך הבית של הטלפון, שפותח ישר אותה. הכול עובד בלי אינטרנט, ואפליקציה שאישרתם לה יכולה להשתמש בו.

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/mini-apps-list.png" alt="רשימת האפליקציות" width="200"><br><b>האפליקציות שלי</b><br><sub>אפליקציה חדשה, או טעינת קבצים מהטלפון</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/mini-apps-design.png" alt="עיצוב" width="200"><br><b>עיצוב והתנהגות</b><br><sub>צבעים, גופן, גודל טקסט, פינות, כותרת וסרגל לשוניות</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/mini-apps-code.png" alt="מודול קוד עם שגיאת תחביר" width="200"><br><b>מודולי קוד</b><br><sub>התחביר נבדק בזמן הכתיבה, עם מספר השורה</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/mini-apps-icon.png" alt="בחירת אייקון" width="200"><br><b>אייקון למסך הבית</b><br><sub>אימוג׳י וצבע, האייקון המקורי או תמונה</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/mini-apps-home.png" alt="האייקון במסך הבית" width="200"><br><b>במסך הבית</b><br><sub>המחשה: אייקון נפרד לכל אפליקציה</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/mini-apps-open.png" alt="האפליקציה פתוחה" width="200"><br><b>נפתחת ישר</b><br><sub>עם המסכים, הלשוניות והצבעים שלה</sub></td>
  </tr>
</table>

### מה אפשר לבנות

- **מסכים**: כל הבלוקים של עורך המסכים (כרטיסים, גרפים, כללים, סקריפטים), ועוד בלוק תמונה ובלוק HTML/CSS חופשי.
- **קוד בכמה שפות**: JavaScript, TypeScript, Python, Lua ו-React (JSX/TSX). כל השפות כלולות באפליקציה ורצות בארגז חול סגור, בלי רשת. מודולים נטענים עם `api.require("שם")`, וב-Python עם `import שם`.
- **בדיקת תחביר**: כל מודול נבדק בזמן הכתיבה ולפני שמירה. שגיאה מראה את השורה ואת שם המודול.
- **יכולות הטלפון**: רטט, התראות, שיתוף, הדפסה ל-PDF, שמירת קובץ, בחירת תמונה, ונתונים שנשמרים לאפליקציה (`api.store`).
- **עיצוב**: מצב בהיר או כהה, צבע ראשי, רקע, כרטיסים, טקסט, 8 גופנים, גודל טקסט ופינות.
- **קבצים**: כל אפליקציה נשמרת גם כתיקייה `miniapps/<id>/` עם `app.json` וקובצי קוד (`.js` `.ts` `.py` `.lua`). אפשר להעתיק לשם קבצים מאפליקציית הקבצים, או לטעון אותם מ"טעינת קבצים", והאפליקציה טוענת כל אחד מהם. אפשר גם לשתף אפליקציה שלמה כקובץ.

### אפליקציות בקוד React

<div align="center">
<img src="docs/screenshots/react-apps.gif" alt="טעינת אפליקציית React מקובץ zip, שימוש בה ועריכת הקוד עם בדיקת תחביר" width="320">
</div>

אפשר לכתוב אפליקציה שלמה ב-React (JSX או TSX) עם רכיבי React Native: `View`, `Text`, `Image`, `ScrollView`, `TextInput`, `Switch`, `Pressable`, `Button` ועוד, וכל ה-hooks של React. הקוד רץ בארגז החול הסגור, והאפליקציה מציירת את מה שהוא מחזיר ברכיבים האמיתיים של הטלפון.

```jsx
import { useState } from "react";
import { View, Text, Pressable } from "react-native";
import { useData, useStore, api, Stack, useNav, Icon, LineChart } from "salaryapp";
import Stat from "./Stat"; // קובץ נוסף באותה אפליקציה

export default function App() {
  const data = useData();                       // נטו, שעות, משמרות, יעד – חי
  const [tips, setTips] = useStore("tips", []); // נשמר בטלפון ובגיבוי
  ...
}
```

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/react-apps-zip.png" alt="טעינה מקובץ zip" width="200"><br><b>מקובץ ‎.zip</b><br><sub>App.jsx וכל הקבצים שלידו, או "פתיחה באמצעות בית" מכל אפליקציה</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/react-apps-open.png" alt="אפליקציית React פתוחה" width="200"><br><b>רכיבים אמיתיים</b><br><sub>מסך מלא, בלי החלקים של בית</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/react-apps-code.png" alt="שגיאת תחביר בקוד React" width="200"><br><b>עריכה בטלפון</b><br><sub>התחביר נבדק תוך כדי כתיבה, עם השורה</sub></td>
  </tr>
</table>

### דוגמאות מוכנות

<img src="docs/screenshots/react-examples.png" alt="אפליקציות לדוגמה: משחק, תכנון משמרות, קבלות, משמרת לילה, הכסף שלי, התלוש שלי" width="100%">

ב"האפליקציות שלי" ← "דוגמאות מוכנות" יש ארבע עשרה אפליקציות שכתובות ב-React, ביניהן: **תופסים משכורת** (משחק: גוררים ארנק ותופסים מטבעות), **תכנון משמרות** (לוח חודשי שמכניס משמרות לאפליקציית השכר וללוח השנה בטלפון), **קבלות** (מצלמים קבלות ושולחים קובץ לבקשת החזר), **משמרת לילה** (שעון 24 שעות עם שעות נוספות), **הכסף שלי** ו**התלוש שלי** (מברוטו לנטו). הקוד שלהן נמצא ב-[`docs/examples`](docs/examples), וכל אחת גם כקובץ ‎.zip שאפשר לפתוח בטלפון עם "פתיחה באמצעות בית".

<img src="docs/screenshots/everyday-apps.png" alt="אפליקציות יומיומיות: פתקים, ציור, מזג אוויר, הרגלים, ריכוז" width="100%">

לא הכול חייב להיות קשור למשכורת. יש גם אפליקציות יומיומיות: **פתקים** (חיפוש, צבעים, נעיצה, נשמרים במסד נתונים), **ציור** (מציירים עם האצבע, הציור נשמר), **מזג אוויר** (תחזית לשבוע, צריך אישור לאינטרנט), **הרגלים** (רצף ימים ומפת 12 שבועות) ו**ריכוז** (טיימר פומודורו עם התראה בסוף).

### עוד יכולות לאפליקציות בקוד React

| | איך |
|---|---|
| אינטרנט | `fetch()` או `api.fetch()`, ותמונות מ-https. רק לאפליקציה שאישרתם: היא שואלת פעם אחת, ואפשר לכבות ב"הרשאות". בית עצמו נשאר בלי אינטרנט. |
| יכולות הטלפון | `api.device.location()`, `takePhoto()`, `pickContact()`, `addToCalendar({...})`, `motion()`, `clipboard.get/set`. כל אחת מבקשת הרשאה בפעם הראשונה. |
| מסכים | `<Stack screens={{ home: Home, item: Item }} />` ו-`useNav()`: `nav.push("item", { id })` פותח מסך עם כפתור חזרה, `nav.back()` חוזר. |
| עיצוב | אייקונים (`Icon` או `Ionicons` מ-`@expo/vector-icons`), מעברי צבע (`LinearGradient` מ-`expo-linear-gradient`), ציור ב-SVG (`react-native-svg`), חלונות קופצים (`Modal`), רשימות (`FlatList`) ואנימציות (`<AnimatedView entering="up" layout>`). בעברית המסך מסודר מימין לשמאל. |
| מגע | `onTouchStart`/`onTouchMove`/`onPress` מקבלים את מיקום האצבע (`e.nativeEvent.pageX`), אז אפשר לגרור, לצייר ולשחק. |
| גרפים | `BarChart`, `LineChart` ו-`ProgressRing` מ-`salaryapp`, ציור SVG אמיתי. |
| מסד נתונים | SQLite אמיתי לכל אפליקציה: `db.run("INSERT ...", [ערכים])`, `db.all("SELECT ...")`, `db.transaction(...)`, ו-`useQuery("SELECT ...")` שמצייר מחדש כשהנתונים משתנים. נשמר כקובץ ‎`data.sqlite` של האפליקציה ונכלל בגיבוי. רץ בתוך האפליקציה, בלי אינטרנט. |
| חבילות npm | בדף של האפליקציה ← "חבילות": כותבים שם (`date-fns`, `zod`, `chess.js`) ולוחצים "התקנה". בית מוריד רק אז, שומר רק את הקבצים שבשימוש, מקמפל לבד (import/export ו-JSX), ואחר כך `import` עובד בלי אינטרנט. `package.json` בקובץ ‎.zip אומר מה להתקין, וקובצי ‎`.patch` (כמו patch-package) מתקנים חבילות לפני השימוש. רק JavaScript: חבילה עם Swift או Kotlin צריכה גרסה חדשה של בית. |
| חבילות עם Swift/Kotlin | נכנסות בבנייה: האפליקציה מוסיפה אותן לרשימה ("העתקת הרשימה לבנייה"), מדביקים בתיבה `native_packages` כשמתחילים בנייה (או מוסיפים ל-`native-packages.json`), והבנייה מתקינה ומקמפלת אותן (`scripts/native-packages.js`). אחרי זה `import MapView from "react-native-maps"` עובד: רכיבים מצוירים על ידי בית, ופונקציות נקראות דרכה ומחזירות ערכים פשוטים. |
| תוספים מקומפלים (ניסוי) | קוד Swift/Kotlin שנטען **בלי** בנייה חדשה, כמו ב-LiveContainer: תיקייה ב-[`native-plugins`](native-plugins) נבנית בפעולה "Build native plugin" לקובץ ‎`.salaryplugin`, פותחים אותו ב"האפליקציות שלי" ← תוספים, ואפליקציות קוראות לו עם `api.plugin("device-info", { method: "battery" })`. ב-iPhone הקובץ חייב להיות חתום באותה תעודה כמו בית (הסודות `IOS_CERT_P12_BASE64` ו-`IOS_CERT_PASSWORD`). טוען התוספים עצמו נכנס בבנייה אחת. |
| ישר לטלפון, בלי קומפילציה | `objc` (iPhone) ו-`java` (Android) מ-`"salaryapp"` קוראים לכל מחלקה ופעולה של הטלפון לפי שם, דרך ה-runtime של Objective-C וה-reflection של Java, בלי לבנות כלום: `const dev = await objc.UIDevice.currentDevice(); await dev.batteryLevel()`. ב-Objective-C קו תחתון הוא נקודתיים (`setTorchModeOnWithLevel_error_(0.5, null)`), `Cls.new("initWithStyle", 2)` יוצר אובייקט, ו-`x.ui.method()` רץ על ה-thread של המסך באנדרואיד. האפליקציה שואלת פעם אחת "גישה ישירה לטלפון". הדוגמה "ישר לטלפון" מראה נתונים חיים, פנס, בהירות, רטט וחוקר מחלקות. SwiftUI ו־CryptoKit זמינים בנפרד, בשורה הבאה. הגשר נכנס בבנייה אחת. |
| ישר לטלפון: קריאות חזרה ותצוגות | הטלפון קורא לאפליקציה: `objc.block("@@", (data, err) => …)` ל-completion handlers, `objc.delegate(["MKMapViewDelegate"], { mapView_regionDidChangeAnimated_(m) {…} })` ל-delegates, ו-`java.proxy("android.hardware.SensorEventListener", { onSensorChanged(e) {…} })` למאזינים באנדרואיד. `<NativeView object={map} />` מציג תצוגה של הטלפון (מפת MapKit, CalendarView, תצוגה מקדימה של מצלמה) בתוך המסך של האפליקציה. `objc.loadFramework("MapKit")` טוען framework של Apple. כל struct עובר (מספרים ב-`values`), ו-`NSError **` שמגיע ריק הופך לשגיאה עם ההודעה שלה. אם בית נסגר באמצע קריאה ישירה, בפתיחה הבאה הגישה של האפליקציה שגרמה לזה נכבית ומופיעה הודעה. |
| SwiftUI ו־Swift בלבד | חלקים של iOS שקיימים רק ב־Swift פתוחים לאפליקציות. SwiftUI אמיתי (וגם Swift Charts) דרך Expo UI, בדיוק כמו בתיעוד של Expo: `import { Host, Form, Toggle, Chart } from "@expo/ui/swift-ui"` עם modifiers כמו `padding()` ו־`onTapGesture()`. באנדרואיד יש Jetpack Compose (`@expo/ui/jetpack-compose`), ו־`@expo/ui` עובד בשניהם. `swift.crypto.*` נותן את CryptoKit: גיבוב, HMAC, הצפנה (AES-GCM, ChaChaPoly), חתימות Ed25519 ומפתח משותף X25519. באנדרואיד יש את אותן קריאות, באותם פורמטים. `swift.ai.respond("...")` שולח שאלה ל־Apple Intelligence, שרץ בתוך הטלפון (iOS 26) ולא צריך אינטרנט. אין צורך באישור, כי שום מידע לא יוצא מהטלפון. |
| כל פונקציית Swift או Kotlin, לפי השם | אפליקציה מוצאת פונקציה וקוראת לה, בלי קומפילציה ובלי build חדש לכל פונקציה. **באייפון:** `swift.find("SHA256", { framework: "CryptoKit" })` מחזיר את הפונקציות ואת הסמל של כל אחת. `swift.auto(symbol, { args, self })` קורא עם ערכים רגילים, כי השם של הפונקציה אומר מה כל ערך: `swift.auto("$sSS10uppercasedSSyF", { self: "shalom" })`. זה עובד לחתימות פשוטות (מספרים, טקסט, רשימות, מחלקות). לכל השאר יש `swift.fn(symbol, { args, self, returns })`, שבו האפליקציה מתארת את הקריאה: ערכים מכל סוג (`swift.value`), פונקציות גנריות (`swift.meta`, `swift.witness`) ושגיאות ש־Swift זורק. פונקציות `async` עובדות גם כן, והתשובה חוזרת כשהן מסיימות. בלי שם של ספרייה החיפוש הוא בקוד של בית עצמו. **באנדרואיד:** `kotlin.find("repeat", { package: "kotlin.text" })`, `kotlin.fn("kotlin.text.StringsKt", "repeat", "ab", 3)` ו־`kotlin.suspend(...)` לפונקציות suspend. הכול עם האישור של הגישה הישירה לטלפון. גבולות: עד 16 ערכים שלמים ו־8 עשרוניים בקריאה (8 שלמים ב־async). קריאה עם תיאור שגוי ב־`swift.fn` יכולה להפיל את בית, ואז שומר הקריסות מכבה לאפליקציה את הגישה. |
| עוד כלים לכל אפליקציה | רכיבים שהאפליקציה הראשית מציירת, כך שגרירה נשארת חלקה: `<BottomSheet>` (חלון תחתון שנסגר במשיכה), `<DatePicker>` (בוחר התאריך והשעה של הטלפון) ו־`<SwipeRow>` (החלקה שמגלה כפתורים). `api.reminders` לתזכורות בתאריך, בעוד זמן, או כל יום / שבוע, עם ביטול ורשימה. `api.sound.tone()` ו־`api.sound.play()` לצלילים. `api.scanCode()` פותח את סורק הקודים של הטלפון. `api.files` שומר קבצים בתיקייה של האפליקציה, ובוחר קובץ מהטלפון. `api.apps` מציג את שאר האפליקציות, פותח אחת עם ערכים ושולח לה הודעות. `api.salary.month(2026, 12)` נותן את נתוני המשכורת של כל חודש. לכל אפליקציה שמורה יש WebView משלה, כלומר תהליך נפרד: אפליקציה שקורסת או נתקעת לא משפיעה על האחרות. דוגמה: "ארגז כלים". |
| חבילות | `lodash`, `dayjs` ו-`zustand` כלולות באפליקציה. קוד ארוז משלכם (קובץ ‎.js) נטען כמודול. |
| תגיות HTML | `div`, `span`, `p`, `h1`–`h6`, `img`, `button`, `input` (גם checkbox), `textarea` הופכות לרכיבים של הטלפון, ו-`"12px"` הופך ל-12. |
| עבודה כבדה | `await api.longTask(fn, args, seconds)` מריץ את `fn` בנפרד (עד דקה), בלי לתקוע את המסך. |
| ברקע | סקריפט במצב "ברקע" רץ מדי פעם כשהאפליקציה ברקע. הטלפון מחליט מתי (לפחות רבע שעה בין ריצות). |

### אייקון במסך הבית

| | איך |
|---|---|
| iPhone | "למסך הבית" יוצר פרופיל קטן (Web Clip) עם האייקון והשם. שומרים אותו בקבצים ומתקינים בהגדרות. אם זה לא עובד, יש הוראות לקיצורים (Shortcuts). |
| Android | האפליקציה מבקשת מהמערכת להצמיד את האייקון, בלחיצה אחת. |

כל אייקון פותח את `salarypro://app?id=<id>`, וכך האפליקציה יודעת איזו אפליקציה לפתוח.

## אפליקציית השכר

השכר הוא האפליקציה הראשונה בבית: מעקב משמרות, חישוב נטו לפי החוק הישראלי וניתוח שכר. היא נפתחת מהאריח "שכר" במסך הבית (שמראה גם את הנטו של החודש עד עכשיו), ובכותרת שלה יש כפתור שחוזר לבית. לחיצה ארוכה על האריח גורמת לבית להיפתח ישר בשכר.

### צילומי מסך

<sub>כל הצילומים והנתונים בהם הם נתוני דוגמה.</sub>

#### משמרות

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/screenshots/calendar.png" alt="לוח שנה" width="200"><br><b>לוח שנה</b><br><sub>שעות כל יום, וסוג המשמרת לפי צבע</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/list.png" alt="רשימת משמרות" width="200"><br><b>רשימה</b><br><sub>התחלה, סיום, שעות ושכר לכל משמרת</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/add-shift.png" alt="הוספת משמרת" width="200"><br><b>הוספת משמרת</b><br><sub>תבניות מוכנות, הערות וצירוף קבלה</sub></td>
    <td align="center" width="25%"><img src="docs/screenshots/clock.gif" alt="שעון משמרת" width="200"><br><b>שעון משמרת</b><br><sub>לחיצה אחת מתחילה משמרת, והשעון רץ</sub></td>
  </tr>
</table>

#### שכר

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/screenshots/monthly.png" alt="סיכום חודשי" width="220"><br><b>סיכום חודשי</b><br><sub>נטו משוער לבנק, לכל עבודה ולכולן יחד</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/payslip.png" alt="תלוש שכר" width="220"><br><b>תלוש שכר</b><br><sub>הכנסות, ניכויים והפרשות מעסיק, וייצוא</sub></td>
    <td align="center" width="33%"><img src="docs/screenshots/yearly.png" alt="סיכום שנתי" width="220"><br><b>סיכום שנתי</b><br><sub>נטו, ברוטו, שעות והערכת החזר מס</sub></td>
  </tr>
</table>

#### הגדרות ותפריט

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/screenshots/settings.png" alt="הגדרות" width="220"><br><b>הגדרות</b><br><sub>כמה עבודות, עבודה ראשית ותיאום מס</sub></td>
    <td align="center" width="50%"><img src="docs/screenshots/menu.png" alt="תפריט" width="220"><br><b>תפריט</b><br><sub>התקדמות ליעד, גיבוי ושליחה בוואטסאפ</sub></td>
  </tr>
</table>

### תכונות עיקריות

#### ⏱️ מעקב משמרות
- רישום משמרות עבודה, שבת, מחלה וחופש
- שעון משמרת: "התחל משמרת" ו"סיום" שומרים את המשמרת לבד (גם מלחיצה ארוכה על האייקון של בית ומהווידג׳ט)
- תבניות משמרות מוכנות (בוקר, צהריים, לילה, רגיל)
- יומן משמרות בתצוגת לוח שנה ותצוגת רשימה
- צירוף תמונות קבלות למשמרות
- שכפול משמרות קיימות

#### 💰 חישוב שכר
- חישוב שעות נוספות בשכבות (125%, 140% ומעלה)
- ניכוי הפסקות אוטומטי
- חישוב ימי מחלה לפי חוק (יום 1: 0%, יום 2-3: 50%, יום 4+: 100%)
- קצובת נסיעה יומית
- בונוס חודשי

#### 💼 כמה עבודות
- כל עבודה עם שם והגדרות שכר משלה (שעתי או גלובלי, נסיעות, בונוס, פנסיה, קרנות, שעות נוספות, מחזור שכר)
- מעבר בין עבודות בראש המסך; המשמרות נשמרות לכל עבודה בנפרד
- סיכום חודשי של כל העבודות יחד (ברוטו, נסיעות, בונוסים, ניכויים ונטו)
- עבודה נוספת: 47% מס ללא נקודות זיכוי, או שיעור מס מאישור תיאום מס
- עבודה בשכר גלובלי מציגה שעות בלבד ליום, ושעות החודש מול שעות התקן

#### 🇮🇱 חישובי נטו ישראליים
- מדרגות מס הכנסה 2026 (10% עד 47%, ומס יסף 3% מעל 60,130 ₪)
- נקודות זיכוי ממס (ברירת מחדל: 2.25 נקודות)
- ניכוי פנסיה (ברירת מחדל: 6%) וזיכוי מס של 35% על הפקדת העובד
- הפרשות נוספות שהעובד מגדיר בעצמו (קרן השתלמות, קופת גמל ועוד)
- ביטוח לאומי ומס בריאות בנפרד (4.27% עד 7,703 ₪, 12.17% עד התקרה)

#### 📊 ניתוח וסטטיסטיקות
- סיכום חודשי מפורט
- סטטיסטיקות שנתיות והשוואות בין חודשים
- חיזוי שכר לסוף החודש
- הערכת החזר מס שנתי
- תצוגת מדרגות מס ויזואלית
- מעקב יעדים עם פס התקדמות

#### 📤 ייצוא ושיתוף
- תלושי שכר (תלוש מלא וייצוא לאקסל)
- שיתוף דרך וואטסאפ
- גיבוי ושחזור נתונים
- ייצוא מסמכים

### וידג׳ט למסך הבית

<div align="center">
<img src="docs/screenshots/widget.gif" alt="הווידג׳ט: התחלת משמרת, עמודים, וידג׳ט גדול ומסך נעילה" width="340"><br>
<sub>התחלה וסיום של משמרת מהווידג׳ט, מעבר בין העמודים, הגודל הגדול ומסך הנעילה (המחשה עם נתוני דוגמה)</sub>
</div>

#### iPhone
- שעות העבודה של היום (כולל משמרת שרצה עכשיו, בספירה חיה)
- הנטו המשוער של חודש השכר הנוכחי, לכל העבודות יחד
- יעד השעות של היום ושעת ההתראה על 8 שעות, כשהן מופעלות
- כפתורי "התחל משמרת" / "סיים משמרת" (לכל עבודה): הלחיצה פותחת את האפליקציה, מפעילה או עוצרת את השעון ושומרת את המשמרת, בדיוק כמו בלחיצה ארוכה על האייקון
- גודל קטן ובינוני; בגודל הקטן כל הווידג׳ט הוא כפתור אחד, ובבינוני יש עד שני כפתורים וגם כל עבודה בנפרד (שעות ונטו)
- גודל גדול: גם התקדמות למינימום השבועי/חודשי, שעות השבוע והחודש, וצפי הנטו לסוף החודש
- מסך נעילה: עיגול (שעות היום), מלבן (שעות, יעד ונטו) ושורה אחת

#### Android
- אותם נתונים וכפתורים כמו ב-iPhone, בווידג׳ט אחד שמשנה תצוגה לפי הגודל (קטן, בינוני או גדול)
- משמרת שרצה עכשיו נספרת בשידור חי

#### התקנת הווידג׳ט בהתקנה עצמית (sideload)

הווידג׳ט הוא תוסף (extension) נפרד, והוא מקבל את הנתונים מהאפליקציה דרך App Group.

| כלי | חשבון | הווידג׳ט |
|---|---|---|
| AltStore / SideStore | Apple ID חינמי | ✅ נתמך. הכלי רושם App Group בשם משלו, והאפליקציה והווידג׳ט מוצאים אותו לבד. הווידג׳ט תופס App ID נוסף (2 מתוך 10 בשבוע) |
| Sideloadly | Apple ID חינמי | ⚠️ לפי דיווחים אין App Group בחשבון חינמי: האפליקציה תעבוד, אבל הווידג׳ט יראה "אין גישה לנתונים". אין לסמן "Remove app extensions" |
| כל כלי | חשבון מפתחים בתשלום | ✅ עובד |

### הגדרות ברירת מחדל

| הגדרה | ערך |
|---|---|
| שכר שעתי | 40 ש"ח |
| תקופת שכר | 25 עד 24 בחודש |
| ניכוי הפסקה | 30 דקות |
| קצובת נסיעה | 22.60 ש"ח ליום |
| יעד חודשי | 10,000 ש"ח |
| שעות נוספות 125% | שעה 8-10 |
| שעות נוספות 140% | שעה 10+ |

## התקנה והרצה

### דרישות מקדימות
- Node.js גרסה 22 ומעלה
- npm
- Expo CLI

### שלבי התקנה

```bash
# שכפול הפרויקט
git clone https://github.com/rdiol12/SalaryApp.git
cd SalaryApp

# התקנת תלויות
npm install

# הפעלת שרת הפיתוח
npx expo start
```

### הרצה על מכשיר

```bash
# אנדרואיד
npm run android

# iOS
npm run ios
```

## בנייה (Build)

### בנייה אוטומטית (CI/CD)

הבנייה של iOS ו-Android רצה ב-GitHub Actions רק כשמפעילים אותה ביד (Actions ← Build iOS & Android ← Run workflow), עם מספר בנייה שבוחרים (למשל 1.0):

- **iOS**: בנייה על macOS עם xcodebuild, יצירת קובץ IPA
- **Android**: בנייה על Ubuntu עם Gradle, יצירת קובץ APK

קבצי הבנייה זמינים להורדה כ-Artifacts ב-GitHub Actions, ובדף ה-[Releases](https://github.com/rdiol12/SalaryApp/releases).

### בנייה מקומית עם EAS

```bash
# התקנת EAS CLI
npm install -g eas-cli

# בניית APK לאנדרואיד (פיתוח)
eas build --platform android --profile development

# בניית APK לאנדרואיד (הפצה)
eas build --platform android --profile production

# בניית iOS
eas build --platform ios --profile production
```

## טכנולוגיות

| טכנולוגיה | שימוש |
|---|---|
| React Native + Expo | פריימוורק הפיתוח |
| react-reconciler + WebView | אפליקציות React שרצות בארגז חול |
| MicroPython (wasm), Fengari, TypeScript | שפות הסקריפטים של האפליקציות |
| expo-sqlite | מסד נתונים לכל אפליקציה |
| Objective-C runtime / Java reflection | גישה ישירה לטלפון |
| React Native Reanimated | אנימציות מתקדמות |
| AsyncStorage | אחסון נתונים מקומי |
| React Native Calendars | תצוגת לוח שנה |
| Chart Kit | גרפים וניתוח נתונים |
| Expo Image Picker | צירוף תמונות |
| Expo Notifications | התראות מקומיות (8 שעות, יעד יומי, גיבוי) |
| SwiftUI / WidgetKit | הווידג׳ט ל-iPhone |
| RemoteViews (Kotlin) | הווידג׳ט לאנדרואיד |

## מבנה הפרויקט

<details>
<summary>הצג את מבנה התיקיות</summary>

```
SalaryApp/
├── App.js                      # נקודת הכניסה: מפעיל את src/bayit/Bayit.js
├── app.json                    # הגדרות Expo (השם בטלפון: בית / Bayit)
├── locales/                    # שם האפליקציה בעברית ובאנגלית
├── src/
│   ├── bayit/                  # בית, האפליקציה הראשית
│   │   ├── Bayit.js            # השורש: הגדרות, נושא ושפה, נעילה, פתיחת אפליקציות
│   │   ├── Launcher.js         # מסך הבית עם אריח לכל אפליקציה
│   │   ├── AuthScreen.js       # נעילה ב-Face ID / קוד
│   │   ├── hooks/              # קישורים וקבצים שנפתחים מבחוץ, הרשאות בהפעלה
│   │   └── engine/             # המנוע שמריץ אפליקציות: מסכים, בלוקים, סקריפטים,
│   │       ├── react/          #   אפליקציות React בארגז חול, רכיבים מצוירים,
│   │       ├── scripts/        #   שפות (JS, TS, Python, Lua), טריגרים,
│   │       ├── native/         #   גישה ישירה לטלפון (objc/java/swift/kotlin), תוספים
│   │       ├── editor/         #   עורך המסכים
│   │       └── MiniAppsManager.js # "האפליקציות שלי": יצירה, עריכה, חבילות, הרשאות
│   ├── apps/
│   │   └── salary/             # אפליקציית השכר
│   │       ├── components/     # לוח שנה, רשימה, סטטיסטיקות, הגדרות, תלוש, תפריט
│   │       ├── hooks/          # משמרות, הגדרות, שעון משמרת, ווידג׳ט
│   │       ├── utils/          # חישובי שכר ומס, שעות נוספות, גיבוי, ייצוא (+ בדיקות)
│   │       ├── screens/        # הכרות ראשונה
│   │       └── constants/      # מדרגות מס ושיעורי ניכוי
│   └── shared/                 # מה ששתיהן משתמשות בו: שפות (i18n), עיצוב,
│                               #   רכיבי זכוכית וחלונות, התראות, גשר נייטיב
├── docs/examples/              # קוד המקור של האפליקציות לדוגמה
├── native-plugins/             # תוספים מקומפלים (Swift/Kotlin)
├── targets/widget/             # הווידג׳ט של השכר (SwiftUI / WidgetKit)
├── modules/                    # מודולים נייטיב: הווידג׳ט, הגשר לטלפון, טוען התוספים
├── plugins/                    # Config plugins (ווידג׳ט, שם האפליקציה)
└── scripts/                    # בניית שפות, דוגמאות, חבילות נייטיב, אריזת IPA
```

</details>

</div>
