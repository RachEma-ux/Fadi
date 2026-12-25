/** C3.4e — Recalcul des surfaces par un tiers : la Planche écrit un fichier ouvert, une page sans compte le relit et refait
 * chaque surface depuis les contours. Le calcul ne reprend rien de celui de la Planche. Le fichier ne porte ni position,
 * ni adresse, ni compte, ni identifiant du dessin ; ses contours sont ramenés près de zéro. */
import { releverSurfaces, type MotifPart } from "./planche-c3-surfaces.js";
import type { Modele } from "./geometrie-libre.js";

export const FORMAT_RECALCUL = "fadi-recalcul-surfaces/1";
/** Limites de lecture : la page ouvre le fichier d'un inconnu. */
export const LIMITES_RECALCUL = { octets: 5_000_000, sommets: 50_000, sommetsParLocal: 4_000, lignes: 5_000, texte: 500, coordonnee: 1_000_000 } as const;
/** Sous ce seuil (m²), un écart vient du calcul en virgule flottante, pas des valeurs. */
const PRECISION = 1e-6;

type Point = readonly [number, number];
export interface LocalRecalcul { readonly numero: string; readonly nom: string; readonly contour: { readonly exterieur: readonly Point[]; readonly trous: readonly (readonly Point[])[] } | null; readonly surface: number | null; readonly motif: MotifPart | null }
export interface PartRecalcul { readonly categorie: string; readonly source: string; readonly local: number; readonly pourcentage: number }
export interface CitationRecalcul { readonly categorie: string; readonly document: "notice" | "cerfa"; readonly source: string; readonly surface: number }
export interface FichierRecalcul {
  readonly format: typeof FORMAT_RECALCUL; readonly emisLe: string; readonly uniteLongueur: "m"; readonly uniteSurface: "m²";
  readonly locaux: readonly LocalRecalcul[]; readonly parts: readonly PartRecalcul[];
  readonly totaux: readonly { readonly categorie: string; readonly surface: number | null }[]; readonly citees: readonly CitationRecalcul[];
}

/** `null` : relevé illisible ou aucune règle saisie, rien à recalculer. */
export function composerRecalcul(m: Modele, emisLe: string): FichierRecalcul | null {
  const r = releverSurfaces(m);
  if (!r?.parts.length) return null;
  const contours = r.parts.flatMap((p) => (p.contour ? [p.contour] : []));
  let x0 = Infinity, y0 = Infinity;
  for (const c of contours) for (const v of c.exterieur) { x0 = Math.min(x0, v.x); y0 = Math.min(y0, v.y); }
  const boucle = (b: readonly { x: number; y: number }[]): Point[] => b.map((v) => [v.x - x0, v.y - y0]);
  const rangs = new Map<string, number>(), locaux: LocalRecalcul[] = [];
  const parts = r.parts.map((p) => {
    let local = rangs.get(p.local);
    if (local === undefined) {
      rangs.set(p.local, (local = locaux.length));
      locaux.push({ numero: p.numero ?? "", nom: p.nom ?? "", contour: p.contour && { exterieur: boucle(p.contour.exterieur), trous: p.contour.trous.map(boucle) }, surface: p.contour ? p.surface : null, motif: p.motif });
    }
    return { categorie: p.categorie, source: p.source, local, pourcentage: p.pourcentage };
  });
  return {
    format: FORMAT_RECALCUL, emisLe, uniteLongueur: "m", uniteSurface: "m²", locaux, parts,
    totaux: r.categories.filter((c) => parts.some((p) => p.categorie === c.categorie)).map((c) => ({ categorie: c.categorie, surface: c.total })),
    citees: r.comparaisons.map((c) => ({ categorie: c.categorie, document: c.document, source: c.source, surface: c.surface })),
  };
}

export type RefusRecalcul = "trop-lourd" | "illisible" | "format" | "contenu" | "trop-de-sommets";
export type LectureRecalcul = { readonly ok: true; readonly fichier: FichierRecalcul } | { readonly ok: false; readonly motif: RefusRecalcul };

