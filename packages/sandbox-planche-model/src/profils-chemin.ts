/**
 * Profil d'architecture le long d'un chemin, élément répété au pas (famille F07, lot 7 ; maquettes
 * `analyses/familles/F07-Architecture/maquettes/f07-lot7a-pose.png` et `f07-lot7b-rouvert.png`, point 110 validé le
 * 05.12.2026, options A). Pur : ni React, ni DOM.
 *
 * Un profil (`annotations.profilsChemin`, préfixe « u », repère P1, P2… dans l'ordre de pose) suit un chemin du socle du
 * lot 0 (`chemins.ts` : tracé, rive de dalle ou de trémie, rive d'escalier, rive de rampe) et porte :
 * - une ou plusieurs sections (contours saisis ou lignes de catalogue sourcé, la « section courante » des profilés), chacune
 *   posée par le bas, le centre ou le haut de sa boîte, centrée sur le chemin, à une hauteur au-dessus de lui ; balayée le
 *   long du chemin, angles en onglet (bissectrice en plan), extrémités droites ;
 * - en option, un élément répété : un composant du projet, posé debout et tourné selon le chemin, à chaque angle et au pas
 *   (par pas depuis le début de chaque segment, par nombre d'éléments par segment, ou ajusté : pas réel calé pour tomber
 *   juste aux deux bouts du segment), comme « Copier le long d'un chemin » (F02, lot 3).
 * Aucune section, aucun pas n'est fourni par Fadi. Le tout est un groupe ordinaire de la racine, rattaché au niveau
 * (départ de l'escalier ou de la rampe suivie, sinon le niveau de travail). `suivreProfilsChemin` le régénère dans le même
 * pas d'historique quand son chemin change ; modifié à la main (signature), il n'est plus suivi ni régénéré.
 */
import { type CheminLu, type SourceChemin, estSourceChemin, lireChemin, memePoint } from "./chemins.js";
import { type FacesPolygonales, type Id, type Matrice4, type Modele, composer, creerGroupeDepuisFaces, ecrireRacineEtAnnotations, effacerEntites, grouper, modifierAnnotations, rattacherOccurrencesNiveau, rotation, translation } from "./geometrie-libre.js";
import { reprendreAttributs, signatureGroupe } from "./murs.js";
import { type SectionProfil, type SourceSection, aireSection } from "./profiles.js";
import type { Vec3 } from "./vecteur.js";

export const POSES_SECTION = ["bas", "centre", "haut"] as const;
export type PoseSection = (typeof POSES_SECTION)[number];
export const REPARTITIONS_ELEMENT = ["pas", "nombre", "ajuste"] as const;
export type RepartitionElement = (typeof REPARTITIONS_ELEMENT)[number];

/** Une section balayée le long du chemin. */
export interface SectionChemin {
  readonly designation: string;
  readonly section: SectionProfil;
  readonly source: SourceSection;
  /** Point de la boîte de la section posé à la hauteur : bas, centre ou haut (toujours centrée en largeur). */
  readonly pose: PoseSection;
  /** Hauteur de ce point au-dessus du chemin (m, ≥ 0). */
  readonly hauteur: number;
}

/** Élément répété : un composant du projet, sa répartition et sa valeur (pas en m, ou nombre par segment). */
export interface ElementRepete {
  readonly definition: Id;
  readonly repartition: RepartitionElement;
  readonly valeur: number;
}

export interface ParametresProfilChemin {
  readonly sections: readonly SectionChemin[];
  readonly element: ElementRepete | null;
}

export interface ProfilChemin extends ParametresProfilChemin {
  readonly id: Id;
  readonly chemin: SourceChemin;
  readonly niveau: Id | null;
  readonly empreinte: string;
  readonly occurrence: Id;
  readonly signature: string;
}

export type ErreurProfilChemin = "sections" | "section" | "hauteur" | "element" | "valeur" | "chemin" | "trop-d-elements" | "construction" | "absent";
export type ResultatProfilChemin = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurProfilChemin };

/** Éléments répétés au plus par profil : au-delà, la pose est refusée (géométrie démesurée). */
export const MAX_ELEMENTS_PROFIL = 5000;
/** Sections au plus par profil. */
export const MAX_SECTIONS_PROFIL = 12;

const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

function sectionValable(s: SectionProfil): boolean {
  const ok = (b: readonly { y: number; z: number }[]) => Array.isArray(b) && b.length >= 3 && b.every((p) => fini(p?.y) && fini(p?.z));
  if (!s || !ok(s.exterieur) || !Array.isArray(s.trous) || !s.trous.every(ok)) return false;
  try {
    return aireSection(s) > 1e-12;
  } catch {
    return false;
  }
}

