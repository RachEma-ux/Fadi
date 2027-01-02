/**
 * GEO-OSM · Contexte OpenStreetMap lu à l'emprise (voirie, bâti voisin, végétation et eau). Logique pure, sans réseau ni base.
 *
 * Les couches OSM du catalogue sont des extractions nationales bornées à `OBJETS_PAR_COUCHE` objets : la voirie et le
 * bâti ne peuvent être lus qu'à l'emprise. L'unité demandée et mise en cache est la **maille fixe** de 0,01° (environ
 * 1,1 km), alignée sur une grille mondiale : une requête ne révèle jamais que des mailles entières.
 *
 * Confidentialité (sortie `osm-contexte`) : sans site privé actif, les mailles de la vue sont lues. Site privé actif :
 * aucune requête n'est paramétrée par la vue ; seule l'**emprise anonymisée** est permise, sur geste explicite : le bloc
 * de 3 × 3 mailles aligné sur une grille de 0,03° (environ 3,3 km) qui contient le centre de la vue, demandé en entier.
 * Une maille déjà en cache pour l'espace ne sort pas ; le cache est tenu par espace (une maille lue par un autre espace
 * est, pour celui-ci, une maille jamais lue).
 *
 * Rien d'inventé : une maille illisible (fournisseur absent, panne, quota, trop d'objets, réponse trop lourde) est
 * « non évaluée » avec son motif, jamais une maille vide ; rien n'est tronqué. Une voie sans classe connue reste
 * « classe non évaluée », jamais rangée en desserte.
 *
 * Végétation et eau (GWS-556) : mêmes mailles, même fiche, même quota. Réponse lue par `lireReponseOverpass`, objets
 * servis par `selectionObjetsOsm` et `reponseObjetsEmpriseOsm`, comme la voirie et le bâti. Arbres isolés, alignements
 * d'arbres et mer (trait de côte) ne sont pas lus : leur absence n'est jamais une absence sur le terrain.
 */
import type { Usage } from "./droits.js";
import { motifFicheConnecteur, type LectureFicheConnecteur } from "./fiche-connecteur.js";

