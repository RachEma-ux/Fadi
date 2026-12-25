/**
 * Sections « Ambiance » et « Son par plan » du panneau Scène de présentation (cas 4, lot C2, volet P, étape 4 ; maquette
 * `C2-Presentation/maquettes/p4/c2-p4a-ambiance-sons.png`, point 60 validé le 29.11.2026). Cinq interrupteurs sans
 * raccourci ; un son facultatif par plan, déposé depuis ses fichiers ou une bibliothèque libre (source et licence
 * saisies) ; chaque changement est un pas d'annulation de la Planche.
 */
import { INTERRUPTEURS_AMBIANCE, type InterrupteurAmbiance, type ReglagesPresentation, type SonPlan, interrupteurAmbiance } from "@parcours/sandbox-planche-model";
import { useRef, useState } from "react";
import { t } from "../messages";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();

export interface PlanAmbiance {
  readonly cle: string;
  readonly titre: string;
}

export interface DepotSon {
  readonly fichier: File;
  readonly origine: SonPlan["origine"];
  readonly source: string;
  readonly licence: string;
}

export function SectionsAmbiance({ reglages, plans, lecture, onAmbiance, onDeposer, onRetirer, refus }: { reglages: ReglagesPresentation; plans: readonly PlanAmbiance[]; lecture: boolean; onAmbiance: (k: InterrupteurAmbiance, v: boolean) => void; onDeposer: (cle: string, d: DepotSon) => void; onRetirer: (cle: string) => void; refus: string | null }) {
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [origine, setOrigine] = useState<SonPlan["origine"]>("fichiers");
  const [source, setSource] = useState("");
  const [licence, setLicence] = useState("");
  const fichier = useRef<HTMLInputElement>(null);
  return (
    <div className="planche-ambiance" data-planche-ambiance>
      <h3 className="planche-scene-p-section">{t("planche.ambiance.titre")}</h3>
      {INTERRUPTEURS_AMBIANCE.map((k) => {
        const actif = interrupteurAmbiance(reglages, k);
        return (
          <button key={k} type="button" role="switch" aria-checked={actif} disabled={lecture} className="planche-ambiance-interrupteur" onClick={() => onAmbiance(k, !actif)} data-planche-ambiance-interrupteur={k} data-actif={actif ? "" : undefined}>
            <span className="planche-ambiance-texte">
              <b>{t(`planche.ambiance.${k}`)}</b>
              <small>{t(`planche.ambiance.${k}.detail`)}</small>
            </span>
            <span className="planche-outils-interrupteur" aria-hidden="true" data-actif={actif ? "" : undefined} />
          </button>
        );
      })}
      <h3 className="planche-scene-p-section">{t("planche.ambiance.sons")}</h3>
      {plans.length === 0 ? (
        <p className="inspecteur-aide">{t("planche.ambiance.sons.aucun-plan")}</p>
      ) : (
        <ol className="planche-ambiance-sons">
          {plans.map((p, i) => {
            const s = reglages.sons?.[p.cle];
            return (
              <li key={p.cle} data-planche-ambiance-son={i + 1}>
                <span className="planche-plan-de-vol-numero">{i + 1}</span>
                <span className="planche-ambiance-texte">
                  <b translate="no">{p.titre}</b>
                  <small className={s ? undefined : "est-vide"}>{s ? (s.origine === "bibliotheque" ? t("planche.ambiance.son.bibliotheque", { nom: s.nom, licence: s.licence ?? "" }) : t("planche.ambiance.son.fichiers", { nom: s.nom })) : t("planche.ambiance.son.aucun")}</small>
                </span>
                {s ? (
                  <button type="button" disabled={lecture} onClick={() => onRetirer(p.cle)} data-planche-ambiance-retirer={i + 1}>
                    {t("planche.ambiance.retirer")}
                  </button>
                ) : (
                  <button type="button" disabled={lecture} aria-expanded={ouvert === p.cle} onClick={() => setOuvert(ouvert === p.cle ? null : p.cle)} data-planche-ambiance-deposer={i + 1}>
                    {t("planche.ambiance.deposer")}
                  </button>
                )}
                {ouvert === p.cle && !s && (
                  <div className="planche-ambiance-depot" data-planche-ambiance-depot>
                    <label>
                      {t("planche.ambiance.origine")}
                      <select value={origine} onKeyDown={arreter} onChange={(e) => setOrigine(e.target.value as SonPlan["origine"])} data-planche-ambiance-origine>
                        <option value="fichiers">{t("planche.ambiance.origine.fichiers")}</option>
                        <option value="bibliotheque">{t("planche.ambiance.origine.bibliotheque")}</option>
                      </select>
                    </label>
                    {origine === "bibliotheque" && (
                      <>
                        <label>
                          {t("planche.ambiance.source")}
                          <input type="url" value={source} onKeyDown={arreter} onChange={(e) => setSource(e.target.value)} data-planche-ambiance-source />
                        </label>
                        <label>
                          {t("planche.ambiance.licence")}
                          <input type="text" value={licence} onKeyDown={arreter} onChange={(e) => setLicence(e.target.value)} data-planche-ambiance-licence />
                        </label>
                      </>
                    )}
                    <input
                      ref={fichier}
                      type="file"
                      accept=".ogg,.oga,.mp3,.wav,audio/ogg,audio/mpeg,audio/wav"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        onDeposer(p.cle, { fichier: f, origine, source, licence });
                        setOuvert(null);
                      }}
                      data-planche-ambiance-fichier
                    />
                    <button type="button" onClick={() => fichier.current?.click()} data-planche-ambiance-choisir>
                      {t("planche.ambiance.choisir")}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {refus && (
        <p className="inspecteur-aide planche-scene-p-avertissement" role="status" data-planche-ambiance-refus>
          {refus}
        </p>
      )}
      <p className="inspecteur-aide">{t("planche.ambiance.note")}</p>
    </div>
  );
}
