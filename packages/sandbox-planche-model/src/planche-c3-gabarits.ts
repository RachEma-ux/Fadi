/**
 * C3.5c — Gabarits de l'unité de vie : un cercle et deux passages le long d'un lit, cherchés dans le dessin.
 *
 * Aucune dimension n'est fournie : sans dimension ou sans source saisie, le résultat est « non évalué ». Un résultat dit si le
 * gabarit saisi tient, jamais qu'un local est conforme. Rien n'est posé ni corrigé dans le dessin.
 *
 * Non contrôlés : débattement des portes, objets suspendus, hauteur libre, et si l'on peut atteindre l'endroit trouvé.
 */
import type { Local } from "./annotations.js";
import { changerDonneesExtension, estCleDonnee, lireDonneesExtension, lireValeurDonnee } from "./donnees-extensions.js";
import { type Id, type Modele, appliquer, transformerNormale } from "./geometrie-libre.js";
import { type SolDuLocal, empreinteAuSol } from "./hauteur-libre.js";
import { tableauLocauxGarde } from "./locaux.js";
import type { Vec3 } from "./vecteur.js";

export const GABARITS_UNITE = ["cercle", "lit-cote", "lit-pied"] as const;
export type GabaritUnite = (typeof GABARITS_UNITE)[number];
export interface GabaritSaisi {
  /** Mètres ; `null` : à saisir. */
  readonly dimension: number | null;
  readonly source: string;
}
export interface LocalDesigne {
  readonly local: Id;
  /** Occurrence du lit, quand la personne l'a désignée. */
  readonly lit: Id | null;
}
export type MotifGabarit = "dimension" | "source" | "contour" | "reference" | "illisible" | "face-seule" | "objet-sans-classe" | "lit-absent" | "lit-incline" | "tete-du-lit";
export type ControleGabarit = "cercle" | "gauche" | "droite" | "pied";
export interface ResultatGabarit {
  readonly controle: ControleGabarit;
  readonly etat: "tient" | "ne-tient-pas" | "non-evalue";
  /** Plus grand diamètre qui entre, ou largeur libre du passage (m). */
  readonly mesure: number | null;
  readonly dimension: number | null;
  readonly motif: MotifGabarit | null;
  /** Objet en cause, quand il a un nom. */
  readonly nom: string | null;
  /** Contour du gabarit saisi, à montrer dans la vue. */
  readonly forme: readonly Vec3[];
}

const extension = "planche-c3-gabarits";
const projet = { genre: "projet" } as const;
export const DIMENSION_GABARIT_MAX = 10;
const cleLocal = (id: Id) => `local-${id}`;
const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const dimensionValide = (d: unknown): d is number | null => d === null || (typeof d === "number" && d > 0 && d <= DIMENSION_GABARIT_MAX);

/** `null` : une entrée est illisible, rien n'est alors montré comme contrôlé. */
export function lireGabarits(m: Modele): { readonly gabarits: Readonly<Record<GabaritUnite, GabaritSaisi>>; readonly locaux: readonly LocalDesigne[] } | null {
  const r = lireDonneesExtension(m, extension, projet);
  if (!r.ok) return null;
  const vide: GabaritSaisi = { dimension: null, source: "" };
  const gabarits: Record<GabaritUnite, GabaritSaisi> = { cercle: vide, "lit-cote": vide, "lit-pied": vide };
  const locaux: LocalDesigne[] = [];
  for (const [cle, v] of Object.entries(r.valeur)) {
    if (!estObjet(v)) return null;
    const g = GABARITS_UNITE.find((x) => x === cle);
    if (g) {
      if (!dimensionValide(v["dimension"]) || typeof v["source"] !== "string") return null;
      gabarits[g] = { dimension: v["dimension"], source: v["source"] };
    } else {
      if (typeof v["local"] !== "string" || cle !== cleLocal(v["local"]) || !(v["lit"] === null || typeof v["lit"] === "string")) return null;
      locaux.push({ local: v["local"], lit: v["lit"] });
    }
  }
  return { gabarits, locaux };
}

