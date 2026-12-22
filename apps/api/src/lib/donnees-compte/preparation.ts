/**
 * Préparation et remise de l'export personnel : le mot de passe donne un billet, le billet donne l'archive, une seule fois.
 *
 * - une seule archive par compte, et un nombre borné pour tout le serveur : préparées, prêtes et en cours d'envoi ;
 * - ces places ne se réservent pas : une archive prête que personne ne prend cède la sienne, une adresse n'en tient que deux,
 *   dont une en préparation, et un envoi doit avancer d'au moins 1 Mio par minute ;
 * - le fichier est retiré du disque dès qu'il est ouvert. Seule une préparation interrompue par un arrêt brutal laisse
 *   quelque chose : `menageExports`, au démarrage du serveur, l'efface ;
 * - la préparation et l'envoi ont chacun une durée totale.
 *
 * L'état vit dans ce processus : un billet ne vaut plus rien après un redémarrage.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { lstat, mkdir, mkdtemp, open, readdir, rm, type FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { sha256Hex } from "../security/tokens.js";
import { ecrireExportCompte } from "./export.js";

export const PREPARATIONS_MAX = 2;
export const ARCHIVES_MAX = 6;
export const PLACES_PAR_ADRESSE = 2;
/** L'écran télécharge dès qu'il reçoit le billet. */
export const BILLET_MS = 30_000;
/** Temps laissé à l'écran pour commencer ; au-delà, l'archive cède sa place si le serveur est plein. */
export const PRISE_MS = 10_000;
/** Durée totale d'une préparation. */
export const PREPARATION_MS = 15 * 60_000;
/** Attente conseillée à qui trouve la place prise. */
export const ATTENTE_S = 60;
export const LIMITES_ENVOI = { periodeMs: 60_000, octetsParPeriode: 1024 * 1024, totalMs: 60 * 60_000 } as const;
export interface LimitesEnvoi { readonly periodeMs: number; readonly octetsParPeriode: number; readonly totalMs: number }

const RACINE = join(tmpdir(), "fadi-exports");

type Archive = { fichier: FileHandle; taille: number; date: Date };
type Etat = { adresse: string } & (
  | { etat: "preparation" | "envoi" }
  | { etat: "prete"; depuis: number; archive: Archive; session: string; empreinte: string; echeance: NodeJS.Timeout });
const etats = new Map<string, Etat>();

const vivant = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
};

