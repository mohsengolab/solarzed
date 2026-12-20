import { setTable, type Lang } from "../index";
import fa from "./fa";
import ar from "./ar";
import zh from "./zh";
import zhTW from "./zhTW";
import de from "./de";
import pt from "./pt";
import es from "./es";
import fr from "./fr";
import it from "./it";
import hi from "./hi";
import ru from "./ru";
import ko from "./ko";
import ja from "./ja";
import th from "./th";
import tr from "./tr";
import nl from "./nl";
import vi from "./vi";
import id from "./id";
import he from "./he";

/** Every admin translation table, for server code. Importing this module merges them into translate()/makeT(). */
export const ADMIN_TABLES: Record<Exclude<Lang, "en">, Record<string, string>> = {
  fa, ar, zh, "zh-tw": zhTW, de, pt, es, fr, it, hi, ru, ko, ja, th, tr, nl, vi, id, he,
};
for (const [lang, table] of Object.entries(ADMIN_TABLES)) setTable(lang as Lang, table);

/** The one admin translation table a page in `lang` needs in the browser (passed to LangProvider). */
export const adminTableOf = (lang: Lang): Record<string, string> => (lang === "en" ? {} : ADMIN_TABLES[lang]);
