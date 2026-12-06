/**
 * Matières paramétriques (famille F12, lot 7a, mission M6 ; maquettes `analyses/familles/F12-Matieres/maquettes/f12-lot7*.png`,
 * validées le 6.12.2026). Pur : ni React, ni DOM.
 *
 * Un générateur local, sans réseau, dessine une matière d'appareillage à l'échelle — brique, carrelage, parquet, pierre —
 * à partir de dimensions, d'un joint et de couleurs **saisis** : aucune dimension « normale » ni couleur n'est proposée.
 * Le dessin est un motif périodique (une période de l'appareil, en mètres) fait de polygones colorés sur la couleur du
 * joint ; l'interface en fabrique l'image (texture du lot 5a, taille réelle = la période). La hachure de coupe associée
 * (motif du cas 4, étape 5, en mm papier) reprend les joints de l'appareil à un pas d'assise saisi sur le plan.
 *
 * Les règles de pose (appareils) sont de la géométrie, pas des données. Les seules constantes sont de dessin : résolution
 * de la texture (2 px par mm, plus grand côté plafonné à 2 048 px) et nombre de rangées tirées au hasard dans un motif.
 */
import type { FamilleHachure, Materiau } from "./annotations.js";
import { tirage } from "./calepinage.js";
import { type Id, type Modele, modifierAnnotations } from "./geometrie-libre.js";
import { NOM_MOTIF_MAX } from "./plan-vectoriel.js";
import { cleImageTexture, estTextureMatiere, type TextureMatiere } from "./textures.js";

export const GENRES_PARAMETRIQUES = ["brique", "carrelage", "parquet", "pierre"] as const;
export type GenreParametrique = (typeof GENRES_PARAMETRIQUES)[number];
export const APPAREILS_PARAMETRIQUES = {
  brique: ["panneresse", "anglais", "flamand", "boutisse"],
  carrelage: ["droit", "decale", "hexagone"],
  parquet: ["anglaise", "baton-rompu", "hongrie"],
  pierre: ["assises-reglees", "assises-irregulieres"],
} as const satisfies Record<GenreParametrique, readonly string[]>;
export type AppareilParametrique = (typeof APPAREILS_PARAMETRIQUES)[GenreParametrique][number];

/** Constantes de dessin (validation du 6.12.2026) : 2 px par mm, plus grand côté plafonné à 2 048 px. */
export const PX_PAR_METRE_PARAMETRIQUE = 2000;
export const COTE_MAX_PARAMETRIQUE = 2048;
/** Rangées d'un motif dont les décalages ou les hauteurs sont tirés au hasard (parquet à l'anglaise, pierre irrégulière). */
export const RANGEES_HASARD = 8;
/** Pierres d'une assise dans un motif de pierre (longueurs tirées entre les bornes saisies). */
export const PIERRES_PAR_ASSISE = 4;
export const COULEURS_MAX_PARAMETRIQUE = 8;
export const ASSISES_MAX_PARAMETRIQUE = 8;
/** Dénominateur le plus grand d'un décalage de carrelage (1/2, 1/3, 2/5…) : la période du motif reste petite. */
export const DENOMINATEUR_DECALAGE_MAX = 8;
/** Licence de la texture fabriquée : elle n'est tirée d'aucune image. */
export const LICENCE_PARAMETRIQUE = "Fabriquée dans Fadi à partir des paramètres saisis";

/**
 * Paramètres d'une matière paramétrique (mètres, couleurs « #rrggbb »). Ne sont demandés que les champs dont l'appareil
 * a besoin ; aucun n'a de valeur par défaut.
 */
