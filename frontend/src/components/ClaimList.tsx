"use client";

import { type MyClaim } from "@/lib/api";
import { formatStamp } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";
import own from "@/app/(site)/account/account.module.css";

// Warranty policy §5, in the words the owner sees.
const STEPS = [
  ["Received", "Received"],
  ["InitialReview", "Initial review"],
  ["TechnicalAssessment", "Technical assessment"],
  ["Decided", "Decided"],
  ["Closed", "Done"],
] as const;
const DECISION: Record<string, string> = { Accepted: "Accepted", NeedsMoreReview: "Needs more review", Rejected: "Not covered" };
const REMEDY: Record<string, string> = {
  FixInstallation: "Installation repaired", ReplaceFilm: "Film replaced", ReplaceProduct: "Product replaced", Refund: "Refund", Other: "Other remedy",
};

/** The owner's warranty service requests, each with its stage, the counter's decision, remedy and note. */
export default function ClaimList({ claims }: { claims: MyClaim[] }) {
  const t = useT();
  const lang = useLang();
  return <ul className={own.cards}>{claims.map(c => {
    const at = STEPS.findIndex(([s]) => s === c.stage);
    return <li key={c.id} className={own.item}>
      <div className={own.itemMain}>
        <b>{c.make} {c.model} <span className={own.plate} dir="ltr">{c.plate}</span></b>
        <small>{t("Tracking number")}: <code dir="ltr">{c.id}</code> · {formatStamp(lang, c.createdAt)}</small>
        <p className={own.muted}>{c.description}</p>
        <ol aria-label={t("Progress")} style={{ display: "flex", flexWrap: "wrap", gap: 6, listStyle: "none", padding: 0, margin: "6px 0 0" }}>
          {STEPS.map(([s, label], i) => <li key={s} aria-current={i === at ? "step" : undefined}
            className={`${own.status} ${i <= at ? own.s_active : own.s_pending}`} style={{ opacity: i <= at ? 1 : 0.5 }}>{t(label)}</li>)}
        </ol>
        {c.requiredDocuments && c.stage !== "Closed" && <p role="status" className={own.notice}>{t("Solarzed needs from you")}: {c.requiredDocuments}</p>}
        {c.decisionNote && <p className={own.muted}>{t("Counter's note")}: {c.decisionNote}</p>}
      </div>
      <div className={own.itemSide}>
        {DECISION[c.decision]
          ? <span className={`${own.status} ${own[c.decision === "Accepted" ? "s_active" : c.decision === "Rejected" ? "s_rejected" : "s_pending"]}`}>{t(DECISION[c.decision])}</span>
          : <span className={`${own.status} ${own.s_pending}`}>{t("In review")}</span>}
        {REMEDY[c.remedy] && <small>{t(REMEDY[c.remedy])}</small>}
        <small>{t("{n} photos", { n: c.photos })}</small>
      </div>
    </li>;
  })}</ul>;
}
