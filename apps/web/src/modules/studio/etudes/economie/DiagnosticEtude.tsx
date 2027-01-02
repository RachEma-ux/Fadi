import { useState, type ReactNode } from "react";
import {
  evaluerAgregation, METHODES_AGREGATION, NATURES_INDICATEUR, ROLES_TERRITOIRE, type DiagnosticTerritorial, type MethodeAgregation,
  type NatureIndicateur, type RoleTerritoire, type SourceEconomique, type ValeurEconomique,
} from "@parcours/domain-model";
import { LANGUE, LOCALE } from "../../../../lib/i18n";
import { SectionPliee } from "../../analyse-sites/SectionPliee";
import { compter, resumeDiagnostic } from "./resumes-sections";
import { useRefus, useSection } from "./sections-etude";
import { uniteAffichee } from "@parcours/domain-model";
import { useBrouillon } from "./brouillons";
import { useFormulaireEtude } from "./etude-quittee";
import { IconeAnalyse } from "../IconeAnalyse";
import {
  agregationDeSaisie, agregationVide, indicateurDeSaisie, indicateurVide, METHODES, motifAgregation, NATURES, ROLES, sansElement,
  territoireDeSaisie, territoireVide, type SaisieAgregation, type SaisieIndicateur, type SaisieTerritoire,
} from "./diagnostic";
import { dateAffichee } from "./cadre-etude";
import { gabarit } from "./gabarit";
import { saisieGeoData, type SaisieGeoData } from "./indicateurs-geodata";
import { LectureGeoData } from "./LectureGeoData";
import { ChampValeur, Etiquette, ETATS_VALEUR, MotifValeur } from "./EstimationEtude";
import { MESSAGES_ESTIMATION as ME } from "./messages";
import { MESSAGES_DIAGNOSTIC as M, MESSAGES_GEODATA as MG, TEXTES_GEODATA_STUDIO06, TEXTES_SECTIONS_STUDIO06 } from "./messages";
import { requalifierDiagnostic, sourceIndisponible, useIndisponibles } from "./requalification";

const NOMBRE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 4 });

/** Statut d'une valeur déclarée : observée (avec le titre de sa source), hypothèse, ou autre état du contrat avec son motif. */
export function StatutValeur({ v, sources }: { v: ValeurEconomique; sources: readonly SourceEconomique[] }) {
  const indisponible = sourceIndisponible(v, useIndisponibles());
  if (indisponible !== null) return <><span data-studio-source-indisponible>{ME.sourceIndisponible}</span><br /><small>{indisponible}</small></>;
  if (v.etat === "observee") {
    const titre = sources.find((s) => s.id === v.source.id)?.titre ?? v.source.id;
    return <><span>{M.observee}</span><span translate="no">{` (${titre})`}</span></>;
  }
  // Revue D #881 : chaque état du contrat garde son nom, avec son motif ou sa méthode.
  if (v.etat === "hypothese") return <>{M.hypothese}</>;
  return <>{ETATS_VALEUR[v.etat]}<br /><MotifValeur v={v} /></>;
}

/** Valeur déclarée hors traduction (nombre et unité), ou « Non évaluée ». */
export function ValeurDeclaree({ v }: { v: ValeurEconomique }) {
  return "valeur" in v ? <span translate="no">{NOMBRE.format(v.valeur)} {uniteAffichee(v.unite)}</span> : <>{M.nonEvaluee}</>;
}

