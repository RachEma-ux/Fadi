/**
 * Sonde de vie du travailleur terrain en mode continu (`--continu`) : la boucle écrit un fichier de battement à chaque
 * étape (début de tour, début de pause) ; la sonde (`dist/terrain-sonde-vie.js`, sonde Docker du service terrain-worker)
 * en vérifie l'âge. Aucun accès à la base, aucun réseau : la sonde dit seulement si la boucle avance.
 *
 * - en pause : le battement a au plus `pause + marge` secondes ;
 * - en tour : le tour a commencé il y a au plus `GEODATA_TERRAIN_TOUR_MAX_S` secondes (7200 par défaut : un traitement
 *   ou un export long n'est pas pris pour un blocage) ;
 * - travailleur ponctuel (sans `--continu`) : aucun battement attendu, l'état du conteneur fait foi (sonde réussie).
 *
 * Écriture atomique (fichier temporaire puis renommage) : la sonde ne lit jamais un battement à moitié écrit.
 */
import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type EtapeBattement = "tour" | "pause";
export interface Battement { version: 1; pid: number; etape: EtapeBattement; le: string; pauseMs: number }

export const MARGE_PAUSE_S = 120;
export const TOUR_MAX_S_DEFAUT = 7200;

/** Chemin du battement : `GEODATA_TERRAIN_BATTEMENT`, sinon un fichier du répertoire temporaire du conteneur. */
export function cheminBattement(env: NodeJS.ProcessEnv = process.env): string {
  return env["GEODATA_TERRAIN_BATTEMENT"] || join(tmpdir(), "fadi-terrain-worker.battement");
}

export function ecrireBattement(chemin: string, etape: EtapeBattement, pauseMs: number, maintenant = new Date()): void {
  const b: Battement = { version: 1, pid: process.pid, etape, le: maintenant.toISOString(), pauseMs };
  const temporaire = `${chemin}.${process.pid}.tmp`;
  writeFileSync(temporaire, `${JSON.stringify(b)}\n`, { mode: 0o600 });
  renameSync(temporaire, chemin);
}

/** Un processus du conteneur est-il le travailleur continu (argument `--continu` exact, pas `--continu-acquisitions`) ? */
export function travailleurContinuPresent(proc = "/proc"): boolean {
  let entrees: string[];
  try { entrees = readdirSync(proc); } catch { return false; }
  for (const e of entrees) {
    if (!/^\d+$/.test(e)) continue;
    try {
      if (readFileSync(join(proc, e, "cmdline"), "utf8").split("\0").includes("--continu")) return true;
    } catch { /* processus terminé entre-temps */ }
  }
  return false;
}

export interface Verdict { vivant: boolean; message: string }

/** Verdict de la sonde, pur : contenu du battement (`null` si absent), présence du travailleur continu, heure. */
export function verdictBattement(contenu: string | null, o: { continu: boolean; maintenant: Date; tourMaxS?: number; margeS?: number }): Verdict {
  if (!o.continu) return { vivant: true, message: "Travailleur ponctuel : aucun battement attendu, l'état du conteneur fait foi." };
  if (contenu === null) return { vivant: false, message: "Travailleur continu sans battement : la boucle n'a encore écrit aucun battement." };
  let b: Partial<Battement>;
  try { b = JSON.parse(contenu) as Partial<Battement>; } catch { return { vivant: false, message: "Battement illisible." }; }
  if (typeof b !== "object" || b === null || Array.isArray(b)) return { vivant: false, message: "Battement illisible." };
  const le = typeof b.le === "string" ? Date.parse(b.le) : NaN;
  if (b.version !== 1 || (b.etape !== "tour" && b.etape !== "pause") || !Number.isFinite(le) || typeof b.pauseMs !== "number" || !(b.pauseMs >= 0)) {
    return { vivant: false, message: "Battement illisible." };
  }
  const age = Math.max(0, Math.round((o.maintenant.getTime() - le) / 1000));
  if (b.etape === "pause") {
    const limite = Math.round(b.pauseMs / 1000) + (o.margeS ?? MARGE_PAUSE_S);
    return age <= limite
      ? { vivant: true, message: `En pause depuis ${age} s (limite ${limite} s).` }
      : { vivant: false, message: `Battement figé : en pause depuis ${age} s (limite ${limite} s).` };
  }
  const limite = o.tourMaxS ?? TOUR_MAX_S_DEFAUT;
  return age <= limite
    ? { vivant: true, message: `Tour en cours depuis ${age} s (limite ${limite} s).` }
    : { vivant: false, message: `Tour bloqué : en cours depuis ${age} s (limite ${limite} s).` };
}

/** Durée maximale d'un tour (`GEODATA_TERRAIN_TOUR_MAX_S`, 60 à 86400 s), sinon la valeur par défaut. */
export function tourMaxS(env: NodeJS.ProcessEnv = process.env): number {
  const v = Number(env["GEODATA_TERRAIN_TOUR_MAX_S"]);
  return Number.isInteger(v) && v >= 60 && v <= 86400 ? v : TOUR_MAX_S_DEFAUT;
}
