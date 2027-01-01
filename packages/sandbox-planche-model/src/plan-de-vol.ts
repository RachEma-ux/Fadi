/**
 * Plan de vol de la présentation 3D (cas 4 du catalogue, lot C2, volet P, étape 1 ; « C2 Note 1 », accord du maître
 * d'ouvrage du 29.11.2026, 22 h 31). Pur : ni React, ni DOM, ni Three.js.
 *
 * Le plan de vol est la suite des plans de caméra d'une présentation : une **progression** unique de 0 à 1 (défilement,
 * doigt, boutons, clavier) parcourt les plans, chacun occupant une plage proportionnelle à sa durée. Il est **calculé
 * depuis le modèle**, jamais inventé :
 * - « Arrivée » : orbite au sud-ouest de la boîte du dessin ;
 * - « Approche de l'entrée » : vers la porte d'entrée, côté extérieur (une seule porte : elle ; plusieurs : à désigner) ;
 * - un plan par local fermé et nommé, niveau par niveau (altitude croissante), dans l'ordre des numéros ;
 * - « Passage : <niveau> » : plongée sur l'étage, à chaque changement de niveau ;
 * - « Vue d'ensemble » : recul au sud-est.
 * Un local dont le contour n'est pas fermé et horizontal, ou sans nom, est **sauté** et listé avec son motif. Au-delà de
 * `AVERTISSEMENT_SCENES` plans, la présentation est signalée lourde sur téléphone (décision du 29.11.2026).
 *
 * Le plan proposé n'est écrit dans le modèle qu'à l'acceptation (`accepterPlanDeVol`, un pas d'annulation) ; les
 * réglages (station, visée, durée) se font sur le brouillon, dans la vue.
 */
import type { BaieMur, Local, Mur, Niveau } from "./annotations.js";
import { type Id, type Modele, boiteOccurrence, modifierAnnotations, positionsFace } from "./geometrie-libre.js";
import { mesurerLocal, locauxTries } from "./locaux.js";
import { baseDesBaies, mursDuModele, segmentDeBaie } from "./murs.js";
import { niveauxTries } from "./niveaux.js";
import { localNonCompte, modeleCompte } from "./variantes-vue.js";
import { type Vec3, add, dist, scale, sub, v3 } from "./vecteur.js";

/** « scene » (A16a) : plan ajouté dans le designer depuis une scène de « Mes scènes » (F14), `ref` = la scène. */
export type NaturePlanVol = "arrivee" | "entree" | "local" | "niveau" | "ensemble" | "scene";

/** Porte d'entrée : baie d'un mur. */
export interface EntreeVol {
  readonly mur: Id;
  readonly baie: Id;
}

/** Un plan du vol : caméra (station et visée, repère du dessin), durée relative, texte libre facultatif. */
export interface PlanVol {
  readonly nature: NaturePlanVol;
  /** Local (« local »), niveau (« niveau »), scène de « Mes scènes » (« scene ») ; absent sinon. */
  readonly ref?: Id;
  /** Porte (« entree »). */
  readonly entree?: EntreeVol;
  readonly position: Vec3;
  readonly cible: Vec3;
  /** Durée relative (> 0) : la plage du plan est sa part du total. */
  readonly duree: number;
  /** Texte libre court de la scène (étape 3 du volet P) ; absent = aucun. */
  readonly texte?: string;
  /** (PL1-221) Verticales droites, reprises de la scène ; absent = perspective ordinaire. */
  readonly verticales?: true;
}

export interface PlanDeVol {
  readonly plans: readonly PlanVol[];
  /** Champ de vision vertical de la caméra (degrés). */
  readonly champDeVision: number;
}

export type MotifSaute = "contour-ouvert" | "non-horizontal" | "sans-nom" | "sans-porte" | "plusieurs-portes";
export interface PlanSaute {
  readonly nature: "local" | "entree";
  readonly ref?: Id;
  readonly motif: MotifSaute;
}

export interface PropositionPlanDeVol {
  readonly plan: PlanDeVol;
  readonly sautes: readonly PlanSaute[];
}

