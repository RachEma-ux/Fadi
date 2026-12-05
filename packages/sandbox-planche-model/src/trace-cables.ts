/**
 * Tracer les câbles (famille F21, lot 2 ; maquettes `analyses/familles/F21-Reseaux/maquettes/f21-lot2a-tracer-cable.png`
 * et `f21-lot2b-cables-circuit.png`, validation n° 102 du 05.12.2026). Pur : ni React, ni DOM.
 *
 * Un câble va d'un appareil de départ à un appareil d'arrivée, sur un circuit. Son chemin est calculé :
 * - montée (ou descente) verticale depuis le centre de l'appareil de départ jusqu'au **passage**, à une retombée saisie
 *   sous le plafond ;
 * - passage horizontal en plan, en L : le premier tronçon suit le mur de l'appareil de départ (l'axe x hors mur), sauf si
 *   des coins ont été glissés à la main ; ils sont alors gardés tels quels ;
 * - descente verticale jusqu'au centre de l'appareil d'arrivée.
 *
 * Plafond : celui du local de l'appareil de départ (hauteur déclarée ou mesurée, sinon hauteur de l'étage du local), sinon
 * celui du local de l'arrivée, sinon la hauteur de l'étage où se trouve l'appareil de départ. Sans rien de cela, le tracé
 * est refusé (« sans-plafond »). Aucune retombée, réserve, section ni règle de pose n'est fournie (règle D-180) : la
 * réserve vide reste « non saisie ». Le câble suit ses appareils (`suivreCables`) ; un câble dont un appareil a disparu ou
 * perdu sa place garde son dernier chemin et est signalé (`cablesSansAppareil`).
 */
import { localSous, positionAppareil } from "./appareils-electriques.js";
import { type Id, type Modele, modifierAnnotations } from "./geometrie-libre.js";
import { mesurerLocal } from "./locaux.js";
import { niveauxTries } from "./niveaux.js";
import { type AppareilElectrique, type CableElectrique, COINS_CABLE_MAX, assurerBaliseElectricite } from "./reseaux-electriques.js";
import type { Vec3 } from "./vecteur.js";

export type P2Cable = { readonly x: number; readonly y: number };
export type ErreurCable = "circuit" | "depart" | "arrivee" | "meme-appareil" | "sans-place" | "sans-plafond" | "passage" | "reserve" | "coins" | "absent";

export interface SaisieCable {
  readonly circuit: Id | null;
  readonly depart: Id;
  readonly arrivee: Id;
  /** Retombée du passage sous le plafond (m, ≥ 0). */
  readonly passage: number;
  /** Réserve saisie (m, ≥ 0) ; `null` = non saisie. */
  readonly reserve: number | null;
  /** Coins glissés (plan) ; `null` = coin calculé. */
  readonly coins: readonly P2Cable[] | null;
}

export interface ApercuCable {
  readonly chemin: readonly Vec3[];
  /** Coins du passage en plan (glissés, ou calculés) : les poignées. */
  readonly coins: readonly P2Cable[];
  /** Les coins ont été glissés à la main. */
  readonly manuel: boolean;
  /** Longueur du chemin seul (m). */
  readonly trace: number;
  /** Longueur du chemin plus la réserve saisie (m). */
  readonly total: number;
  readonly plafond: { readonly z: number; readonly origine: "declaree" | "mesuree" | "etage"; readonly depuis: "depart" | "arrivee" | "etage" };
  /** Altitude du passage horizontal. */
  readonly zPassage: number;
}

const EPS = 1e-9;
const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** Local d'un appareil : celui lu à la pose s'il existe encore, sinon celui sous un point juste devant sa face. */
function localDe(m: Modele, a: AppareilElectrique, centre: Vec3, normale: Vec3) {
  const lu = a.local ? m.annotations?.locaux?.[a.local] : undefined;
  if (lu) return lu;
  return localSous(m, { x: centre.x + normale.x * 0.05, y: centre.y + normale.y * 0.05, z: centre.z }) ?? localSous(m, centre);
}

/** Plafond lu dans le local d'un appareil : altitude du sol du local plus sa hauteur (déclarée, mesurée, sinon d'étage). */
function plafondDuLocal(m: Modele, a: AppareilElectrique, centre: Vec3, normale: Vec3): { readonly z: number; readonly sol: number; readonly origine: "declaree" | "mesuree" | "etage" } | null {
  const l = localDe(m, a, centre, normale);
  if (!l) return null;
  const mes = mesurerLocal(m, l);
  if (mes.etat !== "ferme" || mes.altitude === null) return null;
  const H = mes.hauteur ?? mes.niveau?.hauteur ?? null;
  if (H === null || !(H > 0)) return null;
  return { z: mes.altitude + H, sol: mes.altitude, origine: mes.hauteur !== null ? (mes.origineHauteur ?? "declaree") : "etage" };
}

