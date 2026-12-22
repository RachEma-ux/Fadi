/**
 * Site privé de GeoData (lot SU-3 « Site de projet », programme Source universelle, 5 décembre 2026) : l'emprise du site
 * étudié, posée par l'utilisateur dans son espace personnel, et les périmètres d'analyse qu'il **déclare** autour d'elle.
 *
 * Deux entrées convergent vers ce même objet : un fichier KML / KMZ lu dans le navigateur (`kml-site.ts`, seule la
 * géométrie retenue est envoyée à l'API de Fadi, jamais le fichier), ou la carte (dessin, reprise d'une zone d'étude,
 * reprise d'un emplacement enregistré). La géométrie est en WGS 84, repère `geographic` tagué, jamais mélangée à un repère
 * cadastral ou local. La portée est toujours `privee` : le site n'entre ni au catalogue commun ni dans une carte exportée.
 *
 * Périmètres d'analyse : local, urbain, territorial, régional. Leur rayon est **déclaré** par l'utilisateur ; aucune
 * distance par défaut n'est écrite ici ; un rayon absent reste « non défini » (null, jamais zéro). Un périmètre est un
 * cercle centré sur le centre du site (déclaré tel quel dans `FORME_PERIMETRE`) — jamais un tampon calculé autour du
 * contour.
 *
 * Pur : ni React, ni DOM, ni réseau. Aucune donnée (D-GD-29) : ni lieu, ni coordonnée, ni distance de référence.
 */
import { RAYON_MOYEN_M } from "./mesures.js";

/** Origine de la géométrie du site. */
export const ORIGINES_SITE = ["kml", "dessin", "selection", "emplacement"] as const;
export type OrigineSite = (typeof ORIGINES_SITE)[number];

/** Échelles d'analyse, de la plus proche à la plus large. */
export const ECHELLES_PERIMETRE = ["local", "urbain", "territorial", "regional"] as const;
export type EchellePerimetre = (typeof ECHELLES_PERIMETRE)[number];

/** Forme d'un périmètre : cercle centré sur le centre du site (sphère de rayon moyen), rayon déclaré. */
export const FORME_PERIMETRE = "cercle-centre-site" as const;

/** Bornes techniques (non des valeurs de référence) : un rayon déclaré est un nombre de mètres dans ces bornes. */
export const LIMITES_SITE = Object.freeze({ nom: 120, sommets: 20_000, polygones: 200, rayonMinM: 1, rayonMaxM: 2_000_000 });

export type Position = readonly [number, number];
export type Anneau = readonly Position[];

/** Géométrie du site : polygone(s) en WGS 84 ; un point seulement pour un site repris d'un emplacement. */
export type GeometrieSite =
  | { readonly repere: "geographic"; readonly type: "Polygon"; readonly coordinates: readonly Anneau[] }
  | { readonly repere: "geographic"; readonly type: "MultiPolygon"; readonly coordinates: readonly (readonly Anneau[])[] }
  | { readonly repere: "geographic"; readonly type: "Point"; readonly coordinates: Position };

export interface PerimetreAnalyse {
  readonly echelle: EchellePerimetre;
  /** Rayon déclaré (m) ; null = non défini. */
  readonly rayonM: number | null;
}

export interface SitePrive {
  readonly nom: string;
  readonly origine: OrigineSite;
  readonly portee: "privee";
  readonly geometrie: GeometrieSite;
  /** Toujours les quatre échelles, dans l'ordre de `ECHELLES_PERIMETRE`. */
  readonly perimetres: readonly PerimetreAnalyse[];
}

export type ChampSitePrive = "nom" | "origine" | "portee" | "geometrie" | "perimetres";
export type ValidationSitePrive = { readonly ok: true; readonly site: SitePrive } | { readonly ok: false; readonly champ: ChampSitePrive; readonly motif: string };

/** Les quatre périmètres, tous « non définis ». */
export const PERIMETRES_NON_DEFINIS: readonly PerimetreAnalyse[] = Object.freeze(ECHELLES_PERIMETRE.map((echelle) => Object.freeze({ echelle, rayonM: null })));

