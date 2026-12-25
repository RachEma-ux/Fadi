import { canonique } from "@parcours/geodata-model";
import { ErreurGeoData } from "../client";

/**
 * Enregistrement d'une révision dont la réponse peut se perdre. Une demande restée sans réponse est gardée avec sa clé :
 * renvoyée telle quelle, le serveur rend la révision déjà enregistrée au lieu d'en créer une autre.
 */
export type CorpsRevision = Readonly<Record<string, unknown>> & { readonly precedent?: { readonly id: string; readonly revision: number } | undefined };
export interface EnvoiEnAttente { readonly cle: string; readonly corps: CorpsRevision; /** État de l'écran à l'envoi. */ readonly signature: string }
/** Ce que l'écran veut enregistrer : son état, et le diagramme visé (absent pour une création). */
export interface Intention { readonly signature: string; readonly diagramme: string | undefined }
export interface AccesRevisions<R> {
  envoyer(corps: CorpsRevision, cle: string): Promise<R>;
  /** La demande a-t-elle été enregistrée ? Lue sur le serveur, jamais supposée. */
  enregistree(envoi: EnvoiEnAttente): Promise<boolean>;
}

/** Sans réponse, ou réponse d'une panne : la demande a peut-être été enregistrée. */
export const reponsePerdue = (e: unknown): boolean => !(e instanceof ErreurGeoData) || e.statut === 0 || e.statut >= 500;

export class EnregistrementIncertain extends Error {
  constructor(readonly envoi: EnvoiEnAttente, readonly origine: unknown) { super("Enregistrement sans réponse"); }
}

/**
 * Envoie la révision. Après une réponse perdue : le même état repart avec la même clé ; un état modifié depuis devient la
 * révision suivante de ce qui a été enregistré, jamais un second diagramme ni un conflit avec soi-même. Une demande
 * perdue ne sert qu'au diagramme qu'elle visait : elle n'est jamais reprise pour un autre, ni pour une copie.
 */
export async function envoyerRevision<R extends { id: string; revision: number }>(acces: AccesRevisions<R>, attente: EnvoiEnAttente | undefined,
  { signature, diagramme }: Intention, corps: () => Promise<CorpsRevision | null>, nouvelleCle: () => string = () => crypto.randomUUID()): Promise<R | null> {
  const poster = async (envoi: EnvoiEnAttente) => {
    try { return await acces.envoyer(envoi.corps, envoi.cle); }
    catch (e) { throw reponsePerdue(e) ? new EnregistrementIncertain(envoi, e) : e; }
  };
  if (attente?.signature === signature) return poster(attente);
  const dejaLa = attente && attente.corps.precedent?.id === diagramme && await acces.enregistree(attente) ? await poster(attente) : null;
  const suivant = await corps();
  if (!suivant) return null;
  return poster({ cle: nouvelleCle(), signature,
    corps: dejaLa ? { ...suivant, precedent: { id: dejaLa.id, revision: dejaLa.revision } } : suivant });
}

export const signatureEnvoi = (...etat: readonly unknown[]): string => canonique(etat);
