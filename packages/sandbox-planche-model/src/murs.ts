/**
 * Murs à épaisseur de la Planche (cas 4 du catalogue des extensions, étape 4 : D4-F5-003). Pur : ni React, ni DOM.
 *
 * Un mur (`annotations.murs`, préfixe « w ») est un tracé d'axe (polyligne horizontale, ouverte ou fermée), une épaisseur,
 * une hauteur et un côté de référence : l'axe, le nu intérieur (le tracé est la face gauche du mur, dans le sens du
 * tracé) ou le nu extérieur (face droite). Sa géométrie est un groupe ordinaire de la racine (`occurrence`), extrudé
 * depuis son empreinte : il reste modifiable directement (pousser-tirer…).
 *
 * Jonctions, calculées à chaque pose :
 * - angle en L dans un tracé continu, ou entre deux murs qui se rejoignent par leurs extrémités : coupe d'onglet ;
 * - jonction en T (extrémité posée sur l'axe d'un autre mur) : le mur s'arrête contre la face du mur traversant ;
 * - croisement de deux axes, angle trop aigu, mur voisin modifié à la main : **signalés**, jamais corrigés en silence.
 * Un mur modifié à la main (sa géométrie n'est plus celle qui a été posée) n'est jamais régénéré.
 */
import type { BaieMur, Mur } from "./annotations.js";
import { type Definition, type Id, type Modele, type Occurrence, ajouterSegment, ajouterSegments, contexte, effacerEntites, grouperVide, modifierAnnotations, pousserTirer, rattacherOccurrencesNiveau, volume } from "./geometrie-libre.js";
import { altitudeFinie } from "./niveaux.js";
import { type Vec3, dist } from "./vecteur.js";

export type ReferenceMur = Mur["reference"];
export const REFERENCES_MUR: readonly ReferenceMur[] = ["axe", "interieur", "exterieur"];
/** Tolérance de coïncidence des points d'axe (m) et d'angle (cosinus de l'angle le plus aigu admis entre deux segments). */
const EPS = 1e-6;
const COS_AIGU = Math.cos((10 * Math.PI) / 180);

export type JonctionMur = "angle" | "te" | "croisement" | "aigu" | "voisin-modifie";
export type ErreurMur = "axe" | "epaisseur" | "hauteur" | "aigu" | "absent";

export interface ParametresMur {
  readonly epaisseur: number;
  readonly hauteur: number;
  readonly reference: ReferenceMur;
}

type P2 = { readonly x: number; readonly y: number };
const sous = (a: P2, b: P2): P2 => ({ x: a.x - b.x, y: a.y - b.y });
const plus = (a: P2, b: P2): P2 => ({ x: a.x + b.x, y: a.y + b.y });
const fois = (a: P2, k: number): P2 => ({ x: a.x * k, y: a.y * k });
const croix = (a: P2, b: P2): number => a.x * b.y - a.y * b.x;
const scal = (a: P2, b: P2): number => a.x * b.x + a.y * b.y;
const norme = (a: P2): number => Math.hypot(a.x, a.y);
const unit = (a: P2): P2 => fois(a, 1 / norme(a));
const gauche = (d: P2): P2 => ({ x: -d.y, y: d.x });
const memePoint = (a: P2, b: P2): boolean => norme(sous(a, b)) <= 1e-4;
/** Deux murs ne se joignent qu'à la même altitude d'axe (deux étages superposés ne se touchent pas). */
const memeAltitude = (a: Pick<Mur, "axe">, b: Pick<Mur, "axe">): boolean => Math.abs((a.axe[0]?.z ?? 0) - (b.axe[0]?.z ?? 0)) <= 1e-4;

/** Décalages gauche / droite de l'axe selon la référence (gauche positif). */
export function decalages(p: ParametresMur): { readonly g: number; readonly d: number } {
  if (p.reference === "interieur") return { g: 0, d: -p.epaisseur };
  if (p.reference === "exterieur") return { g: p.epaisseur, d: 0 };
  return { g: p.epaisseur / 2, d: -p.epaisseur / 2 };
}

/** Intersection des droites (a + t·u) et (b + s·v) ; `null` si parallèles. */
function intersection(a: P2, u: P2, b: P2, v: P2): P2 | null {
  const k = croix(u, v);
  if (Math.abs(k) < 1e-12) return null;
  return plus(a, fois(u, croix(sous(b, a), v) / k));
}

