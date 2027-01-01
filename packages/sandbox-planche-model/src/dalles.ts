/**
 * Dalles de la Planche (cas 4, lot C1, étape 4a : D4-F5-053, objets du bâtiment repris de l'Atelier). Pur : ni React, ni DOM.
 *
 * La Planche reste indépendante de l'Atelier (décision du 28.11.2026) : la dalle est recopiée dans son modèle avec les
 * paramètres de la dalle de l'Atelier (`ParamsDalle` : contour, trous, épaisseur, usage, décalage de base), jamais lue
 * dans le modèle de l'Atelier.
 *
 * Une dalle (`annotations.dalles`, préfixe « s ») est un contour horizontal fermé, des trémies (contours fermés intérieurs),
 * une épaisseur, un usage déclaré et un décalage du dessus. Son dessus est à l'altitude brute de son niveau plus le
 * décalage (ou à l'altitude du contour tracé, sans niveau) ; l'épaisseur est prise vers le bas. Sa géométrie est un groupe
 * ordinaire de la racine, rattaché au niveau : la hauteur libre des locaux du niveau inférieur la lit comme toute dalle
 * posée (`epaisseurDalle`, étape 1b). Aucune épaisseur minimale n'est contrôlée ; une valeur absente est « non évaluée ».
 */
import { reporterClassementOccurrence } from "./metre-classe.js";
import type { Niveau } from "./annotations.js";
import { type Id, type Modele, ajouterSegment, contexte, effacerEntites, grouperVide, modifierAnnotations, pousserTirer, rattacherOccurrencesNiveau, volume } from "./geometrie-libre.js";
import { reprendreAttributs, signatureGroupe } from "./murs.js";
import type { Vec3 } from "./vecteur.js";

/** Usage déclaré, repris de l'Atelier (D-059) : plancher ou dalle isolée ; `null` = non renseigné. */
export const USAGES_DALLE = ["plancher", "isolee"] as const;
export type UsageDalle = (typeof USAGES_DALLE)[number];

export interface Dalle {
  readonly id: Id;
  /** Contour extérieur, à l'altitude du dessus. */
  readonly contour: readonly Vec3[];
  /** Trémies : contours fermés strictement intérieurs au contour, à l'altitude du dessus. */
  readonly tremies: readonly (readonly Vec3[])[];
  readonly epaisseur: number;
  readonly usage: UsageDalle | null;
  /** Décalage du dessus par rapport à l'altitude brute du niveau (m, signé). */
  readonly decalage: number;
  readonly occurrence: Id;
  readonly signature: string;
  /** Confirmation explicite, indexée dans le même ordre que les trémies. */
  readonly escaliersTremies?: readonly (Id | null)[];
}

export interface ParametresDalle {
  readonly epaisseur: number;
  readonly usage: UsageDalle | null;
  readonly decalage: number;
}

export type ErreurDalle = "contour" | "tremie" | "epaisseur" | "decalage" | "construction" | "absente";
export type ResultatDalle = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurDalle };

type P2 = { readonly x: number; readonly y: number };
const MAX_POINTS = 10000;
const EPS = 1e-6;