/** Au-delà, la présentation est signalée lourde sur téléphone (décision du maître d'ouvrage, 29.11.2026). */
export const AVERTISSEMENT_SCENES = 20;
/** Choix Fadi (réglables par la personne) : hauteur des yeux, champ de vision, retrait de la station dans le local. */
export const HAUTEUR_YEUX = 1.55;
export const HAUTEUR_VISEE = 1.1;
export const CHAMP_PRESENTATION = 50;
const RETRAIT = 0.5;
/** Part minimale d'un plan dans la progression, quand on règle une durée sur la frise. */
export const PART_MINIMALE = 0.02;
export const TEXTE_PLAN_MAX = 280;
const DUREES: Readonly<Record<Exclude<NaturePlanVol, "scene">, number>> = { arrivee: 2, entree: 1.5, local: 1, niveau: 1.5, ensemble: 1.5 };

// ------------------------------------------------------------------------------------------------ Lecture du modèle

/** Boîte 3D du dessin (sommets de la racine et occurrences), sinon `null`. */
export function boiteDuDessin(m: Modele): { readonly min: Vec3; readonly max: Vec3 } | null {
  let min = v3(Infinity, Infinity, Infinity);
  let max = v3(-Infinity, -Infinity, -Infinity);
  const point = (p: Vec3): void => {
    min = v3(Math.min(min.x, p.x), Math.min(min.y, p.y), Math.min(min.z, p.z));
    max = v3(Math.max(max.x, p.x), Math.max(max.y, p.y), Math.max(max.z, p.z));
  };
  for (const s of Object.values(m.racine.sommets)) point(s.position);
  for (const o of Object.keys(m.racine.occurrences)) {
    const b = boiteOccurrence(m, o);
    if (b) {
      point(b.min);
      point(b.max);
    }
  }
  return Number.isFinite(min.x) ? { min, max } : null;
}

/** Portes (genre « porte ») des murs du modèle, dans l'ordre des murs puis des distances. */
export function portesDuModele(m: Modele): { readonly mur: Mur; readonly baie: BaieMur }[] {
  const r: { mur: Mur; baie: BaieMur }[] = [];
  for (const w of mursDuModele(m)) for (const b of [...(w.baies ?? [])].sort((x, y) => x.distance - y.distance)) if (b.genre === "porte") r.push({ mur: w, baie: b });
  return r;
}

/** Centre de la porte (pied, repère du dessin) et normale horizontale tournée vers l'extérieur (loin du centre donné). */
export function centrePorte(m: Modele, e: EntreeVol, centreDessin: Vec3): { readonly pied: Vec3; readonly normale: Vec3 } | null {
  const w = mursDuModele(m).find((x) => x.id === e.mur);
  const b = w?.baies?.find((x) => x.id === e.baie);
  if (!w || !b) return null;
  const s = segmentDeBaie(w, b.distance, b.largeur);
  if (!s) return null;
  const t = (s.s0 + s.s1) / 2;
  const z = baseDesBaies(m, w).z + b.allege;
  const pied = v3(s.a.x + s.u.x * t, s.a.y + s.u.y * t, z);
  let n = v3(-s.u.y, s.u.x, 0);
  if ((pied.x - centreDessin.x) * n.x + (pied.y - centreDessin.y) * n.y < 0) n = scale(n, -1);
  return { pied, normale: n };
}

export function dansPolygone(x: number, y: number, p: readonly Vec3[]): boolean {
  let dedans = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!;
    const b = p[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}

/**
 * Caméra d'un local : station à hauteur des yeux près d'un sommet du contour (retirée vers le centre, dans la face), la
 * plus éloignée du centre (vue la plus profonde) ; à égalité, la plus proche de la station précédente. Visée à travers
 * le centre, vers le côté opposé.
 */
function cameraDuLocal(m: Modele, l: Local, precedente: Vec3 | null): { position: Vec3; cible: Vec3 } | null {
  const mesure = mesurerLocal(m, l);
  const f = m.racine.faces[l.face];
  if (mesure.etat !== "ferme" || !f || !mesure.centre || mesure.altitude === null) return null;
  const pos = positionsFace(m.racine, f);
  const c = mesure.centre;
  const z = mesure.altitude;
  const candidats = pos.exterieur
    .map((p) => {
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < 1e-9) return null;
      const k = Math.min(RETRAIT, d / 2) / d;
      return v3(p.x + (c.x - p.x) * k, p.y + (c.y - p.y) * k, z + HAUTEUR_YEUX);
    })
    .filter((p): p is Vec3 => p !== null && dansPolygone(p.x, p.y, pos.exterieur) && !pos.trous.some((t) => dansPolygone(p.x, p.y, t)));
  const centreYeux = v3(c.x, c.y, z + HAUTEUR_YEUX);
  if (candidats.length === 0) return { position: centreYeux, cible: v3(c.x + 1, c.y, z + HAUTEUR_VISEE) };
  const loin = (p: Vec3) => Math.hypot(p.x - c.x, p.y - c.y);
  candidats.sort((a, b) => loin(b) - loin(a) || (precedente ? dist(a, precedente) - dist(b, precedente) : 0));
  const p = candidats[0]!;
  return { position: p, cible: v3(2 * c.x - p.x, 2 * c.y - p.y, z + HAUTEUR_VISEE) };
}

