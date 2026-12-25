/**
 * Visibilité des étiquettes liées à un composant (demande du maître d'ouvrage, 22 décembre 2026) : une étiquette ne
 * s'affiche que si son composant est affiché et visible depuis la caméra. Calculs purs, sans React, DOM ni three.js :
 * - `creerOccultation` : les triangles opaques dessinés, rangés dans un arbre de boîtes ; répond si un point est caché ;
 * - `rangerEtiquettes` : étiquettes visibles qui se chevauchent à l'écran → texte entier, texte court, ou rien ;
 * - `creerIndexAffiche` : l'entité cotée ou commentée est-elle affichée (ni masquée, ni hors de l'étage ou de l'isolement).
 */
import type { Contexte, Id, Modele } from "./geometrie-libre.js";
import type { GeometrieVisible } from "./inference.js";
import type { Vec3 } from "./vecteur.js";

export interface Occultation {
  readonly triangles: number;
  /**
   * Le segment `depuis` → `vers` rencontre-t-il un triangle ? Une rencontre refusée par `garde` (partie coupée, revêtement
   * posé sur le composant) ne cache pas ; ni une rencontre à moins de 1 mm du point visé.
   */
  masque(depuis: Vec3, vers: Vec3, garde?: (rencontre: Vec3) => boolean): boolean;
}

/**
 * Une matière translucide cache l'étiquette quand elle couvre au moins la moitié de ce qui est derrière (tôle perforée) ;
 * un vitrage, plus clair, la laisse voir.
 */
export const OPACITE_QUI_CACHE = 0.5;
export const matiereCache = (opacite: number): boolean => opacite >= OPACITE_QUI_CACHE;

const TRIANGLES_PAR_FEUILLE = 8;
/** Tolérance barycentrique : un rayon passant exactement sur l'arête commune de deux triangles touche la face. */
const EPS_BORD = 1e-7;
const EPS_ARRIVEE = 1e-3;

/** Lots de triangles non indexés (neuf nombres par triangle : x, y, z des trois sommets). */
export function creerOccultation(lots: readonly ArrayLike<number>[]): Occultation {
  const n = lots.reduce((s, l) => s + Math.floor(l.length / 9), 0);
  const pos = new Float64Array(n * 9);
  let rang = 0;
  for (const l of lots) for (let i = 0, fin = Math.floor(l.length / 9) * 9; i < fin; i++) pos[rang++] = l[i]!;
  const ordre = new Uint32Array(n);
  const centres = new Float64Array(n * 3);
  for (let t = 0; t < n; t++) {
    ordre[t] = t;
    for (let k = 0; k < 3; k++) centres[t * 3 + k] = (pos[t * 9 + k]! + pos[t * 9 + 3 + k]! + pos[t * 9 + 6 + k]!) / 3;
  }
  // Nœud : boîte (six nombres), puis soit une feuille (début, nombre), soit l'indice du second enfant (le premier suit).
  const boites: number[] = [];
  const debut: number[] = [];
  const nombre: number[] = [];
  const construire = (a: number, b: number): number => {
    const noeud = debut.length;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    const cMin = [Infinity, Infinity, Infinity];
    const cMax = [-Infinity, -Infinity, -Infinity];
    for (let i = a; i < b; i++) {
      const t = ordre[i]!;
      for (let k = 0; k < 3; k++) {
        for (let s = 0; s < 9; s += 3) {
          const v = pos[t * 9 + s + k]!;
          if (v < min[k]!) min[k] = v;
          if (v > max[k]!) max[k] = v;
        }
        const c = centres[t * 3 + k]!;
        if (c < cMin[k]!) cMin[k] = c;
        if (c > cMax[k]!) cMax[k] = c;
      }
    }
    boites.push(...min, ...max);
    debut.push(a);
    nombre.push(b - a);
    if (b - a <= TRIANGLES_PAR_FEUILLE) return noeud;
    let axe = 0;
    for (let k = 1; k < 3; k++) if (cMax[k]! - cMin[k]! > cMax[axe]! - cMin[axe]!) axe = k;
    const milieu = (cMin[axe]! + cMax[axe]!) / 2;
    let m = a;
    for (let i = a; i < b; i++)
      if (centres[ordre[i]! * 3 + axe]! < milieu) {
        const x = ordre[i]!;
        ordre[i] = ordre[m]!;
        ordre[m++] = x;
      }
    // Centres confondus : coupe au milieu de la liste.
    if (m === a || m === b) m = (a + b) >> 1;
    construire(a, m);
    debut[noeud] = construire(m, b);
    nombre[noeud] = 0;
    return noeud;
  };
  if (n > 0) construire(0, n);

  return {
    triangles: n,
    masque(depuis, vers, garde) {
      if (n === 0) return false;
      const o = [depuis.x, depuis.y, depuis.z];
      const d = [vers.x - depuis.x, vers.y - depuis.y, vers.z - depuis.z];
      const longueur = Math.hypot(d[0]!, d[1]!, d[2]!);
      if (!(longueur > EPS_ARRIVEE)) return false;
      const tMax = 1 - EPS_ARRIVEE / longueur;
      const pile = [0];
      while (pile.length) {
        const q = pile.pop()!;
        let t0 = 0;
        let t1 = tMax;
        for (let k = 0; k < 3 && t0 <= t1; k++) {
          const bas = boites[q * 6 + k]! - 1e-6;
          const haut = boites[q * 6 + 3 + k]! + 1e-6;
          if (d[k] === 0) {
            if (o[k]! < bas || o[k]! > haut) t1 = -1;
            continue;
          }
          const a = (bas - o[k]!) / d[k]!;
          const b = (haut - o[k]!) / d[k]!;
          t0 = Math.max(t0, Math.min(a, b));
          t1 = Math.min(t1, Math.max(a, b));
        }
        if (t0 > t1) continue;
        if (nombre[q] === 0) {
          pile.push(debut[q]!, q + 1);
          continue;
        }
        for (let i = debut[q]!, fin = i + nombre[q]!; i < fin; i++) {
          const t = rencontre(pos, ordre[i]! * 9, o, d);
          if (t === null || t <= 0 || t >= tMax) continue;
          if (!garde || garde({ x: o[0]! + d[0]! * t, y: o[1]! + d[1]! * t, z: o[2]! + d[2]! * t })) return true;
        }
      }
      return false;
    },
  };
}

