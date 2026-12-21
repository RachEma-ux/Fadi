/**
 * GDE-L04b · Repli SVG du fond 2D partagé du diagramme, quand WebGL est indisponible.
 *
 * Même projection que le plan de zone (`diagrammeZone` : Mercator sphérique, emprise de la zone ramenée à 200 unités et
 * centrée dans un carré de 220) : le fond SVG se superpose exactement au contour et aux sommets. Les calques vectoriels
 * sont dessinés avec les couleurs déjà résolues par le contrat déclaratif (style simple, catégories, thématique,
 * filtres) ; rien n'est inventé : un calque matriciel ou trop chargé n'a aucun tracé et il est déclaré « non évalué ».
 * Pur : ni DOM, ni React, ni réseau.
 */

type Position = readonly [number, number];
type Emprise = readonly [number, number, number, number];

/** Taille du plan (unités SVG) et de l'emprise de la zone dans ce plan, comme `diagrammeZone`. */
const COTE = 220;
const UTILE = 200;
const LAT_MAX = 85.05112878;

export interface ProjectionFond {
  /** Emprise de la zone (ouest, sud, est, nord, degrés). */
  readonly emprise: Emprise;
  /** Emprise du carré entier du plan (0 à 220), en degrés : fenêtre à lire. */
  readonly vue: Emprise;
  /** Taille d'une unité du plan en degrés de longitude (tolérance de simplification). */
  readonly degreParUnite: number;
  projeter(lon: number, lat: number): [number, number];
}

const ordonnee = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180));
const latitude = (y: number) => (Math.atan(Math.sinh(y)) * 180) / Math.PI;

/** Projection du plan d'une zone d'emprise donnée ; `null` hors du domaine de `diagrammeZone`. */
export function projectionFond(emprise: Emprise): ProjectionFond | null {
  const [ouest, sud, est, nord] = emprise;
  if (![ouest, sud, est, nord].every(Number.isFinite)) return null;
  if (est - ouest >= 180 || nord >= 85 || sud <= -85 || est <= ouest || nord <= sud) return null;
  const largeur = ((est - ouest) * Math.PI) / 180;
  const hauteur = ordonnee(nord) - ordonnee(sud);
  const facteur = UTILE / Math.max(largeur, hauteur);
  const x0 = (COTE - largeur * facteur) / 2;
  const y0 = (COTE - hauteur * facteur) / 2;
  const degreParUnite = 180 / Math.PI / facteur;
  const lon = (x: number) => ouest + (x - x0) * degreParUnite;
  const lat = (y: number) => Math.max(-LAT_MAX, Math.min(LAT_MAX, latitude(ordonnee(nord) - (y - y0) / facteur)));
  return {
    emprise,
    vue: [lon(0), lat(COTE), lon(COTE), lat(0)],
    degreParUnite,
    projeter: (lo, la) => [x0 + ((lo - ouest) * Math.PI) / 180 * facteur, y0 + (ordonnee(nord) - ordonnee(la)) * facteur],
  };
}

/** Géométrie GeoJSON (RFC 7946) d'un objet lu pour le fond. */
export interface GeometrieFond {
  readonly type: string;
  readonly coordinates?: unknown;
  readonly geometries?: readonly GeometrieFond[];
}

/** Calque tel que lu par l'API du fond, avec ses couleurs résolues par l'interface. */
export type CalqueFond =
  | {
      readonly etat: "dessine";
      readonly coucheId: string;
      readonly titre: string;
      readonly opacite: number;
      readonly objets: readonly { readonly code: string; readonly geometrie: GeometrieFond }[];
      /** Couleur résolue d'un objet (style simple, catégorie ou classe thématique) ; jamais inventée. */
      readonly couleur: (code: string) => string;
      /** Codes admis par le filtre du calque ; `null` = sans filtre. */
      readonly admis: ReadonlySet<string> | null;
    }
  | { readonly etat: "raster" | "volume" | "refuse"; readonly coucheId: string; readonly titre: string };