/** Projection paramétrique d'un point sur un segment : t ∈ ]0, 1[ et distance, ou `null` hors segment. */
function surSegment(p: P2, a: P2, b: P2): number | null {
  const ab = sous(b, a);
  const L2 = scal(ab, ab);
  if (L2 < EPS) return null;
  const t = scal(sous(p, a), ab) / L2;
  if (t <= 1e-6 || t >= 1 - 1e-6) return null;
  return norme(sous(p, plus(a, fois(ab, t)))) <= 1e-4 ? t : null;
}

const segmentsDe = (m: Pick<Mur, "axe" | "ferme">): [P2, P2][] => {
  const s: [P2, P2][] = [];
  for (let i = 0; i + 1 < m.axe.length; i++) s.push([m.axe[i]!, m.axe[i + 1]!]);
  if (m.ferme && m.axe.length > 2) s.push([m.axe[m.axe.length - 1]!, m.axe[0]!]);
  return s;
};

export interface EmpreinteMur {
  /** Contour extérieur (et contour intérieur d'un mur fermé), à l'altitude de l'axe. */
  readonly boucles: readonly (readonly Vec3[])[];
  readonly jonctions: readonly JonctionMur[];
  readonly erreur: "aigu" | null;
}

/**
 * Empreinte d'un mur (pur) d'après son axe, ses paramètres et les murs voisins : onglets aux angles du tracé et aux
 * extrémités jointes à l'extrémité d'un autre mur, arrêt contre la face d'un mur traversé (T), croisements signalés.
 */
export function empreinteMur(mur: Pick<Mur, "axe" | "ferme" | "epaisseur" | "hauteur" | "reference">, tous: readonly Pick<Mur, "id" | "axe" | "ferme" | "epaisseur" | "hauteur" | "reference">[] = []): EmpreinteMur {
  const voisins = tous.filter((w) => memeAltitude(w, mur));
  const z = mur.axe[0]?.z ?? 0;
  const { g, d } = decalages(mur);
  const segs = segmentsDe(mur);
  // Jonctions notées une fois par lieu (chaque côté du mur repasse par les mêmes sommets).
  const notees = new Map<string, JonctionMur>();
  const noter = (j: JonctionMur, p: P2) => notees.set(`${j}@${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)}`, j);
  let erreur: "aigu" | null = null;
  const dir = segs.map(([a, b]) => unit(sous(b, a)));
  /** Point du côté `off` à la jonction entre le segment i−1 (direction u) et i (direction v), au sommet s. */
  const onglet = (s: P2, u: P2, v: P2, offU: number, offV: number): P2 => {
    if (scal(u, v) < -COS_AIGU) {
      erreur = "aigu";
      noter("aigu", s);
    } else if (Math.abs(croix(u, v)) > 1e-9) noter("angle", s);
    return intersection(plus(s, fois(gauche(u), offU)), u, plus(s, fois(gauche(v), offV)), v) ?? plus(s, fois(gauche(v), offV));
  };
  const cotes = (off: number): P2[] => {
    const pts: P2[] = [];
    const n = segs.length;
    for (let i = 0; i < n; i++) {
      const [a] = segs[i]!;
      if (i === 0 && !mur.ferme) pts.push(bout(a, dir[0]!, off, "debut"));
      else {
        const u = dir[(i - 1 + n) % n]!;
        pts.push(onglet(a, u, dir[i]!, off, off));
      }
    }
    if (!mur.ferme) pts.push(bout(segs[n - 1]![1], dir[n - 1]!, off, "fin"));
    return pts;
  };
  /** Extrémité libre d'un tracé ouvert : onglet avec un mur joint par son extrémité, arrêt en T, sinon bout droit. */
  const bout = (s: P2, v: P2, off: number, quel: "debut" | "fin"): P2 => {
    const sortant = quel === "debut" ? v : fois(v, -1);
    for (const w of voisins) {
      const ws = segmentsDe(w);
      const wo = decalages(w);
      for (const [a, b] of ws) {
        // L entre deux murs : l'extrémité coïncide avec une extrémité (ouverte) du voisin.
        if (!w.ferme) {
          const debutW = memePoint(s, w.axe[0]!) && memePoint(a, w.axe[0]!);
          const finW = memePoint(s, w.axe[w.axe.length - 1]!) && memePoint(b, w.axe[w.axe.length - 1]!);
          if (debutW || finW) {
            // Direction du voisin en partant du point, et ses décalages gauche / droite dans ce sens.
            const away = debutW ? unit(sous(b, a)) : unit(sous(a, b));
            const La = debutW ? wo.g : -wo.d;
            const Ra = debutW ? wo.d : -wo.g;
            if (quel === "debut") return onglet(s, fois(away, -1), v, off === g ? -Ra : -La, off);
            return onglet(s, v, away, off, off === g ? La : Ra);
          }
        }
        // T : l'extrémité est sur l'axe du voisin, hors de ses extrémités.
        if (surSegment(s, a, b) !== null) {
          const e = unit(sous(b, a));
          const faces = [plus(s, fois(gauche(e), wo.g)), plus(s, fois(gauche(e), wo.d))];
          // Face du voisin du côté où part le mur.
          const face = faces.reduce((x, y) => (scal(sous(y, s), sortant) > scal(sous(x, s), sortant) ? y : x));
          const r = intersection(plus(s, fois(gauche(v), off)), v, face, e);
          if (r) {
            noter("te", s);
            return r;
          }
        }
      }
    }
    return plus(s, fois(gauche(v), off));
  };
  const gch = cotes(g);
  const drt = cotes(d);
  // Croisements : segments du mur qui coupent l'axe d'un voisin hors des extrémités et des T.
  for (const [a, b] of segs) {
    for (const w of voisins) {
      for (const [c, e] of segmentsDe(w)) {
        const k = croix(sous(b, a), sous(e, c));
        if (Math.abs(k) < 1e-12) continue;
        const t = croix(sous(c, a), sous(e, c)) / k;
        const s = croix(sous(c, a), sous(b, a)) / k;
        if (t > 1e-6 && t < 1 - 1e-6 && s > 1e-6 && s < 1 - 1e-6) noter("croisement", plus(a, fois(sous(b, a), t)));
      }
    }
  }
  const z3 = (p: P2): Vec3 => ({ x: p.x, y: p.y, z });
  const boucles = mur.ferme ? [gch.map(z3), drt.map(z3)] : [[...gch, ...drt.reverse()].map(z3)];
  return { boucles, jonctions: [...notees.values()], erreur };
}

