/** Réception d'un fichier avant sa lecture à part : taille contrôlée avant le premier octet, durée d'envoi bornée. */
import express, { type Request, type Response } from "express";
import { LecturesOccupees, type CompterOctets } from "./lecture-a-part.js";

/** Durée admise pour un envoi : une marge fixe, puis le temps d'une liaison lente (500 Ko par seconde). */
export const dureeReception = (octets: number): number => 15_000 + octets / 500;
/** Un envoi avance toujours : sous ce débit sur toute une période, il est arrêté. */
const PERIODE_MS = 10_000, DEBIT_MIN = 20_000;

/** `null` : la réponse est déjà faite (trop gros, trop lent, illisible), ou le client est parti. */
export async function recevoirFichier(req: Request, res: Response, limite: number, o: { readonly inflate?: boolean; readonly type?: string[]; readonly duree?: (octets: number) => number; readonly periode?: number; readonly compter?: CompterOctets } = {}): Promise<Buffer | null> {
  const annonce = req.get("Content-Length");
  const taille = annonce === undefined ? limite : Number(annonce);
  /** Le reste de l'envoi n'est pas attendu : la connexion se ferme avec la réponse. */
  const abandonner = () => {
    res.setHeader("Connection", "close");
    res.once("finish", () => req.destroy());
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
  let minuterie: NodeJS.Timeout | undefined, avance: NodeJS.Timeout | undefined;
  const periode = o.periode ?? PERIODE_MS;
  const lent = new Promise<"lent">((r) => {
    minuterie = setTimeout(() => r("lent"), (o.duree ?? dureeReception)(taille));
    let vus = 0;
    avance = setInterval(() => {
      if (octets - vus < (DEBIT_MIN * periode) / 1000 && octets < taille) r("lent");
      vus = octets;
    }, periode);
  });
  const recu = new Promise<unknown>((r) => recevoir(req, res, (err?: unknown) => r(err ?? null)));
  // Sans taille annoncée, l'envoi s'arrête dès que la limite est passée, sans attendre sa fin.
  let octets = 0;
  const depasse = new Promise<"gros" | "occupe">((r) => {
    req.on("data", (d: Buffer) => {
      if ((octets += d.length) > limite) r("gros");
      else if (!compresse && o.compter?.(d.length) === false) r("occupe");
    });
  });
  const issue = await Promise.race([recu, lent, depasse]).finally(() => {
    clearTimeout(minuterie);
    clearInterval(avance);
  });
  if (issue === "occupe") {
    if (!res.headersSent) abandonner();
    throw new LecturesOccupees();
  }
  if (issue === "lent") return refuser(408, "envoi-trop-long", "L'envoi du fichier est trop lent. Réessayez avec une meilleure connexion, ou avec un fichier plus petit.");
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
