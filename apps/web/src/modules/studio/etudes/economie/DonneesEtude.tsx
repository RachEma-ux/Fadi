import { useEffect, useRef, useState } from "react";
import { cheminOnglet } from "@parcours/geodata-model";
import { evaluerDemande, type DiagnosticTerritorial } from "@parcours/domain-model";
import { apiRequest } from "../../../../lib/api";
import { IconeAnalyse } from "../IconeAnalyse";
import { API_ETUDES_ECONOMIQUES } from "./CadrerEtude";
import { rubriquesDiagnostic } from "./diagnostic";
import { DiagnosticEtude } from "./DiagnosticEtude";
import {
  droitsAffiches, lireDonneesRetenues, motifSource, noteRetenue, sourceDeDonnee, sourcesDuDocument, type DonneeRetenueVue, type SourceVue,
} from "./donnees-etude";
import { reprendrePopulation } from "./population";
import { PopulationEtude } from "./PopulationEtude";
import { MESSAGES_DIAGNOSTIC as MG, MESSAGES_DONNEES as M } from "./messages";
import { LANGUE } from "../../../../lib/i18n";
import { SectionPliee } from "../../analyse-sites/SectionPliee";
import { resumeRetenues, resumeRubriques, resumeSources } from "./resumes-sections";
import { useRefus, useSection } from "./sections-etude";

type Retenues = { etat: "chargement" } | { etat: "erreur" } | { etat: "prete"; donnees: DonneeRetenueVue[] };

/** Rubriques de l'étude : Démographie et Demande suivent le diagnostic déclaré (ECO-L05), rien d'autre n'est lu. */
export function rubriquesEtude(d: DiagnosticTerritorial): { libelle: string; declaree: string | null; motif: string }[] {
  const evaluees = d.demandes.filter((x) => evaluerDemande(d, x).resultat !== null).length;
  const r = rubriquesDiagnostic(d, evaluees);
  return [
    { libelle: M.demographie, declaree: r.demographie, motif: MG.rubriqueSansIndicateur },
    { libelle: M.demande, declaree: r.demande, motif: MG.rubriqueDemandeNonEvaluee },
    { libelle: M.marche, declaree: null, motif: M.methodeNonLivree },
    { libelle: M.programmation, declaree: null, motif: M.programmeNonRattache },
  ];
}

/** Liste des rubriques : « Déclarée » avec son décompte, ou « Non évaluée » avec son motif. */
export function ListeRubriques({ diagnostic }: { diagnostic: DiagnosticTerritorial }) {
  return (
    <dl className="studio-economie-rubriques">
      {rubriquesEtude(diagnostic).map((r) => (
        <div key={r.libelle} data-studio-rubrique={r.declaree ? "declaree" : "non-evaluee"}>
          <dt>{r.libelle}</dt>
          <dd><strong>{r.declaree ? MG.rubriqueDeclaree : M.nonEvaluee}</strong><small>{r.declaree ?? r.motif}</small></dd>
        </div>
      ))}
    </dl>
  );
}

/** Deux lignes de données de la base (non traduites) ; une valeur absente reste « Non renseigné ». */
function Lignes({ haut, bas, fort = false }: { haut: string | null; bas: string | null; fort?: boolean }) {
  const valeur = (v: string | null) => (v === null ? <span>{M.nonRenseigne}</span> : <span translate="no">{v}</span>);
  return <>{fort ? <strong>{valeur(haut)}</strong> : valeur(haut)}<br />{valeur(bas)}</>;
}

/** Délai pendant lequel un nouvel appui sur « Retirer » est ignoré : la ligne suivante remonte sous le doigt. */
export const DELAI_RETRAIT_MS = 600;

/** Vrai si un appui sur « Retirer » arrive trop tôt après le précédent pour être un second retrait voulu. */
export function retraitTropProche(precedent: number | null, maintenant: number): boolean {
  return precedent !== null && maintenant - precedent < DELAI_RETRAIT_MS;
}

/**
 * Table des sources : onglet Données (avec Retirer) et, sans `retirer`, détail d'une publication (ECO-A17),
 * dont les sources sont figées et les droits relus à l'ouverture.
 */