/** Adresse comptée : en IPv6, le réseau /64 entier, dont un seul abonné dispose. */
export function reseau(ip: string | null): string {
  if (!ip) return "";
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (v4) return v4;
  const [debut = "", fin] = ip.toLowerCase().split("::");
  const tete = debut ? debut.split(":") : [];
  const queue = fin ? fin.split(":") : [];
  const groupes = fin === undefined ? tete : [...tete, ...Array<string>(Math.max(0, 8 - tete.length - queue.length)).fill("0"), ...queue];
  return groupes.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

/** Efface les restes d'un processus arrêté. À appeler au démarrage, avant la première demande. */
export async function menageExports(): Promise<number> {
  let n = 0;
  for (const nom of await readdir(RACINE).catch(() => [])) {
    const pid = Number(/^(\d+)-/.exec(nom)?.[1]);
    // Après un redémarrage de conteneur, le nouveau processus porte souvent le numéro de l'ancien.
    if (pid && pid !== process.pid && vivant(pid)) continue;
    await rm(join(RACINE, nom), { recursive: true, force: true });
    n++;
  }
  return n;
}

async function ecrire(compte: string, date: Date, abandon: () => boolean): Promise<Archive> {
  await mkdir(RACINE, { recursive: true, mode: 0o700 });
  // Le dossier temporaire est commun à la machine : un dossier posé là par un autre utilisateur est refusé.
  const racine = await lstat(RACINE);
  if (!racine.isDirectory() || (process.getuid && racine.uid !== process.getuid()) || (racine.mode & 0o077) !== 0) throw new Error("dossier d'export non sûr");
  const dossier = await mkdtemp(join(RACINE, `${process.pid}-`));
  try {
    const chemin = join(dossier, "export.zip");
    const { taille } = await ecrireExportCompte(compte, chemin, date, abandon);
    return { fichier: await open(chemin, "r"), taille, date };
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
}

function retirer(compte: string): Archive | null {
  const e = etats.get(compte);
  if (e?.etat !== "prete") return null;
  clearTimeout(e.echeance);
  etats.delete(compte);
  return e.archive;
}

export type RefusExport = "compte" | "serveur";

/** Rend une place tenue par une archive que son écran n'a pas prise à temps, la plus ancienne d'abord. */
function cederPlace(maintenant: number): boolean {
  let plus: { compte: string; depuis: number } | undefined;
  for (const [compte, e] of etats) if (e.etat === "prete" && maintenant - e.depuis >= PRISE_MS && (!plus || e.depuis < plus.depuis)) plus = { compte, depuis: e.depuis };
  if (!plus) return false;
  void retirer(plus.compte)?.fichier.close();
  return true;
}

/** Prépare l'archive du compte et rend son billet, lié à la session ; une archive prête et jamais prise est remplacée. */
export async function preparerExport(compte: string, session: string, adresse: string, date: Date, abandon: () => boolean): Promise<{ billet: string } | { refus: RefusExport }> {
  const avant = etats.get(compte);
  if (avant && avant.etat !== "prete") return { refus: "compte" };
  const autres = () => [...etats].filter(([c]) => c !== compte).map(([, e]) => e);
  const voisins = autres().filter((e) => e.adresse === adresse);
  if (voisins.length >= PLACES_PAR_ADRESSE || voisins.some((e) => e.etat === "preparation")) return { refus: "serveur" };
  if (autres().filter((e) => e.etat === "preparation").length >= PREPARATIONS_MAX) return { refus: "serveur" };
  if (autres().length >= ARCHIVES_MAX && !cederPlace(Date.now())) return { refus: "serveur" };
  const ancienne = retirer(compte);
  etats.set(compte, { etat: "preparation", adresse });
  const fin = Date.now() + PREPARATION_MS;
  try {
    await ancienne?.fichier.close();
    const archive = await ecrire(compte, date, () => abandon() || Date.now() > fin);
    const billet = randomBytes(32).toString("base64url");
    const echeance = setTimeout(() => { void retirer(compte)?.fichier.close(); }, BILLET_MS);
    echeance.unref();
    etats.set(compte, { etat: "prete", adresse, depuis: Date.now(), archive, session, empreinte: sha256Hex(billet), echeance });
    return { billet };
  } catch (e) {
    etats.delete(compte);
    throw e;
  }
}

/** Abandonne une archive prête que personne ne viendra chercher. */
export async function oublierExport(compte: string): Promise<void> {
  await retirer(compte)?.fichier.close();
}

/** Consomme le billet. `null` : inconnu, déjà servi, échu, ou d'une autre session ; l'archive d'un autre billet reste. */
export function prendreExport(compte: string, session: string, billet: string): Archive | null {
  const e = etats.get(compte);
  if (e?.etat !== "prete" || e.session !== session) return null;
  if (!timingSafeEqual(Buffer.from(e.empreinte), Buffer.from(sha256Hex(billet)))) return null;
  const archive = retirer(compte);
  etats.set(compte, { etat: "envoi", adresse: e.adresse });
  return archive;
}

export class EnvoiInterrompu extends Error {}

/** Appelle `avant` (journal, en-têtes), envoie l'archive prise, puis rend la place du compte ; coupe un client qui ne lit plus. */
export async function envoyerExport(compte: string, archive: Archive, vers: Writable, avant: () => Promise<unknown>, limites: LimitesEnvoi = LIMITES_ENVOI): Promise<void> {
  const minuteries: NodeJS.Timeout[] = [];
  try {
    await avant();
    const flux = archive.fichier.createReadStream();
    const couper = () => flux.destroy(new EnvoiInterrompu());
    let periode = 0;
    // Débit minimal : garder la connexion ouverte en lisant au compte-gouttes ne tient pas la place.
    minuteries.push(setInterval(() => { if (periode < limites.octetsParPeriode) couper(); periode = 0; }, limites.periodeMs), setTimeout(couper, limites.totalMs));
    await pipeline(flux, async function* (source: AsyncIterable<Buffer>) {
      for await (const morceau of source) {
        periode += morceau.length;
        yield morceau;
      }
    }, vers);
  } finally {
    minuteries.forEach((m) => clearTimeout(m));
    etats.delete(compte);
    await archive.fichier.close().catch(() => undefined);
  }
}