/** Longueur d'un texte en octets UTF-8 (sans allouer de tampon). */
export function octetsUtf8(texte: string): number {
  let n = 0;
  for (let i = 0; i < texte.length; i++) {
    const c = texte.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < texte.length && (texte.charCodeAt(i + 1) & 0xfc00) === 0xdc00) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

import { objetRetenuParFiltre, type FiltreClasse } from "./filtre-classe.js";

/** Mailles au plus d'une lecture à l'emprise (4 × 4 pour un côté de 0,02° décalé sur la grille). */
export const MAILLES_MAX_EMPRISE_OSM = 16;

/** Pas de la grille des mailles, en degrés. */
export const PAS_MAILLE_OSM = 0.01;
/** Côté du bloc anonymisé, en mailles (3 × 3 mailles, soit 0,03°). */
export const MAILLES_PAR_BLOC_OSM = 3;
/** Mailles demandées au plus par appel (un bloc anonymisé entier). */
export const MAILLES_MAX_APPEL_OSM = 9;
/** Objets au plus dans une maille : au-delà, la maille est non évaluée (borne de la lecture GeoData, rien de tronqué). */
export const OBJETS_MAX_MAILLE_OSM = 5000;
/** Taille maximale d'une réponse du fournisseur pour une maille, en octets : au-delà, la maille est non évaluée. */
export const OCTETS_MAX_MAILLE_OSM = 10 * 1024 * 1024;
/** Durée de validité d'une maille lue, en jours : au-delà, elle est relue (et reste servie si la relecture échoue). */
export const JOURS_VALIDITE_MAILLE_OSM = 30;

export const COUCHES_OSM = ["voirie", "bati", "vegetation", "eau"] as const;
export type CoucheOsm = (typeof COUCHES_OSM)[number];

/** Déclaration des couches lues à l'emprise ; `balises` : balises dont l'une au moins porte la classe de l'objet. */
export const COUCHES_OSM_EMPRISE: Readonly<Record<CoucheOsm, {
  readonly id: string; readonly versionId: string; readonly titre: string; readonly typeGeometrie: "ligne" | "polygone" | "mixte";
  readonly balises: readonly string[]; readonly zoomMin: number; readonly proprietesExposees: readonly string[];
}>> = Object.freeze({
  voirie: Object.freeze({
    id: "osm-emprise-voirie", versionId: "osm-emprise-voirie-lecture", titre: "Voirie (OpenStreetMap)", typeGeometrie: "ligne",
    balises: Object.freeze(["highway"]), zoomMin: 13, proprietesExposees: Object.freeze(["highway", "name", "classe", "bridge", "tunnel", "maxheight:physical", "pont"]),
  }),
  bati: Object.freeze({
    id: "osm-emprise-bati", versionId: "osm-emprise-bati-lecture", titre: "Bâti voisin (OpenStreetMap)", typeGeometrie: "polygone",
    balises: Object.freeze(["building"]), zoomMin: 15, proprietesExposees: Object.freeze(["building", "name", "height", "building:levels"]),
  }),
  vegetation: Object.freeze({
    id: "osm-emprise-vegetation", versionId: "osm-emprise-vegetation-lecture", titre: "Végétation, parcs et jardins (OpenStreetMap)", typeGeometrie: "polygone",
    balises: Object.freeze(["natural", "landuse", "leisure"]), zoomMin: 13, proprietesExposees: Object.freeze(["natural", "landuse", "leisure", "name"]),
  }),
  eau: Object.freeze({
    id: "osm-emprise-eau", versionId: "osm-emprise-eau-lecture", titre: "Eau (OpenStreetMap)", typeGeometrie: "mixte",
    balises: Object.freeze(["natural", "waterway", "landuse"]), zoomMin: 13,
    proprietesExposees: Object.freeze(["natural", "waterway", "landuse", "water", "name", "intermittent", "tunnel", "forme"]),
  }),
});

/** Couche OSM à l'emprise désignée par son identifiant de catalogue, sinon `null`. */
export function coucheOsmDeId(id: unknown): CoucheOsm | null {
  return COUCHES_OSM.find((c) => COUCHES_OSM_EMPRISE[c].id === id) ?? null;
}

export type EmpriseOsm = readonly [number, number, number, number];

/** Indice de grille d'une coordonnée (arrondie au 10⁻⁷ degré, pour qu'une borne écrite pile ne glisse pas). */
const indice = (v: number, pas: number): number => Math.floor(Math.round(v * 1e7) / Math.round(pas * 1e7));
const arrondi = (v: number): number => Math.round(v * 1e7) / 1e7;

/** Identifiant d'une maille : « i_j » (indices de longitude et de latitude sur la grille de 0,01°). */
export const idMaille = (i: number, j: number): string => `${i}_${j}`;

/** Maille contenant un point (lon, lat). */
export function mailleDuPoint(lon: number, lat: number): string {
  return idMaille(indice(lon, PAS_MAILLE_OSM), indice(lat, PAS_MAILLE_OSM));
}

/** Indices d'un identifiant de maille, sinon `null` (identifiant mal formé ou hors du globe). */
export function lireMaille(id: unknown): { readonly i: number; readonly j: number } | null {
  if (typeof id !== "string") return null;
  const m = /^(-?\d{1,5})_(-?\d{1,4})$/.exec(id);
  if (!m) return null;
  const i = Number(m[1]), j = Number(m[2]);
  if (i < -18000 || i >= 18000 || j < -9000 || j >= 9000) return null;
  return { i, j };
}

/** Emprise [ouest, sud, est, nord] d'une maille. */
export function empriseMaille(id: string): EmpriseOsm {
  const m = lireMaille(id);
  if (!m) throw new Error(`Maille invalide : ${id}`);
  return [arrondi(m.i * PAS_MAILLE_OSM), arrondi(m.j * PAS_MAILLE_OSM), arrondi((m.i + 1) * PAS_MAILLE_OSM), arrondi((m.j + 1) * PAS_MAILLE_OSM)];
}

/** Emprise WGS 84 valide, sinon `null`. */
export function empriseValide(b: readonly number[]): EmpriseOsm | null {
  if (b.length !== 4 || b.some((v) => !Number.isFinite(v))) return null;
  const [o, s, e, n] = b as [number, number, number, number];
  return o >= -180 && e <= 180 && s >= -90 && n <= 90 && o < e && s < n ? [o, s, e, n] : null;
}

/** Mailles qui recoupent une emprise (bords exclus côté est et nord), triées ; `null` au-delà de `max`. */
export function maillesDeEmprise(b: EmpriseOsm, max = MAILLES_MAX_APPEL_OSM): string[] | null {
  const [o, s, e, n] = b;
  const i0 = indice(o, PAS_MAILLE_OSM), j0 = indice(s, PAS_MAILLE_OSM);
  // Une borne est/nord posée pile sur une ligne de grille n'entame pas la maille suivante.
  const i1 = Math.ceil(Math.round(e * 1e7) / 1e5) - 1, j1 = Math.ceil(Math.round(n * 1e7) / 1e5) - 1;
  const nb = (i1 - i0 + 1) * (j1 - j0 + 1);
  if (nb <= 0 || nb > max) return null;
  const r: string[] = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) r.push(idMaille(i, j));
  return r;
}

/**
 * Bloc anonymisé : les 3 × 3 mailles du bloc de 0,03° aligné sur la grille qui contient le centre de la vue, et son
 * emprise. Seul ce bloc, entier, peut être demandé quand un site privé est actif : ni la position ni la forme du site
 * n'en dépendent au-delà du bloc.
 */
export function blocAnonymise(vue: EmpriseOsm): { readonly mailles: string[]; readonly emprise: EmpriseOsm } {
  const cx = (vue[0] + vue[2]) / 2, cy = (vue[1] + vue[3]) / 2;
  const pas = PAS_MAILLE_OSM * MAILLES_PAR_BLOC_OSM;
  const bi = indice(cx, pas), bj = indice(cy, pas);
  const mailles: string[] = [];
  for (let j = 0; j < MAILLES_PAR_BLOC_OSM; j++) for (let i = 0; i < MAILLES_PAR_BLOC_OSM; i++) mailles.push(idMaille(bi * 3 + i, bj * 3 + j));
  return { mailles, emprise: [arrondi(bi * pas), arrondi(bj * pas), arrondi((bi + 1) * pas), arrondi((bj + 1) * pas)] };
}

/** Le jeu de mailles est-il exactement un bloc anonymisé entier ? */
export function estBlocAnonymise(mailles: readonly string[]): boolean {
  if (mailles.length !== MAILLES_PAR_BLOC_OSM ** 2) return false;
  const m = lireMaille(mailles[0]);
  if (!m) return false;
  const attendu = blocAnonymise(empriseMaille(mailles[0]!)).mailles;
  return [...mailles].sort().join(",") === [...attendu].sort().join(",");
}

