/**
 * Extensions du dépôt de Fadi (décision du maître d'ouvrage du 28 novembre 2026, analyse de conformité à la
 * proposition du 25 novembre : « rien à installer, aucun code venu de l'extérieur »). Les paquets `fadi-addon/1` écrits
 * dans `apps/web/extensions/<id>/<id>.fadi-addon.json` sont livrés avec l'API (copiés par `scripts/build.mjs` dans
 * `dist/extensions-depot/`) :
 *
 *  - au démarrage, ils sont déposés en base (`extensions-depot-db.ts`) : plus aucun import à faire, ni à la première
 *    livraison ni à une nouvelle version ;
 *  - l'administration n'accepte à l'import que les paquets dont l'**empreinte** est celle d'un paquet du dépôt.
 *
 * L'empreinte est le SHA-256 de la forme canonique (clés triées) du paquet **validé** (`jugerImportPaquet`) : un même
 * paquet garde la même empreinte quels que soient l'indentation ou l'ordre des clés du fichier (export de l'éditeur,
 * fichier du dépôt).
 *
 * Mode d'essai : `FADI_EXTENSIONS_HORS_DEPOT=essai` laisse passer les paquets hors dépôt (extensions d'essai des
 * recettes, base jetable). Il est sans effet quand `NODE_ENV=production` : la préproduction et la production refusent
 * toujours un paquet hors dépôt.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { jugerImportPaquet, type PaquetExtension } from "@parcours/sandbox-planche-model";
import { extensionsDepotUrls } from "../runtime-paths.js";

/** Forme canonique d'une valeur JSON : clés d'objet triées, sans espace. */
export function canonique(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonique).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonique(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** Empreinte d'un paquet validé : SHA-256 hexadécimal de sa forme canonique. */
export const empreintePaquet = (p: PaquetExtension): string => createHash("sha256").update(canonique(p), "utf8").digest("hex");

export interface PaquetDepot {
  readonly paquet: PaquetExtension;
  readonly empreinte: string;
}

export interface LectureDepot {
  /** Dossier lu, ou `null` si aucun n'a été trouvé (construction incomplète : tout import est alors refusé). */
  readonly dossier: string | null;
  readonly paquets: readonly PaquetDepot[];
  /** Fichiers du dépôt écartés, avec le motif : jamais un filtrage silencieux. */
  readonly refus: readonly { readonly fichier: string; readonly detail: string }[];
}

/**
 * Lit les paquets d'un dossier rangé comme `apps/web/extensions` (`<id>/<id>.fadi-addon.json`). Chaque paquet est jugé
 * face aux précédents (ordre des identifiants) : les extensions du dépôt doivent passer les règles **ensemble**.
 */
export function lirePaquetsDepot(dossier: string): LectureDepot {
  const paquets: PaquetDepot[] = [];
  const refus: { fichier: string; detail: string }[] = [];
  const acceptes: PaquetExtension[] = [];
  for (const id of readdirSync(dossier).sort()) {
    const chemin = join(dossier, id);
    if (!statSync(chemin).isDirectory()) continue;
    const fichier = join(chemin, `${id}.fadi-addon.json`);
    if (!existsSync(fichier)) continue;
    let brut: unknown;
    try {
      brut = JSON.parse(readFileSync(fichier, "utf8"));
    } catch (e) {
      refus.push({ fichier: `${id}.fadi-addon.json`, detail: `illisible : ${(e as Error).message}` });
      continue;
    }
    const jugement = jugerImportPaquet(brut, acceptes);
    if (!jugement.ok) {
      refus.push({ fichier: `${id}.fadi-addon.json`, detail: `${jugement.erreur} : ${jugement.detail}` });
      continue;
    }
    if (jugement.paquet.fiche.id !== id) {
      refus.push({ fichier: `${id}.fadi-addon.json`, detail: `identifiant de la fiche « ${jugement.paquet.fiche.id} » différent du dossier` });
      continue;
    }
    acceptes.push(jugement.paquet);
    paquets.push({ paquet: jugement.paquet, empreinte: empreintePaquet(jugement.paquet) });
  }
  return { dossier, paquets, refus };
}

/** Premier dossier du dépôt présent : `dist/extensions-depot` (image construite), sinon `apps/web/extensions` (sources). */
export function dossierExtensionsDepot(candidats: readonly URL[] = extensionsDepotUrls()): string | null {
  for (const u of candidats) {
    const chemin = fileURLToPath(u);
    if (existsSync(chemin) && statSync(chemin).isDirectory()) return chemin;
  }
  return null;
}

let lecture: LectureDepot | null = null;

/** Paquets du dépôt livrés avec cette API, lus une fois. */
export function extensionsDuDepot(): LectureDepot {
  if (!lecture) {
    const dossier = dossierExtensionsDepot();
    lecture = dossier ? lirePaquetsDepot(dossier) : { dossier: null, paquets: [], refus: [] };
  }
  return lecture;
}

/** Le paquet validé a-t-il l'empreinte d'un paquet du dépôt ? */
export function estDuDepot(p: PaquetExtension, depot: readonly PaquetDepot[] = extensionsDuDepot().paquets): boolean {
  const e = empreintePaquet(p);
  return depot.some((d) => d.empreinte === e);
}

/** Mode d'essai des recettes (base jetable) : jamais en production. */
export function accepteHorsDepot(env: Record<string, string | undefined> = process.env): boolean {
  return env["FADI_EXTENSIONS_HORS_DEPOT"] === "essai" && env["NODE_ENV"] !== "production";
}

/** Détail du refus d'un paquet hors dépôt (motif `hors_depot`). */
export const DETAIL_HORS_DEPOT = "ce paquet n'est pas une extension du dépôt de Fadi (empreinte inconnue) : seules les extensions livrées par Fadi s'importent";