/** Aire signée (formule du lacet), positive dans le sens trigonométrique. */
export function aireSignee(pts: readonly P2[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

/** Point strictement à l'intérieur d'un polygone (tir de rayon) ; un point sur un bord n'est pas intérieur. */
function interieur(p: P2, poly: readonly P2[]): boolean {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    // Sur le bord : refusé.
    const cr = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (Math.abs(cr) <= 1e-9 && p.x >= Math.min(a.x, b.x) - 1e-9 && p.x <= Math.max(a.x, b.x) + 1e-9 && p.y >= Math.min(a.y, b.y) - 1e-9 && p.y <= Math.max(a.y, b.y) + 1e-9) return false;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dedans = !dedans;
  }
  return dedans;
}

/** Deux segments [a, b] et [c, d] se coupent ou se touchent hors de leurs extrémités communes. */
function seCoupent(a: P2, b: P2, c: P2, d: P2): boolean {
  const o = (p: P2, q: P2, r: P2) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
}

/** Contour nettoyé : points consécutifs confondus et point de fermeture répété retirés ; `null` s'il n'est pas un polygone simple. */
export function nettoyerContour(points: readonly Vec3[]): Vec3[] | null {
  if (points.length > MAX_POINTS) return null;
  const pts: Vec3[] = [];
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) return null;
    const der = pts[pts.length - 1];
    if (!der || Math.hypot(p.x - der.x, p.y - der.y) > 1e-4) pts.push(p);
  }
  while (pts.length > 1 && Math.hypot(pts[0]!.x - pts[pts.length - 1]!.x, pts[0]!.y - pts[pts.length - 1]!.y) <= 1e-4) pts.pop();
  if (pts.length < 3 || Math.abs(aireSignee(pts)) <= EPS) return null;
  // Polygone simple : deux côtés non adjacents ne se coupent pas.
  const n = pts.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (seCoupent(pts[i]!, pts[(i + 1) % n]!, pts[j]!, pts[(j + 1) % n]!)) return null;
    }
  return pts;
}

/** Surface de la dalle : aire du contour moins celle des trémies (m²). */
export function surfaceDalle(d: Pick<Dalle, "contour" | "tremies">): number {
  const s = Math.abs(aireSignee(d.contour)) - d.tremies.reduce((t, c) => t + Math.abs(aireSignee(c)), 0);
  return Math.round(s * 1e9) / 1e9;
}

/** Contrôle des trémies : chacune strictement dans le contour, aucune dans une autre ni croisant une autre. */
function tremiesValides(contour: readonly P2[], tremies: readonly (readonly P2[])[]): boolean {
  const cotes = (c: readonly P2[]) => c.map((p, i) => [p, c[(i + 1) % c.length]!] as const);
  for (const [k, t] of tremies.entries()) {
    if (!t.every((p) => interieur(p, contour))) return false;
    if (cotes(t).some(([a, b]) => cotes(contour).some(([c, d]) => seCoupent(a, b, c, d)))) return false;
    for (const [l, u] of tremies.entries()) {
      if (l === k) continue;
      if (t.some((p) => interieur(p, u)) || cotes(t).some(([a, b]) => cotes(u).some(([c, d]) => seCoupent(a, b, c, d)))) return false;
    }
  }
  return true;
}

function validerParametres(p: ParametresDalle): ErreurDalle | null {
  if (!Number.isFinite(p.epaisseur) || p.epaisseur <= 0) return "epaisseur";
  if (!Number.isFinite(p.decalage)) return "decalage";
  return null;
}

/** Altitude du dessus : altitude brute du niveau + décalage ; sans niveau, altitude du contour tracé + décalage. */
export function altitudeDessus(niveau: Niveau | null, contour: readonly Vec3[], decalage: number): number {
  return (niveau ? niveau.altitude : (contour[0]?.z ?? 0)) + decalage;
}

/**
 * Construit le groupe d'une dalle : contour et trémies tracés dans un groupe vide (la face extérieure porte les trémies en
 * trous), faces intérieures des trémies retirées, face extrudée de l'épaisseur vers le bas. Le volume obtenu est vérifié
 * (surface × épaisseur), sinon `null`.
 */
function construire(m: Modele, contour: readonly Vec3[], tremies: readonly (readonly Vec3[])[], epaisseur: number): { modele: Modele; occurrence: Id } | null {
  try {
    const g = grouperVide(m, { nom: "Dalle" });
    let modele = g.modele;
    const occ = g.occurrence;
    for (const b of [contour, ...tremies]) for (let i = 0; i < b.length; i++) modele = ajouterSegment(modele, b[i]!, b[(i + 1) % b.length]!, { dans: occ }).modele;
    const faces = Object.values(contexte(modele, occ).faces);
    const plaque = [...faces].sort((a, b) => b.trous.length - a.trous.length)[0];
    if (!plaque || plaque.trous.length !== tremies.length) return null;
    const autres = faces.filter((f) => f.id !== plaque.id).map((f) => f.id);
    if (autres.length) modele = effacerEntites(modele, autres, { dans: occ }).modele;
    const f = contexte(modele, occ).faces[plaque.id];
    if (!f) return null;
    const sens = f.normale.z >= 0 ? 1 : -1;
    modele = pousserTirer(modele, f.id, -sens * epaisseur, { dans: occ }).modele;
    const v = volume(modele, occ);
    const attendu = surfaceDalle({ contour, tremies }) * epaisseur;
    if (v === null || Math.abs(Math.abs(v) - attendu) > 1e-6 * Math.max(1, attendu)) return null;
    return { modele, occurrence: occ };
  } catch {
    return null;
  }
}

