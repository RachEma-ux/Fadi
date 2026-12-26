/** Publication d'une couche préparée : libellés des blocages, emprise lue d'un fichier et contour d'aperçu (logique pure). */

/** Blocages du serveur, dits en clair ; un code inconnu reste signalé, jamais tu. */
export const LIBELLES_BLOCAGES: Readonly<Record<string, string>> = {
  "droit-consultation": "Le droit de consultation n’est pas établi pour cette source.",
  "droit-tuiles": "Le droit d’afficher la couche en tuiles n’est pas établi pour cette source.",
  "qualification": "La source est provisoire et cet environnement n’admet pas les sources provisoires.",
  "archives": "Une pièce de la source manque à l’archive ou a changé.",
  "controle-absent": "Le rapport de contrôle est absent ou illisible.",
  "controle-empreinte": "Le fichier reçu n’est pas celui que décrit la fiche.",
  "controle-contenu": "Le contenu du fichier comporte des erreurs.",
  "controle-codes": "Des objets n’ont pas de code, ou partagent le même.",
  "controle-annexe": "Un fichier annexe manque, a changé ou comporte des erreurs.",
  "controle-autre": "Les contrôles n’ont pas réussi, sans raison précisée dans le rapport.",
};
export const libelleBlocage = (code: string): string => LIBELLES_BLOCAGES[code] ?? "Un contrôle du serveur empêche la publication.";

export type Contour = { type: "Polygon"; coordinates: number[][][] } | { type: "MultiPolygon"; coordinates: number[][][][] };

const objet = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** Contour d'une zone ou d'un fichier ; `null` pour toute autre géométrie. */
export function contourDe(g: unknown): Contour | null {
  return objet(g) && (g["type"] === "Polygon" || g["type"] === "MultiPolygon") && Array.isArray(g["coordinates"]) ? g as unknown as Contour : null;
}

export const OCTETS_MAX_EMPRISE = 200_000;

/** Un seul polygone attendu : plusieurs objets ne sont jamais réunis ni départagés ici. */
export function lireEmpriseFichier(texte: string): { ok: true; contour: Contour } | { ok: false; message: string } {
  let lu: unknown;
  try { lu = JSON.parse(texte); } catch { return { ok: false, message: "Ce fichier n’est pas un GeoJSON lisible." }; }
  const objets = objet(lu) && lu["type"] === "FeatureCollection" && Array.isArray(lu["features"]) ? lu["features"] as unknown[] : [lu];
  if (objets.length !== 1) return { ok: false, message: "Le fichier doit contenir un seul contour." };
  const seul = objets[0];
  const contour = contourDe(objet(seul) && seul["type"] === "Feature" ? seul["geometry"] : seul);
  return contour ? { ok: true, contour } : { ok: false, message: "Le contour doit être un polygone." };
}

/** Étendue des objets : ouest, sud, est, nord. */
export type Etendue = readonly [number, number, number, number];

/** Faux seulement quand les deux rectangles sont disjoints : le contour ne peut alors toucher aucun objet. */
export function toucheEtendue(c: Contour, [ouest, sud, est, nord]: Etendue): boolean {
  let [o, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of (c.type === "Polygon" ? c.coordinates : c.coordinates.flat()).flat() as [number, number][]) {
    o = Math.min(o, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y);
  }
  return o <= est && e >= ouest && s <= nord && n >= sud;
}

/** Tracé SVG dans un cadre `largeur` × `hauteur`, sans coordonnée affichée ; `null` si le contour ne se dessine pas. */
export function traceContour(c: Contour, largeur: number, hauteur: number, marge = 10): string | null {
  const anneaux = c.type === "Polygon" ? c.coordinates : c.coordinates.flat();
  const points = anneaux.flat();
  if (!points.length || points.some((p) => !Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return null;
  let ouest = Infinity, est = -Infinity, sud = Infinity, nord = -Infinity;
  for (const p of points) { ouest = Math.min(ouest, p[0]!); est = Math.max(est, p[0]!); sud = Math.min(sud, p[1]!); nord = Math.max(nord, p[1]!); }
  const kx = Math.cos((((sud + nord) / 2) * Math.PI) / 180);
  const l = (est - ouest) * kx, h = nord - sud;
  if (!(l > 0) || !(h > 0)) return null;
  const e = Math.min((largeur - 2 * marge) / l, (hauteur - 2 * marge) / h);
  const x = (lon: number) => ((largeur - l * e) / 2 + (lon - ouest) * kx * e).toFixed(1);
  const y = (lat: number) => ((hauteur - h * e) / 2 + (nord - lat) * e).toFixed(1);
  return anneaux.map((a) => `M${a.map((p) => `${x(p[0]!)} ${y(p[1]!)}`).join("L")}Z`).join("");
}
