import { useState, type ReactNode } from "react";
import {
  evaluerDemande, NATURES_ETAPE as LISTE_ETAPES, type DemandePotentielle, type DiagnosticTerritorial, type NatureEtape, type ScenarioEconomique,
  type SourceEconomique,
} from "@parcours/domain-model";
import { LANGUE, LOCALE } from "../../../../lib/i18n";
import { useBrouillon } from "./brouillons";
import { useFormulaireEtude } from "./etude-quittee";
import { IconeAnalyse } from "../IconeAnalyse";
import { basesPossibles, etapeDeSaisie, etapeVide, motifDemande, NATURES_ETAPE, type SaisieEtape } from "./diagnostic";
import { StatutValeur } from "./DiagnosticEtude";
import { requalifierDiagnostic, useIndisponibles } from "./requalification";
import { ChampValeur, Etiquette } from "./EstimationEtude";
import { MESSAGES_DIAGNOSTIC as M } from "./messages";
import { SectionPliee } from "../../analyse-sites/SectionPliee";
import { resumeDemande } from "./resumes-sections";
import { useSection } from "./sections-etude";
import { uniteAffichee } from "@parcours/domain-model";

const NOMBRE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
/** Pourcentage typographié selon la langue (espace fine insécable en français). */
const POURCENT = LANGUE === "fr" ? "\u202f%" : "%";
/** Séparateur entre la nature d'une étape et son énoncé (donnée non traduite). */
const DEUX_POINTS = LANGUE === "fr" ? "\u00a0: " : ": ";

/**
 * Onglet Analyser, ECO-L05 : chaîne de demande potentielle d'un scénario (concept 06 §6.3, ECO-A12). La base est
 * un effectif du diagnostic ; chaque étape nommée applique un taux observé ou une hypothèse justifiée. Le libellé
 * « pas une prévision de ventes » est fixe ; une étape sans taux laisse la demande non évaluée.
 */