// ------------------------------------------------------------------------------------------------ Proposition

/**
 * Plan de vol proposé depuis le modèle. `entree` désigne la porte d'entrée quand le modèle en a plusieurs. Un modèle
 * vide donne un plan sans plan (rien à présenter). Seuls la base et la variante active y entrent.
 */
export function proposerPlanDeVol(m: Modele, options: { readonly entree?: EntreeVol } = {}): PropositionPlanDeVol {
  m = modeleCompte(m);
  const boite = boiteDuDessin(m);
  const sautes: PlanSaute[] = [];
  if (!boite) return { plan: { plans: [], champDeVision: CHAMP_PRESENTATION }, sautes };
  const c = scale(add(boite.min, boite.max), 0.5);
  const taille = Math.max(dist(boite.min, boite.max), 1);
  const plans: PlanVol[] = [];
  plans.push({ nature: "arrivee", position: add(c, v3(-0.7 * taille, -0.85 * taille, 0.45 * taille)), cible: c, duree: DUREES.arrivee });

  // Porte d'entrée : désignée, sinon la seule porte du modèle.
  const portes = portesDuModele(m);
  const designee = options.entree && portes.some((p) => p.mur.id === options.entree!.mur && p.baie.id === options.entree!.baie) ? options.entree : null;
  const entree = designee ?? (portes.length === 1 ? { mur: portes[0]!.mur.id, baie: portes[0]!.baie.id } : null);
  const porte = entree ? centrePorte(m, entree, c) : null;
  if (entree && porte) {
    const position = add(porte.pied, add(scale(porte.normale, 6), v3(0, 0, HAUTEUR_YEUX)));
    plans.push({ nature: "entree", entree, position, cible: add(porte.pied, v3(0, 0, HAUTEUR_VISEE)), duree: DUREES.entree });
  } else sautes.push({ nature: "entree", motif: portes.length === 0 ? "sans-porte" : "plusieurs-portes" });

  // Locaux, niveau par niveau ; un passage à chaque changement de niveau (sauf le premier).
  const niveaux = niveauxTries(m);
  const parNiveau = new Map<Id | null, { local: Local; altitude: number }[]>();
  for (const l of locauxTries(m)) {
    const me = mesurerLocal(m, l);
    if (me.etat !== "ferme" || me.altitude === null) {
      sautes.push({ nature: "local", ref: l.id, motif: me.etat === "non-horizontal" ? "non-horizontal" : "contour-ouvert" });
      continue;
    }
    if (l.nom.trim() === "") {
      sautes.push({ nature: "local", ref: l.id, motif: "sans-nom" });
      continue;
    }
    const k = me.niveau?.id ?? null;
    parNiveau.set(k, [...(parNiveau.get(k) ?? []), { local: l, altitude: me.altitude }]);
  }
  const groupes = [...parNiveau.entries()].map(([niveau, locaux]) => ({ niveau: niveau ? (niveaux.find((n) => n.id === niveau) ?? null) : null, locaux, altitude: Math.min(...locaux.map((x) => x.altitude)) }));
  groupes.sort((a, b) => a.altitude - b.altitude);
  let precedente: Vec3 | null = plans[plans.length - 1]!.position;
  groupes.forEach((g, i) => {
    if (i > 0 && g.niveau) plans.push(planNiveau(g.niveau, c, taille));
    for (const { local } of g.locaux) {
      const cam = cameraDuLocal(m, local, precedente);
      if (!cam) continue;
      plans.push({ nature: "local", ref: local.id, position: cam.position, cible: cam.cible, duree: DUREES.local });
      precedente = cam.position;
    }
  });
  plans.push({ nature: "ensemble", position: add(c, v3(0.95 * taille, -0.75 * taille, 0.3 * taille)), cible: c, duree: DUREES.ensemble });
  return { plan: { plans, champDeVision: CHAMP_PRESENTATION }, sautes };
}

