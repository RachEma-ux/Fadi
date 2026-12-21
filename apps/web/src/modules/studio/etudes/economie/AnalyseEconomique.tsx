import { useEffect, useRef, useState } from "react";
import { LOCALE } from "../../../../lib/i18n";
import { IconeAnalyse } from "../IconeAnalyse";
import { MESSAGES_ANALYSES } from "../messages";
import { evaluerScenario, nombreHypothese, type PeriodeScenario } from "../scenario-economique";
import { MESSAGES_ECONOMIE as M } from "./messages";
import "./analyse-economique.css";

const NOMBRE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 4 });
const SOURCES = [
  [M.demographie, M.sourceAbsente],
  [M.demande, M.besoinAbsent],
  [M.marche, M.sourceAbsente],
  [M.programme, M.programmeAbsent],
] as const;

export interface SaisieEconomique {
  readonly devise: string;
  readonly periode: PeriodeScenario | "";
  readonly taux: string;
  readonly flux: readonly string[];
}

export function nouvelleSaisieEconomique(): SaisieEconomique {
  return { devise: "", periode: "", taux: "", flux: ["", ""] };
}

function SourcesEconomiques() {
  return (
    <details className="studio-economie-sources" data-studio-analyse-economique-rubriques data-etat="non-qualifie">
      <summary><IconeAnalyse nom="chevron-down" taille={18} />{M.sources}</summary>
      <div className="studio-economie-sources-corps">
        <p>{M.territoire}</p>
        <h2>{M.statutSources}</h2>
        <dl className="studio-economie-rubriques">
          {SOURCES.map(([libelle, motif]) => (
            <div key={libelle}><dt>{libelle}</dt><dd><strong>{M.nonEvaluee}</strong><small>{motif}</small></dd></div>
          ))}
        </dl>
      </div>
    </details>
  );
}

function ResultatScenario({ type, valeur, motif }: { type: "van" | "tri"; valeur: string | null; motif: string }) {
  const attribut = type === "van" ? { "data-studio-scenario-van": "" } : { "data-studio-scenario-tri": "" };
  return (
    <div>
      <dt>{type === "van" ? M.van : M.tri}</dt>
      <dd>
        <strong {...attribut} translate={valeur === null ? undefined : "no"}>{valeur ?? M.nonEvaluee}</strong>
        <small>{valeur === null ? motif : M.calculee}</small>
      </dd>
    </div>
  );
}

export function ScenarioEconomique({ saisie, modifier }: { saisie: SaisieEconomique; modifier: (saisie: SaisieEconomique) => void }) {
  const devise = saisie.devise.trim().toUpperCase();
  const tauxPourcent = nombreHypothese(saisie.taux);
  const flux = saisie.flux.map(nombreHypothese);
  const { van, triPourcent } = evaluerScenario({ devise, periode: saisie.periode || null, tauxPourcent, flux });
  const saisi = Boolean(saisie.devise || saisie.periode || saisie.taux || saisie.flux.some(Boolean));
  const evalue = van !== null || triPourcent !== null;
  const motifEntrees = !/^[A-Z]{3}$/.test(devise) || !saisie.periode ? M.cadreAbsent
    : flux.some((v) => v === null) ? M.fluxIncomplets : null;
  const motifVan = motifEntrees ?? (tauxPourcent === null || tauxPourcent <= -100 ? M.tauxAbsent : M.vanHorsPlage);

  return (
    <fieldset className="studio-economie-scenario" data-studio-scenario-economique data-etat={evalue ? "evalue" : saisi ? "saisi" : "vide"}>
      <legend>{M.scenario}</legend>
      <p>{M.scenarioInfo}</p>
      <div className="studio-economie-conventions">
        <label>
          <span>{M.devise}</span>
          <input value={saisie.devise} maxLength={3} autoCapitalize="characters" spellCheck={false}
            onChange={(e) => modifier({ ...saisie, devise: e.target.value })} data-studio-scenario-devise />
        </label>
        <label>
          <span>{M.periode}</span>
          <select value={saisie.periode} data-studio-scenario-periode onChange={(e) => {
            const periode = e.target.value;
            modifier({ ...saisie, periode: periode === "mois" || periode === "annee" ? periode : "" });
          }}>
            <option value="">{M.choix}</option>
            <option value="mois">{M.mois}</option>
            <option value="annee">{M.annee}</option>
          </select>
        </label>
        <label>
          <span>{M.taux}</span>
          <input inputMode="decimal" value={saisie.taux} onChange={(e) => modifier({ ...saisie, taux: e.target.value })} data-studio-scenario-taux />
        </label>
      </div>
      <div className="studio-economie-flux">
        {saisie.flux.map((valeur, periode) => (
          <label key={periode}>
            <span><span>{M.flux}</span>{" "}<span translate="no">{periode}</span></span>
            <input inputMode="decimal" value={valeur} data-studio-scenario-flux={periode} onChange={(e) => {
              const flux = saisie.flux.map((courant, i) => i === periode ? e.target.value : courant);
              modifier({ ...saisie, flux });
            }} />
          </label>
        ))}
      </div>
      <p className="studio-economie-aide">{M.fluxInfo}</p>
      <div className="studio-economie-actions">
        <button type="button" disabled={saisie.flux.length >= 61} onClick={() => modifier({ ...saisie, flux: [...saisie.flux, ""] })}>
          {M.ajouter}
        </button>
        <button type="button" disabled={saisie.flux.length <= 2} onClick={() => modifier({ ...saisie, flux: saisie.flux.slice(0, -1) })}>
          {M.retirer}
        </button>
        <button type="button" onClick={() => modifier(nouvelleSaisieEconomique())} data-studio-scenario-effacer>{M.effacer}</button>
      </div>
      <dl className="studio-economie-rubriques studio-economie-resultats" aria-live="polite">
        <ResultatScenario type="van" valeur={van === null ? null : `${NOMBRE.format(van)} ${devise}`} motif={motifVan} />
        <ResultatScenario type="tri" valeur={triPourcent === null ? null : `${NOMBRE.format(triPourcent)} %`} motif={motifEntrees ?? M.triAbsent} />
      </dl>
    </fieldset>
  );
}

export default function PageAnalyseEconomique() {
  const [saisie, modifier] = useState(nouvelleSaisieEconomique);
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titre.current?.focus(); }, []);
  return (
    <section className="studio-welcome studio-page studio-economie" data-studio-analyse-economique>
      <header className="studio-page-entete">
        <h1 ref={titre} id="studio-analyse-economique-titre" tabIndex={-1}>{MESSAGES_ANALYSES.titreEconomique}</h1>
        <span className="studio-badge">{M.session}</span>
      </header>
      <SourcesEconomiques />
      <ScenarioEconomique saisie={saisie} modifier={modifier} />
    </section>
  );
}