/** Motifs d'une maille non évaluée (textes source, traduits par l'interface). */
export const MOTIFS_OSM = Object.freeze({
  fournisseurAbsent: "Aucun fournisseur Overpass configuré.",
  fournisseurRefuse: "Fournisseur Overpass refusé par la configuration :",
  redirection: "Redirection du fournisseur Overpass refusée.",
  budget: "Quota du jour vers le fournisseur atteint.",
  indisponible: "Fournisseur Overpass indisponible.",
  recul: "Fournisseur Overpass saturé : nouvel essai après un délai.",
  tropObjets: `Plus de ${OBJETS_MAX_MAILLE_OSM} objets dans la zone : rien n'est tronqué ni affiché en partie.`,
  tropLourd: "Réponse du fournisseur trop lourde pour la zone : rien n'est tronqué ni affiché en partie.",
  illisible: "Réponse du fournisseur illisible.",
  sitePrive: "Site privé actif : aucune lecture automatique.",
  nonLue: "Zone non lue.",
});

// ——— Voirie : classes ———

export const CLASSES_VOIRIE = ["principale", "secondaire", "desserte", "non-evaluee"] as const;
export type ClasseVoirie = (typeof CLASSES_VOIRIE)[number];

/** Valeurs `highway` demandées au fournisseur (la voirie carrossable ; les chemins piétons ne sont pas lus). */
export const HIGHWAY_LUS = Object.freeze([
  "motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link",
  "secondary", "secondary_link", "tertiary", "tertiary_link",
  "residential", "unclassified", "living_street", "service", "road",
]);

/**
 * Classe d'une voie depuis sa balise `highway`, telle que la source l'écrit. `road` (classe inconnue de la source) et
 * toute autre valeur donnent « non-evaluee » : jamais rangée en desserte par défaut.
 */
export function classeVoirie(highway: unknown): ClasseVoirie {
  switch (highway) {
    case "motorway": case "motorway_link": case "trunk": case "trunk_link": case "primary": case "primary_link": return "principale";
    case "secondary": case "secondary_link": case "tertiary": case "tertiary_link": return "secondaire";
    case "residential": case "unclassified": case "living_street": case "service": return "desserte";
    default: return "non-evaluee";
  }
}

// ——— Bâti : hauteur ———

/**
 * Hauteur d'un bâtiment en mètres, seulement si la source la donne dans `height` (nombre, mètres sous-entendus ou
 * écrits). Toute autre écriture (pieds, plage, virgule) et le seul nombre de niveaux donnent `null` : « non évaluée »,
 * jamais déduite d'une hauteur d'étage supposée.
 */
export function hauteurBatiM(height: unknown): number | null {
  if (typeof height !== "string" && typeof height !== "number") return null;
  const m = /^(\d{1,4}(?:\.\d+)?)\s*m?$/.exec(String(height).trim());
  const v = m ? Number(m[1]) : 0;
  return v > 0 ? v : null;
}

// ——— Végétation et eau : valeurs lues ———

/** Valeurs demandées au fournisseur pour une balise. */
export type ValeursOsm = Readonly<Record<string, readonly string[]>>;

/** Surfaces de végétation, parcs et jardins, telles que la source les classe (un parc n'est pas forcément planté). */
export const VEGETATION_LUE: ValeursOsm = Object.freeze({
  natural: Object.freeze(["wood", "scrub", "heath", "grassland"]),
  landuse: Object.freeze(["forest", "orchard", "vineyard", "meadow", "grass", "village_green"]),
  leisure: Object.freeze(["park", "garden"]),
});
/** Surfaces en eau. Un bassin de rétention (`landuse=basin`) n'est pas lu : il peut être sec. */
export const EAU_SURFACES_LUES: ValeursOsm = Object.freeze({
  natural: Object.freeze(["water"]), waterway: Object.freeze(["riverbank"]), landuse: Object.freeze(["reservoir"]),
});
/** Cours d'eau dessinés en ligne. */
export const EAU_LIGNES_LUES: ValeursOsm = Object.freeze({ waterway: Object.freeze(["river", "stream", "canal", "drain", "ditch"]) });

const porte = (tags: Record<string, unknown>, valeurs: ValeursOsm): boolean =>
  Object.entries(valeurs).some(([k, v]) => typeof tags[k] === "string" && v.includes(tags[k]));

/** Forme d'un objet d'eau : surface, cours permanent, ou cours intermittent ou couvert (oued, canal busé), dessiné en tirets. */
export type FormeEau = "surface" | "cours" | "cours-intermittent";
const formeCours = (tags: Record<string, unknown>): FormeEau =>
  tags["intermittent"] === "yes" || (typeof tags["tunnel"] === "string" && tags["tunnel"] !== "no") ? "cours-intermittent" : "cours";

// ——— Requête et réponse du fournisseur ———

/**
 * Requête Overpass QL d'une maille (bbox au format Overpass : sud, ouest, nord, est). Le filtre d'emprise est posé sur
 * chaque instruction, **sans** réglage `[bbox]` global : un `[bbox]` global découperait aussi la géométrie rendue par
 * `out geom` à la maille, et un bâtiment à cheval sur deux mailles reviendrait en anneau ouvert, écarté des deux côtés.
 * Ici chaque objet qui recoupe la maille revient entier ; un objet lu dans deux mailles est dédoublonné par son code.
 */
