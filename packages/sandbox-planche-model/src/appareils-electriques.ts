/**
 * Appareils électriques posés (famille F21, lot 1 ; maquettes `analyses/familles/F21-Reseaux/maquettes/
 * f21-lot1a-poser-appareil.png` et `f21-lot1b-trame-luminaires.png`, point 42 validé par Roch le 29.11.2026). Pur : ni
 * React, ni DOM.
 *
 * - Poser un appareil sur un mur : le mur, la face (gauche ou droite de l'axe), l'abscisse du centre le long de l'axe et la
 *   hauteur **depuis le sol fini** du niveau du mur (sinon depuis le pied du mur, l'écart est rendu). La distance à l'angle
 *   se compte depuis le bout de la face (nu du mur, raccords compris), à gauche ou à droite vu de face. La place est relue
 *   sur le mur à chaque fois : l'appareil suit son mur déplacé ; `suivreAppareils` le reporte sur le bon mur quand le mur
 *   est scindé, joint, prolongé ou raccourci. Un support disparu est signalé (`appareilsSansSupport`), jamais deviné.
 * - Trame de luminaires dans un local : nombre en x et en y, ou entraxe ; centrée, ou depuis un bord avec un recul saisi ;
 *   sous le plafond (hauteur du local, déclarée ou mesurée, sinon hauteur d'étage) moins une retombée saisie. Les points
 *   tombant hors du contour du local (local en L, trémie) sont retirés et comptés. Sans plafond ni hauteur d'étage : refus.
 *
 * Aucune hauteur, entraxe, nombre ni minimum n'est fourni ici (règle D-180) : tout est saisi, lu au clic ou lu sur un
 * élément de bibliothèque sourcé (dimensions de la plaque seulement). Chaque pose est un pas d'historique.
 */
import type { Local, Mur } from "./annotations.js";
import { type Id, type Modele, modifierAnnotations, positionsFace } from "./geometrie-libre.js";
import { locauxTries, mesurerLocal, solDuLocal } from "./locaux.js";
import { baseDesBaies, decalages, empreinteMur, longueurAxe, mursDuModele } from "./murs.js";
import { altitudeFinie } from "./niveaux.js";
import { type AppareilElectrique, type ElementAppareil, type GenreAppareil, GENRES_APPAREIL, TEXTE_CIRCUIT_MAX, assurerBaliseElectricite, estAppareilElectrique } from "./reseaux-electriques.js";
import type { Vec3 } from "./vecteur.js";

/** Préfixe du repère d'un appareil selon son genre (repère modifiable à la pose). */
export const PREFIXES_APPAREIL: Readonly<Record<GenreAppareil, string>> = { prise: "P", interrupteur: "S", "point-lumineux": "PL", luminaire: "L", tableau: "T", boite: "B" };
/** Bornes de forme de la trame (choix Fadi, pas une règle d'éclairage) : nombre par direction, points au total. */
export const TRAME_MAX = { parDirection: 50, points: 400 } as const;

export type ErreurAppareil = "genre" | "element" | "repere" | "repere-pris" | "circuit" | "mur-absent" | "hors-face" | "hauteur" | "hors-mur" | "local" | "sans-plafond" | "retombee" | "trame" | "entraxe" | "recul" | "trop" | "vide";
export type ResultatAppareil = { readonly ok: true; readonly modele: Modele; readonly id: Id; readonly repere: string } | { readonly ok: false; readonly erreur: ErreurAppareil };

type P2 = { readonly x: number; readonly y: number };
const EPS = 1e-6;
const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Repère suivant d'un genre : P1, P2… comptés sur tous les appareils du modèle. */
export function repereAppareilSuivant(m: Modele, genre: GenreAppareil, deja: readonly string[] = []): string {
  const prefixe = PREFIXES_APPAREIL[genre];
  const re = new RegExp(`^${prefixe}(\\d+)$`, "i");
  let n = 0;
  for (const r of [...Object.values(m.annotations?.appareils ?? {}).map((a) => a.repere), ...deja]) {
    const x = re.exec(r.trim());
    if (x) n = Math.max(n, Number(x[1]));
  }
  return `${prefixe}${n + 1}`;
}

