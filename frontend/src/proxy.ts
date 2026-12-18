import { NextResponse, type NextRequest } from "next/server";

// The site's languages other than English (kept here so the proxy does not load the translation tables; same as LANGS).
const OTHER_LANGS = new Set(["fa", "ar", "zh", "zh-tw", "de", "pt", "es", "fr", "it", "hi", "ru", "ko", "ja", "th", "tr", "nl", "vi", "id", "he"]);

// A visitor who chose another language than English (the sz-lang cookie)
// is sent to that language's landing page (/fa, /de, /zh-tw…) instead, so the logo and "home" links keep their language. Search engines carry no cookie.
export function proxy(request: NextRequest) {
  const lang = request.cookies.get("sz-lang")?.value;
  if (!lang || !OTHER_LANGS.has(lang)) return;
  const url = request.nextUrl.clone();
  url.pathname = `/${lang}`;
  return NextResponse.redirect(url, 307);
}

export const config = { matcher: "/" };
