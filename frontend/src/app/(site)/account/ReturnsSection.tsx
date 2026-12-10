"use client";

import { useEffect, useState } from "react";
import { portalReturns, type InstallerReturn, type InstallerScore } from "@/lib/api";
import { formatDate } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";
import own from "./account.module.css";
import css from "./returns.module.css";

const TIER_NAMES = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum", diamond: "Diamond" } as const;
const STAGE_NAMES = { received: "Received", initialreview: "Initial review", technicalassessment: "Technical assessment", decided: "Decided", closed: "Closed" } as const;
const CAUSE_NAMES = { undetermined: "Cause not determined yet", film: "Film", installation: "Installation", vehicle: "Vehicle", external: "Outside damage" } as const;

/**
 * Returns (مرجوعی): warranty requests customers opened on this installer's installations, how the counter decided
 * them, and the installer's score. A request the counter accepts with the installation as its cause costs points.
 */
export default function ReturnsSection() {
  const t = useT();
  const lang = useLang();
  const [items, setItems] = useState<InstallerReturn[] | null>(null);
  const [score, setScore] = useState<InstallerScore | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    portalReturns().then(r => { if (alive) { setItems(r.items); setScore(r.score); } })
      .catch(ex => { if (alive) { setItems([]); setError(ex instanceof Error ? t(ex.message) : t("Could not load your account.")); } });
    return () => { alive = false; };
  }, [t]);

  return <section>
    <div className={own.sectionHead}>
      <div><h2>{t("Returns and score")}</h2>
        <p>{t("Warranty requests customers sent for vehicles you installed. A request Solarzed accepts as an installation fault is a return and lowers your score.")}</p></div>
    </div>
    {error && <p role="alert" className={own.notice}>{error}</p>}
    {score && <div className={css.score}>
      <div className={css.points} data-tier={score.tier}>
        <small>{t("Your score")}</small>
        <b>{score.points.toLocaleString(lang === "en" ? "en-US" : lang === "fa" ? "fa-IR" : "ar-EG")}</b>
        <span>{t(TIER_NAMES[score.tier as keyof typeof TIER_NAMES] ?? score.tier)}</span>
      </div>
      <dl className={css.facts}>
        <div><dt>{t("Approved installations")}</dt><dd>{score.approved} <small>({t("{n} points each", { n: `+${score.rules.perApproved}` })})</small></dd></div>
        <div><dt>{t("Rolls purchased")}</dt><dd>{score.rolls} <small>({t("{n} points each", { n: `+${score.rules.perRoll}` })})</small></dd></div>
        <div><dt>{t("Active months")}</dt><dd>{score.activeMonths} <small>({t("{n} points each", { n: `+${score.rules.perActiveMonth}` })})</small></dd></div>
        <div><dt>{t("Customer satisfaction")}</dt><dd>{score.averageRating != null ? `${score.averageRating} ★` : "—"} <small>({t("{n} ratings, {p} points", { n: score.ratings, p: score.ratingPoints })})</small></dd></div>
        <div><dt>{t("Sent back by the counter")}</dt><dd>{score.rejected} <small>({t("{n} points each", { n: score.rules.perRejected })})</small></dd></div>
        <div><dt>{t("Sent back and not fixed")}</dt><dd>{score.unfixed} <small>({t("{n} points each", { n: score.rules.perUnfixed })})</small></dd></div>
        <div><dt>{t("Late registrations")}</dt><dd>{score.late} <small>({t("{n} points each", { n: score.rules.perLate })})</small></dd></div>
        <div><dt>{t("Returns")}</dt><dd>{score.returns} <small>({t("{n} points each", { n: score.rules.perReturn })})</small></dd></div>
        <div><dt>{t("Requests under review")}</dt><dd>{score.open}</dd></div>
      </dl>
    </div>}
    {score && <details className={css.item} style={{ marginBottom: 16 }}>
      <summary style={{ cursor: "pointer", fontWeight: 700 }}>{t("How the score works")}</summary>
      <ul style={{ margin: "10px 0 0", paddingInlineStart: 20, fontSize: 14, lineHeight: 2 }}>
        <li>{t("Purchase: each roll transferred to you that you still hold or have used: {n} points", { n: `+${score.rules.perRoll}` })}</li>
        <li>{t("Installation: each installation the counter approves: {n} points", { n: `+${score.rules.perApproved}` })}</li>
        <li>{t("Regular activity: each month with an approved installation: {n} points", { n: `+${score.rules.perActiveMonth}` })}</li>
        <li>{t("Customer satisfaction: 5 stars {a}, 4 stars {b}, 3 stars {c}, 2 stars {d}, 1 star {e} points", { a: `+${score.rules.ratings["5"]}`, b: `+${score.rules.ratings["4"]}`, c: score.rules.ratings["3"], d: score.rules.ratings["2"], e: score.rules.ratings["1"] })}</li>
        <li>{t("Sent back by the counter: {n} points", { n: score.rules.perRejected })}</li>
        <li>{t("Sent back and not fixed with new photos within {d} days: another {n} points", { d: score.rules.unfixedDays, n: score.rules.perUnfixed })}</li>
        <li>{t("Late registration: registered more than {d} days after the installation date: {n} points", { d: score.rules.lateDays, n: score.rules.perLate })}</li>
        <li>{t("Return caused by the installation: {n} points", { n: score.rules.perReturn })}</li>
        <li>{t("Levels: Silver from {a}, Gold from {b}, Platinum from {c}, Diamond from {d} points", { a: score.rules.tiers.silver, b: score.rules.tiers.gold, c: score.rules.tiers.platinum, d: score.rules.tiers.diamond })}</li>
      </ul>
    </details>}
    {items === null ? <p>{t("Loading…")}</p> : items.length === 0
      ? <p className={own.muted}>{t("No customer has sent a warranty request for your installations.")}</p>
      : <ul className={css.list}>{items.map(r => <li key={r.id} className={css.item} data-penalty={r.penalty < 0 ? "" : undefined}>
          <div className={css.head}>
            <b>{r.make} {r.model} <span dir="ltr">{r.plate}</span></b>
            {r.penalty < 0 ? <span className={css.badgeBad}>{t("Return")} · {r.penalty}</span>
              : r.decision === "none" ? <span className={css.badge}>{t(STAGE_NAMES[r.stage as keyof typeof STAGE_NAMES] ?? r.stage)}</span>
              : <span className={css.badge}>{r.decision === "accepted" ? t("Accepted · not your fault") : r.decision === "rejected" ? t("Not accepted") : t("Needs more review")}</span>}
          </div>
          <p>{r.description}</p>
          <small>{t("Request {id}", { id: r.id })} · {formatDate(lang, r.createdAt)} · {t("Installed")} {r.installed}{r.cause !== "undetermined" && <> · {t("Cause")}: {t(CAUSE_NAMES[r.cause as keyof typeof CAUSE_NAMES] ?? r.cause)}</>}</small>
          {r.decisionNote && <small className={css.note}>{r.decisionNote}</small>}
        </li>)}</ul>}
  </section>;
}