const repereLibre = (m: Modele, repere: string): boolean => !Object.values(m.annotations?.appareils ?? {}).some((a) => a.repere.trim().toLocaleLowerCase("fr") === repere.toLocaleLowerCase("fr"));

// ------------------------------------------------------------------------------------------------------ Place sur un mur

interface SegmentMur {
  readonly a: P2;
  readonly u: P2;
  readonly cumul: number;
  readonly longueur: number;
}

function segments(w: Pick<Mur, "axe" | "ferme">): SegmentMur[] {
  const r: SegmentMur[] = [];
  const n = w.ferme && w.axe.length > 2 ? w.axe.length : w.axe.length - 1;
  let cumul = 0;
  for (let i = 0; i < n; i++) {
    const a = w.axe[i]!;
    const b = w.axe[(i + 1) % w.axe.length]!;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-9) continue;
    r.push({ a, u: { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, cumul, longueur: L });
    cumul += L;
  }
  return r;
}

const segmentA = (w: Pick<Mur, "axe" | "ferme">, distance: number): SegmentMur | null => segments(w).find((s) => distance >= s.cumul - EPS && distance <= s.cumul + s.longueur + EPS) ?? null;

export interface PlaceAppareilMur {
  readonly mur: Id;
  readonly cote: "gauche" | "droite";
  /** Abscisse du centre le long de l'axe (m). */
  readonly distance: number;
  readonly hauteur: number;
  /** Altitude de référence : sol fini du niveau du mur, sinon pied du mur. */
  readonly base: { readonly z: number; readonly depuis: "fini" | "pied" };
  /** Abscisses (le long de l'axe) des deux bouts de la face qui porte l'appareil, raccords compris. */
  readonly angles: { readonly debut: number; readonly fin: number };
  /** Centre de l'appareil sur la face, direction de l'axe et normale sortante de la face. */
  readonly point: Vec3;
  readonly u: Vec3;
  readonly normale: Vec3;
}

/** Bouts de la face (décalage `off`) sur le segment `seg`, de part et d'autre de l'abscisse `s` (relatives au segment). */
function boutsDeFace(m: Modele, w: Mur, seg: SegmentMur, off: number, s: number): { readonly debut: number; readonly fin: number } {
  const e = empreinteMur(w, mursDuModele(m).filter((x) => x.id !== w.id));
  const L = { x: -seg.u.y, y: seg.u.x };
  let debut = 0;
  let fin = seg.longueur;
  let bas = -Infinity;
  let haut = Infinity;
  for (const boucle of e.boucles)
    for (const p of boucle) {
      const dx = p.x - seg.a.x;
      const dy = p.y - seg.a.y;
      if (Math.abs(dx * L.x + dy * L.y - off) > 1e-4) continue;
      const t = dx * seg.u.x + dy * seg.u.y;
      if (t <= s + 1e-6 && t > bas) bas = t;
      if (t >= s - 1e-6 && t < haut) haut = t;
    }
  if (bas > -Infinity) debut = bas;
  if (haut < Infinity) fin = haut;
  return { debut: seg.cumul + debut, fin: seg.cumul + fin };
}

/** Place d'un appareil sur un mur (centre sur la face), ou `null` si l'abscisse n'est pas sur l'axe. */
export function placeSurMur(m: Modele, w: Mur, cote: "gauche" | "droite", distance: number, hauteur: number): PlaceAppareilMur | null {
  if (!fini(distance) || !fini(hauteur)) return null;
  const seg = segmentA(w, distance);
  if (!seg) return null;
  const { g, d } = decalages(w);
  const off = cote === "gauche" ? g : d;
  const s = distance - seg.cumul;
  const L = { x: -seg.u.y, y: seg.u.x };
  const base = baseDesBaies(m, w);
  const signe = cote === "gauche" ? 1 : -1;
  return {
    mur: w.id,
    cote,
    distance,
    hauteur,
    base,
    angles: boutsDeFace(m, w, seg, off, s),
    point: { x: seg.a.x + seg.u.x * s + L.x * off, y: seg.a.y + seg.u.y * s + L.y * off, z: base.z + hauteur },
    u: { x: seg.u.x, y: seg.u.y, z: 0 },
    normale: { x: L.x * signe, y: L.y * signe, z: 0 },
  };
}

