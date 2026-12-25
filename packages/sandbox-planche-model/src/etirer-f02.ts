/**
 * Famille F02 « Modification et déformation », lot 2 « Étirer » (maquettes `f02-lot2a-etirer-deux-plans.png`,
 * `f02-lot2b-etirer-fenetre.png`, `f02-lot2c-etirer-cible.png`, validées sous la délégation de Roch le 30 novembre 2026,
 * point 71 ; D2-F1-003, D2-F1-155). Pur : ni React, ni DOM.
 *
 * Une **règle** donne, pour chaque point du contexte d'édition, sa nouvelle position et son genre (fixe, étiré, déplacé) :
 * - entre deux plans : rien ne bouge avant le plan 1, tout glisse de l'allongement au-delà du plan 2, la zone entre les
 *   deux s'étire linéairement ;
 * - par fenêtre : les points pris dans la fenêtre glissent du déplacement, les autres restent.
 *
 * `etirer` applique la règle à une sélection, en un pas :
 * - géométrie libre : sommets déplacés par le socle `deplacerSommets` (faces non planes pliées) ;
 * - groupe ou composant : immobile s'il n'a aucun point qui bouge, déplacé (sa transformation) si tous ses points glissent
 *   du même vecteur, sinon étiré dans sa définition, en traversant les groupes et composants imbriqués. Un composant posé
 *   plusieurs fois change partout (décision de Roch du 29.11) ; pris deux fois à des places différentes, il est refusé ;
 * - mur intact (posé par l'outil Mur) : son axe s'étire dans le plan et il se régénère (couches, jonctions) ; une baie
 *   dont le centre bouge suit, les autres gardent leur place.
 *
 * `calerSurCible` cale la boîte englobante de la sélection sur la boîte de deux coins opposés, axe par axe.
 */
import type { BaieMur, Mur } from "./annotations.js";
import {
  type Id,
  type Matrice4,
  type Modele,
  type Rapport,
  type Resultat,
  IDENTITE,
  appliquer,
  composer,
  contexte,
  deplacerSommets,
  inverserMatrice,
  modifierAnnotations,
  transformer,
  translation,
} from "./geometrie-libre.js";
import { sommetsDeLaSelection } from "./modification-f02.js";
import { murDeOccurrence, murIntact, mursDuModele, reconstruireMur, regenererVoisins, texteMurVerrouille } from "./murs.js";
import { type Vec3, add, dist, dot, len, scale, sub, v3 } from "./vecteur.js";

const TOL = 1e-9;

/** Refus motivé de l'outil Étirer : le message est affiché tel quel, rien n'est modifié. */
export class ErreurEtirer extends Error {}

export type GenrePoint = "fixe" | "etire" | "deplace";

/** Règle d'étirement, dans le repère du contexte d'édition. */
export interface RegleEtirement {
  appliquer(p: Vec3): Vec3;
  genre(p: Vec3): GenrePoint;
}

export const ERREUR_ETIRER_RACCOURCI = (zone: number, sep: "." | "," = ","): string => {
  const f = (x: number) => x.toFixed(2).replace(".", sep);
  return `Raccourcissement trop grand : la zone entre les plans mesure ${f(zone)} m, tapez au plus −${f(Math.max(0, zone - 0.01))} m. Rien n'est modifié.`;
};
export const ERREUR_ETIRER_PLANS = "Les deux plans sont confondus : placez le second plan à distance du premier.";
export const ERREUR_ETIRER_COMPOSANT = "Ce composant est pris deux fois à des places différentes : étirez une seule de ses occurrences. Rien n'est modifié.";
export const ERREUR_ETIRER_MUR_VERTICAL = "Un mur s'étire dans le plan, le long de son axe : sa hauteur se change dans Info entité. Rien n'est modifié.";
export const ERREUR_ETIRER_BAIE = "Une baie ne tient plus dans le mur étiré : rien n'est modifié.";
export const ERREUR_ETIRER_CIBLE = "Les deux coins cibles sont confondus : cliquez deux coins opposés.";
export const ERREUR_ETIRER_RIEN = "Rien à étirer : sélectionnez des objets ou de la géométrie.";

/**
 * Règle « entre deux plans » : plans perpendiculaires à `axe` (unitaire) passant par `p1` et `p2`. L'allongement est
 * compté au-delà du plan 2 (du côté opposé au plan 1) ; négatif, il raccourcit la zone et doit la laisser non vide.
 */