const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const position = (p: unknown): p is Position => Array.isArray(p) && p.length >= 2 && fini(p[0]) && fini(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;

/** Anneau fermé (premier = dernier), au moins 4 positions dont 3 distinctes ; sinon un motif. */
function motifAnneau(a: unknown): string | null {
  if (!Array.isArray(a) || a.length < 4) return "Anneau de moins de quatre positions.";
  if (!a.every(position)) return "Position hors WGS 84 (longitude −180 à 180, latitude −90 à 90).";
  const premier = a[0] as Position, dernier = a[a.length - 1] as Position;
  if (premier[0] !== dernier[0] || premier[1] !== dernier[1]) return "Anneau non fermé.";
  if (new Set(a.slice(0, -1).map((p) => `${(p as Position)[0]},${(p as Position)[1]}`)).size < 3) return "Anneau dégénéré (moins de trois sommets distincts).";
  return null;
}

/** Lit et valide une géométrie reçue (repère `geographic` exigé, jamais deviné). */
export function validerGeometrieSite(g: unknown, origine: OrigineSite): { readonly ok: true; readonly geometrie: GeometrieSite } | { readonly ok: false; readonly motif: string } {
  const o = (typeof g === "object" && g !== null ? g : {}) as Record<string, unknown>;
  if (o["repere"] !== "geographic") return { ok: false, motif: "Repère « geographic » (WGS 84) exigé : aucun repère n'est deviné." };
  const c = o["coordinates"];
  if (o["type"] === "Point") {
    if (origine !== "emplacement") return { ok: false, motif: "Un point n'est admis que pour un site repris d'un emplacement." };
    if (!position(c)) return { ok: false, motif: "Point hors WGS 84." };
    return { ok: true, geometrie: { repere: "geographic", type: "Point", coordinates: [c[0], c[1]] } };
  }
  const polygones: unknown[] = o["type"] === "Polygon" ? [c] : o["type"] === "MultiPolygon" && Array.isArray(c) ? c : [];
  if (o["type"] !== "Polygon" && o["type"] !== "MultiPolygon") return { ok: false, motif: "Polygon, MultiPolygon (ou Point pour un emplacement) attendu." };
  if (origine === "emplacement") return { ok: false, motif: "Un site repris d'un emplacement est un point." };
  if (polygones.length < 1 || polygones.length > LIMITES_SITE.polygones) return { ok: false, motif: `De 1 à ${LIMITES_SITE.polygones} polygones.` };
  let sommets = 0;
  for (const p of polygones) {
    if (!Array.isArray(p) || p.length < 1) return { ok: false, motif: "Polygone sans anneau." };
    for (const a of p) {
      const m = motifAnneau(a);
      if (m) return { ok: false, motif: m };
      sommets += (a as unknown[]).length;
    }
  }
  if (sommets > LIMITES_SITE.sommets) return { ok: false, motif: `Plus de ${LIMITES_SITE.sommets} sommets.` };
  const copie = (p: unknown) => (p as Position[][]).map((a) => a.map((q) => [q[0], q[1]] as Position));
  return o["type"] === "Polygon"
    ? { ok: true, geometrie: { repere: "geographic", type: "Polygon", coordinates: copie(c) } }
    : { ok: true, geometrie: { repere: "geographic", type: "MultiPolygon", coordinates: polygones.map(copie) } };
}

/** Périmètres reçus : les quatre échelles, chacune une fois ; rayon null (non défini) ou nombre de mètres dans les bornes. */
export function validerPerimetres(v: unknown): { readonly ok: true; readonly perimetres: readonly PerimetreAnalyse[] } | { readonly ok: false; readonly motif: string } {
  if (v === undefined || v === null) return { ok: true, perimetres: PERIMETRES_NON_DEFINIS };
  if (!Array.isArray(v) || v.length !== ECHELLES_PERIMETRE.length) return { ok: false, motif: "Quatre périmètres attendus : local, urbain, territorial, régional." };
  const parEchelle = new Map<string, unknown>();
  for (const x of v) {
    const e = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
    if (typeof e["echelle"] !== "string" || !(ECHELLES_PERIMETRE as readonly string[]).includes(e["echelle"]) || parEchelle.has(e["echelle"])) return { ok: false, motif: "Échelle inconnue ou répétée." };
    parEchelle.set(e["echelle"], e["rayonM"] ?? null);
  }
  const perimetres: PerimetreAnalyse[] = [];
  for (const echelle of ECHELLES_PERIMETRE) {
    const r = parEchelle.get(echelle);
    if (r !== null && (!fini(r) || r < LIMITES_SITE.rayonMinM || r > LIMITES_SITE.rayonMaxM)) return { ok: false, motif: `Rayon ${echelle} : un nombre de mètres de ${LIMITES_SITE.rayonMinM} à ${LIMITES_SITE.rayonMaxM}, ou non défini.` };
    perimetres.push({ echelle, rayonM: r === null ? null : (r as number) });
  }
  return { ok: true, perimetres };
}

/** Valide un site reçu (API) : le premier champ refusé est nommé avec son motif ; rien n'est corrigé en silence. */
export function validerSitePrive(v: unknown): ValidationSitePrive {
  const e = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const nom = typeof e["nom"] === "string" ? e["nom"].trim() : "";
  if (nom.length < 1 || nom.length > LIMITES_SITE.nom) return { ok: false, champ: "nom", motif: `Nom de 1 à ${LIMITES_SITE.nom} caractères.` };
  if (typeof e["origine"] !== "string" || !(ORIGINES_SITE as readonly string[]).includes(e["origine"])) return { ok: false, champ: "origine", motif: "Origine kml, dessin, selection ou emplacement attendue." };
  const origine = e["origine"] as OrigineSite;
  if (e["portee"] !== undefined && e["portee"] !== "privee") return { ok: false, champ: "portee", motif: "Un site est toujours privé." };
  const g = validerGeometrieSite(e["geometrie"], origine);
  if (!g.ok) return { ok: false, champ: "geometrie", motif: g.motif };
  const p = validerPerimetres(e["perimetres"]);
  if (!p.ok) return { ok: false, champ: "perimetres", motif: p.motif };
  return { ok: true, site: { nom, origine, portee: "privee", geometrie: g.geometrie, perimetres: p.perimetres } };
}

/** Avertissements (jamais bloquants) : périmètres définis dont le rayon ne croît pas du local au régional. */
export function avertissementsPerimetres(perimetres: readonly PerimetreAnalyse[]): { readonly echelle: EchellePerimetre; readonly precedente: EchellePerimetre }[] {
  const definis = perimetres.filter((p) => p.rayonM !== null) as { echelle: EchellePerimetre; rayonM: number }[];
  const r: { echelle: EchellePerimetre; precedente: EchellePerimetre }[] = [];
  for (let i = 1; i < definis.length; i++) if (definis[i]!.rayonM <= definis[i - 1]!.rayonM) r.push({ echelle: definis[i]!.echelle, precedente: definis[i - 1]!.echelle });
  return r;
}

/** Polygones de la géométrie (aucun pour un point). */
export const polygonesSite = (g: GeometrieSite): readonly (readonly Anneau[])[] => (g.type === "Point" ? [] : g.type === "Polygon" ? [g.coordinates] : g.coordinates);

/** Emprise [ouest, sud, est, nord]. */
export function empriseSite(g: GeometrieSite): [number, number, number, number] {
  const pts: Position[] = g.type === "Point" ? [g.coordinates] : polygonesSite(g).flatMap((p) => p[0] ?? []);
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
}

/**
 * Centre du site (WGS 84) : le point lui-même, sinon le centroïde des anneaux extérieurs pondéré par leur aire, calculé
 * dans le plan longitude / latitude (sites de faible étendue ; indicatif, déclaré comme tel à l'interface).
 */
export function centreSite(g: GeometrieSite): { readonly repere: "geographic"; readonly lon: number; readonly lat: number } {
  if (g.type === "Point") return { repere: "geographic", lon: g.coordinates[0], lat: g.coordinates[1] };
  // Chaque polygone donne son centroïde, pondéré par son aire absolue : le sens de parcours des anneaux est sans effet.
  // Calcul relatif au premier sommet : en coordonnées absolues, le produit croisé perd l'aire d'un petit site (de l'ordre
  // de 10⁻⁶ degré²) dans l'arrondi, et un écart de 10⁻⁹ degré sur un sommet déplaçait le centre de près de 10⁻⁶ degré.
  const [ox, oy] = polygonesSite(g)[0]?.[0]?.[0] ?? [0, 0];
  let A = 0, X = 0, Y = 0, sx = 0, sy = 0, n = 0;
  for (const p of polygonesSite(g)) {
    const ext = p[0] ?? [];
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i + 1 < ext.length; i++) {
      const x0 = ext[i]![0] - ox, y0 = ext[i]![1] - oy, x1 = ext[i + 1]![0] - ox, y1 = ext[i + 1]![1] - oy;
      const k = x0 * y1 - x1 * y0;
      a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k;
      sx += x0; sy += y0; n++;
    }
    if (Math.abs(a) < 1e-18) continue;
    const poids = Math.abs(a) / 2;
    A += poids; X += (cx / (3 * a)) * poids; Y += (cy / (3 * a)) * poids;
  }
  if (A < 1e-18) return { repere: "geographic", lon: ox + sx / n, lat: oy + sy / n };
  return { repere: "geographic", lon: ox + X / A, lat: oy + Y / A };
}

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Anneau fermé d'un cercle de rayon `rayonM` autour de `centre` (sphère de rayon moyen), `n` côtés. */
export function cercleWgs84(centre: { readonly lon: number; readonly lat: number }, rayonM: number, n = 96): Position[] {
  const d = rayonM / RAYON_MOYEN_M, la = rad(centre.lat), lo = rad(centre.lon);
  const r: Position[] = [];
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    const lat2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(t));
    const lon2 = lo + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat2));
    r.push([Number((((deg(lon2) + 540) % 360) - 180).toFixed(7)), Number(deg(lat2).toFixed(7))]);
  }
  r.push(r[0]!);
  return r;
}