export interface ParametresMatiere {
  readonly genre: GenreParametrique;
  readonly appareil: AppareilParametrique;
  /** Longueur de l'élément (brique, carreau, lame) ; côté pour l'hexagone. Pierre : inutilisée. */
  readonly longueur?: number;
  /** Hauteur de la brique, largeur du carreau ou de la lame. */
  readonly hauteur?: number;
  /** Largeur de la brique (boutisses vues en bout : anglais, flamand, boutisse). */
  readonly largeur?: number;
  readonly joint: number;
  /** Carrelage décalé : décalage d'une rangée sur la suivante, fraction « n/d » (d ≤ 8). */
  readonly decalage?: { readonly n: number; readonly d: number };
  /** Point de Hongrie : angle des lames sur l'axe (degrés, ]0, 90[). */
  readonly angle?: number;
  /** Pierre : hauteurs d'assise (une ou plusieurs), longueurs des pierres entre deux bornes. */
  readonly assises?: readonly number[];
  readonly longueurMin?: number;
  readonly longueurMax?: number;
  /** Couleurs des éléments (une ou plusieurs, réparties au hasard reproductible) et du joint. */
  readonly couleurs: readonly string[];
  readonly couleurJoint: string;
  readonly graine: number;
  /** Hachure de coupe associée : pas des assises sur le plan (mm papier) ; absent = pas de hachure. */
  readonly pasPapier?: number;
}

export type ErreurParametres =
  | "genre" | "appareil" | "longueur" | "hauteur" | "largeur" | "joint" | "decalage" | "angle" | "assises" | "bornes" | "couleurs" | "couleur-joint" | "graine" | "pas-papier" | "proportions";

/** Un élément du motif : polygone (mètres, repère du motif, y vers le haut) et indice de sa couleur. */
export interface ElementMotif {
  readonly pts: readonly (readonly [number, number])[];
  readonly couleur: number;
}
/** Motif périodique : la période (largeur × hauteur, m) et ses éléments, à répéter par translation de la période. */
export interface MotifParametrique {
  readonly largeur: number;
  readonly hauteur: number;
  readonly elements: readonly ElementMotif[];
}

const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const positif = (x: unknown): x is number => fini(x) && x > 0;
const RE_COULEUR = /^#[0-9a-f]{6}$/;
const TOL_PROPORTIONS = 0.0005;

const besoins = (p: Pick<ParametresMatiere, "genre" | "appareil">) => ({
  longueur: p.genre !== "pierre",
  hauteur: p.genre !== "pierre" && p.appareil !== "hexagone",
  largeur: p.appareil === "anglais" || p.appareil === "flamand" || p.appareil === "boutisse",
  decalage: p.appareil === "decale",
  angle: p.appareil === "hongrie",
  pierre: p.genre === "pierre",
});

/** Premier paramètre non valable, ou `null`. */
export function controlerParametres(p: ParametresMatiere): ErreurParametres | null {
  if (!GENRES_PARAMETRIQUES.includes(p.genre)) return "genre";
  if (!(APPAREILS_PARAMETRIQUES[p.genre] as readonly string[]).includes(p.appareil)) return "appareil";
  const b = besoins(p);
  if (b.longueur && !positif(p.longueur)) return "longueur";
  if (b.hauteur && !positif(p.hauteur)) return "hauteur";
  if (b.largeur && !positif(p.largeur)) return "largeur";
  if (!fini(p.joint) || p.joint < 0) return "joint";
  if (b.decalage && !(p.decalage && Number.isInteger(p.decalage.n) && Number.isInteger(p.decalage.d) && p.decalage.d >= 2 && p.decalage.d <= DENOMINATEUR_DECALAGE_MAX && p.decalage.n > 0 && p.decalage.n < p.decalage.d)) return "decalage";
  if (b.angle && !(fini(p.angle) && p.angle > 0 && p.angle < 90)) return "angle";
  if (b.pierre) {
    if (!p.assises?.length || p.assises.length > ASSISES_MAX_PARAMETRIQUE || !p.assises.every(positif)) return "assises";
    if (!positif(p.longueurMin) || !positif(p.longueurMax) || p.longueurMin > p.longueurMax) return "bornes";
  }
  // Le joint reste plus petit que la plus petite dimension de l'élément.
  const dims = [b.longueur ? p.longueur : undefined, b.hauteur ? p.hauteur : undefined, b.largeur ? p.largeur : undefined, ...(b.pierre ? [...(p.assises ?? []), p.longueurMin] : [])].filter(positif);
  if (dims.some((d) => p.joint >= d)) return "joint";
  // Anglais : une panneresse couvre deux boutisses et leur joint (règle de l'appareil).
  if (p.appareil === "anglais" && Math.abs(p.longueur! - (2 * p.largeur! + p.joint)) > TOL_PROPORTIONS) return "proportions";
  if (!p.couleurs.length || p.couleurs.length > COULEURS_MAX_PARAMETRIQUE || !p.couleurs.every((c) => typeof c === "string" && RE_COULEUR.test(c))) return "couleurs";
  if (typeof p.couleurJoint !== "string" || !RE_COULEUR.test(p.couleurJoint)) return "couleur-joint";
  if (!Number.isInteger(p.graine) || p.graine < 0) return "graine";
  if (p.pasPapier !== undefined && !positif(p.pasPapier)) return "pas-papier";
  return null;
}

