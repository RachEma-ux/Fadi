/**
 * Cas 4 du catalogue, lot C1, suite point 3 (D4-F5-073) : scinder un mur en deux, joindre deux murs. Logique pure,
 * indépendante de React et du DOM ; un seul pas d'historique à l'appelant (une seule opération rendue).
 *
 * - Scinder : le mur est coupé à une distance du début de son axe ; les deux moitiés gardent épaisseur, couches, type,
 *   hauteur, côté de référence, niveau, repère et attributs (le nom reste à la première moitié) ; chaque baie va à la
 *   moitié qui la contient, à sa place exacte ; une coupe dans une baie est refusée (point 17a) ; raccords recalculés.
 * - Joindre : deux murs alignés de mêmes paramètres deviennent un seul mur ; sinon l'extrémité du premier la plus
 *   proche est prolongée ou raccourcie jusqu'à l'axe du second (L ou T) ; deux murs parallèles non alignés : refusé.
 * - Cotes : celles qui perdent leurs sommets sont rendues (orphelines nouvelles) et listées « à réparer » dans Contrôle
 *   et nettoyage (point 17c) ; jamais déplacées en silence.
 */
import type { BaieMur, Mur } from "./annotations.js";
import { controlerCotes } from "./cotes.js";
import { type Definition, type Id, type Modele, type Occurrence, effacerEntites, modifierAnnotations, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { longueurAxe, murIntact, mursDuModele, reconstruireMur, refusMurVerrouille, regenererVoisins, reprendreAttributs, sansToitureDisparue, signatureGroupe, verrouMur } from "./murs.js";
import type { Vec3 } from "./vecteur.js";

/** Distance la plus courte entre la coupe et un bout du mur (m) : une moitié plus courte n'est pas un mur. */
export const MARGE_SCINDER = 0.01;

export type ErreurScinder = "absent" | "mur-verrouille" | "modifie" | "ferme" | "distance" | "baie" | "reconstruction";
export type ErreurJoindre = "absent" | "mur-verrouille" | "meme" | "modifie" | "ferme" | "altitude" | "paralleles" | "differents" | "chevauchement" | "hors-axe" | "baie" | "longueur" | "deja" | "reconstruction";

export type ResultatScinder = { readonly ok: true; readonly modele: Modele; readonly murs: readonly [Id, Id]; readonly cotes: readonly Id[] } | { readonly ok: false; readonly erreur: ErreurScinder; readonly baie?: Id; readonly mur?: Id };
export type ResultatJoindre = { readonly ok: true; readonly modele: Modele; readonly genre: "fusion" | "prolonge" | "raccourci"; readonly mur: Id; readonly cotes: readonly Id[] } | { readonly ok: false; readonly erreur: ErreurJoindre; readonly baie?: Id; readonly mur?: Id };

type P = { readonly x: number; readonly y: number };
const sous = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y });
const norme = (a: P): number => Math.hypot(a.x, a.y);
const unit = (a: P): P => {
  const n = norme(a);
  return { x: a.x / n, y: a.y / n };
};
const croix = (a: P, b: P): number => a.x * b.y - a.y * b.x;
const scal = (a: P, b: P): number => a.x * b.x + a.y * b.y;
const TOL = 1e-6;

/** Cotes devenues orphelines entre deux états (à réparer après l'opération). */
export function nouvellesCotesOrphelines(avant: Modele, apres: Modele): Id[] {
  const deja = new Set(controlerCotes(avant).orphelines);
  return controlerCotes(apres).orphelines.filter((id) => !deja.has(id));
}

/** Point de l'axe à une distance du début, et indice du segment qui le porte (ou du sommet atteint). */
function pointA(axe: readonly Vec3[], d: number): { readonly p: Vec3; readonly i: number; readonly sommet: boolean } {
  let cumul = 0;
  for (let i = 0; i + 1 < axe.length; i++) {
    const a = axe[i]!, b = axe[i + 1]!;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (d <= cumul + L + TOL) {
      if (Math.abs(d - cumul - L) <= TOL) return { p: b, i, sommet: true };
      const t = (d - cumul) / L;
      return { p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z }, i, sommet: false };
    }
    cumul += L;
  }
  return { p: axe[axe.length - 1]!, i: axe.length - 2, sommet: true };
}