export function DemandeEtude({ diagnostic, modifier, scenarios, sources, actif: actifPage }: {
  /** Scénario affiché, tenu par la page avec sa barre ; absent : la section montre son propre choix de scénario. */
  actif?: string | null;
  diagnostic: DiagnosticTerritorial;
  modifier: (f: (d: DiagnosticTerritorial) => DiagnosticTerritorial) => void;
  scenarios: readonly ScenarioEconomique[];
  sources: readonly SourceEconomique[];
}) {
  const indisponibles = useIndisponibles();
  const pilote = actifPage !== undefined;
  const [interne, setActif] = useState<string | null>(null);
  const actif = pilote ? actifPage : interne;
  const [motif, setMotif] = useState<string | null>(null);
  const scenario = scenarios.find((s) => s.id === actif) ?? scenarios[0] ?? null;
  // Un autre scénario affiché ferme l'étape en cours de saisie sur le précédent.
  const formulaire = useFormulaireEtude<SaisieEtape>("demande", scenario?.id ?? "");
  const { saisie, modifier: setSaisie } = formulaire;
  const [vu, setVu] = useState(scenario?.id ?? null);
  if ((scenario?.id ?? null) !== vu) { setVu(scenario?.id ?? null); setMotif(null); }
  useBrouillon(formulaire.commence, "analyser", "analyser-demande", "[data-studio-demande-formulaire]");
  const section = useSection("analyser-demande");
  const bases = basesPossibles(diagnostic);
  const demande = scenario ? diagnostic.demandes.find((x) => x.scenario === scenario.id) ?? null : null;

  const bloc = (etat: Parameters<typeof resumeDemande>[0], etapes: number, resultat: string | null, corps: ReactNode) => (
    <section className="studio-economie-bloc studio-economie-pliable" data-studio-demande data-etat={etat}>
      <SectionPliee titre={<>{M.demandeTitre}{scenario && <span translate="no">{` (${scenario.nom})`}</span>}</>}
        resume={resumeDemande(etat, etapes, resultat, LANGUE).texte} resumeHorsTraduction {...section}>
        <p className="studio-economie-motif" data-studio-demande-avertissement>{M.demandeAvertissement}</p>
        <p>{M.demandeIntro}</p>
        {corps}
      </SectionPliee>
    </section>
  );
  if (!scenario) return bloc("sans-scenario", 0, null, <p>{M.demandeSansScenario}</p>);
  if (bases.length === 0 && !demande) return bloc("sans-base", 0, null, <p>{M.demandeSansBase}</p>);

  const ecrire = (f: (d: DemandePotentielle | null) => DemandePotentielle | null) =>
    modifier((c) => {
      const avant = c.demandes.find((x) => x.scenario === scenario.id) ?? null;
      const apres = f(avant);
      const autres = c.demandes.filter((x) => x.scenario !== scenario.id);
      return { ...c, demandes: apres ? [...autres, apres] : autres };
    });
  const choisirBase = (cle: string) => {
    const b = bases.find((x) => x.cle === cle);
    ecrire((d) => (b ? { id: d?.id ?? `demande-${scenario.id}`, scenario: scenario.id, base: b.base, etapes: d?.etapes ?? [] } : d && d.etapes.length ? d : null));
  };
  const ajouter = () => {
    if (!saisie || !demande) return;
    const r = etapeDeSaisie(saisie, demande.etapes, sources);
    if (!r.ok) { setMotif(r.motif); return; }
    ecrire((d) => (d ? { ...d, etapes: [...d.etapes, r.valeur] } : d));
    formulaire.fermer();
    setMotif(null);
  };
  const e = demande ? evaluerDemande(requalifierDiagnostic(diagnostic, indisponibles), demande) : null;
  const motifChaine = e && demande ? motifDemande(e, demande) : null;
  const cleBase = demande ? `${demande.base.type}:${demande.base.id}` : "";
  const libelleBase = bases.find((b) => b.cle === cleBase)?.libelle ?? demande?.base.id ?? "";

  return bloc(e === null ? "vide" : e.resultat === null ? "non-evaluee" : "evaluee", demande?.etapes.length ?? 0,
    e?.resultat == null ? null : `${NOMBRE.format(e.resultat)} ${uniteAffichee(e.unite ?? "")}`, (
    <>
      <div className="studio-economie-champs">
        {!pilote && scenarios.length > 1 && (
          <label><span>{M.scenario}</span>
            <select aria-label={M.scenario} value={scenario.id} onChange={(x) => { setActif(x.target.value); formulaire.fermer(); setMotif(null); }} data-studio-demande-scenario>
              {scenarios.map((s) => <option key={s.id} value={s.id} translate="no">{s.nom}</option>)}
            </select>
          </label>
        )}
        <label><span>{M.baseChaine}</span>
          <select aria-label={M.baseChaine} value={cleBase} onChange={(x) => choisirBase(x.target.value)} data-studio-demande-base>
            <option value="">{M.choisirBase}</option>
            {bases.map((b) => <option key={b.cle} value={b.cle} translate="no">{b.libelle}</option>)}
          </select>
        </label>
      </div>
      {motifChaine && <p className="studio-economie-message" data-ton="erreur" role="alert" data-studio-demande-motif>{motifChaine}</p>}
      {demande && e && (
        <div className="studio-economie-defile" tabIndex={0} role="region" aria-label={M.demandeTitre}>
          <table className="studio-economie-table">
            <thead><tr><th scope="col">{M.etape}</th><th scope="col">{M.tauxRetenu}</th><th scope="col">{M.resultat}</th><th scope="col">{M.origine}</th><td /></tr></thead>
            <tbody>
              <tr data-studio-demande-etape="base">
                <td><Etiquette texte={M.etape} /><span>{M.baseChaine}</span><span translate="no">{DEUX_POINTS}{libelleBase}</span></td>
                <td><Etiquette texte={M.tauxRetenu} />{M.sansObjet}</td>
                <td><Etiquette texte={M.resultat} />{e.base === null ? M.nonEvaluee : <span translate="no">{NOMBRE.format(e.base)} {uniteAffichee(e.unite ?? "")}</span>}</td>
                <td><Etiquette texte={M.origine} />{demande.base.type === "agregation" ? M.agregationDeclaree : M.indicateurDeclare}</td>
                <td />
              </tr>
              {demande.etapes.map((x, i) => {
                const ev = e.etapes[i]!;
                return (
                  <tr key={x.id} data-studio-demande-etape={x.id}>
                    <td><Etiquette texte={M.etape} /><span>{NATURES_ETAPE[x.nature]}</span><span translate="no">{DEUX_POINTS}{x.enonce}</span></td>
                    <td><Etiquette texte={M.tauxRetenu} />{ev.taux === null ? M.nonEvaluee : <span translate="no">{NOMBRE.format(ev.taux)}{POURCENT}</span>}</td>
                    <td><Etiquette texte={M.resultat} />{ev.resultat === null ? M.nonEvaluee : <span translate="no">{NOMBRE.format(ev.resultat)} {uniteAffichee(e.unite ?? "")}</span>}</td>
                    <td><Etiquette texte={M.origine} /><StatutValeur v={x.taux} sources={sources} /></td>
                    <td>
                      <div className="studio-economie-actions">
                        <button type="button" onClick={() => ecrire((d) => (d ? { ...d, etapes: d.etapes.filter((y) => y.id !== x.id) } : d))} data-studio-demande-retirer={x.id}>
                          <IconeAnalyse nom="trash" taille={18} />{M.retirer}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {demande && (saisie ? (
        <fieldset className="studio-economie-valeur studio-economie-large" data-studio-demande-formulaire>
          <legend>{M.ajouterEtape}</legend>
          <div className="studio-economie-champs">
            <label><span>{M.natureEtape}</span>
              <select aria-label={M.natureEtape} value={saisie.nature} onChange={(x) => setSaisie({ ...saisie, nature: x.target.value as NatureEtape })} data-studio-demande-nature>
                {LISTE_ETAPES.map((n) => <option key={n} value={n}>{NATURES_ETAPE[n]}</option>)}
              </select>
            </label>
            <label><span>{M.enonce}</span><input value={saisie.enonce} onChange={(x) => setSaisie({ ...saisie, enonce: x.target.value })} data-studio-demande-enonce /></label>
            <div className="studio-economie-large">
              <ChampValeur titre={M.tauxEtape} valeur={saisie.taux} sources={sources} sansUnite modifier={(v) => setSaisie({ ...saisie, taux: v })} />
            </div>
          </div>
          {motif && <p className="studio-economie-message" data-ton="erreur" role="alert">{motif}</p>}
          <div className="studio-economie-actions">
            <button type="button" className="studio-bouton-principal" onClick={ajouter} data-studio-demande-appliquer>{M.ajouter}</button>
            <button type="button" onClick={() => { formulaire.fermer(); setMotif(null); }}>{M.annuler}</button>
          </div>
        </fieldset>
      ) : (
        <div className="studio-economie-actions">
          <button type="button" onClick={() => formulaire.ouvrir(etapeVide())} data-studio-demande-ajouter><IconeAnalyse nom="plus" taille={18} />{M.ajouterEtape}</button>
        </div>
      ))}
      {e && (
        <dl className="studio-economie-resultat">
          <div data-studio-demande-resultat>
            <dt>{M.demandeTitre}</dt>
            <dd>
              {e.resultat === null ? <strong>{M.nonEvaluee}</strong> : <strong translate="no">{NOMBRE.format(e.resultat)} {uniteAffichee(e.unite ?? "")}</strong>}
              <small>{motifChaine ?? M.demandeAvertissement}</small>
            </dd>
          </div>
        </dl>
      )}
    </>
  ));
}
