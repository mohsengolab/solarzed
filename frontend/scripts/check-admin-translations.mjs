// Checks all 19 admin translation tables against every key extracted from src/app/(site)/admin/*.tsx,
// verifies placeholders match, and ensures no hardcoded Persian strings or legacy fa()/FA_DATE/fa-IR remain in admin UI.
// Usage: node scripts/check-admin-translations.mjs [--list]
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../src/", import.meta.url));
const adminDir = join(root, "app/(site)/admin");
const tablesDir = join(root, "lib/i18n/admin");

const TABLE_FILES = [
  "fa", "ar", "zh", "zhTW", "de", "pt", "es", "fr", "it", "hi", "ru", "ko", "ja", "th", "tr", "nl", "vi", "id", "he",
];

const unquote = (text) => JSON.parse(`"${text}"`);
const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

const keys = new Map();
const add = (key, file) => {
  if (!key || !key.trim()) return;
  if (!keys.has(key)) keys.set(key, file);
};

// Static dictionaries whose values are passed to t(...) dynamically.
const DICT_BLOCKS = [
  /const LABELS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const NAV_GROUPS\b[^=]*=\s*\[[\s\S]*?\];/g,
  /export const STATUS_LABELS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /export const FLAG_LABELS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /export const PURPOSE_LABELS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /export const BACKEND_FA_TO_EN\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const ROLL_EVENT\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const SPEC_FIELDS\b[^=]*=\s*\[[\s\S]*?\];/g,
  /export const STAGES\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const CAUSES\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const DECISIONS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const REMEDIES\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const CHANNELS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const LATE\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const ENTITY\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const ACTIONS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const FIELDS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const MODE\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const C_STATUS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const C_TYPE\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const STATUS_KEY\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const PRESETS\b[^=]*=\s*\[[\s\S]*?\];/g,
  /const W_STATUS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const TYPE\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const R_STATUS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const QC\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const ROLE_NAMES\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const PERM_PAGES\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const PERM_ITEMS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const DEPARTMENT\b[^=]*=\s*\{[\s\S]*?\};/g,
  /export const TIERS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /export const STATUS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /export const TABS\b[^=]*=\s*\[[\s\S]*?\];/g,
  /const FUNNEL\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const WIDGET_LABELS\b[^=]*=\s*\{[\s\S]*?\};/g,
  /const MODES\b[^=]*=\s*\[[\s\S]*?\];/g,
  /const KPI_CARDS\b[^=]*=\s*\[[\s\S]*?\];/g,
  /const FRAGMENT_KEYS\b[^=]*=\s*\[[\s\S]*?\];/g,
];

const IGNORE_VALUES = new Set([
  "overview", "stats", "reports", "warranties", "review", "partners", "claims", "rolls", "transfers", "holders",
  "warehouses", "groups", "products", "customers", "tickets", "labels", "history", "sms", "settings", "account", "users", "roles",
  "thicknessMil", "vlt", "irr", "uv", "tser", "warrantyMonths",
  "sales", "installation", "installers", "geo", "inventory",
  "rollsDelivered", "installations", "activeInstallers", "distributors", "activeWarranties", "pendingInstallation",
  "installationRate", "activationRate", "avgRollsPerInstaller",
  "delivered", "growth", "points",
  "day", "week", "month", "thisMonth", "lastMonth", "year", "all", "custom",
  "monthly", "funnel", "activity",
  "—", "PPF", "VIN", "VLT%", "IRR% (950nm)", "UV%", "TSER%", "QC", "ROLL NO", "Serial Number",
]);

const SKIP_DIRS_OR_CODE_PROBLEMS = [];

