import { useState, type ReactNode } from "react";
import { LOCALE } from "../../../lib/i18n";
import {
  comparerScenarios, scenarioVide, type CompatibiliteSite, type CritereSite, type SaisieExploratoire,
} from "./comparaison-scenarios";

const NOMBRE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 4 });
const NOMBRE_SIGNE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 4, signDisplay: "exceptZero" });

function valeur(n: number | null, unite: string, signe = false): ReactNode {
  return n === null ? "Non évaluée" : <span translate="no">{(signe ? NOMBRE_SIGNE : NOMBRE).format(n)} {unite}</span>;
}

function Compatibilite({ site }: { site: CompatibiliteSite }) {
  if (site.etat === "non-evaluee") return <><span>Non évaluée</span><br/><small>{site.motif === "emprise" ? "Emprise absente ou invalide." :
    site.motif === "limite" ? "Limite d’emprise qualifiée indisponible." : "Nature ou unité du critère incompatible."}</small></>;
  return <>{site.etat === "compatible" ? "Compatible avec ce critère" : "Incompatible avec ce critère"}<br/>
    <small>Source : <span translate="no">{site.critere.source}</span> · <span>Révision</span> <span translate="no">{site.critere.revision}</span></small></>;
}

function EditionScenario({ identifiant, saisie, changer }: {
  identifiant: "A" | "B"; saisie: SaisieExploratoire; changer: (saisie: SaisieExploratoire) => void;
}) {
  const champ = (cle: "nom" | "usage" | "objectif" | "emprise" | "devise" | "taux", titre: string, maximum: number, nombre = false) => (
    <label>{titre}<input maxLength={maximum} inputMode={nombre ? "decimal" : undefined} value={saisie[cle]}
      data-studio-comparaison-champ={cle} onChange={(e) => changer({ ...saisie, [cle]: e.currentTarget.value })} /></label>
  );
  return <fieldset className="studio-s03-scenario" data-studio-comparaison-scenario={identifiant}>
    <legend>{identifiant === "A" ? "Scénario A" : "Scénario B"}</legend>
    {champ("nom", "Hypothèse : nom", 120)}
    {champ("usage", "Hypothèse : usage", 120)}
    <label>Hypothèse : objectif programmatique<textarea maxLength={500} value={saisie.objectif} data-studio-comparaison-champ="objectif"
      onChange={(e) => changer({ ...saisie, objectif: e.currentTarget.value })} /></label>
    {champ("emprise", "Hypothèse : emprise au sol (m²)", 32, true)}
    {champ("devise", "Hypothèse : devise (code à trois lettres)", 3)}
    <label>Hypothèse : période des flux et des taux<select value={saisie.periode} data-studio-comparaison-champ="periode"
      onChange={(e) => changer({ ...saisie, periode: e.currentTarget.value === "mois" ? "mois" : e.currentTarget.value === "annee" ? "annee" : "" })}>
      <option value="">Choisir une période</option><option value="mois">Mois</option><option value="annee">Année</option>
    </select></label>
    {champ("taux", "Hypothèse : taux d’actualisation par période (%)", 32, true)}
    {saisie.flux.map((flux, i) => <label key={i}><span><span>Hypothèse : flux de la période</span> <span translate="no">{i}</span></span>
      <input maxLength={32} inputMode="decimal" value={flux} data-studio-comparaison-flux={i}
        onChange={(e) => { const valeur = e.currentTarget.value; changer({ ...saisie, flux: saisie.flux.map((ancien, j) => j === i ? valeur : ancien) }); }} />
    </label>)}
    <p>La période 0 est le flux initial. Saisissez 0 si un flux est nul.</p>
    <div className="studio-s03-actions">
      <button type="button" disabled={saisie.flux.length >= 61} onClick={() => changer({ ...saisie, flux: [...saisie.flux, ""] })}>Ajouter une période</button>
      <button type="button" disabled={saisie.flux.length <= 2} onClick={() => changer({ ...saisie, flux: saisie.flux.slice(0, -1) })}>Retirer la dernière période</button>
      <button type="button" onClick={() => changer(scenarioVide())}>Effacer le scénario</button>
    </div>
  </fieldset>;
}