function planNiveau(n: Niveau, c: Vec3, taille: number): PlanVol {
  return { nature: "niveau", ref: n.id, position: v3(c.x, c.y - 0.75 * taille, n.altitude + 1.1 * taille), cible: v3(c.x, c.y, n.altitude), duree: DUREES.niveau };
}

// ------------------------------------------------------------------------------------------------ Progression

/** Plages [début, fin[ de chaque plan dans la progression 0 → 1. */
export function plagesDuPlan(p: PlanDeVol): { readonly debut: number; readonly fin: number }[] {
  const total = p.plans.reduce((s, x) => s + x.duree, 0);
  let cumul = 0;
  return p.plans.map((x) => {
    const debut = total > 0 ? cumul / total : 0;
    cumul += x.duree;
    return { debut, fin: total > 0 ? cumul / total : 0 };
  });
}

/** Plan affiché à la progression `t`. */
export function planALaProgression(p: PlanDeVol, t: number): number {
  const plages = plagesDuPlan(p);
  const u = Math.min(1, Math.max(0, t));
  const i = plages.findIndex((x) => u < x.fin);
  return i === -1 ? Math.max(0, plages.length - 1) : i;
}

/** Instant de passage par la station de chaque plan : 0 pour le premier, 1 pour le dernier, le milieu de la plage sinon. */
export function instantsDesStations(p: PlanDeVol): number[] {
  const plages = plagesDuPlan(p);
  return plages.map((x, i) => (i === 0 ? 0 : i === plages.length - 1 ? 1 : (x.debut + x.fin) / 2));
}

const adoucir = (u: number): number => u * u * (3 - 2 * u);

/**
 * Courbe entre p1 et p2 (Hermite, tangentes de Catmull-Rom), dont l'élan est borné : une station voisine très éloignée, comme
 * la vue du dessus d'un niveau, ne jette plus la caméra sous le sol ou hors du bâtiment entre deux pièces.
 * - à l'horizontale, l'élan ne dépasse pas la distance entre les deux stations ;
 * - en hauteur, la courbe ne sort jamais de l'intervalle entre les deux stations (élan dans le sens du trajet, au plus trois
 *   fois l'écart) : à hauteur égale, elle y reste.
 * La vitesse est nulle à chaque station (`adoucir`) : borner chaque tronçon à part ne crée pas d'à-coup.
 */
function courbeBornee(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, u: number): Vec3 {
  const corde = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const dz = p2.z - p1.z;
  const elan = (a: Vec3, b: Vec3): Vec3 => {
    const x = (b.x - a.x) / 2;
    const y = (b.y - a.y) / 2;
    const z = (b.z - a.z) / 2;
    const k = Math.min(1, corde / Math.max(Math.hypot(x, y), 1e-12));
    return v3(x * k, y * k, z * dz > 0 ? Math.sign(dz) * Math.min(Math.abs(z), 3 * Math.abs(dz)) : 0);
  };
  const m1 = elan(p0, p2);
  const m2 = elan(p1, p3);
  const u2 = u * u;
  const u3 = u2 * u;
  // Écrite depuis p1 : à hauteur égale, aucun arrondi ne fait bouger la hauteur.
  const h = (a: number, b: number, da: number, db: number) => a + (b - a) * (3 * u2 - 2 * u3) + da * (u3 - 2 * u2 + u) + db * (u3 - u2);
  return v3(h(p1.x, p2.x, m1.x, m2.x), h(p1.y, p2.y, m1.y, m2.y), h(p1.z, p2.z, m1.z, m2.z));
}

/**
 * Caméra à la progression `t` : la station suit une courbe bornée qui passe par chaque station, adoucie à chaque
 * passage ; la visée glisse d'une visée à l'autre. `verticales` : part du redressement (0 à 1), absente sans lui.
 */