export function regleEntreDeuxPlans(axe: Vec3, p1: Vec3, p2: Vec3, allongement: number, sep: "." | "," = ","): RegleEtirement & { readonly zone: number } {
  const s1 = dot(p1, axe);
  const s2 = dot(p2, axe);
  const zone = Math.abs(s2 - s1);
  if (zone < 1e-6) throw new ErreurEtirer(ERREUR_ETIRER_PLANS);
  if (allongement <= -zone + 1e-6) throw new ErreurEtirer(ERREUR_ETIRER_RACCOURCI(zone, sep));
  const sigma = s2 > s1 ? 1 : -1;
  const t = (p: Vec3) => (sigma * (dot(p, axe) - s1)) / zone;
  return {
    zone,
    genre: (p) => {
      const u = t(p);
      return u <= TOL || Math.abs(allongement) < TOL ? "fixe" : u >= 1 - TOL ? "deplace" : "etire";
    },
    appliquer: (p) => {
      const u = Math.min(1, Math.max(0, t(p)));
      return u <= 0 ? p : add(p, scale(axe, sigma * allongement * u));
    },
  };
}

/** Règle « par fenêtre » : `pris(p)` dit si le point (contexte d'édition) est dans la fenêtre ; ceux-là glissent de `v`. */
export function regleParFenetre(pris: (p: Vec3) => boolean, v: Vec3): RegleEtirement {
  const nul = len(v) < TOL;
  return {
    genre: (p) => (!nul && pris(p) ? "deplace" : "fixe"),
    appliquer: (p) => (!nul && pris(p) ? add(p, v) : p),
  };
}

export interface BilanEtirement {
  readonly etires: number;
  readonly deplaces: number;
  readonly fixes: number;
  readonly objetsDeplaces: number;
  readonly objetsEtires: number;
  readonly murs: readonly { readonly id: Id; readonly avant: number; readonly apres: number }[];
  readonly baiesDeplacees: number;
  readonly baiesGardees: number;
  readonly pliees: number;
  readonly composantPartage: boolean;
  /** Groupes de murs reconstruits : ancienne occurrence → nouvelle (la sélection les suit). */
  readonly remplacees: Readonly<Record<Id, Id>>;
}

interface Compte {
  etires: number;
  deplaces: number;
  fixes: number;
  objetsDeplaces: number;
  objetsEtires: number;
  murs: { id: Id; avant: number; apres: number }[];
  baiesDeplacees: number;
  baiesGardees: number;
  pliees: number;
  composantPartage: boolean;
  remplacees: Record<Id, Id>;
}

/** Tous les points d'une occurrence (définition et imbriquées), dans le repère où `M` l'amène. */
function pointsOccurrence(m: Modele, occ: Id, M: Matrice4, vus = new Set<Id>()): Vec3[] {
  const o = trouver(m, occ);
  const def = o ? m.definitions[o.definition] : undefined;
  if (!o || !def || vus.has(def.id)) return [];
  const T = composer(M, o.transformation);
  const r = Object.values(def.contenu.sommets).map((s) => appliquer(T, s.position));
  const suite = new Set(vus).add(def.id);
  for (const x of Object.values(def.contenu.occurrences)) r.push(...pointsOccurrence(m, x.id, T, suite));
  return r;
}

function trouver(m: Modele, id: Id) {
  return m.racine.occurrences[id] ?? Object.values(m.definitions).map((d) => d.contenu.occurrences[id]).find((x) => x !== undefined);
}


/** Longueur de l'axe d'un mur (fermé : bouclé). */
function longueurPolyligne(axe: readonly Vec3[], ferme: boolean): number {
  let L = 0;
  const n = ferme ? axe.length : axe.length - 1;
  for (let i = 0; i < n; i++) L += dist(axe[i]!, axe[(i + 1) % axe.length]!);
  return L;
}

/** Point de l'axe à l'abscisse curviligne `s`. */
function pointAbscisse(axe: readonly Vec3[], ferme: boolean, s: number): Vec3 {
  const n = ferme ? axe.length : axe.length - 1;
  let cumul = 0;
  for (let i = 0; i < n; i++) {
    const a = axe[i]!;
    const b = axe[(i + 1) % axe.length]!;
    const L = dist(a, b);
    if (s <= cumul + L + 1e-12 || i === n - 1) return L < 1e-12 ? a : add(a, scale(sub(b, a), Math.min(1, Math.max(0, (s - cumul) / L))));
    cumul += L;
  }
  return axe[0]!;
}

