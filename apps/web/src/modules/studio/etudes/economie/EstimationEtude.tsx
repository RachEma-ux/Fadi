import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  CATEGORIES_POSTE, FORMAT_ETUDE_ECONOMIQUE, valoriserScenario, type CategoriePoste, type EtudeEconomique, type PosteEconomique,
  type ScenarioEconomique, type SourceEconomique, type ValeurEconomique,
} from "@parcours/domain-model";
import { LANGUE, LOCALE, modeleInterface } from "../../../../lib/i18n";
import { accorder, gabarit } from "./gabarit";
import { useBrouillon } from "./brouillons";
import { useFormulaireEtude } from "./etude-quittee";
import { IconeAnalyse } from "../IconeAnalyse";
import {
  avecPoste, avertissementsAffiches, changementPoste, identifiantLibre, totalParts, ligneAffichee, nouveauPoste, nouveauScenario, origineAffichee,
  motifUniteDifferente, posteDeSaisie, postesLiesMetre, postesNonEvalues, saisieDePoste, sansPoste, type EtatSaisi, type SaisiePoste, type SaisieValeur,
} from "./estimation";
import { FluxEtude } from "./FluxEtude";
import { SectionPliee } from "../../analyse-sites/SectionPliee";
import { resumePostes, resumeResultat } from "./resumes-sections";
import { MesuresRecues, type useMesuresRecues } from "./MesuresRecues";
import { useSection } from "./sections-etude";
import { uniteAffichee } from "@parcours/domain-model";
import { requalifierScenarios, sourceIndisponible, useIndisponibles } from "./requalification";
import {
  LIBELLE_MONTANT_STUDIO06, LIBELLES_FLUX_STUDIO06, MESSAGES_ESTIMATION as M, MESSAGES_FLUX as MF, MESSAGES_POSTES as MP, TEXTES_CHIFFRES_STUDIO06, TEXTES_MESURES_STUDIO06, TEXTES_SECTIONS_STUDIO06,
} from "./messages";

const MONTANT = <span translate="no">{LIBELLE_MONTANT_STUDIO06[LANGUE]}</span>;

const NOMBRE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 4 });
const CATEGORIES: Record<CategoriePoste, string> = {
  investissement: M.investissement, exploitation: M.exploitation, recette: M.recette, ajustement: M.ajustement,
};
const ETATS: Record<EtatSaisi, string> = { hypothese: M.hypothese, observee: M.observee, manquante: M.manquante };
/** Les six états du contrat (revue D #881) : aucun n'est regroupé sous un autre à l'affichage. */
export const ETATS_VALEUR: Record<ValeurEconomique["etat"], string> = {
  observee: M.observee, hypothese: M.hypothese, calculee: M.calculee, manquante: M.manquante,
  "non-applicable": M.etatNonApplicable, "non-accessible": M.nonAccessible,
};
/** Méthodes des mesures de Studio 05, en clair (QA-29). */
const METHODES_STUDIO05: Readonly<Record<string, string | undefined>> = Object.fromEntries(
  Object.entries(TEXTES_MESURES_STUDIO06[LANGUE].methodes).map(([id, nom]) => [`studio05.${id}`, nom]));
const SEP = LANGUE === "fr" ? " : " : ": ";

/** Motif d'une valeur absente ou méthode d'une valeur calculée, données de l'auteur hors traduction. */
export function MotifValeur({ v }: { v: ValeurEconomique }) {
  const mesuree = v.etat === "calculee" ? METHODES_STUDIO05[v.methode] : undefined;
  if (mesuree) return <small data-studio-valeur-methode translate="no">{mesuree}</small>;
  if (v.etat === "calculee") return <small data-studio-valeur-methode><span>{M.methodeCalcul}</span><span translate="no">{SEP}{v.methode}</span></small>;
  if ("motif" in v) return <small data-studio-valeur-motif><span>{M.motif}</span><span translate="no">{SEP}{v.motif}</span></small>;
  return null;
}

export function Etiquette({ texte }: { texte: ReactNode }) {
  return <span className="studio-economie-etiquette" aria-hidden="true">{texte}</span>;
}

