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
        <div><dt>{t("Sent back by the counter")}</dt><dd>{score.rejected} <small>({t("{n} points each", { n: score.rules.perRejected })})</small></dd></div>
        <div><dt>{t("Returns")}</dt><dd>{score.returns} <small>({t("{n} points each", { n: score.rules.perReturn })})</small></dd></div>
        <div><dt>{t("Requests under review")}</dt><dd>{score.open}</dd></div>
      </dl>
    </div>}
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
