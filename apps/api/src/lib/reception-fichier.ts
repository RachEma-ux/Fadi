/** Réception d'un fichier avant sa lecture à part : taille contrôlée avant le premier octet, durée d'envoi bornée. */
import express, { type Request, type Response } from "express";

/** Durée admise pour un envoi : une marge fixe, puis le temps d'une liaison lente (500 Ko par seconde). */
export const dureeReception = (octets: number): number => 15_000 + octets / 500;

/** `null` : la réponse est déjà faite (trop gros, trop lent, illisible), ou le client est parti. */
export async function recevoirFichier(req: Request, res: Response, limite: number, o: { readonly inflate?: boolean; readonly type?: string[]; readonly duree?: (octets: number) => number } = {}): Promise<Buffer | null> {
  const annonce = req.get("Content-Length");
  const taille = annonce === undefined ? limite : Number(annonce);
  const refuser = (statut: number, erreur: string, message: string): null => {
    if (res.headersSent || res.destroyed) return null;
    // Le reste de l'envoi n'est pas attendu : la connexion se ferme avec la réponse.
    res.setHeader("Connection", "close");
    res.once("finish", () => req.destroy());
    res.status(statut).json({ error: erreur, erreur, message });
    return null;
  };
  const tropGros = () => refuser(413, "payload_too_large", "Le corps de la requête dépasse la taille admise.");
  if (!(taille <= limite)) return tropGros();
  const recevoir = express.raw({ type: o.type ?? (() => true), limit: limite, inflate: o.inflate ?? true });
  let minuterie: NodeJS.Timeout | undefined;
  const lent = new Promise<"lent">((r) => { minuterie = setTimeout(() => r("lent"), (o.duree ?? dureeReception)(taille)); });
  const recu = new Promise<unknown>((r) => recevoir(req, res, (err?: unknown) => r(err ?? null)));
  // Sans taille annoncée, l'envoi s'arrête dès que la limite est passée, sans attendre sa fin.
  let octets = 0;
  const depasse = new Promise<"gros">((r) => { req.on("data", (d: Buffer) => { if ((octets += d.length) > limite) r("gros"); }); });
  const issue = await Promise.race([recu, lent, depasse]).finally(() => clearTimeout(minuterie));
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
