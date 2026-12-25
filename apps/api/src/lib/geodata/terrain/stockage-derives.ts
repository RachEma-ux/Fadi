/**
 * Copie des dérivés et des exports de terrain dans le stockage objet (lot E28, fiche CE-06 / B6e, option « miroir »).
 *
 * `FADI_TERRAIN_DERIVES` :
 * - absent ou `volume` (défaut) : rien de ce module n'agit, le volume terrain reste le seul support ;
 * - `miroir` : le volume reste écrit et lu comme avant ; le travailleur terrain copie en plus, dans le compartiment privé
 *   de BD-9.1 (`FADI_S3_*`, obligatoires), les dérivés des versions et les exports prêts. Une configuration S3 absente
 *   ou incomplète est refusée avec le nom des variables.
 *
 * Aucune colonne nouvelle : l'état de la copie se relit à chaque passe en comparant les références en base (clé, taille,
 * empreinte) aux objets. Clé d'objet = `geodata_terrain/` + clé du volume : même version, même prise, même empreinte.
 *
 * - **Dépôt** : l'empreinte et la taille du fichier du volume sont relues et comparées à la base avant l'envoi ; un fichier
 *   altéré n'est jamais copié. L'objet n'existe donc qu'après la référence qui le cite (export « prêt » validé).
 * - **Purge** : mêmes états que sur le volume. L'objet d'un export expiré, en échec ou d'une prise remplacée part ; celui
 *   d'un export dont l'issue n'est pas écrite (« en attente ») est gardé. Un dérivé n'est jamais effacé ici, comme sur le
 *   volume : il suit la version source.
 * - **Droits** : le compartiment n'est jamais exposé. Un export n'est rendu que par la route de l'API, après les contrôles
 *   habituels (demandeur, échéance, source encore servie, droits `export` et `telechargement`).
 * - **Durée** : une échéance vaut pour toute la passe et accompagne chaque appel. Atteinte, elle coupe l'appel en cours ; le
 *   reste est compté en retard et la passe suivante reprend à ce fichier (`suite`), sinon les derniers ne seraient jamais vus.
 * - **Fichier illisible** : un fichier que le volume ne sait plus lire (disque, droits, clé hors format) est nommé et la passe
 *   continue ; il est relu à la passe suivante.
 * - **Refus** : un fichier refusé par le service est nommé et la passe continue. Plusieurs refus de suite sont une panne.
 * - **Panne** : elle arrête la passe, elle est rendue dans le bilan et journalisée ; le terrain continue sur le volume et la
 *   passe suivante reprend plus loin.
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { Pool, PoolClient } from "pg";
import { accord } from "@parcours/geodata-model";
import { ConfigStockageInvalide, lireConfigStockage, type ConfigS3 } from "../../stockage-objet/config.js";
import { FichierCorrompu, verificateurSha256, type PiloteObjet } from "../../stockage-objet/pilote.js";
import { creerClientS3, DEPOT_UNIQUE_MAX_OCTETS, piloteS3 } from "../../stockage-objet/s3.js";
import { ErreurStockage, type StockageTerrain } from "./stockage.js";

type Executeur = Pick<Pool | PoolClient, "query">;
type Env = Readonly<Record<string, string | undefined>>;

export const PREFIXE_OBJETS_TERRAIN = "geodata_terrain/";
/** Pause entre deux passes de contrôle quand rien n'a changé. */
export const PASSE_DERIVES_MS = 10 * 60 * 1000;
/** Échéance de la passe entière, appel en cours compris : le travailleur prépare aussi les exports. */
export const DUREE_PASSE_MAX_MS = 5 * 60 * 1000;
/** La passe lancée à la main n'attend personne : un gros fichier sur une liaison lente y passe. */
export const DUREE_PASSE_MANUELLE_MS = 2 * 60 * 60 * 1000;
/** Refus de suite au-delà desquels le service lui-même est tenu pour en panne. */
export const REFUS_DE_SUITE_MAX = 3;
/** Attente du premier octet quand une personne télécharge un export depuis la copie. */
export const OUVERTURE_COPIE_MAX_MS = 60_000;
/** Un export vit 24 h : un objet d'export absent de la base et plus vieux que cette durée est expiré de toute façon. */
export const AGE_EXPORT_INCONNU_MS = 25 * 60 * 60 * 1000;
/** Délais du client du travailleur : une panne muette ne doit pas le figer. */
const DELAIS_S3 = { connexionMs: 5_000, inactiviteMs: 60_000 };

