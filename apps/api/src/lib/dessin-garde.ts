/**
 * Dessins servis à plusieurs : départ d'une session (écrit à l'ouverture, il ne change plus) et dessin figé d'un lien de
 * consultation. Chacun est préparé une fois, puis gardé un moment pour les derniers demandés, et servi à tous depuis la
 * même mémoire. Un dessin lourd se prépare dans un processus séparé, une préparation à la fois.
 */
import type { Response } from "express";
import { lirePositionAnnoncee, type Modele } from "@parcours/sandbox-planche-model";
import { CORPS_LEGER } from "./corps-planche.js";
import { DessinOccupe, lireOctetsDessin } from "./dessin-a-part.js";
import { lireDessinRecu, type DessinEcrit } from "./dessin-lecture.js";
import { aTourDeRole, EtudeOccupee } from "./rendre-la-main.js";

const DESSINS_GARDES = 3, GARDE_MS = 10 * 60_000;
/** Un client qui ne lit plus sa réponse est coupé : elle ne reste pas en attente dans le serveur. */
export const LECTURE_MUETTE_MS = 30_000;

export interface DessinGarde {
  readonly octets: Buffer;
  /** Le dessin en objets, lu au premier besoin. Ne jamais le modifier : il est partagé. */
  readonly modele: () => Modele;
}
interface Garde { readonly dessin: Promise<DessinGarde | null>; oubli?: NodeJS.Timeout }
const gardes = new Map<string, Garde>();

type DemandeGardee = { readonly genre: "partage"; readonly position: ReturnType<typeof lirePositionAnnoncee> } | { readonly genre: "fige" };

async function preparer(demande: DemandeGardee, lire: () => Promise<string | undefined>): Promise<DessinGarde | null> {
  const texte = await lire();
  if (texte === undefined) return null;
  const lourd = texte.length > CORPS_LEGER ? Buffer.from(texte) : null;
  const { dessin }: { readonly dessin: DessinEcrit | null } = lourd ? await lireOctetsDessin(demande, lourd) : lireDessinRecu(demande, JSON.parse(texte));
  if (!dessin) return null;
  const octets = Buffer.from(dessin.texte);
  let modele: Modele | undefined;
  return { octets, modele: () => (modele ??= JSON.parse(octets.toString("utf8")) as Modele) };
}

/** `lire` : texte JSON gardé en base, demandé seulement si le dessin n'est pas déjà prêt. `null` : absent ou illisible. */
async function dessinGarde(cle: string, demande: DemandeGardee, lire: () => Promise<string | undefined>): Promise<DessinGarde | null> {
  const g: Garde = gardes.get(cle) ?? { dessin: aTourDeRole("dessin-garde", () => preparer(demande, lire)) };
  // Une préparation manquée n'est pas gardée : la demande suivante la refait.
  const oublier = () => {
    clearTimeout(g.oubli);
    if (gardes.get(cle) === g) gardes.delete(cle);
  };
  oublier();
  gardes.set(cle, g);
  g.oubli = setTimeout(oublier, GARDE_MS).unref();
  for (const [k, autre] of gardes) {
    if (gardes.size <= DESSINS_GARDES) break;
    clearTimeout(autre.oubli);
    gardes.delete(k);
  }
  try {
    const dessin = await g.dessin;
    if (!dessin) oublier();
    return dessin;
  } catch (err) {
    oublier();
    throw err instanceof EtudeOccupee ? new DessinOccupe() : err;
  }
}

/** Dessin de départ d'une session, tel qu'elle le partage. */
export async function departSession(id: string, position: string | null, lire: () => Promise<string | undefined>): Promise<DessinGarde> {
  const dessin = await dessinGarde(`session ${id} ${position ?? ""}`, { genre: "partage", position: lirePositionAnnoncee(position) }, lire);
  if (!dessin) throw new Error("dessin de départ illisible");
  return dessin;
}
/** Dessin figé d'un lien ; le droit de le lire se contrôle à chaque demande, avant l'appel. */
export const dessinFige = (jeton: string, lire: () => Promise<string | undefined>): Promise<DessinGarde | null> => dessinGarde(`lien ${jeton}`, { genre: "fige" }, lire);

/** Envoie `{ ...corps, [champ]: dessin }` : les octets du dessin partent tels quels, jamais recopiés par demande. */
export function envoyerAvecDessin(res: Response, corps: object, champ: string, dessin: Buffer): void {
  const debut = Buffer.from(`${JSON.stringify(corps).slice(0, -1)},${JSON.stringify(champ)}:`), fin = Buffer.from("}");
  res.type("json").setHeader("Content-Length", debut.length + dessin.length + fin.length);
  res.setTimeout(LECTURE_MUETTE_MS, () => res.destroy());
  res.write(debut);
  res.write(dessin);
  res.end(fin);
}

/** Dessins lourds envoyés ensemble à un même compte : chacun occupe le serveur tant qu'il n'est pas lu. */
export const ENVOIS_PAR_COMPTE = 4;
const envois = new Map<string, number>();
/** Prend une place d'envoi, rendue avec la réponse ; `false` s'il n'y en a plus. */
export function placeEnvoi(compte: string, res: Response): boolean {
  const n = envois.get(compte) ?? 0;
  if (n >= ENVOIS_PAR_COMPTE) return false;
  envois.set(compte, n + 1);
  res.once("close", () => {
    const reste = envois.get(compte)! - 1;
    if (reste) envois.set(compte, reste);
    else envois.delete(compte);
  });
  return true;
}