export function cameraALaProgression(p: PlanDeVol, t: number): { readonly position: Vec3; readonly cible: Vec3; readonly plan: number; readonly verticales?: number } | null {
  const n = p.plans.length;
  if (n === 0) return null;
  const u = Math.min(1, Math.max(0, t));
  const plan = planALaProgression(p, u);
  if (n === 1) return { position: p.plans[0]!.position, cible: p.plans[0]!.cible, plan, ...(p.plans[0]!.verticales ? { verticales: 1 } : {}) };
  const k = instantsDesStations(p);
  let i = 0;
  while (i < n - 2 && u > k[i + 1]!) i++;
  const larg = k[i + 1]! - k[i]!;
  const s = adoucir(larg > 1e-12 ? Math.min(1, Math.max(0, (u - k[i]!) / larg)) : 1);
  const pos = (j: number) => p.plans[Math.min(n - 1, Math.max(0, j))]!.position;
  const a = p.plans[i]!;
  const b = p.plans[i + 1]!;
  return { position: courbeBornee(pos(i - 1), pos(i), pos(i + 1), pos(i + 2), s), cible: add(a.cible, scale(sub(b.cible, a.cible), s)), plan, ...(a.verticales || b.verticales ? { verticales: (a.verticales ? 1 - s : 0) + (b.verticales ? s : 0) } : {}) };
}

/** Points de la trajectoire (pour la tracer dans la vue). */
export function trajectoire(p: PlanDeVol, pas = 24): Vec3[] {
  const n = p.plans.length;
  if (n < 2) return p.plans.map((x) => x.position);
  const r: Vec3[] = [];
  const pos = (j: number) => p.plans[Math.min(n - 1, Math.max(0, j))]!.position;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < pas; k++) r.push(courbeBornee(pos(i - 1), pos(i), pos(i + 1), pos(i + 2), k / pas));
  r.push(pos(n - 1));
  return r;
}

/** Amortissement exponentiel (lissage du défilement) : la valeur courante rejoint la visée, indépendamment de la cadence. */
export function amortir(courant: number, visee: number, dt: number, raideur = 8): number {
  return visee + (courant - visee) * Math.exp(-raideur * Math.max(0, dt));
}

/** Début du plan suivant (`sens` = 1) ou du précédent (−1) depuis la progression `t` (boutons et flèches du clavier). */
export function progressionVoisine(p: PlanDeVol, t: number, sens: 1 | -1): number {
  const k = instantsDesStations(p);
  if (k.length === 0) return 0;
  if (sens > 0) return k.find((x) => x > t + 1e-6) ?? 1;
  return [...k].reverse().find((x) => x < t - 1e-6) ?? 0;
}

// ------------------------------------------------------------------------------------------------ Réglages du brouillon

const remplacer = (p: PlanDeVol, i: number, f: (x: PlanVol) => PlanVol): PlanDeVol => ({ ...p, plans: p.plans.map((x, j) => (j === i ? f(x) : x)) });

/** Déplace la station d'un plan (la visée suit du même déplacement). */
export function deplacerStation(p: PlanDeVol, i: number, position: Vec3): PlanDeVol {
  return remplacer(p, i, (x) => ({ ...x, position, cible: add(x.cible, sub(position, x.position)) }));
}

/** Change la visée d'un plan. */
export function viserStation(p: PlanDeVol, i: number, cible: Vec3): PlanDeVol {
  return remplacer(p, i, (x) => ({ ...x, cible }));
}

/**
 * Déplace la séparation entre le plan `i − 1` et le plan `i` à la progression `t` : les deux durées changent, leur
 * somme et les autres plans restent ; chaque plan garde au moins `PART_MINIMALE` de la progression.
 */
export function reglerSeparation(p: PlanDeVol, i: number, t: number): PlanDeVol {
  if (i <= 0 || i >= p.plans.length) return p;
  const plages = plagesDuPlan(p);
  const total = p.plans.reduce((s, x) => s + x.duree, 0);
  const debut = plages[i - 1]!.debut;
  const fin = plages[i]!.fin;
  const u = Math.min(fin - PART_MINIMALE, Math.max(debut + PART_MINIMALE, t));
  if (!(u > debut && u < fin)) return p;
  const a = (u - debut) * total;
  const b = (fin - u) * total;
  return { ...p, plans: p.plans.map((x, j) => (j === i - 1 ? { ...x, duree: a } : j === i ? { ...x, duree: b } : x)) };
}