export function requeteOverpass(couche: CoucheOsm, maille: string): string {
  const [o, s, e, n] = empriseMaille(maille);
  const bbox = `${s},${o},${n},${e}`;
  const entete = `[out:json][timeout:60][maxsize:${OCTETS_MAX_MAILLE_OSM * 4}];`;
  const filtres = (v: ValeursOsm) => Object.entries(v).map(([k, l]) => `["${k}"~"^(${l.join("|")})$"]`);
  const surfaces = (v: ValeursOsm) => filtres(v).map((f) => `way${f}(${bbox});relation${f}["type"="multipolygon"](${bbox});`).join("");
  switch (couche) {
    case "voirie": return `${entete}way["highway"~"^(${HIGHWAY_LUS.join("|")})$"](${bbox});out tags geom;`;
    case "bati": return `${entete}(way["building"](${bbox});relation["building"]["type"="multipolygon"](${bbox}););out tags geom;`;
    case "vegetation": return `${entete}(${surfaces(VEGETATION_LUE)});out tags geom;`;
    case "eau": return `${entete}(${surfaces(EAU_SURFACES_LUES)}${filtres(EAU_LIGNES_LUES).map((f) => `way${f}(${bbox});`).join("")});out tags geom;`;
  }
}

export interface ObjetOsm {
  readonly code: string;
  readonly geometrie: { readonly type: "LineString" | "Polygon" | "MultiPolygon"; readonly coordinates: unknown };
  readonly proprietes: Readonly<Record<string, string | number>>;
}

export type LectureMaille =
  | { readonly etat: "lue"; readonly objets: readonly ObjetOsm[]; readonly ecartes: number; readonly baseOsm: string | null }
  | { readonly etat: "non-evaluee"; readonly motif: string };

const point = (p: unknown): [number, number] | null => {
  const o = p as { lon?: unknown; lat?: unknown } | null;
  return o && typeof o.lon === "number" && typeof o.lat === "number" && Number.isFinite(o.lon) && Number.isFinite(o.lat)
    ? [arrondi(o.lon), arrondi(o.lat)] : null;
};
const ligne = (g: unknown): [number, number][] | null => {
  if (!Array.isArray(g)) return null;
  const pts = g.map(point);
  return pts.every((p): p is [number, number] => p !== null) ? pts : null;
};
const fermee = (pts: readonly [number, number][]): boolean =>
  pts.length >= 4 && pts[0]![0] === pts[pts.length - 1]![0] && pts[0]![1] === pts[pts.length - 1]![1];

type Point = [number, number];
const memePoint = (a: Point, b: Point): boolean => a[0] === b[0] && a[1] === b[1];

/**
 * Anneaux fermés d'un multipolygone dont le contour est découpé en plusieurs voies (forme normale des forêts et des plans
 * d'eau) : les voies sont mises bout à bout par leurs extrémités communes, sommet pour sommet. Une extrémité libre ou
 * partagée par plus de deux voies ne se tranche pas : `null`, l'objet est écarté, jamais réparé.
 */
export function anneauxAssembles(voies: readonly (readonly Point[])[]): Point[][] | null {
  const anneaux: Point[][] = [];
  const restantes: Point[][] = [];
  for (const v of voies) {
    if (v.length < 2) return null;
    if (memePoint(v[0]!, v[v.length - 1]!)) { if (v.length < 4) return null; anneaux.push([...v]); } else restantes.push([...v]);
  }
  const cle = (p: Point) => `${p[0]},${p[1]}`;
  const bouts = new Map<string, number>();
  for (const v of restantes) for (const p of [v[0]!, v[v.length - 1]!]) bouts.set(cle(p), (bouts.get(cle(p)) ?? 0) + 1);
  if ([...bouts.values()].some((n) => n !== 2)) return null;
  while (restantes.length) {
    const a = restantes.pop()!;
    while (!memePoint(a[0]!, a[a.length - 1]!)) {
      const fin = a[a.length - 1]!;
      const k = restantes.findIndex((v) => memePoint(v[0]!, fin) || memePoint(v[v.length - 1]!, fin));
      if (k < 0) return null;
      const [v] = restantes.splice(k, 1);
      a.push(...(memePoint(v![0]!, fin) ? v! : [...v!].reverse()).slice(1));
    }
    if (a.length < 4) return null;
    anneaux.push(a);
  }
  return anneaux;
}

