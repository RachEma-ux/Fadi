/**
 * Préparation et remise de l'export personnel : le mot de passe donne un billet, le billet donne l'archive, une seule fois.
 *
 * - une place n'est prise que pendant la préparation, au rythme du serveur. Quand tout est pris, les demandes attendent
 *   leur tour dans l'ordre d'arrivée, connexion ouverte ; une adresse n'a qu'une préparation à la fois, longue ou non.
 *   Derrière une préparation de sa propre adresse, une demande garde son tour tant que cette préparation avance ;
 * - une archive prête ou en cours d'envoi ne tient aucune place : elle occupe du disque, borné par archive et au total. S'il
 *   manque, une archive que personne ne prend est effacée, puis l'envoi le plus lent est coupé, une fois `GARANTIE_MS` passé ;
 * - une seule archive par compte, et un envoi avance d'au moins 1 Mio par minute ;
 * - le fichier est retiré du disque dès qu'il est ouvert. Seule une préparation interrompue par un arrêt brutal laisse
 *   quelque chose : `menageExports`, au démarrage du serveur, l'efface ;
 * - la préparation et l'envoi ont chacun une durée totale.
 *
 * L'état vit dans ce processus : un billet ne vaut plus rien après un redémarrage.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { chmod, lstat, mkdir, mkdtemp, open, readdir, rm, statfs, type FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { sha256Hex } from "../security/tokens.js";
import { ecrireExportCompte } from "./export.js";

/** Préparations récentes simultanées ; au-delà de `GARANTIE_MS`, une préparation longue ne ferme plus la place aux autres. */
export const PREPARATIONS_MAX = 2;
export const PREPARATIONS_LONGUES_MAX = 4;
/** L'écran télécharge dès qu'il reçoit le billet. */
export const BILLET_MS = 30_000;
/** Temps laissé à l'écran pour commencer ; au-delà, l'archive cède son disque s'il en manque. */
export const PRISE_MS = 10_000;
/** Temps assuré à un envoi, même lent, quand le disque manque. */
export const GARANTIE_MS = 2 * 60_000;
/** Attente de son tour, au plus, sans que rien n'avance devant ; ensuite, la demande est refusée. */
export const ATTENTE_MS = 3 * 60_000;
export const EN_ATTENTE_PAR_ADRESSE = 2;
export const EN_ATTENTE_MAX = 100;
const RELANCE_MS = 1000;
/** Durée totale d'une préparation. */
export const PREPARATION_MS = 15 * 60_000;
/** Attente conseillée à qui trouve la place prise. */
export const ATTENTE_S = 60;
export const LIMITES_ENVOI = { periodeMs: 60_000, octetsParPeriode: 1024 * 1024, totalMs: 60 * 60_000 } as const;
const MIO = 1024 * 1024;
/** Disque : au plus `total` pour toutes les archives, `archive` pour une seule, et `libre` laissé au reste du serveur. */
export const LIMITES_DISQUE = { total: 8192 * MIO, archive: 2_000_000_000, bloc: 16 * MIO, libre: 2048 * MIO } as const;
export type LimitesDisque = { readonly [k in keyof typeof LIMITES_DISQUE]: number };
export interface LimitesEnvoi { readonly periodeMs: number; readonly octetsParPeriode: number; readonly totalMs: number }

const RACINE = join(tmpdir(), "fadi-exports");

type Archive = { fichier: FileHandle; taille: number; date: Date };
/** `disque` : octets réservés, puis taille réelle de l'archive. */
type Etat = { depuis: number; disque: number } & (
  /** `avance` : dernier signe de vie (lignes lues, octets écrits). */
  | { etat: "preparation"; adresse: string; avance: number }
  | { etat: "envoi"; octets: number; cede: boolean; couper: () => void }
  | { etat: "prete"; archive: Archive; session: string; empreinte: string; echeance: NodeJS.Timeout });
