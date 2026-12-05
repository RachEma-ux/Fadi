/**
 * Garde-corps le long d'un chemin (famille F07, lot 1 ; maquettes `analyses/familles/F07-Architecture/maquettes/
 * f07-lot01a-trace.png` et `f07-lot01b-rouvert.png`, point 45 validé le 29.11.2026). Pur : ni React, ni DOM.
 *
 * Un garde-corps (`annotations.gardeCorps`, préfixe « k », repère GC1, GC2… dans l'ordre de pose) suit un chemin
 * (`chemins.ts` : tracé, rive de dalle ou de trémie, rive libre d'un escalier) : poteaux, barreaux verticaux et main
 * courante. Hauteur, pas maximal des poteaux, barreau, vide maximal entre barreaux et main courante viennent de
 * l'utilisateur (ou d'un composant d'agence qu'il choisit) : Fadi ne fournit ni hauteur ni vide réglementaire.
 *
 * Géométrie (axe sur le chemin) : un poteau à chaque coin et au pas, de section égale à la main courante, du chemin au
 * dessous de la main courante ; dans chaque intervalle, le moins de barreaux possible pour que le vide entre deux
 * éléments voisins (mesuré en plan, le long du chemin) ne dépasse pas le vide saisi ; main courante continue, dessus à la
 * hauteur saisie au-dessus du chemin (au droit des nez de marche sur un escalier). Le tout est un groupe ordinaire de la
 * racine, rattaché au niveau ; un groupe modifié à la main n'est plus régénéré (signature, comme les murs et dalles).
 */
import { lireFichierComposant } from "./composants-l8.js";
import { lireChemin, longueurEnLong, memePoint, type CheminLu, type SourceChemin, estSourceChemin } from "./chemins.js";
import { type FacesPolygonales, type Id, type Modele, creerGroupeDepuisFaces, effacerEntites, modifierAnnotations, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { reprendreAttributs, signatureGroupe } from "./murs.js";
import type { Vec3 } from "./vecteur.js";

export interface ParametresGardeCorps {
  /** Hauteur du dessus de la main courante au-dessus du chemin (m). */
  readonly hauteur: number;
  /** Pas maximal entre deux poteaux, mesuré en plan (m). */
  readonly pas: number;
  /** Section (carrée) d'un barreau (m). */
  readonly barreau: number;
  /** Vide maximal entre deux barreaux ou entre un barreau et un poteau, mesuré en plan (m). */
  readonly vide: number;
  /** Section (carrée) de la main courante, reprise par les poteaux (m). */
  readonly mainCourante: number;
}

export interface GardeCorps extends ParametresGardeCorps {
  readonly id: Id;
  readonly chemin: SourceChemin;
  readonly occurrence: Id;
  readonly signature: string;
}

export type ErreurGardeCorps = "hauteur" | "pas" | "barreau" | "vide" | "main-courante" | "chemin" | "trop-d-elements" | "construction" | "absent";
export type ResultatGardeCorps = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurGardeCorps };

const positif = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;

/** Première valeur non valable, ou `null`. */
export function erreurParametresGardeCorps(p: ParametresGardeCorps): ErreurGardeCorps | null {
  if (!positif(p.hauteur) || p.hauteur > 10) return "hauteur";
  if (!positif(p.mainCourante) || p.mainCourante >= p.hauteur) return "main-courante";
  if (!positif(p.pas) || p.pas <= p.mainCourante) return "pas";
  if (!positif(p.barreau)) return "barreau";
  if (!positif(p.vide)) return "vide";
  return null;
}

interface Element {
  /** Pied (au niveau du chemin), direction en plan du chemin à cet endroit. */
  readonly pied: Vec3;
  readonly u: { readonly x: number; readonly y: number };
}

export interface CalculGardeCorps {
  readonly poteaux: readonly Element[];
  readonly barreaux: readonly Element[];
  /** Longueur de main courante, le long du profil. */
  readonly mainCourante: number;
}

const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

/** Nombre maximal de poteaux et de barreaux d'un garde-corps : au-delà, la pose est refusée (géométrie démesurée). */
export const MAX_ELEMENTS_GARDE_CORPS = 5000;

/** Nombre de poteaux et de barreaux que `calculGardeCorps` produirait, compté sans rien construire. */
export function nombreElementsGardeCorps(c: CheminLu, p: ParametresGardeCorps): number {
  const pts = c.points;
  let total = 1;
  for (let i = 0; i + 1 < pts.length; i++) {
    const l = Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.y - pts[i]!.y);
    const k = Math.max(1, Math.ceil(l / p.pas - 1e-9));
    const libre = l / k - p.mainCourante;
    const n = libre > p.vide ? Math.ceil((libre - p.vide) / (p.barreau + p.vide) - 1e-9) : 0;
    total += k * (1 + n);
    if (!Number.isFinite(total)) return Infinity;
  }
  return total;
}