const dansAnneau = (p: Point, a: readonly Point[]): boolean => {
  let dedans = false;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [xi, yi] = a[i]!, [xj, yj] = a[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
};

/** Ligne membre d'une relation sans rôle : contour ou trou, rien ne le dit ; la relation est écartée. */
const sansRole = (m: Record<string, unknown>): boolean => m["geometry"] !== undefined && !m["role"];

/** Surface d'une relation : contours assemblés, chaque trou rattaché au seul contour qui le contient en entier ; sinon `null`. */
function surfaceRelation(membres: readonly Record<string, unknown>[]): Point[][][] | null {
  const voies = (role: string) => membres.filter((m) => m["role"] === role).map((m) => ligne(m["geometry"]));
  if (membres.some(sansRole)) return null;
  const ext = voies("outer"), int = voies("inner");
  if (ext.length === 0 || [...ext, ...int].some((v) => v === null)) return null;
  const contours = anneauxAssembles(ext as Point[][]), trous = anneauxAssembles(int as Point[][]);
  if (!contours || !trous) return null;
  const polygones = contours.map((c) => [c]);
  const boites = contours.map((c) => empriseObjetOsm({ type: "Polygon", coordinates: [c] })!);
  for (const t of trous) {
    // Un trou peut toucher son contour en un sommet : la majorité stricte de sommets répartis (16 au plus, coût borné)
    // décide, et un seul contour doit convenir.
    const pas = Math.max(1, Math.floor(t.length / 16)), temoins = t.filter((_, k) => k % pas === 0);
    const [o, s, e, n] = empriseObjetOsm({ type: "Polygon", coordinates: [t] })!;
    const possibles = polygones.filter(([c], k) => {
      const [bo, bs, be, bn] = boites[k]!;
      return bo <= o && bs <= s && be >= e && bn >= n && temoins.filter((p) => dansAnneau(p, c!)).length * 2 > temoins.length;
    });
    if (possibles.length !== 1) return null;
    possibles[0]!.push(t);
  }
  return polygones;
}

/** Objet de végétation ou d'eau d'un élément Overpass ; `null` : hors des valeurs lues ou géométrie illisible. */
function objetSurfacique(couche: "vegetation" | "eau", el: Record<string, unknown>, tags: Record<string, unknown>): ObjetOsm | null {
  const enSurface = porte(tags, couche === "eau" ? EAU_SURFACES_LUES : VEGETATION_LUE);
  const enLigne = !enSurface && couche === "eau" && porte(tags, EAU_LIGNES_LUES);
  if (!enSurface && !enLigne) return null;
  const proprietes = (forme: FormeEau) => ({ ...proprietesOsm(couche, tags), ...(couche === "eau" ? { forme } : {}) });
  if (el["type"] === "way") {
    const pts = ligne(el["geometry"]);
    if (!pts || pts.length < 2) return null;
    if (enLigne) return { code: `w${String(el["id"])}`, geometrie: { type: "LineString", coordinates: pts }, proprietes: proprietes(formeCours(tags)) };
    return fermee(pts) ? { code: `w${String(el["id"])}`, geometrie: { type: "Polygon", coordinates: [pts] }, proprietes: proprietes("surface") } : null;
  }
  if (el["type"] !== "relation" || !enSurface || !Array.isArray(el["members"])) return null;
  const coordinates = surfaceRelation(el["members"] as Record<string, unknown>[]);
  return coordinates && { code: `r${String(el["id"])}`, geometrie: { type: "MultiPolygon", coordinates }, proprietes: proprietes("surface") };
}

/** Propriétés gardées d'un objet : la balise de la couche et les seules autres déclarées, telles que la source les écrit. */
function proprietesOsm(couche: CoucheOsm, tags: Record<string, unknown>): Record<string, string | number> {
  const p: Record<string, string | number> = {};
  for (const k of COUCHES_OSM_EMPRISE[couche].proprietesExposees) {
    const v = tags[k];
    if (typeof v === "string" && v !== "") p[k] = v;
  }
  if (couche === "voirie") {
    p["classe"] = classeVoirie(tags["highway"]);
    // Écrit pour chaque voie : une zone lue avant cette balise ne dit rien de ses ponts, elle n'en annonce pas zéro.
    p["pont"] = typeof tags["bridge"] === "string" && tags["bridge"] !== "" && tags["bridge"] !== "no" ? "oui" : "non";
  }
  return p;
}

/**
 * Lit la réponse JSON d'Overpass pour une maille : voies en lignes (`w<id>`), bâtiments en polygones fermés (`w<id>`)
 * ou en multipolygones dont chaque anneau extérieur est fermé (`r<id>`). Un objet sans géométrie lisible, un bâtiment
 * ouvert ou une relation dont un anneau n'est pas fermé est écarté et compté (`ecartes`), jamais réparé. Au-delà de
 * `OBJETS_MAX_MAILLE_OSM` objets, la maille est non évaluée. Végétation et eau : `objetSurfacique`.
 */
export function lireReponseOverpass(couche: CoucheOsm, texte: string): LectureMaille {
  // Taille comptée en octets UTF-8, jamais en caractères (un caractère hors ASCII pèse 2 à 4 octets).
  if (octetsUtf8(texte) > OCTETS_MAX_MAILLE_OSM) return { etat: "non-evaluee", motif: MOTIFS_OSM.tropLourd };
  let d: unknown;
  try { d = JSON.parse(texte); } catch { return { etat: "non-evaluee", motif: MOTIFS_OSM.illisible }; }
  const r = d as { elements?: unknown; osm3s?: { timestamp_osm_base?: unknown }; remark?: unknown };
  if (!r || !Array.isArray(r.elements)) return { etat: "non-evaluee", motif: MOTIFS_OSM.illisible };
  // Overpass signale un délai ou une mémoire dépassés par une remarque, avec une réponse partielle : jamais servie.
  if (typeof r.remark === "string" && /runtime error|timed out|out of memory/i.test(r.remark)) return { etat: "non-evaluee", motif: MOTIFS_OSM.tropLourd };
  const baseOsm = typeof r.osm3s?.timestamp_osm_base === "string" ? r.osm3s.timestamp_osm_base : null;
  const objets: ObjetOsm[] = [];
  let ecartes = 0;
  for (const el of r.elements as Record<string, unknown>[]) {
    const tags = (typeof el["tags"] === "object" && el["tags"] !== null ? el["tags"] : {}) as Record<string, unknown>;
    if (couche === "voirie") {
      const pts = el["type"] === "way" ? ligne(el["geometry"]) : null;
      if (!pts || pts.length < 2 || typeof tags["highway"] !== "string") { ecartes++; continue; }
      objets.push({ code: `w${String(el["id"])}`, geometrie: { type: "LineString", coordinates: pts }, proprietes: proprietesOsm(couche, tags) });
      continue;
    }
    if (couche !== "bati") {
      const objet = objetSurfacique(couche, el, tags);
      if (objet) objets.push(objet); else ecartes++;
      if (objets.length > OBJETS_MAX_MAILLE_OSM) break;
      continue;
    }
    if (typeof tags["building"] !== "string" || tags["building"] === "no") { ecartes++; continue; }
    if (el["type"] === "way") {
      const pts = ligne(el["geometry"]);
      if (!pts || !fermee(pts)) { ecartes++; continue; }
      objets.push({ code: `w${String(el["id"])}`, geometrie: { type: "Polygon", coordinates: [pts] }, proprietes: proprietesOsm(couche, tags) });
    } else if (el["type"] === "relation" && Array.isArray(el["members"])) {
      const membres = el["members"] as Record<string, unknown>[];
      const exterieurs = membres.filter((m) => m["role"] === "outer").map((m) => ligne(m["geometry"]));
      const interieurs = membres.filter((m) => m["role"] === "inner").map((m) => ligne(m["geometry"]));
      if (membres.some(sansRole) || exterieurs.length === 0 || [...exterieurs, ...interieurs].some((a) => !a || !fermee(a))) { ecartes++; continue; }
      // Les trous sont rattachés à l'extérieur unique ; avec plusieurs extérieurs et des trous, l'appartenance n'est pas
      // attestée : écarté plutôt que deviné.
      if (exterieurs.length > 1 && interieurs.length > 0) { ecartes++; continue; }
      const coordinates = exterieurs.length === 1 ? [[exterieurs[0], ...interieurs]] : exterieurs.map((a) => [a]);
      objets.push({ code: `r${String(el["id"])}`, geometrie: { type: "MultiPolygon", coordinates }, proprietes: proprietesOsm(couche, tags) });
    } else ecartes++;
    if (objets.length > OBJETS_MAX_MAILLE_OSM) break;
  }
  if (objets.length > OBJETS_MAX_MAILLE_OSM) return { etat: "non-evaluee", motif: MOTIFS_OSM.tropObjets };
  return { etat: "lue", objets, ecartes, baseOsm };
}

// ——— Lecture servie ———

/** Emprise [ouest, sud, est, nord] d'une géométrie (tous ses sommets), sinon `null`. */
export function empriseObjetOsm(g: ObjetOsm["geometrie"]): EmpriseOsm | null {
  let o = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const parcourir = (c: unknown): void => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === "number" && typeof c[1] === "number") {
      o = Math.min(o, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); return;
    }
    for (const x of c) parcourir(x);
  };
  parcourir(g.coordinates);
  return Number.isFinite(o) ? [o, s, e, n] : null;
}

