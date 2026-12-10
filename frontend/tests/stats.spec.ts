import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import type { StatsData } from "../src/lib/api";

const installer = (phone: string, name: string, installations: number): StatsData["installers"][number] => ({
  phone, name, city: "Tehran", country: "IR", address: "Test workshop", joinedAt: "2026-01-01T00:00:00Z", status: "approved",
  latitude: 35.7, longitude: 51.4, customers: installations, installations, approved: installations, rejected: 0, pending: 0,
  claims: 0, returns: 0, meters: installations * 6, rolls: 1, last30: installations, approvalRate: 100, complaintRate: 0,
  score: installations * 10, tier: "bronze", performance: installations * 20, parts: { volume: 100, satisfaction: null, quality: 100, registration: 100, activity: 100 }, monthly: [{ month: "2026-09", installations: 1 }, { month: "2026-10", installations }],
});
const fixture: StatsData = {
  generatedAt: "2026-12-02T08:00:00Z", range: { from: "2026-09-01", to: "2026-10-31" },
  comparison: { from: "2026-07-02", to: "2026-08-31", kpis: { rollsDelivered: 1, installations: 2, installers: 2, activeInstallers: 1, distributors: 0, activeWarranties: 2, pendingInstallation: 0, installationRate: 100, activationRate: 100, avgRollsPerInstaller: 1 } },
  kpis: { rollsReceived: 2, rollsInStock: 1, rollsWithPartners: 0, rollsUsed: 1, installations: 5, activeWarranties: 5, pendingWarranties: 0, rejectedWarranties: 0,
    activationRate: 100, installers: 2, activeInstallers: 2, distributors: 1, metersUsed: 30, avgMetersPerVehicle: 6, vehiclesPerRoll: 5,
    avgInstallsPerInstaller: 2.5, openClaims: 0, returns: 0, rollsDelivered: 1, deliveryOrders: 2, transferEvents: 2,
    pendingInstallation: 0, installationRate: 100, avgRollsPerInstaller: 1, customers: 5, newCustomers: 4, complaintRate: 0 },
  monthly: [{ month: "2026-09", rollsReceived: 1, rollsDelivered: 1, rollsUsed: 1, installations: 2, activeWarranties: 2, meters: 12 },
    { month: "2026-10", rollsReceived: 1, rollsDelivered: 1, rollsUsed: 1, installations: 3, activeWarranties: 3, meters: 18 }],
  funnel: [{ step: "received", count: 2 }, { step: "cardIssued", count: 1 }, { step: "handedOver", count: 1 }, { step: "installerReceived", count: 1 }, { step: "installed", count: 1 }, { step: "activeWarranty", count: 1 }],
  byModel: [{ model: "1001", brand: "Solarzed Test", installations: 5, meters: 30, rolls: 1, delivered: 1, inStock: 1, withPartners: 0, remainingMeters: 30, unknownLengths: 0 }],
  byMake: [{ make: "TOYOTA", installations: 5 }], byVehicle: [{ make: "Toyota", model: "Camry", installations: 5, meters: 30 }],
  usage: [{ band: "۵ تا کمتر از ۱۰ متر", vehicles: 5 }],
  installers: [installer("+989120000001", "نصاب آزمایشی یک", 3), installer("+989120000002", "نصاب آزمایشی دو", 2)],
  distributors: [{ phone: "+989120000003", name: "نماینده آزمایشی", country: "IR", city: "Tehran", kind: "distributor", rolls: 1, orders: 2, installations: 5, currentRolls: 1, lastDelivery: "2026-10-01T00:00:00Z" }],
  byCountry: [{ country: "IR", installations: 5, installers: 2, meters: 30, delivered: 1 }],
  byCity: [{ country: "IR", city: "Tehran", installations: 5, installers: 2, meters: 30, delivered: 1, distributors: 1, previousInstallations: 4, growth: 25, latitude: 35.7, longitude: 51.4 }],
  alerts: [{ kind: "lowStock", subject: "1001", value: 1 }],
  activity: [{ kind: "installation", at: "2026-10-10T00:00:00Z", subject: "Toyota Camry", detail: "نصاب آزمایشی یک", reference: "W-TEST" }],
  inventory: { partlyUsed: 0, heldByStaff: 0, voidRolls: 0, remainingMeters: 30, unknownLengths: 0 },
  dataQuality: { missingMeters: 0, missingRoll: 0, missingInstaller: 0, mappedInstallers: 2 },
  rules: { perApproved: 10, perRejected: -5, perReturn: -20, perUnfixed: -5, unfixedDays: 14, perLate: -3, lateDays: 7, perRoll: 5, perActiveMonth: 10, tiers: { silver: 100, gold: 500, platinum: 1000, diamond: 2000 }, weights: { volume: 30, satisfaction: 25, quality: 20, registration: 15, activity: 10 } },
  options: { countries: ["IR", "AE"], cities: [{ country: "IR", city: "Tehran" }, { country: "AE", city: "Dubai" }], models: [{ code: "1001", brand: "Solarzed Test" }],
    installers: [{ phone: "+989120000001", name: "نصاب آزمایشی یک" }, { phone: "+989120000002", name: "نصاب آزمایشی دو" }],
    distributors: [{ phone: "+989120000003", name: "نماینده آزمایشی" }], batches: ["B1"], makes: ["Toyota"], vehicles: [{ make: "Toyota", model: "Camry" }] },
};
async function setup(page: Page) {
  const errors: string[] = [], queries: URLSearchParams[] = [];
  page.on("pageerror", e => errors.push(e.message));
  let fail = false, delay = 0;
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/admin/session") return route.fulfill({ json: { username: "test", role: "admin", permissions: ["stats.view"] } });
    if (url.pathname === "/api/admin/stats") {
      queries.push(url.searchParams);
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      if (fail) return route.fulfill({ status: 500, json: { error: "خطای آزمایشی دریافت آمار" } });
      const d = structuredClone(fixture);
      d.range.from = url.searchParams.get("from") || d.range.from;
      d.range.to = url.searchParams.get("to") || d.range.to;
      d.comparison.from = url.searchParams.get("compareFrom") || d.comparison.from;
      d.comparison.to = url.searchParams.get("compareTo") || d.comparison.to;
      return route.fulfill({ json: d });
    }
    return route.fulfill({ json: url.pathname === "/api/catalog" ? [] : { user: null } });
  });
  await page.goto("/admin#stats");
  await expect(page.getByRole("heading", { name: "داشبورد فروش، نصب و نصاب‌ها" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "داشبورد مدیریتی", exact: true })).toBeVisible();
  return { errors, queries, fail: (value: boolean) => { fail = value; }, delay: (ms: number) => { delay = ms; } };
}

