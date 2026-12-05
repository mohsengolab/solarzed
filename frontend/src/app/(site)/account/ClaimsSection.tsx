"use client";

import { useState } from "react";
import ClaimList from "@/components/ClaimList";
import ClaimRequest from "@/components/ClaimRequest";
import { type MyClaim, type WarrantyPublic } from "@/lib/api";
import { useT } from "@/lib/i18n/client";
import { Empty } from "./ListTools";
import styles from "../activate/activate.module.css";
import own from "./account.module.css";

/**
 * The owner's warranty service requests: open a new one on any of their active warranties (they are already verified
 * by SMS when signed in) and follow each one through the counter's review to its decision.
 */
export default function ClaimsSection({ claims, warranties, initialRef, reload }: {
  claims: MyClaim[]; warranties: WarrantyPublic[]; initialRef?: string; reload: () => void;
}) {
  const t = useT();
  const eligible = warranties.filter(w => w.status !== "rejected");
  const [picked, setPick] = useState(initialRef ?? "");
  // The warranties may arrive after this section opens: fall back to the first one until a valid choice exists.
  const pick = eligible.some(w => w.ref === picked) ? picked : eligible[0]?.ref ?? "";
  const [adding, setAdding] = useState(!!initialRef);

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
      {/* The request form checks for an open request on this warranty itself; the full list is already below. */}
      {pick && <ClaimRequest key={pick} cardRef={pick} showHistory={false} onSent={() => reload()} />}
    </div>}

    {!claims.length ? <Empty title={t("No warranty requests yet")}>
      <span>{eligible.length ? t("If a film you have has a problem, open a request with a few photos.") : t("Your installer registers the warranty for your mobile and you receive your gold card by SMS.")}</span>
    </Empty> : <ClaimList claims={claims} />}
  </section>;
}