/**
 * Angle de référence vu de face : pour la face gauche de l'axe, l'angle gauche est le bout de fin de l'axe ; pour la face
 * droite, son bout de début.
 */
const abscisseAngle = (p: Pick<PlaceAppareilMur, "cote" | "angles">, angle: "gauche" | "droite"): number => ((p.cote === "gauche") === (angle === "gauche") ? p.angles.fin : p.angles.debut);

/** Distance (m) du centre de l'appareil à l'angle de référence de sa face. */
export const distanceALAngle = (p: PlaceAppareilMur, angle: "gauche" | "droite"): number => Math.abs(p.distance - abscisseAngle(p, angle));

/** Abscisse le long de l'axe pour une distance saisie depuis l'angle de référence. */
export function distanceDepuisAngle(p: Pick<PlaceAppareilMur, "cote" | "angles">, angle: "gauche" | "droite", valeur: number): number {
  const x = abscisseAngle(p, angle);
  return x === p.angles.fin ? x - valeur : x + valeur;
}

/**
 * Mur visé sous un point (sur une face ou dans l'épaisseur, dans la hauteur du mur) : face la plus proche du point,
 * abscisse et hauteur lues. `visibles` restreint aux murs affichés.
 */
export function cibleAppareilMur(m: Modele, point: Vec3, visibles?: ReadonlySet<Id>): PlaceAppareilMur | null {
  let meilleur: { w: Mur; cote: "gauche" | "droite"; distance: number; ecart: number } | null = null;
  for (const w of mursDuModele(m)) {
    if (visibles && !visibles.has(w.id)) continue;
    const zp = w.axe[0]?.z ?? 0;
    if (point.z < zp - 1e-6 || point.z > zp + w.hauteur + 1e-6) continue;
    const { g, d } = decalages(w);
    for (const seg of segments(w)) {
      const dx = point.x - seg.a.x;
      const dy = point.y - seg.a.y;
      const s = dx * seg.u.x + dy * seg.u.y;
      if (s < -1e-6 || s > seg.longueur + 1e-6) continue;
      const off = -dx * seg.u.y + dy * seg.u.x;
      if (off > g + 0.02 || off < d - 0.02) continue;
      const cote = Math.abs(off - g) <= Math.abs(off - d) ? "gauche" : "droite";
      const ecart = Math.min(Math.abs(off - g), Math.abs(off - d));
      if (!meilleur || ecart < meilleur.ecart) meilleur = { w, cote, distance: seg.cumul + Math.min(Math.max(s, 0), seg.longueur), ecart };
    }
  }
  if (!meilleur) return null;
  const base = baseDesBaies(m, meilleur.w).z;
  return placeSurMur(m, meilleur.w, meilleur.cote, meilleur.distance, point.z - base);
}

// --------------------------------------------------------------------------------------------------------------- Locaux