/** Configuration S3 de la copie, ou `null` si le volume seul est demandé (défaut). */
export function lireConfigDerives(env: Env = process.env): ConfigS3 | null {
  const brut = (env["FADI_TERRAIN_DERIVES"] ?? "").trim().toLowerCase();
  if (brut === "" || brut === "volume") return null;
  if (brut !== "miroir") throw new ConfigStockageInvalide(`FADI_TERRAIN_DERIVES doit valoir « volume » ou « miroir » (reçu : « ${brut.slice(0, 20)} »).`);
  const { s3 } = lireConfigStockage(env);
  if (!s3) throw new ConfigStockageInvalide("FADI_TERRAIN_DERIVES=miroir exige la configuration FADI_S3_* complète.");
  return s3;
}

/** Pilote de la copie pour le travailleur, ou `null` (volume seul). */
export function piloteDerives(env: Env = process.env): PiloteObjet | null {
  const c = lireConfigDerives(env);
  return c ? piloteS3(creerClientS3(c, DELAIS_S3), c.bucket) : null;
}

/** Clé d'objet d'un dérivé ou d'un export ; la clé du volume est contrôlée par `StockageTerrain.chemin`. */
export function cleObjetTerrain(cle: string): string {
  if (!/^(derives|exports)\/[A-Za-z0-9._/-]{1,200}$/.test(cle) || cle.includes("..")) throw new ErreurStockage(`Clé de copie refusée : ${JSON.stringify(cle)}.`);
  return PREFIXE_OBJETS_TERRAIN + cle;
}

export interface ReferenceTerrain { readonly cle: string; readonly empreinte: string; readonly taille: number }

/** Fichiers que la copie doit contenir : dérivés de toutes les versions, exports prêts et non expirés. */
async function references(ex: Executeur): Promise<ReferenceTerrain[]> {
  return (await ex.query<ReferenceTerrain>(
    `SELECT cle, empreinte, taille FROM (
       SELECT cle_stockage AS cle, empreinte, taille::float8 AS taille, 0 AS rang FROM geodata_terrain_fichiers WHERE role = 'derive'
       UNION ALL
       SELECT cle_stockage, empreinte, taille::float8, 1 FROM geodata_terrain_exports WHERE etat = 'pret' AND expire_le > now() AND cle_stockage IS NOT NULL) r
     ORDER BY rang, cle`)).rows;
}

export type EtatExport = { readonly etat: string; readonly cle: string | null; readonly expire: boolean };

/** Un objet d'export part-il ? `ligne` : export relu en base **après** la liste des objets, `undefined` s'il n'existe plus. */
export function objetExportAPurger(ligne: EtatExport | undefined, cle: string, modifieLe: Date | null, maintenant: Date): boolean {
  if (!ligne) return modifieLe !== null && maintenant.getTime() - modifieLe.getTime() > AGE_EXPORT_INCONNU_MS;
  if (ligne.etat === "expire" || ligne.etat === "echec") return true;
  return ligne.etat === "pret" && (ligne.expire || ligne.cle !== cle);
}

export interface BilanDerives {
  /** Fichiers que la copie doit contenir. */
  attendus: number;
  /** Déjà présents, même taille et même empreinte. */
  conformes: number;
  copies: number;
  octetsCopies: number;
  /** Référencés en base, absents du volume et de la copie. */
  introuvables: string[];
  /** Absents du volume, présents dans la copie : `rapatrierDerives` peut les remettre. */
  aRapatrier: ReferenceTerrain[];
  /** Fichier du volume différent de la base : jamais copié. */
  alteres: string[];
  /** Plus gros que ce qu'un dépôt en une fois admet. */
  tropGros: string[];
  /** Sur le volume, mais impossibles à lire (clé et code de l'erreur) : relus à la passe suivante. */
  illisibles: string[];
  /** Refusés par le service (clé et motif), nouvel essai à la passe suivante. */
  refuses: string[];
  /** Une passe entière n'a pas suffi pour ce seul fichier : à copier à la main (`--derives-objet`). */
  tropLents: string[];
  /** Non contrôlés ou non copiés, faute de temps ou à cause d'une panne. */
  enRetard: number;
  purges: number;
  /** Exports finis dont l'objet n'est pas encore effacé : repris à la passe suivante. */
  purgesEnRetard: number;
  /** Clés attendues, et celles que cette passe a regardées : un défaut déjà connu n'est levé que si son fichier a été revu. */
  references: ReadonlySet<string>;
  vues: ReadonlySet<string>;
  /** Fichier par lequel la passe suivante doit commencer, `null` si tout a été vu. */
  suite: string | null;
  /** Motif de l'arrêt de la passe si le stockage objet ne répond pas ou refuse ; `null` sinon. */
  panne: string | null;
}