export function Valeur({ v }: { v: ValeurEconomique }) {
  const indisponible = sourceIndisponible(v, useIndisponibles());
  if (indisponible !== null && "valeur" in v) return (
    <>
      <span translate="no">{NOMBRE.format(v.valeur)} {uniteAffichee(v.unite)}</span><br />
      <span className="studio-economie-etat" data-etat="non-accessible" data-studio-source-indisponible>{M.sourceIndisponible}</span>
      <br /><small>{indisponible}</small>
    </>
  );
  return (
    <>
      {"valeur" in v && <span translate="no">{NOMBRE.format(v.valeur)} {uniteAffichee(v.unite)}</span>}
      {"valeur" in v && <br />}
      <span className="studio-economie-etat" data-etat={v.etat}>{ETATS_VALEUR[v.etat]}</span>
      {/* Revue D #881 : méthode ou motif lisibles sans éditer, pour chaque valeur du poste. */}
      {(v.etat === "calculee" || "motif" in v) && <><br /><MotifValeur v={v} /></>}
    </>
  );
}

/** QA-29 : publication exacte d'où vient la quantité d'un poste. */
function LienMesure({ p }: { p: PosteEconomique }) {
  const { publication, mesure } = p.mesure!;
  return <small className="studio-economie-motif" translate="no" data-studio-poste-mesure={p.id}>{gabarit(TEXTES_MESURES_STUDIO06[LANGUE].lien, publication.etude, publication.revision, mesure.rang)}</small>;
}

function couvertureAffichee(p: PosteEconomique, libelles: ReadonlyMap<string, string>): string {
  const c = p.couverture;
  const nom = (id: string) => libelles.get(id) ?? id;
  // Revue G1 (suite #881) : gabarit localisé puis valeur posée une fois ; rendu hors traduction du DOM.
  if (c.relation === "inclus-dans") return gabarit(modeleInterface(M.inclusDans, LANGUE), nom(c.poste));
  if (c.relation === "remplace-par") return gabarit(modeleInterface(M.remplacePar, LANGUE), c.postes.map(nom).join(", "));
  if (c.relation === "exclu") return gabarit(modeleInterface(M.exclu, LANGUE), c.motif);
  return modeleInterface(M.autonome, LANGUE);
}

export function ChampValeur({ titre, valeur, modifier, sources, forfait = false, sansUnite = false }: {
  titre: ReactNode; valeur: SaisieValeur; modifier: (v: SaisieValeur) => void; sources: readonly SourceEconomique[]; forfait?: boolean;
  /** Unité fixée par l'appelant (taux d'étape de demande en %) : le champ n'est pas proposé. */
  sansUnite?: boolean;
}) {
  if (valeur.conserve) {
    // État que ce formulaire ne saisit pas : gardé tel quel, avec son motif ou sa méthode, jusqu'au remplacement.
    const v = valeur.conserve;
    return (
      <fieldset className="studio-economie-valeur" data-studio-valeur-conservee={v.etat}>
        <legend>{titre}</legend>
        <p className="studio-economie-large">
          {"valeur" in v && <><span translate="no">{NOMBRE.format(v.valeur)} {uniteAffichee(v.unite)}</span>{" "}</>}
          <span className="studio-economie-etat" data-etat={v.etat}>{ETATS_VALEUR[v.etat]}</span>
          <br /><MotifValeur v={v} />
        </p>
        <button type="button" onClick={() => { const { conserve: _c, ...vide } = valeur; modifier(vide); }} data-studio-valeur-remplacer>
          <IconeAnalyse nom="pencil" taille={18} />{M.remplacer}
        </button>
      </fieldset>
    );
  }
  return (
    <fieldset className="studio-economie-valeur">
      <legend>{titre}</legend>
      <label>
        <span>{M.etat}</span>
        <select aria-label={M.etat} value={valeur.etat} onChange={(e) => modifier({ ...valeur, etat: e.target.value as EtatSaisi })}>
          {(Object.keys(ETATS) as EtatSaisi[]).map((k) => <option key={k} value={k}>{ETATS[k]}</option>)}
        </select>
      </label>
      {valeur.etat === "manquante" ? (
        <label className="studio-economie-large">
          <span>{M.motif}</span>
          <input value={valeur.motif} onChange={(e) => modifier({ ...valeur, motif: e.target.value })} />
        </label>
      ) : (
        <>
          <label>
            <span>{M.valeur}</span>
            <input inputMode="decimal" value={valeur.valeur} onChange={(e) => modifier({ ...valeur, valeur: e.target.value })} />
          </label>
          {!sansUnite && (
            <label>
              <span>{forfait ? M.uniteForfait : M.unite}</span>
              <input value={valeur.unite} spellCheck={false} onChange={(e) => modifier({ ...valeur, unite: e.target.value })} />
            </label>
          )}
          {valeur.etat === "hypothese" ? (
            <label className="studio-economie-large">
              <span>{M.justification}</span>
              <input value={valeur.justification} onChange={(e) => modifier({ ...valeur, justification: e.target.value })} />
            </label>
          ) : (
            <label className="studio-economie-large">
              <span>{M.source}</span>
              <select aria-label={M.source} value={valeur.source} onChange={(e) => modifier({ ...valeur, source: e.target.value })}>
                <option value="">{sources.length ? M.choisirSource : M.aucuneSourceEtude}</option>
                {sources.map((s) => <option key={s.id} value={s.id} translate="no">{s.titre ?? s.id}</option>)}
              </select>
            </label>
          )}
        </>
      )}
    </fieldset>
  );
}