/** Abscisse curviligne du point de l'axe le plus proche de `p` (dans le plan). */
function abscisse(axe: readonly Vec3[], ferme: boolean, p: Vec3): number {
  const n = ferme ? axe.length : axe.length - 1;
  let cumul = 0;
  let meilleure = { d: Infinity, s: 0 };
  for (let i = 0; i < n; i++) {
    const a = axe[i]!;
    const b = axe[(i + 1) % axe.length]!;
    const ab = v3(b.x - a.x, b.y - a.y, 0);
    const L2 = dot(ab, ab);
    const t = L2 < 1e-12 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / L2));
    const q = v3(a.x + ab.x * t, a.y + ab.y * t, 0);
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < meilleure.d) meilleure = { d, s: cumul + t * Math.sqrt(L2) };
    cumul += Math.sqrt(L2);
  }
  return meilleure.s;
}

/** Mur étiré par son axe ; `null` s'il n'a rien qui bouge. Lève `ErreurEtirer` pour un étirement vertical ou une baie. */
function etirerMur(m: Modele, w: Mur, r: RegleEtirement, c: Compte): Modele | null {
  const milieu = (p: Vec3, h: number) => v3(p.x, p.y, p.z + h);
  const bouge = (p: Vec3) => sub(r.appliquer(p), p);
  const axeMilieu = w.axe.map((p) => milieu(p, w.hauteur / 2));
  const depl = axeMilieu.map(bouge);
  const baies = w.baies ?? [];
  const centres = baies.map((b) => milieu(pointAbscisse(w.axe, w.ferme, b.distance + b.largeur / 2), b.allege + b.hauteur / 2));
  const deplBaies = centres.map(bouge);
  const tous = [...depl, ...deplBaies];
  if (tous.every((d) => len(d) < TOL)) return null;
  if (tous.some((d) => Math.abs(d.z) > TOL)) throw new ErreurEtirer(ERREUR_ETIRER_MUR_VERTICAL);
  const axe = w.axe.map((p, i) => v3(p.x + depl[i]!.x, p.y + depl[i]!.y, p.z));
  const nouvelles: BaieMur[] = baies.map((b, i) => {
    const d = deplBaies[i]!;
    if (len(d) < TOL) c.baiesGardees++;
    else c.baiesDeplacees++;
    // Une baie garde sa position dans le monde (ou suit son centre déplacé) : sa distance est relue sur le nouvel axe.
    const centre = add(centres[i]!, d);
    return { ...b, distance: abscisse(axe, w.ferme, centre) - b.largeur / 2 };
  });
  const avant = mursDuModele(m);
  const ecrit = modifierAnnotations(m, (a) => {
    a.murs[w.id] = { ...a.murs[w.id]!, axe, ...(baies.length ? { baies: nouvelles } : {}) };
  }).modele;
  const reconstruit = reconstruireMur(ecrit, w.id);
  if (!reconstruit) throw new ErreurEtirer(ERREUR_ETIRER_BAIE);
  c.murs.push({ id: w.id, avant: longueurPolyligne(w.axe, w.ferme), apres: longueurPolyligne(axe, w.ferme) });
  const nouvelle = reconstruit.annotations?.murs?.[w.id]?.occurrence;
  if (nouvelle && nouvelle !== w.occurrence) c.remplacees[w.occurrence] = nouvelle;
  return regenererVoisins(reconstruit, avant, w.id).modele;
}

/**
 * Applique la règle à la sélection du contexte d'édition `dans`, en un pas. Lève `ErreurEtirer` (refus motivé) ou une
 * erreur du socle (face qui se recouperait) ; le modèle n'est alors pas modifié.
 */
