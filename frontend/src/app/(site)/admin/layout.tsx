import type { Metadata } from "next";
import { makeT } from "@/lib/i18n";
import { getLang } from "@/lib/i18n/server";
import { adminTableOf } from "@/lib/i18n/admin/tables";
import { LangProvider } from "@/lib/i18n/client";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return {
    title: makeT(lang)("Admin"),
    robots: { index: false, follow: false, nocache: true },
  };
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return <LangProvider lang={lang} table={adminTableOf(lang)}>{children}</LangProvider>;
}