/** Local et exploratoire : aucune mutation, publication ou passerelle de décision. */
export function ComparaisonScenarios({ critere }: { critere: CritereSite | null }) {
  const [a, saisirA] = useState(scenarioVide);
  const [b, saisirB] = useState(scenarioVide);
  const [affiche, afficher] = useState(false);
  const resultats = affiche ? comparerScenarios(a, b, critere) : null;
  return <section data-studio-comparaison-scenarios>
    <h3>Scénarios exploratoires</h3>
    <p>Hypothèses locales, non enregistrées et non approuvées.</p>
    <div className="studio-s03-scenarios">
      <EditionScenario identifiant="A" saisie={a} changer={(saisie) => { saisirA(saisie); afficher(false); }} />
      <EditionScenario identifiant="B" saisie={b} changer={(saisie) => { saisirB(saisie); afficher(false); }} />
    </div>
    <button type="button" data-studio-comparer onClick={() => afficher(true)}>Comparer</button>
    <p aria-live="polite">{affiche && <span>Comparaison affichée.</span>}</p>
    {resultats && (() => {
      const { gauche, droite, cadreCommun, ecartVan, ecartTri } = resultats;
      const hypothese = <span>Hypothèses</span>;
      const nonComparable = <span>Cadres financiers différents ou incomplets.</span>;
      const texte = (s: string) => s.trim() ? <span translate="no">{s.trim()}</span> : <span>Non renseigné</span>;
      return <><p className="studio-s03-indication-mobile">Faites défiler le tableau horizontalement pour voir tous les résultats.</p>
      <div className="studio-s03-table" role="region" aria-label="Résultats de la comparaison" tabIndex={0}>
        <table data-studio-comparaison-resultats>
          <caption>Comparaison exploratoire · écart B moins A</caption>
          <thead><tr><th scope="col">Critère</th><th scope="col">Scénario A</th><th scope="col">Scénario B</th><th scope="col">Écart ou source</th></tr></thead>
          <tbody>
            <tr><th scope="row">Nom</th><td>{texte(a.nom)}</td><td>{texte(b.nom)}</td><td>{hypothese}</td></tr>
            <tr><th scope="row">Usage</th><td>{texte(a.usage)}</td><td>{texte(b.usage)}</td><td>{hypothese}</td></tr>
            <tr><th scope="row">Objectif programmatique</th><td>{texte(a.objectif)}</td><td>{texte(b.objectif)}</td><td>{hypothese}</td></tr>
            <tr data-studio-comparaison-ligne="emprise"><th scope="row">Emprise au sol déclarée</th><td>{valeur(gauche.emprise, "m²")}</td><td>{valeur(droite.emprise, "m²")}</td><td>{hypothese}</td></tr>
            <tr data-studio-comparaison-ligne="site"><th scope="row">Compatibilité du site</th><td><Compatibilite site={gauche.site} /></td><td><Compatibilite site={droite.site} /></td><td>Limite d’emprise au sol</td></tr>
            <tr data-studio-comparaison-ligne="van"><th scope="row">Valeur actuelle nette (VAN)</th><td>{valeur(gauche.van, gauche.finance.devise)}</td>
              <td>{valeur(droite.van, droite.finance.devise)}</td><td>{cadreCommun ? valeur(ecartVan, gauche.finance.devise, true) : nonComparable}</td></tr>
            <tr data-studio-comparaison-ligne="tri"><th scope="row">Taux de rentabilité interne (TRI) par période</th><td>{valeur(gauche.triPourcent, "%")}</td>
              <td>{valeur(droite.triPourcent, "%")}</td><td>{cadreCommun ? valeur(ecartTri, "pts", true) : nonComparable}</td></tr>
          </tbody>
        </table>
      </div></>;
    })()}
  </section>;
}
