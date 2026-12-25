/**
 * Création d'un solide exact après un calcul qui peut durer : la réponse n'est retenue que si la demande tient encore
 * (même opération, écriture permise, outil toujours ouvert). Pur : la géométrie vient de l'appelant.
 */
import type { Commande } from "@parcours/atelier-model";
import type { SolideExact } from "@parcours/geometry-exact";
import type { construireOperation } from "./operations";

export type OperationPrete = Extract<ReturnType<typeof construireOperation>, { ok: true }>["operation"];

/** Ce qui distingue deux demandes : les entrées, mais aussi les objets sources et le niveau de destination. */
export const cleOperation = (o: OperationPrete): string => JSON.stringify([o.entrees, o.sources, o.niveauId, o.libelle]);

/** L'outil au moment où la réponse arrive ; `null` : l'outil est fermé. */
export interface OutilCourant {
  cle: string;
  readOnly: boolean;
}

/** Pourquoi une réponse tardive ne vaut plus ; `null` : elle vaut toujours. */
export function raisonPerimee(cleDemandee: string, courant: OutilCourant | null): "outil-ferme" | "lecture-seule" | "operation-changee" | null {
  if (!courant) return "outil-ferme";
  if (courant.readOnly) return "lecture-seule";
  return courant.cle === cleDemandee ? null : "operation-changee";
}

export function commandeCreation({ entrees, sources, libelle, niveauId }: OperationPrete, s: SolideExact): Commande {
  return { type: "solideExact.creer", params: { niveauId, nom: libelle, brep: s.brep, maillage: s.maillage, volume: s.volume, aire: s.aire, faces: s.faces, moteur: s.moteur, versionMoteur: s.versionMoteur, empreinteBrep: s.empreinte, operation: { type: entrees.type, sources, libelle, entrees } } };
}