const arrondi = (x: number): number => Math.round(x * 1e4);

/**
 * Signature d'un groupe de mur : sommets (au dixième de millimètre), transformation de l'occurrence, matières des faces et
 * verrou. Elle détecte une modification à la main (géométrie éditée, objet déplacé / tourné / mis à l'échelle, face peinte,
 * objet verrouillé) ; un tel mur n'est jamais régénéré. Nom, balise, matière de l'objet et données d'extension n'y entrent
 * pas : la régénération les garde.
 */
export function signatureGroupe(m: Modele, occurrence: Id): string | null {
  const o = m.racine.occurrences[occurrence];
  const def = o ? m.definitions[o.definition] : undefined;
  if (!o || !def) return null;
  const sommets = Object.values(def.contenu.sommets)
    .map((s) => `${arrondi(s.position.x)},${arrondi(s.position.y)},${arrondi(s.position.z)}`)
    .sort()
    .join(";");
  const matieres = Object.values(def.contenu.faces)
    .filter((f) => f.materiauRecto !== undefined || f.materiauVerso !== undefined)
    .map((f) => `${f.materiauRecto ?? ""}/${f.materiauVerso ?? ""}`)
    .sort()
    .join(";");
  return `${sommets}|T${o.transformation.map(arrondi).join(",")}|M${matieres}|${o.verrouille ? "V" : ""}`;
}

/** Murs du document dont le groupe existe encore (un groupe effacé efface le mur). */
export function mursDuModele(m: Modele): Mur[] {
  return Object.values(m.annotations?.murs ?? {}).filter((w) => m.racine.occurrences[w.occurrence] !== undefined);
}

/** Mur dont le groupe est donné. */
export const murDeOccurrence = (m: Modele, occurrence: Id): Mur | null => mursDuModele(m).find((w) => w.occurrence === occurrence) ?? null;

/** Le groupe du mur est-il encore celui qui a été posé ? */
export const murIntact = (m: Modele, w: Mur): boolean => signatureGroupe(m, w.occurrence) === w.signature;

function validerParametres(p: ParametresMur): ErreurMur | null {
  if (!(Number.isFinite(p.epaisseur) && p.epaisseur > 0)) return "epaisseur";
  if (!(Number.isFinite(p.hauteur) && p.hauteur > 0)) return "hauteur";
  return null;
}

