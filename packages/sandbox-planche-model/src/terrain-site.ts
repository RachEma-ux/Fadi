/**
 * Terrain du site depuis GeoData (cas 4, lot C3, étape 1 : D6-F8-040, D6-S-005, D6-S-009 ; maquettes
 * `cas-4/maquettes/c3-etape-1a-terrain.png` et `c3-etape-1b-altitude-grille.png`, point 50 validé par Roch le 29.11.2026).
 * Pur : ni React, ni DOM, ni réseau.
 *
 * Le terrain naturel (MNT) ou le sursol (MNS) est lu dans GeoData le long de profils est-ouest, un par rang de la grille,
 * autour de l'Emplacement de la Planche ; chaque point lu revient en coordonnées géographiques (WGS 84) et passe dans le
 * repère du dessin par une conversion **explicite** (plan tangent local à l'Emplacement, ellipsoïde WGS 84, nord vrai de
 * l'Emplacement). Les altitudes deviennent des cotes relatives au ±0,00 (z = altitude − altitude du ±0,00, dans le
 * système vertical déclaré du point de base).
 *
 * Rien n'est inventé : un point sans altitude reste un trou (« non évalué »), jamais interpolé ici ; une source dont la
 * référence verticale n'est pas celle du ±0,00 (système vertical du point de base) est refusée, sans conversion.
 */
import type { Emplacement } from "./emplacement.js";
import { type Id, type Modele, adoucirAretes, appliquer, contexte, creerGroupeDepuisFaces, definirDonneesOccurrence, effacerEntites, modifierAnnotations, verrouillerOccurrences } from "./geometrie-libre.js";
import type { Vec3 } from "./vecteur.js";

/** Clé des données posées sur le groupe du terrain (`occurrence.donnees`). */
export const CLE_TERRAIN_SITE = "terrain-site";

export type ProduitTerrainSite = "MNT" | "MNS";

export interface ParametresTerrainSite {
  /** Emprise est-ouest du dessin (axe rouge), en m. */
  readonly largeur: number;
  /** Emprise nord-sud du dessin (axe vert), en m. */
  readonly profondeur: number;
  /** Pas de la grille, en m. */
  readonly pas: number;
  readonly produit: ProduitTerrainSite;
}

/**
 * Plafond de points d'un chargement (écart déclaré : tenue du navigateur sur téléphone, pas une règle métier). Au-delà,
 * le chargement est refusé et dit : agrandir le pas ou réduire l'emprise.
 */
export const PLAFOND_POINTS_TERRAIN_SITE = 40_000;

export type ErreurTerrainSite = "emplacement" | "reglage" | "trop-grand" | "zero" | "vertical-absent" | "vertical-different" | "vide";

/** Ellipsoïde WGS 84 (définition du système, pas une donnée du projet). */
const A = 6_378_137;
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const RAD = Math.PI / 180;

/** Rayons de courbure (méridien, premier vertical) à la latitude de l'Emplacement. */
function rayons(lat: number): { readonly m: number; readonly n: number } {
  const s = Math.sin(lat * RAD);
  const w = 1 - E2 * s * s;
  return { m: (A * (1 - E2)) / Math.pow(w, 1.5), n: A / Math.sqrt(w) };
}

/** Point du dessin (x, y) en WGS 84 [lon, lat] : plan tangent à l'Emplacement, axes tournés du nord vrai. */
export function depuisDessin(e: Emplacement, x: number, y: number): readonly [number, number] {
  const s = Math.sin(e.nord * RAD);
  const c = Math.cos(e.nord * RAD);
  const dn = x * s + y * c;
  const de = x * c - y * s;
  const r = rayons(e.latitude);
  return [e.longitude + de / (r.n * Math.cos(e.latitude * RAD)) / RAD, e.latitude + dn / r.m / RAD];
}

/** Coordonnées WGS 84 vers le dessin (inverse exacte de `depuisDessin`). */
export function versDessin(e: Emplacement, lon: number, lat: number): { readonly x: number; readonly y: number } {
  const r = rayons(e.latitude);
  const de = (lon - e.longitude) * RAD * r.n * Math.cos(e.latitude * RAD);
  const dn = (lat - e.latitude) * RAD * r.m;
  const s = Math.sin(e.nord * RAD);
  const c = Math.cos(e.nord * RAD);
  return { x: de * c + dn * s, y: -de * s + dn * c };
}