export interface OptionsDerives {
  readonly maintenant?: () => Date;
  readonly dureeMaxMs?: number;
  /** `suite` de la passe précédente. */
  readonly depuis?: string | null;
}

class Panne extends Error {}
class Echeance extends Error {}
/** Le volume ne sait pas lire ce fichier : son état à lui, jamais celui du volume entier ni du service. */
class Illisible extends Error {}
const illisible = (e: unknown) => new Illisible((e as NodeJS.ErrnoException).code ?? (e instanceof ErreurStockage ? "clé hors format" : "lecture impossible"));
async function empreintes(chemin: string, signal: AbortSignal): Promise<{ sha256: string; md5: string; taille: number }> {
  const s = createHash("sha256"), m = createHash("md5");
  let taille = 0;
  for await (const b of createReadStream(chemin, { signal }) as AsyncIterable<Buffer>) { s.update(b); m.update(b); taille += b.length; }
  return { sha256: s.digest("hex"), md5: m.digest("base64"), taille };
}

const present = (chemin: string) => stat(chemin).then((s) => s.isFile(), (e: NodeJS.ErrnoException) => { if (e.code === "ENOENT") return false; throw e; });
const typeMime = (cle: string) => (cle.endsWith(".tif") ? "image/tiff" : cle.endsWith(".geojson") ? "application/geo+json" : "application/octet-stream");

/** Références à partir de `depuis`, puis le début : le dernier fichier finit toujours par être vu. */
function tournees(refs: readonly ReferenceTerrain[], depuis: string | null | undefined): ReferenceTerrain[] {
  const i = depuis ? refs.findIndex((r) => r.cle === depuis) : 0;
  return i > 0 ? [...refs.slice(i), ...refs.slice(0, i)] : [...refs];
}