export function TableSources({ sources, retirer, occupe = false, titre = M.sources, colDroits = M.colDroits }: {
  sources: readonly SourceVue[];
  retirer?: (id: string) => void;
  occupe?: boolean;
  titre?: string;
  colDroits?: string;
}) {
  // Un double appui ne retire qu'une source : le second appui tombe sur la ligne qui a pris la place de la première.
  const dernierRetrait = useRef<number | null>(null);
  const retirerUne = (id: string, maintenant: number) => {
    if (retraitTropProche(dernierRetrait.current, maintenant)) return;
    dernierRetrait.current = maintenant;
    retirer?.(id);
  };
  return (
    <div className="studio-economie-defile" tabIndex={0} role="region" aria-label={titre}>
      <table className="studio-economie-table">
        <thead>
          <tr><th scope="col">{M.colSource}</th><th scope="col">{M.colVersion}</th><th scope="col">{M.colLicence}</th><th scope="col">{colDroits}</th>{retirer && <td />}</tr>
        </thead>
        <tbody>
          {sources.map((s) => (
            <tr key={s.id} data-studio-etude-source={s.id} data-disponible={s.disponible ? "oui" : "non"}>
              <td><span className="studio-economie-etiquette" aria-hidden="true">{M.colSource}</span><Lignes haut={s.titre} bas={s.fournisseur} fort /></td>
              <td><span className="studio-economie-etiquette" aria-hidden="true">{M.colVersion}</span><Lignes haut={s.version} bas={s.periode} /></td>
              <td><span className="studio-economie-etiquette" aria-hidden="true">{M.colLicence}</span><Lignes haut={s.licence} bas={s.attribution} /></td>
              <td><span className="studio-economie-etiquette" aria-hidden="true">{colDroits}</span>
                <ul className="studio-economie-droits">
                  {droitsAffiches(s.droits).map((d) => (
                    <li key={d.usage}><span className="studio-economie-pastille" data-etat={d.etat}>{d.libelle}</span></li>
                  ))}
                </ul>
              </td>
              {retirer && (
                <td>
                  <button type="button" disabled={occupe} onClick={(e) => retirerUne(s.id, e.timeStamp)} data-studio-source-retirer={s.id}>
                    <IconeAnalyse nom="trash" taille={18} />{M.retirer}
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Onglet Données (ECO-L02) : sources de l'étude, rubriques non évaluées et données retenues dans GeoData.
 * Les données retenues sont lues une fois à l'ouverture de l'onglet ; aucune n'est retenue ni publiée ici.
 */
export function DonneesEtude({ version, sources, modifier, actif, diagnostic, modifierDiagnostic }: {
  sources: readonly SourceVue[];
  modifier: (f: (courantes: SourceVue[]) => SourceVue[]) => void;
  /** ECO-L05 : diagnostic territorial déclaré dans l'étude. */
  diagnostic: DiagnosticTerritorial;
  modifierDiagnostic: (f: (d: DiagnosticTerritorial) => DiagnosticTerritorial) => void;
  actif: boolean;
  /** Change avec l'étude affichée : un formulaire du diagnostic commencé dans l'étude quittée ne reste pas dans la suivante. */
  version?: string;
}) {
  const [retenues, setRetenues] = useState<Retenues>({ etat: "chargement" });
  // Lues à la première ouverture de l'onglet ; une lecture abandonnée (onglet quitté) reprend au retour.
  useEffect(() => {
    if (!actif || retenues.etat !== "chargement") return;
    const c = new AbortController();
    void (async () => {
      try {
        const r = await apiRequest<unknown>(`${API_ETUDES_ECONOMIQUES}/donnees-retenues`, { cache: "no-store", signal: c.signal });
        if (!c.signal.aborted) setRetenues({ etat: "prete", donnees: lireDonneesRetenues(r) });
      } catch {
        if (!c.signal.aborted) setRetenues({ etat: "erreur" });
      }
    })();
    return () => c.abort();
  }, [actif, retenues.etat]);

  const indisponibles = sources.filter((s) => !s.disponible);
  const sectionSources = useSection("donnees-sources");
  const sectionRubriques = useSection("donnees-rubriques");
  const sectionRetenues = useSection("donnees-retenues");
  // Enregistrement refusé pour une source (retirée de l'étude ou devenue indisponible) : « Bloquant » jusqu'à l'avis suivant.
  const rSources = resumeSources(sources, LANGUE, useRefus("donnees-sources"));
  const utilisees = new Set(sources.map((s) => s.id));
  return (
    <div className="studio-economie-grille" data-studio-economie-donnees>
      <div>
        <section className="studio-economie-bloc studio-economie-pliable" data-studio-etude-sources>
          <SectionPliee titre={M.sources} resume={rSources.texte} ton={rSources.bloquant ? "erreur" : undefined} resumeHorsTraduction {...sectionSources}>
          {indisponibles.map((s) => (
            <p key={s.id} className="studio-economie-message" data-ton="erreur" role="alert" data-studio-source-indisponible={s.id}>
              {M.indisponible.replace("{0}", () => motifSource(s))}
            </p>
          ))}
          {sources.length === 0 ? <p>{M.aucune}</p>
            : <TableSources sources={sources} retirer={(id) => modifier((c) => c.filter((s) => s.id !== id))} />}
          </SectionPliee>
        </section>
        <section className="studio-economie-bloc studio-economie-pliable" data-studio-etude-rubriques>
          <SectionPliee titre={M.rubriques} resume={resumeRubriques(rubriquesEtude(diagnostic), LANGUE).texte} resumeHorsTraduction {...sectionRubriques}>
            <p>{M.rubriquesInfo}</p>
            <ListeRubriques diagnostic={diagnostic} />
          </SectionPliee>
        </section>
        <DiagnosticEtude key={version} diagnostic={diagnostic} modifier={modifierDiagnostic} sources={sourcesDuDocument(sources)} />
      </div>
      <aside className="studio-economie-colonne">
        <section className="studio-economie-bloc studio-economie-pliable" data-studio-donnees-retenues>
          <SectionPliee titre={M.retenues} resumeHorsTraduction {...sectionRetenues}
            resume={resumeRetenues(retenues.etat, retenues.etat === "prete" ? retenues.donnees.length : 0,
              retenues.etat === "prete" ? retenues.donnees.filter((d) => { const x = sourceDeDonnee(d); return x !== null && utilisees.has(x.id); }).length : 0, LANGUE).texte}>
          <p>{M.retenuesInfo}</p>
          {retenues.etat === "chargement" ? <p>{M.retenuesChargement}</p>
            : retenues.etat === "erreur" ? <p role="alert">{M.retenuesErreur}</p>
            : retenues.donnees.length === 0 ? <p>{M.retenuesAucune}</p>
            : (
              <ul className="studio-economie-retenues">
                {retenues.donnees.map((d) => {
                  const source = sourceDeDonnee(d);
                  const deja = source !== null && utilisees.has(source.id);
                  const note = noteRetenue(d);
                  return (
                    <li key={d.cle} data-studio-donnee-retenue={d.etat}>
                      <div>
                        <strong translate="no">{d.titre ?? d.cle}</strong>
                        <small translate="no">{[d.fournisseur, d.version, d.periode].filter((v) => v !== null).join(", ")}</small>
                        {note && <small>{note}</small>}
                      </div>
                      <button type="button" disabled={source === null || deja}
                        onClick={() => source && modifier((c) => (c.some((s) => s.id === source.id) ? c : [...c, source]))}
                        data-studio-donnee-utiliser={d.cle}>
                        <IconeAnalyse nom="plus" taille={18} />{deja ? M.dejaUtilisee : M.utiliser}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          <a className="studio-economie-lien" href={cheminOnglet("source")} data-studio-lien-geodata>
            <IconeAnalyse nom="database" taille={18} />{M.ouvrirGeoData}
          </a>
          </SectionPliee>
        </section>
        <PopulationEtude diagnostic={diagnostic} reprendre={(u, source) => {
          modifier((c) => (c.some((s) => s.id === source.id) ? c : [...c, source]));
          modifierDiagnostic((d) => reprendrePopulation(d, u, source));
        }} />
      </aside>
    </div>
  );
}
