/**
 * Client des exigences BIM (famille F16, lot 5, point 87 validé le 30.11.2026). Seul appelant de `/sandbox/exigences` :
 * les ensembles sont des données de la base, lus ici et relus avec les règles du modèle de la Planche ; la Planche n'en
 * code aucun. L'ensemble choisi est copié dans la Planche : la vérification ne rappelle jamais le serveur.
 */
import { lireEnsembleExigences, type EnsembleExigences } from "@parcours/sandbox-planche-model";

export const ADRESSE_EXIGENCES = "/sandbox/exigences";

/** Ensembles rangés en base ; `null` si la lecture a échoué (compte, réseau, serveur). */
export async function lireEnsemblesExigences(): Promise<readonly EnsembleExigences[] | null> {
  try {
    const r = await fetch(ADRESSE_EXIGENCES, { credentials: "include" });
    if (!r.ok) return null;
    const corps = (await r.json()) as { ensembles?: unknown };
    if (!Array.isArray(corps.ensembles)) return null;
    return corps.ensembles.map(lireEnsembleExigences).filter((e): e is EnsembleExigences => e !== null);
  } catch {
    return null;
  }
}