/** Une passe : purge des exports finis, puis contrôle et copie des fichiers attendus. Idempotente, jamais plus longue que son échéance. */
export async function synchroniserDerives(ex: Executeur, stockage: StockageTerrain, pilote: PiloteObjet, o: OptionsDerives = {}): Promise<BilanDerives> {
  const maintenant = o.maintenant ?? (() => new Date());
  const dureeMaxMs = o.dureeMaxMs ?? DUREE_PASSE_MAX_MS;
  const echeance = new AbortController();
  if (dureeMaxMs <= 0) echeance.abort(new Echeance());
  const minuterie = setTimeout(() => echeance.abort(new Echeance()), dureeMaxMs);
  const { signal } = echeance;
  const borne = pilote.sousSignal(signal);
  /** Erreur du pilote : l'échéance de la passe, sinon un refus ou une panne ; distincte d'une erreur de la base ou du volume. */
  const objet = async <T>(f: () => Promise<T>): Promise<T> => {
    if (signal.aborted) throw new Echeance();
    try { return await f(); } catch (e) {
      if (signal.aborted) throw new Echeance();
      const code = ((e as Error).cause as { code?: unknown } | undefined)?.code;
      throw new Panne(((e as Error).message || String(e)) + (typeof code === "string" ? ` [${code}]` : ""));
    }
  };
  const b: BilanDerives = {
    attendus: 0, conformes: 0, copies: 0, octetsCopies: 0, introuvables: [], aRapatrier: [], alteres: [], tropGros: [], illisibles: [], refuses: [], tropLents: [],
    enRetard: 0, purges: 0, purgesEnRetard: 0, references: new Set(), vues: new Set(), suite: null, panne: null,
  };
  const vues = new Set<string>();
  b.vues = vues;
  let refusDeSuite = 0;
  /** Un geste qui peut être refusé sans arrêter la passe ; `false` si le service l'a refusé. */
  const tenter = async (cle: string, f: () => Promise<void>): Promise<boolean> => {
    try { await f(); refusDeSuite = 0; return true; } catch (e) {
      if (!(e instanceof Panne)) throw e;
      if (++refusDeSuite >= REFUS_DE_SUITE_MAX) throw e;
      b.refuses.push(`${cle} (${e.message})`);
      return false;
    }
  };

  try {
    const refs = tournees(await references(ex), o.depuis);
    b.attendus = refs.length;
    b.references = new Set(refs.map((r) => r.cle));
    let i = 0, purgeFinie = false;
    try {
      // Purge d'abord : ce qui a expiré part même si les copies prennent toute la passe. La base est lue après la liste ;
      // un objet n'est déposé qu'après sa référence, et une clé remplacée ne redevient jamais courante.
      const objets: { cle: string; id: string; modifieLe: Date | null }[] = [];
      await objet(async () => {
        for await (const x of borne.lister(`${PREFIXE_OBJETS_TERRAIN}exports/`)) {
          const cle = x.cle.slice(PREFIXE_OBJETS_TERRAIN.length);
          objets.push({ cle, id: cle.split("/")[1] ?? "", modifieLe: x.modifieLe });
        }
      });
      if (objets.length) {
        const lignes = new Map((await ex.query<EtatExport & { id: string }>("SELECT id, etat, cle_stockage AS cle, coalesce(expire_le < now(), false) AS expire FROM geodata_terrain_exports WHERE id = ANY($1::text[])",
          [[...new Set(objets.map((x) => x.id))]])).rows.map((l) => [l.id, l] as const));
        const finis = objets.filter((x) => objetExportAPurger(lignes.get(x.id), x.cle, x.modifieLe, maintenant()));
        b.purgesEnRetard = finis.length;
        for (const x of finis) {
          if (await tenter(x.cle, () => objet(() => borne.supprimer(PREFIXE_OBJETS_TERRAIN + x.cle)))) { b.purges++; b.purgesEnRetard--; }
        }
      }

      purgeFinie = true;

      for (; i < refs.length; i++) {
        const r = refs[i]!;
        const controler = async () => {
          let cle: string, chemin: string;
          try { cle = cleObjetTerrain(r.cle); chemin = stockage.chemin(r.cle); } catch (e) { throw illisible(e); }
          const d = await objet(() => borne.decrire(cle));
          const conforme = d !== null && d.taille === r.taille && d.sha256 === r.empreinte;
          if (!(await present(chemin).catch((e) => { throw illisible(e); }))) {
            if (conforme) b.aRapatrier.push(r); else b.introuvables.push(r.cle);
          } else if (conforme) b.conformes++;
          else if (r.taille > DEPOT_UNIQUE_MAX_OCTETS) b.tropGros.push(r.cle);
          else {
            const f = await empreintes(chemin, signal).catch((e: NodeJS.ErrnoException) => {
              if (signal.aborted) throw new Echeance();
              if (e.code === "ENOENT") return null;
              throw illisible(e);
            });
            if (!f) b.introuvables.push(r.cle); // expiré et effacé pendant la passe, ou perdu : relu à la passe suivante
            else if (f.sha256 !== r.empreinte || f.taille !== r.taille) b.alteres.push(r.cle);
            else {
              await objet(async () => {
                await borne.deposerFichier(cle, chemin, { mime: typeMime(r.cle), sha256: f.sha256, md5: f.md5, taille: f.taille });
                const relu = await borne.decrire(cle);
                if (!relu || relu.taille !== r.taille || relu.sha256 !== r.empreinte) throw new Error(`stockage objet : ${cle} relu différent du fichier déposé`);
              });
              b.copies++;
              b.octetsCopies += f.taille;
            }
          }
        };
        await tenter(r.cle, () => controler().catch((e) => {
          if (!(e instanceof Illisible)) throw e;
          b.illisibles.push(`${r.cle} (${e.message})`);
        }));
        vues.add(r.cle);
      }
    } catch (e) {
      if (!(e instanceof Panne) && !(e instanceof Echeance)) throw e;
      if (e instanceof Panne) {
        b.panne = e.message;
        if (refs[i]) vues.add(refs[i]!.cle);
        b.enRetard = refs.length - i;
        i++; // le dernier refus est dans `panne` : la passe suivante reprend après lui
      } else {
        // Rien de fait dans toute la passe : un seul appel l'a prise entière. Si c'est un fichier, il passe son tour, sinon il
        // retiendrait les autres ; si c'est la liste ou un effacement, le service ne répond pas utilement.
        if (dureeMaxMs > 0 && i === 0 && b.purges === 0) {
          if (purgeFinie) { b.tropLents.push(refs[0]!.cle); vues.add(refs[0]!.cle); i++; } else b.panne = "aucune réponse complète avant la fin de la passe";
        }
        b.enRetard = refs.length - i;
      }
      b.suite = refs[i % (refs.length || 1)]?.cle ?? null;
    }
  } finally {
    clearTimeout(minuterie);
  }
  return b;
}

