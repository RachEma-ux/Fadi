/**
 * Client des profils de télémètres laser (cas 4, lot C1, étape 3 : D1-F19-028). Seul appelant de `/sandbox/telemetres` :
 * les profils d'appareils sont des données de la base, lues ici ; la Planche n'en code aucun.
 */
import { estProfilTelemetre, type ProfilTelemetre } from "@parcours/sandbox-planche-model";

export const ADRESSE_TELEMETRES = "/sandbox/telemetres";

/** Profils conformes rangés en base ; `null` si la lecture a échoué (compte, réseau, serveur). */
export async function lireProfilsTelemetre(): Promise<readonly ProfilTelemetre[] | null> {
  try {
    const r = await fetch(`${ADRESSE_TELEMETRES}/profils`, { credentials: "include" });
    if (!r.ok) return null;
    const corps = (await r.json()) as { profils?: unknown };
    return Array.isArray(corps.profils) ? corps.profils.filter(estProfilTelemetre) : null;
  } catch {
    return null;
  }
}
