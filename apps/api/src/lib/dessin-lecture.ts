/**
 * Contrôle d'un dessin de Planche reçu ou gardé, et texte à ranger. Pur : le même code sert sur place pour un dessin
 * léger et dans un processus séparé pour un dessin lourd (`dessin-a-part.ts`), dont l'analyse retiendrait le serveur.
 */
import {
  controlerPublication, lireContenuJalon, lireEnregistrementPlanche, lireModelePlanche, modelePartage, sansRetoursC5, taillePublication,
  type ChampEnregistrement, type Jalon, type Modele, type MotifPublication, type OperationDeclaree, type PositionAnnoncee, type PublicationPresentation, lirePositionAnnoncee,
} from "@parcours/sandbox-planche-model";

/** Un dessin prêt à écrire : son texte JSON et son poids en octets (UTF-8). */
export interface DessinEcrit { readonly texte: string; readonly octets: number }

export type DemandeDessin =
  /** Enregistrement d'une Planche du compte. */
  | { readonly genre: "enregistrement" }
  /** Dessin d'un lien de consultation. */
  | { readonly genre: "consultation" }
  /** Ouverture d'une session de dessin : le dessin tel que la session le partage. */
  | { readonly genre: "session" }
  /** Contenu d'un jalon : contrôlé contre son empreinte, gardé tel quel. */
  | { readonly genre: "jalon"; readonly jalon: Jalon }
  /** Dessin de départ gardé d'une session, tel qu'elle le partage. */
  | { readonly genre: "partage"; readonly position: PositionAnnoncee }
  /** Dessin gardé d'un lien de consultation : les anciens ont pu être déposés avant le filtrage. */
  | { readonly genre: "fige" }
  /** Présentation publiée : contrôlée, ses scènes décodées, prêtes à ranger. */
  | { readonly genre: "publication" };

export interface ReponsesDessin {
  enregistrement: { readonly ok: false; readonly champ: ChampEnregistrement }
    | { readonly ok: true; readonly nom: string; readonly versionBase: number; readonly operations: readonly OperationDeclaree[]; readonly dessin: DessinEcrit };
  consultation: { readonly reste: Readonly<Record<string, unknown>>; readonly dessin: DessinEcrit | null };
  session: { readonly reste: Readonly<Record<string, unknown>>; readonly dessin: DessinEcrit | null };
  jalon: { readonly octets: number; readonly contenu: string | null };
  partage: { readonly dessin: DessinEcrit | null };
  fige: { readonly dessin: DessinEcrit | null };
  publication: { readonly echeance: unknown; readonly lue: { readonly motif: MotifPublication } | { readonly motif: null; readonly nom: string; readonly complete: Uint8Array; readonly allegee: Uint8Array; readonly reglages: string; readonly taille: number } };
}

const ecrire = (m: Modele): DessinEcrit => {
  const texte = JSON.stringify(m);
  return { texte, octets: Buffer.byteLength(texte) };
};

export function lireDessinRecu<G extends DemandeDessin["genre"]>(demande: Extract<DemandeDessin, { genre: G }>, recu: unknown): ReponsesDessin[G];
export function lireDessinRecu(demande: DemandeDessin, recu: unknown): ReponsesDessin[DemandeDessin["genre"]] {
  if (demande.genre === "enregistrement") {
    const lu = lireEnregistrementPlanche(recu);
    if (!lu.ok) return lu;
    const { nom, versionBase, operations, modele } = lu.enregistrement;
    return { ok: true, nom, versionBase, operations, dessin: ecrire(modele) };
  }
  if (demande.genre === "partage") {
    return { dessin: typeof recu === "object" && recu !== null ? ecrire(modelePartage(recu as Modele, demande.position)) : null };
  }
  if (demande.genre === "fige") {
    const lu = lireModelePlanche(recu), garde = lu && sansRetoursC5(lu);
    return { dessin: garde && ecrire(garde) };
  }
  if (demande.genre === "publication") {
    const { publication, echeance } = (typeof recu === "object" && recu !== null ? recu : {}) as Record<string, unknown>;
    const motif = controlerPublication(publication);
    if (motif) return { echeance, lue: { motif } };
    const p = publication as PublicationPresentation;
    return { echeance, lue: {
      motif: null, nom: p.nom.trim(), taille: taillePublication(p), reglages: JSON.stringify({ ambiance: p.ambiance, sons: p.sons, soleil: p.soleil }),
      complete: Buffer.from(p.scenes.complete, "base64"), allegee: Buffer.from(p.scenes.allegee, "base64"),
    } };
  }
  const { modele, contenu, ...reste } = (typeof recu === "object" && recu !== null ? recu : {}) as Record<string, unknown>;
  if (demande.genre === "jalon") {
    if (typeof contenu !== "string") return { octets: 0, contenu: null };
    const m = lireContenuJalon(demande.jalon, contenu);
    return { octets: Buffer.byteLength(contenu), contenu: m && lireModelePlanche(m) ? contenu : null };
  }
  const lu = lireModelePlanche(modele);
  // Un champ `contenu` n'a pas de sens ici : il reste visible pour le contrôle strict de la route.
  const autres = contenu === undefined ? reste : { ...reste, contenu };
  if (!lu) return { reste: autres, dessin: null };
  // Sans annonce valable (hôte muet ou client ancien), la position n'est pas partagée.
  const garde = demande.genre === "session" ? modelePartage(lu, lirePositionAnnoncee(reste["position"])) : sansRetoursC5(lu);
  return { reste: autres, dessin: garde && ecrire(garde) };
}
