/**
 * Panneaux solaires sur une toiture (famille F21, lot 4 ; maquettes `analyses/familles/F21-Reseaux/maquettes/
 * f21-lot4a-pan-calepine.png` et `f21-lot4b-rangees-toiture-plate.png`, validation n° 112 du 05.12.2026). Pur : ni React,
 * ni DOM.
 *
 * - **Pan en pente** (monopente, deux pans) : les panneaux sont calepinés dans le plan du pan, à partir de l'égout et du
 *   bord gauche, à une marge de rive saisie du contour, séparés par des joints saisis. Portrait : la longueur suit la pente ;
 *   paysage : la largeur la suit.
 * - **Toiture plate** : rangées inclinées d'un angle saisi, tournées vers l'équateur d'après le nord vrai de l'Emplacement,
 *   espacées pour ne pas se faire d'ombre au soleil de midi du solstice d'hiver (21 décembre au nord de l'équateur, 21 juin
 *   au sud) : entraxe = d·cos(i) + d·sin(i) / tan(h), `d` côté incliné, `h` hauteur du soleil calculée depuis la latitude.
 *   Sans Emplacement, l'entraxe n'est pas évalué et rien n'est posé.
 * - **Obstacles** : un objet de la racine (visible, hors toiture et panneaux déjà posés) dont la boîte traverse le dessus du
 *   pan (cheminée, fenêtre de toit, sortie) retire les panneaux que touche sa boîte élargie d'un recul saisi ; ils sont comptés.
 * - Les panneaux sont des composants : une définition (rectangle du panneau) et une occurrence par panneau, posées en un pas,
 *   balisées « Solaire », rattachées au niveau de la toiture. Les fixations se comptent par panneau d'après le nombre saisi.
 *
 * Aucun format, marge, joint, recul, inclinaison ni nombre de fixations n'est fourni ici (règle D-180) : tout est saisi.
 * Production d'énergie et heures d'ensoleillement restent au cas 4 (C3).
 */