/** Nombre d'abscisses d'un côté (celui de `abscisses`), calculé sans rien allouer : la limite se contrôle avant. */
function nombreAbscisses(longueur: number, pas: number): number {
  let n = Math.max(0, Math.ceil((longueur - 1e-9) / pas));
  while (n > 0 && (n - 1) * pas >= longueur - 1e-9) n--;
  while (n * pas < longueur - 1e-9) n++;
  return n + 1;
}

/** Abscisses d'un côté : un point tous les `pas`, et le bout (comme les profils de GeoData). */
function abscisses(longueur: number, pas: number): number[] {
  const r: number[] = [];
  for (let k = 0; k * pas < longueur - 1e-9; k++) r.push(k * pas);
  r.push(longueur);
  return r;
}

/** Ce que le chargement demandera : un profil par rang (de l'ouest à l'est du dessin), du sud au nord. */
export function planTerrainSite(e: Emplacement | null, p: ParametresTerrainSite): { readonly ok: true; readonly lignes: readonly (readonly [readonly [number, number], readonly [number, number]])[]; readonly nx: number; readonly ny: number; readonly points: number; readonly triangles: number } | { readonly ok: false; readonly erreur: ErreurTerrainSite; readonly points?: number } {
  if (!e) return { ok: false, erreur: "emplacement" };
  const bon = (v: number) => Number.isFinite(v) && v > 0;
  if (!bon(p.largeur) || !bon(p.profondeur) || !bon(p.pas) || p.pas > Math.max(p.largeur, p.profondeur)) return { ok: false, erreur: "reglage" };
  const points = nombreAbscisses(p.largeur, p.pas) * nombreAbscisses(p.profondeur, p.pas);
  if (points > PLAFOND_POINTS_TERRAIN_SITE) return { ok: false, erreur: "trop-grand", points };
  const xs = abscisses(p.largeur, p.pas);
  const ys = abscisses(p.profondeur, p.pas);
  const x0 = -p.largeur / 2;
  const lignes = ys.map((y) => [depuisDessin(e, x0, y - p.profondeur / 2), depuisDessin(e, x0 + p.largeur, y - p.profondeur / 2)] as const);
  return { ok: true, lignes, nx: xs.length, ny: ys.length, points, triangles: 2 * (xs.length - 1) * (ys.length - 1) };
}

/** Point d'un profil, tel que GeoData le rend. */
export interface PointTerrainLu {
  readonly lon: number;
  readonly lat: number;
  readonly altitude: number | null;
  readonly source: string | null;
  readonly interpolee?: boolean;
}

/** Source d'un profil (métadonnées de GeoData), gardée telle quelle sur le groupe. */
export interface SourceTerrainLue {
  readonly versionId: string;
  readonly titre?: string;
  readonly produit?: string;
  readonly pas?: { readonly metres?: number | null } | null;
  readonly referenceVerticale?: { readonly statut: string; readonly code?: string | null; readonly libelle?: string } | null;
  readonly qualite?: unknown;
  readonly date?: unknown;
  readonly publieeLe?: unknown;
  readonly attribution?: unknown;
  readonly licence?: unknown;
}

const normaliser = (s: string) => s.toUpperCase().replace(/[\s_\-.]+/g, "");

/** Libellé lisible de la référence verticale d'une source (« NGF-IGN69 (EPSG:5720) »), ou `null` si non déclarée. */
export function referenceVerticaleDe(s: SourceTerrainLue): string | null {
  const r = s.referenceVerticale;
  if (!r || r.statut !== "declaree") return null;
  return [r.libelle, r.code ? `(${r.code})` : ""].filter(Boolean).join(" ") || null;
}

/**
 * Chaque source utilisée doit déclarer la référence verticale du ±0,00 (système vertical du point de base, comparé au
 * code ou au libellé de la source) : sinon le chargement est refusé, sans conversion.
 */
export function controlerReferences(sources: readonly SourceTerrainLue[], systemeVertical: string | undefined | null): null | "vertical-absent" | "vertical-different" {
  if (!systemeVertical?.trim()) return "vertical-absent";
  const v = normaliser(systemeVertical);
  for (const s of sources) {
    const r = s.referenceVerticale;
    if (!r || r.statut !== "declaree") return "vertical-different";
    const noms = [r.code, r.libelle].filter((x): x is string => typeof x === "string" && x.length > 0).map(normaliser);
    if (!noms.includes(v)) return "vertical-different";
  }
  return null;
}