/** Poteaux, barreaux et longueur de main courante d'un garde-corps sur ce chemin. */
export function calculGardeCorps(c: CheminLu, p: ParametresGardeCorps): CalculGardeCorps {
  const pts = c.points;
  const ferme = pts.length > 3 && memePoint(pts[0]!, pts[pts.length - 1]!);
  const poteaux: Element[] = [];
  const barreaux: Element[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const A = pts[i]!;
    const B = pts[i + 1]!;
    const l = Math.hypot(B.x - A.x, B.y - A.y);
    const u = { x: (B.x - A.x) / l, y: (B.y - A.y) / l };
    const k = Math.max(1, Math.ceil(l / p.pas - 1e-9));
    for (let j = 0; j < k; j++) {
      poteaux.push({ pied: lerp(A, B, j / k), u });
      // Intervalle entre deux poteaux : vide libre entre leurs faces, réparti entre n barreaux et n + 1 vides égaux.
      const portee = l / k;
      const libre = portee - p.mainCourante;
      const n = libre > p.vide ? Math.ceil((libre - p.vide) / (p.barreau + p.vide) - 1e-9) : 0;
      const g = (libre - n * p.barreau) / (n + 1);
      for (let q = 0; q < n; q++) {
        const s = j * portee + p.mainCourante / 2 + g * (q + 1) + p.barreau * q + p.barreau / 2;
        barreaux.push({ pied: lerp(A, B, s / l), u });
      }
    }
  }
  if (!ferme) {
    const A = pts[pts.length - 2]!;
    const B = pts[pts.length - 1]!;
    const l = Math.hypot(B.x - A.x, B.y - A.y);
    poteaux.push({ pied: B, u: { x: (B.x - A.x) / l, y: (B.y - A.y) / l } });
  }
  return { poteaux, barreaux, mainCourante: longueurEnLong(pts) };
}

type Face = Vec3[];
const centre = (pts: readonly Vec3[]): Vec3 => {
  const s = pts.reduce((a, q) => ({ x: a.x + q.x, y: a.y + q.y, z: a.z + q.z }), { x: 0, y: 0, z: 0 });
  return { x: s.x / pts.length, y: s.y / pts.length, z: s.z / pts.length };
};
/** Face orientée vers l'extérieur d'un volume convexe de centre `o` (normale de Newell). */
function orienter(f: Face, o: Vec3): Face {
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < f.length; i++) {
    const a = f[i]!;
    const b = f[(i + 1) % f.length]!;
    nx += (a.y - b.y) * (a.z + b.z);
    ny += (a.z - b.z) * (a.x + b.x);
    nz += (a.x - b.x) * (a.y + b.y);
  }
  const c = centre(f);
  return nx * (c.x - o.x) + ny * (c.y - o.y) + nz * (c.z - o.z) >= 0 ? f : [...f].reverse();
}

/** Boîte verticale de section carrée `a` (côtés le long de `u` et de sa normale), du pied `p` sur la hauteur `h`. */
function boiteVerticale(p: Vec3, u: { x: number; y: number }, a: number, h: number): Face[] {
  const n = { x: -u.y, y: u.x };
  const r = a / 2;
  const coin = (su: number, sn: number, z: number): Vec3 => ({ x: p.x + u.x * su * r + n.x * sn * r, y: p.y + u.y * su * r + n.y * sn * r, z });
  const bas = [coin(-1, -1, p.z), coin(1, -1, p.z), coin(1, 1, p.z), coin(-1, 1, p.z)];
  const haut = bas.map((q) => ({ ...q, z: p.z + h }));
  const o = { x: p.x, y: p.y, z: p.z + h / 2 };
  const faces: Face[] = [bas, haut];
  for (let i = 0; i < 4; i++) faces.push([bas[i]!, bas[(i + 1) % 4]!, haut[(i + 1) % 4]!, haut[i]!]);
  return faces.map((f) => orienter(f, o));
}

/**
 * Main courante : prisme de section carrée (largeur horizontale, hauteur verticale), dessus à `hauteur` au-dessus du chemin,
 * coupes d'onglet aux coins (en plan) ; fermée sur un chemin bouclé.
 */