const etats = new Map<string, Etat>();
/** Où en est une demande : retenue par un export de la même connexion, par ceux des autres, ou en préparation. */
export type SuiviExport = "connexion" | "serveur" | "preparation";
type Demande = { compte: string; adresse: string; fin: number; attenteMs: number; dite?: SuiviExport; dire: (suivi: SuiviExport) => void; abandon: () => boolean; repondre: (obtenue: boolean) => void };
const file: Demande[] = [];
let relance: NodeJS.Timeout | undefined;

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

async function ecrire(compte: string, date: Date, abandon: () => boolean, reserver: (taille: number) => Promise<void>): Promise<Archive> {
  await mkdir(RACINE, { recursive: true, mode: 0o700 });
  // Le dossier temporaire est commun à la machine : un dossier posé là par un autre utilisateur est refusé.
  const racine = await lstat(RACINE);
  if (!racine.isDirectory() || (process.getuid && racine.uid !== process.getuid())) throw new Error("dossier d'export non sûr");
  // Le sien, mais ouvert à d'autres : refermé, sinon plus aucun export ne passerait.
  if ((racine.mode & 0o077) !== 0) await chmod(RACINE, 0o700);
  const dossier = await mkdtemp(join(RACINE, `${process.pid}-`));
  let archive: Archive | undefined;
  try {
    const chemin = join(dossier, "export.zip");
    const { taille } = await ecrireExportCompte(compte, chemin, date, abandon, reserver);
    archive = { fichier: await open(chemin, "r"), taille, date };
  } finally {
    // Une archive qu'on ne peut pas retirer du disque n'est pas remise.
    await rm(dossier, { recursive: true, force: true }).catch(async (e: unknown) => { await fermer(archive); throw e; });
  }
  return archive;
}

/** Ferme une archive ; une panne ici ne concerne plus personne et ne doit pas arrêter le serveur. */
async function fermer(archive: Archive | null | undefined): Promise<void> {
  await archive?.fichier.close().catch((e: unknown) => {
    // eslint-disable-next-line no-console
    console.error(JSON.stringify({ level: "error", message: "Export personnel : fermeture d'une archive impossible.", detail: (e as Error).name }));
  });
}

function retirer(compte: string): Archive | null {
  const e = etats.get(compte);
  if (e?.etat !== "prete") return null;
  clearTimeout(e.echeance);
  etats.delete(compte);
  return e.archive;
}

export type RefusExport = "compte" | "serveur" | "disque" | "taille";
class DisqueRefuse extends Error {
  constructor(readonly refus: "disque" | "taille") { super(refus); }
}
/** Le disque plein malgré la réserve : un autre programme l'a pris entre-temps. */
const disquePlein = (e: unknown) => ["ENOSPC", "EDQUOT"].includes((e as NodeJS.ErrnoException | null)?.code ?? "");

/** Libère du disque : l'archive jamais prise la plus ancienne, sinon l'envoi le plus lent hors garantie. */
function cederDisque(maintenant: number): void {
  // Une coupure déjà demandée va en rendre.
  if ([...etats.values()].some((e) => e.etat === "envoi" && e.cede)) return;
  let prete: { compte: string; depuis: number } | undefined;
  let lent: { envoi: Extract<Etat, { etat: "envoi" }>; debit: number } | undefined;
  for (const [compte, e] of etats) {
    const age = maintenant - e.depuis;
    if (e.etat === "prete" && age >= PRISE_MS && (!prete || e.depuis < prete.depuis)) prete = { compte, depuis: e.depuis };
    if (e.etat === "envoi" && age >= GARANTIE_MS && (!lent || e.octets / age < lent.debit)) lent = { envoi: e, debit: e.octets / age };
  }
  if (prete) void fermer(retirer(prete.compte));
  else if (lent) {
    lent.envoi.cede = true;
    lent.envoi.couper();
  }
}

