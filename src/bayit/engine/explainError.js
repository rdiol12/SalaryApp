/**
 * Turns a JavaScript error message into a short explanation in plain words,
 * for people who don't write code. Returns null when there is nothing
 * clearer to say (the original message is shown as it is).
 */
const RULES = [
  [/Cannot read propert(?:y|ies) of (?:undefined|null)(?: \(reading '([^']+)'\))?/i,
    (m) => (m[1] ? ["ניסיתם לקרוא את \"{0}\" מתוך משהו שלא קיים. בדקו את השם שלפני הנקודה.", m[1]] : ["ניסיתם לקרוא ערך מתוך משהו שלא קיים. בדקו את השמות בשורה."])],
  [/undefined is not an object \(evaluating '([^']+)'\)/i,
    (m) => ["ניסיתם לקרוא את \"{0}\", אבל חלק ממנו לא קיים. בדקו את השמות בשורה.", m[1]]],
  [/(?:Can't find variable: |^)([A-Za-z_$][\w$]*) is not defined|Can't find variable: ([A-Za-z_$][\w$]*)/,
    (m) => ["\"{0}\" לא מוכר. אולי טעות כתיב? ערכים של האפליקציה מתחילים ב-api.data.", m[1] || m[2]]],
  [/([\w$.]+) is not a function/,
    (m) => ["\"{0}\" הוא לא פעולה שאפשר להפעיל. בדקו את השם ברשימת העזרה.", m[1]]],
  [/Unexpected end of input|Unexpected EOF|missing \) |Unterminated string|Unexpected token|Invalid or unexpected token|Unexpected identifier|SyntaxError/i,
    () => ["יש טעות בכתיבה: חסר או מיותר סוגר, פסיק או מירכאה."]],
  [/Assignment to constant variable/i,
    () => ["ניסיתם לשנות ערך שהוגדר עם const. השתמשו ב-let אם צריך לשנות אותו."]],
  [/Maximum call stack|too much recursion/i,
    () => ["הקוד קורא לעצמו בלי סוף."]],
];

/** [text, ...args] for t(), or null. */
export function explainError(message) {
  const msg = String(message || "");
  for (const [re, make] of RULES) {
    const m = msg.match(re);
    if (m) return make(m);
  }
  return null;
}