/** Contours des périmètres définis (les non définis n'ont aucun contour : rien n'est tracé à leur place). */
export function contoursPerimetres(site: Pick<SitePrive, "geometrie" | "perimetres">): { readonly echelle: EchellePerimetre; readonly rayonM: number; readonly anneau: Position[] }[] {
  const c = centreSite(site.geometrie);
  return site.perimetres.flatMap((p) => (p.rayonM === null ? [] : [{ echelle: p.echelle, rayonM: p.rayonM, anneau: cercleWgs84(c, p.rayonM) }]));
}

/** Géométrie GeoJSON (RFC 7946) sans le tag de repère, pour PostGIS ou la carte. */
export function geojsonSite(g: GeometrieSite): { type: GeometrieSite["type"]; coordinates: unknown } {
  return { type: g.type, coordinates: g.coordinates };
}

// ——— Confidentialité des sorties réseau ———

/**
 * Sorties réseau de GeoData vers des tiers (liste fermée, technique) : qui sort, vers quoi, et ce qui la paramètre.
 *  - `fond-fournisseur` : tuiles de fond (MapTiler, XYZ réglés dans Paramètres, fonds du serveur), demandées **par le
 *    navigateur** au fournisseur ; paramétrées par la vue affichée — elles révèlent la zone regardée, jamais la géométrie
 *    du site. Non bloquées : seul un avertissement est possible, et le fond neutre est proposé.
 *  - `terrain-distant` : lecture du fond mondial du terrain à l'origine (TER-09), faite **par le serveur** ; paramétrée par
 *    l'emprise demandée (dalles 1° × 1°). Suspendue tant qu'un site privé est actif.
 *  - `fond-relais` : tuiles d'un fournisseur administré en mode `relais` (T11-3), lues **par le serveur** pour le
 *    navigateur ; paramétrées par la vue affichée. Gardée comme toute lecture du serveur : suspendue tant qu'un site
 *    privé est actif (le fond neutre reste proposé).
 *  - `geocodeur` : aucun géocodeur externe n'est configuré (rien ne sort).
 *  - `osm-contexte` : lecture de la voirie et du bâti OpenStreetMap par mailles fixes de 0,01° (GEO-OSM), faite **par le
 *    serveur** vers le fournisseur Overpass réglé. Site privé actif : seul le bloc anonymisé de 3 × 3 mailles, demandé
 *    entier sur geste explicite, peut sortir (`decisionLectureOsm`, `osm-emprise.ts`).
 */
