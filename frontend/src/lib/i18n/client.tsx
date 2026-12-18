"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { makeT, setTable, type Lang } from "./index";

const LangContext = createContext<Lang>("en");

/** Gives client components the language the server rendered the page in. */
export function LangProvider({ lang, table, children }: { lang: Lang; table?: Record<string, string>; children: ReactNode }) {
  // The server sends only this language's translation table.
  setTable(lang, table);
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);
export function useT() {
  const lang = useLang();
  return useMemo(() => makeT(lang), [lang]);
}