/** ECO-L07 : échéancier du poste (période, part en %) et sens d'un ajustement ; rien n'est proposé. */
function Echeancier({ s, modifier }: { s: SaisiePoste; modifier: (s: SaisiePoste) => void }) {
  const L = LIBELLES_FLUX_STUDIO06[LANGUE];
  const total = totalParts(s.echeancier);
  const ligne = (i: number, champ: "periode" | "part", valeur: string) =>
    modifier({ ...s, echeancier: s.echeancier.map((e, j) => (j === i ? { ...e, [champ]: valeur } : e)) });
  return (
    <fieldset className="studio-economie-valeur studio-economie-large" data-studio-poste-echeancier>
      <legend>{MF.echeancier}</legend>
      <p className="studio-economie-aide">{MF.echeancierAide}</p>
      {s.echeancier.map((e, i) => (
        <div key={i} className="studio-economie-champs studio-economie-echeance" data-studio-echeance={i}>
          <label><span>{MF.colPeriode}</span><input inputMode="numeric" value={e.periode} onChange={(x) => ligne(i, "periode", x.target.value)} /></label>
          <label><span>{MF.part}</span><input inputMode="decimal" value={e.part} onChange={(x) => ligne(i, "part", x.target.value)} /></label>
          <div className="studio-economie-actions">
            <button type="button" onClick={() => modifier({ ...s, echeancier: s.echeancier.filter((_, j) => j !== i) })}>
              <IconeAnalyse nom="trash" taille={18} />{MF.retirer}
            </button>
          </div>
        </div>
      ))}
      {s.echeancier.length > 0 && (
        <p className="studio-economie-motif" translate="no" data-studio-echeancier-total>
          {TEXTES_CHIFFRES_STUDIO06[LANGUE].totalParts.replace("{0}", total === null ? "-" : NOMBRE.format(total))}
        </p>
      )}
      {s.categorie === "ajustement" && (
        <label>
          <span>{MF.sens}</span>
          <select aria-label={MF.sens} value={s.sens} onChange={(e) => modifier({ ...s, sens: e.target.value as SaisiePoste["sens"] })}>
            <option value="">{MF.sensNonDeclare}</option>
            <option value="sortie" translate="no">{L.sortie}</option>
            <option value="entree" translate="no">{L.entree}</option>
          </select>
        </label>
      )}
      <div className="studio-economie-actions">
        <button type="button" onClick={() => modifier({ ...s, echeancier: [...s.echeancier, { periode: "", part: "" }] })} data-studio-echeance-ajouter>
          <IconeAnalyse nom="plus" taille={18} />{MF.ajouterEcheance}
        </button>
      </div>
    </fieldset>
  );
}

