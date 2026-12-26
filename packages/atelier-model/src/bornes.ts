/**
 * Borne des coordonnées et des longueurs du modèle (fiche DA-01-01, contrôles du réducteur). Au-delà, un objet est à côté de la
 * Terre : une unité lue de travers ou une saisie fautive, jamais un bâtiment. La borne laisse passer toute coordonnée
 * projetée en mètres (UTM, Lambert, MN95).
 */
import type { Effets } from "./commandes/base.js";
import { ErreurCommande } from "./commandes/base.js";
import type { ModeleAtelier } from "./modele.js";

/** Mètres, en valeur absolue, depuis l'origine du repère local. */
export const BORNE_COORDONNEE = 10_000_000;

/** Première coordonnée ou longueur hors borne d'une valeur du modèle, avec son chemin ; `null` si tout tient. */
export function horsBorne(valeur: unknown, chemin = ""): { chemin: string; valeur: number } | null {
  if (typeof valeur !== "object" || valeur === null) return null;
  // Un maillage est une longue liste de nombres relatifs à son origine : elle n'est pas parcourue.
  if (Array.isArray(valeur) && typeof valeur[0] === "number") return null;
  const v = valeur as Record<string, unknown>;
  if (v["unit"] === "m") {
    for (const cle of ["x", "y", "z", "value"]) {
      const n = v[cle];
      if (typeof n === "number" && Math.abs(n) > BORNE_COORDONNEE) return { chemin, valeur: n };
    }
    return null;
  }
  for (const [cle, x] of Object.entries(v)) {
    const trouve = horsBorne(x, chemin ? `${chemin}.${cle}` : cle);
    if (trouve) return trouve;
  }
  return null;
}

/**
 * Refuse la commande dont un objet créé ou modifié sort de la borne, que la valeur soit saisie ou résulte d'un déplacement, d'une
 * répétition ou d'une échelle. Un objet déjà hors borne avant la commande reste modifiable : on peut le corriger ou l'effacer.
 */
export function controlerBornes(avant: ModeleAtelier, apres: ModeleAtelier, effets: Effets): void {
  const crees = new Set(effets.crees);
  for (const id of [...effets.crees, ...effets.modifies]) {
    const h = horsBorne(apres.objets[id]?.params);
    if (!h || (!crees.has(id) && horsBorne(avant.objets[id]?.params))) continue;
    throw new ErreurCommande("invalide", h.chemin, `${id} : valeur hors borne (${Math.round(h.valeur)} m, pour ${BORNE_COORDONNEE} m au plus depuis l'origine du projet). Vérifier l'unité ou rapprocher l'objet de l'origine.`);
  }
}
