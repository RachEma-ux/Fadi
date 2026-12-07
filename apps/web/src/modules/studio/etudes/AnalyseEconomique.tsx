import { useState, type ReactNode, type Ref } from "react";
import { LOCALE } from "../../../lib/i18n";
import { EtudesAnalyse, type EtatEtudes } from "./AnalyseSiteProjet";
import { evaluerScenario, nombreHypothese, type PeriodeScenario } from "./scenario-economique";

const RUBRIQUES = ["Démographie", "Besoins et demande", "Marché", "Programmation"] as const;
const NOMBRE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 4 });

/** S02 : étude sans donnée G23/G24 ; aucune simulation n'est enregistrée ni diffusée. */
export function AnalyseEconomique({ etat, detailsRef, children }: { etat: EtatEtudes; detailsRef?: Ref<HTMLDetailsElement>; children?: ReactNode }) {
  const [devise, setDevise] = useState("");
  const [periode, setPeriode] = useState<PeriodeScenario | "">("");
  const [taux, setTaux] = useState("");
  const [flux, setFlux] = useState(["", ""]);
  const deviseLue = devise.trim().toUpperCase();
  const { van, triPourcent } = evaluerScenario({
    devise: deviseLue, periode: periode || null, tauxPourcent: nombreHypothese(taux), flux: flux.map(nombreHypothese),
  });
  const reinitialiser = () => { setDevise(""); setPeriode(""); setTaux(""); setFlux(["", ""]); };
  return (
    <details ref={detailsRef} data-studio-analyse-economique>
      <summary>Analyse Économique</summary>
      <h3 tabIndex={detailsRef ? -1 : undefined} data-studio-analyse-economique-titre={detailsRef ? "" : undefined}>Sources et statut</h3>
      <p>Les données démographiques et de marché ne sont pas encore qualifiées.</p>
      <dl data-studio-analyse-economique-rubriques>
        {RUBRIQUES.map((r) => <div key={r}><dt>{r}</dt><dd>Non évaluée</dd></div>)}
      </dl>
      <p><strong>Exigence</strong> : <span>Aucune exigence chiffrée n’est déduite du scénario.</span></p>
      <fieldset data-studio-scenario-economique>
        <legend>Scénario local et rentabilité</legend>
        <p>Hypothèses saisies. Aucun scénario n’est enregistré.</p>
        <div><label>Hypothèse : devise (code à trois lettres) <input value={devise} maxLength={3} onChange={(e) => setDevise(e.target.value)} data-studio-scenario-devise /></label></div>
        <div><label>Hypothèse : période des flux et des taux <select value={periode} onChange={(e) => setPeriode(e.target.value === "mois" ? "mois" : e.target.value === "annee" ? "annee" : "")} data-studio-scenario-periode>
          <option value="">Choisir une période</option><option value="mois">Mois</option><option value="annee">Année</option>
        </select></label></div>
        <div><label>Hypothèse : taux d’actualisation par période (%) <input inputMode="decimal" value={taux} onChange={(e) => setTaux(e.target.value)} data-studio-scenario-taux /></label></div>
        {flux.map((v, i) => (
          <div key={i}><label><span>Hypothèse : flux de la période</span> <span translate="no">{i}</span> <input inputMode="decimal" value={v} onChange={(e) => setFlux((f) => f.map((x, n) => n === i ? e.target.value : x))} data-studio-scenario-flux={i} /></label></div>
        ))}
        <p>La période 0 est le flux initial. Saisissez 0 si un flux est nul.</p>
        <button type="button" disabled={flux.length >= 61} onClick={() => setFlux((f) => [...f, ""])}>Ajouter une période</button>{" "}
        <button type="button" disabled={flux.length <= 2} onClick={() => setFlux((f) => f.slice(0, -1))}>Retirer la dernière période</button>{" "}
        <button type="button" onClick={reinitialiser} data-studio-scenario-effacer>Effacer le scénario</button>
        <dl aria-live="polite">
          <div><dt>Valeur actuelle nette (VAN)</dt><dd data-studio-scenario-van>{van === null ? "Non évaluée" : <span translate="no">{NOMBRE.format(van)} {deviseLue}</span>}</dd></div>
          <div><dt>Taux de rentabilité interne (TRI) par période</dt><dd data-studio-scenario-tri>{triPourcent === null ? "Non évaluée" : <span translate="no">{NOMBRE.format(triPourcent)} %</span>}</dd></div>
        </dl>
        {triPourcent === null && <p>Le TRI ne s’affiche que si les flux saisis permettent de déterminer un taux unique.</p>}
      </fieldset>
      <p><strong>Recommandation</strong> : <span>Aucune décision n’est déduite automatiquement des résultats.</span></p>
      {children}
      <EtudesAnalyse etat={etat} />
    </details>
  );
}