function FormulairePoste({ s, modifier, commence, nouveau, autres, sources, appliquer, annuler }: {
  s: SaisiePoste; modifier: (s: SaisiePoste) => void; commence: boolean; nouveau: boolean; autres: readonly PosteEconomique[]; sources: readonly SourceEconomique[];
  appliquer: (p: PosteEconomique) => void; annuler: () => void;
}) {
  const [motif, setMotif] = useState<string | null>(null);
  useBrouillon(commence, "analyser", "analyser-postes", "[data-studio-poste-formulaire]");
  // Connu avant le clic : le bouton est inactif, le motif au-dessus de lui.
  const unites = motifUniteDifferente(s, LANGUE);
  const idUnites = useId();
  const valider = () => {
    const r = posteDeSaisie(s, sources, LANGUE);
    if (!r.ok) { setMotif(r.motif); return; }
    appliquer(r.poste);
  };
  return (
    <section className="studio-economie-bloc" data-studio-poste-formulaire={s.id}>
      <h2>{nouveau ? M.nouveauPoste : M.edition}</h2>
      <div className="studio-economie-champs">
        <label>
          <span>{M.libelle}</span>
          <input value={s.libelle} onChange={(e) => modifier({ ...s, libelle: e.target.value })} />
        </label>
        <label>
          <span>{M.categorie}</span>
          <select aria-label={M.categorie} value={s.categorie} onChange={(e) => modifier({ ...s, categorie: e.target.value as CategoriePoste | "" })}>
            <option value="">{M.choix}</option>
            {CATEGORIES_POSTE.map((c) => <option key={c} value={c}>{CATEGORIES[c]}</option>)}
          </select>
        </label>
        <label className="studio-economie-large">
          <span>{M.mode}</span>
          <select aria-label={M.mode} value={s.mode} onChange={(e) => modifier({ ...s, mode: e.target.value === "forfait" ? "forfait" : "unitaire" })}>
            <option value="unitaire">{M.unitaire}</option>
            <option value="forfait">{M.forfait}</option>
          </select>
        </label>
        {s.mode === "unitaire" ? (
          <>
            <ChampValeur titre={M.quantite} valeur={s.quantite} sources={sources} modifier={(quantite) => modifier({ ...s, quantite })} />
            <ChampValeur titre={M.prixUnitaire} valeur={s.prix} sources={sources} modifier={(prix) => modifier({ ...s, prix })} />
          </>
        ) : (
          <ChampValeur titre={MONTANT} valeur={s.montant} sources={sources} forfait modifier={(montant) => modifier({ ...s, montant })} />
        )}
        <label className="studio-economie-large">
          <span>{M.couvertureChamp}</span>
          <select aria-label={M.couvertureChamp} value={s.relation} onChange={(e) => modifier({ ...s, relation: e.target.value as SaisiePoste["relation"], cibles: [] })}>
            <option value="autonome">{M.autonome}</option>
            <option value="inclus-dans" disabled={autres.length === 0}>{M.relationInclus}</option>
            <option value="remplace-par" disabled={autres.length === 0}>{M.relationRemplace}</option>
            <option value="exclu">{M.relationExclu}</option>
          </select>
        </label>
        {s.relation === "inclus-dans" && (
          <label className="studio-economie-large">
            <span>{M.posteCible}</span>
            <select aria-label={M.posteCible} value={s.cibles[0] ?? ""} onChange={(e) => modifier({ ...s, cibles: e.target.value ? [e.target.value] : [] })}>
              <option value="">{M.choix}</option>
              {autres.map((p) => <option key={p.id} value={p.id} translate="no">{p.libelle}</option>)}
            </select>
          </label>
        )}
        {s.relation === "remplace-par" && (
          <fieldset className="studio-economie-large studio-economie-cibles">
            <legend>{M.postesCibles}</legend>
            {autres.map((p) => (
              <label key={p.id}>
                <input type="checkbox" checked={s.cibles.includes(p.id)} onChange={(e) => modifier({
                  ...s, cibles: e.target.checked ? [...s.cibles, p.id] : s.cibles.filter((x) => x !== p.id),
                })} />
                <span translate="no">{p.libelle}</span>
              </label>
            ))}
          </fieldset>
        )}
        {s.relation === "exclu" && (
          <label className="studio-economie-large">
            <span>{M.motifExclusionChamp}</span>
            <input value={s.motifExclusion} onChange={(e) => modifier({ ...s, motifExclusion: e.target.value })} />
          </label>
        )}
      </div>
      <Echeancier s={s} modifier={modifier} />
      {unites ? <p className="studio-economie-message" data-ton="erreur" role="status" id={idUnites} translate="no" data-studio-poste-unites>{unites}</p>
        : motif && <p className="studio-economie-message" data-ton="erreur" role="alert" data-studio-poste-motif>{motif}</p>}
      <div className="studio-economie-actions">
        <button type="button" className="studio-bouton-principal" disabled={unites !== null} aria-describedby={unites ? idUnites : undefined} onClick={valider} data-studio-poste-appliquer>{M.appliquer}</button>
        <button type="button" data-contexte="formulaire" onClick={annuler}>{M.annuler}</button>
      </div>
    </section>
  );
}

const CHIFFRES = TEXTES_CHIFFRES_STUDIO06[LANGUE];
const SEPARATEUR = LANGUE === "fr" ? " : " : ": ";
const cite = (t: string) => (LANGUE === "fr" ? `« ${t} »` : `\u201c${t}\u201d`);

/** Total partiel (ECO-L04c) : postes comptés, valorisés, et ceux qui ne le sont pas, nommés avec leur motif. */
function TotalPartiel({ valorises, comptes, liste }: { valorises: number; comptes: number; liste: { libelle: string; motif: string }[] }) {
  return (
    <>
      <span translate="no">{gabarit(CHIFFRES.totalPartiel, accorder(CHIFFRES.postesValorises, valorises, LANGUE), comptes)}</span>{" "}
      <span>{MP.nonEvalueListe}</span>
      {liste.map((p, i) => (
        <span key={i}>{" "}<span translate="no">{cite(p.libelle)} (</span><span translate="no">{p.motif}</span><span translate="no">){i < liste.length - 1 ? "," : "."}</span></span>
      ))}
    </>
  );
}