/** Reconstruit un mur dont l'annotation vient d'être écrite, en reprenant les attributs et le niveau d'une occurrence. */
function construireAvec(m: Modele, id: Id, ancienne: Occurrence | undefined, ancienneDef: Definition | undefined): Modele | null {
  const r = reconstruireMur(m, id);
  if (!r) return null;
  const w = r.annotations?.murs?.[id];
  if (!w) return null;
  let modele = r;
  if (ancienne && !m.racine.occurrences[ancienne.id]) {
    // Moitié nouvelle : l'occurrence d'origine n'existe plus, ses attributs (sauf le nom) et son niveau sont reportés.
    const { nom: _n, ...attributs } = ancienne;
    modele = reprendreAttributs(modele, w.occurrence, attributs as Occurrence, ancienneDef);
    if (ancienne.niveau) {
      // Les baies se percent depuis le sol fini du niveau : la moitié est reconstruite une fois rattachée à son niveau.
      modele = rattacherOccurrencesNiveau(modele, [w.occurrence], ancienne.niveau).modele;
      return reconstruireMur(modele, id);
    }
    const signature = signatureGroupe(modele, w.occurrence) ?? "";
    modele = modifierAnnotations(modele, (a) => {
      a.murs[id] = { ...a.murs[id]!, signature };
    }).modele;
  }
  return modele;
}

const avecBaies = <T extends Omit<Mur, "baies">>(w: T, baies: readonly BaieMur[]): T & { baies?: readonly BaieMur[] } => (baies.length ? { ...w, baies } : w);

/**
 * Scinde un mur ouvert à `distance` (m) du début de son axe. Refusé : mur absent, verrouillé ou modifié à la main (sa
 * reconstruction perdrait la modification), mur fermé, coupe à moins de `MARGE_SCINDER` d'un bout, coupe dans une baie ou à moins de `MARGE_SCINDER` de son bord.
 */
export function scinderMur(dessin: Modele, id: Id, distance: number): ResultatScinder {
  const m = sansToitureDisparue(dessin, [id]);
  const w = m.annotations?.murs?.[id];
  const ancienne = w ? m.racine.occurrences[w.occurrence] : undefined;
  if (!w || !ancienne) return { ok: false, erreur: "absent" };
  if (verrouMur(m, w)) return refusMurVerrouille(id);
  // Une coupe changerait l’identité du pignon associé à une toiture. Ne pas détacher la seconde moitié en silence.
  if (w.profilToiture || !murIntact(m, w)) return { ok: false, erreur: "modifie" };
  if (w.ferme) return { ok: false, erreur: "ferme" };
  const L = longueurAxe(w);
  if (!Number.isFinite(distance) || distance < MARGE_SCINDER - TOL || distance > L - MARGE_SCINDER + TOL) return { ok: false, erreur: "distance" };
  // Une coupe sur le bord d'une baie la laisserait au ras du bout du mur, qui ne se perce pas : refusée comme dans la baie.
  const dans = (w.baies ?? []).find((b) => distance > b.distance - MARGE_SCINDER && distance < b.distance + b.largeur + MARGE_SCINDER);
  if (dans) return { ok: false, erreur: "baie", baie: dans.id };
  const { p, i, sommet } = pointA(w.axe, distance);
  const axe1 = [...w.axe.slice(0, i + 1), p];
  const axe2 = [p, ...w.axe.slice(i + (sommet ? 2 : 1))];
  const b1 = (w.baies ?? []).filter((b) => b.distance + b.largeur <= distance + TOL);
  const b2 = (w.baies ?? []).filter((b) => b.distance + b.largeur > distance + TOL).map((b) => ({ ...b, distance: Math.max(0, b.distance - distance) }));
  const avant = mursDuModele(m);
  const { baies: _b, ...reste } = w;
  let n = "";
  let modele = modifierAnnotations(m, (a, nouvelId) => {
    n = nouvelId("w");
    a.murs[id] = avecBaies({ ...reste, axe: axe1 }, b1);
    // L'occurrence de la seconde moitié n'existe pas encore : le mur est ignoré des voisins jusqu'à sa construction.
    a.murs[n] = avecBaies({ ...reste, id: n, axe: axe2, occurrence: "", signature: "" }, b2);
  }).modele;
  const r1 = construireAvec(modele, id, undefined, undefined);
  if (!r1) return { ok: false, erreur: "reconstruction" };
  const r2 = construireAvec(r1, n, ancienne, m.definitions[ancienne.definition]);
  if (!r2) return { ok: false, erreur: "reconstruction" };
  modele = regenererVoisins(r2, avant, n).modele;
  return { ok: true, modele, murs: [id, n], cotes: nouvellesCotesOrphelines(m, modele) };
}