/** Möller–Trumbore, sans tri des faces (recto et verso cachent) ; paramètre le long du segment, ou `null`. */
function rencontre(p: Float64Array, i: number, o: readonly number[], d: readonly number[]): number | null {
  const ax = p[i]!, ay = p[i + 1]!, az = p[i + 2]!;
  const ux = p[i + 3]! - ax, uy = p[i + 4]! - ay, uz = p[i + 5]! - az;
  const vx = p[i + 6]! - ax, vy = p[i + 7]! - ay, vz = p[i + 8]! - az;
  const dx = d[0]!, dy = d[1]!, dz = d[2]!;
  const hx = dy * vz - dz * vy, hy = dz * vx - dx * vz, hz = dx * vy - dy * vx;
  const det = ux * hx + uy * hy + uz * hz;
  if (Math.abs(det) < 1e-14) return null;
  const sx = o[0]! - ax, sy = o[1]! - ay, sz = o[2]! - az;
  const u = (sx * hx + sy * hy + sz * hz) / det;
  if (u < -EPS_BORD || u > 1 + EPS_BORD) return null;
  const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux;
  const v = (dx * qx + dy * qy + dz * qz) / det;
  if (v < -EPS_BORD || u + v > 1 + EPS_BORD) return null;
  return (vx * qx + vy * qy + vz * qz) / det;
}

export interface EtiquetteARanger {
  /** Centre à l'écran (px). */
  readonly x: number;
  readonly y: number;
  /** Plus grande d'abord ; à égalité, l'ordre de la liste. Indépendante de la caméra : rien ne clignote en tournant. */
  readonly priorite: number;
  readonly entier: { readonly l: number; readonly h: number };
  readonly court: { readonly l: number; readonly h: number };
}
export interface RectangleEcran {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}
export const seTouchent = (a: RectangleEcran, b: RectangleEcran): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
export type FormeEtiquette = "entier" | "court" | "aucune";

/**
 * Chevauchements : chaque étiquette, par priorité, prend sa place en entier ; sinon en texte court ; sinon elle s'efface
 * jusqu'à ce qu'un rapprochement lui rende de la place. `obstacles` : textes et boutons de l'écran, jamais recouverts.
 */