export function poserTextePlan(p: PlanDeVol, i: number, texte: string): PlanDeVol {
  const t = texte.trim().slice(0, TEXTE_PLAN_MAX);
  return remplacer(p, i, (x) => {
    const { texte: _ancien, ...reste } = x;
    return t ? { ...reste, texte: t } : reste;
  });
}

// ------------------------------------------------------------------------------------------------ Enregistrement

const estVec3 = (v: unknown): v is Vec3 => typeof v === "object" && v !== null && ["x", "y", "z"].every((k) => typeof (v as Record<string, unknown>)[k] === "number" && Number.isFinite((v as Record<string, number>)[k]));
const NATURES: readonly NaturePlanVol[] = ["arrivee", "entree", "local", "niveau", "ensemble", "scene"];

export function estPlanDeVol(v: unknown): v is PlanDeVol {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  if (typeof o["champDeVision"] !== "number" || !(o["champDeVision"] > 1 && o["champDeVision"] < 179)) return false;
  if (!Array.isArray(o["plans"])) return false;
  return o["plans"].every((x: unknown) => {
    if (typeof x !== "object" || x === null) return false;
    const q = x as Record<string, unknown>;
    if (!NATURES.includes(q["nature"] as NaturePlanVol)) return false;
    if (!estVec3(q["position"]) || !estVec3(q["cible"])) return false;
    if (typeof q["duree"] !== "number" || !(q["duree"] > 0) || !Number.isFinite(q["duree"])) return false;
    if (q["ref"] !== undefined && typeof q["ref"] !== "string") return false;
    if (q["texte"] !== undefined && !(typeof q["texte"] === "string" && q["texte"].length <= TEXTE_PLAN_MAX)) return false;
    if (q["verticales"] !== undefined && q["verticales"] !== true) return false;
    if (q["entree"] !== undefined) {
      const e = q["entree"] as Record<string, unknown> | null;
      if (!e || typeof e["mur"] !== "string" || typeof e["baie"] !== "string") return false;
    }
    return true;
  });
}

export const planDeVolDe = (m: Modele): PlanDeVol | null => m.annotations?.planDeVol ?? null;

/** Le plan vise un local ou une porte d'une variante qui n'est pas montrée : ni disparu, ni présenté. */
export function planHorsVariante(m: Modele, p: PlanVol): boolean {
  if (p.nature === "local") return !!p.ref && localNonCompte(m, p.ref);
  if (p.nature !== "entree" || !p.entree) return false;
  const vu = modeleCompte(m);
  const porte = (x: Modele) => portesDuModele(x).some((y) => y.mur.id === p.entree!.mur && y.baie.id === p.entree!.baie);
  return vu !== m && porte(m) && !porte(vu);
}

/** Plan de vol accepté, tel que la présentation le montre : sans les plans des autres variantes, qui restent enregistrés. */
export function planDeVolPresente(m: Modele): PlanDeVol | null {
  const p = planDeVolDe(m);
  if (!p) return null;
  const plans = p.plans.filter((x) => !planHorsVariante(m, x));
  return plans.length === p.plans.length ? p : { ...p, plans };
}

/** Écrit le plan de vol accepté dans le modèle (un pas d'annulation). Un plan vide le retire. */
export function accepterPlanDeVol(m: Modele, p: PlanDeVol): Modele {
  return modifierAnnotations(m, (a) => {
    if (p.plans.length === 0) delete a.planDeVol;
    else a.planDeVol = p;
  }).modele;
}

/** Plans dont l'objet de référence a disparu du modèle (local, niveau, porte, scène) : signalés, jamais corrigés seuls. */
export function plansOrphelins(m: Modele, p: PlanDeVol): number[] {
  const locaux = m.annotations?.locaux ?? {};
  const niveaux = m.annotations?.niveaux ?? {};
  const scenes = m.annotations?.scenes ?? {};
  const portes = new Set(portesDuModele(m).map((x) => `${x.mur.id} ${x.baie.id}`));
  return p.plans.flatMap((x, i) => {
    if (x.nature === "local" && (!x.ref || !locaux[x.ref])) return [i];
    if (x.nature === "niveau" && (!x.ref || !niveaux[x.ref])) return [i];
    if (x.nature === "scene" && (!x.ref || !scenes[x.ref])) return [i];
    if (x.nature === "entree" && (!x.entree || !portes.has(`${x.entree.mur} ${x.entree.baie}`))) return [i];
    return [];
  });
}
