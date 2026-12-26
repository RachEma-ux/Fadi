/**
 * Dernier point connu d'une cotation (O72) : une extrémité rattachée suit son objet sans réécrire la cote. Quand elle perd
 * cet objet, le point qu'elle montrait est écrit dans la cote ; sans cela, elle retomberait à la place de sa création.
 */
import type { ModeleAtelier } from "../modele.js";
import type { Effets } from "./base.js";
import { referenceExtremite, resoudreReference } from "../references.js";

export function figerExtremites(avant: ModeleAtelier, apres: ModeleAtelier, effets: Effets): { etat: ModeleAtelier; effets: Effets } {
  if (avant.references === apres.references) return { etat: apres, effets };
  let objets = apres.objets;
  const modifies = new Set(effets.modifies);
  for (const ref of Object.values(apres.references)) {
    const ancienne = avant.references[ref.id];
    if (ref.etat === "ok" || ancienne?.etat !== "ok") continue;
    const cote = objets[ref.proprietaireId], coteAvant = avant.objets[ref.proprietaireId];
    if (cote?.classe !== "cotation" || coteAvant?.classe !== "cotation") continue;
    const bout = (["a", "b"] as const).find((b) => ref.id === referenceExtremite(cote.id, b));
    const point = bout && resoudreReference(avant, ancienne);
    // Cote transformée par la même commande : sa nouvelle place prime.
    if (!bout || !point || cote.params[bout] !== coteAvant.params[bout] || (point.x === cote.params[bout].x && point.y === cote.params[bout].y)) continue;
    objets = { ...objets, [cote.id]: { ...cote, params: { ...cote.params, [bout]: point } } };
    modifies.add(cote.id);
  }
  return objets === apres.objets ? { etat: apres, effets } : { etat: { ...apres, objets }, effets: { ...effets, modifies: [...modifies] } };
}
