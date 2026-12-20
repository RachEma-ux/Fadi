import { useEffect, useState } from "react";
import { cheminOnglet } from "@parcours/geodata-model";
import { apiRequest } from "../../../../lib/api";
import { IconeAnalyse } from "../IconeAnalyse";
import { API_ETUDES_ECONOMIQUES } from "./CadrerEtude";
import {
  droitsAffiches, lireDonneesRetenues, motifSource, noteRetenue, sourceDeDonnee, type DonneeRetenueVue, type SourceVue,
} from "./donnees-etude";
import { MESSAGES_DONNEES as M } from "./messages";

type Retenues = { etat: "chargement" } | { etat: "erreur" } | { etat: "prete"; donnees: DonneeRetenueVue[] };

const RUBRIQUES = [
  [M.demographie, M.methodeNonLivree],
  [M.demande, M.methodeNonLivree],
  [M.marche, M.methodeNonLivree],
  [M.programmation, M.programmeNonRattache],
] as const;

/** Deux lignes de données de la base (non traduites) ; une valeur absente reste « Non renseigné ». */
function Lignes({ haut, bas, fort = false }: { haut: string | null; bas: string | null; fort?: boolean }) {
  const valeur = (v: string | null) => (v === null ? <span>{M.nonRenseigne}</span> : <span translate="no">{v}</span>);
  return <>{fort ? <strong>{valeur(haut)}</strong> : valeur(haut)}<br />{valeur(bas)}</>;
}

function TableSources({ sources, retirer, occupe }: { sources: readonly SourceVue[]; retirer: (id: string) => void; occupe: boolean }) {
  return (
    <div className="studio-economie-defile" tabIndex={0} role="region" aria-label={M.sources}>
      <table className="studio-economie-table">
        <thead>
          <tr><th scope="col">{M.colSource}</th><th scope="col">{M.colVersion}</th><th scope="col">{M.colLicence}</th><th scope="col">{M.colDroits}</th><td /></tr>
        </thead>
        <tbody>
          {sources.map((s) => (
            <tr key={s.id} data-studio-etude-source={s.id} data-disponible={s.disponible ? "oui" : "non"}>
              <td><span className="studio-economie-etiquette" aria-hidden="true">{M.colSource}</span><Lignes haut={s.titre} bas={s.fournisseur} fort /></td>
              <td><span className="studio-economie-etiquette" aria-hidden="true">{M.colVersion}</span><Lignes haut={s.version} bas={s.periode} /></td>
              <td><span className="studio-economie-etiquette" aria-hidden="true">{M.colLicence}</span><Lignes haut={s.licence} bas={s.attribution} /></td>
              <td><span className="studio-economie-etiquette" aria-hidden="true">{M.colDroits}</span>
                <ul className="studio-economie-droits">
                  {droitsAffiches(s.droits).map((d) => (
                    <li key={d.usage}><span className="studio-economie-pastille" data-etat={d.etat}>{d.libelle}</span></li>
                  ))}
                </ul>
              </td>
              <td>
                <button type="button" disabled={occupe} onClick={() => retirer(s.id)} data-studio-source-retirer={s.id}>
                  <IconeAnalyse nom="trash" taille={18} />{M.retirer}
                </button>
              </td>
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
export function DonneesEtude({ sources, modifier, occupe, actif }: {
  sources: readonly SourceVue[];
  modifier: (f: (courantes: SourceVue[]) => SourceVue[]) => void;
  occupe: boolean;
  actif: boolean;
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
  const utilisees = new Set(sources.map((s) => s.id));
  return (
    <div className="studio-economie-grille" data-studio-economie-donnees>
      <div>
        <section className="studio-economie-bloc" data-studio-etude-sources>
          <h2>{M.sources}</h2>
          {indisponibles.map((s) => (
            <p key={s.id} className="studio-economie-message" data-ton="erreur" role="alert" data-studio-source-indisponible={s.id}>
              {M.indisponible.replace("{0}", motifSource(s))}
            </p>
          ))}
          {sources.length === 0 ? <p>{M.aucune}</p>
            : <TableSources sources={sources} occupe={occupe} retirer={(id) => modifier((c) => c.filter((s) => s.id !== id))} />}
        </section>
        <section className="studio-economie-bloc" data-studio-etude-rubriques>
          <h2>{M.rubriques}</h2>
          <p>{M.rubriquesInfo}</p>
          <dl className="studio-economie-rubriques">
            {RUBRIQUES.map(([libelle, motif]) => (
              <div key={libelle}><dt>{libelle}</dt><dd><strong>{M.nonEvaluee}</strong><small>{motif}</small></dd></div>
            ))}
          </dl>
        </section>
      </div>
      <aside className="studio-economie-colonne">
        <section className="studio-economie-bloc" data-studio-donnees-retenues>
          <h2>{M.retenues}</h2>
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
                        <small translate="no">{[d.fournisseur, d.version, d.periode].filter((v) => v !== null).join(" · ")}</small>
                        {note && <small>{note}</small>}
                      </div>
                      <button type="button" disabled={occupe || source === null || deja}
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
        </section>
      </aside>
    </div>
  );
}