/**
 * Pose une dalle (un pas d'historique à l'appelant : une seule opération rendue). Contour et trémies sont ramenés à
 * l'altitude du dessus ; la dalle est rattachée au niveau donné (s'il y en a un).
 */
export function poserDalle(m: Modele, contour: readonly Vec3[], tremies: readonly (readonly Vec3[])[], p: ParametresDalle, niveau: Niveau | null): ResultatDalle {
  const e = validerParametres(p);
  if (e) return { ok: false, erreur: e };
  const c = nettoyerContour(contour);
  if (!c) return { ok: false, erreur: "contour" };
  const ts = tremies.map(nettoyerContour);
  if (ts.some((t) => t === null) || !tremiesValides(c, ts as Vec3[][])) return { ok: false, erreur: "tremie" };
  const z = altitudeDessus(niveau, c, p.decalage);
  const aZ = (pts: readonly Vec3[]): Vec3[] => pts.map((q) => ({ x: q.x, y: q.y, z }));
  const cz = aZ(c);
  const tz = (ts as Vec3[][]).map(aZ);
  const b = construire(m, cz, tz, p.epaisseur);
  if (!b) return { ok: false, erreur: "construction" };
  let modele = b.modele;
  if (niveau) modele = rattacherOccurrencesNiveau(modele, [b.occurrence], niveau.id).modele;
  const signature = signatureGroupe(modele, b.occurrence) ?? "";
  let id = "";
  modele = modifierAnnotations(modele, (a, nouvelId) => {
    id = nouvelId("s");
    a.dalles[id] = { id, contour: cz, tremies: tz, epaisseur: p.epaisseur, usage: p.usage, decalage: p.decalage, occurrence: b.occurrence, signature };
  }).modele;
  return { ok: true, modele, id };
}

/**
 * Modifie une dalle (épaisseur, usage, décalage, trémies) : elle est reconstruite sous le même identifiant, rattachée au
 * même niveau. Une dalle modifiée à la main (signature changée) n'est jamais reconstruite.
 */
export function modifierDalle(m: Modele, id: Id, changement: Partial<ParametresDalle> & { readonly tremies?: readonly (readonly Vec3[])[] }): ResultatDalle {
  const d = m.annotations?.dalles?.[id];
  if (!d) return { ok: false, erreur: "absente" };
  if (!dalleIntacte(m, d)) return { ok: false, erreur: "construction" };
  const p: ParametresDalle = { epaisseur: changement.epaisseur ?? d.epaisseur, usage: changement.usage === undefined ? d.usage : changement.usage, decalage: changement.decalage ?? d.decalage };
  const e = validerParametres(p);
  if (e) return { ok: false, erreur: e };
  const idNiveau = m.racine.occurrences[d.occurrence]?.niveau ?? null;
  const niveau = idNiveau ? (m.annotations?.niveaux?.[idNiveau] ?? null) : null;
  // Le contour garde sa position en plan ; son altitude suit le niveau et le décalage.
  const base = niveau ? niveau.altitude : (d.contour[0]?.z ?? 0) - d.decalage;
  const contour = d.contour.map((q) => ({ x: q.x, y: q.y, z: base }));
  const tremies = (changement.tremies ?? d.tremies).map((t) => t.map((q) => ({ x: q.x, y: q.y, z: base })));
  const ancienne = m.racine.occurrences[d.occurrence];
  const ancienneDef = ancienne ? m.definitions[ancienne.definition] : undefined;
  const sans = effacerEntites(m, [d.occurrence]).modele;
  const r = poserDalle(sans, contour, tremies, p, niveau);
  if (!r.ok) return r;
  // Même identifiant : la nouvelle entrée remplace l'ancienne ; nom, matière, balise et données du groupe sont repris.
  const nouvelle = r.modele.annotations!.dalles![r.id]!;
  const repris = reprendreAttributs(r.modele, nouvelle.occurrence, ancienne, ancienneDef);
  const signature = signatureGroupe(repris, nouvelle.occurrence) ?? "";
  return {
    ok: true,
    id,
    modele: modifierAnnotations(repris, (a) => {
      delete a.dalles[r.id];
      reporterClassementOccurrence(a, m, d.occurrence, nouvelle.occurrence);
      // Ne conserver une attribution que pour le même contour en plan.
      const escaliersTremies = nouvelle.tremies.map(t => {
        const i = d.tremies.findIndex(b => b.length === t.length && b.every((p,j) => p.x === t[j]!.x && p.y === t[j]!.y));
        return d.escaliersTremies?.[i] ?? null;
      });
      a.dalles[id] = { ...nouvelle, id, signature, ...(escaliersTremies.some(Boolean) ? { escaliersTremies } : {}) };
    }).modele,
  };
}

