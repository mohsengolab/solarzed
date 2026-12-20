import "./site-controls.css";
import ThemeToggle from "./ThemeToggle";
import LanguageSwitch from "./LanguageSwitch";

/**
 * Applies the saved day/night choice before first paint so it never flashes.
 * Every root layout puts it in <head>, so the choice holds on every page.
 */
export const THEME_INIT = `try{if(localStorage.getItem("sz-theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}`;

export function ThemeInit() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />;
}

/**
 * Day/night button and language switch, fixed in the same corner of every page including /admin.
 */
export default function SiteControls() {
  return (
    <div className="sz-corner">
      <ThemeToggle />
      <LanguageSwitch className="sz-lang" />
    </div>
  );
}