test("all views, installer comparison, monthly drill-down and filtered exports", async ({ page }) => {
  const { errors, queries } = await setup(page);
  await expect(page.getByRole("button", { name: /^نصب ثبت‌شده/ })).toContainText("۵");
  await expect(page.getByText("درآمد / مبلغ فروش", { exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/stats/overview-desktop.png", fullPage: true });
  await page.getByRole("tab", { name: "فروش و توزیع", exact: true }).click();
  await expect(page.getByText("مبنای آمار توزیع: تحویل واقعی رول")).toBeVisible();
  await expect(page.getByRole("button", { name: "نماینده آزمایشی", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "نصب و مصرف", exact: true }).click();
  await expect(page.getByRole("heading", { name: "مدل خودرو", exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "عملکرد نصابان", exact: true }).click();
  await page.getByLabel("حداقل نصب", { exact: true }).fill("3");
  await expect(page.getByRole("button", { name: "نصاب آزمایشی دو", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "نصاب آزمایشی یک", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("میانگین نصب سایر نصابان همین شهر:");
  await dialog.getByLabel("مقایسه با نصاب دیگر").selectOption("+989120000002");
  await expect(dialog.getByRole("columnheader", { name: "نصاب آزمایشی دو" })).toBeVisible();
  await page.screenshot({ path: "test-results/stats/installer-profile.png" });
  await dialog.getByRole("button", { name: "بستن جزئیات نصاب" }).click();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "اکسل رتبه‌بندی فیلترشده" }).click();
  const download = await downloadEvent;
  const bytes = await readFile((await download.path())!);
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  expect(bytes.toString()).toContain("نصاب آزمایشی یک");
  expect(bytes.toString()).not.toContain("نصاب آزمایشی دو");
  await page.getByRole("tab", { name: "تحلیل جغرافیایی" }).click();
  await expect(page.getByLabel("نقشه فروش و نصب")).toBeVisible();
  await expect(page.getByRole("table").last()).toContainText("+۲۵٪");
  await page.getByLabel("رنگ‌بندی نقشه").selectOption("growth");
  await expect(page.getByText("بدون دوره قبل")).toBeVisible();
  await expect(page.locator(".leaflet-interactive")).toHaveCount(1);
  await page.getByLabel("رنگ‌بندی نقشه").selectOption("points");
  await expect(page.locator(".leaflet-interactive")).toHaveCount(2);
  await page.getByRole("tab", { name: "موجودی و کیفیت داده" }).click();
  await expect(page.getByRole("heading", { name: "کیفیت داده و شاخص‌های قابل توسعه" })).toBeVisible();
  await page.getByRole("tab", { name: "فروش و توزیع" }).click();
  await page.getByRole("button", { name: /جزئیات ماه/ }).last().click();
  await expect.poll(() => queries.at(-1)?.get("from")).toBe("2026-10-01");
  await expect.poll(() => queries.at(-1)?.get("to")).toBe("2026-10-31");
  expect(errors).toEqual([]);
});

test("dependent multi-selects, saved views, comparisons, errors and export safety", async ({ page }) => {
  const state = await setup(page);
  const country = page.locator("details").filter({ has: page.locator("summary", { hasText: /^کشور/ }) });
  await country.locator("summary").click();
  await country.getByRole("checkbox", { name: "IR", exact: true }).check();
  await country.locator("summary").click();
  const city = page.locator("details").filter({ has: page.locator("summary", { hasText: /^شهر/ }) });
  await city.locator("summary").click();
  await expect(city.getByRole("checkbox", { name: "Tehran" })).toBeVisible();
  await expect(city.getByRole("checkbox", { name: "Dubai" })).toHaveCount(0);
  await city.locator("summary").click();
  await page.getByText("مقایسه دو دوره، نماهای ذخیره‌شده و چیدمان", { exact: true }).click();
  await page.getByLabel("شروع دوره مقایسه", { exact: true }).fill("2025-09-01");
  await expect(page.getByRole("region", { name: "داشبورد آمار" }).getByRole("alert")).toContainText("هر دو تاریخ");
  await expect(page.getByRole("button", { name: "چاپ / ذخیره PDF" })).toBeDisabled();
  await page.getByLabel("پایان دوره مقایسه", { exact: true }).fill("2025-10-31");
  await expect.poll(() => state.queries.at(-1)?.get("compareTo")).toBe("2025-10-31");
  await page.getByLabel("نام نمای مدیریتی").fill("نمای آزمایشی");
  await page.getByRole("button", { name: "ذخیره نما", exact: true }).click();
  await page.getByRole("button", { name: /بازنشانی فیلترها/ }).click();
  await expect.poll(() => state.queries.at(-1)?.get("country")).toBe(null);
  await page.getByRole("button", { name: "نمای آزمایشی", exact: true }).click();
  await expect.poll(() => state.queries.at(-1)?.get("country")).toBe("IR");
  await page.reload();
  await page.getByText("مقایسه دو دوره، نماهای ذخیره‌شده و چیدمان", { exact: true }).click();
  await expect(page.getByRole("button", { name: "نمای آزمایشی", exact: true })).toBeVisible();
  state.fail(true);
  await page.getByRole("button", { name: "بازخوانی آمار" }).click();
  await expect(page.getByRole("region", { name: "داشبورد آمار" }).getByRole("alert")).toContainText("خطای آزمایشی");
  await expect(page.getByRole("button", { name: "چاپ / ذخیره PDF" })).toBeDisabled();
  state.fail(false);
  await page.getByRole("button", { name: "تلاش دوباره" }).click();
  await expect(page.getByRole("region", { name: "داشبورد آمار" }).getByRole("alert")).toHaveCount(0);
  await page.getByText("گزارش اختصاصی و خروجی اکسل", { exact: true }).click();
  await page.getByLabel("نوع گزارش", { exact: true }).selectOption("monthly");
  const event = page.waitForEvent("download");
  await page.getByRole("button", { name: "دریافت اکسل", exact: true }).click();
  const bytes = await readFile((await (await event).path())!);
  expect(bytes.toString()).toContain("2026-10");
  expect(bytes.toString()).toContain("فیلترهای گزارش");
  expect(state.errors).toEqual([]);
});

test("mobile RTL views stay within the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { errors } = await setup(page);
  for (const tab of ["داشبورد مدیریتی", "عملکرد نصابان", "تحلیل جغرافیایی", "موجودی و کیفیت داده"]) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
  await page.getByRole("tab", { name: "داشبورد مدیریتی", exact: true }).click();
  await page.screenshot({ path: "test-results/stats/overview-mobile.png", fullPage: true });
  expect(errors).toEqual([]);
});

test("weighted ranking, new alert texts and drag-and-drop widget order", async ({ page }) => {
  const { errors } = await setup(page);
  await page.getByRole("tab", { name: "عملکرد نصابان", exact: true }).click();
  await expect(page.getByText("رتبه بر اساس شاخص عملکرد")).toContainText("رضایت مشتری ۲۵٪");
  await expect(page.getByRole("columnheader", { name: "شاخص عملکرد" })).toBeVisible();
  await page.getByRole("tab", { name: "داشبورد مدیریتی", exact: true }).click();
  await page.getByText("مقایسه دو دوره، نماهای ذخیره‌شده و چیدمان").click();
  const chips = page.locator("span[draggable=true]");
  await expect(chips.first()).toContainText("روند ماهانه");
  await chips.nth(2).dragTo(chips.first());
  await expect(chips.first()).toContainText("محصولات");
  expect(errors).toEqual([]);
});