/** Axe nettoyé : points consécutifs confondus retirés, même altitude que le premier ; fermé si le dernier revient au premier. */
export function nettoyerAxe(points: readonly Vec3[]): { readonly axe: Vec3[]; readonly ferme: boolean } | null {
  const z = points[0]?.z ?? 0;
  const axe: Vec3[] = [];
  for (const p of points) if (!axe.length || dist(axe[axe.length - 1]!, { ...p, z }) > 1e-4) axe.push({ x: p.x, y: p.y, z });
  let ferme = false;
  if (axe.length > 3 && dist(axe[0]!, axe[axe.length - 1]!) <= 1e-4) {
    axe.pop();
    ferme = true;
  }
  return axe.length >= 2 ? { axe, ferme } : null;
}

/** Segment de l'axe qui porte une baie entière : origine, direction, abscisses de début et de fin sur le segment. */
export function segmentDeBaie(w: Pick<Mur, "axe" | "ferme">, distance: number, largeur: number): { readonly a: P2; readonly u: P2; readonly s0: number; readonly s1: number; readonly longueur: number } | null {
  let cumul = 0;
  for (const [a, b] of segmentsDe(w)) {
    const L = norme(sous(b, a));
    if (distance >= cumul - 1e-9 && distance + largeur <= cumul + L + 1e-9) return { a, u: unit(sous(b, a)), s0: distance - cumul, s1: distance - cumul + largeur, longueur: L };
    cumul += L;
  }
  return null;
}

/**
 * Altitude de référence de l'allège : niveau fini du niveau du mur (son groupe y est rattaché et le niveau porte un sol
 * fini), sinon pied du mur. Rendue en altitude absolue avec son origine.
 */
export function baseDesBaies(m: Modele, w: Pick<Mur, "axe" | "occurrence">): { readonly z: number; readonly depuis: "fini" | "pied" } {
  const niveau = m.racine.occurrences[w.occurrence]?.niveau;
  const n = niveau ? m.annotations?.niveaux?.[niveau] : undefined;
  const fini = n ? altitudeFinie(n) : null;
  return fini === null ? { z: w.axe[0]?.z ?? 0, depuis: "pied" } : { z: fini, depuis: "fini" };
}

/**
 * Perce une baie de part en part dans le groupe d'un mur (pur ; `null` si la baie ne tient pas dans le mur construit).
 * Baie au-dessus du pied : rectangle tracé sur la face gauche, creusé de l'épaisseur jusqu'à la face opposée. Baie posée
 * au pied (porte) : bande tracée en travers de la face du dessous, creusée de la hauteur de la baie. Le volume retiré est
 * vérifié : largeur × hauteur × épaisseur, sinon la baie est refusée.
 */
function percerBaie(m: Modele, occ: Id, w: Pick<Mur, "axe" | "ferme" | "epaisseur" | "hauteur" | "reference">, b: BaieMur, base: number): Modele | null {
  const seg = segmentDeBaie(w, b.distance, b.largeur);
  if (!seg) return null;
  const zp = w.axe[0]?.z ?? 0;
  const z0 = base + b.allege;
  const z1 = z0 + b.hauteur;
  if (z0 < zp - 1e-6 || z1 > zp + w.hauteur - 1e-4) return null;
  const { g, d } = decalages(w);
  const L = gauche(seg.u);
  const pt = (s: number, off: number, z: number): Vec3 => {
    const p = plus(plus(seg.a, fois(seg.u, s)), fois(L, off));
    return { x: p.x, y: p.y, z };
  };
  const avant = volume(m, occ);
  if (avant === null) return null;
  const o = { dans: occ };
  // Coordonnées locales d'un point : abscisse sur le segment, décalage à gauche de l'axe, altitude.
  const local = (p: Vec3) => ({ s: scal(sous(p, seg.a), seg.u), off: scal(sous(p, seg.a), L), z: p.z });
  const dans = (v: number, a: number, c: number) => v >= a - 1e-6 && v <= c + 1e-6;
  let r: Modele;
  try {
    const auPied = z0 <= zp + 1e-6;
    r = auPied
      ? ajouterSegments(m, [[pt(seg.s0, g, zp), pt(seg.s0, d, zp)], [pt(seg.s1, g, zp), pt(seg.s1, d, zp)]], o).modele
      : ajouterSegments(m, [[pt(seg.s0, g, z0), pt(seg.s1, g, z0)], [pt(seg.s1, g, z0), pt(seg.s1, g, z1)], [pt(seg.s1, g, z1), pt(seg.s0, g, z1)], [pt(seg.s0, g, z1), pt(seg.s0, g, z0)]], o).modele;
    const c = contexte(r, occ);
    const face = Object.values(c.faces).find((f) => {
      const pts = f.exterieur.map((s) => local(c.sommets[s]!.position));
      if (f.trous.length || !pts.every((p) => dans(p.s, seg.s0, seg.s1))) return false;
      return auPied ? Math.abs(f.normale.z) > 0.9 && pts.every((p) => Math.abs(p.z - zp) < 1e-6) : Math.abs(f.normale.z) < 1e-6 && pts.every((p) => Math.abs(p.off - g) < 1e-6 && dans(p.z, z0, z1));
    });
    if (!face) return null;
    r = pousserTirer(r, face.id, auPied ? -(z1 - zp) : -(g - d), o).modele;
  } catch {
    return null;
  }
  const apres = volume(r, occ);
  return apres !== null && Math.abs(avant - apres - b.largeur * b.hauteur * w.epaisseur) <= 1e-6 * Math.max(1, avant) ? r : null;
}