/** Étage où se trouve un point : le plus haut niveau dont l'altitude est sous le point et dont la hauteur le contient. */
function etageDe(m: Modele, p: Vec3): { readonly z: number; readonly sol: number } | null {
  const n = niveauxTries(m).find((x) => x.altitude <= p.z + 1e-6 && x.altitude + x.hauteur > p.z + 1e-6);
  return n && n.hauteur > 0 ? { z: n.altitude + n.hauteur, sol: n.altitude } : null;
}

/** Coin calculé du passage en L : le premier tronçon suit la direction `u` (mur du départ, sinon x). */
export function coinsCalcules(S: P2Cable, E: P2Cable, u: P2Cable): P2Cable[] {
  const n = Math.hypot(u.x, u.y);
  const ux = n > EPS ? u.x / n : 1;
  const uy = n > EPS ? u.y / n : 0;
  const dx = E.x - S.x;
  const dy = E.y - S.y;
  const t = dx * ux + dy * uy;
  const C = { x: S.x + ux * t, y: S.y + uy * t };
  if (Math.abs(t) < 1e-6 || Math.hypot(E.x - C.x, E.y - C.y) < 1e-6) return [];
  return [C];
}

const longueur = (c: readonly Vec3[]): number => {
  let l = 0;
  for (let i = 1; i < c.length; i++) l += Math.hypot(c[i]!.x - c[i - 1]!.x, c[i]!.y - c[i - 1]!.y, c[i]!.z - c[i - 1]!.z);
  return l;
};

/** Aperçu d'un câble (rien n'est écrit) : chemin, poignées, longueurs et plafond retenus ; ou le motif du refus. */
export function apercuCable(m: Modele, s: SaisieCable): ApercuCable | ErreurCable {
  if (s.circuit === null || !m.annotations?.circuits?.[s.circuit]) return "circuit";
  const a = m.annotations?.appareils?.[s.depart];
  if (!a) return "depart";
  const b = m.annotations?.appareils?.[s.arrivee];
  if (!b) return "arrivee";
  if (a.id === b.id) return "meme-appareil";
  if (!fini(s.passage) || s.passage < 0) return "passage";
  if (s.reserve !== null && !(fini(s.reserve) && s.reserve >= 0)) return "reserve";
  if (s.coins !== null && (s.coins.length > COINS_CABLE_MAX || !s.coins.every((c) => fini(c.x) && fini(c.y)))) return "coins";
  const pa = positionAppareil(m, a);
  const pb = positionAppareil(m, b);
  if (!pa || !pb) return "sans-place";
  const pDepart = plafondDuLocal(m, a, pa.centre, pa.normale);
  const pArrivee = pDepart ? null : plafondDuLocal(m, b, pb.centre, pb.normale);
  const pEtage = pDepart || pArrivee ? null : etageDe(m, pa.centre);
  const plafond = pDepart ? { ...pDepart, depuis: "depart" as const } : pArrivee ? { ...pArrivee, depuis: "arrivee" as const } : pEtage ? { ...pEtage, origine: "etage" as const, depuis: "etage" as const } : null;
  if (!plafond) return "sans-plafond";
  const zp = plafond.z - s.passage;
  if (zp <= plafond.sol + 1e-6) return "passage";
  const S = { x: pa.centre.x, y: pa.centre.y };
  const E = { x: pb.centre.x, y: pb.centre.y };
  const coins = s.coins ?? coinsCalcules(S, E, a.support !== null ? { x: pa.u.x, y: pa.u.y } : { x: 1, y: 0 });
  const brut: Vec3[] = [pa.centre, { ...S, z: zp }, ...coins.map((c) => ({ x: c.x, y: c.y, z: zp })), { ...E, z: zp }, pb.centre];
  const chemin: Vec3[] = [];
  for (const p of brut) {
    const q = chemin[chemin.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > 1e-9) chemin.push(p);
  }
  if (chemin.length < 2) chemin.push(pb.centre);
  const trace = longueur(chemin);
  return { chemin, coins, manuel: s.coins !== null, trace, total: trace + (s.reserve ?? 0), plafond: { z: plafond.z, origine: plafond.origine, depuis: plafond.depuis }, zPassage: zp };
}

export type ResultatCable = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurCable };

/** Pose un câble (un pas) ; la balise « Électricité » est posée d'office. */
export function poserCable(m: Modele, s: SaisieCable, couleurBalise: string): ResultatCable {
  const ap = apercuCable(m, s);
  if (typeof ap === "string") return { ok: false, erreur: ap };
  const b = assurerBaliseElectricite(m, couleurBalise);
  let id = "" as Id;
  const modele = modifierAnnotations(b.modele, (x, nouvel) => {
    id = nouvel("k");
    x.cables[id] = { id, circuit: s.circuit!, depart: s.depart, arrivee: s.arrivee, chemin: ap.chemin, reserve: s.reserve, passage: s.passage, coins: s.coins, balise: b.id };
  }).modele;
  return { ok: true, modele, id };
}

/** Saisie d'un câble posé (pour le rouvrir et le modifier). */
export const saisieDuCable = (c: CableElectrique): SaisieCable => ({ circuit: c.circuit, depart: c.depart, arrivee: c.arrivee, passage: c.passage, reserve: c.reserve, coins: c.coins });