const objet = (v: unknown, cles: readonly string[]): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === cles.length && cles.every((c) => Object.hasOwn(v, c));
const texte = (v: unknown): v is string => typeof v === "string" && v.length <= LIMITES_RECALCUL.texte;
const plein = (v: unknown): v is string => texte(v) && v.trim().length > 0;
const surface = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const liste = (v: unknown): v is unknown[] => Array.isArray(v) && v.length <= LIMITES_RECALCUL.lignes;
const contour = (v: unknown): boolean => Array.isArray(v) && v.length >= 3 &&
  v.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Math.abs(n) <= LIMITES_RECALCUL.coordonnee));

/** Lecture stricte : chaque champ attendu, aucun autre. Rien n'est corrigé ; un fichier refusé ne montre rien. */
export function lireRecalcul(source: string): LectureRecalcul {
  if (source.length > LIMITES_RECALCUL.octets) return { ok: false, motif: "trop-lourd" };
  let v: unknown;
  try { v = JSON.parse(source); } catch { return { ok: false, motif: "illisible" }; }
  if (!v || typeof v !== "object" || (v as { format?: unknown }).format !== FORMAT_RECALCUL) return { ok: false, motif: "format" };
  const non: LectureRecalcul = { ok: false, motif: "contenu" };
  if (!objet(v, ["format", "emisLe", "uniteLongueur", "uniteSurface", "locaux", "parts", "totaux", "citees"])) return non;
  if (v.uniteLongueur !== "m" || v.uniteSurface !== "m²" || !texte(v.emisLe) || Number.isNaN(Date.parse(v.emisLe))) return non;
  if (!liste(v.locaux) || !liste(v.parts) || !liste(v.totaux) || !liste(v.citees) || !v.parts.length) return non;
  let sommets = 0;
  for (const l of v.locaux) {
    if (!objet(l, ["numero", "nom", "contour", "surface", "motif"]) || !texte(l.numero) || !texte(l.nom)) return non;
    if (l.contour === null) {
      if (l.surface !== null || !["contour-ouvert", "non-horizontal", "local-supprime"].includes(l.motif as string)) return non;
      continue;
    }
    if (l.motif !== null || !surface(l.surface) || !objet(l.contour, ["exterieur", "trous"]) || !Array.isArray(l.contour.trous)) return non;
    const boucles: unknown[] = [l.contour.exterieur, ...l.contour.trous.slice(0, LIMITES_RECALCUL.sommets)];
    const n = boucles.reduce((s: number, b) => s + (Array.isArray(b) ? b.length : 0), 0);
    sommets += n;
    if (n > LIMITES_RECALCUL.sommetsParLocal || sommets > LIMITES_RECALCUL.sommets) return { ok: false, motif: "trop-de-sommets" };
    if (!boucles.every(contour)) return non;
  }
  const nombre = v.locaux.length, vues = new Set<string>(), totaux = new Set<string>();
  for (const p of v.parts) {
    if (!objet(p, ["categorie", "source", "local", "pourcentage"]) || !plein(p.categorie) || !plein(p.source)) return non;
    if (!Number.isInteger(p.local) || (p.local as number) < 0 || (p.local as number) >= nombre || !surface(p.pourcentage) || p.pourcentage > 100) return non;
    const cle = JSON.stringify([p.categorie, p.local]);
    if (vues.has(cle)) return non;
    vues.add(cle);
  }
  const categories = new Set(v.parts.map((p) => (p as { categorie: string }).categorie));
  for (const c of v.totaux) {
    if (!objet(c, ["categorie", "surface"]) || !plein(c.categorie) || !categories.has(c.categorie) || totaux.has(c.categorie) || (c.surface !== null && !surface(c.surface))) return non;
    totaux.add(c.categorie);
  }
  if (totaux.size !== categories.size) return non;
  for (const c of v.citees) if (!objet(c, ["categorie", "document", "source", "surface"]) || !plein(c.categorie) || !plein(c.source) || (c.document !== "notice" && c.document !== "cerfa") || !surface(c.surface)) return non;
  return { ok: true, fichier: v as unknown as FichierRecalcul };
}