/** Construit le groupe d'un mur depuis son empreinte : boucles tracées dans un groupe vide, face extrudée de la hauteur. */
function construire(m: Modele, emp: EmpreinteMur, hauteur: number): { modele: Modele; occurrence: Id } {
  const g = grouperVide(m, { nom: "Mur" });
  let modele = g.modele;
  const occ = g.occurrence;
  // Segments de chaque boucle, dans le groupe : la face (et son trou pour un mur fermé) naît de la fermeture.
  for (const b of emp.boucles) for (let i = 0; i < b.length; i++) modele = ajouterSegment(modele, b[i]!, b[(i + 1) % b.length]!, { dans: occ }).modele;
  // Mur fermé : la boucle intérieure a aussi créé une face pleine au centre ; elle est retirée.
  const contenu = () => contexte(modele, occ);
  const faces = Object.values(contenu().faces);
  const anneau = faces.find((f) => f.trous.length > 0) ?? faces[0];
  if (!anneau) return { modele, occurrence: occ };
  const autres = faces.filter((f) => f.id !== anneau.id).map((f) => f.id);
  if (autres.length) modele = effacerEntites(modele, autres, { dans: occ }).modele;
  const f = contenu().faces[anneau.id]!;
  const sens = f.normale.z >= 0 ? 1 : -1;
  modele = pousserTirer(modele, f.id, sens * hauteur, { dans: occ }).modele;
  return { modele, occurrence: occ };
}

export type ResultatMur = { readonly ok: true; readonly modele: Modele; readonly ids: readonly Id[]; readonly jonctions: readonly JonctionMur[] } | { readonly ok: false; readonly erreur: ErreurMur };

/**
 * Pose des murs (un pas d'historique à l'appelant : une seule opération rendue) : chaque tracé devient un mur ; les murs
 * voisins joints en L par leurs extrémités sont régénérés pour l'onglet, sauf s'ils ont été modifiés à la main
 * (jonction signalée « voisin modifié »).
 */
