import { useEffect, useState } from "react";
import { EstimationEtudeSchema, SiteContextSchema, type ContexteSiteStudio05, type EstimationEtude } from "@parcours/domain-model";
import { apiRequest } from "../../../lib/api";
import { LANGUE } from "../../../lib/i18n";
import { MESSAGES_TERRAIN as M } from "./messages-terrain";
import { remplir } from "./messages-recit";

const jour = (iso: string) => new Date(iso).toLocaleDateString(LANGUE === "en" ? "en-GB" : "fr-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" });

export function lireEstimation(reponse: unknown): EstimationEtude | null {
  const lue = EstimationEtudeSchema.safeParse((reponse as { estimation?: unknown } | null)?.estimation);
  return lue.success ? lue.data : null;
}

/** Contexte de site d'une révision enregistrée, tel que le serveur l'a figé. */
function lireContexte(reponse: unknown): ContexteSiteStudio05 | null {
  const lu = SiteContextSchema.safeParse((reponse as { configuration?: { contexteSite?: unknown } } | null)?.configuration?.contexteSite);
  return lu.success ? lu.data : null;
}

export interface ContexteRevision {
  /** Situation de la zone d'étude estimée ; `null` s'il n'y a rien à dire. */
  estimation: EstimationEtude | null;
  contexte: ContexteSiteStudio05 | null;
}

/** Contexte d'une révision enregistrée et situation de son estimation ; `null` tant qu'elle n'est pas lue. */
export function useContexteRevision(cible: { id: string; revision: number } | null, visible: boolean): ContexteRevision | null {
  const id = cible?.id, revision = cible?.revision;
  const [lue, setLue] = useState<{ id: string; revision: number; contenu: ContexteRevision } | null>(null);
  useEffect(() => {
    if (!visible || id === undefined || revision === undefined) return;
    const controleur = new AbortController();
    void apiRequest<unknown>("/studio05/api/studies/" + encodeURIComponent(id) + "/versions/" + revision, { cache: "no-store", signal: controleur.signal })
      .then(reponse => { if (!controleur.signal.aborted) setLue({ id, revision, contenu: { estimation: lireEstimation(reponse), contexte: lireContexte(reponse) } }); }, () => undefined);
    return () => controleur.abort();
  }, [id, revision, visible]);
  return lue && lue.id === id && lue.revision === revision ? lue.contenu : null;
}

/** STU-671 : l'estimation retirée se dit et se retrouve, elle ne se lit jamais à côté de la donnée réelle. */
export function PhraseEstimation({ estimation, reprendre }: { estimation: EstimationEtude; reprendre?: (() => void) | undefined }) {
  if (estimation.etat === "conservee") {
    const le = jour(estimation.enregistreeLe);
    return <p data-estimation="conservee">{estimation.m2 === null ? remplir(M.estimationConserveeSansSurface, le)
      : remplir(M.estimationConservee, le, Math.round(estimation.m2).toLocaleString("fr-FR"))}</p>;
  }
  if (estimation.etat === "retiree") {
    return <p data-estimation="retiree">{estimation.revision !== null && estimation.enregistreeLe !== null
      ? remplir(M.estimationRetireeRevision, estimation.revision, jour(estimation.enregistreeLe)) : M.estimationRetiree}</p>;
  }
  return <p data-estimation="a_reprendre"><span>{M.estimationAReprendre}</span>{reprendre && <>{" "}
    <button type="button" onClick={reprendre}>{M.reprendreEstimation}</button></>}</p>;
}
