/**
 * Comparaison d'un MNT et d'un MNS publiés (GEO-245) : hauteur au-dessus du sol au point, bilan d'une zone et tuiles.
 * Calculée à la lecture sur les altitudes des deux versions choisies ; rien n'est enregistré ni converti. Règles dans
 * `geodata-model/terrain/comparaison.ts`.
 */
import {
  bilanHauteurs, couleurHauteur, espacementMetrique, grilleComparaison, hauteurAuDessusDuSol, LIMITES_FOND_MONDIAL, lonLatTuile,
  refusComparaison, zoomMinimalHauteur, type RefusComparaison,
} from "@parcours/geodata-model";
import { encoderPng, pngTransparent } from "../raster.js";
import { avecDelai } from "./fond-mondial.js";
import { exigerUsage, metadonnees, ServiceRefuse, sourcePubliee, transformer, valeursNatives, versRefus, type Executeur, type SourceTerrain } from "./services.js";
import type { StockageTerrain } from "./stockage.js";

/** Hachure « absent d'un des deux jeux » ; sa période divise 256, les tuiles voisines se raccordent. */
const HACHURE = [150, 150, 150, 255] as const;
type Emprise = readonly [number, number, number, number];
export interface PaireTerrain { readonly mnt: SourceTerrain; readonly mns: SourceTerrain; readonly refus: RefusComparaison | null }

/** Les deux versions choisies, publiées, de bon produit et dont les droits permettent `usage`. */
export async function paireTerrain(ex: Executeur, mntId: string, mnsId: string, usage: "calcul" | "tuiles"): Promise<PaireTerrain> {
  const mnt = await sourcePubliee(ex, mntId), mns = await sourcePubliee(ex, mnsId);
  if (mnt.produit !== "MNT" || mns.produit !== "MNS") throw new ServiceRefuse(400, "invalid_input", "Un MNT et un MNS attendus (jamais l'un pour l'autre).");
  for (const s of [mnt, mns]) { exigerUsage(s, "calcul"); if (usage !== "calcul") exigerUsage(s, usage); }
  return { mnt, mns, refus: refusComparaison(mnt.referenceVerticale, mns.referenceVerticale) };
}

/** Altitudes d'une version aux points WGS 84 ; `null` là où elle n'en donne pas. */
async function altitudes(ex: Executeur, stockage: StockageTerrain | null, s: SourceTerrain, natifs: readonly (readonly [number, number])[], delai: number): Promise<(number | null)[]> {
  const lecture = valeursNatives(stockage, s, natifs, ex);
  const v = s.distant ? await avecDelai(lecture, delai).catch(versRefus) : await lecture;
  return v.map((x) => x?.valeur ?? null);
}

/**
 * Points d'une grille régulière dans le repère natif : neuf points de contrôle par côté transformés par PostGIS, le reste
 * interpolé, comme pour les tuiles. `lonLat(u, v)` : u vers l'est, v vers le sud, de 0 à 1.
 */
async function pointsNatifs(ex: Executeur, s: SourceTerrain, colonnes: number, lignes: number, lonLat: (u: number, v: number) => [number, number]): Promise<[number, number][]> {
  const N = 9, controle: [number, number][] = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) controle.push(lonLat(i / (N - 1), j / (N - 1)));
  const natifs = s.srid === 4326 ? controle : await transformer(ex, controle, 4326, s.srid);
  const sortie: [number, number][] = [];
  for (let l = 0; l < lignes; l++) {
    const v = ((l + 0.5) / lignes) * (N - 1), j = Math.min(N - 2, Math.floor(v)), tv = v - j;
    for (let c = 0; c < colonnes; c++) {
      const u = ((c + 0.5) / colonnes) * (N - 1), i = Math.min(N - 2, Math.floor(u)), tu = u - i;
      const [a, b, d, e] = [natifs[j * N + i]!, natifs[j * N + i + 1]!, natifs[(j + 1) * N + i]!, natifs[(j + 1) * N + i + 1]!];
      const k = (n: 0 | 1) => (1 - tu) * (1 - tv) * a[n] + tu * (1 - tv) * b[n] + (1 - tu) * tv * d[n] + tu * tv * e[n];
      sortie.push([k(0), k(1)]);
    }
  }
  return sortie;
}

const intersection = (a: Emprise, b: Emprise): Emprise | null => {
  const r: Emprise = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  return r[2] > r[0] && r[3] > r[1] ? r : null;
};

