/**
 * Baies hébergées par les murs (cas 4 du catalogue, lot C1, étape 2 : D4-F5-006, D4-F5-038 ; maquettes
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-2a-baie-pose.png` et `c1-etape-2b-baie-plan.png`). Pur : ni
 * React, ni DOM.
 *
 * Une baie est notée sur son mur (`Mur.baies`) : distance du début de l'axe au bord de la baie, largeur, hauteur, allège
 * comptée depuis le niveau fini du niveau du mur (sinon depuis le pied du mur, écart validé le 28.11.2026), genre,
 * vantaux, main et côté de poussée. Le mur est reconstruit à chaque changement et percé de part en part (`murs.ts`) : la
 * baie suit le mur régénéré. Un mur modifié à la main n'est jamais reconstruit : la pose y est refusée. Aucune dimension
 * minimale ni réglementaire : une baie hors du mur, à cheval sur un angle, chevauchant une autre baie ou plus haute que
 * le mur est refusée, avec son motif.
 *
 * Représentation en plan (D4-F5-038) : battant et arc d'une porte ou d'une porte-fenêtre, vantaux d'une fenêtre, trou seul
 * d'une ouverture. Ces tracés sont dérivés (`traceBaie`) et dessinés au niveau fini ; ils n'entrent pas dans la géométrie
 * du mur, qui reste un solide.
 */
import type { BaieMur, GenreBaie, Mur } from "./annotations.js";
import { type Id, type Modele, modifierAnnotations } from "./geometrie-libre.js";
import { baseDesBaies, decalages, longueurAxe, murIntact, mursDuModele, reconstruireMur, refusMurVerrouille, segmentDeBaie, verrouMur } from "./murs.js";
import type { Vec3 } from "./vecteur.js";

export type ErreurBaie = "mur-absent" | "mur-modifie" | "mur-verrouille" | "baie-absente" | "largeur" | "hauteur" | "allege" | "distance" | "chevauchement" | "trop-haute" | "percement";
type RefusBaie = { readonly ok: false; readonly erreur: ErreurBaie; readonly mur?: Id };
export type ResultatBaie = { readonly ok: true; readonly modele: Modele; readonly id: Id } | RefusBaie;
export type SaisieBaie = Omit<BaieMur, "id">;

/** Préfixe du repère d'une baie selon son genre. */
export const PREFIXES_BAIE: Readonly<Record<GenreBaie, string>> = { porte: "P", fenetre: "F", "porte-fenetre": "PF", ouverture: "O" };

/** Repère suivant pour un genre : P1, P2… comptés sur tous les murs du modèle. */
export function repereSuivant(m: Modele, genre: GenreBaie): Id {
  const prefixe = PREFIXES_BAIE[genre];
  let n = 0;
  for (const w of Object.values(m.annotations?.murs ?? {}))
    for (const b of w.baies ?? []) {
      const r = new RegExp(`^${prefixe}(\\d+)$`).exec(b.id);
      if (r) n = Math.max(n, Number(r[1]));
    }
  return `${prefixe}${n + 1}`;
}

/** Contrôle d'une baie dans son mur (sans le construire) : dimensions, segment, hauteur, chevauchement. */
export function controlerBaie(m: Modele, w: Mur, b: SaisieBaie, sauf?: Id): ErreurBaie | null {
  if (!(Number.isFinite(b.largeur) && b.largeur > 0)) return "largeur";
  if (!(Number.isFinite(b.hauteur) && b.hauteur > 0)) return "hauteur";
  if (!(Number.isFinite(b.allege) && b.allege >= 0)) return "allege";
  if (!(Number.isFinite(b.distance) && b.distance >= 0) || b.distance + b.largeur > longueurAxe(w) + 1e-9 || !segmentDeBaie(w, b.distance, b.largeur)) return "distance";
  const base = baseDesBaies(m, w).z;
  const zp = w.axe[0]?.z ?? 0;
  if (base + b.allege < zp - 1e-6 || base + b.allege + b.hauteur > zp + w.hauteur - 1e-4) return "trop-haute";
  for (const x of w.baies ?? []) if (x.id !== sauf && b.distance < x.distance + x.largeur + 1e-4 && x.distance < b.distance + b.largeur + 1e-4) return "chevauchement";
  return null;
}

/** Remplace les baies d'un mur et le reconstruit (un pas d'historique à l'appelant). */
function avecBaies(m: Modele, w: Mur, baies: readonly BaieMur[]): Modele | null {
  const ecrit = modifierAnnotations(m, (a) => {
    const { baies: _b, ...reste } = w;
    a.murs[w.id] = baies.length ? { ...reste, baies } : reste;
  }).modele;
  return reconstruireMur(ecrit, w.id);
}