export function poserMurs(m: Modele, traces: readonly (readonly Vec3[])[], p: ParametresMur): ResultatMur {
  const e = validerParametres(p);
  if (e) return { ok: false, erreur: e };
  const nets = traces.map(nettoyerAxe);
  if (nets.some((n) => n === null) || nets.length === 0) return { ok: false, erreur: "axe" };
  let modele = m;
  const ids: Id[] = [];
  const toutes: JonctionMur[] = [];
  for (const n of nets as { axe: Vec3[]; ferme: boolean }[]) {
    const existants = mursDuModele(modele);
    const nouveau = { id: "", axe: n.axe, ferme: n.ferme, epaisseur: p.epaisseur, hauteur: p.hauteur, reference: p.reference };
    const emp = empreinteMur(nouveau, existants);
    if (emp.erreur) return { ok: false, erreur: "aigu" };
    const c = construire(modele, emp, p.hauteur);
    modele = c.modele;
    const signature = signatureGroupe(modele, c.occurrence) ?? "";
    let idMur = "";
    modele = modifierAnnotations(modele, (a, id) => {
      idMur = id("w");
      a.murs[idMur] = { ...nouveau, id: idMur, occurrence: c.occurrence, signature };
    }).modele;
    ids.push(idMur);
    toutes.push(...emp.jonctions);
    // Voisins à la même altitude joints par une extrémité : en L (extrémités communes, onglet) ou en T (leur extrémité
    // sur l'axe du nouveau mur, arrêt contre sa face), quel que soit l'ordre de tracé. Régénérés s'ils sont intacts.
    const segsNouveau = segmentsDe(n);
    for (const w of existants) {
      if (w.ferme || !memeAltitude(w, nouveau)) continue;
      const boutsW = [w.axe[0]!, w.axe[w.axe.length - 1]!];
      const enL = !n.ferme && [n.axe[0]!, n.axe[n.axe.length - 1]!].some((q) => boutsW.some((b) => memePoint(q, b)));
      const enT = boutsW.some((b) => segsNouveau.some(([a, c]) => surSegment(b, a, c) !== null));
      if (!enL && !enT) continue;
      if (!murIntact(modele, w)) {
        toutes.push("voisin-modifie");
        continue;
      }
      modele = regenerer(modele, w.id);
    }
  }
  return { ok: true, modele, ids, jonctions: toutes };
}

/**
 * Régénère un mur intact d'après les murs voisins : même identifiant, nouveau groupe qui garde les attributs de l'ancien
 * (nom, balise, matière de l'objet, masquage, repère, données d'extension, niveau ; nom et métadonnées de la définition).
 */
export function regenerer(m: Modele, id: Id): Modele {
  return reconstruireMur(m, id) ?? m;
}

/** Comme `regenerer`, mais `null` quand le mur ne peut pas être reconstruit (angle aigu, baie qui ne tient pas). */
export function reconstruireMur(m: Modele, id: Id): Modele | null {
  const w = m.annotations?.murs?.[id];
  if (!w) return null;
  const voisins = mursDuModele(m).filter((x) => x.id !== id);
  const emp = empreinteMur(w, voisins);
  if (emp.erreur) return null;
  const ancienne = m.racine.occurrences[w.occurrence];
  const ancienneDef = ancienne ? m.definitions[ancienne.definition] : undefined;
  const niveau = ancienne?.niveau ?? null;
  let modele = effacerEntites(m, [w.occurrence]).modele;
  const c = construire(modele, emp, w.hauteur);
  modele = c.modele;
  if (niveau) modele = rattacherOccurrencesNiveau(modele, [c.occurrence], niveau).modele;
  // Baies : percées dans l'ordre de leur distance, depuis l'altitude de référence du niveau du mur.
  const base = baseDesBaies(modele, { axe: w.axe, occurrence: c.occurrence }).z;
  for (const b of [...(w.baies ?? [])].sort((x, y) => x.distance - y.distance)) {
    const p = percerBaie(modele, c.occurrence, w, b, base);
    // Une baie qui ne tient plus (raccord changé près d'elle) : le mur n'est pas reconstruit, l'ancien reste.
    if (!p) return null;
    modele = p;
  }
  modele = reprendreAttributs(modele, c.occurrence, ancienne, ancienneDef);
  const signature = signatureGroupe(modele, c.occurrence) ?? "";
  return modifierAnnotations(modele, (a) => {
    a.murs[id] = { ...w, occurrence: c.occurrence, signature };
  }).modele;
}

/** Reporte sur le nouveau groupe les attributs de l'ancien (la géométrie et la transformation restent les nouvelles). */
export function reprendreAttributs(m: Modele, occ: Id, ancienne: Occurrence | undefined, ancienneDef: Definition | undefined): Modele {
  const o = m.racine.occurrences[occ];
  const def = o ? m.definitions[o.definition] : undefined;
  if (!o || !def || !ancienne) return m;
  const { id: _i, definition: _d, transformation: _t, niveau: _n, ...attributs } = ancienne;
  const occurrence: Occurrence = { ...o, ...attributs };
  const definition: Definition = ancienneDef ? { ...ancienneDef, id: def.id, genre: def.genre, contenu: def.contenu } : def;
  return { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [occ]: occurrence } }, definitions: { ...m.definitions, [def.id]: definition } };
}

/** Jonctions d'un mur posé, recalculées d'après ses voisins actuels (Info entité). */
export function jonctionsDuMur(m: Modele, w: Mur): { readonly angle: number; readonly te: number; readonly croisement: number } {
  const j = empreinteMur(w, mursDuModele(m).filter((x) => x.id !== w.id)).jonctions;
  const n = (k: JonctionMur) => j.filter((x) => x === k).length;
  return { angle: n("angle"), te: n("te"), croisement: n("croisement") };
}

