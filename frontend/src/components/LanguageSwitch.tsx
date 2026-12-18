"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LANGS, LANG_NAMES, LANG_SHORT, saveLang, type Lang } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";

const landingOf = (lang: Lang) => (lang === "en" ? "/" : `/${lang}`);
const isLanding = (path: string) => path === "/" || (LANGS as readonly string[]).includes(path.slice(1));

/**
 * Language picker (English, Persian, Arabic and the languages of alibaba.com), each named in its own language.
 * Saves the choice in the `sz-lang` cookie. On the landing page it opens that language's landing page
 * (/, /fa, /de…); everywhere else it re-renders the current page in the new language.
 */
export default function LanguageSwitch({ className, label, current }: { className?: string; label?: string; current?: Lang }) {
  const router = useRouter();
  const path = usePathname();
  const context = useLang();
  const t = useT();
  const lang = current ?? context;

  function choose(next: Lang) {
    saveLang(next);
    if (isLanding(path)) router.push(landingOf(next));
    else if (next !== lang) router.refresh();
  }

  // The admin panel is Persian only.
  if (path.startsWith("/admin")) return null;

  return <label className={className} title={LANG_NAMES[lang]}>
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20" />
    </svg>
    <select aria-label={label ?? t("Language")} value={lang} onChange={e => choose(e.target.value as Lang)}>
      {LANGS.map(code => <option key={code} value={code} lang={code}>{LANG_NAMES[code]}</option>)}
    </select>
    <span aria-hidden="true">{LANG_SHORT[lang]}</span>
  </label>;
}

/** Opening a language's landing page (/fa, /de…) remembers that language for the rest of the site. */
export function RememberLang({ lang }: { lang: Lang }) {
  useEffect(() => { saveLang(lang); }, [lang]);
  return null;
}