/** Justification d'une hypothèse ou source d'une observation, affichée sous la valeur. */
function Provenance({ v }: { v: ValeurEconomique }) {
  if (v.etat === "hypothese") return <small><span>{MP.justification}</span><span translate="no">{SEPARATEUR}{v.justification}</span></small>;
  if (v.etat === "observee") return <small><span>{MP.source}</span><span translate="no">{SEPARATEUR}{v.source.titre ?? v.source.id}</span></small>;
  return <MotifValeur v={v} />;
}

function ValeurDetail({ v }: { v: ValeurEconomique }) {
  return (
    <dd>
      {"valeur" in v ? <strong translate="no">{NOMBRE.format(v.valeur)} {uniteAffichee(v.unite)}</strong> : <strong>{M.nonEvaluee}</strong>}
      <small data-etat={v.etat}>{ETATS_VALEUR[v.etat]}</small>
      <Provenance v={v} />
    </dd>
  );
}

/** Détail de l'origine du montant d'un poste valorisé (ECO-A16), avec la révision du scénario (ECO-A07). */
function OrigineMontant({ p, montant, devise, revision, avant }: {
  p: PosteEconomique; montant: number; devise: string | null; revision: number; avant: PosteEconomique | undefined;
}) {
  const val = p.valorisation;
  const changement = changementPoste(avant, p);
  const note = changement === "prix" ? CHIFFRES.prixModifie : changement === "quantite" ? CHIFFRES.quantiteModifiee : changement === "deux" ? CHIFFRES.deuxModifies : null;
  return (
    <section className="studio-economie-bloc" data-studio-origine={p.id}>
      <h2><span>{MP.detail}</span><span translate="no">{SEPARATEUR}{cite(p.libelle)}</span></h2>
      <dl className="studio-economie-resultat">
        {val.mode === "unitaire" ? (
          <>
            <div data-studio-origine-quantite><dt>{MP.quantite}</dt><ValeurDetail v={val.quantite} /></div>
            <div data-studio-origine-prix><dt>{MP.prix}</dt><ValeurDetail v={val.prixUnitaire} /></div>
          </>
        ) : <div data-studio-origine-forfait><dt>{MP.forfait}</dt><ValeurDetail v={val.montant} /></div>}
        <div data-studio-origine-montant>
          <dt>{MONTANT}</dt>
          <dd>
            <strong translate="no">{NOMBRE.format(montant)} {devise}</strong>
            <small>{val.mode === "unitaire" ? MP.calculUnitaire : MP.calculForfait}</small>
            <small translate="no" data-studio-origine-revision>{CHIFFRES.revisionScenario.replace("{0}", String(revision))}{note ? ` ${note}` : ""}</small>
          </dd>
        </div>
      </dl>
    </section>
  );
}

/**
 * Onglet Analyser, ECO-L03 : scénarios et estimation initiale, enregistrés avec l'étude. La valorisation est
 * celle du contrat ; sans devise déclarée dans Cadrer, aucun montant n'est évalué.
 */
/**
 * Barre des scénarios : un onglet par scénario et « Ajouter un scénario ». Dans la page, au-dessus des sections
 * d'Analyser, qu'elle commande toutes (demande, postes, résultat, flux) ; pliée dans une section, elle serait cachée.
 */