/** Première valeur non valable (sans le modèle), ou `null`. */
export function erreurParametresProfilChemin(p: ParametresProfilChemin): ErreurProfilChemin | null {
  if (!Array.isArray(p.sections) || p.sections.length === 0 || p.sections.length > MAX_SECTIONS_PROFIL) return "sections";
  for (const s of p.sections) {
    if (!sectionValable(s.section) || typeof s.designation !== "string") return "section";
    if (!(POSES_SECTION as readonly unknown[]).includes(s.pose) || !(fini(s.hauteur) && s.hauteur >= 0 && s.hauteur <= 100)) return "hauteur";
  }
  const e = p.element;
  if (e) {
    if (typeof e.definition !== "string" || e.definition === "") return "element";
    if (!(REPARTITIONS_ELEMENT as readonly unknown[]).includes(e.repartition)) return "valeur";
    if (e.repartition === "nombre" ? !(Number.isInteger(e.valeur) && e.valeur >= 2 && e.valeur <= 1000) : !(fini(e.valeur) && e.valeur > 1e-3)) return "valeur";
  }
  return null;
}

const aire2 = (b: readonly { y: number; z: number }[]) => {
  let a = 0;
  for (let i = 0; i < b.length; i++) {
    const p = b[i]!, q = b[(i + 1) % b.length]!;
    a += p.y * q.z - q.y * p.z;
  }
  return a;
};

/**
 * Section posée : centrée en largeur, le point choisi (bas, centre ou haut de la boîte) à la hauteur ; contour
 * trigonométrique dans (y = à gauche du chemin, z = vertical), trous en sens horaire.
 */
export function sectionPoseeChemin(s: SectionChemin): { readonly exterieur: { y: number; z: number }[]; readonly trous: { y: number; z: number }[][] } {
  const e = s.section.exterieur;
  const ys = e.map((p) => p.y), zs = e.map((p) => p.z);
  const yc = (Math.min(...ys) + Math.max(...ys)) / 2;
  const z0 = Math.min(...zs), z1 = Math.max(...zs);
  const dz = s.hauteur - (s.pose === "bas" ? z0 : s.pose === "haut" ? z1 : (z0 + z1) / 2);
  const poser = (b: readonly { y: number; z: number }[]) => b.map((p) => ({ y: p.y - yc, z: p.z + dz }));
  const ext = poser(e);
  return { exterieur: aire2(ext) < 0 ? ext.reverse() : ext, trous: s.section.trous.map((t) => {
    const b = poser(t);
    return aire2(b) > 0 ? b.reverse() : b;
  }) };
}

/** Le chemin est-il bouclé (dernier point sur le premier) ? */
const boucle = (pts: readonly Vec3[]) => pts.length > 3 && memePoint(pts[0]!, pts[pts.length - 1]!);

/** Anneaux : pour chaque sommet du chemin, la section posée dans le plan de l'onglet (bissectrice en plan). */
function anneaux(pts: readonly Vec3[], boucles: readonly (readonly { y: number; z: number }[])[]): { readonly P: Vec3[]; readonly ferme: boolean; readonly anneaux: Vec3[][][] } {
  const ferme = boucle(pts);
  const P = ferme ? pts.slice(0, -1) : [...pts];
  const N = P.length;
  const dir = (i: number) => {
    const A = P[i]!, B = P[(i + 1) % N]!;
    const l = Math.hypot(B.x - A.x, B.y - A.y);
    return { x: (B.x - A.x) / l, y: (B.y - A.y) / l };
  };
  const r = P.map((q, i) => {
    const entree = ferme || i > 0 ? dir((i - 1 + N) % N) : null;
    const sortie = ferme || i < N - 1 ? dir(i) : null;
    const n0 = entree ? { x: -entree.y, y: entree.x } : null;
    const n1 = sortie ? { x: -sortie.y, y: sortie.x } : null;
    let m = n0 && n1 ? { x: n0.x + n1.x, y: n0.y + n1.y } : (n0 ?? n1)!;
    const lm = Math.hypot(m.x, m.y);
    m = { x: m.x / lm, y: m.y / lm };
    const ref = n1 ?? n0!;
    const k = 1 / Math.max(0.2, m.x * ref.x + m.y * ref.y);
    return boucles.map((b) => b.map((p) => ({ x: q.x + m.x * p.y * k, y: q.y + m.y * p.y * k, z: q.z + p.z })));
  });
  return { P, ferme, anneaux: r };
}