/** Paramètres relus (fichier, palette) : seuls les champs connus, bien typés et valables ; sinon `null`. */
export function lireParametres(v: unknown): ParametresMatiere | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const cles = ["genre", "appareil", "longueur", "hauteur", "largeur", "joint", "decalage", "angle", "assises", "longueurMin", "longueurMax", "couleurs", "couleurJoint", "graine", "pasPapier"];
  if (Object.keys(o).some((k) => !cles.includes(k))) return null;
  if (!Array.isArray(o["couleurs"]) || (o["assises"] !== undefined && !Array.isArray(o["assises"]))) return null;
  const d = o["decalage"];
  if (d !== undefined && (typeof d !== "object" || d === null || Object.keys(d).some((k) => k !== "n" && k !== "d"))) return null;
  for (const k of ["longueur", "hauteur", "largeur", "angle", "longueurMin", "longueurMax", "pasPapier"]) if (o[k] !== undefined && !fini(o[k])) return null;
  const p = o as unknown as ParametresMatiere;
  return controlerParametres(p) === null ? p : null;
}

// --- Motif ------------------------------------------------------------------------------------------------------------

type P = readonly [number, number];
const rect = (x: number, y: number, w: number, h: number): P[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const rot = ([x, y]: P, a: number): P => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

/** Couleur d'un élément (rangée k, rang i) : une seule couleur, ou tirée au hasard reproductible parmi les couleurs saisies. */
const couleurDe = (p: ParametresMatiere, i: number, k: number): number => (p.couleurs.length === 1 ? 0 : Math.floor(tirage(p.graine, 31 + i, 17 + k) * p.couleurs.length));

/** Motif périodique de l'appareil ; `null` si les paramètres ne sont pas valables. */
export function motifParametrique(p: ParametresMatiere): MotifParametrique | null {
  if (controlerParametres(p) !== null) return null;
  const j = p.joint;
  const els: ElementMotif[] = [];
  const pose = (pts: P[], i: number, k: number) => els.push({ pts, couleur: couleurDe(p, i, k) });
  switch (p.appareil) {
    case "panneresse":
    case "boutisse": {
      // Assises alternées décalées d'une demi-brique (panneresse) ou d'une demi-boutisse (boutisse).
      const L = p.appareil === "panneresse" ? p.longueur! : p.largeur!;
      const P = L + j, Q = p.hauteur! + j;
      pose(rect(0, 0, L, p.hauteur!), 0, 0);
      pose(rect(P / 2, Q, L, p.hauteur!), 0, 1);
      return { largeur: P, hauteur: 2 * Q, elements: els };
    }
    case "anglais": {
      // Une assise de panneresses, une assise de boutisses (une panneresse = deux boutisses et un joint).
      const P = p.longueur! + j, B = p.largeur! + j, Q = p.hauteur! + j;
      pose(rect(0, 0, p.longueur!, p.hauteur!), 0, 0);
      pose(rect(B / 2, Q, p.largeur!, p.hauteur!), 0, 1);
      pose(rect(B / 2 + B, Q, p.largeur!, p.hauteur!), 1, 1);
      return { largeur: P, hauteur: 2 * Q, elements: els };
    }
    case "flamand": {
      // Panneresse et boutisse alternées dans chaque assise ; la boutisse est centrée sur la panneresse d'en dessous.
      const P = p.longueur! + j, B = p.largeur! + j, Q = p.hauteur! + j;
      pose(rect(0, 0, p.longueur!, p.hauteur!), 0, 0);
      pose(rect(P, 0, p.largeur!, p.hauteur!), 1, 0);
      const x1 = p.longueur! / 2 - p.largeur! / 2;
      pose(rect(x1, Q, p.largeur!, p.hauteur!), 0, 1);
      pose(rect(x1 + B, Q, p.longueur!, p.hauteur!), 1, 1);
      return { largeur: P + B, hauteur: 2 * Q, elements: els };
    }
    case "droit": {
      pose(rect(0, 0, p.longueur!, p.hauteur!), 0, 0);
      return { largeur: p.longueur! + j, hauteur: p.hauteur! + j, elements: els };
    }
    case "decale": {
      const P = p.longueur! + j, Q = p.hauteur! + j, { n, d } = p.decalage!;
      for (let k = 0; k < d; k++) pose(rect((((k * n) % d) / d) * P, k * Q, p.longueur!, p.hauteur!), 0, k);
      return { largeur: P, hauteur: d * Q, elements: els };
    }
    case "hexagone": {
      const c = p.longueur!, w = Math.sqrt(3) * c + j, dy = (w * Math.sqrt(3)) / 2;
      const hex = (cx: number, cy: number): P[] => Array.from({ length: 6 }, (_, n) => [cx + c * Math.cos((Math.PI / 3) * n + Math.PI / 6), cy + c * Math.sin((Math.PI / 3) * n + Math.PI / 6)] as P);
      pose(hex(0, 0), 0, 0);
      pose(hex(w / 2, dy), 0, 1);
      return { largeur: w, hauteur: 2 * dy, elements: els };
    }
    case "anglaise": {
      // Lames à joints décalés au hasard reproductible, rangée par rangée.
      const P = p.longueur! + j, Q = p.hauteur! + j;
      for (let k = 0; k < RANGEES_HASARD; k++) pose(rect(tirage(p.graine, 7919, k) * P, k * Q, p.longueur!, p.hauteur!), 0, k);
      return { largeur: P, hauteur: RANGEES_HASARD * Q, elements: els };
    }
    case "baton-rompu": {
      // Lames à angle droit ; réseau (s, s) et (L + j, −(L + j)) tourné de 45° : période rectangulaire.
      const L = p.longueur!, l = p.hauteur!, s = l + j, q = Math.PI / 4;
      pose(rect(0, 0, L, l).map((x) => rot(x, q)), 0, 0);
      pose(rect(L + j, l - L, l, L).map((x) => rot(x, q)), 1, 0);
      return { largeur: (L + j) * Math.SQRT2, hauteur: s * Math.SQRT2, elements: els };
    }
    case "hongrie": {
      // Lames coupées à l'angle, colonnes montantes et descendantes.
      const al = (p.angle! * Math.PI) / 180, L = p.longueur!, l = p.hauteur!;
      const a = L * Math.cos(al), h = L * Math.sin(al), t = l / Math.cos(al), jv = j / Math.cos(al);
      const Pc = a + j, Q = t + jv;
      pose([[0, 0], [a, h], [a, h + t], [0, t]], 0, 0);
      pose([[Pc, h], [Pc + a, 0], [Pc + a, t], [Pc, h + t]], 1, 0);
      return { largeur: 2 * Pc, hauteur: Q, elements: els };
    }
    case "assises-reglees":
    case "assises-irregulieres": {
      // Assises : hauteurs saisies dans l'ordre (réglées) ou tirées parmi elles (irrégulières) ; longueurs tirées entre
      // les bornes saisies, ramenées à la largeur commune du motif.
      const hs = p.assises!, Lmin = p.longueurMin!, Lmax = p.longueurMax!;
      const W = PIERRES_PAR_ASSISE * ((Lmin + Lmax) / 2 + j);
      const rangees = p.appareil === "assises-reglees" ? hs.length : RANGEES_HASARD;
      let y = 0;
      for (let k = 0; k < rangees; k++) {
        const h = p.appareil === "assises-reglees" ? hs[k]! : hs[Math.floor(tirage(p.graine, 4243, k) * hs.length)]!;
        // Tirer à l’intérieur de la plage encore réalisable : les pierres restantes doivent aussi respecter les
        // deux limites et le total d’une assise doit rester égal à la période, joints déduits.
        let reste = W - PIERRES_PAR_ASSISE * j;
        const longueurs = Array.from({ length: PIERRES_PAR_ASSISE }, (_, i) => {
          const n = PIERRES_PAR_ASSISE - i - 1;
          const min = Math.max(Lmin, reste - n * Lmax);
          const max = Math.min(Lmax, reste - n * Lmin);
          const longueur = Math.min(Lmax, Math.max(Lmin, min + tirage(p.graine, 101 + i, 53 + k) * Math.max(0, max - min)));
          reste -= longueur;
          return longueur;
        });
        let x = tirage(p.graine, 6007, k) * W;
        longueurs.forEach((longueur, i) => {
          pose(rect(x, y, longueur, h), i, k);
          x += longueur + j;
        });
        y += h + j;
      }
      return { largeur: W, hauteur: y, elements: els };
    }
  }
}

/** Taille de l'image fabriquée (px) : 2 px par mm, plus grand côté plafonné à 2 048 px, au moins 1 px. */
export function pixelsMotif(m: Pick<MotifParametrique, "largeur" | "hauteur">): { readonly largeurPx: number; readonly hauteurPx: number } {
  const f = Math.min(PX_PAR_METRE_PARAMETRIQUE, COTE_MAX_PARAMETRIQUE / Math.max(m.largeur, m.hauteur));
  return { largeurPx: Math.max(1, Math.round(m.largeur * f)), hauteurPx: Math.max(1, Math.round(m.hauteur * f)) };
}

// --- Hachure ----------------------------------------------------------------------------------------------------------

/** Pas d'assise réel (m) : celui qui devient `pasPapier` sur le plan. */
function pasAssise(p: ParametresMatiere, mo: MotifParametrique): number {
  if (p.genre === "pierre") return mo.hauteur / (p.appareil === "assises-reglees" ? p.assises!.length : RANGEES_HASARD);
  if (p.appareil === "hexagone" || p.appareil === "baton-rompu" || p.appareil === "hongrie") return mo.hauteur;
  return p.hauteur! + p.joint;
}

/**
 * Familles de la hachure associée (mm papier) : les joints d'assise ; pour les appareils réguliers, les joints montants
 * en tirets décalés ; pour les lames en biais, deux familles inclinées. Les proportions sont celles de l'appareil, le
 * pas d'assise devient `pasPapier`. `null` sans pas papier ou si les paramètres ne sont pas valables.
 */
export function hachureParametrique(p: ParametresMatiere): FamilleHachure[] | null {
  const mo = motifParametrique(p);
  if (!mo || p.pasPapier === undefined) return null;
  const Q = pasAssise(p, mo), f = p.pasPapier / Q;
  const r = (x: number) => Math.round(x * f * 1000) / 1000;
  const assises: FamilleHachure = { angle: 0, x0: 0, y0: 0, dx: 0, dy: r(Q), tirets: [] };
  switch (p.appareil) {
    case "panneresse":
    case "boutisse":
    case "anglais":
    case "flamand":
    case "anglaise": {
      // Montants d'une assise sur deux décalés d'une demi-période (panneresse) : tirets d'une assise, puis vide.
      const Pm = p.appareil === "boutisse" ? p.largeur! + p.joint : p.appareil === "anglaise" ? p.longueur! + p.joint : p.appareil === "anglais" ? (p.largeur! + p.joint) : p.longueur! + p.joint;
      return [assises, { angle: 90, x0: 0, y0: 0, dx: r(Q), dy: r(Pm / 2), tirets: [r(Q), -r(Q)] }];
    }
    case "droit":
      return [assises, { angle: 90, x0: 0, y0: 0, dx: 0, dy: r(p.longueur! + p.joint), tirets: [] }];
    case "decale":
      return [assises, { angle: 90, x0: 0, y0: 0, dx: r(Q), dy: r(((p.longueur! + p.joint) * p.decalage!.n) / p.decalage!.d), tirets: [r(Q), -r(Q * (p.decalage!.d - 1))] }];
    case "hexagone":
      return [60, 120, 0].map((angle) => ({ angle, x0: 0, y0: 0, dx: 0, dy: r(Q / 2), tirets: [] }));
    case "baton-rompu":
      return [45, 135].map((angle) => ({ angle, x0: 0, y0: 0, dx: 0, dy: r(Q / Math.SQRT2), tirets: [] }));
    case "hongrie":
      return [p.angle!, 180 - p.angle!].map((angle) => ({ angle, x0: 0, y0: 0, dx: 0, dy: r(Q), tirets: [] }));
    case "assises-reglees":
    case "assises-irregulieres":
      return [assises];
  }
}

// --- Matière -------------------------------------------------------------------------------------------------------------

/** Image fabriquée (data URI PNG), son empreinte (sha256 des octets) et ses pixels : calculés par l'interface. */
export interface ImageFabriquee {
  readonly empreinte: string;
  readonly image: string;
  readonly largeurPx: number;
  readonly hauteurPx: number;
}

/** Texture de la matière : taille réelle = la période du motif. */
export function textureParametrique(p: ParametresMatiere, img: ImageFabriquee): TextureMatiere | null {
  const mo = motifParametrique(p);
  if (!mo) return null;
  const t: TextureMatiere = { empreinte: img.empreinte, largeur: mo.largeur, hauteur: mo.hauteur, licence: LICENCE_PARAMETRIQUE, largeurPx: img.largeurPx, hauteurPx: img.hauteurPx, type: "image/png" };
  return estTextureMatiere(t) ? t : null;
}

export type ResultatParametrique = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurParametres | "nom" | "image" | "budget" | "absente" };