export function BarreScenarios({ scenarios, actif, choisir, ajouter }: {
  scenarios: readonly ScenarioEconomique[]; actif: string | null; choisir: (id: string) => void; ajouter: () => void;
}) {
  const clavier = (e: KeyboardEvent<HTMLDivElement>) => {
    if (actif === null || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
    const i = scenarios.findIndex((s) => s.id === actif) + (e.key === "ArrowRight" ? 1 : scenarios.length - 1);
    const suivant = scenarios[i % scenarios.length]!;
    choisir(suivant.id);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-studio-scenario-onglet="${suivant.id}"]`)?.focus();
  };
  return (
    <div className="studio-economie-barre" data-studio-scenarios-barre>
      {scenarios.length > 0 && (
        <div role="tablist" aria-label={M.scenarios} onKeyDown={clavier}>
          {scenarios.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={s.id === actif} tabIndex={s.id === actif ? 0 : -1}
              onClick={() => choisir(s.id)} data-studio-scenario-onglet={s.id} translate="no">{s.id}</button>
          ))}
        </div>
      )}
      <button type="button" onClick={ajouter} data-studio-scenario-ajouter><IconeAnalyse nom="plus" taille={18} />{M.ajouterScenario}</button>
    </div>
  );
}

export function EstimationEtude({ scenarios, modifier, sources, devise, pas = null, horizon = null, date = null, enregistres = [], actif: actifPage, choisir, mesures }: {
  scenarios: readonly ScenarioEconomique[];
  /** Scénario affiché, tenu par la page avec sa barre ; absent : la section tient le sien et montre la barre. */
  actif?: string | null;
  choisir?: (id: string | null) => void;
  /** ECO-L04c : scénarios de la révision enregistrée, pour nommer ce qui a changé dans un poste. */
  enregistres?: readonly ScenarioEconomique[];
  modifier: (f: (courants: ScenarioEconomique[]) => ScenarioEconomique[]) => void;
  sources: readonly SourceEconomique[];
  devise: string | null;
  /** ECO-L07 : pas et horizon de Cadrer, date de référence affichée ; absents : flux non évalués. */
  pas?: "mois" | "annee" | null;
  horizon?: number | null;
  date?: string | null;
  /** QA-29 : mesures reçues de Studio 05, tenues par la page ; absentes : la section n'existe pas. */
  mesures?: ReturnType<typeof useMesuresRecues>;
}) {
  const indisponibles = useIndisponibles();
  const [interne, setInterne] = useState<string | null>(null);
  const actif = choisir ? actifPage ?? null : interne;
  const setActif = choisir ?? setInterne;
  const [origine, setOrigine] = useState<string | null>(null);
  const scenario = scenarios.find((s) => s.id === actif) ?? scenarios[0] ?? null;
  // Un autre scénario affiché ferme le formulaire de poste ouvert sur le précédent.
  const edition = useFormulaireEtude<{ poste: SaisiePoste; nouveau: boolean }>("poste", scenario?.id ?? "");
  // Le poste déjà ouvert garde ce qui y est saisi.
  const editer = (poste: SaisiePoste, nouveau: boolean) => { if (edition.saisie?.poste.id !== poste.id) edition.ouvrir({ poste, nouveau }); };
  const sectionPostes = useSection("analyser-postes");
  const sectionResultat = useSection("analyser-resultat");
  const TS = TEXTES_SECTIONS_STUDIO06[LANGUE];
  const changer = (f: (s: ScenarioEconomique) => ScenarioEconomique) => {
    if (!scenario) return;
    modifier((c) => c.map((s) => (s.id === scenario.id ? f(s) : s)));
  };
  const ajouterScenario = () => {
    const s = nouveauScenario(scenarios);
    modifier((c) => [...c, s]);
    setActif(s.id);
    edition.fermer();
  };
  if (!scenario) {
    return (
      <section className="studio-economie-bloc studio-economie-pliable" data-studio-estimation data-etat="vide">
        <SectionPliee titre={M.titre} resume={TS.sansScenario} resumeHorsTraduction {...sectionPostes}>
          <p>{M.intro}</p>
          <p>{M.vide}</p>
          {!choisir && <button type="button" onClick={ajouterScenario} data-studio-scenario-ajouter><IconeAnalyse nom="plus" taille={18} />{M.ajouterScenario}</button>}
        </SectionPliee>
      </section>
    );
  }

  // Document minimal de valorisation : seules la devise, les sources et le scénario comptent pour le contrat.
  const document: EtudeEconomique = {
    format: FORMAT_ETUDE_ECONOMIQUE, question: "-", responsable: "-", perimetre: "-", usage: null, rattachement: { type: "autonome" },
    conventions: { devise, dateReference: null, taxes: null, montants: null, definitionSurface: null, pas, horizon },
    // Revue D #881 : une observation dont la source est devenue indisponible n'est plus chiffrée.
    sources: [...sources], scenarios: requalifierScenarios([scenario], indisponibles),
  };
  const v = valoriserScenario(document, scenario.id)!;
  const libelles = new Map(scenario.postes.map((p) => [p.id, p.libelle]));
  const lignes = new Map(v.lignes.map((l) => [l.poste, l]));
  const avertissements = avertissementsAffiches(v, libelles, LANGUE);
  const nonEvalues = devise === null ? [] : postesNonEvalues(v, libelles);
  const partielDe = (c: CategoriePoste) => {
    const ls = v.lignes.filter((l) => l.categorie === c && (l.etat === "valorise" || l.etat === "non-valorise"));
    const liste = nonEvalues.filter((n) => ls.some((l) => l.poste === n.poste));
    return liste.length === 0 ? null : { valorises: ls.filter((l) => l.etat === "valorise").length, comptes: ls.length, liste };
  };
  const lieMetre = postesLiesMetre([scenario]).length > 0;
  const rPostes = resumePostes(scenario.postes.length, nonEvalues.map((n) => n.libelle), devise !== null, lieMetre, LANGUE);
  const rResultat = resumeResultat(v.couverture.valorises, v.couverture.comptes, nonEvalues.map((n) => n.libelle), devise !== null, LANGUE);
  const ouvert = edition.saisie;
  const posteOrigine = scenario.postes.find((p) => p.id === origine);
  const ligneOrigine = posteOrigine ? lignes.get(posteOrigine.id) : undefined;
  return (
    <>
      {mesures && <MesuresRecues recues={mesures.recues} relire={mesures.relire} scenarios={scenarios} scenario={scenario} occupe={edition.saisie?.poste.id ?? null}
        changer={(id, f) => modifier((c) => c.map((s) => (s.id === id ? f(s) : s)))} nombre={NOMBRE.format} etats={ETATS_VALEUR} />}
      <section className="studio-economie-bloc studio-economie-pliable" data-studio-estimation data-etat="scenarios">
        <SectionPliee titre={M.titre} resume={rPostes.texte} ton={rPostes.bloquant ? "erreur" : undefined} resumeHorsTraduction {...sectionPostes}>
        <p>{M.intro}</p>
        {!choisir && <BarreScenarios scenarios={scenarios} actif={scenario.id} choisir={(id) => { setActif(id); edition.fermer(); }} ajouter={ajouterScenario} />}
        <div className="studio-economie-champs">
          <label>
            <span>{M.nomScenario}</span>
            <input value={scenario.nom} onChange={(e) => changer((s) => ({ ...s, nom: e.target.value }))} data-studio-scenario-nom />
          </label>
          <div className="studio-economie-actions">
            <button type="button" onClick={() => { modifier((c) => c.filter((s) => s.id !== scenario.id)); setActif(null); edition.fermer(); }} data-studio-scenario-retirer>
              <IconeAnalyse nom="trash" taille={18} />{M.retirerScenario}
            </button>
          </div>
        </div>
        <p>{M.programme}</p>
        {lieMetre && <p className="studio-economie-message" data-ton="erreur" role="alert" data-studio-metre-refus>{MP.refusMetre}</p>}
        <p className="studio-economie-motif" data-studio-aide-quantite>{MP.aideQuantite}</p>
        {scenario.postes.length === 0 ? <p>{M.aucunPosteScenario}</p> : (
          <div className="studio-economie-defile" tabIndex={0} role="region" aria-label={M.titre}>
            <table className="studio-economie-table">
              <thead>
                <tr>
                  <th scope="col">{M.colPoste}</th><th scope="col">{M.colCategorie}</th><th scope="col">{M.colQuantite}</th>
                  <th scope="col">{M.colPrix}</th><th scope="col">{MONTANT}</th><th scope="col">{MP.colOrigine}</th><th scope="col">{M.colCouverture}</th><td />
                </tr>
              </thead>
              <tbody>
                {scenario.postes.map((p) => {
                  const ligne = lignes.get(p.id);
                  const a = ligne ? ligneAffichee(ligne, p.couverture.relation) : null;
                  const val = p.valorisation;
                  return (
                    <tr key={p.id} data-studio-poste={p.id} data-etat={a?.etat}>
                      <td><Etiquette texte={M.colPoste} /><strong translate="no">{p.libelle}</strong></td>
                      <td><Etiquette texte={M.colCategorie} />{CATEGORIES[p.categorie]}</td>
                      <td><Etiquette texte={M.colQuantite} />{val.mode === "unitaire" ? <><Valeur v={val.quantite} />{p.mesure && <LienMesure p={p} />}</> : <>{M.forfait}<br /><Valeur v={val.montant} /></>}</td>
                      <td><Etiquette texte={M.colPrix} />{val.mode === "unitaire" ? <Valeur v={val.prixUnitaire} /> : null}</td>
                      <td data-studio-poste-montant>
                        <Etiquette texte={MONTANT} />
                        {a?.etat === "valorise" ? <strong translate="no">{NOMBRE.format(a.montant)} {devise}</strong>
                          : a?.etat === "non-evalue" ? <strong>{M.nonEvaluee}</strong>
                          : <span className="studio-economie-motif" translate="no" data-studio-poste-hors-total>{a?.etat === "hors-total" ? a.texte : ""}</span>}
                      </td>
                      <td data-studio-poste-origine>
                        <Etiquette texte={MP.colOrigine} />
                        {a?.etat === "valorise" ? (
                          <button type="button" className="studio-economie-lien" aria-expanded={origine === p.id}
                            onClick={() => setOrigine(origine === p.id ? null : p.id)} data-studio-poste-origine-detail={p.id}>{origineAffichee(p, a)}</button>
                        ) : <span className="studio-economie-motif" translate={a?.etat === "non-evalue" ? "no" : undefined}>{origineAffichee(p, a)}</span>}
                      </td>
                      <td><Etiquette texte={M.colCouverture} /><span translate="no" data-studio-poste-couverture>{couvertureAffichee(p, libelles)}</span></td>
                      <td>
                        <div className="studio-economie-actions">
                          <button type="button" onClick={() => editer(saisieDePoste(p), false)} data-studio-poste-modifier={p.id}>
                            <IconeAnalyse nom="pencil" taille={18} />{M.modifier}
                          </button>
                          <button type="button" onClick={() => { changer((s) => sansPoste(s, p.id)); edition.fermer(); }} data-studio-poste-retirer={p.id}>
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
        <button type="button" onClick={() => editer(nouveauPoste(identifiantLibre(scenario.postes.map((p) => p.id), "p")), true)} data-studio-poste-ajouter>
          <IconeAnalyse nom="plus" taille={18} />{M.ajouterPoste}
        </button>
        </SectionPliee>
      </section>
      {posteOrigine && ligneOrigine?.etat === "valorise" && (
        <OrigineMontant p={posteOrigine} montant={ligneOrigine.montant} devise={devise} revision={scenario.revision}
          avant={enregistres.find((s) => s.id === scenario.id)?.postes.find((q) => q.id === posteOrigine.id)} />
      )}
      {ouvert && (
        <FormulairePoste key={`${scenario.id}-${ouvert.poste.id}`} s={ouvert.poste} modifier={(poste) => edition.modifier({ ...ouvert, poste })}
          commence={edition.commence} nouveau={ouvert.nouveau} sources={sources} autres={scenario.postes.filter((p) => p.id !== ouvert.poste.id)}
          appliquer={(p) => { changer((s) => avecPoste(s, p)); edition.fermer(); }} annuler={edition.fermer} />
      )}
      <section className="studio-economie-bloc studio-economie-pliable" data-studio-estimation-resultat>
        <SectionPliee titre={<span translate="no">{CHIFFRES.titreResultat.replace("{0}", () => scenario.nom)}</span>} resume={rResultat.texte} resumeHorsTraduction {...sectionResultat}>
        {devise === null && <p className="studio-economie-message" data-ton="erreur" role="alert">{M.deviseAbsente}</p>}
        {nonEvalues.length > 0 && (
          <p className="studio-economie-message" data-ton="erreur" role="status" data-studio-total-partiel>
            <TotalPartiel valorises={v.couverture.valorises} comptes={v.couverture.comptes} liste={nonEvalues} />
          </p>
        )}
        <dl className="studio-economie-resultat">
          {CATEGORIES_POSTE.filter((c) => c !== "ajustement" || scenario.postes.some((p) => p.categorie === c)).map((c) => (
            <div key={c} data-studio-total={c}>
              <dt>{CATEGORIES[c]}</dt>
              <dd>
                {v.totaux[c] === null || devise === null ? <strong>{M.nonEvaluee}</strong> : <strong translate="no">{NOMBRE.format(v.totaux[c])} {devise}</strong>}
                <small>{devise === null ? M.motifDeviseNonDeclaree : v.totaux[c] === null ? M.aucunPoste : (() => { const t = partielDe(c); return t ? <TotalPartiel {...t} /> : null; })()}</small>
              </dd>
            </div>
          ))}
          <div data-studio-couverture>
            <dt>{M.couverture}</dt>
            <dd>
              <strong translate="no">{v.couverture.valorises} / {v.couverture.comptes}</strong>
              <small translate="no">{gabarit(CHIFFRES.couverture, accorder(CHIFFRES.postesValorises, v.couverture.valorises, LANGUE), accorder(CHIFFRES.postesRetenus, v.couverture.comptes, LANGUE))}</small>
            </dd>
          </div>
        </dl>
        {avertissements.length > 0 && (
          <ul className="studio-economie-avertissements" data-studio-estimation-avertissements>
            {avertissements.map((a) => <li key={a} translate="no">{a}</li>)}
          </ul>
        )}
        </SectionPliee>
      </section>
      <FluxEtude key={scenario.id} document={document} scenario={scenario} changer={changer} date={date} />
    </>
  );
}
