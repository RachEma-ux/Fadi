import { useId, useMemo, useState } from "react";
import { detailsTrousDalles, type AnomalieTrouDalle, type ModeleAtelier } from "@parcours/atelier-model";
import { LOCALE } from "../../../../lib/i18n";

const aire = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });
const ANOMALIES: Record<AnomalieTrouDalle, string> = {
  "hote-invalide": "Contour de dalle non valide",
  "contour-invalide": "Contour de trou non valide",
  "hors-dalle": "Trou hors dalle",
  recouvrement: "Trous en recouvrement",
};

interface Props {
  etat: ModeleAtelier;
  /** Null pour un brouillon ou une consultation dont la révision exacte n’est pas accessible. */
  revision: number | null;
  archivages?: number[];
  contexte: "tableau" | "feuille";
}

/** Consultation exclusivement : aucun paramètre ne part vers les documents ou les commandes. */
export function TrousDalles({ etat, revision, archivages = [], contexte }: Props) {
  const id = useId();
  const [ouvert, setOuvert] = useState(true);
  const [archive, setArchive] = useState<number | null>(null);
  const feuille = contexte === "feuille";
  const version = archive ?? revision;
  const indisponible = revision === null || (archive !== null && archive !== revision);
  const details = useMemo(() => indisponible ? [] : detailsTrousDalles(etat), [etat, indisponible]);
  // Si une production disparaît du catalogue pendant la consultation, ne pas substituer l’aperçu.
  const versionsProduites = archive !== null && !archivages.includes(archive) ? [...archivages, archive] : archivages;
  if (!feuille && !indisponible && !details.length) return null;
  const titre = "Trous de dalle";
  return (
    <section className="docs-trous-dalles" aria-labelledby={`${id}-titre`} data-docs-trous={contexte}>
      <h3 id={`${id}-titre`}>
        <button type="button" aria-expanded={ouvert} aria-controls={`${id}-contenu`} onClick={() => setOuvert((v) => !v)}>
          {/* Chemins outline Tabler 3.49.0 (MIT), chevron-down et chevron-right. */}
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" data-tabler-icon={ouvert ? "chevron-down" : "chevron-right"}>
            <path d={ouvert ? "M6 9l6 6l6 -6" : "M9 6l6 6l-6 6"} />
          </svg>
          <span>{titre}</span>
        </button>
      </h3>
      <div id={`${id}-contenu`} className="docs-trous-contenu" hidden={!ouvert}>
        {feuille && versionsProduites.length > 0 && (
          <label className="docs-trous-revision">
            <span>Révision du détail</span>
            <select value={archive ?? ""} onChange={(e) => setArchive(e.target.value === "" ? null : Number(e.target.value))}>
              <option value="">Aperçu courant</option>
              {versionsProduites.map((r) => <option key={r} value={r}>{`Feuille produite · r${r}`}</option>)}
            </select>
          </label>
        )}
        {version !== null && <p className="docs-meta"><span>Révision du modèle</span> <code data-docs-trous-rev={version}>r{version}</code></p>}
        {indisponible ? (
          <p role="status" data-docs-trous-indisponible>Détail indisponible pour cette révision</p>
        ) : (
          <>
            <p className="docs-meta">{feuille ? "Détail de consultation ; la feuille imprimée ne change pas" : "Les quantités ci-dessus restent inchangées"}</p>
            {!details.length && <p>Aucun trou de dalle à cette révision</p>}
            {details.map((d) => (
              <section className="docs-trous-dalle" key={d.dalleId} data-docs-trous-dalle={d.dalleId}>
                <h4><span translate="no">{d.dalleNom}</span> <small translate="no">{d.niveauNom}</small></h4>
                <div className="docs-trous-lignes">
                  {d.trous.map((trou) => (
                    <dl key={trou.rang} className="docs-trous-ligne" data-docs-trou={trou.rang}>
                      <div><dt>Contour du trou</dt><dd translate="no">T-{trou.rang}</dd></div>
                      <div><dt>Aire projetée</dt><dd>{trou.aireProjetee === null ? "Non évaluée" : `${aire.format(trou.aireProjetee)} m²`}</dd></div>
                      <div><dt>Fonction</dt><dd>{trou.fonction === "tremie-escalier" ? "Trémie d’escalier" : "Non évaluée"}</dd></div>
                      <div><dt>Signalement</dt><dd>{trou.anomalies.length
                        ? <ul>{trou.anomalies.map((a) => <li key={a}>{ANOMALIES[a]}</li>)}</ul>
                        : trou.escalierRetire ? "Escalier retiré" : trou.fonction ? "Escalier présent" : "Aucune preuve enregistrée"}</dd></div>
                    </dl>
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