/** Mur retourné (axe parcouru dans l'autre sens) : même mur physique. */
function retourner<T extends Pick<Mur, "axe" | "reference" | "couches" | "baies">>(w: T): T {
  const L = longueurAxe({ axe: w.axe, ferme: false });
  const reference = w.reference === "interieur" ? "exterieur" : w.reference === "exterieur" ? "interieur" : "axe";
  const r: T = { ...w, axe: [...w.axe].reverse(), reference };
  const couches = w.couches ? [...w.couches].reverse() : undefined;
  // Une baie garde sa place et son ouvrant : distance comptée depuis l'autre bout, côté de poussée inversé (la main, vue du
  // côté où l'on pousse, ne change pas).
  const baies = w.baies?.map((b) => ({ ...b, distance: L - b.distance - b.largeur, cote: b.cote === "gauche" ? ("droite" as const) : ("gauche" as const) })).sort((x, y) => x.distance - y.distance);
  return { ...r, ...(couches ? { couches } : {}), ...(baies ? { baies } : {}) };
}

const parametres = (w: Mur): string => JSON.stringify([w.epaisseur, w.hauteur, w.reference, w.couches ?? null, w.type ?? null]);

/**
 * Joint deux murs : `a` (premier choisi) est celui qui change. Alignés (même droite) : fusion en un seul mur si leurs
 * paramètres (épaisseur, couches, type, hauteur, référence) sont égaux, l'écart éventuel étant comblé ; sinon l'extrémité de
 * `a` la plus proche est amenée sur l'axe de `b`, à l'intérieur d'un de ses segments (L à son bout, T ailleurs).
 */
