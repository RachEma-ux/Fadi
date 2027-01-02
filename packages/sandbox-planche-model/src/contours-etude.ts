/**
 * Contours des variantes d'une étude de site reçue, posés dans la Planche (STU-213). Le serveur rend des mètres dans le
 * repère du dessin ; ici, un groupe verrouillé par insertion, avec un groupe par variante : deux variantes d'une même
 * parcelle se touchent, leurs traits ne doivent pas se couper. Rien d'existant n'est déplacé ni remplacé, une révision déjà
 * posée reste telle quelle. Le groupe garde le numéro de l'étude, sa révision et le placement, jamais une position. Pur.
 */
import { ajouterSegments, definirDonneesOccurrence, grouperVide, verrouillerOccurrences, type Id, type Modele } from "./geometrie-libre.js";
import { estEmplacement, type Emplacement } from "./emplacement.js";
import { estStatutValeur } from "./altitude-zero.js";
import { versDessin } from "./terrain-site.js";
import type { Vec3 } from "./vecteur.js";

export const CLE_CONTOURS_ETUDE = "contours-etude";
/** Mêmes bornes que la lecture inverse d'une Planche par l'étude de site : ce qui est posé peut y revenir. */
export const BORNES_CONTOURS_ETUDE = { contours: 50, sommets: 500 } as const;

export type PointDessin = readonly [number, number];
/** Contour fermé : les sommets, sans répéter le premier. */
export type ContourDessin = readonly PointDessin[];
/** `cale` : d'après l'emplacement et le nord déclarés ; `centre` : centre de l'étude à l'origine, nord en haut. */
export type PlacementContours = "cale" | "centre";

export interface VarianteAPoser { readonly nom: string; readonly contours: readonly ContourDessin[] }
export interface InfoContoursEtude {
  readonly etude: string;
  readonly revision: number;
  readonly placement: PlacementContours;
  readonly insereLe: string;
}

/** Placement que permet une Planche : vrai calage seulement si le nord a un statut choisi par la personne. */
export const placementContours = (e: Emplacement | null | undefined): PlacementContours => (e && estStatutValeur(e.nordStatut) ? "cale" : "centre");

/** Sommets WGS 84 vers le repère du dessin, au dixième de millimètre. */
export const contourDansDessin = (e: Emplacement, points: readonly (readonly [number, number])[]): ContourDessin =>
  points.map(([lon, lat]) => {
    const { x, y } = versDessin(e, lon, lat);
    // `+ 0` : jamais −0.
    return [Math.round(x * 1e4) / 1e4 + 0, Math.round(y * 1e4) / 1e4 + 0] as const;
  });

/** Aire (m²) d'un anneau. */
const aireAnneau = (c: ContourDessin): number =>
  Math.abs(c.reduce((s, [x, y], i) => { const [u, v] = c[(i + 1) % c.length]!; return s + x * v - u * y; }, 0)) / 2;
/** Aire (m²) d'un polygone : premier anneau moins les vides. */
export const airePolygone = (anneaux: readonly ContourDessin[]): number =>
  anneaux.reduce((s, a, i) => (i === 0 ? aireAnneau(a) : s - aireAnneau(a)), 0);

/** Contours d'études déjà posés à la racine, dans l'ordre du dessin. */
export function contoursEtudePoses(m: Modele): readonly { readonly occurrence: Id; readonly info: InfoContoursEtude }[] {
  return Object.values(m.racine.occurrences).flatMap((o) => {
    const info = o.donnees?.[CLE_CONTOURS_ETUDE] as unknown as InfoContoursEtude | undefined;
    return info && typeof info === "object" && typeof info.etude === "string" && typeof info.revision === "number" ? [{ occurrence: o.id, info }] : [];
  });
}

/** Pose les variantes choisies dans un nouveau groupe verrouillé `nom` ; `null` si aucune n'a de contour. L'appelant en fait un seul pas. */
export function poserContoursEtude(m: Modele, variantes: readonly VarianteAPoser[], nom: string, info: InfoContoursEtude):
  { readonly modele: Modele; readonly occurrence: Id; readonly contours: number } | null {
  const utiles = variantes
    .map((v) => ({ ...v, contours: v.contours.filter((c) => c.length >= 3 && c.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))) }))
    .filter((v) => v.contours.length > 0);
  if (utiles.length === 0) return null;
  const g = grouperVide(m, { nom });
  let modele = g.modele;
  let contours = 0;
  for (const v of utiles) {
    const sous = grouperVide(modele, { nom: v.nom, dans: g.occurrence });
    const segments = v.contours.flatMap((c) => c.map(([x, y], i): readonly [Vec3, Vec3] => {
      const [u, w] = c[(i + 1) % c.length]!;
      return [{ x, y, z: 0 }, { x: u, y: w, z: 0 }];
    }));
    modele = ajouterSegments(sous.modele, segments, { dans: sous.occurrence, sansFaces: true }).modele;
    contours += v.contours.length;
  }
  modele = definirDonneesOccurrence(modele, g.occurrence, { [CLE_CONTOURS_ETUDE]: info as unknown as Readonly<Record<string, unknown>> }).modele;
  modele = verrouillerOccurrences(modele, [g.occurrence], true).modele;
  return { modele, occurrence: g.occurrence, contours };
}

