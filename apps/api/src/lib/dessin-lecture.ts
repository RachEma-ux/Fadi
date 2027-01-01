/**
 * Contrôle d'un dessin de Planche reçu ou gardé, et texte à ranger. Pur : le même code sert sur place pour un dessin
 * léger et dans un processus séparé pour un dessin lourd (`dessin-a-part.ts`), dont l'analyse retiendrait le serveur.
 */
import {
  aContenuSite, lireContenuJalon, lireEnregistrementPlanche, lireModelePlanche, modelePartage,
  type ChampEnregistrement, type Jalon, type Modele, type OperationDeclaree, type PositionAnnoncee, lirePositionAnnoncee,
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
  /** Dessin déjà gardé : contient-il un site, ou s'en souvient-il ? */
  | { readonly genre: "site" };

export interface ReponsesDessin {
  enregistrement: { readonly ok: false; readonly champ: ChampEnregistrement }
    | { readonly ok: true; readonly nom: string; readonly versionBase: number; readonly operations: readonly OperationDeclaree[]; readonly dessin: DessinEcrit; readonly site: boolean };
  consultation: { readonly reste: Readonly<Record<string, unknown>>; readonly dessin: DessinEcrit | null };
  session: { readonly reste: Readonly<Record<string, unknown>>; readonly dessin: DessinEcrit | null };
  jalon: { readonly octets: number; readonly contenu: string | null };
  partage: { readonly dessin: DessinEcrit | null };
  site: { readonly site: boolean };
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
    return { ok: true, nom, versionBase, operations, dessin: ecrire(modele), site: aContenuSite(modele) };
  }
  if (demande.genre === "partage") {
    return { dessin: typeof recu === "object" && recu !== null ? ecrire(modelePartage(recu as Modele, demande.position)) : null };
  }
  if (demande.genre === "site") return { site: aContenuSite(recu as Modele) };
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
  // Session : sans annonce valable (hôte muet ou client ancien), la position n'est pas partagée. Lien : sa copie se compose ensuite.
  return { reste: autres, dessin: ecrire(demande.genre === "session" ? modelePartage(lu, lirePositionAnnoncee(reste["position"])) : lu) };
}