/** Longueur de l'axe d'un mur (m). */
export function longueurAxe(w: Pick<Mur, "axe" | "ferme">): number {
  return segmentsDe(w).reduce((s, [a, b]) => s + norme(sous(b, a)), 0);
}

/** Mur reçu (document, delta) : jamais cru sur parole. */
export function estMur(id: Id, v: unknown): v is Mur {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const w = v as Record<string, unknown>;
  const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  const point = (p: unknown): boolean => typeof p === "object" && p !== null && fini((p as Vec3).x) && fini((p as Vec3).y) && fini((p as Vec3).z);
  return (
    w["id"] === id &&
    Array.isArray(w["axe"]) &&
    w["axe"].length >= 2 &&
    w["axe"].length <= 10000 &&
    w["axe"].every(point) &&
    typeof w["ferme"] === "boolean" &&
    fini(w["epaisseur"]) &&
    w["epaisseur"] > 0 &&
    fini(w["hauteur"]) &&
    w["hauteur"] > 0 &&
    (REFERENCES_MUR as readonly unknown[]).includes(w["reference"]) &&
    typeof w["occurrence"] === "string" &&
    typeof w["signature"] === "string" &&
    (w["baies"] === undefined || (Array.isArray(w["baies"]) && w["baies"].length <= 1000 && w["baies"].every(estBaie)))
  );
}

export const GENRES_BAIE = ["fenetre", "porte", "porte-fenetre", "ouverture"] as const;

/** Baie reçue (document, delta) : jamais crue sur parole. */
export function estBaie(v: unknown): v is BaieMur {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const b = v as Record<string, unknown>;
  const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  return (
    typeof b["id"] === "string" &&
    b["id"].length > 0 &&
    b["id"].length <= 40 &&
    (GENRES_BAIE as readonly unknown[]).includes(b["genre"]) &&
    fini(b["distance"]) &&
    b["distance"] >= 0 &&
    fini(b["largeur"]) &&
    b["largeur"] > 0 &&
    fini(b["hauteur"]) &&
    b["hauteur"] > 0 &&
    fini(b["allege"]) &&
    b["allege"] >= 0 &&
    (b["vantaux"] === 1 || b["vantaux"] === 2) &&
    (b["main"] === "gauche" || b["main"] === "droite") &&
    (b["cote"] === "gauche" || b["cote"] === "droite")
  );
}

/**
 * Chaînes d'arêtes (Murs depuis les arêtes) : les arêtes données de la racine, ordonnées en polylignes continues
 * (une boucle revient à son premier point). Arêtes non horizontales ignorées.
 */
export function chainesDAretes(m: Modele, aretes: readonly Id[]): Vec3[][] {
  const c = m.racine;
  const pos = (s: Id) => c.sommets[s]!.position;
  const restantes = new Set(aretes.filter((a) => c.aretes[a] && Math.abs(pos(c.aretes[a]!.a).z - pos(c.aretes[a]!.b).z) < 1e-6));
  const chaines: Vec3[][] = [];
  while (restantes.size) {
    const premiere = [...restantes][0]!;
    restantes.delete(premiere);
    const ar = c.aretes[premiere]!;
    const ids: Id[] = [ar.a, ar.b];
    const prolonger = (bout: "debut" | "fin") => {
      for (;;) {
        const s = bout === "fin" ? ids[ids.length - 1]! : ids[0]!;
        const suivante = [...restantes].find((a) => c.aretes[a]!.a === s || c.aretes[a]!.b === s);
        if (!suivante) return;
        restantes.delete(suivante);
        const x = c.aretes[suivante]!;
        const autre = x.a === s ? x.b : x.a;
        if (bout === "fin") ids.push(autre);
        else ids.unshift(autre);
      }
    };
    prolonger("fin");
    prolonger("debut");
    chaines.push(ids.map(pos));
  }
  return chaines;
}

/** Supprime l'annotation d'un mur (sa géométrie reste, comme un groupe ordinaire). */
export function oublierMur(m: Modele, id: Id): Modele {
  if (!m.annotations?.murs?.[id]) return m;
  return modifierAnnotations(m, (a) => {
    delete a.murs[id];
  }).modele;
}
