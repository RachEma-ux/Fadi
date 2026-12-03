/**
 * Mesure survolée du Mètre (famille F10, lot 1, mission M1 ; maquettes
 * `analyses/familles/F10-Cotation-plans-2D/maquettes/f10-lot-1a-mesure-survol.png` et `f10-lot-1b-mesure-arete.png`,
 * point 30 validé le 29.11.2026) — logique pure, ni React ni DOM.
 *
 * En mode Mesure, le survol d'un groupe ou d'un composant donne ses dimensions hors-tout : la boîte qui l'englobe, soit
 * dans les axes du modèle (emprise exacte de tous ses sommets, objets imbriqués compris), soit dans les axes de l'objet
 * (boîte de sa définition portée par sa transformation : un objet posé de biais garde ses vraies dimensions). Le survol
 * d'une arête donne sa longueur. Rien n'est créé.
 */
import { type Contexte, type Id, type Matrice4, type Modele, IDENTITE, appliquer, composer } from "../geometrie-libre.js";
import { type Vec3, add, dot, len, scale, sub, v3 } from "../vecteur.js";

export type AxesMesure = "modele" | "objet";
export const AXES_MESURE: readonly AxesMesure[] = ["modele", "objet"];
export const lireAxesMesure = (v: unknown): AxesMesure => (v === "objet" ? "objet" : "modele");

/** Boîte hors-tout : 8 coins monde (rang 4i + 2j + k pour i, j, k ∈ {0, 1} le long des trois axes) et longueurs. */
export interface HorsTout {
  readonly coins: readonly Vec3[];
  /** Longueurs le long des trois axes de la boîte (m). */
  readonly dimensions: readonly [number, number, number];
}

/** Matrice monde de la dernière occurrence d'un chemin (racine → occurrence) ; null si le chemin est rompu. */
export function matriceDuChemin(m: Modele, chemin: readonly Id[]): { readonly M: Matrice4; readonly definition: Id } | null {
  let c: Contexte = m.racine;
  let M: Matrice4 = IDENTITE;
  let definition: Id | null = null;
  for (const id of chemin) {
    const o = c.occurrences[id];
    if (!o) return null;
    M = composer(M, o.transformation);
    definition = o.definition;
    const d = m.definitions[o.definition];
    if (!d) return null;
    c = d.contenu;
  }
  return definition === null ? null : { M, definition };
}

/** Sommets (monde) d'une définition placée par M, objets imbriqués compris. */
function sommetsMonde(m: Modele, definition: Id, M: Matrice4, sortie: Vec3[], pile: readonly Id[] = []): void {
  const d = m.definitions[definition];
  if (!d || pile.includes(definition) || pile.length > 32) return;
  for (const s of Object.values(d.contenu.sommets)) sortie.push(appliquer(M, s.position));
  for (const o of Object.values(d.contenu.occurrences)) sommetsMonde(m, o.definition, composer(M, o.transformation), sortie, [...pile, definition]);
}

/** Dimensions hors-tout de l'occurrence au bout du chemin, dans les axes choisis ; null si elle est vide. */
export function horsTout(m: Modele, chemin: readonly Id[], axes: AxesMesure): HorsTout | null {
  const p = matriceDuChemin(m, chemin);
  if (!p) return null;
  const points: Vec3[] = [];
  if (axes === "modele") {
    sommetsMonde(m, p.definition, p.M, points);
  } else {
    // Axes de l'objet : la boîte locale de la définition (sommets pris dans son repère), portée par la transformation.
    sommetsMonde(m, p.definition, IDENTITE, points);
  }
  if (points.length === 0) return null;
  let min = points[0] as Vec3;
  let max = points[0] as Vec3;
  for (const q of points) {
    min = v3(Math.min(min.x, q.x), Math.min(min.y, q.y), Math.min(min.z, q.z));
    max = v3(Math.max(max.x, q.x), Math.max(max.y, q.y), Math.max(max.z, q.z));
  }
  const coinsLocaux: Vec3[] = [];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) coinsLocaux.push(v3(i ? max.x : min.x, j ? max.y : min.y, k ? max.z : min.z));
  const coins = axes === "modele" ? coinsLocaux : coinsLocaux.map((q) => appliquer(p.M, q));
  const c = (i: number, j: number, k: number) => coins[4 * i + 2 * j + k] as Vec3;
  return { coins, dimensions: [len(sub(c(1, 0, 0), c(0, 0, 0))), len(sub(c(0, 1, 0), c(0, 0, 0))), len(sub(c(0, 0, 1), c(0, 0, 0)))] };
}

/** Arêtes de la boîte (12 segments), partagées entre vues et cachées selon la direction de visée (rayon). */
export interface DessinHorsTout {
  readonly vues: readonly (readonly [Vec3, Vec3])[];
  /** Arêtes issues du coin le plus éloigné : derrière l'objet, tracées en tirets. */
  readonly cachees: readonly (readonly [Vec3, Vec3])[];
  /** Trois étiquettes (une par axe), au milieu des arêtes partant du coin bas le plus proche. */
  readonly etiquettes: readonly { readonly point: Vec3; readonly axe: 0 | 1 | 2 }[];
}

export function dessinHorsTout(h: HorsTout, direction: Vec3): DessinHorsTout {
  const idx = (i: number, j: number, k: number) => 4 * i + 2 * j + k;
  const centre = scale(h.coins.reduce((s, q) => add(s, q), v3(0, 0, 0)), 1 / 8);
  // Coin caché : le plus loin le long de la visée. Coin repère des étiquettes : le plus proche parmi les coins bas.
  let loin = 0;
  for (let r = 1; r < 8; r++) if (dot(sub(h.coins[r] as Vec3, centre), direction) > dot(sub(h.coins[loin] as Vec3, centre), direction)) loin = r;
  const bas = [idx(0, 0, 0), idx(1, 0, 0), idx(0, 1, 0), idx(1, 1, 0)];
  // « Bas » de la boîte = côté k = 0 dans les axes de la boîte ; si l'objet est retourné, on garde le côté le plus bas en z.
  const zBas = (h.coins[idx(0, 0, 0)] as Vec3).z <= (h.coins[idx(0, 0, 1)] as Vec3).z ? 0 : 1;
  const basReel = bas.map((r) => r + zBas);
  let proche = basReel[0] as number;
  for (const r of basReel) if (dot(sub(h.coins[r] as Vec3, centre), direction) < dot(sub(h.coins[proche] as Vec3, centre), direction)) proche = r;
  const vues: [Vec3, Vec3][] = [];
  const cachees: [Vec3, Vec3][] = [];
  const etiquettes: { point: Vec3; axe: 0 | 1 | 2 }[] = [];
  for (const axe of [0, 1, 2] as const) {
    const pasAxe = axe === 0 ? 4 : axe === 1 ? 2 : 1;
    for (let r = 0; r < 8; r++) {
      if (r & pasAxe) continue;
      const a = h.coins[r] as Vec3;
      const b = h.coins[r + pasAxe] as Vec3;
      (r === loin || r + pasAxe === loin ? cachees : vues).push([a, b]);
      if (r === proche || r + pasAxe === proche) etiquettes.push({ point: scale(add(a, b), 0.5), axe });
    }
  }
  return { vues, cachees, etiquettes };
}