// ——— Placement par le serveur : seuls des mètres du dessin en sortent ———

/** Pourquoi rien ne se pose, ou pourquoi une variante manque : toujours dit à l'écran. */
export type MotifContours = "sans_variante" | "zone_etude_non_conservee" | "indisponible";
export type MotifVariante = "non_conservee" | "indisponible" | "trop_detaillee";
export type VariantePlacee =
  | { nom: string | null; etat: "lue"; polygones: ContourDessin[][]; aireM2: number }
  | { nom: string | null; etat: MotifVariante };
export type ContoursPlaces =
  | { etat: "indisponible"; motif: MotifContours }
  | {
    etat: "lue"; placement: PlacementContours;
    /** Direction du nord dans le dessin (degrés depuis l'axe vert, sens horaire). */
    nord: number;
    /** De l'emplacement de la Planche au centre de l'étude ; `null` sans calage. */
    distanceM: number | null;
    /** Emplacement plus loin du centre que l'étude n'est grande : l'insertion demande confirmation. */
    loin: boolean;
    etude: ContourDessin[][]; variantes: VariantePlacee[];
  };

/** Au-delà, une étude n'est plus un site : même seuil que l'aperçu des variantes. */
const ETENDUE_MAX_DEGRES = 2;

/** Coordonnées d'un MultiPolygon GeoJSON : polygones, anneaux, sommets (le premier répété à la fin). */
export type PolygonesWgs84 = (readonly [number, number])[][][];

const emplacementDe = (modele: unknown): Emplacement | null => {
  const saisi = (modele as { annotations?: { reglages?: { emplacement?: unknown } } } | null)?.annotations?.reglages?.emplacement;
  return estEmplacement(saisi) ? saisi : null;
};

/** Anneaux sans leur sommet final répété. */
const placer = (e: Emplacement, polygones: PolygonesWgs84): ContourDessin[][] =>
  polygones.map((anneaux) => anneaux.map((a) => contourDansDessin(e, a.slice(0, -1))));

/** Placement et mesures, une fois les contours lus. Pur, testé. */
export function placerContours(
  modele: unknown, etude: PolygonesWgs84, variantes: readonly ({ nom: string | null; contours: PolygonesWgs84 } | { nom: string | null; motif: MotifVariante })[],
): ContoursPlaces {
  const sommets = etude.flat(2);
  const lon = sommets.map(([x]) => x), lat = sommets.map(([, y]) => y);
  const [ouest, est, sud, nord] = [Math.min(...lon), Math.max(...lon), Math.min(...lat), Math.max(...lat)];
  if (!(est - ouest <= ETENDUE_MAX_DEGRES && nord - sud <= ETENDUE_MAX_DEGRES)) return { etat: "indisponible", motif: "indisponible" };
  const centre: Emplacement = { latitude: (sud + nord) / 2, longitude: (ouest + est) / 2, nord: 0 };
  const declare = emplacementDe(modele);
  const placement = placementContours(declare);
  const repere = placement === "cale" ? declare! : centre;
  const [[cx, cy]] = contourDansDessin(repere, [[centre.longitude, centre.latitude]]) as [readonly [number, number]];
  const [[ax, ay], [bx, by]] = contourDansDessin(centre, [[ouest, sud], [est, nord]]) as [readonly [number, number], readonly [number, number]];
  const distanceM = placement === "cale" ? Math.round(Math.hypot(cx, cy)) : null;
  return {
    etat: "lue", placement, nord: repere.nord, distanceM, loin: distanceM !== null && distanceM > Math.hypot(bx - ax, by - ay),
    etude: placer(repere, etude),
    variantes: variantes.map((v): VariantePlacee => {
      if ("motif" in v) return { nom: v.nom, etat: v.motif };
      const anneaux = v.contours.flat();
      if (anneaux.length > BORNES_CONTOURS_ETUDE.contours || anneaux.some((a) => a.length - 1 > BORNES_CONTOURS_ETUDE.sommets)) return { nom: v.nom, etat: "trop_detaillee" };
      // La surface se mesure au centre de l'étude : elle ne dépend pas de l'emplacement de la Planche.
      return { nom: v.nom, etat: "lue", polygones: placer(repere, v.contours), aireM2: Math.round(placer(centre, v.contours).reduce((s, p) => s + airePolygone(p), 0) * 100) / 100 };
    }),
  };
}