export type ElementFond =
  | { readonly genre: "surface"; readonly d: string; readonly couleur: string }
  | { readonly genre: "ligne"; readonly d: string; readonly couleur: string }
  | { readonly genre: "point"; readonly x: number; readonly y: number; readonly couleur: string };

export interface GroupeFond {
  /** `calque-<coucheId>`. */
  readonly id: string;
  readonly coucheId: string;
  readonly titre: string;
  readonly opacite: number;
  readonly elements: readonly ElementFond[];
}

export interface FondSvg {
  /** Groupes dans l'ordre de la composition : le premier est dessous. */
  readonly groupes: readonly GroupeFond[];
  /** Calques sans tracé, déclarés « non évalués » (aucun pixel, aucun objet omis en silence). */
  readonly nonEvalues: readonly { readonly coucheId: string; readonly titre: string; readonly motif: "raster" | "volume" | "refuse" }[];
}

const nombre = (n: number) => Number(n.toFixed(3)).toString();
const estPosition = (p: unknown): p is Position => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);

function chemin(points: readonly Position[], projection: ProjectionFond, ferme: boolean): string {
  const d = points.map((p, i) => { const [x, y] = projection.projeter(p[0], p[1]); return `${i ? "L" : "M"}${nombre(x)} ${nombre(y)}`; }).join("");
  return ferme ? `${d}Z` : d;
}

function elements(g: GeometrieFond, couleur: string, projection: ProjectionFond, sortie: ElementFond[]): void {
  const c = g.coordinates as unknown;
  const anneaux = (a: unknown): a is Position[][] => Array.isArray(a) && a.every((r) => Array.isArray(r) && r.every(estPosition));
  switch (g.type) {
    case "Point":
      if (estPosition(c)) { const [x, y] = projection.projeter(c[0], c[1]); sortie.push({ genre: "point", x: Number(nombre(x)), y: Number(nombre(y)), couleur }); }
      return;
    case "MultiPoint":
      if (Array.isArray(c)) for (const p of c) elements({ type: "Point", coordinates: p }, couleur, projection, sortie);
      return;
    case "LineString":
      if (Array.isArray(c) && c.length >= 2 && c.every(estPosition)) sortie.push({ genre: "ligne", d: chemin(c, projection, false), couleur });
      return;
    case "MultiLineString":
      if (Array.isArray(c)) for (const l of c) elements({ type: "LineString", coordinates: l }, couleur, projection, sortie);
      return;
    case "Polygon":
      if (anneaux(c) && c.length) sortie.push({ genre: "surface", d: c.filter((r) => r.length >= 3).map((r) => chemin(r, projection, true)).join(""), couleur });
      return;
    case "MultiPolygon":
      if (Array.isArray(c)) for (const p of c) elements({ type: "Polygon", coordinates: p }, couleur, projection, sortie);
      return;
    case "GeometryCollection":
      for (const s of g.geometries ?? []) elements(s, couleur, projection, sortie);
      return;
    default:
      return;
  }
}

/** Fond SVG d'un diagramme : un groupe par calque dessiné, les autres déclarés. */
export function composerFondSvg(projection: ProjectionFond, calques: readonly CalqueFond[]): FondSvg {
  const groupes: GroupeFond[] = [];
  const nonEvalues: { coucheId: string; titre: string; motif: "raster" | "volume" | "refuse" }[] = [];
  for (const k of calques) {
    if (k.etat !== "dessine") { nonEvalues.push({ coucheId: k.coucheId, titre: k.titre, motif: k.etat }); continue; }
    const sortie: ElementFond[] = [];
    for (const o of k.objets) if (!k.admis || k.admis.has(o.code)) elements(o.geometrie, k.couleur(o.code), projection, sortie);
    groupes.push({ id: `calque-${k.coucheId}`, coucheId: k.coucheId, titre: k.titre, opacite: Math.max(0, Math.min(1, k.opacite)), elements: sortie });
  }
  return { groupes, nonEvalues };
}