function poser(m: Modele, cle: string, v: object | null): Modele | null {
  if (!lireGabarits(m) || !estCleDonnee(cle)) return null;
  const valeur = v && lireValeurDonnee(v);
  if (v && !valeur) return null;
  const r = changerDonneesExtension(m, extension, projet, valeur ? { cle, valeur } : { cle });
  return r.ok ? r.valeur?.modele ?? m : null;
}
export function saisirGabarit(m: Modele, g: GabaritUnite, v: GabaritSaisi): Modele | null {
  const source = v.source.trim();
  if (!dimensionValide(v.dimension)) return null;
  return poser(m, g, v.dimension === null && !source ? null : { dimension: v.dimension, source });
}
/** `null` retire le local ; le lit doit exister dans le dessin. */
export function designerLocal(m: Modele, local: Id, v: { readonly lit: Id | null } | null): Modele | null {
  if (v && (!Object.hasOwn(m.annotations?.locaux ?? {}, local) || (v.lit !== null && !Object.hasOwn(m.racine.occurrences, v.lit)))) return null;
  return poser(m, cleLocal(local), v && { local, lit: v.lit });
}

// ————————————————————————————————————————————————————————————— Géométrie, en plan

/** Un gabarit plus large d'un millimètre au plus tient : c'est l'arrondi du dessin et de la recherche. */
const EPS_GABARIT = 1e-3;
const PAS = 5e-4;
type P = { readonly x: number; readonly y: number };
const versSegment = (q: P, a: P, b: P): number => {
  const ux = b.x - a.x, uy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((q.x - a.x) * ux + (q.y - a.y) * uy) / (ux * ux + uy * uy || 1)));
  return Math.hypot(q.x - a.x - t * ux, q.y - a.y - t * uy);
};
const cotes = (c: readonly P[]) => c.map((a, i) => [a, c[(i + 1) % c.length]!] as const);
const dans = (q: P, c: readonly P[]): boolean => cotes(c).reduce((r, [a, b]) => ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x ? !r : r), false);

/** Plus grand cercle libre : cellules de plus en plus fines, la plus prometteuse d'abord ; juste au millimètre. */
export function plusGrandCercle(s: Pick<SolDuLocal, "exterieur" | "trous" | "emprises">): { readonly x: number; readonly y: number; readonly rayon: number } | null {
  const bords = [s.exterieur, ...s.trous].flatMap(cotes);
  const pleins = [...s.trous, ...s.emprises.map((e) => e.points)];
  /** Distance au premier obstacle ; négative hors du local ou dans un objet. */
  const libre = (q: P): number => {
    const d = Math.min(...bords.map(([a, b]) => versSegment(q, a, b)));
    if (!dans(q, s.exterieur)) return -d;
    let r = d;
    for (const p of pleins) {
      const l = Math.min(...cotes(p).map(([a, b]) => versSegment(q, a, b)));
      r = Math.min(r, dans(q, p) ? -l : l);
    }
    return r;
  };
  const xs = s.exterieur.map((p) => p.x), ys = s.exterieur.map((p) => p.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), x1 = Math.max(...xs), y1 = Math.max(...ys);
  const cote = Math.min(x1 - x0, y1 - y0);
  if (!(cote > 0)) return null;
  let meilleur: { x: number; y: number; rayon: number } = { x: x0, y: y0, rayon: 0 };
  /** Rayon encore possible dans la cellule. */
  const cellule = (x: number, y: number, h: number) => {
    const rayon = libre({ x, y });
    if (rayon > meilleur.rayon) meilleur = { x, y, rayon };
    return { x, y, h, max: rayon + h * Math.SQRT2 };
  };
  let rang: ReturnType<typeof cellule>[] = [];
  const h0 = cote / 2;
  for (let x = x0 + h0; x < x1 + h0; x += 2 * h0) for (let y = y0 + h0; y < y1 + h0; y += 2 * h0) rang.push(cellule(x, y, h0));
  // Un rang de cellules à la fois : chacune est coupée en quatre tant qu'elle peut faire mieux.
  while (rang.length) {
    const suite: typeof rang = [];
    for (const c of rang.sort((a, b) => b.max - a.max)) {
      if (c.max <= meilleur.rayon + PAS) continue;
      const h = c.h / 2;
      for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) suite.push(cellule(c.x + i * h, c.y + j * h, h));
    }
    rang = suite;
  }
  return meilleur.rayon > 0 ? meilleur : null;
}