/** Résumé gardé sur le groupe du terrain (et affiché) : d'où vient chaque point. */
export interface InfoTerrainSite {
  /** Absent sur les anciens terrains, dont le repère ne peut pas être garanti. */
  readonly repere?: Pick<Emplacement,"latitude"|"longitude"|"nord">;
  readonly leve?: import("./planche-c3-leve.js").LeveSite;
  /** Les faces du levé précèdent les faces publiques dans le groupe fusionné. */
  readonly trianglesLeve?: number;
  readonly produit: ProduitTerrainSite;
  readonly largeur: number;
  readonly profondeur: number;
  readonly pas: number;
  /** Altitude du ±0,00 au chargement (système vertical déclaré du point de base). */
  readonly zero: number;
  readonly referenceVerticale: string;
  /** Système vertical déclaré du ±0,00 (point de base) au chargement : il nomme les cotes d'altitude (pas « NGF » en dur). */
  readonly systemeVertical?: string;
  readonly sources: readonly SourceTerrainLue[];
  readonly points: number;
  readonly lacunes: number;
  readonly triangles: number;
  /** Date du chargement (ISO), fournie par l'appelant. */
  readonly charge: string;
  /** Cotes de la grille posées (annotations), pour les remplacer ensemble. */
  readonly cotes?: readonly Id[];
  readonly pasCotes?: number;
  /** Repère de ses crédits (`OrigineSuivie.repereCredit`). */
  readonly repereCredit?: string;
  /** Crédit gardé tel que GeoData le rend ; absent d'un relief posé avant que ce soit le cas (X-377). */
  readonly creditEntier?: true;
}

/**
 * Un rang tel que GeoData le rend peut porter, à son bout, deux points presque confondus : GeoData mesure le profil dans
 * sa propre projection (Mercator transverse locale), où la ligne est plus longue de quelques dixièmes de millimètre que
 * dans le plan de la Planche ; il pose alors un point au dernier multiple du pas et un autre au bout (recette F09 sur
 * données réelles, 4 décembre 2026 : 2 522 points lus pour 2 501 annoncés). Le point plus proche que 1 % du pas de son
 * voisin est écarté, le bout est gardé : chaque rang retrouve les abscisses du plan.
 */
function sansDoublons(rang: readonly PointTerrainLu[], e: Emplacement, pas: number): PointTerrainLu[] {
  const r: PointTerrainLu[] = [];
  let precedent: { x: number; y: number } | null = null;
  for (const q of rang) {
    const d = versDessin(e, q.lon, q.lat);
    if (precedent && Math.hypot(d.x - precedent.x, d.y - precedent.y) < pas * 0.01) r.pop();
    r.push(q);
    precedent = d;
  }
  return r;
}

/**
 * Triangule les rangs lus (sud au nord, chacun ouest-est) dans le repère du dessin : deux triangles par maille, chacun
 * gardé seulement si ses trois sommets ont une altitude. Les normales regardent vers le haut. Avec `pas`, les points
 * presque confondus d'un rang sont d'abord ramenés à un seul (voir `sansDoublons`).
 */
export function construireTerrainSite(e: Emplacement, rangs: readonly (readonly PointTerrainLu[])[], zero: number | null, pas?: number): { readonly ok: true; readonly faces: Vec3[][][]; readonly points: number; readonly lacunes: number } | { readonly ok: false; readonly erreur: "zero" | "vide" } {
  if (zero === null || !Number.isFinite(zero)) return { ok: false, erreur: "zero" };
  const lus = pas !== undefined && pas > 0 ? rangs.map((r) => sansDoublons(r, e, pas)) : rangs;
  const grille = lus.map((r) => r.map((q): Vec3 | null => (q.altitude === null || !Number.isFinite(q.altitude) ? null : { ...versDessin(e, q.lon, q.lat), z: q.altitude - zero })));
  const points = grille.reduce((n, r) => n + r.length, 0);
  const lacunes = grille.reduce((n, r) => n + r.filter((q) => q === null).length, 0);
  const faces: Vec3[][][] = [];
  const tri = (a: Vec3 | null | undefined, b: Vec3 | null | undefined, c: Vec3 | null | undefined) => {
    if (!a || !b || !c) return;
    const aire = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(aire) < 1e-9) return;
    faces.push([aire > 0 ? [a, b, c] : [a, c, b]]);
  };
  for (let j = 0; j + 1 < grille.length; j++) {
    const r0 = grille[j]!;
    const r1 = grille[j + 1]!;
    const n = Math.min(r0.length, r1.length);
    for (let k = 0; k + 1 < n; k++) {
      tri(r0[k], r0[k + 1], r1[k + 1]);
      tri(r0[k], r1[k + 1], r1[k]);
    }
  }
  if (faces.length === 0) return { ok: false, erreur: "vide" };
  return { ok: true, faces, points, lacunes };
}