const cote = (a: Point, b: Point, p: Point) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const croise = (a: Point, b: Point, c: Point, d: Point) => cote(a, b, c) * cote(a, b, d) < 0 && cote(c, d, a) * cote(c, d, b) < 0;
const gauss = (b: readonly Point[]) => {
  // Depuis le premier sommet : la précision ne dépend pas de la distance à l'origine.
  let s = 0;
  const [x, y] = b[0]!;
  for (let i = 1; i + 1 < b.length; i++) s += (b[i]![0] - x) * (b[i + 1]![1] - y) - (b[i + 1]![0] - x) * (b[i]![1] - y);
  return Math.abs(s / 2);
};
const dedans = (p: Point, b: readonly Point[]) => {
  let oui = false;
  for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
    const a = b[i]!, c = b[j]!;
    if (a[1] > p[1] !== c[1] > p[1] && p[0] < ((c[0] - a[0]) * (p[1] - a[1])) / (c[1] - a[1]) + a[0]) oui = !oui;
  }
  return oui;
};
/** Méthode de Gauss, vides déduits. `null` : un côté en croise un autre, un vide sort du contour ou en contient un autre ; aucune surface n'est sûre. */
export function surfaceContour(c: NonNullable<LocalRecalcul["contour"]>): number | null {
  const cotes = [c.exterieur, ...c.trous].flatMap((b) => b.map((p, i) => [p, b[(i + 1) % b.length]!] as const));
  for (let i = 0; i < cotes.length; i++) for (let j = i + 1; j < cotes.length; j++) if (croise(cotes[i]![0], cotes[i]![1], cotes[j]![0], cotes[j]![1])) return null;
  // Un vide peut toucher le contour ou un autre vide : ses sommets et ses milieux de côté disent où il est.
  const reperes = c.trous.map((t) => [...t, ...t.map((p, i): Point => { const q = t[(i + 1) % t.length]!; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; })]);
  const sort = reperes.some((r, i) => !r.some((p) => dedans(p, c.exterieur)) || c.trous.some((t, j) => j !== i && r.every((p) => dedans(p, t))));
  const nette = gauss(c.exterieur) - c.trous.reduce((s, t) => s + gauss(t), 0);
  return sort || nette < 0 ? null : nette;
}

export type MotifRecalcul = MotifPart | "contour-croise";
export interface LigneRecalcul extends PartRecalcul { readonly numero: string; readonly nom: string; readonly recalculee: number | null; readonly dansFichier: number | null; readonly ecart: number | null; readonly retenue: number | null; readonly motif: MotifRecalcul | null }
export interface CategorieRecalcul { readonly categorie: string; readonly sources: readonly string[]; readonly recalculee: number | null; readonly dansFichier: number | null; readonly ecart: number | null; readonly citees: readonly (CitationRecalcul & { readonly ecart: number | null })[] }

const difference = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.abs(a - b) <= PRECISION ? 0 : a - b);

export function recalculer(f: FichierRecalcul): { readonly lignes: readonly LigneRecalcul[]; readonly categories: readonly CategorieRecalcul[] } {
  const surfaces = f.locaux.map((l) => l.contour && surfaceContour(l.contour));
  const lignes = f.parts.map((p): LigneRecalcul => {
    const l = f.locaux[p.local]!, recalculee = surfaces[p.local]!;
    return { ...p, numero: l.numero, nom: l.nom, recalculee, dansFichier: l.surface, ecart: difference(recalculee, l.surface),
      retenue: recalculee === null ? null : (recalculee * p.pourcentage) / 100, motif: recalculee !== null ? null : l.motif ?? "contour-croise" };
  });
  // Une surface citée sans aucune règle reste montrée, non évaluée.
  const sansRegle = [...new Set(f.citees.map((c) => c.categorie))].filter((c) => !f.totaux.some((x) => x.categorie === c));
  const categories = [...f.totaux, ...sansRegle.map((categorie) => ({ categorie, surface: null }))].map(({ categorie, surface: dansFichier }): CategorieRecalcul => {
    const siennes = lignes.filter((l) => l.categorie === categorie);
    const recalculee = siennes.length ? siennes.reduce<number | null>((s, l) => (s === null || l.retenue === null ? null : s + l.retenue), 0) : null;
    return { categorie, sources: [...new Set(siennes.map((l) => l.source))], recalculee, dansFichier, ecart: difference(recalculee, dansFichier),
      citees: f.citees.filter((c) => c.categorie === categorie).map((c) => ({ ...c, ecart: difference(recalculee, c.surface) })) };
  });
  return { lignes, categories };
}