/**
 * Remet sur le volume des dérivés perdus, depuis leur copie : flux vérifié (empreinte et taille de la base) dans `travail/`,
 * puis renommage atomique. Un fichier déjà présent n'est jamais remplacé. Un fichier qui ne peut pas être remis est nommé
 * avec son motif, et les autres continuent.
 */
export async function rapatrierDerives(stockage: StockageTerrain, pilote: PiloteObjet, refs: readonly ReferenceTerrain[]): Promise<{ remis: string[]; nonRemis: string[] }> {
  await stockage.preparer();
  const remis: string[] = [], nonRemis: string[] = [];
  for (const r of refs) {
    const temporaire = join(stockage.racine, "travail", `${r.empreinte}.${process.pid}.${Date.now()}.part`);
    try {
      const cible = stockage.chemin(r.cle);
      if (await present(cible)) continue;
      const { flux } = await pilote.ouvrir(cleObjetTerrain(r.cle));
      await pipeline(flux, verificateurSha256(r.empreinte, r.taille), createWriteStream(temporaire, { flags: "wx" }));
      await mkdir(dirname(cible), { recursive: true });
      await rename(temporaire, cible);
      remis.push(r.cle);
    } catch (e) {
      await rm(temporaire, { force: true });
      nonRemis.push(`${r.cle} (${e instanceof FichierCorrompu ? "copie altérée" : (e as Error).message})`);
    }
  }
  return { remis, nonRemis };
}

/** Le bilan demande-t-il l'attention de l'exploitant ? Un simple retard (première copie longue) n'est pas un défaut. */
export const bilanEnDefaut = (b: BilanDerives): boolean => b.panne !== null || b.introuvables.length + b.aRapatrier.length + b.alteres.length + b.tropGros.length + b.illisibles.length + b.refuses.length + b.tropLents.length > 0;

/** Pourquoi un fichier n'est pas dans la copie, ou n'est plus que là. */
export type MotifDerive = "illisible" | "introuvable" | "a-rapatrier" | "altere" | "trop-gros" | "trop-lent" | "refuse";
export interface DefautDerive { readonly cle: string; readonly motif: MotifDerive; readonly detail: string | null }

/**
 * Fichiers en défaut après cette passe : ceux qu'elle a trouvés, et ceux d'avant qu'elle n'a pas revus. Une passe coupée par
 * son échéance ne fait donc pas oublier un défaut ; un fichier revu sain, ou que la base n'attend plus, en sort.
 */
export function suivreDefauts(avant: readonly DefautDerive[], b: BilanDerives): DefautDerive[] {
  const trouver = (motif: MotifDerive, l: readonly string[]): DefautDerive[] => l.map((x) => {
    const m = /^(\S+) \((.*)\)$/s.exec(x);
    return { cle: m?.[1] ?? x, motif, detail: m?.[2] ?? null };
  });
  const trouves = [
    ...trouver("illisible", b.illisibles), ...trouver("introuvable", b.introuvables), ...trouver("a-rapatrier", b.aRapatrier.map((r) => r.cle)), ...trouver("altere", b.alteres),
    ...trouver("trop-gros", b.tropGros), ...trouver("trop-lent", b.tropLents),
    ...trouver("refuse", b.refuses).filter((d) => b.references.has(d.cle)), // un effacement refusé n'est pas un fichier attendu
  ];
  return [...avant.filter((d) => b.references.has(d.cle) && !b.vues.has(d.cle)), ...trouves].sort((x, y) => x.cle.localeCompare(y.cle));
}

const ACTION_COPIE = "terrain.derives.copie";
const FICHIERS_CONSIGNES_MAX = 50;

