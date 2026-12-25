/**
 * Réception d'une demande qui porte le dessin d'une Planche. Jusqu'à `CORPS_LEGER`, la lecture JSON ordinaire. Au-delà :
 *  - la place se prend avant de recevoir le corps : une demande lourde à la fois par compte, les deux suivantes attendent
 *    sans rien envoyer, une de plus est refusée ; l'ensemble des corps reçus est borné pour tout le serveur ;
 *  - le corps reste en octets (`req.body` est un `Buffer`) : la route le lit par `lireDessin`, dans un processus séparé ;
 *  - les dessins lourds se lisent et s'écrivent un à la fois pour tout le serveur. Un envoi lent ne tient pas ce tour, et
 *    un compte n'y a jamais qu'une demande : les autres comptes n'attendent pas derrière toutes les siennes.
 * Tout est rendu avec la réponse, ou, si le client part avant, à la fin réelle de ce que sa demande faisait faire. Une attente trop longue répond 503, la demande est à refaire.
 *
 * Les autres envois lourds (fichiers rangés tels quels, imports) suivent la même règle (`EnvoiLourd`) et la même borne
 * commune, dont ils n'occupent qu'une part (`OCTETS_ENVOIS`) ; leurs places par compte sont à part. Un long envoi ne
 * retient donc l'enregistrement d'un dessin ni du même compte, ni d'un autre.
 */
import { promisify } from "node:util";
import { gunzip, type ZlibOptions } from "node:zlib";
import express, { type Request, type RequestHandler, type Response } from "express";
import { BORNES_PLANCHE_SERVEUR } from "@parcours/sandbox-planche-model";
import { DessinOccupe, finDesTravaux, illisible, tenirPlace } from "./dessin-a-part.js";
import { aTourDeRole, ATTENTE_MAX_MS, EtudeOccupee } from "./rendre-la-main.js";

export const CORPS_LEGER = 4 * 1024 * 1024;
/** Demandes lourdes d'un même compte admises à attendre la sienne en cours. */
export const ATTENTE_PAR_COMPTE = 2;
/** Octets des corps lourds reçus ou attendus ensemble, tous comptes réunis. */
export const OCTETS_ENSEMBLE = 160 * 1024 * 1024;
/** Part que les envois autres que des dessins peuvent en prendre : le reste attend toujours un dessin, si longs que soient ces envois. */
export const OCTETS_ENVOIS = 110 * 1024 * 1024;
/** Un envoi muet depuis ce temps, ou plus long que `RECEPTION_MAX_MS` (en proportion au-delà du poids d'un dessin), est coupé : il rend sa place. */
const SILENCE_MS = 20_000, RECEPTION_MAX_MS = 5 * 60_000;
/** Octets admis pour un dessin d'au plus `dessin` octets et ce qui l'accompagne (nom, version, opérations). */
export const limiteCorpsPlanche = (dessin: number = BORNES_PLANCHE_SERVEUR.octets): number => dessin + BORNES_PLANCHE_SERVEUR.enveloppe;

const MESSAGE_COMPTE = "Vos enregistrements précédents ne sont pas finis. Rien n'a été enregistré : réessayez dans un instant.";

const tropLourd = () => Object.assign(new Error("corps trop lourd"), { type: "entity.too.large", status: 413 });
const decompresser = promisify<Buffer, ZlibOptions, Buffer>(gunzip);
const leger = express.json({ limit: CORPS_LEGER });

const comptes = new Map<string, (() => void)[]>();
let octetsEnsemble = 0, octetsEnvois = 0;

const rendreCompte = (compte: string) => {
  const suivant = comptes.get(compte)!.shift();
  // La place passe directement à la demande suivante du même compte.
  if (suivant) suivant();
  else comptes.delete(compte);
};
/** Place du compte : `false` si trop de ses demandes attendent déjà ou si l'attente est trop longue. */
async function prendreCompte(compte: string, res: Response): Promise<boolean> {
  const attente = comptes.get(compte);
  if (!attente) {
    comptes.set(compte, []);
    return true;
  }
  if (attente.length >= ATTENTE_PAR_COMPTE) return false;
  return new Promise<boolean>((passer) => {
    const renoncer = () => {
      const i = attente.indexOf(tour);
      if (i < 0) return;
      attente.splice(i, 1);
      clearTimeout(minuterie);
      passer(false);
    };
    const minuterie = setTimeout(renoncer, ATTENTE_MAX_MS);
    res.once("close", renoncer);
    const tour = () => {
      clearTimeout(minuterie);
      res.off("close", renoncer);
      passer(true);
    };
    attente.push(tour);
  });
}

/** Remplace les octets reçus par l'objet JSON qu'ils portent, marque d'ordre des octets retirée (fichier réenregistré sous Windows) ; rend l'erreur s'ils n'en portent pas. */
function lireSurPlace(req: Request): Error | undefined {
  const recu = req.body as Buffer;
  req.body = undefined;
  try {
    const v: unknown = JSON.parse(new TextDecoder().decode(recu));
    if (typeof v !== "object" || v === null) throw new SyntaxError();
    req.body = v;
    return undefined;
  } catch {
    return illisible();
  }
}