/** Quatre points coplanaires (à la tolérance) ? */
function plan4(a: Vec3, b: Vec3, c: Vec3, d: Vec3): boolean {
  const u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const v = { x: d.x - a.x, y: d.y - a.y, z: d.z - a.z };
  const n = { x: u.y * v.z - u.z * v.y, y: u.z * v.x - u.x * v.z, z: u.x * v.y - u.y * v.x };
  const ln = Math.hypot(n.x, n.y, n.z);
  if (ln < 1e-15) return true;
  return Math.abs(((c.x - a.x) * n.x + (c.y - a.y) * n.y + (c.z - a.z) * n.z) / ln) <= 1e-7;
}

/** Faces d'une section balayée le long du chemin (onglets aux angles, extrémités droites sur un chemin ouvert). */
export function facesSectionChemin(pts: readonly Vec3[], s: SectionChemin): FacesPolygonales {
  const sp = sectionPoseeChemin(s);
  const boucles = [sp.exterieur, ...sp.trous];
  const { P, ferme, anneaux: R } = anneaux(pts, boucles);
  const N = P.length;
  const faces: Vec3[][][] = [];
  const troncons = ferme ? N : N - 1;
  for (let i = 0; i < troncons; i++) {
    const r0 = R[i]!, r1 = R[(i + 1) % N]!;
    for (let b = 0; b < boucles.length; b++) {
      const l0 = r0[b]!, l1 = r1[b]!;
      for (let j = 0; j < l0.length; j++) {
        const a = l0[j]!, bb = l0[(j + 1) % l0.length]!, c = l1[(j + 1) % l1.length]!, d = l1[j]!;
        // Arête de section parcourue dans le sens de la boucle : la face latérale regarde hors de la matière.
        if (plan4(a, bb, c, d)) faces.push([[a, bb, c, d]]);
        else faces.push([[a, bb, c]], [[a, c, d]]);
      }
    }
  }
  if (!ferme) {
    const debut = R[0]!, fin = R[N - 1]!;
    faces.push(debut.map((l) => [...l].reverse()));
    faces.push(fin.map((l) => [...l]));
  }
  return faces;
}

/** Points d'appui de l'élément répété : chaque angle et les points au pas, avec la direction en plan du segment. */
export function appuisElement(pts: readonly Vec3[], e: ElementRepete): { readonly point: Vec3; readonly angle: number }[] {
  const ferme = boucle(pts);
  const r: { point: Vec3; angle: number }[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const A = pts[i]!, B = pts[i + 1]!;
    const l = Math.hypot(B.x - A.x, B.y - A.y);
    if (l < 1e-9) continue;
    const angle = Math.atan2(B.y - A.y, B.x - A.x);
    const ts: number[] = [];
    if (e.repartition === "nombre") for (let j = 1; j < e.valeur; j++) ts.push(j / (e.valeur - 1));
    else if (e.repartition === "ajuste") {
      const n = Math.max(1, Math.ceil(l / e.valeur - 1e-9));
      for (let j = 1; j <= n; j++) ts.push(j / n);
    } else {
      for (let s = e.valeur; s < l - 1e-9; s += e.valeur) ts.push(s / l);
      ts.push(1);
    }
    if (r.length === 0) r.push({ point: A, angle });
    for (const t of ts) {
      if (ferme && i + 2 === pts.length && t >= 1 - 1e-12) continue;
      r.push({ point: { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t, z: A.z + (B.z - A.z) * t }, angle });
    }
    if (r.length > MAX_ELEMENTS_PROFIL) break;
  }
  return r;
}

/** Nombre d'éléments répétés, compté sans rien construire (pour refuser une pose démesurée). */
function nombreAppuis(pts: readonly Vec3[], e: ElementRepete): number {
  let n = 1;
  for (let i = 0; i + 1 < pts.length; i++) {
    const l = Math.hypot(pts[i + 1]!.x - pts[i]!.x, pts[i + 1]!.y - pts[i]!.y);
    n += e.repartition === "nombre" ? e.valeur - 1 : Math.ceil(l / e.valeur - 1e-9);
    if (!Number.isFinite(n)) return Infinity;
  }
  return n;
}

/** Empreinte de ce que le profil lit : les points du chemin. */
export function empreinteProfil(c: CheminLu): string {
  const r = (x: number) => Math.round(x * 1e6) / 1e6;
  return JSON.stringify(c.points.map((p) => [r(p.x), r(p.y), r(p.z)]));
}

/** Niveau de rattachement : départ de l'escalier ou de la rampe suivie, sinon le niveau donné. */
function niveauDuChemin(m: Modele, s: SourceChemin, niveau: Id | null): Id | null {
  if (s.genre === "escalier") return m.annotations?.escaliers?.[s.escalier]?.depart ?? niveau;
  if (s.genre === "rampe") return m.annotations?.rampes?.[s.rampe]?.depart ?? niveau;
  return niveau;
}