function mainCourante(pts: readonly Vec3[], hauteur: number, a: number): Face[] {
  const ferme = pts.length > 3 && memePoint(pts[0]!, pts[pts.length - 1]!);
  const P = ferme ? pts.slice(0, -1) : [...pts];
  const N = P.length;
  const dir = (i: number) => {
    const A = P[i]!;
    const B = P[(i + 1) % N]!;
    const l = Math.hypot(B.x - A.x, B.y - A.y);
    return { x: (B.x - A.x) / l, y: (B.y - A.y) / l };
  };
  const anneau = (i: number): Vec3[] => {
    const entree = ferme || i > 0 ? dir((i - 1 + N) % N) : null;
    const sortie = ferme || i < N - 1 ? dir(i) : null;
    const n0 = entree ? { x: -entree.y, y: entree.x } : null;
    const n1 = sortie ? { x: -sortie.y, y: sortie.x } : null;
    let m = n0 && n1 ? { x: n0.x + n1.x, y: n0.y + n1.y } : (n0 ?? n1)!;
    const lm = Math.hypot(m.x, m.y);
    m = { x: m.x / lm, y: m.y / lm };
    const ref = n1 ?? n0!;
    const k = a / 2 / Math.max(0.2, m.x * ref.x + m.y * ref.y);
    const q = P[i]!;
    const z1 = q.z + hauteur;
    const z0 = z1 - a;
    return [
      { x: q.x + m.x * k, y: q.y + m.y * k, z: z1 },
      { x: q.x - m.x * k, y: q.y - m.y * k, z: z1 },
      { x: q.x - m.x * k, y: q.y - m.y * k, z: z0 },
      { x: q.x + m.x * k, y: q.y + m.y * k, z: z0 },
    ];
  };
  const anneaux = P.map((_, i) => anneau(i));
  const faces: Face[] = [];
  const troncons = ferme ? N : N - 1;
  for (let i = 0; i < troncons; i++) {
    const r0 = anneaux[i]!;
    const r1 = anneaux[(i + 1) % N]!;
    const o = centre([...r0, ...r1]);
    for (let j = 0; j < 4; j++) faces.push(orienter([r0[j]!, r0[(j + 1) % 4]!, r1[(j + 1) % 4]!, r1[j]!], o));
  }
  if (!ferme) {
    faces.push(orienter([...anneaux[0]!], centre([...anneaux[0]!, ...anneaux[1]!])));
    faces.push(orienter([...anneaux[N - 1]!], centre([...anneaux[N - 1]!, ...anneaux[N - 2]!])));
  }
  return faces;
}

/** Faces du garde-corps (monde) : poteaux, barreaux, main courante. */
export function facesGardeCorps(c: CheminLu, p: ParametresGardeCorps): FacesPolygonales {
  const k = calculGardeCorps(c, p);
  const h = p.hauteur - p.mainCourante;
  const faces: Face[] = [];
  for (const e of k.poteaux) faces.push(...boiteVerticale(e.pied, e.u, p.mainCourante, h));
  for (const e of k.barreaux) faces.push(...boiteVerticale(e.pied, e.u, p.barreau, h));
  faces.push(...mainCourante(c.points, p.hauteur, p.mainCourante));
  return faces.map((f) => [f]);
}

/** Niveau de rattachement : départ de l'escalier ou de la rampe, niveau de la dalle de la rive, sinon celui donné. */
function niveauDuChemin(m: Modele, s: SourceChemin, niveau: Id | null): Id | null {
  if (s.genre === "escalier") return m.annotations?.escaliers?.[s.escalier]?.depart ?? niveau;
  if (s.genre === "rampe") return m.annotations?.rampes?.[s.rampe]?.depart ?? niveau;
  return niveau;
}

/**
 * Pose un garde-corps le long du chemin (un pas d'historique à l'appelant), rattaché au niveau (départ de l'escalier, ou
 * niveau donné : celui de la dalle suivie ou le niveau de travail).
 */
export function poserGardeCorps(m: Modele, chemin: SourceChemin, p: ParametresGardeCorps, niveau: Id | null = null): ResultatGardeCorps {
  const e = erreurParametresGardeCorps(p);
  if (e) return { ok: false, erreur: e };
  const lu = lireChemin(m, chemin);
  if (!lu) return { ok: false, erreur: "chemin" };
  if (!(nombreElementsGardeCorps(lu, p) <= MAX_ELEMENTS_GARDE_CORPS)) return { ok: false, erreur: "trop-d-elements" };
  let r;
  try {
    r = creerGroupeDepuisFaces(m, facesGardeCorps(lu, p), { nom: "Garde-corps", tolerance: 1e-6 });
  } catch {
    return { ok: false, erreur: "construction" };
  }
  let modele = r.modele;
  const n = niveauDuChemin(m, chemin, niveau);
  if (n && m.annotations?.niveaux?.[n]) modele = rattacherOccurrencesNiveau(modele, [r.occurrence], n).modele;
  const signature = signatureGroupe(modele, r.occurrence) ?? "";
  let id = "";
  modele = modifierAnnotations(modele, (an, nouvelId) => {
    id = nouvelId("k");
    an.gardeCorps[id] = { id, chemin, hauteur: p.hauteur, pas: p.pas, barreau: p.barreau, vide: p.vide, mainCourante: p.mainCourante, occurrence: r.occurrence, signature };
  }).modele;
  return { ok: true, modele, id };
}