/** Images qui ne sont plus employées par aucune matière : elles quittent la Planche (comme au retrait d'une texture). */
function purgerImages(a: { materiaux: Record<Id, Materiau>; textures: Record<Id, unknown> }): void {
  const employees = new Set(Object.values(a.materiaux).flatMap((x) => (x.texture ? [cleImageTexture(x.texture.empreinte)] : [])));
  for (const k of Object.keys(a.textures)) if (!employees.has(k)) delete a.textures[k];
}

const NOM_MAX = 80;

/**
 * Crée la matière paramétrique (ou, avec `id`, refait celle-ci : « Modifier les paramètres ») en un pas : la matière et
 * ses paramètres, sa texture (image fabriquée par l'interface), et, si `pasPapier` est saisi, sa hachure associée (motif
 * de source « paramétrique », rangé dans les motifs ; refait en place à la modification). La couleur de la matière est la
 * première couleur des éléments (vue sans texture, plans).
 */
export function poserMatiereParametrique(m: Modele, nom: string, p: ParametresMatiere, img: ImageFabriquee, maxImages: number, id?: Id): ResultatParametrique {
  const e = controlerParametres(p);
  if (e) return { ok: false, erreur: e };
  const n = nom.trim();
  if (!n || n.length > NOM_MAX) return { ok: false, erreur: "nom" };
  if (id !== undefined && !m.annotations?.materiaux[id]) return { ok: false, erreur: "absente" };
  const t = textureParametrique(p, img);
  if (!t || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(img.image)) return { ok: false, erreur: "image" };
  const familles = hachureParametrique(p);
  const cle = cleImageTexture(t.empreinte);
  const avant = id !== undefined ? m.annotations?.materiaux[id] : undefined;
  const ancienneCle = avant?.texture ? cleImageTexture(avant.texture.empreinte) : null;
  const textures = m.annotations?.textures ?? {};
  // L'ancienne image d'une matière refaite ne compte plus si aucune autre matière ne l'emploie.
  const ancienneSeule = ancienneCle !== null && !Object.values(m.annotations?.materiaux ?? {}).some((x) => x.id !== id && x.texture && cleImageTexture(x.texture.empreinte) === ancienneCle);
  // Budget des images de la Planche après l'opération (lot 5a) : la nouvelle image entre, l'ancienne seule sort.
  const apres: Record<string, number> = Object.fromEntries(Object.entries(textures).map(([k, x]) => [k, x.image.length]));
  if (ancienneSeule && ancienneCle !== cle) delete apres[ancienneCle!];
  apres[cle] ??= img.image.length;
  if (Object.values(apres).reduce((s, x) => s + x, 0) > maxImages) return { ok: false, erreur: "budget" };
  let nouvel: Id = id ?? "";
  const modele = modifierAnnotations(m, (a, gen) => {
    if (!nouvel) nouvel = gen("m");
    const base: Materiau = a.materiaux[nouvel] ?? { id: nouvel, nom: n, couleur: p.couleurs[0]! };
    const { motif: ancienMotif, ...reste } = base;
    let motif: Id | undefined;
    const ancien = ancienMotif ? a.motifs[ancienMotif] : undefined;
    const partage = ancien !== undefined && (
      Object.values(a.materiaux).some((x) => x.id !== nouvel && x.motif === ancien.id) ||
      Object.values(a.feuilles).some((f) => f.fenetres.some((w) => w.surfaces?.some((x) => x.motif === ancien.id)))
    );
    if (familles) {
      const nomMotif = `${n} · hachure`.slice(0, NOM_MOTIF_MAX);
      // Les motifs sont réutilisables via Plan vectoriel et dans les fenêtres de feuille.
      // Quand un autre objet emploie ce motif, toute modification crée un motif propre à cette matière.
      const inchange = ancien?.source.genre === "parametrique" && ancien.nom === nomMotif &&
        JSON.stringify(ancien.familles) === JSON.stringify(familles);
      motif = ancien?.source.genre === "parametrique" && (!partage || inchange) ? ancien.id : gen("h");
      if (!inchange) a.motifs[motif] = { id: motif, nom: nomMotif, familles, source: { genre: "parametrique" } };
    } else if (ancien && ancien.source.genre !== "parametrique") motif = ancien.id;
    if (ancien?.source.genre === "parametrique" && motif !== ancien.id && !partage) delete a.motifs[ancien.id];
    a.materiaux[nouvel] = { ...reste, nom: n, couleur: p.couleurs[0]!, texture: t, parametrique: p, ...(motif ? { motif } : {}) };
    if (!a.textures[cle]) a.textures[cle] = { id: cle, empreinte: t.empreinte, image: img.image };
    purgerImages(a);
  }).modele;
  return { ok: true, modele, id: nouvel };
}