const recoupe = (a: EmpriseOsm, b: EmpriseOsm): boolean => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

/**
 * Objets servis pour une emprise depuis les mailles lues : un objet à cheval sur plusieurs mailles n'est rendu qu'une
 * fois (même code) ; filtrés par recouvrement d'emprise. Les mailles doivent toutes être lues (contrôlé par l'appelant).
 */
export function objetsDansEmprise(mailles: readonly { readonly objets: readonly ObjetOsm[] }[], emprise: EmpriseOsm): ObjetOsm[] {
  const vus = new Map<string, ObjetOsm>();
  for (const m of mailles) for (const ob of m.objets) {
    if (vus.has(ob.code)) continue;
    const e = empriseObjetOsm(ob.geometrie);
    if (e && recoupe(e, emprise)) vus.set(ob.code, ob);
  }
  return [...vus.values()].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
}

/** Emprise couverte par un ensemble de mailles (rectangle englobant), sinon `null`. */
export function empriseDesMailles(mailles: readonly string[]): EmpriseOsm | null {
  const es = mailles.filter((m) => lireMaille(m)).map(empriseMaille);
  if (es.length === 0) return null;
  return [Math.min(...es.map((e) => e[0])), Math.min(...es.map((e) => e[1])), Math.max(...es.map((e) => e[2])), Math.max(...es.map((e) => e[3]))];
}

/** Une maille lue est-elle encore valide à `maintenant` ? */
export function mailleValide(lueLe: Date | string | null, maintenant: Date): boolean {
  if (!lueLe) return false;
  const t = new Date(lueLe).getTime();
  return Number.isFinite(t) && maintenant.getTime() - t < JOURS_VALIDITE_MAILLE_OSM * 86_400_000;
}

/**
 * Décision de lecture distante d'un appel : mode `vue` sans site privé actif, ou bloc anonymisé entier sur geste
 * explicite. Site privé actif et mode `vue` : refus (seul le cache est servi).
 */
export function decisionLectureOsm(sitePriveActif: boolean, mode: "vue" | "bloc", mailles: readonly string[]):
  { readonly autorisee: true } | { readonly autorisee: false; readonly motif: string } {
  if (!sitePriveActif) return { autorisee: true };
  if (mode === "bloc" && estBlocAnonymise(mailles)) return { autorisee: true };
  return { autorisee: false, motif: MOTIFS_OSM.sitePrive };
}

// ——— Entrée de catalogue ———

/** Usages qu'exige l'annonce d'une couche à l'emprise au catalogue et sa lecture par la Planche (objets-emprise). */
export const USAGES_OSM_EMPRISE: readonly Usage[] = Object.freeze(["consultation", "export"]);
/** Usages qu'exige une requête au fournisseur : afficher la maille et la garder en cache. */
export const USAGES_OSM_LECTURE: readonly Usage[] = Object.freeze(["consultation", "stockage"]);

const COULEURS_CATALOGUE_OSM: Readonly<Record<CoucheOsm, string>> = Object.freeze({ voirie: "#577079", bati: "#8aa3a8", vegetation: "#D4DACE", eau: "#B5D3D6" });

