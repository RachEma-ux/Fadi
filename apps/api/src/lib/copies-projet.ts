/**
 * Copies de projet : variante, duplication, import. Chacune tient une connexion à la base du début à la fin de sa
 * transaction, plusieurs secondes pour un grand projet. Une seule par compte et `COPIES_ENSEMBLE` pour tout le serveur :
 * les autres connexions restent libres pour les autres comptes. L'attente d'un tour ne prend aucune connexion.
 */
import type { Request, RequestHandler, Response } from "express";

export const COPIES_ENSEMBLE = 2;
/** Demandes d'autres comptes admises à attendre un tour, et leur attente la plus longue. */
export const COPIES_EN_ATTENTE = 8;
export const ATTENTE_COPIE_MS = 15_000;

export const MESSAGE_COPIE_COMPTE = "Une copie ou un import de projet est déjà en cours sur votre compte. Attendez sa fin, puis recommencez.";
export const MESSAGE_COPIES_SERVEUR = "D'autres copies de projet sont en cours. Rien n'a été copié : recommencez dans un instant.";

class CopiesOccupees extends Error {}

const comptes = new Set<string>();
const placeDe = new WeakMap<Request, { travail: Promise<unknown> | null }>();
const attente: (() => void)[] = [];
let enCours = 0;

const refuser = (res: Response, message: string) =>
  void res.status(429).set("Retry-After", "5").json({ error: "copie_en_cours", erreur: "copie-en-cours", message });

/** À placer avant la lecture du corps : une deuxième copie du même compte est refusée sans rien recevoir ni lire. */
export const uneCopieParCompte: RequestHandler = (req, res, next) => {
  const compte = req.user!.id;
  if (comptes.has(compte)) {
    refuser(res, MESSAGE_COPIE_COMPTE);
    return;
  }
  comptes.add(compte);
  const place: { travail: Promise<unknown> | null } = { travail: null };
  placeDe.set(req, place);
  // Un client parti ne rend sa place qu'une fois la copie finie.
  res.once("close", () => { void Promise.resolve(place.travail).catch(() => undefined).then(() => comptes.delete(compte)); });
  next();
};

async function aSonTour<T>(copier: () => Promise<T>, partie: () => boolean): Promise<T> {
  if (enCours < COPIES_ENSEMBLE) enCours += 1;
  else {
    if (attente.length >= COPIES_EN_ATTENTE) throw new CopiesOccupees();
    await new Promise<void>((passer, renoncer) => {
      const minuterie = setTimeout(() => {
        attente.splice(attente.indexOf(tour), 1);
        renoncer(new CopiesOccupees());
      }, ATTENTE_COPIE_MS);
      // La place passe directement au suivant.
      const tour = () => { clearTimeout(minuterie); passer(); };
      attente.push(tour);
    });
  }
  try {
    if (partie()) throw new CopiesOccupees();
    return await copier();
  } finally {
    const suivant = attente.shift();
    if (suivant) suivant();
    else enCours -= 1;
  }
}

/** Fait la copie à son tour ; `null` = refusée faute de place, la réponse est déjà envoyée. */
export async function copierAuTour<T>(req: Request, res: Response, copier: () => Promise<T>): Promise<{ readonly copie: T } | null> {
  const travail = aSonTour(copier, () => res.destroyed);
  const place = placeDe.get(req);
  if (place) place.travail = travail;
  try {
    return { copie: await travail };
  } catch (err) {
    if (!(err instanceof CopiesOccupees)) throw err;
    if (!res.destroyed) refuser(res, MESSAGE_COPIES_SERVEUR);
    return null;
  }
}