const numero = (id: Id) => Number(id.replace(/\D/g, "")) || 0;

/** Repère « P1 », « P2 »… dans l'ordre de pose. */
export function repereProfilChemin(m: Modele, id: Id): string {
  const tous = Object.values(m.annotations?.profilsChemin ?? {}).sort((a, b) => numero(a.id) - numero(b.id));
  const k = tous.findIndex((p) => p.id === id);
  return k < 0 ? "P?" : `P${k + 1}`;
}

/** Génère le groupe (sections balayées + éléments répétés), sans annotation. */
function generer(m: Modele, lu: CheminLu, p: ParametresProfilChemin, nom: string): { readonly ok: true; readonly modele: Modele; readonly occurrence: Id } | { readonly ok: false; readonly erreur: ErreurProfilChemin } {
  if (p.element) {
    if (m.definitions[p.element.definition] === undefined) return { ok: false, erreur: "element" };
    if (!(nombreAppuis(lu.points, p.element) <= MAX_ELEMENTS_PROFIL)) return { ok: false, erreur: "trop-d-elements" };
  }
  let r;
  try {
    r = creerGroupeDepuisFaces(m, p.sections.flatMap((s) => facesSectionChemin(lu.points, s)), { nom, tolerance: 1e-7 });
  } catch {
    return { ok: false, erreur: "construction" };
  }
  if (!p.element) return { ok: true, modele: r.modele, occurrence: r.occurrence };
  const def = p.element.definition;
  const appuis = appuisElement(lu.points, p.element);
  const w = ecrireRacineEtAnnotations(r.modele, (occ, _a, id) => {
    const crees: Id[] = [];
    for (const a of appuis) {
      const T: Matrice4 = composer(translation(a.point), rotation({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, a.angle));
      const o = id("o");
      occ.set(o, { id: o, definition: def, transformation: T });
      crees.push(o);
    }
    return crees;
  });
  try {
    const g = grouper(w.modele, [r.occurrence, ...w.extra], { nom });
    return { ok: true, modele: g.modele, occurrence: g.occurrence };
  } catch {
    return { ok: false, erreur: "construction" };
  }
}

const parametresDe = (g: ParametresProfilChemin): ParametresProfilChemin => ({ sections: g.sections, element: g.element });

/**
 * Pose (ou, avec `remplace`, régénère sous le même identifiant) un profil le long du chemin : un pas d'historique à
 * l'appelant. Rattaché au niveau (départ de l'escalier ou de la rampe, sinon le niveau donné).
 */
export function poserProfilChemin(m: Modele, chemin: SourceChemin, p: ParametresProfilChemin, niveau: Id | null = null, remplace?: Id): ResultatProfilChemin {
  const e = erreurParametresProfilChemin(p);
  if (e) return { ok: false, erreur: e };
  const lu = lireChemin(m, chemin);
  if (!lu) return { ok: false, erreur: "chemin" };
  const ancien = remplace ? m.annotations?.profilsChemin?.[remplace] : undefined;
  const occAvant = ancien ? m.racine.occurrences[ancien.occurrence] : undefined;
  const defAvant = occAvant ? m.definitions[occAvant.definition] : undefined;
  const base = occAvant ? effacerEntites(m, [occAvant.id]).modele : m;
  let id = ancien?.id ?? "";
  const nom = ancien ? `Profil ${repereProfilChemin(m, ancien.id)}` : `Profil P${Object.keys(m.annotations?.profilsChemin ?? {}).length + 1}`;
  const g = generer(base, lu, p, nom);
  if (!g.ok) return g;
  let modele = reprendreAttributs(g.modele, g.occurrence, occAvant, defAvant);
  const n = niveauDuChemin(m, chemin, ancien ? ancien.niveau : niveau);
  if (n && m.annotations?.niveaux?.[n]) modele = rattacherOccurrencesNiveau(modele, [g.occurrence], n).modele;
  const signature = signatureGroupe(modele, g.occurrence) ?? "";
  modele = modifierAnnotations(modele, (an, nouvelId) => {
    if (!id) id = nouvelId("u");
    an.profilsChemin[id] = { id, chemin, niveau: ancien ? ancien.niveau : niveau, empreinte: empreinteProfil(lu), occurrence: g.occurrence, signature, ...parametresDe(p) };
  }).modele;
  return { ok: true, modele, id };
}

export function profilCheminIntact(m: Modele, g: Pick<ProfilChemin, "occurrence" | "signature">): boolean {
  return signatureGroupe(m, g.occurrence) === g.signature;
}

/** Régénère avec des valeurs changées et, s'il est donné, un nouveau chemin. Refusé si modifié à la main. */
export function modifierProfilChemin(m: Modele, id: Id, changement: Partial<ParametresProfilChemin> & { readonly chemin?: SourceChemin } = {}): ResultatProfilChemin {
  const g = m.annotations?.profilsChemin?.[id];
  if (!g || !m.racine.occurrences[g.occurrence]) return { ok: false, erreur: "absent" };
  if (!profilCheminIntact(m, g)) return { ok: false, erreur: "construction" };
  const { chemin, ...valeurs } = changement;
  return poserProfilChemin(m, chemin ?? g.chemin, { ...parametresDe(g), ...valeurs }, g.niveau, id);
}

/** Retire un profil : son groupe et son annotation (un pas d'historique à l'appelant). */
export function retirerProfilChemin(m: Modele, id: Id): ResultatProfilChemin {
  const g = m.annotations?.profilsChemin?.[id];
  if (!g) return { ok: false, erreur: "absent" };
  const sans = m.racine.occurrences[g.occurrence] ? effacerEntites(m, [g.occurrence]).modele : m;
  return { ok: true, modele: modifierAnnotations(sans, (an) => void delete an.profilsChemin[id]).modele, id };
}

/**
 * Suivi (après chaque opération, dans le même pas) : profil dont le groupe a été effacé = oublié ; chemin devenu illisible
 * (escalier ou rampe supprimés) = retiré ; chemin changé = régénéré s'il est intact. Rend le modèle tel quel sinon.
 */
export function suivreProfilsChemin(m: Modele): Modele {
  const table = m.annotations?.profilsChemin;
  if (!table || Object.keys(table).length === 0) return m;
  let r = m;
  for (const id of Object.keys(table).sort()) {
    const g = r.annotations?.profilsChemin?.[id];
    if (!g) continue;
    const lu = lireChemin(r, g.chemin);
    if (!r.racine.occurrences[g.occurrence] || !lu) {
      const x = retirerProfilChemin(r, id);
      if (x.ok) r = x.modele;
      continue;
    }
    if (empreinteProfil(lu) === g.empreinte || !profilCheminIntact(r, g)) continue;
    const x = modifierProfilChemin(r, id);
    const y = x.ok ? x : retirerProfilChemin(r, id);
    if (y.ok) r = y.modele;
  }
  return r;
}

/** Profils du modèle dont le groupe existe encore, dans l'ordre de pose. */
export function profilsCheminDuModele(m: Modele): ProfilChemin[] {
  return Object.values(m.annotations?.profilsChemin ?? {})
    .filter((g) => m.racine.occurrences[g.occurrence])
    .sort((a, b) => numero(a.id) - numero(b.id));
}

export function profilCheminDeOccurrence(m: Modele, occurrence: Id): ProfilChemin | null {
  return Object.values(m.annotations?.profilsChemin ?? {}).find((g) => g.occurrence === occurrence && m.racine.occurrences[occurrence]) ?? null;
}

/** Composants du projet proposés comme élément répété (définitions de genre composant), triés par nom. */
export function composantsRepetables(m: Modele): { readonly id: Id; readonly nom: string }[] {
  return Object.values(m.definitions)
    .filter((d) => d.genre === "composant")
    .map((d) => ({ id: d.id, nom: d.nom }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id));
}

/** Nombre d'éléments répétés posés par un profil (pour le panneau). */
export function nombreElementsProfil(m: Modele, g: ProfilChemin): number {
  if (!g.element) return 0;
  const lu = lireChemin(m, g.chemin);
  return lu ? appuisElement(lu.points, g.element).length : 0;
}

/** Profil reçu (document, delta) : jamais cru sur parole. */
export function estProfilChemin(id: Id, v: unknown): v is ProfilChemin {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  const sectionsOk = Array.isArray(d["sections"]) && (d["sections"] as unknown[]).every((s) => typeof s === "object" && s !== null && typeof (s as Record<string, unknown>)["source"] === "object");
  return (
    d["id"] === id &&
    estSourceChemin(d["chemin"]) &&
    (d["niveau"] === null || typeof d["niveau"] === "string") &&
    typeof d["empreinte"] === "string" &&
    typeof d["occurrence"] === "string" &&
    typeof d["signature"] === "string" &&
    sectionsOk &&
    (d["element"] === null || (typeof d["element"] === "object" && !Array.isArray(d["element"]))) &&
    erreurParametresProfilChemin(d as unknown as ParametresProfilChemin) === null
  );
}
