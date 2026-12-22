/**
 * Lecture du corps d'une demande qui porte le dessin d'une Planche. Jusqu'à `CORPS_LEGER`, la lecture JSON ordinaire.
 * Au-delà, le corps est d'abord reçu tel quel, sans rien retenir ; puis les dessins lourds se lisent et s'écrivent un à
 * la fois : plusieurs arbres JSON de cette taille ensemble rempliraient la mémoire du serveur. La place est rendue avec
 * la réponse. Un envoi lent ne tient donc pas la place ; une attente trop longue répond 503, la demande est à refaire.
 */
import express, { type Request, type RequestHandler } from "express";
import { BORNES_PLANCHE_SERVEUR } from "@parcours/sandbox-planche-model";
import { aTourDeRole } from "./rendre-la-main.js";

export const CORPS_LEGER = 4 * 1024 * 1024;
/** Octets admis pour un dessin d'au plus `dessin` octets et ce qui l'accompagne (nom, version, opérations). */
export const limiteCorpsPlanche = (dessin: number = BORNES_PLANCHE_SERVEUR.octets): number => dessin + BORNES_PLANCHE_SERVEUR.enveloppe;

const leger = express.json({ limit: CORPS_LEGER });
const illisible = () => Object.assign(new SyntaxError("corps JSON illisible"), { type: "entity.parse.failed", status: 400 });

/** `limite` : octets du corps une fois décompressé, lue seulement pour un corps lourd. */
export function corpsPlanche(limite: (req: Request) => number | Promise<number> = () => limiteCorpsPlanche()): RequestHandler {
  return async (req, res, next) => {
    const annonce = Number(req.headers["content-length"] ?? 0);
    if (!req.headers["content-encoding"] && !req.headers["transfer-encoding"] && annonce <= CORPS_LEGER) return leger(req, res, next);
    const max = await limite(req);
    express.raw({ type: "application/json", limit: max })(req, res, (err?: unknown) => {
      if (err || !Buffer.isBuffer(req.body)) return next(err);
      const lire = () => {
        try {
          const v: unknown = JSON.parse((req.body as Buffer).toString("utf8"));
          if (typeof v !== "object" || v === null) throw illisible();
          req.body = v;
        } catch {
          req.body = undefined;
          return next(illisible());
        }
        // Un dessin lourd : la main est rendue aux autres demandes avant son contrôle par la route.
        setImmediate(next);
      };
      if (req.body.length <= CORPS_LEGER) return lire();
      aTourDeRole("planche-lourde", () => new Promise<void>((libre) => {
        if (res.destroyed) return libre();
        res.once("close", libre);
        lire();
      })).catch(next);
    });
  };
}
