/**
 * Lot 7, décision P-6 (D-173) : exports OBJ et STL (ASCII) d'une Planche — formats simples, sans dépendance, écrits à
 * partir des maillages de `maillagesPlanche` (coordonnées de la Planche, mètres, Z vers le haut). Texte reproductible :
 * même modèle, mêmes octets. L'OBJ garde un objet (`o`) par maillage ; le STL, un solide unique avec les normales des
 * triangles. Les entités hors géométrie (cotes, textes, guides) ne sont pas exportées.
 */
import type { Modele } from "./geometrie-libre.js";
import { aretesLibresDe, maillagesPlanche, volumePourImpression, type DonneesImpression, type MaillageImpression, type MaillagePlanche, type OmisExport } from "./representation.js";
import { modeleCompte } from "./variantes-vue.js";
import { mentionsTerrainSite } from "./origine-objets.js";
export type { OmisExport } from "./representation.js";

/** Entités hors maillage : comptées pour prévenir (jamais exportées en silence). */
export function omisExport(m: Modele): OmisExport {
  m = modeleCompte(m);
  let aretesLibres = aretesLibresDe(m.racine);
  for (const d of Object.values(m.definitions)) aretesLibres += aretesLibresDe(d.contenu);
  const an = m.annotations;
  const annotations = an ? Object.keys(an.guides ?? {}).length + Object.keys(an.cotes ?? {}).length + Object.keys(an.textes ?? {}).length : 0;
  return { aretesLibres, annotations };
}

const reel = (x: number): string => {
  const s = (Math.abs(x) < 5e-7 ? 0 : x).toFixed(6);
  return s.replace(/\.?0+$/, "") || "0";
};

/** Nom sûr pour `o` / `g` (OBJ) : pas d'espace ni de retour à la ligne. */
const nomObj = (n: string): string => n.replace(/\s+/g, "_").replace(/[^\p{L}\p{N}_.-]/gu, "") || "objet";

export interface ExportMaillage {
  readonly contenu: string;
  /** Maillages écrits (objets et géométrie libre) et triangles. */
  readonly objets: number;
  readonly triangles: number;
  /** Laissé de côté par le format (déclaré à l'utilisateur). */
  readonly omis: OmisExport;
  /**
   * Lot L19 (EX-SAVE-04) : maillages écrits qui ne sont pas des solides fermés (surfaces ouvertes, objets non étanches) —
   * exportés comme surfaces, sans volume ; jamais présentés comme étanches (déclaré à l'utilisateur).
   */
  readonly nonEtanches: number;
  /** Parmi eux, ceux dont une face n'a pas de triangulation exacte (trémies qui se touchent, contour croisé) : non mesurables. */
  readonly nonMesurables?: number;
  /** Crédits du relief que le format ne peut pas porter : à reproduire avec le fichier (déclaré à l'utilisateur). */
  readonly creditsHorsFichier?: readonly string[];
}

/**
 * Maillage fermé (revue de #132) : chaque arête, identifiée par ses deux extrémités (positions quantifiées, car les
 * sommets sont dupliqués par face), est partagée par exactement deux triangles. L'orientation n'est pas exigée. Une
 * jonction en T ou un bord libre rendent le maillage « non étanche » : on ne présente jamais un volume non prouvé.
 */
export function maillageFerme(positions: readonly number[], triangles: readonly number[]): boolean {
  if (triangles.length < 12) return false; // un tétraèdre = 4 triangles au moins
  const q = (v: number) => Math.round(v * 1e6);
  const cle = (i: number) => `${q(positions[i * 3]!)},${q(positions[i * 3 + 1]!)},${q(positions[i * 3 + 2]!)}`;
  const compte = new Map<string, number>();
  for (let k = 0; k < triangles.length; k += 3) {
    const s = [cle(triangles[k]!), cle(triangles[k + 1]!), cle(triangles[k + 2]!)];
    for (let i = 0; i < 3; i++) {
      const a = s[i]!;
      const b = s[(i + 1) % 3]!;
      if (a === b) return false; // triangle dégénéré
      const e = a < b ? `${a}|${b}` : `${b}|${a}`;
      compte.set(e, (compte.get(e) ?? 0) + 1);
    }
  }
  for (const n of compte.values()) if (n !== 2) return false;
  return true;
}

/** Non étanches : les maillages qui ne sont ni des solides reconnus, ni fermés par leur topologie (géométrie libre de la racine comprise), ou dont une face n'a pas de triangulation exacte. */
export const nonEtanchesDe = (maillages: readonly MaillagePlanche[]): number => maillages.filter((x) => x.triangles.length > 0 && !x.solide && (!!x.facesNonTriangulees || !maillageFerme(x.positions, x.triangles))).length;

/** Objets dont une face n'a pas de triangulation exacte : déclarés « non mesurables », distincts des surfaces ouvertes. */
export const nonMesurablesDe = (maillages: readonly MaillagePlanche[]): number => maillages.filter((x) => x.triangles.length > 0 && !!x.facesNonTriangulees).length;

