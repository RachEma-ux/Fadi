/**
 * Contrôle de la maquette bâtiment de la Planche (cas 4 du catalogue des extensions, suite du lot C1, point 1 :
 * D4-F5-039 ; maquettes `cas-4/maquettes/c1-suite-1a-controle-batiment.png` et `c1-suite-1b-parcours.png`). Pur : ni
 * React, ni DOM.
 *
 * Relevé, sans rien modifier, de cinq rubriques :
 * - murs non raccordés : jonction non résolue (nœud, couches incompatibles), ou extrémité libre d'un mur ouvert à moins
 *   de la tolérance `raccord` de l'axe d'un autre mur de même altitude, sans jonction ;
 * - baies sans mur hôte : baie que son mur ne porte plus (mur modifié à la main, baie hors de l'axe, trop haute ou
 *   chevauchant une autre baie) ;
 * - dalles sans niveau, objets hors niveau (groupe ou composant de la racine), escaliers hors niveau (départ ou arrivée
 *   à plus de la tolérance `escalier` du niveau fini de leurs niveaux, ou niveau fini non évalué) : seulement quand la
 *   Planche a au moins un niveau, sans quoi aucun rattachement n'est attendu.
 *
 * - cotes à réparer (suite C1, point 3, point 17c) : cote associée dont un sommet a disparu (mur scindé, joint, déplacé ou
 *   reconstruit) ; elle reste dessinée à sa dernière position connue, jamais déplacée en silence.
 *
 * Rien n'est corrigé : chaque point se compte, se parcourt et se sélectionne. Les tolérances sont des réglages de dessin
 * gardés avec la Planche (`reglages.controle`), jamais une règle.
 */
import type { BaieMur, Mur } from "./annotations.js";
import { controlerBaie, type ErreurBaie } from "./baies.js";
import { controlerCotes, pointsCote } from "./cotes.js";
import { reglagesControle, type ReglagesControle } from "./controle-l3.js";
import { dallesDuModele } from "./dalles.js";
import { escaliersDuModele, niveauFini } from "./escaliers.js";
import { type Id, type Modele, boiteOccurrence } from "./geometrie-libre.js";
import { geometrieMurIntacte, jonctionsNonResolues, mursDuModele, segmentDeBaie } from "./murs.js";
import { modeleCompte } from "./variantes-vue.js";
import type { Vec3 } from "./vecteur.js";

/** Rubriques du contrôle bâtiment, dans l'ordre du panneau. */
export const RUBRIQUES_BATIMENT = ["mursNonRaccordes", "baiesSansHote", "dallesSansNiveau", "objetsHorsNiveau", "escaliersHorsNiveau", "cotesAReparer"] as const;
export type RubriqueBatiment = (typeof RUBRIQUES_BATIMENT)[number];

/** Motif d'un point : il dit pourquoi le point est relevé (traduit par l'interface). */
export type MotifBatiment =
  | "noeud"
  | "couches"
  | "ecart"
  | "mur-modifie"
  | Exclude<ErreurBaie, "mur-absent" | "mur-verrouille" | "baie-absente" | "percement">
  | "sans-niveau"
  | "niveau-absent"
  | "non-evaluee"
  | "depart"
  | "arrivee"
  | "orpheline";

/** Gravité affichée : ce qui casse la maquette (raccord, baie) ou un rattachement manquant (niveau). */
export type GraviteBatiment = "maquette" | "niveau";
export const graviteBatiment = (r: RubriqueBatiment): GraviteBatiment => (r === "mursNonRaccordes" || r === "baiesSansHote" || r === "cotesAReparer" ? "maquette" : "niveau");

export interface PointBatiment {
  readonly rubrique: RubriqueBatiment;
  readonly motif: MotifBatiment;
  /** Objets de la racine à sélectionner (groupes des murs, dalles, escaliers, objets). */
  readonly ids: readonly Id[];
  /** Lieu de la marque sur le dessin et du cadrage. */
  readonly position: Vec3;
  /** Écart mesuré (m) quand le motif en a un, sinon 0. */
  readonly valeur: number;
  /** Mur en cause (raccord, baie), baie en cause (repère), cote à réparer. */
  readonly mur?: Id;
  readonly baie?: Id;
  readonly cote?: Id;
}

type P2 = { readonly x: number; readonly y: number };

/** Segments de l'axe d'un mur (fermé : le dernier rejoint le premier). */
function segments(w: Pick<Mur, "axe" | "ferme">): [P2, P2][] {
  const s: [P2, P2][] = [];
  for (let i = 0; i + 1 < w.axe.length; i++) s.push([w.axe[i]!, w.axe[i + 1]!]);
  if (w.ferme && w.axe.length > 2) s.push([w.axe[w.axe.length - 1]!, w.axe[0]!]);
  return s;
}