/**
 * Consigne l'état de la copie dans `geodata_journal` à chaque changement, une seule fois : panne, fichiers en défaut (nommés),
 * exports finis que le service refuse d'effacer, retour à la normale. `consigne` : ce que cette fonction a rendu à la passe
 * précédente. L'état sain n'est écrit qu'après une passe complète : une passe coupée ne prouve rien des fichiers non vus.
 */
export async function consignerCopie(ex: Executeur, consigne: string | null, b: BilanDerives, defauts: readonly DefautDerive[]): Promise<string | null> {
  const effacementsRefuses = b.refuses.filter((x) => !b.references.has(x.split(" (")[0]!)).length;
  const enDefaut = b.panne !== null || defauts.length + effacementsRefuses > 0;
  const etat = JSON.stringify([b.panne !== null, effacementsRefuses > 0, defauts]);
  if (etat === consigne || (!enDefaut && b.suite !== null)) return consigne;
  await ex.query("INSERT INTO geodata_journal (action, resultat, details) VALUES ($1, $2, $3)", [ACTION_COPIE, enDefaut ? "echec" : "succes", JSON.stringify({
    bilan: decrireBilanDerives(b).slice(0, 2000), panne: b.panne, attendus: b.attendus, effacementsRefuses, nombre: defauts.length, fichiers: defauts.slice(0, FICHIERS_CONSIGNES_MAX),
  })]);
  return etat;
}

/** Dernier état consigné de la copie, pour l'administration ; `null` si aucune passe n'a encore rien consigné. */
export async function lireEtatCopie(ex: Executeur) {
  const l = (await ex.query<{ le: Date | string; resultat: string; details: Record<string, unknown> | null }>(
    "SELECT le, resultat, details FROM geodata_journal WHERE action = $1 ORDER BY le DESC, id DESC LIMIT 1", [ACTION_COPIE])).rows[0];
  if (!l) return null;
  const d = l.details ?? {};
  const fichiers = Array.isArray(d["fichiers"]) ? (d["fichiers"] as DefautDerive[]) : [];
  return {
    depuis: new Date(l.le).toISOString(), enDefaut: l.resultat !== "succes", panne: typeof d["panne"] === "string" ? d["panne"] : null,
    attendus: Number(d["attendus"] ?? 0), effacementsRefuses: Number(d["effacementsRefuses"] ?? 0), nombre: Number(d["nombre"] ?? fichiers.length), fichiers,
  };
}

/** Bilan en une ligne pour le journal du travailleur (aucun identifiant d'accès). */
export function decrireBilanDerives(b: BilanDerives): string {
  const liste = (l: readonly string[]) => l.slice(0, 5).join(", ") + (l.length > 5 ? "…" : "");
  return [
    ...(b.panne ? [`PANNE du stockage objet, passe arrêtée (${b.panne}) ; le terrain continue sur le volume`] : []),
    `${b.conformes + b.copies} sur ${accord(b.attendus, "fichier attendu", "fichiers attendus")} contrôlés dans la copie`,
    `${accord(b.copies, "fichier copié", "fichiers copiés")} (${b.octetsCopies} octets)`,
    `${accord(b.purges, "export effacé", "exports effacés")}`,
    ...(b.enRetard ? [`${b.enRetard} en retard, repris à la passe suivante`] : []),
    ...(b.purgesEnRetard ? [`${accord(b.purgesEnRetard, "export fini reste à effacer", "exports finis restent à effacer")}`] : []),
    ...(b.illisibles.length ? [`illisibles sur le volume, relus à la passe suivante : ${liste(b.illisibles)}`] : []),
    ...(b.refuses.length ? [`refusés par le service : ${liste(b.refuses)}`] : []),
    ...(b.tropLents.length ? [`trop lents pour une passe, à copier avec --derives-objet : ${liste(b.tropLents)}`] : []),
    ...(b.aRapatrier.length ? [`absents du volume, présents dans la copie : ${liste(b.aRapatrier.map((r) => r.cle))}`] : []),
    ...(b.introuvables.length ? [`introuvables aux deux endroits : ${liste(b.introuvables)}`] : []),
    ...(b.alteres.length ? [`altérés sur le volume, non copiés : ${liste(b.alteres)}`] : []),
    ...(b.tropGros.length ? [`trop gros pour un dépôt en une fois : ${liste(b.tropGros)}`] : []),
  ].join(" ; ");
}