/** Wavefront OBJ : sommets `v` (m), faces triangulaires `f` indexées à partir de 1, un `o` par maillage. */
/**
 * `coordonnees` (chantier Axes, AX-5) : description écrite dans l'en-tête — unité et repère réellement utilisés (défaut :
 * mètres, repère du modèle). L'en-tête ne ment jamais sur l'unité.
 */
export function exporterObj(m: Modele, nom = "Planche", coordonnees = "unités : mètres, Z vers le haut"): ExportMaillage {
  const maillages = maillagesPlanche(m);
  const lignes: string[] = [`# Fadi — Planche « ${nom} » — ${coordonnees}`, "# OBJ écrit par Fadi (sandbox-planche-model), triangles uniquement", ...mentionsTerrainSite(m).map((c) => `# ${c.replace(/\s+/g, " ")}`)];
  let base = 1;
  let triangles = 0;
  for (const mesh of maillages) {
    lignes.push(`o ${nomObj(`${mesh.id}_${mesh.nom}`)}`);
    for (let i = 0; i < mesh.positions.length; i += 3) lignes.push(`v ${reel(mesh.positions[i]!)} ${reel(mesh.positions[i + 1]!)} ${reel(mesh.positions[i + 2]!)}`);
    for (let k = 0; k < mesh.triangles.length; k += 3) {
      lignes.push(`f ${base + mesh.triangles[k]!} ${base + mesh.triangles[k + 1]!} ${base + mesh.triangles[k + 2]!}`);
      triangles++;
    }
    base += mesh.positions.length / 3;
  }
  return { contenu: lignes.join("\n") + "\n", objets: maillages.length, triangles, omis: omisExport(m), nonEtanches: nonEtanchesDe(maillages), nonMesurables: nonMesurablesDe(maillages) };
}

function normaleTriangle(p: readonly number[], a: number, b: number, c: number): [number, number, number] {
  const ux = p[b * 3]! - p[a * 3]!;
  const uy = p[b * 3 + 1]! - p[a * 3 + 1]!;
  const uz = p[b * 3 + 2]! - p[a * 3 + 2]!;
  const vx = p[c * 3]! - p[a * 3]!;
  const vy = p[c * 3 + 1]! - p[a * 3 + 1]!;
  const vz = p[c * 3 + 2]! - p[a * 3 + 2]!;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

/** STL ASCII : un `solid` par Planche, chaque triangle avec sa normale (orientation des faces du maillage). */
export function exporterStl(m: Modele, nom = "Planche"): ExportMaillage {
  return stlDesMaillages(nom, maillagesPlanche(m), 1, omisExport(m), mentionsTerrainSite(m));
}

/** Première ligne d'un STL, crédits du relief compris ; `null` : ils n'y tiennent pas (80 octets, en-tête du format). */
export function enteteStl(nom: string, credits: readonly string[]): string | null {
  const texte = ["solid", nomObj(nom), ...credits].join(" ").replace(/\s+/g, " ");
  return new TextEncoder().encode(texte).length <= 80 ? texte : null;
}

function stlDesMaillages(nom: string, maillages: readonly MaillagePlanche[], facteur: number, omis: OmisExport, credits: readonly string[]): ExportMaillage {
  const entete = credits.length ? enteteStl(nom, credits) : null;
  const lignes: string[] = [entete ?? `solid ${nomObj(nom)}`];
  let triangles = 0;
  const ecrire = (mesh: MaillagePlanche) => {
    for (let k = 0; k < mesh.triangles.length; k += 3) {
      const [a, b, c] = [mesh.triangles[k]!, mesh.triangles[k + 1]!, mesh.triangles[k + 2]!];
      const n = normaleTriangle(mesh.positions, a, b, c);
      lignes.push(`  facet normal ${reel(n[0])} ${reel(n[1])} ${reel(n[2])}`, "    outer loop");
      for (const i of [a, b, c]) lignes.push(`      vertex ${reel(mesh.positions[i * 3]! * facteur)} ${reel(mesh.positions[i * 3 + 1]! * facteur)} ${reel(mesh.positions[i * 3 + 2]! * facteur)}`);
      lignes.push("    endloop", "  endfacet");
      triangles++;
    }
  };
  for (const mesh of maillages) ecrire(mesh);
  lignes.push(`endsolid ${nomObj(nom)}`);
  return { contenu: lignes.join("\n") + "\n", objets: maillages.length, triangles, omis, nonEtanches: nonEtanchesDe(maillages), nonMesurables: nonMesurablesDe(maillages), ...(credits.length && !entete ? { creditsHorsFichier: credits } : {}) };
}

/** Même diagnostic des enveloppes pour le bilan et l'export orientés impression. */
export function defautsMaillagesImpression(maillages: readonly MaillageImpression[]) {
  const ouverts: MaillageImpression[] = [];
  const nonMesurables: MaillageImpression[] = [];
  const volumesNuls: MaillageImpression[] = [];
  for (const mesh of maillages) {
    if (!mesh.triangles.length) continue;
    if (mesh.volumeNul || (mesh.solide && mesh.volume === 0)) volumesNuls.push(mesh);
    else if (!mesh.solide) {
      if (mesh.facesNonTriangulees) nonMesurables.push(mesh);
      else if (!maillageFerme(mesh.positions, mesh.triangles)) ouverts.push(mesh);
      else if ((mesh.volume ?? volumePourImpression(mesh)) === 0) volumesNuls.push(mesh);
    }
  }
  return { ouverts, nonMesurables, volumesNuls };
}

/** Triangle plat dans le modèle lui-même (2 × l'aire ≤ 1e-12 m², plus l'arrondi binaire loin de l'origine) : `a`, `b`, `c` sont des indices dans `p`. */
function dejaPlat(p: readonly number[], a: number, b: number, c: number): boolean {
  const u = [0, 1, 2].map((i) => p[b + i]! - p[a + i]!) as [number, number, number];
  const v = [0, 1, 2].map((i) => p[c + i]! - p[a + i]!) as [number, number, number];
  const portee = Math.max(...[a, b, c].flatMap((k) => [Math.abs(p[k]!), Math.abs(p[k + 1]!), Math.abs(p[k + 2]!)]));
  const bruit = 8 * Number.EPSILON * portee * (Math.hypot(...u) + Math.hypot(...v));
  return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) <= 1e-12 + bruit;
}