/** Distance en plan d'un point à un segment. */
function distanceSegment(p: P2, a: P2, b: P2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

const distanceAxe = (p: P2, w: Pick<Mur, "axe" | "ferme">): number => Math.min(...segments(w).map(([a, b]) => distanceSegment(p, a, b)));
const memeAltitude = (a: Pick<Mur, "axe">, b: Pick<Mur, "axe">): boolean => Math.abs((a.axe[0]?.z ?? 0) - (b.axe[0]?.z ?? 0)) <= 1e-4;
/** Une extrémité posée sur l'axe d'un autre mur (ou sur son extrémité) est jointe par le raccord des murs. */
const JOINT = 1e-4;
const arrondi = (v: number): number => Math.round(v * 1e6) / 1e6;

function centreBoite(m: Modele, occurrence: Id): Vec3 | null {
  const b = boiteOccurrence(m, occurrence);
  return b ? { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: b.min.z } : null;
}

/** La Planche a-t-elle des objets du bâtiment (mur, dalle, escalier ou niveau) ? Sinon la section est masquée. */
export function batimentPresent(m: Modele): boolean {
  const a = m.annotations;
  return Object.keys(a?.niveaux ?? {}).length > 0 || mursDuModele(m).length > 0 || dallesDuModele(m).length > 0 || escaliersDuModele(m).length > 0;
}

function mursNonRaccordes(m: Modele, r: ReglagesControle): PointBatiment[] {
  const murs = mursDuModele(m);
  const points: PointBatiment[] = [];
  for (const j of jonctionsNonResolues(m)) {
    const w = m.annotations?.murs?.[j.mur];
    points.push({ rubrique: "mursNonRaccordes", motif: j.lieu.jonction === "noeud" ? "noeud" : "couches", ids: w ? [w.occurrence] : [], position: { x: j.lieu.x, y: j.lieu.y, z: j.z }, valeur: 0, mur: j.mur });
  }
  for (const w of murs) {
    if (w.ferme) continue;
    for (const p of [w.axe[0]!, w.axe[w.axe.length - 1]!]) {
      let proche: { mur: Mur; d: number } | null = null;
      let jointe = false;
      for (const x of murs) {
        if (x.id === w.id || !memeAltitude(w, x)) continue;
        const d = distanceAxe(p, x);
        if (d <= JOINT) {
          jointe = true;
          break;
        }
        if (d <= r.raccord + 1e-9 && (!proche || d < proche.d)) proche = { mur: x, d };
      }
      // Une extrémité qui touche l'axe du même mur (tracé replié) n'est pas une extrémité libre.
      if (jointe || !proche) continue;
      points.push({ rubrique: "mursNonRaccordes", motif: "ecart", ids: [w.occurrence, proche.mur.occurrence], position: p, valeur: arrondi(proche.d), mur: w.id });
    }
  }
  return points;
}

function baiesSansHote(m: Modele): PointBatiment[] {
  const points: PointBatiment[] = [];
  for (const w of mursDuModele(m)) {
    const intact = geometrieMurIntacte(m, w);
    for (const b of w.baies ?? []) {
      const erreur = intact ? controlerBaie(m, w, b, b.id) : null;
      if (intact && erreur === null) continue;
      const motif: MotifBatiment = !intact ? "mur-modifie" : erreur === "mur-absent" || erreur === "mur-verrouille" || erreur === "baie-absente" || erreur === "percement" ? "distance" : erreur!;
      points.push({ rubrique: "baiesSansHote", motif, ids: [w.occurrence], position: positionBaie(w, b), valeur: 0, mur: w.id, baie: b.id });
    }
  }
  return points;
}

function positionBaie(w: Mur, b: BaieMur): Vec3 {
  const z = w.axe[0]?.z ?? 0;
  const s = segmentDeBaie(w, b.distance, b.largeur);
  if (s) {
    const milieu = (s.s0 + s.s1) / 2;
    return { x: s.a.x + s.u.x * milieu, y: s.a.y + s.u.y * milieu, z };
  }
  const fin = w.axe[w.axe.length - 1]!;
  return { x: fin.x, y: fin.y, z };
}

function horsNiveau(m: Modele, r: ReglagesControle): PointBatiment[] {
  const niveaux = m.annotations?.niveaux ?? {};
  if (Object.keys(niveaux).length === 0) return [];
  const rattache = (occ: Id): boolean => {
    const n = m.racine.occurrences[occ]?.niveau;
    return n !== undefined && niveaux[n] !== undefined;
  };
  const points: PointBatiment[] = [];
  const dalles = dallesDuModele(m);
  const escaliers = escaliersDuModele(m);
  for (const d of dalles) {
    if (rattache(d.occurrence)) continue;
    const c = d.contour.reduce((s, p) => ({ x: s.x + p.x / d.contour.length, y: s.y + p.y / d.contour.length }), { x: 0, y: 0 });
    points.push({ rubrique: "dallesSansNiveau", motif: "sans-niveau", ids: [d.occurrence], position: centreBoite(m, d.occurrence) ?? { ...c, z: d.contour[0]?.z ?? 0 }, valeur: 0 });
  }
  const exclus = new Set<Id>([...dalles.map((d) => d.occurrence), ...escaliers.map((e) => e.occurrence)]);
  for (const o of Object.values(m.racine.occurrences)) {
    if (exclus.has(o.id) || rattache(o.id)) continue;
    const p = centreBoite(m, o.id);
    if (p) points.push({ rubrique: "objetsHorsNiveau", motif: "sans-niveau", ids: [o.id], position: p, valeur: 0 });
  }
  for (const e of escaliers) {
    const nd = niveaux[e.depart];
    const na = niveaux[e.arrivee];
    const boite = boiteOccurrence(m, e.occurrence);
    const position = boite ? { x: (boite.min.x + boite.max.x) / 2, y: (boite.min.y + boite.max.y) / 2, z: boite.min.z } : e.a;
    const point = (motif: MotifBatiment, valeur = 0): PointBatiment => ({ rubrique: "escaliersHorsNiveau", motif, ids: [e.occurrence], position, valeur: arrondi(valeur) });
    if (!nd || !na) {
      points.push(point("niveau-absent"));
      continue;
    }
    const fd = niveauFini(nd);
    const fa = niveauFini(na);
    if (fd === null || fa === null || !boite) {
      points.push(point("non-evaluee"));
      continue;
    }
    // La volée part du niveau fini de départ et s'arrête au dernier giron, une contremarche sous l'arrivée (profilVolee) :
    // hauteur totale = (haut − bas) × n / (n − 1).
    const n = e.contremarches;
    const bas = boite.min.z;
    const haut = bas + ((boite.max.z - bas) * n) / (n - 1);
    const ecartDepart = Math.abs(bas - fd);
    const ecartArrivee = Math.abs(haut - fa);
    if (ecartDepart > r.escalier + 1e-9) points.push(point("depart", ecartDepart));
    else if (ecartArrivee > r.escalier + 1e-9) points.push(point("arrivee", ecartArrivee));
  }
  return points;
}

/** Cotes orphelines : un sommet coté a disparu ; la marque est au milieu de la dernière position connue. */
function cotesAReparer(m: Modele): PointBatiment[] {
  return controlerCotes(m).orphelines.flatMap((id) => {
    const c = m.annotations?.cotes?.[id];
    if (!c) return [];
    const { a, b } = pointsCote(m, c);
    return [{ rubrique: "cotesAReparer" as const, motif: "orpheline" as const, ids: [id], position: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, valeur: 0, cote: id }];
  });
}

/** Relevé du bâtiment (base et variante active), dans l'ordre des rubriques ; vide si la Planche n'a aucun objet du bâtiment. Rien n'est modifié. */
export function releverBatiment(m: Modele, r: ReglagesControle = reglagesControle(m)): PointBatiment[] {
  m = modeleCompte(m);
  if (!batimentPresent(m)) return [];
  const tous = [...mursNonRaccordes(m, r), ...baiesSansHote(m), ...horsNiveau(m, r), ...cotesAReparer(m)];
  return RUBRIQUES_BATIMENT.flatMap((rub) => tous.filter((p) => p.rubrique === rub));
}

export function compterBatiment(points: readonly PointBatiment[]): Readonly<Record<RubriqueBatiment, number>> {
  const c = Object.fromEntries(RUBRIQUES_BATIMENT.map((r) => [r, 0])) as Record<RubriqueBatiment, number>;
  for (const p of points) c[p.rubrique]++;
  return c;
}

/** Objets à sélectionner pour une rubrique (sans doublon). */
export function idsDeRubrique(points: readonly PointBatiment[], r: RubriqueBatiment): Id[] {
  return [...new Set(points.filter((p) => p.rubrique === r).flatMap((p) => p.ids))];
}