/** Modifie passage, réserve, coins ou circuit d'un câble (un pas) ; le chemin est recalculé. */
export function modifierCable(m: Modele, id: Id, v: Partial<Pick<SaisieCable, "passage" | "reserve" | "coins" | "circuit">>): ResultatCable {
  const c = m.annotations?.cables?.[id];
  if (!c) return { ok: false, erreur: "absent" };
  const s: SaisieCable = { ...saisieDuCable(c), ...v };
  const ap = apercuCable(m, s);
  if (typeof ap === "string") return { ok: false, erreur: ap };
  return { ok: true, modele: modifierAnnotations(m, (x) => void (x.cables[id] = { ...c, circuit: s.circuit!, passage: s.passage, reserve: s.reserve, coins: s.coins, chemin: ap.chemin })).modele, id };
}

/** Supprime un câble (un pas). */
export function supprimerCable(m: Modele, id: Id): ResultatCable {
  if (!m.annotations?.cables?.[id]) return { ok: false, erreur: "absent" };
  return { ok: true, modele: modifierAnnotations(m, (x) => void delete x.cables[id]).modele, id };
}

/** Câbles d'un circuit, dans l'ordre des repères de départ puis d'arrivée. */
export function cablesDuCircuit(m: Modele, circuit: Id): readonly CableElectrique[] {
  const rep = (id: Id) => m.annotations?.appareils?.[id]?.repere ?? "";
  return Object.values(m.annotations?.cables ?? {})
    .filter((c) => c.circuit === circuit)
    .sort((a, b) => rep(a.depart).localeCompare(rep(b.depart), "fr", { numeric: true }) || rep(a.arrivee).localeCompare(rep(b.arrivee), "fr", { numeric: true }) || (a.id < b.id ? -1 : 1));
}

/** Câbles dont un appareil a disparu ou perdu sa place : signalés, chemin gardé, jamais refait au jugé. */
export function cablesSansAppareil(m: Modele): readonly CableElectrique[] {
  return Object.values(m.annotations?.cables ?? {}).filter((c) => {
    const a = m.annotations?.appareils?.[c.depart];
    const b = m.annotations?.appareils?.[c.arrivee];
    return !a || !b || !positionAppareil(m, a) || !positionAppareil(m, b);
  });
}

const memeChemin = (a: readonly Vec3[], b: readonly Vec3[]): boolean => a.length === b.length && a.every((p, i) => Math.abs(p.x - b[i]!.x) < 1e-9 && Math.abs(p.y - b[i]!.y) < 1e-9 && Math.abs(p.z - b[i]!.z) < 1e-9);

/**
 * Après une opération : chaque câble refait son chemin depuis ses appareils (déplacés avec leur mur, mur scindé ou joint,
 * plafond changé), en gardant ses coins glissés. Un câble dont le chemin ne peut plus être calculé garde le sien. Rend le
 * modèle inchangé (même objet) s'il n'y a rien à refaire.
 */
export function suivreCables(m: Modele): Modele {
  const changes: CableElectrique[] = [];
  for (const c of Object.values(m.annotations?.cables ?? {})) {
    const ap = apercuCable(m, saisieDuCable(c));
    if (typeof ap === "string" || memeChemin(ap.chemin, c.chemin)) continue;
    changes.push({ ...c, chemin: ap.chemin });
  }
  if (!changes.length) return m;
  return modifierAnnotations(m, (x) => {
    for (const c of changes) x.cables[c.id] = c;
  }).modele;
}

/** Appareil visé par un rayon : le plus proche du rayon à `rayonMax` près, puis le plus proche de l'œil ; `null` sinon. */
export function appareilSousRayon(m: Modele, rayon: { readonly origine: Vec3; readonly direction: Vec3 }, rayonMax: number, visibles?: (a: AppareilElectrique) => boolean): Id | null {
  const d = rayon.direction;
  const n = Math.hypot(d.x, d.y, d.z) || 1;
  let meilleur: { id: Id; ecart: number; t: number } | null = null;
  for (const a of Object.values(m.annotations?.appareils ?? {})) {
    if (visibles && !visibles(a)) continue;
    const p = positionAppareil(m, a);
    if (!p) continue;
    const v = { x: p.centre.x - rayon.origine.x, y: p.centre.y - rayon.origine.y, z: p.centre.z - rayon.origine.z };
    const t = (v.x * d.x + v.y * d.y + v.z * d.z) / n;
    if (t < 0) continue;
    const ecart = Math.sqrt(Math.max(0, v.x * v.x + v.y * v.y + v.z * v.z - t * t));
    if (ecart > rayonMax) continue;
    if (!meilleur || ecart < meilleur.ecart - 1e-9 || (Math.abs(ecart - meilleur.ecart) <= 1e-9 && t < meilleur.t)) meilleur = { id: a.id, ecart, t };
  }
  return meilleur?.id ?? null;
}