/**
 * Un objet non mesurable garde des triangles de secours déjà plats : l'échelle n'y est pour rien, ils ne comptent pas ici.
 * Vérifie les facettes sur la grille décimale réellement écrite, sans erreur de colinéarité binaire.
 */
function trianglesStlDegeneres(mesh: MaillageImpression, facteur: number): boolean {
  const positions = mesh.positions.map(p => {
    const [entier, fraction = ""] = reel(p * facteur).split(".");
    return BigInt(entier! + fraction.padEnd(6, "0"));
  });
  for (let k = 0; k < mesh.triangles.length; k += 3) {
    const a = 3 * mesh.triangles[k]!, b = 3 * mesh.triangles[k + 1]!, c = 3 * mesh.triangles[k + 2]!;
    const ux = positions[b]! - positions[a]!;
    const uy = positions[b + 1]! - positions[a + 1]!;
    const uz = positions[b + 2]! - positions[a + 2]!;
    const vx = positions[c]! - positions[a]!;
    const vy = positions[c + 1]! - positions[a + 1]!;
    const vz = positions[c + 2]! - positions[a + 2]!;
    if (uy * vz === uz * vy && uz * vx === ux * vz && ux * vy === uy * vx && !(mesh.facesNonTriangulees && dejaPlat(mesh.positions, a, b, c))) return true;
  }
  return false;
}

/** Nom du solide écrit pour l'impression 3D. */
export const NOM_STL_IMPRESSION = "Planche_mm";

/** STL ne porte pas d'unité normalisée ; le suffixe mm rappelle la convention des coordonnées. */
export function exporterStlImpression({ maillages, omis, credits = [] }: DonneesImpression, echelle: number, forcer = false):
  | { readonly ok: true; readonly export: ExportMaillage }
  | { readonly ok: false; readonly raison: "echelle" | "vide" | "ouvert" | "non-mesurable" | "coordonnees" | "volume-nul" | "degenerescence"; readonly objets?: readonly MaillageImpression[] } {
  const facteur = 1000 / echelle;
  if (!(facteur > 0) || !Number.isFinite(facteur)) return { ok: false, raison: "echelle" };
  const retenus = maillages.filter((x) => x.triangles.length);
  if (!retenus.length) return { ok: false, raison: "vide" };
  if (retenus.some((x) => x.positions.some((p) => !Number.isFinite(p * facteur) || Math.abs(p * facteur) >= 1e21))) return { ok: false, raison: "coordonnees" };
  const { ouverts, nonMesurables, volumesNuls } = defautsMaillagesImpression(retenus);
  if (volumesNuls.length) return { ok: false, raison: "volume-nul", objets: volumesNuls };
  // Avant la dégénérescence : ses triangles de secours peuvent être plats, l'échelle n'y est pour rien.
  if (nonMesurables.length && !forcer) return { ok: false, raison: "non-mesurable", objets: [...nonMesurables, ...ouverts] };
  if (retenus.some(mesh => trianglesStlDegeneres(mesh, facteur))) return { ok: false, raison: "degenerescence" };
  if (ouverts.length && !forcer) return { ok: false, raison: "ouvert", objets: ouverts };
  return { ok: true, export: stlDesMaillages(NOM_STL_IMPRESSION, retenus, facteur, omis, credits) };
}