/**
 * Un envoi lourd autre qu'un dessin. `fichier` : octets gardés tels quels, quel que soit le type annoncé ; `objet` : JSON
 * lu ici, un à la fois ; `a-part` : JSON que la route confie à `lireDessin`. `toutType` : un JSON annoncé sous un autre type est lu aussi.
 */
export interface EnvoiLourd { readonly contenu: "fichier" | "objet" | "a-part"; readonly toutType?: boolean }

/** `limite` : octets du corps une fois décompressé, lue seulement pour un corps lourd. */
export function corpsPlanche(limite: (req: Request) => number | Promise<number> = () => limiteCorpsPlanche(), envoi?: EnvoiLourd): RequestHandler {
  const type = envoi?.contenu === "fichier" || envoi?.toutType ? () => true : "application/json";
  const petit = envoi?.contenu === "fichier" ? express.raw({ type, limit: CORPS_LEGER, inflate: false }) : envoi ? express.json({ type, limit: CORPS_LEGER }) : leger;
  return async (req, res, next) => {
    const annonce = Number(req.headers["content-length"] ?? 0);
    const codage = (req.headers["content-encoding"] ?? "").trim().toLowerCase().replace(/^identity$/, ""), connu = !req.headers["transfer-encoding"];
    if (!codage && connu && annonce <= CORPS_LEGER) return petit(req, res, next);
    const max = await limite(req);
    // Trop lourd dès l'annonce : aucune place prise, rien n'est reçu.
    if (connu && annonce > max) return next(tropLourd());
    if (codage && codage !== "gzip" && codage !== "x-gzip") return next(Object.assign(new Error("codage du corps non pris en charge"), { type: "encoding.unsupported", status: 415 }));
    const occuper = (n: number) => { octetsEnsemble += n; if (envoi) octetsEnvois += n; };
    const libres = () => Math.min(OCTETS_ENSEMBLE - octetsEnsemble, envoi ? OCTETS_ENVOIS - octetsEnvois : Infinity);
    const compte = envoi ? `${req.user!.id} envoi` : req.user!.id;
    if (!(await prendreCompte(compte, res))) {
      if (!res.destroyed) res.status(429).set("Retry-After", "5").json({ error: "enregistrement_en_cours", message: MESSAGE_COMPTE });
      return;
    }
    if (res.destroyed) return rendreCompte(compte);
    // Un corps dont la taille n'est pas annoncée compte pour la plus grande admise.
    let reserves = connu ? annonce : max;
    if (reserves > libres()) {
      rendreCompte(compte);
      return next(new DessinOccupe());
    }
    occuper(reserves);
    let rendu = false;
    res.once("close", () => {
      rendu = true;
      void finDesTravaux(req).then(() => { req.body = undefined; occuper(-reserves); rendreCompte(compte); });
    });
    // Le corps compressé est reçu tel quel et compte pour ce qu'il pèse ; il se décompresse ensuite, un à la fois.
    delete req.headers["content-encoding"];
    const couper = () => { req.destroy(); };
    const trop = setTimeout(couper, RECEPTION_MAX_MS * Math.max(1, max / limiteCorpsPlanche()));
    req.setTimeout(SILENCE_MS, couper);
    express.raw({ type, limit: max })(req, res, async (err?: unknown) => {
      clearTimeout(trop);
      req.setTimeout(0);
      if (err || !Buffer.isBuffer(req.body)) return next(err);
      if (codage) {
        try {
          const recu = req.body;
          req.body = undefined;
          await tenirPlace(req, aTourDeRole("planche-decompression", async () => {
            if (rendu) return;
            // Le contenu décompressé prend sa place avant d'exister : la borne commune tient, quoi que cache un petit corps.
            const place = Math.min(max, libres());
            if (place <= 0) throw new DessinOccupe();
            occuper(place);
            reserves += place;
            const lu = await decompresser(recu, { maxOutputLength: place }).catch((e: { code?: string }) => { throw e.code === "ERR_BUFFER_TOO_LARGE" && place < max ? new DessinOccupe() : e; });
            occuper(lu.length - reserves);
            reserves = lu.length;
            req.body = lu;
          }));
          if (rendu) return;
        } catch (e) {
          req.body = undefined;
          return next(e instanceof EtudeOccupee || e instanceof DessinOccupe ? new DessinOccupe() : (e as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" ? tropLourd() : illisible());
        }
      }
      if (envoi?.contenu === "fichier") return next();
      if (req.body.length <= CORPS_LEGER) {
        // Peu de chose une fois décompressé : lu sur place, sans attendre les dessins lourds.
        return next(lireSurPlace(req));
      }
      if (envoi?.contenu === "objet") {
        // Un seul lu à la fois ; la suite de la route ne retient pas les dessins des autres comptes.
        aTourDeRole("planche-lourde", async () => (res.destroyed ? undefined : lireSurPlace(req))).then((e) => { if (!res.destroyed) next(e); }, (e) => next(e instanceof EtudeOccupee ? new DessinOccupe() : e));
        return;
      }
      aTourDeRole("planche-lourde", () => new Promise<void>((libre) => {
        if (res.destroyed) return libre();
        res.once("close", () => void finDesTravaux(req).then(libre));
        next();
      })).catch((e) => next(e instanceof EtudeOccupee ? new DessinOccupe() : e));
    });
  };
}