function murPourBaie(m: Modele, murId: Id): { readonly ok: true; readonly w: Mur } | RefusBaie {
  const w = m.annotations?.murs?.[murId];
  if (!w || !m.racine.occurrences[w.occurrence]) return { ok: false, erreur: "mur-absent" };
  if (verrouMur(m, w)) return refusMurVerrouille(murId);
  if (!murIntact(m, w)) return { ok: false, erreur: "mur-modifie" };
  return { ok: true, w };
}

/** Pose une baie dans un mur : le mur est reconstruit et percé de part en part. */
export function poserBaie(m: Modele, murId: Id, saisie: SaisieBaie): ResultatBaie {
  const lu = murPourBaie(m, murId);
  if (!lu.ok) return lu;
  const { w } = lu;
  const e = controlerBaie(m, w, saisie);
  if (e) return { ok: false, erreur: e };
  const id = repereSuivant(m, saisie.genre);
  const r = avecBaies(m, w, [...(w.baies ?? []), { id, ...saisie }]);
  return r ? { ok: true, modele: r, id } : { ok: false, erreur: "percement" };
}

/** Modifie une baie (genre, distance, dimensions, vantaux, ouverture) ; un changement de genre change son repère. */
export function modifierBaie(m: Modele, murId: Id, baieId: Id, changement: Partial<SaisieBaie>): ResultatBaie {
  const lu = murPourBaie(m, murId);
  if (!lu.ok) return lu;
  const { w } = lu;
  const ancienne = (w.baies ?? []).find((b) => b.id === baieId);
  if (!ancienne) return { ok: false, erreur: "baie-absente" };
  const { id: _id, ...saisie0 } = ancienne;
  const saisie: SaisieBaie = { ...saisie0, ...changement };
  const e = controlerBaie(m, w, saisie, baieId);
  if (e) return { ok: false, erreur: e };
  const id = saisie.genre === ancienne.genre ? baieId : repereSuivant(m, saisie.genre);
  const r = avecBaies(m, w, (w.baies ?? []).map((b) => (b.id === baieId ? { id, ...saisie } : b)));
  return r ? { ok: true, modele: r, id } : { ok: false, erreur: "percement" };
}

/** (C2, D4b, D7-F11-195) Repère de menuiserie saisi d'une baie (texte court) ; vide = retiré, l'étiquette affiche « ? ». */
export function repererBaie(m: Modele, murId: Id, baieId: Id, repere: string): ResultatBaie | { readonly ok: false; readonly erreur: "repere" } {
  const r = repere.trim();
  if (r.length > 16) return { ok: false, erreur: "repere" };
  const lu = murPourBaie(m, murId);
  if (!lu.ok) return lu;
  const { w } = lu;
  if (!(w.baies ?? []).some((b) => b.id === baieId)) return { ok: false, erreur: "baie-absente" };
  const baies = (w.baies ?? []).map((b) => {
    if (b.id !== baieId) return b;
    const { repere: _r, ...reste } = b;
    return r ? { ...reste, repere: r } : reste;
  });
  const nouveau = avecBaies(m, w, baies);
  return nouveau ? { ok: true, modele: nouveau, id: baieId } : { ok: false, erreur: "percement" };
}

/** Retire une baie : le mur est reconstruit, rebouché. */
export function retirerBaie(m: Modele, murId: Id, baieId: Id): ResultatBaie {
  const lu = murPourBaie(m, murId);
  if (!lu.ok) return lu;
  const { w } = lu;
  if (!(w.baies ?? []).some((b) => b.id === baieId)) return { ok: false, erreur: "baie-absente" };
  const r = avecBaies(m, w, (w.baies ?? []).filter((b) => b.id !== baieId));
  return r ? { ok: true, modele: r, id: baieId } : { ok: false, erreur: "percement" };
}

/**
 * Placement d'une baie de largeur donnée sous un point visé (outil Baie) : centrée sur la projection du point sur l'axe,
 * gardée dans son segment ; côté de poussée = côté de l'axe où se trouve le point. Distances aux deux bouts du mur pour
 * les cotes de l'aperçu. `null` si le point est trop loin de l'axe (plus d'une épaisseur et demie).
 */
