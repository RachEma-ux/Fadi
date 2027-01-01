/** Réception d'un fichier avant sa lecture à part : taille contrôlée avant le premier octet, envoi arrêté quand il n'avance plus. */
import express, { type Request, type Response } from "express";
import { LecturesOccupees, type CompterOctets } from "./lecture-a-part.js";

/**
 * Un téléphone sur un réseau faible peut mettre de longues minutes à envoyer un fichier : l'envoi s'arrête quand il
 * n'avance plus, moins de `PROGRES_MIN` octets reçus pendant toute une période. Il ne dépasse pas une heure (64 Mo à
 * 18 Ko/s) : la mémoire qu'il occupe est commune à tous les comptes.
 */
const PERIODE_MS = 30_000, PROGRES_MIN = 60_000;
export const ENVOI_MAX_MS = 3_600_000;
/** Une réponse faite avant la fin de l'envoi : le reste est reçu sans être gardé pendant ce délai, puis la connexion se ferme. */
const FIN_ENVOI_MS = 2_000;

/** `null` : la réponse est déjà faite (trop gros, arrêté en route, illisible), ou le client est parti. */
export async function recevoirFichier(req: Request, res: Response, limite: number, o: { readonly inflate?: boolean; readonly type?: string[]; readonly periode?: number; readonly dureeMax?: number; readonly compter?: CompterOctets } = {}): Promise<Buffer | null> {
  const annonce = req.get("Content-Length");
  const taille = annonce === undefined ? limite : Number(annonce);
  /** Fermer la connexion en plein envoi ferait perdre la réponse au client : le reste arrive encore un instant, pour rien. */
  const abandonner = () => {
    req.removeAllListeners("data");
    req.resume();
    res.once("finish", () => {
      if (req.complete) return;
      const fermer = setTimeout(() => req.destroy(), FIN_ENVOI_MS);
      req.once("close", () => clearTimeout(fermer));
      req.once("end", () => clearTimeout(fermer));
    });
  };
  const refuser = (statut: number, erreur: string, message: string): null => {
    if (res.headersSent || res.destroyed) return null;
    abandonner();
    res.status(statut).json({ error: erreur, erreur, message });
    return null;
  };
  const tropGros = () => refuser(413, "payload_too_large", "Le corps de la requête dépasse la taille admise.");
  if (!(taille <= limite)) return tropGros();
  // Un envoi compressé se compte à sa taille la plus grande : on ne la connaît qu'une fois ouvert.
  const compresse = !/^(?:identity)?$/i.test(req.get("Content-Encoding") ?? "");
  if (compresse && o.compter?.(limite) === false) throw new LecturesOccupees();
  const recevoir = express.raw({ type: o.type ?? (() => true), limit: limite, inflate: o.inflate ?? true });
  let avance: NodeJS.Timeout | undefined, fin: NodeJS.Timeout | undefined;
  const periode = o.periode ?? PERIODE_MS;
  const lent = new Promise<"lent">((r) => {
    let vus = 0;
    avance = setInterval(() => {
      if (octets - vus < (PROGRES_MIN * periode) / PERIODE_MS && octets < taille) r("lent");
      vus = octets;
    }, periode);
  });
  const long = new Promise<"long">((r) => { fin = setTimeout(() => r("long"), o.dureeMax ?? ENVOI_MAX_MS); });
  const recu = new Promise<unknown>((r) => recevoir(req, res, (err?: unknown) => r(err ?? null)));
  // Sans taille annoncée, l'envoi s'arrête dès que la limite est passée, sans attendre sa fin.
  let octets = 0;
  let suivre: ((d: Buffer) => void) | undefined;
  const depasse = new Promise<"gros" | "occupe">((r) => {
    suivre = (d) => {
      if ((octets += d.length) > limite) r("gros");
      else if (!compresse && o.compter?.(d.length) === false) r("occupe");
    };
    req.on("data", suivre);
  });
  // La réponse faite, ce qui arrive encore n'est plus gardé : il ne se compte plus.
  const issue = await Promise.race([recu, lent, long, depasse]).finally(() => {
    clearInterval(avance);
    clearTimeout(fin);
    if (suivre) req.off("data", suivre);
  });
  if (issue === "occupe") {
    if (!res.headersSent) abandonner();
    throw new LecturesOccupees();
  }
  if (issue === "lent") return refuser(408, "envoi-trop-long", "L'envoi du fichier s'est arrêté en route. Votre dessin est inchangé : réessayez avec une meilleure connexion.");
  if (issue === "long") return refuser(408, "envoi-trop-long", "L'envoi du fichier a dépassé une heure. Votre dessin est inchangé : réessayez avec une meilleure connexion, ou envoyez-le en plusieurs parties.");
  if (issue === "gros") return tropGros();
  if (issue !== null) {
    const { type, status } = issue as { type?: string; status?: number };
    if (type === "entity.too.large") return tropGros();
    if (type === "request.aborted") return null;
    if (status === 415) return refuser(415, "unsupported_media_type", "Le format d'envoi du fichier n'est pas pris en charge.");
    throw issue;
  }
  return Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
}

/** Signal levé quand le client part avant la réponse. */
export function signalDepart(res: Response): AbortSignal {
  const depart = new AbortController();
  res.once("close", () => { if (!res.writableFinished) depart.abort(); });
  return depart.signal;
}
