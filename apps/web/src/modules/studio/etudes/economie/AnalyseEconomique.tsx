import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { LANGUE, LOCALE } from "../../../../lib/i18n";
import { IconeAnalyse } from "../IconeAnalyse";
import { MESSAGES_ANALYSES } from "../messages";
import { evaluerScenario, nombreHypothese, type PeriodeScenario } from "../scenario-economique";
import { ColonneEtudes, FormulaireCadre, useEtudeEconomique } from "./CadrerEtude";
import { conventionsDeSaisie } from "./cadre-etude";
import { DonneesEtude } from "./DonneesEtude";
import { sourcesDuDocument } from "./donnees-etude";
import { sansPlagesOrphelines } from "./comparaison";
import { ComparaisonEtude } from "./ComparaisonEtude";
import { EstimationEtude } from "./EstimationEtude";
import { MESSAGES_CADRE as MC, MESSAGES_COMPARER as MK, MESSAGES_DONNEES as MD, MESSAGES_ECONOMIE as M, ONGLET_CADRER_STUDIO06 } from "./messages";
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

const ONGLETS = ["cadrer", "donnees", "analyser", "comparer"] as const;
/** Devise déclarée dans Cadrer, seulement si c'est un code à trois lettres ; sinon aucune. */
const deviseDeclaree = (d: string | null) => (d !== null && /^[A-Z]{3}$/.test(d) ? d : null);
type Onglet = (typeof ONGLETS)[number];

export default function PageAnalyseEconomique() {
  const [saisie, modifier] = useState(nouvelleSaisieEconomique);
  const [onglet, setOnglet] = useState<Onglet>("cadrer");
  const etude = useEtudeEconomique();
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titre.current?.focus(); }, []);
  // Un poste, un scénario ou un mode de valorisation retiré emporte la plage qui portait sur sa valeur.
  const { scenarios, setSensibilites } = etude;
  useEffect(() => {
    setSensibilites((c) => { const r = sansPlagesOrphelines(scenarios, c); return r.length === c.length ? c : r; });
  }, [scenarios, setSensibilites]);
  const devise = deviseDeclaree(conventionsDeSaisie(etude.saisie, LANGUE).devise);
  const clavier = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = ONGLETS.indexOf(onglet) + (e.key === "ArrowRight" ? 1 : ONGLETS.length - 1);
    const suivant = ONGLETS[i % ONGLETS.length]!;
    setOnglet(suivant);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-studio-economie-onglet="${suivant}"]`)?.focus();
  };
  return (
    <section className="studio-welcome studio-page studio-economie" data-studio-analyse-economique>
      <header className="studio-page-entete">
        <h1 ref={titre} id="studio-analyse-economique-titre" tabIndex={-1}>{MESSAGES_ANALYSES.titreEconomique}</h1>
        <span className="studio-badge" data-studio-economie-mode={etude.ouverte ? "enregistree" : "session"}>
          {etude.ouverte ? MC.enregistree.replace("{0}", String(etude.ouverte.revision)) : MC.sessionVide}
        </span>
      </header>
      <div className="studio-economie-actions">
        <button type="button" className="studio-bouton-principal" disabled={etude.occupe} onClick={() => void etude.enregistrer()} data-studio-etude-enregistrer>
          <IconeAnalyse nom="device-floppy" taille={18} />{etude.ouverte ? MC.enregistrerRevision : MC.enregistrer}
        </button>
        <button type="button" onClick={etude.nouvelle} data-studio-etude-nouvelle>
          <IconeAnalyse nom="file-plus" taille={18} />{MC.nouvelle}
        </button>
      </div>
      {etude.avis && (
        <p className="studio-economie-message" role={etude.avis.ton === "erreur" ? "alert" : "status"} data-ton={etude.avis.ton} data-studio-etude-avis>
          {etude.avis.texte}
        </p>
      )}
      <div className="studio-economie-onglets" role="tablist" aria-label={MC.onglets} onKeyDown={clavier}>
        {ONGLETS.map((id) => (
          <button key={id} type="button" role="tab" id={`studio-economie-onglet-${id}`} aria-controls={`studio-economie-panneau-${id}`}
            aria-selected={onglet === id} tabIndex={onglet === id ? 0 : -1} onClick={() => setOnglet(id)} data-studio-economie-onglet={id}>
            {id === "cadrer" ? <span translate="no">{ONGLET_CADRER_STUDIO06[LANGUE]}</span> : id === "donnees" ? MD.onglet : id === "analyser" ? MC.analyser : MK.onglet}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="studio-economie-panneau-cadrer" aria-labelledby="studio-economie-onglet-cadrer" hidden={onglet !== "cadrer"}>
        <div className="studio-economie-grille">
          <div><FormulaireCadre saisie={etude.saisie} modifier={etude.setSaisie} /></div>
          <ColonneEtudes liste={etude.liste} ouverte={etude.ouverte} occupe={etude.occupe} ouvrir={(id) => void etude.ouvrir(id)} />
        </div>
      </div>
      <div role="tabpanel" id="studio-economie-panneau-donnees" aria-labelledby="studio-economie-onglet-donnees" hidden={onglet !== "donnees"}>
        <DonneesEtude sources={etude.sources} modifier={etude.setSources} occupe={etude.occupe} actif={onglet === "donnees"} />
      </div>
      <div role="tabpanel" id="studio-economie-panneau-analyser" aria-labelledby="studio-economie-onglet-analyser" hidden={onglet !== "analyser"}>
        <EstimationEtude scenarios={etude.scenarios} modifier={etude.setScenarios} sources={sourcesDuDocument(etude.sources)}
          devise={devise} />
        <SourcesEconomiques />
        <ScenarioEconomique saisie={saisie} modifier={modifier} />
      </div>
      <div role="tabpanel" id="studio-economie-panneau-comparer" aria-labelledby="studio-economie-onglet-comparer" hidden={onglet !== "comparer"}>
        <ComparaisonEtude key={`${etude.ouverte?.id ?? "session"}-${etude.ouverte?.revision ?? 0}`} scenarios={etude.scenarios}
          sensibilites={etude.sensibilites} modifier={etude.setSensibilites} sources={sourcesDuDocument(etude.sources)} devise={devise} />
      </div>
    </section>
  );
}