export function etirer(m0: Modele, selection: readonly Id[], r: RegleEtirement, o: { readonly dans?: Id } = {}): Resultat & { extra: BilanEtirement } {
  const c: Compte = { etires: 0, deplaces: 0, fixes: 0, objetsDeplaces: 0, objetsEtires: 0, murs: [], baiesDeplacees: 0, baiesGardees: 0, pliees: 0, composantPartage: false, remplacees: {} };
  const ctx = contexte(m0, o.dans);
  const compter = (p: Vec3) => {
    c[r.genre(p) === "fixe" ? "fixes" : r.genre(p) === "etire" ? "etires" : "deplaces"]++;
  };
  let m = m0;
  const crees: Id[] = [];
  const modifies: Id[] = [];
  // Définitions déjà étirées, avec les nouvelles positions (repère de la définition) de leurs sommets.
  const definitionsEtirees = new Map<Id, Map<Id, Vec3>>();
  const occurrencesParDefinition = (def: Id) =>
    [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)].flatMap((x) => Object.values(x.occurrences)).filter((x) => x.definition === def).length;

  const traiterOccurrence = (occ: Id, M: Matrice4, parent: Id | undefined) => {
    const o2 = trouver(m, occ);
    if (!o2) return;
    // Mur intact posé dans le modèle : son axe s'étire et il se régénère.
    if (parent === undefined) {
      const w = murDeOccurrence(m, occ);
      const verrou = w && texteMurVerrouille(m, w.id);
      if (verrou && pointsOccurrence(m, occ, IDENTITE).some((p) => dist(r.appliquer(p), p) >= TOL)) throw new ErreurEtirer(verrou);
      if (w && murIntact(m, w)) {
        const pts = pointsOccurrence(m, occ, IDENTITE);
        const depl = pts.map((p) => sub(r.appliquer(p), p));
        if (depl.every((d) => len(d) < TOL)) {
          c.fixes += pts.length;
          return;
        }
        // Un mur qui glisse tout entier est déplacé comme un objet (l'interface le fait suivre) ; sinon son axe s'étire.
        if (!depl.every((d) => dist(d, depl[0]!) < 1e-9)) {
          pts.forEach(compter);
          const apres = etirerMur(m, w, r, c);
          if (apres) {
            m = apres;
            c.objetsEtires++;
          }
          return;
        }
      }
    }
    const pts = pointsOccurrence(m, occ, M);
    const depl = pts.map((p) => sub(r.appliquer(p), p));
    if (pts.length === 0 || depl.every((d) => len(d) < TOL)) {
      c.fixes += pts.length;
      return;
    }
    const d0 = depl[0]!;
    if (depl.every((d) => dist(d, d0) < 1e-9)) {
      // Tout glisse du même vecteur : l'objet est déplacé, sa définition ne change pas.
      c.deplaces += pts.length;
      c.objetsDeplaces++;
      // Vecteur exprimé dans le repère du contexte parent (partie linéaire du passage parent → contexte d'édition).
      const Minv = inverserMatrice(M) ?? IDENTITE;
      const v = sub(appliquer(Minv, d0), appliquer(Minv, v3(0, 0, 0)));
      m = transformer(m, [occ], translation(v), parent !== undefined ? { dans: parent } : {}).modele;
      modifies.push(occ);
      return;
    }
    // Étiré dans sa définition : sommets propres, puis occurrences imbriquées.
    const T = composer(M, o2.transformation);
    const Tinv = inverserMatrice(T);
    if (!Tinv) throw new ErreurEtirer(ERREUR_ETIRER_COMPOSANT);
    // Positions d'origine de la définition (avant tout étirement de ce pas).
    const def = m0.definitions[o2.definition] ?? m.definitions[o2.definition]!;
    const positions = new Map<Id, Vec3>();
    const toutes = new Map<Id, Vec3>();
    for (const s of Object.values(def.contenu.sommets)) {
      const p = appliquer(T, s.position);
      const q = r.appliquer(p);
      const local = dist(p, q) > TOL ? appliquer(Tinv, q) : s.position;
      toutes.set(s.id, local);
      if (dist(p, q) > TOL) positions.set(s.id, local);
    }
    // Un composant pris une seconde fois : accepté s'il se déforme de la même façon, sinon refusé (une seule définition).
    const deja = definitionsEtirees.get(o2.definition);
    if (deja) {
      for (const [id, q] of toutes) if (dist(q, deja.get(id) ?? q) > 1e-7) throw new ErreurEtirer(ERREUR_ETIRER_COMPOSANT);
      return;
    }
    definitionsEtirees.set(o2.definition, toutes);
    if (occurrencesParDefinition(o2.definition) > 1) c.composantPartage = true;
    c.objetsEtires++;
    for (const s of Object.values(def.contenu.sommets)) compter(appliquer(T, s.position));
    if (positions.size) {
      const res = deplacerSommets(m, positions, { dans: occ });
      m = res.modele;
      c.pliees += res.extra.pliees;
      crees.push(...res.rapport.crees);
    }
    for (const x of Object.values(m.definitions[o2.definition]!.contenu.occurrences)) traiterOccurrence(x.id, T, occ);
  };

  // Le repère du contexte d'édition est celui des règles : la matrice de départ est l'identité.
  const libres = sommetsDeLaSelection(m, selection, o);
  const occurrences = selection.filter((id) => ctx.occurrences[id] !== undefined);
  if (libres.length === 0 && occurrences.length === 0) throw new ErreurEtirer(ERREUR_ETIRER_RIEN);
  if (libres.length) {
    const positions = new Map<Id, Vec3>();
    for (const s of libres) {
      const p = ctx.sommets[s]!.position;
      compter(p);
      const q = r.appliquer(p);
      if (dist(p, q) > TOL) positions.set(s, q);
    }
    if (positions.size) {
      const res = deplacerSommets(m, positions, o);
      m = res.modele;
      c.pliees += res.extra.pliees;
      crees.push(...res.rapport.crees);
    }
  }
  for (const occ of occurrences) traiterOccurrence(occ, IDENTITE, o.dans);
  const rapport: Rapport = { crees, supprimes: [], modifies };
  return { modele: m, rapport, extra: c };
}