/** Repère du lit : `axe` va de la tête au pied, `gauche` est la main gauche d'une personne couchée sur le dos, tête au mur. */
interface Lit { readonly centre: P; readonly axe: P; readonly gauche: P; readonly longueur: number; readonly largeur: number }

function lireLit(m: Modele, s: SolDuLocal, id: Id): Lit | "lit-absent" | "lit-incline" | "tete-du-lit" {
  const o = m.racine.occurrences[id];
  const points = s.emprises.filter((e) => e.objet === id).flatMap((e) => e.points);
  if (!o || points.length < 3) return "lit-absent";
  const x = appliquer(o.transformation, { x: 1, y: 0, z: 0 }), origine = appliquer(o.transformation, { x: 0, y: 0, z: 0 });
  const n = transformerNormale(o.transformation, { x: 0, y: 0, z: 1 });
  const u = { x: x.x - origine.x, y: x.y - origine.y }, l = Math.hypot(u.x, u.y);
  if (l < 1e-9 || Math.abs(x.z - origine.z) > 1e-6 * l || Math.hypot(n.x, n.y) > 1e-6 * Math.abs(n.z)) return "lit-incline";
  const e1 = { x: u.x / l, y: u.y / l }, e2 = { x: -e1.y, y: e1.x };
  const sur = (e: P) => points.map((p) => p.x * e.x + p.y * e.y);
  const [a, b] = [sur(e1), sur(e2)].map((v) => [Math.min(...v), Math.max(...v)] as const) as [readonly [number, number], readonly [number, number]];
  const centre = { x: (e1.x * (a[0] + a[1]) + e2.x * (b[0] + b[1])) / 2, y: (e1.y * (a[0] + a[1]) + e2.y * (b[0] + b[1])) / 2 };
  const [da, db] = [a[1] - a[0], b[1] - b[0]];
  // La tête est le petit côté contre une paroi du local ; carré, ou aucun ou deux petits côtés contre une paroi : on ne sait pas.
  if (Math.abs(da - db) < 0.01) return "tete-du-lit";
  const [long, longueur, largeur] = da > db ? [e1, da, db] : [e2, db, da];
  const contre = [1, -1].filter((sens) => {
    const milieu = { x: centre.x + (long.x * sens * longueur) / 2, y: centre.y + (long.y * sens * longueur) / 2 };
    return Math.min(...[s.exterieur, ...s.trous].flatMap(cotes).map(([p, q]) => versSegment(milieu, p, q))) <= TETE_CONTRE;
  });
  if (contre.length !== 1) return "tete-du-lit";
  const axe = { x: -long.x * contre[0]!, y: -long.y * contre[0]! };
  return { centre, axe, gauche: { x: -axe.y, y: axe.x }, longueur, largeur };
}
/** Une tête de lit à 10 cm d'une paroi au plus est contre elle. */
const TETE_CONTRE = 0.1;