/** La géométrie de la dalle est encore celle qui a été posée (sinon, modifiée à la main : jamais reconstruite). */
export function dalleIntacte(m: Modele, d: Pick<Dalle, "occurrence" | "signature">): boolean {
  return signatureGroupe(m, d.occurrence) === d.signature;
}

/** Dalles du modèle dont le groupe existe encore. */
export function dallesDuModele(m: Modele): Dalle[] {
  return Object.values(m.annotations?.dalles ?? {}).filter((d) => m.racine.occurrences[d.occurrence]);
}

/** Supprime l'annotation d'une dalle (sa géométrie reste, comme un groupe ordinaire). */
export function oublierDalle(m: Modele, id: Id): Modele {
  if (!m.annotations?.dalles?.[id]) return m;
  return modifierAnnotations(m, (a) => {
    delete a.dalles[id];
  }).modele;
}

/** Dalle reçue (document, delta) : jamais crue sur parole. */
export function estDalle(id: Id, v: unknown): v is Dalle {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  const point = (p: unknown): boolean => typeof p === "object" && p !== null && fini((p as Vec3).x) && fini((p as Vec3).y) && fini((p as Vec3).z);
  const boucle = (b: unknown): boolean => Array.isArray(b) && b.length >= 3 && b.length <= MAX_POINTS && b.every(point);
  return (
    d["id"] === id &&
    boucle(d["contour"]) &&
    Array.isArray(d["tremies"]) &&
    d["tremies"].length <= 1000 &&
    d["tremies"].every(boucle) &&
    (d["escaliersTremies"] === undefined || (Array.isArray(d["escaliersTremies"]) &&
      d["escaliersTremies"].length === d["tremies"].length &&
      d["escaliersTremies"].every(x => x === null || (typeof x === "string" && x.length > 0)))) &&
    fini(d["epaisseur"]) &&
    d["epaisseur"] > 0 &&
    (d["usage"] === null || (USAGES_DALLE as readonly unknown[]).includes(d["usage"])) &&
    fini(d["decalage"]) &&
    typeof d["occurrence"] === "string" &&
    typeof d["signature"] === "string"
  );
}

/** Dalle dont le groupe est l'occurrence donnée (Info entité), ou `null`. */
export function dalleDeOccurrence(m: Modele, occurrence: Id): Dalle | null {
  return Object.values(m.annotations?.dalles ?? {}).find((d) => d.occurrence === occurrence) ?? null;
}

/** Retire la trémie de rang donné : la dalle est reconstruite sous le même identifiant, en un pas à l'appelant. */
export function retirerTremie(m: Modele, id: Id, rang: number): ResultatDalle {
  const d = m.annotations?.dalles?.[id];
  if (!d) return { ok: false, erreur: "absente" };
  if (rang < 0 || rang >= d.tremies.length) return { ok: false, erreur: "tremie" };
  return modifierDalle(m, id, { tremies: d.tremies.filter((_, k) => k !== rang) });
}