function dansPolygone(x: number, y: number, p: readonly Vec3[]): boolean {
  let dedans = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!;
    const b = p[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}

/** Local dont le sol contient le point en plan, le plus haut sous le point (à 1 mm près) ; `null` sinon. */
export function localSous(m: Modele, point: Vec3): Local | null {
  let r: { l: Local; z: number } | null = null;
  for (const l of locauxTries(m)) {
    const f = m.racine.faces[l.face];
    if (!f) continue;
    const pos = positionsFace(m.racine, f);
    const z = pos.exterieur[0]?.z;
    if (z === undefined || z > point.z + 1e-3) continue;
    if (!dansPolygone(point.x, point.y, pos.exterieur) || pos.trous.some((t) => dansPolygone(point.x, point.y, t))) continue;
    if (!r || z > r.z) r = { l, z };
  }
  return r?.l ?? null;
}

// ------------------------------------------------------------------------------------------------------------------ Pose

export interface SaisieAppareilMur {
  readonly genre: GenreAppareil;
  readonly element: ElementAppareil | null;
  readonly circuit: Id | null;
  /** Repère saisi ; vide = numéroté seul (P1, P2…). */
  readonly repere: string;
  readonly mur: Id;
  readonly cote: "gauche" | "droite";
  readonly distance: number;
  readonly hauteur: number;
}

function controlerCommun(m: Modele, s: { readonly genre: GenreAppareil; readonly element: ElementAppareil | null; readonly circuit: Id | null }): ErreurAppareil | null {
  if (!(GENRES_APPAREIL as readonly string[]).includes(s.genre)) return "genre";
  if (s.element && !estAppareilElectrique("t", { id: "t", element: s.element, genre: s.genre, repere: "t", circuit: null, support: null, cote: null, distance: null, point: { x: 0, y: 0, z: 0 }, local: null, hauteur: null, reference: "fini", balise: null })) return "element";
  if (s.circuit !== null && !m.annotations?.circuits?.[s.circuit]) return "circuit";
  return null;
}

/** Contrôle d'une pose sur un mur, sans rien écrire : la place lue, ou le motif du refus. */
export function controlerPoseMur(m: Modele, s: SaisieAppareilMur): PlaceAppareilMur | ErreurAppareil {
  const e = controlerCommun(m, s);
  if (e) return e;
  const w = m.annotations?.murs?.[s.mur];
  if (!w || !m.racine.occurrences[w.occurrence]) return "mur-absent";
  if (!fini(s.hauteur)) return "hauteur";
  const p = placeSurMur(m, w, s.cote, s.distance, s.hauteur);
  if (!p) return "hors-face";
  const demiL = (s.element?.largeur ?? 0) / 2;
  if (s.distance - demiL < p.angles.debut - 1e-6 || s.distance + demiL > p.angles.fin + 1e-6) return "hors-face";
  const demiH = (s.element?.hauteur ?? 0) / 2;
  const zp = w.axe[0]?.z ?? 0;
  if (p.point.z - demiH < zp - 1e-6 || p.point.z + demiH > zp + w.hauteur + 1e-6) return "hors-mur";
  return p;
}

/** Pose un appareil sur la face d'un mur : un pas ; la balise « Électricité » est posée d'office. */
export function poserAppareilMur(m: Modele, s: SaisieAppareilMur, couleurBalise: string): ResultatAppareil {
  const p = controlerPoseMur(m, s);
  if (typeof p === "string") return { ok: false, erreur: p };
  const repere = s.repere.trim() || repereAppareilSuivant(m, s.genre);
  if (repere.length > TEXTE_CIRCUIT_MAX) return { ok: false, erreur: "repere" };
  if (!repereLibre(m, repere)) return { ok: false, erreur: "repere-pris" };
  const b = assurerBaliseElectricite(m, couleurBalise);
  const local = localSous(m, p.point)?.id ?? null;
  let id = "" as Id;
  const modele = modifierAnnotations(b.modele, (a, nouvel) => {
    id = nouvel("x");
    a.appareils[id] = { id, element: s.element, genre: s.genre, repere, circuit: s.circuit, support: s.mur, cote: s.cote, distance: s.distance, point: null, local, hauteur: s.hauteur, reference: p.base.depuis === "fini" ? "fini" : "brut", balise: b.id };
  }).modele;
  return { ok: true, modele, id, repere };
}

/** Change le repère ou le circuit d'un appareil posé (un pas). */
export function modifierAppareil(m: Modele, id: Id, v: { readonly repere?: string; readonly circuit?: Id | null }): ResultatAppareil {
  const a = m.annotations?.appareils?.[id];
  if (!a) return { ok: false, erreur: "vide" };
  const repere = v.repere === undefined ? a.repere : v.repere.trim();
  if (!repere || repere.length > TEXTE_CIRCUIT_MAX) return { ok: false, erreur: "repere" };
  if (repere.toLocaleLowerCase("fr") !== a.repere.toLocaleLowerCase("fr") && !repereLibre(m, repere)) return { ok: false, erreur: "repere-pris" };
  const circuit = v.circuit === undefined ? a.circuit : v.circuit;
  if (circuit !== null && !m.annotations?.circuits?.[circuit]) return { ok: false, erreur: "circuit" };
  return { ok: true, modele: modifierAnnotations(m, (x) => void (x.appareils[id] = { ...a, repere, circuit })).modele, id, repere };
}

/** Retire un appareil (un pas). */
export function retirerAppareil(m: Modele, id: Id): ResultatAppareil {
  const a = m.annotations?.appareils?.[id];
  if (!a) return { ok: false, erreur: "vide" };
  return { ok: true, modele: modifierAnnotations(m, (x) => void delete x.appareils[id]).modele, id, repere: a.repere };
}

// ------------------------------------------------------------------------------------------------- Trame de luminaires

export interface SaisieTrame {
  readonly local: Id;
  readonly genre: GenreAppareil;
  readonly element: ElementAppareil | null;
  readonly circuit: Id | null;
  /** Nombre en x et en y, ou entraxe (m), le même dans les deux directions. */
  readonly repartition: { readonly genre: "nombre"; readonly nx: number; readonly ny: number } | { readonly genre: "entraxe"; readonly entraxe: number };
  /** Centrée dans la boîte du local, ou depuis le bord (coin x et y minimaux) avec un recul saisi (m). */
  readonly calage: { readonly genre: "centree" } | { readonly genre: "bord"; readonly recul: number };
  /** Retombée sous le plafond (m, ≥ 0). */
  readonly retombee: number;
}

export interface ApercuTrame {
  /** Centres des luminaires gardés (dans le contour du local), à leur altitude. */
  readonly points: readonly Vec3[];
  /** Points de la grille tombés hors du contour (local en L, trémie), retirés. */
  readonly retires: number;
  /** Plafond retenu et son origine. */
  readonly plafond: { readonly z: number; readonly origine: "declaree" | "mesuree" | "etage" };
  /** Altitude de référence de la hauteur des luminaires (sol fini, sinon sol brut du local). */
  readonly base: { readonly z: number; readonly reference: "fini" | "brut" };
  readonly hauteur: number;
  /** Entraxes obtenus (m) en x et en y ; `null` s'il n'y a qu'une rangée. */
  readonly entraxes: { readonly x: number | null; readonly y: number | null };
}

function rangee(min: number, max: number, r: SaisieTrame["repartition"], calage: SaisieTrame["calage"], n0: number): number[] | ErreurAppareil {
  const recul = calage.genre === "bord" ? calage.recul : 0;
  const a = min + recul;
  const b = calage.genre === "bord" ? max - recul : max;
  const largeur = max - min;
  if (b < a - EPS) return "recul";
  if (r.genre === "nombre") {
    const n = n0;
    if (calage.genre === "centree") return Array.from({ length: n }, (_, i) => min + (largeur * (i + 0.5)) / n);
    if (n === 1) return [(a + b) / 2];
    return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
  }
  const e = r.entraxe;
  const n = Math.floor((calage.genre === "centree" ? largeur : b - a) / e + 1e-9) + (calage.genre === "centree" ? 0 : 1);
  if (n < 1) return "entraxe";
  if (n > TRAME_MAX.parDirection) return "trop";
  const depart = calage.genre === "centree" ? (min + max) / 2 - ((n - 1) * e) / 2 : a;
  return Array.from({ length: n }, (_, i) => depart + i * e);
}

/** Aperçu d'une trame (rien n'est écrit) : points gardés, points retirés, plafond et hauteur retenus ; ou le refus. */
export function apercuTrame(m: Modele, s: SaisieTrame): ApercuTrame | ErreurAppareil {
  const e = controlerCommun(m, s);
  if (e) return e;
  const l = m.annotations?.locaux?.[s.local];
  if (!l) return "local";
  const mes = mesurerLocal(m, l);
  if (mes.etat !== "ferme" || mes.altitude === null) return "local";
  if (!fini(s.retombee) || s.retombee < 0) return "retombee";
  if (s.calage.genre === "bord" && !(fini(s.calage.recul) && s.calage.recul >= 0)) return "recul";
  const r = s.repartition;
  if (r.genre === "nombre" && !([r.nx, r.ny].every((n) => Number.isInteger(n) && n >= 1 && n <= TRAME_MAX.parDirection))) return "trame";
  if (r.genre === "entraxe" && !(fini(r.entraxe) && r.entraxe > 0)) return "entraxe";
  const H = mes.hauteur ?? mes.niveau?.hauteur ?? null;
  if (H === null || !(H > 0)) return "sans-plafond";
  const origine = mes.hauteur !== null ? (mes.origineHauteur ?? "declaree") : "etage";
  const plafond = mes.altitude + H;
  const z = plafond - s.retombee;
  if (z <= mes.altitude + EPS) return "retombee";
  const pos = solDuLocal(m, l);
  if (!pos) return "local";
  const xs = pos.exterieur.map((p) => p.x);
  const ys = pos.exterieur.map((p) => p.y);
  const lx = rangee(Math.min(...xs), Math.max(...xs), r, s.calage, r.genre === "nombre" ? r.nx : 0);
  if (typeof lx === "string") return lx;
  const ly = rangee(Math.min(...ys), Math.max(...ys), r, s.calage, r.genre === "nombre" ? r.ny : 0);
  if (typeof ly === "string") return ly;
  if (lx.length * ly.length > TRAME_MAX.points) return "trop";
  const points: Vec3[] = [];
  let retires = 0;
  for (const y of ly)
    for (const x of lx) {
      if (dansPolygone(x, y, pos.exterieur) && !pos.trous.some((t) => dansPolygone(x, y, t))) points.push({ x, y, z });
      else retires++;
    }
  if (!points.length) return "vide";
  const fin = mes.niveau ? altitudeFinie(mes.niveau) : null;
  const base = fin !== null ? { z: fin, reference: "fini" as const } : { z: mes.altitude, reference: "brut" as const };
  const ecart = (l: readonly number[]) => (l.length > 1 ? Math.round((l[1]! - l[0]!) * 1e9) / 1e9 : null);
  return { points, retires, plafond: { z: plafond, origine }, base, hauteur: Math.round((z - base.z) * 1e9) / 1e9, entraxes: { x: ecart(lx), y: ecart(ly) } };
}

/** Pose toute la trame en un pas (repères L1… à la suite) ; la balise « Électricité » est posée d'office. */
export function poserTrame(m: Modele, s: SaisieTrame, couleurBalise: string): { readonly ok: true; readonly modele: Modele; readonly ids: readonly Id[]; readonly reperes: readonly string[]; readonly retires: number } | { readonly ok: false; readonly erreur: ErreurAppareil } {
  const ap = apercuTrame(m, s);
  if (typeof ap === "string") return { ok: false, erreur: ap };
  const b = assurerBaliseElectricite(m, couleurBalise);
  const ids: Id[] = [];
  const reperes: string[] = [];
  const modele = modifierAnnotations(b.modele, (a, nouvel) => {
    for (const p of ap.points) {
      const id = nouvel("x");
      const repere = repereAppareilSuivant(b.modele, s.genre, reperes);
      reperes.push(repere);
      ids.push(id);
      a.appareils[id] = { id, element: s.element, genre: s.genre, repere, circuit: s.circuit, support: null, cote: null, distance: null, point: { x: p.x, y: p.y, z: ap.base.z }, local: s.local, hauteur: ap.hauteur, reference: ap.base.reference, balise: b.id };
    }
  }).modele;
  return { ok: true, modele, ids, reperes, retires: ap.retires };
}

// ------------------------------------------------------------------------------------------------- Lecture et symboles

/** Centre d'un appareil posé, sa normale (vers la pièce) et la direction de sa largeur ; `null` = support perdu. */
export function positionAppareil(m: Modele, a: AppareilElectrique): { readonly centre: Vec3; readonly normale: Vec3; readonly u: Vec3; readonly v: Vec3 } | null {
  if (a.support !== null) {
    const w = m.annotations?.murs?.[a.support];
    // Un mur effacé (occurrence retirée) laisse son annotation : l'appareil n'a plus de support.
    if (!w || !m.racine.occurrences[w.occurrence] || a.cote === null || a.distance === null) return null;
    const p = placeSurMur(m, w, a.cote, a.distance, a.hauteur ?? 0);
    return p ? { centre: p.point, normale: p.normale, u: p.u, v: { x: 0, y: 0, z: 1 } } : null;
  }
  if (!a.point) return null;
  const plafond = a.genre === "luminaire" || a.genre === "point-lumineux";
  return { centre: { x: a.point.x, y: a.point.y, z: a.point.z + (a.hauteur ?? 0) }, normale: { x: 0, y: 0, z: plafond ? -1 : 1 }, u: { x: 1, y: 0, z: 0 }, v: { x: 0, y: 1, z: 0 } };
}

/** Appareils dont le mur porteur a disparu ou ne porte plus leur place : signalés, jamais déplacés au jugé. */
export function appareilsSansSupport(m: Modele): readonly AppareilElectrique[] {
  return Object.values(m.annotations?.appareils ?? {}).filter((a) => a.support !== null && positionAppareil(m, a) === null);
}

/**
 * Symbole d'un appareil (polylignes, monde), à 1 mm devant sa face : plaque rectangulaire (prise, interrupteur, tableau,
 * boîte) ou rond (luminaire, point lumineux), aux dimensions de l'élément de bibliothèque, sinon à la taille de dessin
 * donnée (symbole conventionnel, sans dimension de projet).
 */
export function symboleAppareil(m: Modele, a: AppareilElectrique, taille: number): readonly (readonly Vec3[])[] | null {
  const pos = positionAppareil(m, a);
  if (!pos) return null;
  const L = (a.element?.largeur ?? taille) / 2;
  const H = (a.element?.hauteur ?? taille) / 2;
  const c = { x: pos.centre.x + pos.normale.x * 1e-3, y: pos.centre.y + pos.normale.y * 1e-3, z: pos.centre.z + pos.normale.z * 1e-3 };
  const pt = (i: number, j: number): Vec3 => ({ x: c.x + pos.u.x * i + pos.v.x * j, y: c.y + pos.u.y * i + pos.v.y * j, z: c.z + pos.u.z * i + pos.v.z * j });
  if (a.genre === "luminaire" || a.genre === "point-lumineux") {
    const rond = Array.from({ length: 25 }, (_, k) => pt(L * Math.cos((k / 24) * 2 * Math.PI), H * Math.sin((k / 24) * 2 * Math.PI)));
    const k = Math.SQRT1_2;
    const croix = a.genre === "luminaire" ? [[pt(-L * k, -H * k), pt(L * k, H * k)], [pt(-L * k, H * k), pt(L * k, -H * k)]] : [[pt(-L, 0), pt(L, 0)], [pt(0, -H), pt(0, H)]];
    return [rond, ...croix];
  }
  const cadre = [pt(-L, -H), pt(L, -H), pt(L, H), pt(-L, H), pt(-L, -H)];
  if (a.genre === "prise") return [cadre, [pt(-L / 3, -H / 6), pt(-L / 3, H / 6)], [pt(L / 3, -H / 6), pt(L / 3, H / 6)]];
  if (a.genre === "interrupteur") return [cadre, [pt(-L / 2, -H / 2), pt(L / 2, H / 2)]];
  if (a.genre === "tableau") return [cadre, [pt(-L, -H), pt(L, H)], [pt(-L, H), pt(L, -H)]];
  return [cadre];
}

// ---------------------------------------------------------------------------------------------------- Suivi des murs

const memeAxe = (a: Mur, b: Mur): boolean => a.axe.length === b.axe.length && a.ferme === b.ferme && a.axe.every((p, i) => Math.abs(p.x - b.axe[i]!.x) < 1e-9 && Math.abs(p.y - b.axe[i]!.y) < 1e-9 && Math.abs(p.z - b.axe[i]!.z) < 1e-9);

/** Mur et face qui portent un point de face après l'opération (même altitude d'axe), ou `null`. */
function retrouverFace(m: Modele, p: Vec3, zAxe: number): { readonly mur: Id; readonly cote: "gauche" | "droite"; readonly distance: number } | null {
  for (const w of mursDuModele(m)) {
    if (Math.abs((w.axe[0]?.z ?? 0) - zAxe) > 1e-4) continue;
    const { g, d } = decalages(w);
    for (const seg of segments(w)) {
      const dx = p.x - seg.a.x;
      const dy = p.y - seg.a.y;
      const s = dx * seg.u.x + dy * seg.u.y;
      if (s < -1e-6 || s > seg.longueur + 1e-6) continue;
      const off = -dx * seg.u.y + dy * seg.u.x;
      if (Math.abs(off - g) <= 1e-4) return { mur: w.id, cote: "gauche", distance: seg.cumul + s };
      if (Math.abs(off - d) <= 1e-4) return { mur: w.id, cote: "droite", distance: seg.cumul + s };
    }
  }
  return null;
}

/**
 * Après une opération : un appareil dont le mur a changé (scindé, joint, prolongé, raccourci) est reporté sur le mur et la
 * face qui portent maintenant sa place ; un mur seulement déplacé (même longueur) l'emporte tel quel. Rend `apres`
 * inchangé (même objet) s'il n'y a rien à reporter. Un appareil dont la place n'est plus sur aucun mur garde son support :
 * il est signalé par `appareilsSansSupport`.
 */
export function suivreAppareils(avant: Modele, apres: Modele): Modele {
  const app = Object.values(apres.annotations?.appareils ?? {}).filter((a) => a.support !== null);
  if (!app.length) return apres;
  const changes: AppareilElectrique[] = [];
  for (const a of app) {
    const wAv = avant.annotations?.murs?.[a.support!];
    const wAp = apres.annotations?.murs?.[a.support!];
    if (!wAv || a.cote === null || a.distance === null) continue;
    if (wAp && memeAxe(wAv, wAp)) continue;
    if (wAp && Math.abs(longueurAxe(wAp) - longueurAxe(wAv)) < 1e-6 && wAp.axe.length === wAv.axe.length) continue;
    const p = placeSurMur(avant, wAv, a.cote, a.distance, 0);
    if (!p) continue;
    const r = retrouverFace(apres, p.point, wAv.axe[0]?.z ?? 0);
    // Plus aucun mur ne porte la place (mur raccourci au-delà de l'appareil) : place perdue, signalée, jamais relue
    // depuis la nouvelle origine du mur.
    if (!r) {
      changes.push({ ...a, distance: null });
      continue;
    }
    if ((r.mur === a.support && r.cote === a.cote && Math.abs(r.distance - a.distance) < 1e-9)) continue;
    changes.push({ ...a, support: r.mur, cote: r.cote, distance: r.distance });
  }
  if (!changes.length) return apres;
  return modifierAnnotations(apres, (x) => {
    for (const a of changes) x.appareils[a.id] = a;
  }).modele;
}