export type ConstatRecalcul =
  | { readonly genre: "locaux"; readonly locaux: readonly LigneRecalcul[] }
  | { readonly genre: "total"; readonly categorie: string; readonly ecart: number }
  | { readonly genre: "total-absent" | "total-sans-recalcul"; readonly categorie: string }
  | { readonly genre: "non-evaluees"; readonly nombre: number }
  | { readonly genre: "identique" };

/** Le fait le plus grave du fichier : un écart chiffré, puis une valeur écrite d'un seul côté, puis ce qui n'est évalué nulle part.
 * « identique » : chaque catégorie a ses deux valeurs, et elles sont égales. */
export function constaterRecalcul({ lignes, categories }: ReturnType<typeof recalculer>): ConstatRecalcul {
  // Un local réparti entre deux catégories ne compte qu'une fois.
  const locaux = [...new Map(lignes.filter((l) => l.ecart).map((l) => [l.local, l])).values()];
  if (locaux.length) return { genre: "locaux", locaux };
  const total = categories.find((c) => c.ecart);
  if (total) return { genre: "total", categorie: total.categorie, ecart: total.ecart! };
  const seule = categories.find((c) => (c.recalculee === null) !== (c.dansFichier === null));
  if (seule) return { genre: seule.dansFichier === null ? "total-absent" : "total-sans-recalcul", categorie: seule.categorie };
  const nombre = categories.filter((c) => c.ecart === null).length;
  return nombre ? { genre: "non-evaluees", nombre } : { genre: "identique" };
}

/** Comparaisons avec les surfaces citées : un bruit de calcul n'est pas un écart, une surface non évaluée n'est pas une égalité. */
export function compterComparaisons(comparaisons: readonly { readonly ecart: number | null }[]): { readonly ecarts: number; readonly nonEvaluees: number } {
  return { ecarts: comparaisons.filter((c) => c.ecart !== null && Math.abs(c.ecart) > PRECISION).length, nonEvaluees: comparaisons.filter((c) => c.ecart === null).length };
}

const nombre = (n: number | null) => (n === null ? "Non évaluée" : n.toLocaleString("fr-FR", { maximumFractionDigits: 6, useGrouping: false }).replace("\u2212", "-"));
/** Les textes viennent d'un fichier inconnu : aucun ne devient une formule de tableur. Un nombre négatif reste un nombre. */
const cellule = (v: string) => (/^\s*[=+\-@\t\r]/u.test(v) ? "'" + v : v);
/** Relevé d'une page de recalcul : en-têtes français (D-163), virgule décimale. */
export function csvRecalcul(f: FichierRecalcul): string {
  const r = recalculer(f);
  const lignes = [
    ["Ligne", "Catégorie", "Source", "Numéro", "Nom", "Recalculée (m²)", "Dans le fichier (m²)", "Citée (m²)", "Écart (m²)", "Part (%)", "Retenue (m²)"],
    ...r.categories.flatMap((c) => [
      ["Catégorie", cellule(c.categorie), cellule(c.sources.join(", ")), "", "", nombre(c.recalculee), nombre(c.dansFichier), "", nombre(c.ecart), "", ""],
      ...c.citees.map((x) => ["Surface citée", cellule(c.categorie), cellule(x.source), "", "", nombre(c.recalculee), "", nombre(x.surface), nombre(x.ecart), "", ""]),
    ]),
    ...r.lignes.map((l) => ["Local", cellule(l.categorie), cellule(l.source), cellule(l.numero), cellule(l.nom), nombre(l.recalculee), nombre(l.dansFichier), "", nombre(l.ecart), nombre(l.pourcentage), nombre(l.retenue)]),
  ];
  return "\ufeff" + lignes.map((l) => l.map((v) => `"${v.replace(/"/g, '""')}"`).join(";")).join("\r\n") + "\r\n";
}