/** Le groupe du terrain chargé depuis GeoData (racine), s'il existe. */
export function terrainSiteDe(m: Modele): { readonly occurrence: Id; readonly info: InfoTerrainSite } | null {
  for (const o of Object.values(m.racine.occurrences)) {
    const d = o.donnees?.[CLE_TERRAIN_SITE] as unknown as InfoTerrainSite | undefined;
    if (d && typeof d === "object" && typeof d.pas === "number") return { occurrence: o.id, info: d };
  }
  return null;
}

/** Le relief chargé a été posé avant que son crédit soit gardé en entier : seul un nouveau chargement le met à jour. */
export function creditTerrainAReprendre(m: Modele): boolean {
  const t = terrainSiteDe(m);
  return t !== null && t.info.creditEntier !== true;
}

/**
 * Pose le terrain (sans historique ; l'appelant en fait un pas) : groupe « Terrain naturel · GeoData » (ou « Sursol ·
 * GeoData ») verrouillé, avec ses données de source. Un terrain GeoData déjà chargé est remplacé (avec ses cotes) ; un
 * terrain dessiné à la main n'est jamais touché.
 */
export function poserTerrainSite(m: Modele, faces: Vec3[][][], info: Omit<InfoTerrainSite, "cotes" | "pasCotes">, nom: string): { readonly modele: Modele; readonly occurrence: Id; readonly remplace: boolean } {
  let modele = m;
  const avant = terrainSiteDe(m);
  if (avant) {
    modele = retirerCotes(modele, avant.info.cotes ?? []);
    modele = verrouillerOccurrences(modele, [avant.occurrence], false).modele;
    modele = effacerEntites(modele, [avant.occurrence]).modele;
  }
  const g = creerGroupeDepuisFaces(modele, faces, { nom, tolerance: 1e-6 });
  // Les diagonales des mailles sont adoucies : la vue ne trace que la grille du terrain (maquette c3-etape-1b).
  const c = contexte(g.modele, g.occurrence);
  const diagonales = Object.values(c.aretes)
    .filter((a) => {
      const p = c.sommets[a.a]!.position;
      const q = c.sommets[a.b]!.position;
      return Math.abs(p.x - q.x) > 1e-6 && Math.abs(p.y - q.y) > 1e-6;
    })
    .map((a) => a.id);
  modele = diagonales.length ? adoucirAretes(g.modele, diagonales, true, { dans: g.occurrence }).modele : g.modele;
  // Le raccord du levé peut produire des chutes supprimées à la soudure.
  const provenance = info.leve ? { ...info, triangles: Object.keys(c.faces).length } : info;
  modele = definirDonneesOccurrence(modele, g.occurrence, { [CLE_TERRAIN_SITE]: provenance as unknown as Readonly<Record<string, unknown>> }).modele;
  modele = verrouillerOccurrences(modele, [g.occurrence], true).modele;
  return { modele, occurrence: g.occurrence, remplace: avant !== null };
}

function retirerCotes(m: Modele, ids: readonly Id[]): Modele {
  if (ids.length === 0) return m;
  return modifierAnnotations(m, (a) => {
    for (const id of ids) delete a.cotes[id];
  }).modele;
}

/** Triangles du terrain chargé, dans le repère du dessin (le groupe est posé sans transformation). */
export function trianglesDuTerrain(m: Modele, occurrence: Id): readonly (readonly [Vec3, Vec3, Vec3])[] {
  const o = m.racine.occurrences[occurrence];
  const def = o ? m.definitions[o.definition] : undefined;
  if (!o || !def) return [];
  const t = o.transformation;
  const c = contexte(m, occurrence);
  const p = (id: Id): Vec3 => appliquer(t, c.sommets[id]!.position);
  const r: [Vec3, Vec3, Vec3][] = [];
  for (const f of Object.values(def.contenu.faces)) {
    const b = f.exterieur;
    for (let i = 1; i + 1 < b.length; i++) r.push([p(b[0]!), p(b[i]!), p(b[i + 1]!)]);
  }
  return r;
}

export const MARGE_TERRAIN = 1e-9;

export function poidsTerrain(a: Vec3,b: Vec3,c: Vec3,x: number,y: number) {
  const d = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
  if (Math.abs(d) < 1e-12) return null;
  const l1 = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / d;
  const l2 = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / d;
  const l3 = 1 - l1 - l2;
  return [l1,l2,l3] as const;
}