/**
 * Entrée de catalogue d'une couche lue à l'emprise, au format des couches consultables (`GET /catalogue`). Producteur,
 * licence, attribution et droits viennent de la **fiche de connecteur** relue (`docs/geodata/sources/connecteurs/`,
 * règle du 22.12.2026) : rien n'est déclaré dans le code. Fiche absente, invalide, ou usage `consultation` / `export`
 * non autorisé : `null` (couche inactive). Aucune maille lue : `null` (rien n'est annoncé sans donnée). La qualification
 * porte sur la source, jamais sur l'exactitude des objets (mention de la fiche). Les objets sont servis depuis le cache.
 */
export function entreeCatalogueOsm(couche: CoucheOsm, maillesLues: readonly string[], lecture: LectureFicheConnecteur): Record<string, unknown> | null {
  if (lecture.etat !== "valide" || motifFicheConnecteur(lecture, USAGES_OSM_EMPRISE)) return null;
  const { fiche, empreinte } = lecture;
  const decl = COUCHES_OSM_EMPRISE[couche];
  const e = empriseDesMailles(maillesLues);
  if (!e) return null;
  const [o, s, est, n] = e;
  return {
    id: decl.id, titre: decl.titre, typeGeometrie: decl.typeGeometrie, niveau: null, raster: null, nombreObjets: null, indicateurs: [],
    description: `Lue à l'emprise par mailles de 0,01° (base OpenStreetMap de chaque maille). ${fiche.mention}.`,
    proprietesExposees: [...decl.proprietesExposees], styleDefaut: { mode: "simple", couleur: COULEURS_CATALOGUE_OSM[couche] },
    emprise: { type: "Polygon", coordinates: [[[o, s], [est, s], [est, n], [o, n], [o, s]]] }, niveauAdministratif: null, familles: [], osmEmprise: couche,
    version: {
      id: decl.versionId, libelle: "Lue à l'emprise (base OpenStreetMap de chaque maille)", empreinte: null, urlSource: fiche.liens.copyright,
      recupereLe: null, periode: null, licence: fiche.licence, attribution: fiche.attribution,
      droits: fiche.droits, crsSource: "EPSG:4326", precision: "Géométries reprises telles quelles ; coordonnées arrondies à 10⁻⁷ degré",
      transformations: [], controles: {}, synthetique: false, etat: "publiee", publieeLe: null, motifRetrait: null, privee: false,
      qualification: { etat: "qualifiee", motif: `Source qualifiée par la fiche de connecteur ${fiche.cle} (${empreinte.slice(0, 12)}) ; ${fiche.mention}.`, decision: "Règle des connecteurs à la demande du 22.12.2026" },
      ficheConnecteur: { cle: fiche.cle, empreinte, mention: fiche.mention },
      source: { id: decl.id, titre: decl.titre, producteur: fiche.producteur, theme: "contexte", couverture: "Mailles lues à l'emprise", description: fiche.portee },
    },
  };
}

// ——— Réponse de la route objets-emprise (F09.9) ———

/** Maille stockée, vue du modèle (état, motif, date de lecture, base OSM, objets). */
export interface MailleLueOsm {
  readonly maille: string;
  readonly etat: "lue" | "non-evaluee";
  readonly motif: string | null;
  readonly lueLe: string | null;
  /** Dernière tentative de lecture : « Quota du jour » ne vaut que pour le jour (heure suisse) de cette tentative. */
  readonly tenteeLe?: string | null;
  readonly baseOsm: string | null;
  /** Empreinte de la fiche de connecteur en vigueur à la lecture de la maille. */
  readonly ficheEmpreinte?: string | null;
  readonly objets: readonly ObjetOsm[];
}

export type ReponseObjetsOsm =
  | { readonly statut: 200; readonly corps: Record<string, unknown> }
  | { readonly statut: 400 | 404 | 409 | 413; readonly code: string; readonly message: string; readonly extra: Record<string, unknown> };

/** Date civile suisse (AAAA-MM-JJ) d'un instant. */
const jourSuisse = (t: Date): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);

/**
 * Début du jour en heure suisse : le quota commun du fournisseur est compté depuis cet instant et repart à minuit, heure
 * suisse. L'heure change à 2 h ou 3 h, jamais à minuit : l'écart avec UTC y est toujours d'une ou deux heures.
 */
export function debutJourSuisse(t: Date): Date {
  const jour = jourSuisse(t);
  const ete = new Date(Date.parse(`${jour}T00:00:00Z`) - 2 * 3_600_000);
  return jourSuisse(ete) === jour ? ete : new Date(ete.getTime() + 3_600_000);
}

/** Motif gardé avec une maille, tant qu'il est vrai : le quota se renouvelle à minuit, heure suisse, comme son décompte. */
function motifEnVigueur(m: MailleLueOsm | undefined, maintenant: Date): string {
  if (!m?.motif) return MOTIFS_OSM.nonLue;
  if (m.motif === MOTIFS_OSM.budget && (!m.tenteeLe || jourSuisse(new Date(m.tenteeLe)) !== jourSuisse(maintenant))) return MOTIFS_OSM.nonLue;
  return m.motif;
}

/**
 * Objets d'une emprise retenus par le filtre, arrêtés à `max` + 1 : au-delà, `auDela` sans aucun objet (rien n'est
 * tronqué ni trié pour rien). Dédoublonnés par code, triés par code.
 */
export function objetsOsmRetenus(mailles: readonly { readonly objets: readonly ObjetOsm[] }[], emprise: EmpriseOsm, filtre: FiltreClasse | null, max: number):
  { readonly objets: ObjetOsm[]; readonly auDela: boolean } {
  const vus = new Map<string, ObjetOsm>();
  for (const m of mailles) for (const ob of m.objets) {
    if (vus.has(ob.code) || !objetRetenuParFiltre(ob.proprietes, filtre)) continue;
    const e = empriseObjetOsm(ob.geometrie);
    if (!e || !recoupe(e, emprise)) continue;
    vus.set(ob.code, ob);
    if (vus.size > max) return { objets: [], auDela: true };
  }
  return { objets: [...vus.values()].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)), auDela: false };
}