import { positionSoleil } from "@parcours/core-geometry";
import { directionNord } from "./emplacement.js";
import { type Id, type Matrice4, type Modele, baliserOccurrences, creerGroupeDepuisFaces, modifierAnnotations, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { boiteMonde } from "./modelisation-l8.js";
import { type Toiture, geometrieToiture, ouverturesDuPan, toitureIntacte, toituresDuModele } from "./toitures.js";
import { modeleCompte } from "./variantes-vue.js";
import type { Vec3 } from "./vecteur.js";

export const NOM_BALISE_SOLAIRE = "Solaire";
/** Borne de forme du calepinage (choix Fadi, pas une règle) : panneaux examinés au plus. */
export const PANNEAUX_MAX = 2000;
/** Année du calcul : fixe, pour qu'une même toiture donne toujours le même entraxe (la hauteur au solstice varie de moins de 0,01° d'une année à l'autre). */
const ANNEE_SOLSTICE = 2026;

export type OrientationPanneau = "portrait" | "paysage";

export interface SaisiePanneaux {
  readonly toiture: Id;
  /** Rang du pan dans `geometrieToiture(...).pans` (0 pour une toiture plate ou monopente). */
  readonly pan: number;
  /** Format du panneau (m) : largeur (petit côté en portrait, le long de l'égout) et longueur. */
  readonly largeur: number | null;
  readonly longueur: number | null;
  readonly orientation: OrientationPanneau;
  readonly marge: number | null;
  readonly joint: number | null;
  readonly recul: number | null;
  /** Fixations par panneau (entier ≥ 0). */
  readonly fixations: number | null;
  /** Toiture plate : inclinaison des rangées (degrés, 0 ≤ i < 90). Ignorée sur un pan en pente. */
  readonly inclinaison: number | null;
}

export type ErreurPanneaux = "toiture" | "pan" | "format" | "marge" | "joint" | "recul" | "fixations" | "inclinaison" | "emplacement" | "soleil" | "vide" | "trop";

/** Panneau : ses quatre coins dans le monde (bas gauche, bas droit, haut droit, haut gauche ; le bas côté égout). */
export type CoinsPanneau = readonly [Vec3, Vec3, Vec3, Vec3];

export interface ApercuPanneaux {
  readonly type: "pente" | "plate";
  /** Pente du pan (degrés) ; 0 pour une toiture plate. */
  readonly pente: number;
  readonly panneaux: readonly CoinsPanneau[];
  /** Panneaux retirés par un obstacle (et leurs coins, pour l'aperçu). */
  readonly retires: readonly CoinsPanneau[];
  readonly obstacles: readonly Id[];
  readonly surface: number;
  readonly fixations: number;
  /** Toiture plate : rangées, hauteur du soleil retenue, date, entraxe et intervalle libre (m). */
  readonly rangees: { readonly nombre: number; readonly soleil: number; readonly jour: "21-decembre" | "21-juin"; readonly latitude: number; readonly entraxe: number; readonly libre: number } | null;
}

type P2 = { readonly x: number; readonly y: number };
const EPS = 1e-9;
/** Tolérance de la marge (m) : un contour tracé à la souris n'est juste qu'à quelques microns près. */
const TOLERANCE_MARGE = 1e-5;
const RAD = Math.PI / 180;
const fini = (v: number | null): v is number => v !== null && Number.isFinite(v);
const arrondi = (v: number) => Math.round(v * 1e9) / 1e9;

function interieur(p: P2, poly: readonly P2[]): boolean {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}

function distanceSegment(p: P2, a: P2, b: P2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 < EPS ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

/** Point dans le polygone ou sur son contour (à la tolérance près). */
function interieurOuBord(p: P2, poly: readonly P2[]): boolean {
  if (interieur(p, poly)) return true;
  for (let i = 0; i < poly.length; i++) if (distanceSegment(p, poly[i]!, poly[(i + 1) % poly.length]!) <= TOLERANCE_MARGE) return true;
  return false;
}

/** Point strictement dans un rectangle aligné (a0, b0, a1, b1), à la tolérance près. */
const dansRectangle = (p: P2, r: readonly [number, number, number, number]) =>
  p.x > r[0] + TOLERANCE_MARGE && p.x < r[2] - TOLERANCE_MARGE && p.y > r[1] + TOLERANCE_MARGE && p.y < r[3] - TOLERANCE_MARGE;

/**
 * Empreinte entière d'un panneau (rectangle aligné du repère du pan) dans le contour, concave compris, à au moins `marge`
 * de chacun de ses côtés : coins dans le contour ou sur lui, aucun sommet du contour dans le panneau, aucun côté du
 * contour qui le traverse, distance de chaque côté du contour au panneau au moins égale à la marge (marge nulle :
 * panneau posé au ras du bord).
 */
function empreinteAvecMarge(coins: readonly P2[], poly: readonly P2[], marge: number): boolean {
  if (!coins.every((q) => interieurOuBord(q, poly))) return false;
  const r: [number, number, number, number] = [coins[0]!.x, coins[0]!.y, coins[2]!.x, coins[2]!.y];
  if (poly.some((q) => dansRectangle(q, r))) return false;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    // Côté du contour qui coupe l'intérieur du panneau (milieu dans le panneau : côté posé à travers, sommets au bord).
    if (dansRectangle({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, r)) return false;
    for (let k = 0; k < 4; k++) {
      const c = coins[k]!;
      const d = coins[(k + 1) % 4]!;
      if (secants(a, b, c, d)) return false;
      const ecart = Math.min(distanceSegment(c, a, b), distanceSegment(d, a, b), distanceSegment(a, c, d), distanceSegment(b, c, d));
      if (ecart < marge - TOLERANCE_MARGE) return false;
    }
  }
  return true;
}

/** Deux segments se coupent (au sens large). */
function secants(a: P2, b: P2, c: P2, d: P2): boolean {
  const o = (p: P2, q: P2, r: P2) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Deux polygones se recouvrent (sommet de l'un dans l'autre, ou côtés sécants). */
function recouvrement(a: readonly P2[], b: readonly P2[]): boolean {
  if (a.some((p) => interieur(p, b)) || b.some((p) => interieur(p, a))) return true;
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) if (secants(a[i]!, a[(i + 1) % a.length]!, b[j]!, b[(j + 1) % b.length]!)) return true;
  return false;
}

/** Dessus d'un pan : altitude d'un point du plan et repère du pan (u le long de l'égout, s vers le haut de la pente). */
interface DessusPan {
  readonly toiture: Toiture;
  readonly pan: readonly P2[];
  readonly z: (p: P2) => number;
  /** Pente (tangente) ; 0 pour une toiture plate. */
  readonly tangente: number;
  /** Direction de montée en plan (unitaire) ; `null` pour une toiture plate. */
  readonly montee: P2 | null;
}

function dessusPan(m: Modele, toiture: Id, pan: number): DessusPan | "toiture" | "pan" {
  const t = m.annotations?.toitures?.[toiture];
  if (!t || !m.racine.occurrences[t.occurrence] || !toitureIntacte(m, t)) return "toiture";
  const g = geometrieToiture(t.contour, t.type, t.pente, t.egout, t.debord);
  if (!g) return "toiture";
  const p = g.pans[pan];
  if (!p || p.length < 3) return "pan";
  const base = (t.contour[0]?.z ?? 0) + t.epaisseur;
  const z = (q: P2) => base + g.hauteur(q);
  if (t.type === "plate") return { toiture: t, pan: p, z, tangente: 0, montee: null };
  // Gradient mesuré au centre du pan (le pan est plan) : direction de montée et pente.
  const c = { x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length };
  const d = 1e-3;
  const gx = (g.hauteur({ x: c.x + d, y: c.y }) - g.hauteur({ x: c.x - d, y: c.y })) / (2 * d);
  const gy = (g.hauteur({ x: c.x, y: c.y + d }) - g.hauteur({ x: c.x, y: c.y - d })) / (2 * d);
  const n = Math.hypot(gx, gy);
  if (!(n > 1e-9)) return "pan";
  return { toiture: t, pan: p, z, tangente: n, montee: { x: gx / n, y: gy / n } };
}

/** Toiture et pan sous un point du dessus (clic) : le pan dont le contour en plan contient le point, au dessus de la toiture. */
export function panAuPoint(m: Modele, point: Vec3, tolerance = 0.05): { readonly toiture: Id; readonly pan: number } | null {
  m = modeleCompte(m);
  for (const t of toituresDuModele(m)) {
    if (m.racine.occurrences[t.occurrence]?.masquee) continue;
    const g = geometrieToiture(t.contour, t.type, t.pente, t.egout, t.debord);
    if (!g) continue;
    const i = g.pans.findIndex((p) => interieur(point, p));
    if (i < 0 || ouverturesDuPan(t,i).some(o=>interieur(point,o))) continue;
    const zDessus = (t.contour[0]?.z ?? 0) + t.epaisseur + g.hauteur(point);
    if (Math.abs(point.z - zDessus) <= Math.max(tolerance, t.epaisseur)) return { toiture: t.id, pan: i };
  }
  return null;
}

/** Balise « Solaire » du modèle (par son nom, casse ignorée), sinon `undefined`. */
export function baliseSolaire(m: Modele): Id | undefined {
  const cle = NOM_BALISE_SOLAIRE.toLocaleLowerCase("fr");
  return Object.values(m.annotations?.balises ?? {}).find((b) => b.nom.trim().toLocaleLowerCase("fr") === cle)?.id;
}

function controler(s: SaisiePanneaux): ErreurPanneaux | null {
  if (!fini(s.largeur) || !fini(s.longueur) || s.largeur <= 0 || s.longueur <= 0) return "format";
  if (!fini(s.marge) || s.marge < 0) return "marge";
  if (!fini(s.joint) || s.joint < 0) return "joint";
  if (!fini(s.recul) || s.recul < 0) return "recul";
  if (!fini(s.fixations) || !Number.isInteger(s.fixations) || s.fixations < 0) return "fixations";
  return null;
}

/** Dans le repère du calepinage (a, b) : de là vers le plan et vers le monde. */
interface Repere {
  readonly versPlan: (a: number, b: number) => P2;
  readonly depuisPlan: (p: P2) => { readonly a: number; readonly b: number };
}

/** Obstacles : boîtes (en plan, dans le repère a / b) des objets de la base et de la variante active qui traversent le dessus du pan. */
function obstacles(m: Modele, d: DessusPan, r: Repere): { readonly id: Id; readonly a0: number; readonly a1: number; readonly b0: number; readonly b1: number }[] {
  m = modeleCompte(m);
  const solaire = baliseSolaire(m);
  const out: { id: Id; a0: number; a1: number; b0: number; b1: number }[] = [];
  for (const o of Object.values(m.racine.occurrences)) {
    if (o.id === d.toiture.occurrence || o.masquee || (solaire && o.balise === solaire)) continue;
    const b = boiteMonde(m, o.id);
    if (!b) continue;
    const rect: P2[] = [
      { x: b.min.x, y: b.min.y },
      { x: b.max.x, y: b.min.y },
      { x: b.max.x, y: b.max.y },
      { x: b.min.x, y: b.max.y },
    ];
    if (!recouvrement(rect, d.pan)) continue;
    const zs = rect.map(d.z);
    if (!(b.max.z > Math.min(...zs) + 1e-4 && b.min.z < Math.max(...zs) + 1e-4)) continue;
    const ab = rect.map((p) => r.depuisPlan(p));
    out.push({ id: o.id, a0: Math.min(...ab.map((q) => q.a)), a1: Math.max(...ab.map((q) => q.a)), b0: Math.min(...ab.map((q) => q.b)), b1: Math.max(...ab.map((q) => q.b)) });
  }
  return out;
}

/** Aperçu du calepinage (rien n'est écrit) : panneaux gardés, panneaux retirés par un obstacle, totaux ; ou le refus. */
export function apercuPanneaux(m: Modele, s: SaisiePanneaux): ApercuPanneaux | ErreurPanneaux {
  const d = dessusPan(m, s.toiture, s.pan);
  if (typeof d === "string") return d;
  const e = controler(s);
  if (e) return e;
  const largeur = s.largeur!;
  const longueur = s.longueur!;
  const marge = s.marge!;
  const joint = s.joint!;
  const recul = s.recul!;
  // Côté le long de l'égout (ou de la rangée) et côté qui monte.
  const travers = s.orientation === "portrait" ? largeur : longueur;
  const monte = s.orientation === "portrait" ? longueur : largeur;
  const c = d.pan.reduce((a, q) => ({ x: a.x + q.x / d.pan.length, y: a.y + q.y / d.pan.length }), { x: 0, y: 0 });
  let repere: Repere;
  /** Profondeur en plan d'un panneau le long de b, montée verticale de son bord haut, pas entre deux rangées. */
  let profondeurPlan: number;
  let pas: number;
  let rangees: ApercuPanneaux["rangees"] = null;
  let k = 1;
  let leve = 0;
  if (d.montee) {
    // Pan en pente : b est la longueur vraie mesurée dans le plan du pan, depuis le centre.
    const sv = d.montee;
    const av = { x: sv.y, y: -sv.x };
    k = Math.sqrt(1 + d.tangente * d.tangente);
    repere = {
      versPlan: (a, b) => ({ x: c.x + av.x * a + sv.x * (b / k), y: c.y + av.y * a + sv.y * (b / k) }),
      depuisPlan: (p) => ({ a: (p.x - c.x) * av.x + (p.y - c.y) * av.y, b: ((p.x - c.x) * sv.x + (p.y - c.y) * sv.y) * k }),
    };
    profondeurPlan = monte;
    pas = monte + joint;
  } else {
    // Toiture plate : rangées tournées vers l'équateur, espacées d'après le soleil de midi du solstice d'hiver.
    if (!fini(s.inclinaison) || s.inclinaison < 0 || s.inclinaison >= 90) return "inclinaison";
    const em = m.annotations?.reglages?.emplacement;
    if (!em || !Number.isFinite(em.latitude)) return "emplacement";
    const nordSud = em.latitude >= 0;
    const h = positionSoleil({ annee: ANNEE_SOLSTICE, mois: nordSud ? 12 : 6, jour: 21, heure: 12, latitude: em.latitude }).hauteur;
    const i = s.inclinaison * RAD;
    if (s.inclinaison > 0 && !(h > 0.5)) return "soleil";
    const n = directionNord(em.nord);
    const pole = nordSud ? { x: n.x, y: n.y } : { x: -n.x, y: -n.y };
    const est = { x: pole.y, y: -pole.x };
    repere = {
      versPlan: (a, b) => ({ x: c.x + est.x * a + pole.x * b, y: c.y + est.y * a + pole.y * b }),
      depuisPlan: (p) => ({ a: (p.x - c.x) * est.x + (p.y - c.y) * est.y, b: (p.x - c.x) * pole.x + (p.y - c.y) * pole.y }),
    };
    profondeurPlan = monte * Math.cos(i);
    leve = monte * Math.sin(i);
    const libre = s.inclinaison > 0 ? leve / Math.tan(h * RAD) : 0;
    pas = profondeurPlan + Math.max(libre, joint);
    rangees = { nombre: 0, soleil: arrondi(h), jour: nordSud ? "21-decembre" : "21-juin", latitude: em.latitude, entraxe: arrondi(pas), libre: arrondi(pas - profondeurPlan) };
  }
  const ab = d.pan.map((p) => repere.depuisPlan(p));
  const polyAB: P2[] = ab.map((q) => ({ x: q.a, y: q.b }));
  const a0 = Math.min(...ab.map((q) => q.a));
  const a1 = Math.max(...ab.map((q) => q.a));
  const b0 = Math.min(...ab.map((q) => q.b));
  const b1 = Math.max(...ab.map((q) => q.b));
  const na = Math.floor((a1 - a0 - 2 * marge + joint) / (travers + joint) + 1e-9);
  const nb = Math.floor((b1 - b0 - 2 * marge - profondeurPlan) / pas + 1e-9) + 1;
  if (na < 1 || nb < 1) return "vide";
  if (na * nb > PANNEAUX_MAX) return "trop";
  const obs = obstacles(m, d, repere);
  // Lucarnes et panneaux sont des rectangles dans ces axes de pan. Les intervalles détectent
  // aussi un recouvrement exact des bords (qu'un test d'intersection stricte peut manquer).
  const ouvertures = ouverturesDuPan(d.toiture, s.pan).map((o) => {
    const points = o.map(repere.depuisPlan);
    return { a0: Math.min(...points.map((p) => p.a)), a1: Math.max(...points.map((p) => p.a)),
      b0: Math.min(...points.map((p) => p.b)), b1: Math.max(...points.map((p) => p.b)) };
  });
  const recouvre = (o: { a0: number; a1: number; b0: number; b1: number }, a: number, b: number) =>
    a < o.a1 + recul - 1e-9 && a + travers > o.a0 - recul + 1e-9 &&
    b < o.b1 + recul - 1e-9 && b + profondeurPlan > o.b0 - recul + 1e-9;
  const touches = new Set<Id>();
  const panneaux: CoinsPanneau[] = [];
  const retires: CoinsPanneau[] = [];
  const lignes = new Set<number>();
  // Dans le monde : (a, b) en plan, puis l'altitude du dessus (bord haut levé d'une rangée inclinée).
  const monde = (a: number, b: number, haut: boolean): Vec3 => {
    const p = repere.versPlan(a, b);
    return { x: p.x, y: p.y, z: d.z(p) + (haut ? leve : 0) };
  };
  for (let j = 0; j < nb; j++) {
    const bb = b0 + marge + j * pas;
    for (let i = 0; i < na; i++) {
      const aa = a0 + marge + i * (travers + joint);
      const coinsAB: P2[] = [
        { x: aa, y: bb },
        { x: aa + travers, y: bb },
        { x: aa + travers, y: bb + profondeurPlan },
        { x: aa, y: bb + profondeurPlan },
      ];
      if (!empreinteAvecMarge(coinsAB, polyAB, marge)) continue;
      const coins: CoinsPanneau = [monde(aa, bb, false), monde(aa + travers, bb, false), monde(aa + travers, bb + profondeurPlan, true), monde(aa, bb + profondeurPlan, true)];
      const gene = obs.filter((o) => recouvre(o, aa, bb));
      if (gene.length || ouvertures.some((o) => recouvre(o, aa, bb))) {
        gene.forEach((o) => touches.add(o.id));
        retires.push(coins);
      } else {
        panneaux.push(coins);
        lignes.add(j);
      }
    }
  }
  if (!panneaux.length) return "vide";
  const pente = d.montee ? arrondi(Math.atan(d.tangente) / RAD) : 0;
  return {
    type: d.montee ? "pente" : "plate",
    pente,
    panneaux,
    retires,
    obstacles: [...touches],
    surface: arrondi(panneaux.length * largeur * longueur),
    fixations: panneaux.length * s.fixations!,
    rangees: rangees ? { ...rangees, nombre: lignes.size } : null,
  };
}

/** Texte d'un nombre pour le nom de la définition (« 1,13 »). */
const nombreNom = (v: number) => (Math.round(v * 1000) / 1000).toString().replace(".", ",");

/**
 * Pose le calepinage en un pas : une définition « Panneau solaire L x l » (rectangle du panneau) et une occurrence par
 * panneau, balisées « Solaire » (balise reprise par son nom, sinon créée avec la couleur fournie par l'interface) et
 * rattachées au niveau de la toiture.
 */
export function poserPanneaux(m: Modele, s: SaisiePanneaux, couleurBalise: string): { readonly ok: true; readonly modele: Modele; readonly occurrences: readonly Id[]; readonly definition: Id; readonly apercu: ApercuPanneaux } | { readonly ok: false; readonly erreur: ErreurPanneaux } {
  const ap = apercuPanneaux(m, s);
  if (typeof ap === "string") return { ok: false, erreur: ap };
  if (!/^#[0-9a-f]{6}$/i.test(couleurBalise)) throw new RangeError("Couleur de balise invalide (#rrggbb).");
  const t = m.annotations!.toitures![s.toiture]!;
  const niveau = m.racine.occurrences[t.occurrence]?.niveau ?? null;
  let modele = m;
  let balise = baliseSolaire(modele);
  if (!balise) {
    let id = "" as Id;
    modele = modifierAnnotations(modele, (a, nouvel) => {
      id = nouvel("b");
      a.balises[id] = { id, nom: NOM_BALISE_SOLAIRE, couleur: couleurBalise.toLowerCase(), visible: true };
    }).modele;
    balise = id;
  }
  // Définition : le panneau dans son repère (x le long du bord bas, y vers le haut du panneau, z sa normale).
  const [p0, p1, , p3] = ap.panneaux[0]!;
  const lx = Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
  const ly = Math.hypot(p3.x - p0.x, p3.y - p0.y, p3.z - p0.z);
  const g = creerGroupeDepuisFaces(
    modele,
    [
      [
        [
          { x: 0, y: 0, z: 0 },
          { x: lx, y: 0, z: 0 },
          { x: lx, y: ly, z: 0 },
          { x: 0, y: ly, z: 0 },
        ],
      ],
    ],
    { genre: "composant", nom: `Panneau solaire ${nombreNom(s.largeur!)} x ${nombreNom(s.longueur!)}` },
  );
  const { [g.occurrence]: _o, ...autres } = g.modele.racine.occurrences;
  const occurrences: Record<Id, (typeof autres)[Id]> = { ...autres };
  let prochain = g.modele.prochainId;
  const ids: Id[] = [];
  for (const [a, b, , dd] of ap.panneaux) {
    const u = { x: (b.x - a.x) / lx, y: (b.y - a.y) / lx, z: (b.z - a.z) / lx };
    const v = { x: (dd.x - a.x) / ly, y: (dd.y - a.y) / ly, z: (dd.z - a.z) / ly };
    const n = { x: u.y * v.z - u.z * v.y, y: u.z * v.x - u.x * v.z, z: u.x * v.y - u.y * v.x };
    const T: Matrice4 = [u.x, v.x, n.x, a.x, u.y, v.y, n.y, a.y, u.z, v.z, n.z, a.z, 0, 0, 0, 1];
    const id = `o${prochain++}`;
    occurrences[id] = { id, definition: g.definition, transformation: T };
    ids.push(id);
  }
  modele = { ...g.modele, prochainId: prochain, racine: { ...g.modele.racine, occurrences } };
  modele = baliserOccurrences(modele, ids, balise).modele;
  if (niveau) modele = rattacherOccurrencesNiveau(modele, ids, niveau).modele;
  return { ok: true, modele, occurrences: ids, definition: g.definition, apercu: ap };
}