export function placementBaie(w: Pick<Mur, "axe" | "ferme" | "epaisseur" | "reference">, point: Vec3, largeur: number): { readonly distance: number; readonly cote: "gauche" | "droite"; readonly avant: number; readonly apres: number } | null {
  const pts = w.axe;
  const n = w.ferme ? pts.length : pts.length - 1;
  let meilleur: { distance: number; cote: "gauche" | "droite"; ecart: number } | null = null;
  let cumul = 0;
  const { g, d } = decalages({ epaisseur: w.epaisseur, hauteur: 1, reference: w.reference });
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const ux = b.x - a.x;
    const uy = b.y - a.y;
    const L = Math.hypot(ux, uy);
    if (L < 1e-9) continue;
    const s = ((point.x - a.x) * ux + (point.y - a.y) * uy) / L;
    const off = ((point.y - a.y) * ux - (point.x - a.x) * uy) / L;
    const milieu = (g + d) / 2;
    const ecart = Math.abs(off - milieu);
    if (s < 0 || s > L || ecart > w.epaisseur * 1.5 || largeur > L) {
      cumul += L;
      continue;
    }
    const debut = Math.min(Math.max(s - largeur / 2, 0), L - largeur);
    if (!meilleur || ecart < meilleur.ecart) meilleur = { distance: cumul + debut, cote: off >= milieu ? "gauche" : "droite", ecart };
    cumul += L;
  }
  if (!meilleur) return null;
  const total = longueurAxe(w);
  return { distance: meilleur.distance, cote: meilleur.cote, avant: meilleur.distance, apres: total - meilleur.distance - largeur };
}

/** Tracés de plan d'une baie (D4-F5-038), au niveau de référence : segments et arcs (polylignes). */
export interface TraceBaie {
  /** Contour du trou dans l'épaisseur (quatre points). */
  readonly trou: readonly Vec3[];
  /** Battants (segments) d'une porte, d'une porte-fenêtre ou d'une fenêtre. */
  readonly battants: readonly (readonly [Vec3, Vec3])[];
  /** Arcs d'ouverture (polylignes), en tirets à l'affichage. */
  readonly arcs: readonly (readonly Vec3[])[];
}

export function traceBaie(m: Modele, w: Mur, b: BaieMur): TraceBaie | null {
  const seg = segmentDeBaie(w, b.distance, b.largeur);
  if (!seg) return null;
  const z = baseDesBaies(m, w).z + b.allege;
  const { g, d } = decalages(w);
  const L = { x: -seg.u.y, y: seg.u.x };
  const pt = (s: number, off: number): Vec3 => ({ x: seg.a.x + seg.u.x * s + L.x * off, y: seg.a.y + seg.u.y * s + L.y * off, z });
  const trou = [pt(seg.s0, g), pt(seg.s1, g), pt(seg.s1, d), pt(seg.s0, d)];
  if (b.genre === "ouverture") return { trou, battants: [], arcs: [] };
  // Le battant ouvre du côté de poussée, depuis la face de ce côté ; la main donne la charnière (gauche ou droite vue du
  // côté où l'on pousse, dans le sens de l'axe pour une poussée à gauche).
  const face = b.cote === "gauche" ? g : d;
  const signe = b.cote === "gauche" ? 1 : -1;
  const vantaux: { charniere: number; libre: number }[] =
    b.vantaux === 2
      ? [
          { charniere: seg.s0, libre: (seg.s0 + seg.s1) / 2 },
          { charniere: seg.s1, libre: (seg.s0 + seg.s1) / 2 },
        ]
      : (b.main === "gauche") === (b.cote === "gauche")
        ? [{ charniere: seg.s0, libre: seg.s1 }]
        : [{ charniere: seg.s1, libre: seg.s0 }];
  const battants: [Vec3, Vec3][] = [];
  const arcs: Vec3[][] = [];
  for (const v of vantaux) {
    const r = Math.abs(v.libre - v.charniere);
    const ouvert = pt(v.charniere, face + signe * r);
    battants.push([pt(v.charniere, face), ouvert]);
    const arc: Vec3[] = [];
    const N = 12;
    for (let k = 0; k <= N; k++) {
      const t = (k / N) * (Math.PI / 2);
      arc.push(pt(v.charniere + Math.sign(v.libre - v.charniere) * r * Math.sin(t), face + signe * r * Math.cos(t)));
    }
    arcs.push(arc);
  }
  return { trou, battants, arcs };
}

/**
 * Murs dont au moins une face figure dans la géométrie visible donnée (masquage de l'occurrence, balise masquée, état
 * des travaux, étage isolé) : seuls ces murs reçoivent une baie à la pose et montrent leurs tracés en plan.
 */
export function mursVisibles(m: Modele, geo: { readonly faces: readonly { readonly id: Id }[] }): Set<Id> {
  const vues = new Set(geo.faces.map((f) => f.id));
  const r = new Set<Id>();
  for (const w of mursDuModele(m)) {
    const oc = m.racine.occurrences[w.occurrence];
    if (!oc || oc.masquee) continue;
    const faces = m.definitions[oc.definition]?.contenu.faces ?? {};
    if (Object.keys(faces).some((id) => vues.has(id))) r.add(w.id);
  }
  return r;
}