const adminFiles = readdirSync(adminDir).filter((f) => f.endsWith(".tsx"));
for (const file of adminFiles) {
  const full = join(adminDir, file);
  const text = readFileSync(full, "utf8");

  // Direct t("...") and fmtErr(e, "...") / errorText(e, "...") calls.
  for (const m of text.matchAll(/\bt\("((?:[^"\\]|\\.)*)"/g)) add(unquote(m[1]), file);
  for (const m of text.matchAll(/\b(?:fmtErr|errorText)\([^,\n]+,\s*"((?:[^"\\]|\\.)*)"/g)) add(unquote(m[1]), file);
  for (const m of text.matchAll(/\bt\([\w.?[\]]+\s*(?:===|!==|>|<)\s*(?:"[^"]*"|\d+)\s*\?\s*"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
    add(unquote(m[1]), file);
    add(unquote(m[2]), file);
  }
  for (const m of text.matchAll(/\bt\([^)]*\?\s*"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g)) {
    add(unquote(m[1]), file);
    add(unquote(m[2]), file);
  }
  for (const m of text.matchAll(/apiMsg\([^,\n]+,\s*"((?:[^"\\]|\\.)*)"\)|apiMsg\("((?:[^"\\]|\\.)*)"\)/g)) {
    add(unquote(m[1] ?? m[2]), file);
  }
  // Extract keys from helper dicts.
  for (const re of DICT_BLOCKS) {
    for (const block of text.match(re) ?? []) {
      if (re.source.includes("BACKEND_FA_TO_EN")) {
        for (const m of block.matchAll(/:\s*"((?:[^"\\]|\\.)*)"/g)) add(unquote(m[1]), file);
      } else if (re.source.includes("NAV_GROUPS")) {
        for (const m of block.matchAll(/label:\s*"((?:[^"\\]|\\.)*)"/g)) add(unquote(m[1]), file);
      } else if (re.source.includes("SPEC_FIELDS")) {
        for (const m of block.matchAll(/(?:label|placeholder):\s*"((?:[^"\\]|\\.)*)"/g)) add(unquote(m[1]), file);
      } else if (re.source.includes("ROLE_NAMES")) {
        for (const m of block.matchAll(/(?:name|hint):\s*"((?:[^"\\]|\\.)*)"/g)) add(unquote(m[1]), file);
      } else if (re.source.includes("KPI_CARDS")) {
        for (const m of block.matchAll(/(?:label|note):\s*"((?:[^"\\]|\\.)*)"/g)) add(unquote(m[1]), file);
      } else if (re.source.includes("FRAGMENT_KEYS")) {
        for (const m of block.matchAll(/"((?:[^"\\]|\\.)*)"/g)) add(unquote(m[1]), file);
      } else if (re.source.includes("PRESETS") || re.source.includes("TABS") || re.source.includes("MODES")) {
        for (const m of block.matchAll(/,\s*"((?:[^"\\]|\\.)*)"\]/g)) add(unquote(m[1]), file);
      } else {
        for (const m of block.matchAll(/:\s*"((?:[^"\\]|\\.)*)"/g)) add(unquote(m[1]), file);
      }
    }
  }
  // Check specific inline arrays known to be passed to t(...)
  for (const m of text.matchAll(/\[\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\]/g)) {
    // Only add if clearly used as a UI label tuple in Stats/Overview/etc.
    if (file === "page.tsx" && m[1] === "active" && m[2] === "Activate") add(m[2], file);
  }

  // Inline arrays inside page.tsx / PartnersPanels.tsx / Stats*.tsx
  for (const m of text.matchAll(/\{\[\s*([\s\S]*?)\s*\]\.map\(/g)) {
    const body = m[1];
    if (body.includes("Tint – film warranty")) {
      add("Tint – film warranty", file);
      add("PPF – film warranty", file);
    }
  }
  // Check for forbidden legacy patterns in admin TSX files.
  if (/\btoLocale(?:Date|Time)?String\(\s*["']fa-IR/.test(text)) {
    SKIP_DIRS_OR_CODE_PROBLEMS.push(`${file}: contains hardcoded fa-IR locale formatting`);
  }
  if (/\bFA_DATE\b/.test(text)) {
    SKIP_DIRS_OR_CODE_PROBLEMS.push(`${file}: contains FA_DATE reference`);
  }
  if (/\bfa\(/.test(text)) {
    SKIP_DIRS_OR_CODE_PROBLEMS.push(`${file}: contains legacy fa() call`);
  }
  // Hardcoded Persian characters outside comments, BACKEND_FA_TO_EN, LEGACY_WIDGET_MAP, and digit regexes.
  const stripped = text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/export const BACKEND_FA_TO_EN[\s\S]*?\};/g, "")
    .replace(/const LEGACY_WIDGET_MAP[\s\S]*?\};/g, "")
    .replace(/\[۰-۹\]/g, "")
    .replace(/"۰۱۲۳۴۵۶۷۸۹"/g, "");
  for (const [idx, line] of stripped.split(/\r?\n/).entries()) {
    if (/[\u0600-\u06FF]/.test(line)) {
      SKIP_DIRS_OR_CODE_PROBLEMS.push(`${file}:${idx + 1}: hardcoded Persian text -> ${line.trim()}`);
    }
  }
}

// Explicit keys passed dynamically via variables that regex may skip
for (const extra of [
  "Total", "Pending", "Active", "Rejected", "Rolls",
  "Summary", "Warranties report", "Rolls report",
  "Activate", "Reject", "Keep pending",
  "All", "Pending approval", "Approved", "Suspended",
  "Open", "Answered", "Closed", "All departments", "Support", "Sales",
  "30 days", "90 days", "1 year",
  "Vehicle installs", "Rolls used", "Unique customers", "Approved installs",
  "Service requests", "Complaint rate (%)", "Performance index", "Score", "Activity in last 30 days",
  "Successful installs", "Install quality", "Accurate registration", "Consistent activity", "Customer satisfaction",
  "Installs", "Approval rate (%)",
  "Successful installs vs top installer", "Install quality (no returns)", "Accurate warranty registration", "Consistent monthly activity",
  "Untouched in warehouse", "With partner, unused", "Partially used rolls", "Held by internal staff",
  "Known remaining meters", "Unknown remaining length", "Voided rolls",
  "Unique rolls delivered", "Delivery batches", "Transfer events", "No install in period", "Conversion rate (%)", "New install customers",
  "Rejected by counter", "Unique rolls used", "Meters used", "Avg meters per vehicle", "Avg installs per installer",
  "Linked open service requests", "Returns due to installation",
  "Tint – film warranty", "PPF – film warranty",
  "Batch", "Supplier code", "e.g. LOT-2608-B17", "e.g. ABC",
  "Admin",
]) add(extra, "dynamic");

for (const skip of IGNORE_VALUES) keys.delete(skip);

if (process.argv.includes("--list")) {
  for (const [k, f] of keys) console.log(`${f}\t${k}`);
  console.log(`\nTotal extracted keys: ${keys.size}`);
  process.exit(0);
}

let problems = SKIP_DIRS_OR_CODE_PROBLEMS.length;
for (const p of SKIP_DIRS_OR_CODE_PROBLEMS) console.log(`CODE: ${p}`);

// Parse each table file.
const tables = new Map();
for (const name of TABLE_FILES) {
  const path = join(tablesDir, `${name}.ts`);
  if (!existsSync(path)) {
    console.log(`MISSING TABLE FILE: ${name}.ts`);
    problems++;
    continue;
  }
  const text = readFileSync(path, "utf8");
  const map = new Map();
  for (const m of text.matchAll(/^\s*"((?:[^"\\]|\\.)*)":\s*"((?:[^"\\]|\\.)*)"/gm)) {
    map.set(unquote(m[1]), unquote(m[2]));
  }
  tables.set(name, map);
}

// Union of extracted keys and fa.ts keys so every table stays 100% in sync.
const masterKeys = new Set(keys.keys());
if (tables.has("fa")) {
  for (const k of tables.get("fa").keys()) masterKeys.add(k);
}

for (const name of TABLE_FILES) {
  const map = tables.get(name);
  if (!map) continue;
  const missing = [...masterKeys].filter((k) => !map.has(k));
  if (missing.length) {
    console.log(`${name}: ${missing.length} missing key(s):`);
    for (const k of missing.slice(0, 20)) console.log(`  - ${JSON.stringify(k)}`);
    if (missing.length > 20) console.log(`  ... and ${missing.length - 20} more`);
    problems += missing.length;
  }
  for (const [k, v] of map) {
    const pk = placeholders(k);
    const pv = placeholders(v);
    if (pk !== pv) {
      console.log(`${name} placeholder mismatch for ${JSON.stringify(k)}: expected {${pk}}, got {${pv}}`);
      problems++;
    }
  }
}

console.log(`${masterKeys.size} keys; ${TABLE_FILES.length} tables checked; ${problems} problem(s).`);
process.exit(problems ? 1 : 0);