/** Réserve par blocs le disque d'une archive en cours d'écriture ; attend qu'il s'en libère, jusqu'à `ATTENTE_MS`. */
function reserverDisque(e: Etat, limites: LimitesDisque, attenteMs: number, abandon: () => boolean) {
  return async (taille: number): Promise<void> => {
    if (taille <= e.disque) return;
    if (taille > limites.archive) throw new DisqueRefuse("taille");
    const voulu = Math.min(limites.archive, Math.ceil(taille / limites.bloc) * limites.bloc);
    const fin = Date.now() + attenteMs;
    for (;;) {
      const { bavail, bsize } = await statfs(RACINE);
      const pris = [...etats.values()].reduce((n, x) => n + x.disque, 0);
      if (pris - e.disque + voulu <= limites.total && bavail * bsize - (voulu - e.disque) >= limites.libre) {
        e.disque = voulu;
        return;
      }
      if (abandon() || Date.now() >= fin) throw new DisqueRefuse("disque");
      cederDisque(Date.now());
      await new Promise((suite) => { setTimeout(suite, RELANCE_MS); });
    }
  };
}

/** La préparation en cours pour cette adresse ; au-delà de sa durée totale, une préparation bloquée ne retient plus personne. */
const preparationDe = (adresse: string, maintenant: number) =>
  [...etats.values()].flatMap((e) => (e.etat === "preparation" && e.adresse === adresse && maintenant - e.depuis <= PREPARATION_MS ? [e] : []))[0];

/** Une préparation peut-elle commencer pour cette demande ? */
function placeLibre({ adresse }: Demande, maintenant: number): boolean {
  const preparations = [...etats.values()].flatMap((e) => (e.etat === "preparation" ? [e] : []));
  const recentes = preparations.filter((e) => maintenant - e.depuis < GARANTIE_MS);
  return !preparationDe(adresse, maintenant) && recentes.length < PREPARATIONS_MAX && preparations.length < PREPARATIONS_LONGUES_MAX;
}

/** Sert la file dans l'ordre d'arrivée ; une demande que sa seule adresse retient ne bloque pas les suivantes. */
function distribuer(): void {
  const maintenant = Date.now();
  for (const d of [...file]) {
    const partie = d.abandon();
    const devant = preparationDe(d.adresse, maintenant);
    // L'attente repart de chaque avancée de la préparation qui retient la demande, et court dès que celle-ci s'arrête.
    if (devant) d.fin = Math.max(d.fin, devant.avance + d.attenteMs);
    const obtenue = !partie && placeLibre(d, maintenant);
    if (!obtenue && !partie && maintenant < d.fin) {
      const suivi = devant ? "connexion" : "serveur";
      if (d.dite !== suivi) d.dire(d.dite = suivi);
      continue;
    }
    file.splice(file.indexOf(d), 1);
    d.repondre(obtenue);
  }
  if (file.length > 0) relance ??= setInterval(distribuer, RELANCE_MS).unref();
  else {
    clearInterval(relance);
    relance = undefined;
  }
}

function liberer(compte: string): void {
  etats.delete(compte);
  distribuer();
}

/**
 * Attend son tour, prépare l'archive du compte et rend son billet, lié à la session ; une archive prête et jamais prise est
 * remplacée. `dire` reçoit chaque changement de l'attente, puis le début de la préparation.
 */
