
/**
 * Languages of the user-facing site and admin panel (the languages offered on alibaba.com, plus Persian).
 * The visitor's choice lives in the `sz-lang` cookie so the server renders the right language and direction.
 * Strings are written in English in the code and looked up in the Persian and Arabic tables;
 * a missing entry falls back to English. Use {name} placeholders for values.
 */
export const LANGS = ["en", "zh", "zh-tw", "de", "pt", "es", "fr", "fa", "it", "ar", "hi", "ru", "ko", "ja", "th", "tr", "nl", "vi", "id", "he"] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_COOKIE = "sz-lang";
export const isLang = (value: unknown): value is Lang => (LANGS as readonly unknown[]).includes(value);
const RTL: readonly Lang[] = ["fa", "ar", "he"];
export const dirOf = (lang: Lang) => (RTL.includes(lang) ? "rtl" : "ltr");

/** Shown in the language switch, each in its own language. */
export const LANG_NAMES: Record<Lang, string> = {
  en: "English", fa: "فارسی", ar: "العربية", zh: "简体中文", "zh-tw": "繁體中文", de: "Deutsch", pt: "Português", es: "Español",
  fr: "Français", it: "Italiano", hi: "हिंदी", ru: "Русский", ko: "한국어", ja: "日本語", th: "ภาษาไทย", tr: "Türkçe",
  nl: "Nederlands", vi: "Tiếng Việt", id: "Bahasa Indonesia", he: "עברית",
};
export const LANG_SHORT: Record<Lang, string> = {
  en: "EN", fa: "فا", ar: "ع", zh: "中文", "zh-tw": "繁中", de: "DE", pt: "PT", es: "ES", fr: "FR", it: "IT", hi: "HI", ru: "RU",
  ko: "KO", ja: "JA", th: "TH", tr: "TR", nl: "NL", vi: "VI", id: "ID", he: "HE",
};

/** Locale for dates and numbers. Gregorian calendar everywhere; Persian digits for Persian, Latin digits for Arabic. */
export const LOCALES: Record<Lang, string> = {
  en: "en-GB", fa: "fa-IR-u-ca-gregory", ar: "ar-u-ca-gregory-nu-latn", zh: "zh-CN", "zh-tw": "zh-TW", de: "de-DE", pt: "pt-BR", es: "es-ES",
  fr: "fr-FR", it: "it-IT", hi: "hi-IN-u-nu-latn", ru: "ru-RU", ko: "ko-KR", ja: "ja-JP", th: "th-TH-u-ca-gregory-nu-latn", tr: "tr-TR",
  nl: "nl-NL", vi: "vi-VN", id: "id-ID", he: "he-IL-u-ca-gregory",
};

/**
 * Translation tables by language. The server loads all of them (./tables); a browser receives only the table of the
 * page's language from LangProvider, so the 19 tables are never all sent to visitors.
 */
const TABLES: Partial<Record<Exclude<Lang, "en">, Record<string, string>>> = {};
export function setTable(lang: Lang, table: Record<string, string> | null | undefined) {
  if (lang !== "en" && table) TABLES[lang] = TABLES[lang] ? { ...TABLES[lang], ...table } : table;
}

export type Vars = Record<string, string | number | null | undefined>;
export type T = (text: string, vars?: Vars) => string;

export function translate(lang: Lang, text: string, vars?: Vars): string {
  const table = lang === "en" ? null : TABLES[lang] ?? null;
  // The API includes the resend delay in its validation message.
  const wait = table && text.match(/^Please wait (\d+) seconds before requesting another code\.$/);
  if (wait) return translate(lang, "Please wait {n} seconds before requesting another code.", { n: Number(wait[1]) });
  const norm = table ? text.trim().toLowerCase().replace(/[.!?]+$/, "") : "";
  const out = table ? (Object.hasOwn(table, text) ? table[text] : Object.hasOwn(table, norm) ? table[norm] : text) : text;
  if (!vars) return out;
  return out.replace(/\{(\w+)\}/g, (all, name: string) => {
    const value = vars[name];
    if (value == null) return "";
    return typeof value === "number" ? value.toLocaleString(LOCALES[lang]) : value;
  });
}

export const makeT = (lang: Lang): T => (text, vars) => translate(lang, text, vars);

/** A warranty period given in months: whole years read as years ("7 years"), anything else as months ("30 months"). */
export const warrantyTerm = (t: T, months: number) => months % 12 === 0
  ? t(months === 12 ? "{n} year" : "{n} years", { n: months / 12 })
  : t(months === 1 ? "{n} month" : "{n} months", { n: months });

/** Date-only and date-and-time formatting in the visitor's language, always in Iran time. */
const IRAN = "Asia/Tehran";
export const formatDate = (lang: Lang, value: string | null | undefined) =>
  value ? new Date(value).toLocaleDateString(LOCALES[lang], { timeZone: IRAN }) : "—";
export const formatStamp = (lang: Lang, value: string) =>
  new Date(value).toLocaleString(LOCALES[lang], { timeZone: IRAN, dateStyle: "medium", timeStyle: "short" });

/** Browser side: remember the choice for a year. */
export function saveLang(lang: Lang) {
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
}
