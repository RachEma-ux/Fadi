/**
 * Préparation et remise de l'export personnel : le mot de passe donne un billet, le billet donne l'archive, une seule fois.
 *
 * - une seule archive par compte, et un nombre borné pour tout le serveur : préparées, prêtes et en cours d'envoi ;
 * - la place de préparation se libère dès que l'archive est prête : un client lent ne bloque que son propre compte ;
 * - le fichier est retiré du disque dès qu'il est ouvert. Seule une préparation interrompue par un arrêt brutal laisse
 *   quelque chose : `menageExports`, au démarrage du serveur, l'efface ;
 * - l'envoi s'arrête sans progrès, et au bout d'une durée totale.
 *
 * L'état vit dans ce processus : un billet ne vaut plus rien après un redémarrage.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, mkdtemp, open, readdir, rm, type FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { sha256Hex } from "../security/tokens.js";
import { ecrireExportCompte } from "./export.js";

export const PREPARATIONS_MAX = 2;
export const ARCHIVES_MAX = 6;
export const BILLET_MS = 2 * 60_000;
/** Attente conseillée à qui trouve la place prise. */
export const ATTENTE_S = 60;
export const LIMITES_ENVOI = { sansProgresMs: 60_000, totalMs: 60 * 60_000 } as const;

const RACINE = join(tmpdir(), "fadi-exports");

type Archive = { fichier: FileHandle; taille: number; date: Date };
type Etat =
  | { etat: "preparation" | "envoi" }
  | { etat: "prete"; archive: Archive; session: string; empreinte: string; echeance: NodeJS.Timeout };
const etats = new Map<string, Etat>();

const vivant = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
};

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

/** Prépare l'archive du compte et rend son billet, lié à la session ; une archive prête et jamais prise est remplacée. */
export async function preparerExport(compte: string, session: string, date: Date, abandon: () => boolean): Promise<{ billet: string } | { refus: RefusExport }> {
  const avant = etats.get(compte);
  if (avant && avant.etat !== "prete") return { refus: "compte" };
  const autres = [...etats].filter(([c]) => c !== compte).map(([, e]) => e);
  if (autres.length >= ARCHIVES_MAX || autres.filter((e) => e.etat === "preparation").length >= PREPARATIONS_MAX) return { refus: "serveur" };
  const ancienne = retirer(compte);
  etats.set(compte, { etat: "preparation" });
  try {
    await ancienne?.fichier.close();
    const archive = await ecrire(compte, date, abandon);
    const billet = randomBytes(32).toString("base64url");
    const echeance = setTimeout(() => { void retirer(compte)?.fichier.close(); }, BILLET_MS);
    echeance.unref();
    etats.set(compte, { etat: "prete", archive, session, empreinte: sha256Hex(billet), echeance });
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
  etats.set(compte, { etat: "envoi" });
  return archive;
}

export class EnvoiInterrompu extends Error {}

/** Appelle `avant` (journal, en-têtes), envoie l'archive prise, puis rend la place du compte ; coupe un client qui ne lit plus. */
export async function envoyerExport(compte: string, archive: Archive, vers: Writable, avant: () => Promise<unknown>, limites: { sansProgresMs: number; totalMs: number } = LIMITES_ENVOI): Promise<void> {
  const minuteries: NodeJS.Timeout[] = [];
  try {
    await avant();
    const flux = archive.fichier.createReadStream();
    const couper = () => flux.destroy(new EnvoiInterrompu());
    const progres = setTimeout(couper, limites.sansProgresMs);
    minuteries.push(progres, setTimeout(couper, limites.totalMs));
    await pipeline(flux, async function* (source: AsyncIterable<Buffer>) {
      for await (const morceau of source) {
        progres.refresh();
        yield morceau;
      }
    }, vers);
  } finally {
    minuteries.forEach(clearTimeout);
    etats.delete(compte);
    await archive.fichier.close().catch(() => undefined);
  }
}
