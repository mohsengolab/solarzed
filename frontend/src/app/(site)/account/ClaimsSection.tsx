"use client";

import { useState } from "react";
import ClaimRequest from "@/components/ClaimRequest";
import { type MyClaim, type WarrantyPublic } from "@/lib/api";
import { formatStamp } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/client";
import { Empty } from "./ListTools";
import styles from "../activate/activate.module.css";
import own from "./account.module.css";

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

/**
 * The owner's warranty service requests: open a new one on any of their active warranties (they are already verified
 * by SMS when signed in) and follow each one through the counter's review to its decision.
 */
export default function ClaimsSection({ claims, warranties, initialRef, reload }: {
  claims: MyClaim[]; warranties: WarrantyPublic[]; initialRef?: string; reload: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const eligible = warranties.filter(w => w.status !== "rejected");
  const [picked, setPick] = useState(initialRef ?? "");
  // The warranties may arrive after this section opens: fall back to the first one until a valid choice exists.
  const pick = eligible.some(w => w.ref === picked) ? picked : eligible[0]?.ref ?? "";
  const [adding, setAdding] = useState(!!initialRef);
  const busyRefs = new Set(claims.filter(c => c.stage !== "Closed").map(c => c.warrantyRef));

  return <section>
    <div className={own.sectionHead}>
      <div><h2>{t("My warranty requests")}</h2><p>{t("Ask Solarzed to use your warranty and follow each request until it is resolved.")}</p></div>
      {eligible.length > 0 && <button type="button" className={adding ? own.ghost : styles.button} onClick={() => setAdding(a => !a)}>{adding ? t("Close") : t("+ New request")}</button>}
    </div>

    {adding && eligible.length > 0 && <div className={own.panel}>
      <label>{t("Which warranty?")}
        <select value={pick} onChange={event => setPick(event.target.value)}>
          {eligible.map(w => <option key={w.ref} value={w.ref}>{w.make} {w.model} · {w.plate} · ROLL NO {w.filmSerial}</option>)}
        </select>
      </label>
      {busyRefs.has(pick)
        ? <p role="status" className={own.notice}>{t("A request for this warranty is already being followed up. Solarzed will contact you.")}</p>
        : pick && <ClaimRequest key={pick} cardRef={pick} onSent={() => reload()} />}
    </div>}

    {!claims.length ? <Empty title={t("No warranty requests yet")}>
      <span>{eligible.length ? t("If a film you have has a problem, open a request with a few photos.") : t("Your installer registers the warranty for your mobile and you receive your gold card by SMS.")}</span>
    </Empty> : <ul className={own.cards}>{claims.map(c => {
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
    })}</ul>}
  </section>;
}