export type SelectionOsm =
  | { readonly statut: 200; readonly objets: ObjetOsm[]; readonly auDela: boolean; readonly lues: readonly MailleLueOsm[] }
  | { readonly statut: 400 | 404 | 409; readonly code: string; readonly message: string; readonly extra: Record<string, unknown> };

/**
 * Sélection d'une lecture à l'emprise (T12) : version, filtre sur une propriété exposée, mailles toutes lues et valides,
 * puis objets retenus arrêtés à `max` + 1. Partagée par la lecture des objets et par leur comptage : un jeu compté
 * « prêt » se lit sans 413.
 */
export function selectionObjetsOsm(couche: CoucheOsm, version: string, emprise: EmpriseOsm, stock: readonly MailleLueOsm[], max: number,
  maintenant: Date, lecture: LectureFicheConnecteur, filtre: FiltreClasse | null = null): SelectionOsm {
  const decl = COUCHES_OSM_EMPRISE[couche];
  if (version !== decl.versionId) return { statut: 404, code: "not_found", message: "Couche introuvable.", extra: {} };
  // Fiche absente, invalide ou usage non couvert : couche inactive, même réponse qu'une couche inconnue (aucun objet servi
  // ni compté).
  if (lecture.etat !== "valide" || motifFicheConnecteur(lecture, USAGES_OSM_EMPRISE)) return { statut: 404, code: "not_found", message: "Couche introuvable.", extra: {} };
  if (filtre && !decl.proprietesExposees.includes(filtre.propriete)) {
    return { statut: 400, code: "invalid_input", message: "Propriété de filtre non exposée par la couche.", extra: { champs: ["propriete"] } };
  }
  const mailles = maillesDeEmprise(emprise, MAILLES_MAX_EMPRISE_OSM);
  if (!mailles) return { statut: 400, code: "invalid_input", message: "Emprise trop large pour les mailles OpenStreetMap.", extra: { champs: ["bbox"] } };
  const lues = stock.filter((m) => mailles.includes(m.maille) && m.etat === "lue" && mailleValide(m.lueLe, maintenant));
  const aLire = mailles.filter((m) => !lues.some((l) => l.maille === m));
  if (aLire.length > 0) {
    return {
      statut: 409, code: "osm-non-evalue",
      message: aLire.length > 1
        ? `Contexte OpenStreetMap non évalué sur ${aLire.length} zones de l'emprise : lisez-les d'abord dans GeoData (${aLire.join(", ")}).`
        : `Contexte OpenStreetMap non évalué sur 1 zone de l'emprise : lisez-la d'abord dans GeoData (${aLire.join(", ")}).`,
      extra: { mailles: aLire.map((m) => ({ maille: m, emprise: empriseMaille(m), motif: motifEnVigueur(stock.find((s) => s.maille === m), maintenant) })) },
    };
  }
  return { statut: 200, ...objetsOsmRetenus(lues, emprise, filtre, max), lues };
}

/**
 * Réponse de `GET /couches/:id/objets-emprise` pour une couche lue à l'emprise : toutes les mailles de l'emprise doivent
 * être lues et valides (sinon 409 qui nomme chaque maille à lire et son motif) ; au-delà de `max` objets retenus (après le filtre), 413 sans objet.
 * Même forme que la réponse des couches publiées (provenance, objets avec propriétés exposées).
 */
export function reponseObjetsEmpriseOsm(couche: CoucheOsm, version: string, emprise: EmpriseOsm, stock: readonly MailleLueOsm[], max: number,
  maintenant: Date, lecture: LectureFicheConnecteur, filtre: FiltreClasse | null = null): ReponseObjetsOsm {
  const decl = COUCHES_OSM_EMPRISE[couche];
  const sel = selectionObjetsOsm(couche, version, emprise, stock, max, maintenant, lecture, filtre);
  if (sel.statut !== 200) return sel;
  if (lecture.etat !== "valide") return { statut: 404, code: "not_found", message: "Couche introuvable.", extra: {} };
  const { fiche } = lecture;
  if (sel.auDela) return { statut: 413, code: "volume", message: `Plus de ${max} objets dans l'emprise : réduisez-la.`, extra: {} };
  const { objets, lues } = sel;
  const bases = [...new Set(lues.map((l) => l.baseOsm).filter((b): b is string => b !== null))].sort();
  return {
    statut: 200,
    corps: {
      coucheId: decl.id, versionId: decl.versionId, titre: decl.titre, source: decl.titre, producteur: fiche.producteur,
      libelle: bases.length ? `Base OpenStreetMap du ${bases[0]}${bases.length > 1 ? ` au ${bases[bases.length - 1]}` : ""}` : "Base OpenStreetMap non indiquée",
      licence: fiche.licence, attribution: fiche.attribution, emprise,
      // Référence de la fiche en vigueur à la lecture de chaque maille servie : un import garde ces empreintes, même si la
      // fiche change ensuite.
      ficheConnecteur: { cle: fiche.cle, empreintes: [...new Set(lues.map((l) => l.ficheEmpreinte).filter((x): x is string => typeof x === "string"))].sort(), mention: fiche.mention },
      objets: objets.map((o) => ({ code: o.code, nom: typeof o.proprietes["name"] === "string" ? o.proprietes["name"] : null, geometrie: o.geometrie, proprietes: o.proprietes })),
    },
  };
}