/** Bilan d'une zone (la vue de la carte) : part comparée, part non évaluée, plus grande hauteur, MNS sous le MNT. */
export async function comparerZone(ex: Executeur, stockage: StockageTerrain | null, p: PaireTerrain, zone: Emprise) {
  const { mnt, mns } = p;
  const sources = { mnt: metadonnees(mnt), mns: metadonnees(mns) };
  if (p.refus) return { comparable: false as const, refus: p.refus, sources };
  const pas = Math.max(mnt.pas, mns.pas), latitude = (zone[1] + zone[3]) / 2;
  const commun = { comparable: true as const, sources, pas };
  const degre = espacementMetrique(latitude, 1, 1);
  const grille = grilleComparaison((zone[2] - zone[0]) * degre.pasX, (zone[3] - zone[1]) * degre.pasY, mnt.pas, mns.pas);
  if (!grille) return { ...commun, bilan: null, motif: "zone-trop-grande" as const };
  // Sans recouvrement, rien n'est lu : toute la zone est non évaluée.
  const n = grille.colonnes * grille.lignes;
  const couverte = [mnt, mns].reduce<Emprise | null>((z, s) => z && intersection(z, s.emprise), zone);
  if (!couverte) return { ...commun, bilan: bilanHauteurs(new Array<null>(n).fill(null)) };
  const lonLat = (u: number, v: number): [number, number] => [zone[0] + u * (zone[2] - zone[0]), zone[3] - v * (zone[3] - zone[1])];
  const [a, b] = await deuxAltitudes(ex, stockage, p, grille.colonnes, grille.lignes, lonLat, LIMITES_FOND_MONDIAL.delaiCalculMs);
  return { ...commun, bilan: bilanHauteurs(a.map((x, i) => hauteurAuDessusDuSol(x, b[i]!))) };
}

async function deuxAltitudes(ex: Executeur, stockage: StockageTerrain | null, p: PaireTerrain, colonnes: number, lignes: number, lonLat: (u: number, v: number) => [number, number], delai: number): Promise<[(number | null)[], (number | null)[]]> {
  const lire = async (s: SourceTerrain) => altitudes(ex, stockage, s, await pointsNatifs(ex, s, colonnes, lignes, lonLat), delai);
  return [await lire(p.mnt), await lire(p.mns)];
}

/** Les deux altitudes et la hauteur en un point ; chacune `null` si elle manque. */
export async function comparerPoint(ex: Executeur, stockage: StockageTerrain | null, p: PaireTerrain, lon: number, lat: number) {
  if (p.refus) return { comparable: false as const, refus: p.refus, lon, lat };
  const lire = async (s: SourceTerrain) => (await altitudes(ex, stockage, s, s.srid === 4326 ? [[lon, lat]] : await transformer(ex, [[lon, lat]], 4326, s.srid), LIMITES_FOND_MONDIAL.delaiPointMs))[0]!;
  const mnt = await lire(p.mnt), mns = await lire(p.mns);
  return { comparable: true as const, lon, lat, mnt, mns, hauteur: hauteurAuDessusDuSol(mnt, mns) };
}

/** Tuile PNG 256 × 256 de la hauteur au-dessus du sol ; hachurée là où un seul des deux jeux existe (non évalué), transparente sans aucun des deux ou sous le zoom minimal. */
export async function tuileHauteur(ex: Executeur, stockage: StockageTerrain | null, p: PaireTerrain, z: number, x: number, y: number): Promise<Buffer> {
  if (p.refus) throw new ServiceRefuse(422, "non_comparable", "Hauteurs non évaluées : références verticales différentes ou non déclarées.");
  const [o, n] = lonLatTuile(z, x, y, 0, 0), [e, s] = lonLatTuile(z, x, y, 256, 256);
  if (z < zoomMinimalHauteur((n + s) / 2, p.mnt.pas, p.mns.pas)) return pngTransparent();
  if (![p.mnt, p.mns].some((v) => intersection([o, s, e, n], v.emprise))) return pngTransparent();
  const [a, b] = await deuxAltitudes(ex, stockage, p, 256, 256, (u, v) => lonLatTuile(z, x, y, u * 256, v * 256), LIMITES_FOND_MONDIAL.delaiTuileMs);
  const rgba = new Uint8Array(256 * 256 * 4);
  a.forEach((v, i) => {
    const seul = (v === null) !== (b[i]! === null);
    if (!seul) rgba.set(couleurHauteur(hauteurAuDessusDuSol(v, b[i]!)), i * 4);
    else if ((i + (i >> 8)) % 8 === 0) rgba.set(HACHURE, i * 4);
  });
  return encoderPng(rgba, 256, 256);
}