export function gardeCorpsIntact(m: Modele, g: Pick<GardeCorps, "occurrence" | "signature">): boolean {
  return signatureGroupe(m, g.occurrence) === g.signature;
}

/**
 * Régénère un garde-corps avec ses valeurs changées et, s'il est donné, un nouveau chemin (sans changement : relit le
 * chemin, par exemple l'escalier modifié) ; même identifiant, attributs du groupe repris. Refusé si le groupe a été
 * modifié à la main.
 */
export function modifierGardeCorps(m: Modele, id: Id, changement: Partial<ParametresGardeCorps> & { readonly chemin?: SourceChemin } = {}): ResultatGardeCorps {
  const g = m.annotations?.gardeCorps?.[id];
  if (!g || !m.racine.occurrences[g.occurrence]) return { ok: false, erreur: "absent" };
  if (!gardeCorpsIntact(m, g)) return { ok: false, erreur: "construction" };
  const p: ParametresGardeCorps = { hauteur: changement.hauteur ?? g.hauteur, pas: changement.pas ?? g.pas, barreau: changement.barreau ?? g.barreau, vide: changement.vide ?? g.vide, mainCourante: changement.mainCourante ?? g.mainCourante };
  const ancienne = m.racine.occurrences[g.occurrence];
  const ancienneDef = ancienne ? m.definitions[ancienne.definition] : undefined;
  const sans = effacerEntites(m, [g.occurrence]).modele;
  const r = poserGardeCorps(sans, changement.chemin ?? g.chemin, p, ancienne?.niveau ?? null);
  if (!r.ok) return r;
  const nouveau = r.modele.annotations!.gardeCorps![r.id]!;
  const repris = reprendreAttributs(r.modele, nouveau.occurrence, ancienne, ancienneDef);
  const signature = signatureGroupe(repris, nouveau.occurrence) ?? "";
  return {
    ok: true,
    id,
    modele: modifierAnnotations(repris, (a) => {
      delete a.gardeCorps[r.id];
      a.gardeCorps[id] = { ...nouveau, id, signature };
    }).modele,
  };
}

const numero = (id: Id) => Number(id.replace(/\D/g, "")) || 0;

/** Garde-corps du modèle dont le groupe existe encore, dans l'ordre de pose. */
export function gardeCorpsDuModele(m: Modele): GardeCorps[] {
  return Object.values(m.annotations?.gardeCorps ?? {})
    .filter((g) => m.racine.occurrences[g.occurrence])
    .sort((a, b) => numero(a.id) - numero(b.id));
}

export function gardeCorpsDeOccurrence(m: Modele, occurrence: Id): GardeCorps | null {
  return Object.values(m.annotations?.gardeCorps ?? {}).find((g) => g.occurrence === occurrence && m.racine.occurrences[occurrence]) ?? null;
}

/** Repère affiché : GC1, GC2… dans l'ordre de pose. */
export function repereGardeCorps(m: Modele, id: Id): string {
  const i = gardeCorpsDuModele(m).findIndex((g) => g.id === id);
  return `GC${i >= 0 ? i + 1 : "?"}`;
}

/** Garde-corps reçu (document, delta) : jamais cru sur parole. */
export function estGardeCorps(id: Id, v: unknown): v is GardeCorps {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  return (
    d["id"] === id &&
    estSourceChemin(d["chemin"]) &&
    erreurParametresGardeCorps(d as unknown as ParametresGardeCorps) === null &&
    typeof d["occurrence"] === "string" &&
    typeof d["signature"] === "string"
  );
}

/** Garde-corps d'agence posés dans la Planche (composants dynamiques, lot L8) : valeurs qu'ils prêtent à l'outil. */
export interface GardeCorpsAgence {
  readonly definition: Id;
  readonly nom: string;
  readonly hauteur: number;
  readonly barreau: number;
  /** Lisse du fichier, reprise comme main courante. */
  readonly mainCourante: number;
  /** Vide maximal saisi à la pose du composant, s'il y en a un. */
  readonly vide: number | null;
}

export function gardeCorpsAgence(m: Modele): GardeCorpsAgence[] {
  const liste: GardeCorpsAgence[] = [];
  for (const d of Object.values(m.definitions)) {
    const c = d.composantAgence;
    if (c?.genre !== "garde-corps") continue;
    const l = lireFichierComposant(c.texte);
    const g = l.ok ? l.fichier["garde-corps"] : undefined;
    if (!l.ok || !g) continue;
    const vide = c.valeurs["vide"];
    liste.push({ definition: d.id, nom: l.fichier.nom, hauteur: g.hauteur, barreau: g.barreau, mainCourante: g.lisse, vide: positif(vide) ? vide : null });
  }
  return liste.sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.definition.localeCompare(b.definition));
}