/** Boîte englobante (contexte d'édition) des points de la sélection : géométrie libre et objets, imbriqués compris. */
export function boiteSelection(m: Modele, selection: readonly Id[], o: { readonly dans?: Id } = {}): { readonly min: Vec3; readonly max: Vec3 } | null {
  const ctx = contexte(m, o.dans);
  const pts: Vec3[] = sommetsDeLaSelection(m, selection, o).map((s) => ctx.sommets[s]!.position);
  for (const id of selection) if (ctx.occurrences[id]) pts.push(...pointsOccurrence(m, id, IDENTITE));
  if (!pts.length) return null;
  const min = pts.reduce((a, p) => v3(Math.min(a.x, p.x), Math.min(a.y, p.y), Math.min(a.z, p.z)));
  const max = pts.reduce((a, p) => v3(Math.max(a.x, p.x), Math.max(a.y, p.y), Math.max(a.z, p.z)));
  return { min, max };
}

export type AxeCible = "x" | "y" | "z";
export const AXES_CIBLE: readonly AxeCible[] = ["x", "y", "z"];

/** Facteurs et dimensions du calage de la boîte de la sélection sur la boîte des deux coins cibles (axe par axe). */
export function calageCible(
  boite: { readonly min: Vec3; readonly max: Vec3 },
  c1: Vec3,
  c2: Vec3,
  verrous: ReadonlySet<AxeCible> = new Set(),
): { readonly facteurs: Readonly<Record<AxeCible, number>>; readonly avant: Readonly<Record<AxeCible, number>>; readonly apres: Readonly<Record<AxeCible, number>>; readonly matrice: Matrice4 } {
  if (dist(c1, c2) < 1e-6) throw new ErreurEtirer(ERREUR_ETIRER_CIBLE);
  const facteurs = {} as Record<AxeCible, number>;
  const avant = {} as Record<AxeCible, number>;
  const apres = {} as Record<AxeCible, number>;
  const origine = {} as Record<AxeCible, number>;
  const arrivee = {} as Record<AxeCible, number>;
  for (const a of AXES_CIBLE) {
    const d0 = boite.max[a] - boite.min[a];
    const lo = Math.min(c1[a], c2[a]);
    const d1 = Math.abs(c1[a] - c2[a]);
    avant[a] = d0;
    // Axe verrouillé, coins au même niveau ou boîte plate sur cet axe : la dimension est gardée, l'objet ne bouge pas.
    const garde = verrous.has(a) || d1 < 1e-6 || d0 < 1e-9;
    facteurs[a] = garde ? 1 : d1 / d0;
    apres[a] = garde ? d0 : d1;
    origine[a] = boite.min[a];
    arrivee[a] = garde ? boite.min[a] : lo;
  }
  // p' = arrivee + f·(p − origine), axe par axe.
  const matrice: Matrice4 = [
    facteurs.x, 0, 0, arrivee.x - facteurs.x * origine.x,
    0, facteurs.y, 0, arrivee.y - facteurs.y * origine.y,
    0, 0, facteurs.z, arrivee.z - facteurs.z * origine.z,
    0, 0, 0, 1,
  ];
  return { facteurs, avant, apres, matrice };
}

/** Cale la sélection sur la cible (un pas). */
export function calerSurCible(m: Modele, selection: readonly Id[], matrice: Matrice4, o: { readonly dans?: Id } = {}): Resultat {
  const ctx = contexte(m, o.dans);
  const ids = [...new Set([...selection.filter((id) => ctx.occurrences[id] !== undefined || ctx.faces[id] !== undefined || ctx.aretes[id] !== undefined)])];
  if (!ids.length) throw new ErreurEtirer(ERREUR_ETIRER_RIEN);
  return transformer(m, ids, matrice, o);
}