export function joindreMurs(dessin: Modele, aId: Id, bId: Id): ResultatJoindre {
  if (aId === bId) return { ok: false, erreur: "meme" };
  const m = sansToitureDisparue(dessin, [aId, bId]);
  const a = m.annotations?.murs?.[aId];
  const b = m.annotations?.murs?.[bId];
  if (!a || !b || !m.racine.occurrences[a.occurrence] || !m.racine.occurrences[b.occurrence]) return { ok: false, erreur: "absent" };
  if (verrouMur(m, a)) return refusMurVerrouille(aId);
  if (a.ferme || b.ferme) return { ok: false, erreur: "ferme" };
  if (Math.abs((a.axe[0]?.z ?? 0) - (b.axe[0]?.z ?? 0)) > 1e-4) return { ok: false, erreur: "altitude" };
  // Refus motivé : ni suppression d’un lien avec la toiture ni création implicite d’une autre retombée.
  if (a.profilToiture || b.profilToiture || !murIntact(m, a)) return { ok: false, erreur: "modifie" };
  const avant = mursDuModele(m);
  const n = a.axe.length;
  const bouts = [
    { quel: "debut" as const, p: a.axe[0]!, u: unit(sous(a.axe[0]!, a.axe[1]!)) },
    { quel: "fin" as const, p: a.axe[n - 1]!, u: unit(sous(a.axe[n - 1]!, a.axe[n - 2]!)) },
  ];
  // Alignement : un bout de `a` et tout `b` sur la même droite que le segment de ce bout.
  const surDroite = (p: P, o: P, u: P): boolean => Math.abs(croix(sous(p, o), u)) <= 1e-4;
  const alignes = bouts.filter((bt) => b.axe.every((q) => surDroite(q, bt.p, bt.u)));
  // b doit être au-delà d'un bout, sans recouvrir a.
  const bouts0 = alignes.filter((bt) => Math.min(...b.axe.map((q) => scal(sous(q, bt.p), bt.u))) >= -1e-4);
  if (alignes.length && !bouts0.length) return { ok: false, erreur: "chevauchement" };
  for (const bt of bouts0) {
    const bm = b as Mur;
    // b doit être au-delà du bout, sans recouvrir a.
    // La fusion efface b : un mur verrouillé ne disparaît pas dans un autre.
    if (verrouMur(m, bm)) return refusMurVerrouille(bId);
    if (!murIntact(m, bm)) return { ok: false, erreur: "modifie" };
    // a orienté pour finir au point de jonction, b pour en partir.
    const aa = bt.quel === "fin" ? a : retourner(a);
    const bb = scal(sous(b.axe[b.axe.length - 1]!, b.axe[0]!), bt.u) > 0 ? bm : retourner(bm);
    if (parametres(aa) !== parametres(bb)) return { ok: false, erreur: "differents" };
    const La = longueurAxe(aa);
    const ecart = norme(sous(bb.axe[0]!, aa.axe[aa.axe.length - 1]!));
    const axe = [...aa.axe.slice(0, -1), ...bb.axe.slice(1)];
    const baies = [...(aa.baies ?? []), ...(bb.baies ?? []).map((x) => ({ ...x, distance: x.distance + La + ecart }))];
    const { baies: _b, ...reste } = aa;
    let modele = effacerEntites(m, [b.occurrence]).modele;
    modele = modifierAnnotations(modele, (x) => {
      delete x.murs[bId];
      x.murs[aId] = avecBaies({ ...reste, axe }, baies);
    }).modele;
    const r = reconstruireMur(modele, aId);
    if (!r) return { ok: false, erreur: "reconstruction" };
    modele = regenererVoisins(r, avant, aId).modele;
    return { ok: true, modele, genre: "fusion", mur: aId, cotes: nouvellesCotesOrphelines(m, modele) };
  }
  // Prolonger ou raccourcir : intersection de la droite du segment de bout avec un segment de b (bornes comprises).
  const segsB: [P, P][] = [];
  for (let i = 0; i + 1 < b.axe.length; i++) segsB.push([b.axe[i]!, b.axe[i + 1]!]);
  let choix: { bt: (typeof bouts)[number]; x: P; d: number } | null = null;
  let parallele = true;
  for (const bt of bouts) {
    for (const [c, e] of segsB) {
      const v = sous(e, c);
      const k = croix(bt.u, v);
      if (Math.abs(k) < 1e-9 * norme(v)) continue;
      parallele = false;
      const s = croix(sous(bt.p, c), bt.u) / croix(v, bt.u);
      if (s < -TOL || s > 1 + TOL) continue;
      const x = { x: c.x + v.x * s, y: c.y + v.y * s };
      const d = norme(sous(x, bt.p));
      if (!choix || d < choix.d) choix = { bt, x, d };
    }
  }
  if (parallele) return { ok: false, erreur: "paralleles" };
  if (!choix) return { ok: false, erreur: "hors-axe" };
  if (choix.d <= 1e-4) return { ok: false, erreur: "deja" };
  const { bt, x } = choix;
  // Avance du bout le long de sa direction sortante (positif : prolongé, négatif : raccourci).
  const avance = scal(sous(x, bt.p), bt.u);
  const voisin = bt.quel === "debut" ? a.axe[1]! : a.axe[n - 2]!;
  if (scal(sous(x, voisin), bt.u) <= MARGE_SCINDER) return { ok: false, erreur: "longueur" };
  const z = a.axe[0]!.z;
  const nouveau: Vec3 = { x: x.x, y: x.y, z };
  const axe = bt.quel === "debut" ? [nouveau, ...a.axe.slice(1)] : [...a.axe.slice(0, -1), nouveau];
  const L = longueurAxe({ axe, ferme: false });
  const decal = bt.quel === "debut" ? avance : 0;
  const baies = (a.baies ?? []).map((y) => ({ ...y, distance: y.distance + decal }));
  const coupee = baies.find((y) => y.distance < -TOL || y.distance + y.largeur > L + TOL);
  if (coupee) return { ok: false, erreur: "baie", baie: coupee.id };
  const { baies: _b, ...reste } = a;
  let modele = modifierAnnotations(m, (w) => {
    w.murs[aId] = avecBaies({ ...reste, axe }, baies);
  }).modele;
  const r = reconstruireMur(modele, aId);
  if (!r) return { ok: false, erreur: "reconstruction" };
  modele = regenererVoisins(r, avant, aId).modele;
  return { ok: true, modele, genre: avance > 0 ? "prolonge" : "raccourci", mur: aId, cotes: nouvellesCotesOrphelines(m, modele) };
}