/**
 * Altitude du terrain chargé au point (x, y) du dessin : z interpolé dans le triangle qui contient le point (plan du
 * triangle, pas d'autre lissage), avec la source du chargement ; `null` hors du terrain ou dans une lacune.
 */
export function altitudeTerrainSite(m: Modele, x: number, y: number): { readonly z: number; readonly info: InfoTerrainSite; readonly sourceLeve?: string } | null {
  const t = terrainSiteDe(m);
  if (!t) return null;
  for (const [index, [a, b, c]] of trianglesDuTerrain(m, t.occurrence).entries()) {
    const poids = poidsTerrain(a,b,c,x,y);
    if (poids && poids.every(v=>v>=-MARGE_TERRAIN)) {
      const [l1,l2,l3] = poids;
      const leve = index < (t.info.trianglesLeve ?? 0) ? t.info.leve : undefined;
      return { z: l1 * a.z + l2 * b.z + l3 * c.z, info: t.info, ...(leve ? { sourceLeve: leve.source } : {}) };
    }
  }
  return null;
}

/**
 * Grille de cotes d'altitude (zéro et système vertical du terrain chargé) sur le terrain chargé : un point tous les `pas` dans l'emprise du chargement, coté s'il
 * tombe sur le terrain (pas de cote dans une lacune). Les cotes précédentes de la grille sont remplacées ; sans historique.
 */
export function poserGrilleCotesTerrain(m: Modele, pas: number): { readonly ok: true; readonly modele: Modele; readonly cotes: number; readonly omises: number } | { readonly ok: false; readonly erreur: "terrain" | "reglage" | "trop-grand" } {
  const t = terrainSiteDe(m);
  if (!t) return { ok: false, erreur: "terrain" };
  if (!(Number.isFinite(pas) && pas > 0)) return { ok: false, erreur: "reglage" };
  if (nombreAbscisses(t.info.largeur, pas) * nombreAbscisses(t.info.profondeur, pas) > PLAFOND_POINTS_TERRAIN_SITE / 10) return { ok: false, erreur: "trop-grand" };
  const xs = abscisses(t.info.largeur, pas).map((v) => v - t.info.largeur / 2);
  const ys = abscisses(t.info.profondeur, pas).map((v) => v - t.info.profondeur / 2);
  const points: Vec3[] = [];
  let omises = 0;
  for (const y of ys)
    for (const x of xs) {
      // Un point du bord de l'emprise peut tomber un dixième de millimètre hors du terrain (aller-retour WGS 84 du
      // profil) : il est relu à 1 mm vers l'intérieur, et coté à sa place. Sinon il est compté hors du terrain.
      const a = altitudeTerrainSite(m, x, y) ?? altitudeTerrainSite(m, x - Math.sign(x) * 1e-3, y - Math.sign(y) * 1e-3);
      if (a) points.push({ x, y, z: a.z });
      else omises++;
    }
  let modele = retirerCotes(m, t.info.cotes ?? []);
  const r = modifierAnnotations(modele, (a, id) => {
    const ids: Id[] = [];
    for (const p of points) {
      const cid = id("c");
      a.cotes[cid] = { id: cid, genre: "niveau", point: p, reference: "ngf", altitudeZero: t.info.zero, ...(t.info.systemeVertical ? { systeme: t.info.systemeVertical } : {}), position: { x: p.x + pas * 0.15, y: p.y + pas * 0.15, z: p.z } };
      ids.push(cid);
    }
    return ids;
  });
  modele = r.modele;
  const occ = modele.racine.occurrences[t.occurrence]!;
  const info: InfoTerrainSite = { ...t.info, cotes: r.extra, pasCotes: pas };
  modele = verrouillerOccurrences(modele, [t.occurrence], false).modele;
  modele = definirDonneesOccurrence(modele, t.occurrence, { ...(occ.donnees ?? {}), [CLE_TERRAIN_SITE]: info as unknown as Readonly<Record<string, unknown>> }).modele;
  modele = verrouillerOccurrences(modele, [t.occurrence], true).modele;
  return { ok: true, modele, cotes: points.length, omises };
}

/** Mots d'une mention repliés sur `max` signes par ligne ; rien n'est tronqué. */
export function replierMention(mention: string, max: number): readonly string[] {
  const lignes: string[] = [];
  for (const mot of mention.split(/\s+/)) {
    const derniere = lignes.at(-1);
    if (derniere !== undefined && derniere.length + 1 + mot.length <= max) lignes[lignes.length - 1] = `${derniere} ${mot}`;
    else lignes.push(mot);
  }
  return lignes;
}
