/**
 * Lot en conflit repris dans la fiche de son objet (O62) : la saisie d'origine y revient, champ par champ. Les champs que
 * l'autre membre a changés sans que la personne y touche gardent sa valeur ; les autres montrent les deux valeurs.
 */
import type { LotEnAttente, ModeleAtelier, OccurrenceQuelconque } from "@parcours/atelier-model";
import { memeContenu, saisiePour } from "../../../../../lib/saisie-gardee";
import { MODIFICATIONS } from "./index";
import { essayer, type Brouillon, type Modification } from "./modele";

export const cleSaisie = (projet: string, objetId: string) => `atelier:${projet}:${objetId}`;

export interface Reprise { objetId: string; base: Brouillon; saisie: Brouillon }
/** Ce que la personne avait lu et ce qu'elle avait saisi, relus dans le lot ; `null` si le lot ne vient pas d'une fiche. */
export function repriseDuLot(etat: ModeleAtelier, lot: Pick<LotEnAttente, "enveloppe" | "lus">): Reprise | null {
  const lus = Object.entries(lot.lus ?? {});
  if (lus.length !== 1) return null;
  const [objetId, lu] = lus[0]!, actuel = etat.objets[objetId];
  const modification: Modification | undefined = actuel && MODIFICATIONS[actuel.classe];
  if (!actuel || !modification || !lu || !lot.enveloppe.commands.some((c) => c.type === modification.commande)) return null;
  const avant = { ...actuel, ...(JSON.parse(lu) as Pick<OccurrenceQuelconque, "niveauId" | "params">) } as OccurrenceQuelconque;
  const etatLu = { ...etat, objets: { ...etat.objets, [objetId]: avant } };
  const essai = essayer(etatLu, objetId, lot.enveloppe.commands);
  if (!essai.objet) return null;
  return { objetId, base: modification.lire(avant, etatLu), saisie: modification.lire(essai.objet, essai.etat) };
}
/** Remet la saisie du lot dans la fiche de son objet ; une saisie plus récente qui y attend n'est jamais remplacée. */
export function reprendreDansFiche(projet: string, etat: ModeleAtelier, lot: Pick<LotEnAttente, "enveloppe" | "lus">): string | null {
  const r = repriseDuLot(etat, lot);
  if (!r) return null;
  const modele = MODIFICATIONS[etat.objets[r.objetId]!.classe]!.lire(etat.objets[r.objetId]!, etat);
  const saisie = saisiePour<Brouillon>(cleSaisie(projet, r.objetId), modele, memeContenu);
  if (!saisie.propre()) return null;
  saisie.reprendre(r.base);
  saisie.taper(r.saisie);
  saisie.recevoir(modele);
  return r.objetId;
}
