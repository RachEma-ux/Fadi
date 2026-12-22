/**
 * Sommets d'une limite collés depuis un tableau, et leur export (cas 4, lot C3, étape 3b). Pur : ni React, ni DOM.
 *
 * Une ligne par sommet : « matricule ; E ; N » ou « E ; N ». Colonnes séparées par une tabulation, un point-virgule ou des
 * espaces ; la virgule est toujours décimale. Une première ligne d'en-têtes est reconnue et dit l'ordre des colonnes.
 * Une ligne illisible refuse tout le collage, avec son numéro : aucun sommet n'est deviné ni laissé de côté.
 */
import { lireNombreSaisi } from "./saisies-extensions.js";

export interface SommetColle {
  readonly matricule: string | null;
  /** Coordonnées telles qu'écrites, sans espaces. */
  readonly e: string;
  readonly n: string;
}
export type MotifCollage = "vide" | "colonnes" | "nombre" | "matricule-double" | "trop" | "sommets";
export type Collage = { readonly ok: true; readonly sommets: readonly SommetColle[] } | { readonly ok: false; readonly motif: MotifCollage; readonly ligne: number | null };

/** Au-delà, le tableau n'est plus relisible sommet par sommet (choix Fadi). */
export const SOMMETS_MAX = 500;
const EST = /^(e|est|x|east|easting)\b/i;
const NORD = /^(n|nord|y|north|northing)\b/i;

const net = (s: string): string => s.trim().replace(/^"(.*)"$/, "$1").trim();
const nombreNet = (s: string): string => s.replace(/\s/g, "").replace(/\u2212/g, "-");

export function lireSommetsColles(texte: string): Collage {
  const lignes = texte.replace(/^\uFEFF/, "").split(/\r\n?|\n/).map((t, i) => ({ t, ligne: i + 1 })).filter((l) => l.t.trim() !== "");
  if (lignes.length === 0) return { ok: false, motif: "vide", ligne: null };
  const separateur = lignes.some((l) => l.t.includes("\t")) ? /\t/ : lignes.some((l) => l.t.includes(";")) ? /;/ : / +/;
  const champs = (t: string): string[] => {
    const c = (separateur.source === " +" ? t.trim() : t).split(separateur).map(net);
    while (c.length > 2 && c.at(-1) === "") c.pop();
    return c;
  };
  let nordAvant = false;
  let debut = 0;
  const tete = champs(lignes[0]!.t);
  const iE = tete.findIndex((c) => EST.test(c));
  const iN = tete.findIndex((c) => NORD.test(c));
  if (iE >= 0 && iN >= 0 && tete.slice(-2).every((c) => lireNombreSaisi(c) === null)) {
    if (tete.length > 3 || Math.min(iE, iN) !== tete.length - 2) return { ok: false, motif: "colonnes", ligne: lignes[0]!.ligne };
    nordAvant = iN < iE;
    debut = 1;
  }
  const sommets: SommetColle[] = [];
  const vus = new Set<string>();
  for (const { t, ligne } of lignes.slice(debut)) {
    const c = champs(t);
    if (c.length !== 2 && c.length !== 3) return { ok: false, motif: "colonnes", ligne };
    const [a, b] = c.slice(-2) as [string, string];
    if (lireNombreSaisi(a) === null || lireNombreSaisi(b) === null) return { ok: false, motif: "nombre", ligne };
    const s = { matricule: (c.length === 3 && c[0]) || null, e: nombreNet(nordAvant ? b : a), n: nombreNet(nordAvant ? a : b) };
    // Un contour refermé sur son premier sommet : la répétition n'est pas un sommet de plus.
    const p = sommets[0];
    if (p && sommets.length > 2 && p.matricule === s.matricule && lireNombreSaisi(p.e) === lireNombreSaisi(s.e) && lireNombreSaisi(p.n) === lireNombreSaisi(s.n) && ligne === lignes.at(-1)!.ligne) break;
    if (s.matricule !== null) {
      if (vus.has(s.matricule)) return { ok: false, motif: "matricule-double", ligne };
      vus.add(s.matricule);
    }
    sommets.push(s);
    if (sommets.length > SOMMETS_MAX) return { ok: false, motif: "trop", ligne };
  }
  return sommets.length < 3 ? { ok: false, motif: "sommets", ligne: null } : { ok: true, sommets };
}

/** Au-delà de cette distance (m) entre le contour et le site déclaré, un avertissement (choix Fadi) ; rien n'est corrigé. */
export const LIMITE_LOIN = 5000;
type Point = readonly [number, number];
/**
 * Contour loin du site déclaré : sa distance (m), et si échanger Est et Nord le ramènerait près du site. `null` : près du
 * site, ou rien à quoi comparer.
 */
export function limiteLoinDuSite(sommets: readonly Point[], site: Point | null): { readonly distance: number; readonly inversees: boolean } | null {
  if (!site || sommets.length === 0 || [...sommets, site].some((p) => !p.every(Number.isFinite))) return null;
  const e = sommets.reduce((s, p) => s + p[0], 0) / sommets.length;
  const n = sommets.reduce((s, p) => s + p[1], 0) / sommets.length;
  const distance = Math.hypot(e - site[0], n - site[1]);
  return distance <= LIMITE_LOIN ? null : { distance, inversees: Math.hypot(n - site[0], e - site[1]) <= LIMITE_LOIN };
}

/** Tableau des sommets en CSV, relisible par le collage ; le système de coordonnées est écrit dans les en-têtes, `inconnu` s'il n'est pas déclaré. */
export function csvSommets(sommets: readonly SommetColle[], repere: string, inconnu: string): string {
  const systeme = repere.trim() || inconnu;
  // Un matricule qui commence comme une formule reste un texte dans le tableur.
  const champ = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const nombre = (v: string) => { const n = lireNombreSaisi(v); return n === null ? "" : nombreNet(v).replace(".", ","); };
  const lignes = sommets.map((s, i) => [champ(s.matricule ?? String(i + 1)), nombre(s.e), nombre(s.n)].join(";"));
  return "\uFEFF" + [["Matricule", `E (${systeme})`, `N (${systeme})`].map(champ).join(";"), ...lignes].join("\r\n") + "\r\n";
}