export function rangerEtiquettes(liste: readonly EtiquetteARanger[], obstacles: readonly RectangleEcran[] = []): FormeEtiquette[] {
  const formes: FormeEtiquette[] = liste.map(() => "aucune");
  const prises: RectangleEcran[] = [...obstacles];
  const poser = (e: EtiquetteARanger, t: { l: number; h: number }): boolean => {
    const r = { x0: e.x - t.l / 2, y0: e.y - t.h / 2, x1: e.x + t.l / 2, y1: e.y + t.h / 2 };
    if (prises.some((p) => seTouchent(p, r))) return false;
    prises.push(r);
    return true;
  };
  for (const i of liste.map((_, k) => k).sort((a, b) => (liste[a]!.priorite === liste[b]!.priorite ? a - b : liste[b]!.priorite - liste[a]!.priorite))) {
    const e = liste[i]!;
    formes[i] = poser(e, e.entier) ? "entier" : poser(e, e.court) ? "court" : "aucune";
  }
  return formes;
}

export interface IndexAffiche {
  /** Le sommet porte-t-il une arête ou une face affichée ? Sommet disparu ou isolé : oui (rien ne le masque). */
  sommet(chemin: readonly Id[] | undefined, id: Id): boolean;
  /** La face, l'arête ou l'objet est-il affiché ? Entité disparue : oui (l'annotation orpheline doit rester lisible). */
  entite(chemin: readonly Id[] | undefined, id: Id): boolean;
}

/** Une cote reste tant qu'un de ses sommets cotés est affiché ; une cote sans sommet lié n'a pas de composant à suivre. */
export function coteAffichee(index: IndexAffiche, chemin: readonly Id[] | undefined, sommets: readonly Id[]): boolean {
  return sommets.length === 0 || sommets.some((s) => index.sommet(chemin, s));
}

/** Arêtes et faces portant chaque sommet d'un contexte. */
function porteursParSommet(c: Contexte): Map<Id, Id[]> {
  const table = new Map<Id, Id[]>();
  const ajouter = (sommet: Id, porteur: Id): void => {
    const liste = table.get(sommet);
    if (liste) liste.push(porteur);
    else table.set(sommet, [porteur]);
  };
  for (const a of Object.values(c.aretes)) {
    ajouter(a.a, a.id);
    ajouter(a.b, a.id);
  }
  for (const f of Object.values(c.faces)) for (const contour of [f.exterieur, ...f.trous]) for (const s of contour) ajouter(s, f.id);
  return table;
}

/**
 * `g` : géométrie visible calculée avec `avecCheminsOccurrences`. À garder tant que le modèle et l'affichage ne changent
 * pas : la table des porteurs d'un contexte n'est construite qu'une fois, à la première question.
 */
export function creerIndexAffiche(m: Modele, g: GeometrieVisible): IndexAffiche {
  const cle = (chemin: readonly Id[] | undefined, id: Id): string => [...(chemin ?? []), id].join("/");
  const entites = new Set<string>();
  const objets = new Set<Id>();
  for (const e of [...g.faces, ...g.aretes]) {
    entites.add(cle(e.cheminOccurrence, e.id));
    for (const o of e.cheminOccurrence ?? []) objets.add(o);
  }
  for (const f of g.couvertes ?? []) entites.add(f);
  const porteurs = new Map<Contexte, Map<Id, Id[]>>();
  const porteursDe = (c: Contexte): Map<Id, Id[]> => {
    let table = porteurs.get(c);
    if (!table) porteurs.set(c, (table = porteursParSommet(c)));
    return table;
  };
  const contexteDe = (chemin: readonly Id[] | undefined) => {
    let c: Contexte | undefined = m.racine;
    for (const id of chemin ?? []) {
      const definition: Id | undefined = c?.occurrences[id]?.definition;
      c = definition === undefined ? undefined : m.definitions[definition]?.contenu;
    }
    return c;
  };
  const objetsDuModele = new Set<Id>([m.racine, ...Object.values(m.definitions).map((d) => d.contenu)].flatMap((c) => Object.keys(c.occurrences)));
  return {
    sommet(chemin, id) {
      const c = contexteDe(chemin);
      if (!c?.sommets[id]) return true;
      const liste = porteursDe(c).get(id);
      return !liste || liste.some((x) => entites.has(cle(chemin, x)));
    },
    entite(chemin, id) {
      if (objetsDuModele.has(id)) return objets.has(id);
      const c = contexteDe(chemin);
      return !(c?.faces[id] || c?.aretes[id]) || entites.has(cle(chemin, id));
    },
  };
}