export const SORTIES_RESEAU = Object.freeze([
  Object.freeze({ id: "fond-fournisseur", par: "navigateur", parametre: "vue-affichee", gardee: false }),
  Object.freeze({ id: "terrain-distant", par: "serveur", parametre: "emprise-demandee", gardee: true }),
  Object.freeze({ id: "fond-relais", par: "serveur", parametre: "vue-affichee", gardee: true }),
  Object.freeze({ id: "geocodeur", par: "aucun", parametre: "aucun", gardee: true }),
  Object.freeze({ id: "osm-contexte", par: "serveur", parametre: "mailles-fixes", gardee: true }),
] as const);
export type SortieReseau = (typeof SORTIES_RESEAU)[number]["id"];

/** Motif du refus d'une sortie gardée pendant qu'un site privé est actif (texte source, traduit par l'interface). */
export const MOTIF_SITE_PRIVE_ACTIF = "Site privé actif : aucune requête du serveur vers un fournisseur externe n'est faite tant qu'il reste actif.";

/** Décision pour une sortie : une sortie gardée est refusée tant qu'un site privé est actif. */
export function decisionSortie(sortie: SortieReseau, sitePriveActif: boolean): { readonly autorisee: true } | { readonly autorisee: false; readonly motif: string } {
  const s = SORTIES_RESEAU.find((x) => x.id === sortie)!;
  return s.gardee && sitePriveActif ? { autorisee: false, motif: MOTIF_SITE_PRIVE_ACTIF } : { autorisee: true };
}