export async function preparerExport(compte: string, session: string, adresse: string, date: Date, abandon: () => boolean, attenteMs = ATTENTE_MS, disque: LimitesDisque = LIMITES_DISQUE, dire: (suivi: SuiviExport) => void = () => undefined): Promise<{ billet: string } | { refus: RefusExport }> {
  const occupe = () => { const e = etats.get(compte); return e !== undefined && e.etat !== "prete"; };
  if (occupe() || file.some((d) => d.compte === compte)) return { refus: "compte" };
  if (file.length >= EN_ATTENTE_MAX || file.filter((d) => d.adresse === adresse).length >= EN_ATTENTE_PAR_ADRESSE) return { refus: "serveur" };
  const tour = await new Promise<{ refus: RefusExport } | { ancienne: Archive | null; place: Extract<Etat, { etat: "preparation" }> }>((resolve) => {
    file.push({
      compte, adresse, abandon, attenteMs, dire, fin: Date.now() + attenteMs,
      // La place est prise dans le même tour de boucle que la décision, sinon deux demandes l'obtiendraient.
      repondre: (obtenue) => {
        // Pendant l'attente, l'ancienne archive du compte a pu commencer à partir.
        if (!obtenue || occupe()) return resolve({ refus: obtenue ? "compte" : "serveur" });
        const ancienne = retirer(compte);
        const place = { etat: "preparation" as const, adresse, depuis: Date.now(), avance: Date.now(), disque: 0 };
        etats.set(compte, place);
        resolve({ ancienne, place });
      },
    });
    distribuer();
  });
  if ("refus" in tour) return tour;
  const fin = Date.now() + PREPARATION_MS;
  try {
    dire("preparation");
    await fermer(tour.ancienne);
    const { place } = tour;
    const arret = () => abandon() || Date.now() > fin;
    const reserver = reserverDisque(place, disque, attenteMs, arret);
    // Attendre du disque n'est pas avancer : le signe de vie vient après la réserve, et de chaque lot lu.
    const archive = await ecrire(compte, date, () => { place.avance = Date.now(); return arret(); }, async (taille) => { await reserver(taille); place.avance = Date.now(); });
    const billet = randomBytes(32).toString("base64url");
    const echeance = setTimeout(() => { void oublierExport(compte); }, BILLET_MS);
    echeance.unref();
    etats.set(compte, { etat: "prete", depuis: Date.now(), disque: archive.taille, archive, session, empreinte: sha256Hex(billet), echeance });
    distribuer();
    return { billet };
  } catch (e) {
    liberer(compte);
    if (e instanceof DisqueRefuse) return { refus: e.refus };
    if (disquePlein(e)) return { refus: "disque" };
    throw e;
  }
}

/** Abandonne une archive prête que personne ne viendra chercher. */
export async function oublierExport(compte: string): Promise<void> {
  await fermer(retirer(compte));
}

/** Consomme le billet. `null` : inconnu, déjà servi, échu, ou d'une autre session ; l'archive d'un autre billet reste. */
export function prendreExport(compte: string, session: string, billet: string): Archive | null {
  const e = etats.get(compte);
  if (e?.etat !== "prete" || e.session !== session) return null;
  if (!timingSafeEqual(Buffer.from(e.empreinte), Buffer.from(sha256Hex(billet)))) return null;
  const archive = retirer(compte);
  etats.set(compte, { etat: "envoi", depuis: Date.now(), disque: archive?.taille ?? 0, octets: 0, cede: false, couper: () => undefined });
  return archive;
}

export class EnvoiInterrompu extends Error {}

/** Appelle `avant` (journal, en-têtes), envoie l'archive prise, puis efface l'archive ; coupe un client qui ne lit plus. */
export async function envoyerExport(compte: string, archive: Archive, vers: Writable, avant: () => Promise<unknown>, limites: LimitesEnvoi = LIMITES_ENVOI): Promise<void> {
  const minuteries: NodeJS.Timeout[] = [];
  const e = etats.get(compte);
  const envoi = e?.etat === "envoi" ? e : null;
  try {
    await avant();
    if (envoi?.cede) throw new EnvoiInterrompu();
    const flux = archive.fichier.createReadStream();
    // Le signal coupe aussi la réponse : le fichier lu en entier, un client peut encore retenir les derniers octets.
    const arret = new AbortController();
    const couper = () => arret.abort();
    if (envoi) envoi.couper = couper;
    let periode = 0;
    // Débit minimal : garder la connexion ouverte en lisant au compte-gouttes ne tient pas la place.
    minuteries.push(setInterval(() => { if (periode < limites.octetsParPeriode) couper(); periode = 0; }, limites.periodeMs), setTimeout(couper, limites.totalMs));
    try {
      await pipeline(flux, async function* (source: AsyncIterable<Buffer>) {
        for await (const morceau of source) {
          periode += morceau.length;
          if (envoi) envoi.octets += morceau.length;
          yield morceau;
        }
      }, vers, { signal: arret.signal });
    } catch (err) {
      throw arret.signal.aborted ? new EnvoiInterrompu() : err;
    }
  } finally {
    minuteries.forEach((m) => clearTimeout(m));
    // Le disque n'est rendu qu'une fois le fichier fermé.
    await fermer(archive);
    etats.delete(compte);
  }
}