/** Largeur libre d'un passage, sur toute la longueur du côté : du lit au premier obstacle ou à la paroi. */
function passageLibre(s: SolDuLocal, lit: Id, milieu: P, long: P, vers: P, longueur: number): { readonly largeur: number; readonly nom: string | null } {
  // Repère du passage : t le long du côté, d en s'éloignant du lit.
  const local = (p: P) => ({ t: (p.x - milieu.x) * long.x + (p.y - milieu.y) * long.y, d: (p.x - milieu.x) * vers.x + (p.y - milieu.y) * vers.y });
  const demi = longueur / 2 - EPS_GABARIT;
  let r: { largeur: number; nom: string | null } = { largeur: Infinity, nom: null };
  /** Partie d'un contour en face du côté du lit, coupée à ses deux bouts : la plus proche et la plus lointaine distance. */
  const enFace = (contour: readonly P[]): readonly [number, number] | null => {
    let c = contour.map(local);
    for (const sens of [1, -1]) c = c.flatMap((p, i) => {
      const q = c[(i + 1) % c.length]!, f = demi - sens * p.t, g = demi - sens * q.t;
      return [...(f >= 0 ? [p] : []), ...(f * g < 0 ? [{ t: sens * demi, d: p.d + ((q.d - p.d) * f) / (f - g) }] : [])];
    });
    return c.length ? [Math.min(...c.map((p) => p.d)), Math.max(...c.map((p) => p.d))] : null;
  };
  // Un objet qui finit au bord du lit ou derrière lui ne regarde pas ce passage ; celui qui le chevauche le ferme.
  const fermer = (contour: readonly P[], nom: string | null, seuil: number) => {
    const f = enFace(contour);
    if (f && f[1] >= seuil && Math.max(0, f[0]) < r.largeur) r = { largeur: Math.max(0, f[0]), nom };
  };
  // Paroi par paroi : le contour du local entoure le lit. Emprise par emprise : chacune est pleine.
  for (const c of [s.exterieur, ...s.trous].flatMap(cotes)) fermer(c, null, -EPS_GABARIT);
  for (const e of s.emprises) if (e.objet !== lit) fermer(e.points, e.nom, EPS_GABARIT);
  const bord = { x: milieu.x + vers.x * EPS_GABARIT, y: milieu.y + vers.y * EPS_GABARIT };
  return dans(bord, s.exterieur) && !s.trous.some((c) => dans(bord, c)) ? r : { largeur: 0, nom: null };
}

function controlerLocal(m: Modele, l: Local, lit: Id | null, g: Readonly<Record<GabaritUnite, GabaritSaisi>>): { readonly resultats: ResultatGabarit[]; readonly objets: { readonly id: Id; readonly nom: string | null }[] } {
  const niveau = tableauLocauxGarde(m).lignes.find((x) => x.local.id === l.id)?.niveau ?? null;
  const s = empreinteAuSol(m, l, niveau);
  const listes: { controle: ControleGabarit; gabarit: GabaritUnite }[] = [{ controle: "cercle", gabarit: "cercle" }];
  if (lit !== null) listes.push({ controle: "gauche", gabarit: "lit-cote" }, { controle: "droite", gabarit: "lit-cote" }, { controle: "pied", gabarit: "lit-pied" });
  const objets = "motif" in s ? [] : [...new Map(s.emprises.flatMap((e) => (e.objet === null ? [] : [[e.objet, { id: e.objet, nom: e.nom }] as const]))).values()];
  const douteux = "motif" in s ? undefined : s.emprises.find((e) => e.sansClasse && e.objet !== lit);
  const pose = "motif" in s || lit === null ? null : lireLit(m, s, lit);
  const resultats = listes.map(({ controle, gabarit }): ResultatGabarit => {
    const { dimension, source } = g[gabarit];
    const sans = (motif: MotifGabarit, nom: string | null = null): ResultatGabarit => ({ controle, etat: "non-evalue", mesure: null, dimension, motif, nom, forme: [] });
    if (dimension === null) return sans("dimension");
    if (!source.trim()) return sans("source");
    if ("motif" in s) return sans(s.motif, s.nom);
    if (douteux) return sans("objet-sans-classe", douteux.nom);
    const dire = (mesure: number, nom: string | null, forme: readonly P[]): ResultatGabarit =>
      ({ controle, etat: mesure >= dimension - EPS_GABARIT ? "tient" : "ne-tient-pas", mesure, dimension, motif: null, nom, forme: forme.map((p) => ({ x: p.x, y: p.y, z: s.sol })) });
    if (controle === "cercle") {
      const c = plusGrandCercle(s);
      if (!c) return dire(0, null, []);
      return dire(2 * c.rayon, null, Array.from({ length: 48 }, (_, i) => ({ x: c.x + (dimension / 2) * Math.cos((i * Math.PI) / 24), y: c.y + (dimension / 2) * Math.sin((i * Math.PI) / 24) })));
    }
    if (pose === null || typeof pose === "string") return sans(pose ?? "lit-absent");
    const { centre, axe, gauche, longueur, largeur } = pose;
    const pied = controle === "pied";
    const vers = pied ? axe : controle === "gauche" ? gauche : { x: -gauche.x, y: -gauche.y };
    const long = pied ? gauche : axe;
    const cote = pied ? largeur : longueur, recul = (pied ? longueur : largeur) / 2;
    const milieu = { x: centre.x + vers.x * recul, y: centre.y + vers.y * recul };
    const p = passageLibre(s, lit!, milieu, long, vers, cote);
    const coin = (t: number, d: number) => ({ x: milieu.x + long.x * t + vers.x * d, y: milieu.y + long.y * t + vers.y * d });
    return dire(p.largeur, p.nom, [coin(-cote / 2, 0), coin(cote / 2, 0), coin(cote / 2, dimension), coin(-cote / 2, dimension)]);
  });
  return { resultats, objets };
}

