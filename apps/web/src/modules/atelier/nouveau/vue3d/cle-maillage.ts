import { raccordMur, type ModeleAtelier, type Occurrence, type OccurrenceQuelconque } from "@parcours/atelier-model";

/**
 * Tout ce dont dépend le maillage d'un objet, en plus de l'objet lui-même : si la clé change, il est recalculé.
 *
 * Un mur dépend de tous les paramètres de ses baies, le haut cintré compris : une liste de champs choisis laisserait
 * l'ancien percement à l'écran dès qu'un paramètre neuf change sa forme.
 */
export function cleMaillage(etat: ModeleAtelier, o: OccurrenceQuelconque, cleNiveaux: string): string {
  let cle = cleNiveaux;
  if (o.classe === "mur") {
    const r = raccordMur(etat, o as Occurrence<"mur">);
    if (r) cle += `|r:${r.gauche.join(",")};${r.droite.join(",")}`;
    for (const x of Object.values(etat.objets)) if ((x.classe === "porte" || x.classe === "fenetre" || x.classe === "ouverture") && x.params.murHoteId === o.id) cle += `|${x.id}:${JSON.stringify(x.params)}`;
  } else if (o.classe === "porte" || o.classe === "fenetre" || o.classe === "ouverture") {
    const h = etat.objets[o.params.murHoteId];
    if (h) cle += `|${JSON.stringify(h.params)}`;
  }
  return cle;
}