function Tableau({ colonnes, lignes, etiquette }: { colonnes: ReactNode[]; lignes: ReactNode[][]; etiquette: string }) {
  return (
    <div className="studio-economie-defile" tabIndex={0} role="region" aria-label={etiquette}>
      <table className="studio-economie-table">
        <thead><tr>{colonnes.map((c, i) => <th key={i} scope="col">{c}</th>)}<td /></tr></thead>
        <tbody>
          {lignes.map((l, i) => (
            <tr key={i}>{l.slice(0, -1).map((v, j) => <td key={j}><Etiquette texte={colonnes[j]} />{v}</td>)}<td>{l[l.length - 1]}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Retirer({ action, cible }: { action: () => void; cible: string }) {
  return (
    <div className="studio-economie-actions">
      <button type="button" onClick={action} data-studio-diagnostic-retirer={cible}><IconeAnalyse nom="trash" taille={18} />{M.retirer}</button>
    </div>
  );
}

function Formulaire({ titre, motif, appliquer, annuler, children, cible }: {
  titre: string; motif: string | null; appliquer: () => void; annuler: () => void; children: ReactNode; cible: string;
}) {
  return (
    <fieldset className="studio-economie-valeur studio-economie-large" data-studio-diagnostic-formulaire={cible}>
      <legend>{titre}</legend>
      <div className="studio-economie-champs">{children}</div>
      {motif && <p className="studio-economie-message" data-ton="erreur" role="alert">{motif}</p>}
      <div className="studio-economie-actions">
        <button type="button" className="studio-bouton-principal" onClick={appliquer} data-studio-diagnostic-appliquer={cible}>
          {M.ajouter}
        </button>
        <button type="button" onClick={annuler}>{M.annuler}</button>
      </div>
    </fieldset>
  );
}

type Edition = { type: "territoire"; s: SaisieTerritoire } | { type: "indicateur"; s: SaisieIndicateur } | { type: "agregation"; s: SaisieAgregation }
  | { type: "geodata"; s: SaisieGeoData };

/**
 * Onglet Données, ECO-L05 : territoires, indicateurs et agrégations déclarés. Les agrégations sont évaluées par le
 * contrat ; une agrégation refusée reste affichée « Non évaluée » avec son motif (ECO-A10, ECO-A11).
 */
export function DiagnosticEtude({ diagnostic, modifier, sources, bloquant = false }: {
  diagnostic: DiagnosticTerritorial;
  /** L'enregistrement vient d'être refusé pour un diagnostic incohérent. */
  bloquant?: boolean;
  modifier: (f: (d: DiagnosticTerritorial) => DiagnosticTerritorial) => void;
  sources: readonly SourceEconomique[];
}) {
  const formulaire = useFormulaireEtude<Edition>("diagnostic", "etude");
  const { saisie: edition, modifier: setEdition } = formulaire;
  const [motif, setMotif] = useState<string | null>(null);
  useBrouillon(formulaire.commence, "donnees", `donnees-${edition?.type === "geodata" ? "indicateur" : edition?.type ?? "territoire"}s`, "[data-studio-diagnostic-formulaire]");
  const d = diagnostic;
  const sectionDiagnostic = useSection("donnees-diagnostic");
  const sectionTerritoires = useSection("donnees-territoires");
  const sectionIndicateurs = useSection("donnees-indicateurs");
  const sectionAgregations = useSection("donnees-agregations");
  const refuse = useRefus("donnees-diagnostic");
  const rDiagnostic = resumeDiagnostic(d, bloquant || refuse, LANGUE);
  const TS = TEXTES_SECTIONS_STUDIO06[LANGUE];
  // Revue D #881 : agrégations évaluées sans les observations dont la source est devenue indisponible.
  const analyse = requalifierDiagnostic(d, useIndisponibles());
  const nomTerritoire = new Map(d.territoires.map((t) => [t.id, t.nom]));
  const terr = (id: string) => <span translate="no">{nomTerritoire.get(id) ?? id}</span>;
  const nomIndicateur = (id: string) => {
    const i = d.indicateurs.find((x) => x.id === id);
    return i ? `${i.definition}, ${nomTerritoire.get(i.territoire) ?? i.territoire}, ${i.periode}` : id;
  };
  const ouvrir = (e: Edition) => { formulaire.ouvrir(e); setMotif(null); };
  const fermer = () => { formulaire.fermer(); setMotif(null); };
  const retirer = (type: "territoire" | "indicateur" | "agregation", id: string, nom: string) => {
    const r = sansElement(d, type, id, nom);
    if (!r.ok) { setMotif(r.motif); return; }
    setMotif(null);
    modifier(() => r.valeur);
  };
  const appliquer = () => {
    if (!edition) return;
    if (edition.type === "territoire") {
      const r = territoireDeSaisie(edition.s, d);
      if (!r.ok) { setMotif(r.motif); return; }
      modifier((c) => ({ ...c, territoires: [...c.territoires, r.valeur] }));
    } else if (edition.type === "indicateur") {
      const r = indicateurDeSaisie(edition.s, d, sources);
      if (!r.ok) { setMotif(r.motif); return; }
      modifier((c) => ({ ...c, indicateurs: [...c.indicateurs, r.valeur] }));
    } else if (edition.type === "agregation") {
      const r = agregationDeSaisie(edition.s, d);
      if (!r.ok) { setMotif(r.motif); return; }
      modifier((c) => ({ ...c, agregations: [...c.agregations, r.valeur] }));
    }
    fermer();
  };

  return (
    <section className="studio-economie-bloc studio-economie-pliable" data-studio-diagnostic>
      <SectionPliee titre={M.titre} resume={rDiagnostic.texte} ton={rDiagnostic.bloquant ? "erreur" : undefined} resumeHorsTraduction {...sectionDiagnostic}>
      <p>{M.intro}</p>
      {motif && !edition && <p className="studio-economie-message" data-ton="erreur" role="alert" data-studio-diagnostic-motif>{motif}</p>}

      <div className="studio-economie-sous-section">
      <SectionPliee titre={M.territoires} resume={compter(TS.territoires, d.territoires.length)} resumeHorsTraduction {...sectionTerritoires}>
      {d.territoires.length === 0 ? <p>{M.aucunTerritoire}</p> : (
        <Tableau etiquette={M.territoires} colonnes={[M.territoire, M.role, M.decoupage, M.inclusDans]} lignes={d.territoires.map((t) => [
          <strong translate="no" data-studio-territoire={t.id}>{t.nom}</strong>, ROLES[t.role], <span translate="no">{t.decoupage}</span>,
          t.inclusDans ? terr(t.inclusDans) : M.sansObjet, <Retirer cible={t.id} action={() => retirer("territoire", t.id, t.nom)} />,
        ])} />
      )}
      {edition?.type === "territoire" ? (
        <Formulaire cible="territoire" titre={M.ajouterTerritoire} motif={motif} appliquer={appliquer} annuler={fermer}>
          <label><span>{M.nom}</span><input value={edition.s.nom} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, nom: e.target.value } })} data-studio-territoire-nom /></label>
          <label><span>{M.role}</span>
            <select aria-label={M.role} value={edition.s.role} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, role: e.target.value as RoleTerritoire } })} data-studio-territoire-role>
              {ROLES_TERRITOIRE.map((r) => <option key={r} value={r}>{ROLES[r]}</option>)}
            </select>
          </label>
          <label><span>{M.decoupage}</span><input value={edition.s.decoupage} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, decoupage: e.target.value } })} data-studio-territoire-decoupage /></label>
          <label><span>{M.inclusDans}</span>
            <select aria-label={M.inclusDans} value={edition.s.inclusDans} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, inclusDans: e.target.value } })}>
              <option value="">{M.aucunTerritoireParent}</option>
              {d.territoires.map((t) => <option key={t.id} value={t.id} translate="no">{t.nom}</option>)}
            </select>
          </label>
        </Formulaire>
      ) : (
        <div className="studio-economie-actions">
          <button type="button" onClick={() => ouvrir({ type: "territoire", s: territoireVide() })} data-studio-territoire-ajouter><IconeAnalyse nom="plus" taille={18} />{M.ajouterTerritoire}</button>
        </div>
      )}

      </SectionPliee>
      </div>

      <div className="studio-economie-sous-section">
      <SectionPliee titre={M.indicateurs} resume={compter(TS.indicateurs, d.indicateurs.length)} resumeHorsTraduction {...sectionIndicateurs}>
      {d.indicateurs.length === 0 ? <p>{M.aucunIndicateur}</p> : (
        <Tableau etiquette={M.indicateurs} colonnes={[M.indicateur, M.territoire, M.periode, M.nature, M.valeur, M.statut, M.denominateur]}
          lignes={d.indicateurs.map((i) => [
            <strong translate="no" data-studio-indicateur={i.id}>{i.definition}</strong>, terr(i.territoire), <span translate="no">{i.periode}</span>,
            NATURES[i.nature], <ValeurDeclaree v={i.valeur} />, <><StatutValeur v={i.valeur} sources={sources} />
              {i.geodata && <><br /><small translate="no" data-studio-indicateur-geodata>{gabarit(TEXTES_GEODATA_STUDIO06[LANGUE].repris, dateAffichee(i.geodata.lu, LANGUE))}</small></>}</>,
            i.denominateur ? <span translate="no">{nomIndicateur(i.denominateur)}</span> : M.sansObjet,
            <Retirer cible={i.id} action={() => retirer("indicateur", i.id, i.definition)} />,
          ])} />
      )}
      {edition?.type === "indicateur" ? (
        <Formulaire cible="indicateur" titre={M.ajouterIndicateur} motif={motif} appliquer={appliquer} annuler={fermer}>
          <label><span>{M.definition}</span><input value={edition.s.definition} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, definition: e.target.value } })} data-studio-indicateur-definition /></label>
          <label><span>{M.territoire}</span>
            <select aria-label={M.territoire} value={edition.s.territoire} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, territoire: e.target.value, denominateur: "" } })} data-studio-indicateur-territoire>
              <option value="">{M.territoire}</option>
              {d.territoires.map((t) => <option key={t.id} value={t.id} translate="no">{t.nom}</option>)}
            </select>
          </label>
          <label><span>{M.periode}</span><input value={edition.s.periode} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, periode: e.target.value } })} data-studio-indicateur-periode /></label>
          <label><span>{M.nature}</span>
            <select aria-label={M.nature} value={edition.s.nature} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, nature: e.target.value as NatureIndicateur } })} data-studio-indicateur-nature>
              {NATURES_INDICATEUR.map((n) => <option key={n} value={n}>{NATURES[n]}</option>)}
            </select>
          </label>
          {edition.s.nature !== "effectif" && (
            <label><span>{M.denominateur}</span>
              <select aria-label={M.denominateur} value={edition.s.denominateur} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, denominateur: e.target.value } })} data-studio-indicateur-denominateur>
                <option value="">{M.aucunDenominateur}</option>
                {d.indicateurs.filter((i) => i.nature === "effectif" && i.territoire === edition.s.territoire)
                  .map((i) => <option key={i.id} value={i.id} translate="no">{nomIndicateur(i.id)}</option>)}
              </select>
            </label>
          )}
          <div className="studio-economie-large">
            <ChampValeur titre={M.valeur} valeur={edition.s.valeur} sources={sources}
              modifier={(v) => setEdition({ ...edition, s: { ...edition.s, valeur: v } })} />
          </div>
        </Formulaire>
      ) : edition?.type === "geodata" ? (
        <LectureGeoData diagnostic={d} sources={sources} saisie={edition.s} modifier={(s) => setEdition({ type: "geodata", s })}
          appliquer={(f) => { modifier(f); fermer(); }} annuler={fermer} />
      ) : (
        <>
          <div className="studio-economie-actions">
            <button type="button" disabled={d.territoires.length === 0} onClick={() => ouvrir({ type: "indicateur", s: indicateurVide() })} data-studio-indicateur-ajouter>
              <IconeAnalyse nom="plus" taille={18} />{M.ajouterIndicateur}
            </button>
            <button type="button" disabled={sources.length === 0} onClick={() => ouvrir({ type: "geodata", s: saisieGeoData(sources) })} data-studio-indicateur-geodata-lire>
              <IconeAnalyse nom="database" taille={18} />{MG.titre}
            </button>
          </div>
          {sources.length === 0 && <p className="studio-economie-aide">{MG.sansSource}</p>}
        </>
      )}

      </SectionPliee>
      </div>

      <div className="studio-economie-sous-section">
      <SectionPliee titre={M.agregations} resume={compter(TS.agregations, d.agregations.length)} resumeHorsTraduction {...sectionAgregations}>
      {d.agregations.length === 0 ? <p>{M.aucuneAgregation}</p> : (
        <>
          {d.agregations.map((a) => {
            const r = evaluerAgregation(analyse, a);
            return r.ok ? null : <p key={a.id} className="studio-economie-message" data-ton="erreur" role="alert">{motifAgregation(r)}</p>;
          })}
          <dl className="studio-economie-resultat">
            {d.agregations.map((a) => {
              const r = evaluerAgregation(analyse, a);
              return (
                <div key={a.id} data-studio-agregation={a.id} data-etat={r.ok ? "evaluee" : "refusee"}>
                  <dt><span translate="no">{a.nom}</span><br /><span>{METHODES[a.methode]}</span></dt>
                  <dd>
                    {r.ok ? <strong translate="no" data-studio-agregation-valeur>{NOMBRE.format(r.valeur)} {uniteAffichee(r.unite)}</strong> : <strong>{M.nonEvaluee}</strong>}
                    {r.ok && r.transformation && <span className="studio-economie-etat" data-studio-agregation-transformee>{M.avecTransformation}</span>}
                    <small>{r.ok ? (r.transformation ? M.calculeeTransformee : M.calculee) : motifAgregation(r)}</small>
                    <Retirer cible={a.id} action={() => retirer("agregation", a.id, a.nom)} />
                  </dd>
                </div>
              );
            })}
          </dl>
        </>
      )}
      {edition?.type === "agregation" ? (
        <Formulaire cible="agregation" titre={M.ajouterAgregation} motif={motif} appliquer={appliquer} annuler={fermer}>
          <label><span>{M.nomAgregation}</span><input value={edition.s.nom} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, nom: e.target.value } })} data-studio-agregation-nom /></label>
          <label><span>{M.methode}</span>
            <select aria-label={M.methode} value={edition.s.methode} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, methode: e.target.value as MethodeAgregation } })} data-studio-agregation-methode>
              {METHODES_AGREGATION.map((m) => <option key={m} value={m}>{METHODES[m]}</option>)}
            </select>
          </label>
          {edition.s.methode === "somme" && <p className="studio-economie-aide studio-economie-large" data-studio-agregation-aide>{M.aideSomme}</p>}
          <fieldset className="studio-economie-large studio-economie-cibles">
            <legend>{M.indicateursAgreges}</legend>
            {d.indicateurs.map((i) => (
              <label key={i.id}>
                <input type="checkbox" checked={edition.s.indicateurs.includes(i.id)} data-studio-agregation-indicateur={i.id}
                  onChange={(e) => setEdition({ ...edition, s: { ...edition.s, indicateurs: e.target.checked ? [...edition.s.indicateurs, i.id] : edition.s.indicateurs.filter((x) => x !== i.id) } })} />
                <span translate="no">{nomIndicateur(i.id)}</span>
              </label>
            ))}
          </fieldset>
          <label><span>{M.transformationEnonce}</span><input value={edition.s.enonce} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, enonce: e.target.value } })} data-studio-agregation-transformation /></label>
          <label><span>{M.transformationJustification}</span><input value={edition.s.justification} onChange={(e) => setEdition({ ...edition, s: { ...edition.s, justification: e.target.value } })} /></label>
        </Formulaire>
      ) : (
        <div className="studio-economie-actions">
          <button type="button" disabled={d.indicateurs.length < 2} onClick={() => ouvrir({ type: "agregation", s: agregationVide() })} data-studio-agregation-ajouter>
            <IconeAnalyse nom="plus" taille={18} />{M.ajouterAgregation}
          </button>
        </div>
      )}
      </SectionPliee>
      </div>
      </SectionPliee>
    </section>
  );
}