/** Tous les locaux désignés, par numéro ; un local supprimé reste dit, non évalué. `null` : données illisibles. */
export function releverGabarits(m: Modele) {
  const d = lireGabarits(m);
  if (!d) return null;
  const locaux = m.annotations?.locaux ?? {};
  const lignes = d.locaux.map(({ local, lit }) => {
    const l = Object.hasOwn(locaux, local) ? locaux[local]! : null;
    const r = l ? controlerLocal(m, l, lit, d.gabarits)
      : { resultats: [{ controle: "cercle", etat: "non-evalue", mesure: null, dimension: d.gabarits.cercle.dimension, motif: "contour", nom: null, forme: [] } satisfies ResultatGabarit], objets: [] };
    return { local, numero: l?.numero ?? null, nom: l?.nom ?? null, usage: l?.usage?.trim() || null, lit, ...r };
  }).sort((a, b) => (a.numero ?? "").localeCompare(b.numero ?? "", "fr", { numeric: true }));
  const avec = (etat: ResultatGabarit["etat"]) => lignes.filter((l) => l.resultats.some((r) => r.etat === etat)).length;
  return { gabarits: d.gabarits, lignes, aRevoir: avec("ne-tient-pas"), nonEvalues: avec("non-evalue") };
}
export type ReleveGabarits = NonNullable<ReturnType<typeof releverGabarits>>;

export interface TextesCsvGabarits {
  readonly entetes: readonly string[];
  readonly controles: Readonly<Record<ControleGabarit, string>>;
  readonly etats: Readonly<Record<ResultatGabarit["etat"], string>>;
  readonly motif: (r: ResultatGabarit) => string;
  readonly absent: string;
  /** Ce qui n'est pas contrôlé, écrit sous le tableau. */
  readonly reserve: string;
}
/** Une ligne par local et par contrôle, avec la dimension demandée et sa source. */
export function csvGabarits(r: ReleveGabarits, x: TextesCsvGabarits): string {
  const nombre = (v: number | null) => (v === null ? "" : String(Math.round(v * 1000) / 1000).replace(".", ","));
  const champ = (v: string) => { const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const source = (c: ControleGabarit) => r.gabarits[c === "cercle" ? "cercle" : c === "pied" ? "lit-pied" : "lit-cote"].source;
  const lignes = r.lignes.flatMap((l) => l.resultats.map((y) => [
    l.numero ?? x.absent, l.nom ?? "", l.usage ?? "", x.controles[y.controle], nombre(y.dimension), source(y.controle), nombre(y.mesure), x.etats[y.etat], x.motif(y), y.nom ?? "",
  ].map(champ)));
  return "\uFEFF" + [x.entetes.map(champ), ...lignes, [champ(x.reserve)]].map((l) => l.join(";")).join("\r\n") + "\r\n";
}
