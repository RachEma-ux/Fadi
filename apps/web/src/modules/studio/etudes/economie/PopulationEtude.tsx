import { useEffect, useRef, useState } from "react";
import {
  CONTOUR_NON_DISPONIBLE, libelleAbsence, libelleRefusPopulation, LIBELLES_USAGES, NIVEAUX_POPULATION, nomJeuPopulation, phraseSansContour,
  type JeuPopulation, type RecherchePopulationRecue,
  type UnitePopulation,
} from "@parcours/geodata-model";
import type { DiagnosticTerritorial } from "@parcours/domain-model";
import { apiRequest } from "../../../../lib/api";
import { NOMBRES } from "../../../../lib/i18n";
import { IconeAnalyse } from "../IconeAnalyse";
import { API_ETUDES_ECONOMIQUES } from "./CadrerEtude";
import type { SourceVue } from "./donnees-etude";
import { MESSAGES_POPULATION as M } from "./messages";
import { dejaReprise, lireRecherche, sourceDeUnite } from "./population";

const NOMBRE = new Intl.NumberFormat(NOMBRES, { maximumFractionDigits: 0 });

/** Résultat d'une recherche : unités à reprendre, puis jeux refusés avec leur motif. */
export function ResultatPopulation({ r, diagnostic, reprendre, occupe }: {
  r: RecherchePopulationRecue; diagnostic: DiagnosticTerritorial; reprendre: (u: UnitePopulation, s: SourceVue) => void; occupe: boolean;
}) {
  const refuses = r.jeux.filter((j) => j.etat === "refuse");
  const estimation = r.jeux.some((j: JeuPopulation) => j.etat === "publie" && j.nature === "estimation");
  return (
    <>
      {r.unites.length === 0 ? <p data-studio-population-vide>{M.aucune}</p> : (
        <ul className="studio-economie-retenues">
          {r.unites.map((u) => {
            const source = sourceDeUnite(u, r.jeux);
            const deja = dejaReprise(diagnostic, u);
            return (
              <li key={`${u.versionId}:${u.code}`} data-studio-population-unite={u.code}>
                <div>
                  <strong translate="no">{u.nom}</strong>
                  <small><span>{NIVEAUX_POPULATION[u.niveau]}</span>{u.ancetres[0] && <span translate="no">{`, ${u.ancetres[0].nom}`}</span>}</small>
                  <small>{u.population === null ? <span>{libelleAbsence(u.motifAbsence ?? "non-evaluee")}</span>
                    : <><span>{NOMBRE.format(u.population)}</span>{" "}<span>{u.unite}</span><span translate="no">{`, ${u.periode}`}</span></>}</small>
                </div>
                <button type="button" disabled={occupe || deja || u.population === null || source === null}
                  onClick={() => source && reprendre(u, source)} data-studio-population-reprendre={u.code}>
                  <IconeAnalyse nom="plus" taille={18} />{deja ? M.dejaReprise : M.reprendre}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {r.tronque && <p>{M.tronque}</p>}
      {r.couverture.trouvees.length > 0 && (
        <ul className="studio-economie-retenues">
          {r.couverture.trouvees.map((t) => (
            <li key={t.code} data-studio-population-sans-contour={t.code}>
              <div>
                <strong translate="no">{t.nom}</strong>
                <small><span>{NIVEAUX_POPULATION.communes}</span>{t.parent && <span translate="no">{`, ${t.parent}`}</span>}</small>
                <small><span>{CONTOUR_NON_DISPONIBLE}</span></small>
              </div>
            </li>
          ))}
        </ul>
      )}
      {r.couverture.sansContour !== null && r.couverture.sansContour > 0 && (
        <p data-studio-population-couverture={r.couverture.sansContour}>{phraseSansContour(r.couverture.sansContour)}</p>
      )}
      {estimation && <p data-studio-population-estimation>{M.estimation}</p>}
      {refuses.length > 0 && (
        <>
          <h3>{M.refuses}</h3>
          <ul>
            {refuses.map((j) => (
              <li key={j.cle} data-studio-population-refus={j.cle}>
                <span>{nomJeuPopulation(j)}</span>{" : "}<span>{libelleRefusPopulation(j.motif ?? "source-absente")}</span>
                {j.usage && <>{", "}<span>{LIBELLES_USAGES[j.usage]}</span></>}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/** PLA-151 : population légale d'une unité, lue à la demande et reprise sur un geste. Rien n'est lu à l'ouverture. */
export function PopulationEtude({ diagnostic, reprendre, occupe }: {
  diagnostic: DiagnosticTerritorial; reprendre: (u: UnitePopulation, s: SourceVue) => void; occupe: boolean;
}) {
  const [nom, setNom] = useState("");
  const [lecture, setLecture] = useState<"chargement" | "erreur" | "court" | RecherchePopulationRecue | null>(null);
  const enCours = useRef<AbortController | null>(null);
  useEffect(() => () => enCours.current?.abort(), []);
  const chercher = async () => {
    enCours.current?.abort();
    const q = nom.trim();
    if (q.length < 2) { setLecture("court"); return; }
    const c = new AbortController();
    enCours.current = c;
    setLecture("chargement");
    try {
      const r = lireRecherche(await apiRequest<unknown>(`${API_ETUDES_ECONOMIQUES}/population?q=${encodeURIComponent(q)}`, { cache: "no-store", signal: c.signal }));
      if (!c.signal.aborted) setLecture(r);
    } catch {
      if (!c.signal.aborted) setLecture("erreur");
    }
  };
  return (
    <section className="studio-economie-bloc" data-studio-population>
      <h2>{M.titre}</h2>
      <p>{M.intro}</p>
      <form className="studio-population-recherche" onSubmit={(e) => { e.preventDefault(); void chercher(); }}>
        <div className="studio-economie-champs"><label><span>{M.nom}</span><input type="search" value={nom} maxLength={80} onChange={(e) => setNom(e.target.value)} data-studio-population-nom /></label></div>
        <div className="studio-economie-actions"><button type="submit" data-studio-population-chercher>{M.chercher}</button></div>
      </form>
      {lecture === "court" && <p role="alert">{M.court}</p>}
      {lecture === "chargement" && <p role="status">{M.chargement}</p>}
      {lecture === "erreur" && <p role="alert">{M.erreur}</p>}
      {lecture !== null && typeof lecture === "object" && <ResultatPopulation r={lecture} diagnostic={diagnostic} reprendre={reprendre} occupe={occupe} />}
    </section>
  );
}
