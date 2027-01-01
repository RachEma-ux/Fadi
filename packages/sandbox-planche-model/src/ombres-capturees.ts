/**
 * Famille F17 « Analyses », lot 4 (mission M4 ; D6-F9a-019, D6-F9a-036) : capturer l'ombre sur une face, série d'une
 * journée, ombres cumulées.
 *
 * - **Capturer l'ombre** : pour la face choisie et un instant (date et heure des Ombres, Emplacement requis), les
 *   triangles des objets de la Planche situés du côté du soleil sont projetés sur le plan de la face **selon la direction
 *   du soleil**, par le calcul de « Projeter sur une face » (F02, lot 5 : `projeterSurContour`, `projeterPointSurPlan`),
 *   écrit une seule fois. Le contour de la réunion de leurs ombres, coupé au bord de la face, devient un groupe nommé
 *   « Ombre JJ.MM HH h MM » rangé sous la balise « Ombres capturées », avec son aire (m²). Un seul pas d'annulation.
 * - **Série** : plusieurs heures d'une journée, un groupe par heure qui porte ombre, le tout en un seul pas.
 * - **Ombres cumulées** : part du temps où chaque point de la grille (socle du lot 0) est à l'ombre pendant que le soleil
 *   est levé, sur la période. C'est le calcul des heures d'ensoleillement du lot 3 (`calculerEnsoleillement` :
 *   `silhouetteMasques` une fois par point, `estMasque` à chaque instant), repris tel quel puis rapporté aux heures de
 *   soleil levé : aucun second moteur. Affichage seul, le modèle n'est pas modifié.
 *
 * Unités : m² (aires), heures (h), part du temps en % ; angles en degrés. Le résultat est un **calcul** : aucune
 * exigence n'est appliquée, `conformite: "non-evaluee"`.
 */
import { type FaceAnalyse, type LieuAnalyse, aireContourPlan, decalageAnalyse, motifHeureAnalyse } from "./analyse-solaire.js";
import { type AvancementEnsoleillement, type DemandeEnsoleillement, type RefusEnsoleillement, type ResultatEnsoleillement, calculerEnsoleillement, preparerEnsoleillement } from "./ensoleillement.js";
import { type Contexte, type Id, type Modele, type Resultat, ajouterSegments, baliserOccurrences, contexte, effacerEntites, grouperVide, modifierAnnotations, positionsFace } from "./geometrie-libre.js";
import { projeterPointSurPlan, projeterSurContour } from "./projeter-face-f02.js";
import { type MaillagePlanche, maillagesPlanche } from "./representation.js";
import { type MaillageMasques, PAS_SILHOUETTE, auPole, dateDuRang, positionSoleil, rangDuJour } from "./soleil-l5.js";
import { type Vec3, add, cross, dot, normalize, scale, sub, v3 } from "./vecteur.js";

// ——————————————————————————————————————————————————————————————— Noms, balise, hypothèses

export const NOM_BALISE_OMBRES = "Ombres capturées";
/** Couleur de la balise (reprise de la balise « Étude solaire » du lot 2 : aucune nouvelle couleur). */
export const COULEUR_BALISE_OMBRES = "#d97706";

/** Hypothèses écrites avec chaque ombre capturée (description du groupe, panneau). */
export const HYPOTHESES_OMBRE: readonly string[] = Object.freeze([
  "Position du soleil : algorithme de la NOAA (d'après J. Meeus), hauteur géométrique sans réfraction atmosphérique.",
  "Ombre portée par les objets visibles de la Planche situés du côté du soleil ; projection exacte selon la direction du soleil (calcul de « Projeter sur une face »).",
  "Relief lointain et bâtiments non modélisés : non évalués.",
  "Ombre propre : la face est étudiée du côté de sa normale ; si le soleil est derrière, elle est entièrement à l'ombre (refus motivé).",
]);

/** Hypothèses des ombres cumulées : celles du lot 3 (mêmes masques, même période), plus la définition de la part. */
export const HYPOTHESES_OMBRES_CUMULEES: readonly string[] = Object.freeze([
  "Position du soleil : algorithme de la NOAA (d'après J. Meeus), hauteur géométrique sans réfraction atmosphérique.",
  `Masques : objets de la Planche seulement, silhouette par tranches d'azimut de ${PAS_SILHOUETTE}° vue de chaque point.`,
  "Relief lointain et bâtiments non modélisés : non évalués.",
  "Soleil pris au milieu de chaque pas de temps ; un jour calculé représente les jours jusqu'au suivant.",
  "Part à l'ombre = temps où le soleil est levé mais derrière la face ou masqué, rapporté au temps où le soleil est levé ; la nuit n'est pas comptée.",
]);

export type RefusOmbre = "emplacement" | "pole" | "face" | "date" | "heure" | "fuseau" | "heure-sautee" | "heure-repetee" | "nuit" | "dos" | "rien";

/** Refus motivés (texte d'interface, français source ; traduction dans `en.json` à l'implémentation). */
export const MESSAGES_REFUS_OMBRE: Readonly<Record<RefusOmbre, string>> = Object.freeze({
  fuseau: "Heure légale non évaluée : aucune source de fuseaux serveur qualifiée pour cet instant.",
  "heure-sautee": "Capturer l'ombre : cette heure n'existe pas ce jour-là (passage à l'heure d'été), aucun instant n'est calculé.",
  "heure-repetee": "Capturer l'ombre : cette heure existe deux fois ce jour-là (retour à l'heure d'hiver), l'instant n'est pas unique.",
  emplacement: "Capturer l'ombre : déclarez d'abord l'Emplacement (panneau Emplacement) ; Fadi ne devine pas le lieu.",
  pole: "Capturer l'ombre : à un pôle, l'azimut du soleil n'est pas défini ; l'ombre n'est pas évaluée.",
  face: "Capturer l'ombre : choisissez d'abord la face qui reçoit l'ombre.",
  date: "Capturer l'ombre : la date n'existe pas.",
  heure: "Capturer l'ombre : l'heure doit être comprise entre 0:00 et 24:00.",
  nuit: "Le soleil est couché à cette heure : aucune ombre à capturer.",
  dos: "La face tourne le dos au soleil à cette heure : elle est entièrement à l'ombre. Inversez la face si c'est l'autre côté que vous étudiez.",
  rien: "Rien ne porte ombre sur cette face à cette heure.",
});

const deux = (n: number) => String(n).padStart(2, "0");
/** Heure et minute arrondies à la minute (24:00 reste 24 h 00). */
const heureMinute = (h: number): [number, number] => {
  const t = Math.round(h * 60);
  return [Math.floor(t / 60), t % 60];
};

/** « Ombre 21.06 14 h 00 » : nom du groupe d'une ombre capturée. */
export function nomOmbre(date: { readonly mois: number; readonly jour: number }, heure: number): string {
  const [h, mn] = heureMinute(heure);
  return `Ombre ${deux(date.jour)}.${deux(date.mois)} ${deux(h)} h ${deux(mn)}`;
}

/** Aire au format de la Planche (deux décimales, virgule française). */
const texteAire = (a: number) => `${a.toFixed(2).replace(".", ",")} m²`;

// ——————————————————————————————————————————————————————————————— Ombre sur une face (calcul pur)

export interface DemandeOmbre {
  /** Face qui reçoit l'ombre (coordonnées du modèle) ; `null` : aucune face choisie. */
  readonly face: FaceAnalyse | null;
  /** Objets qui portent ombre (triangles monde) : `maillagesOmbre(m)` exclut les ombres déjà capturées. */
  readonly maillages: readonly MaillageMasques[];
  /** `null` : pas d'Emplacement déclaré, capture refusée. */
  readonly lieu: LieuAnalyse | null;
  readonly date: { readonly mois: number; readonly jour: number };
  /** Heure légale (fuseau et longitude connus), sinon heure solaire ; décimale, 0 à 24. */
  readonly heure: number;
}

export interface OmbreCapturee {
  readonly nom: string;
  readonly cle: string;
  readonly date: { readonly mois: number; readonly jour: number };
  readonly heure: number;
  readonly legale: boolean;
  readonly azimut: number | null;
  readonly hauteur: number;
  /** Vers le soleil, repère du dessin (unitaire). */
  readonly direction: Vec3;
  /** Contour de l'ombre sur la face (coordonnées du modèle), orienté : l'ombre est à gauche vue du côté de la normale. */
  readonly segments: readonly (readonly [Vec3, Vec3])[];
  /** Aire de l'ombre (m²) et aire de la face, trous déduits. */
  readonly aire: number;
  readonly aireFace: number;
  readonly hypotheses: readonly string[];
  readonly conformite: "non-evaluee";
}

export type ResultatOmbre = { readonly ok: true; readonly ombre: OmbreCapturee } | { readonly ok: false; readonly refus: RefusOmbre };

/** Soleil trop rasant (sinus de la hauteur sur la face) : projection instable, traité comme « dos ». */
const RASANT = 1e-3;

type P2 = readonly [number, number];
interface Morceau {
  a: P2;
  b: P2;
}

const croix2 = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const aireSignee = (p: readonly P2[]) => p.reduce((s, q, i) => s + q[0] * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * q[1], 0) / 2;

function dansPolygone(x: number, y: number, poly: readonly P2[]): boolean {
  let d = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}

/** Coupe le polygone (triangle) au demi-espace `h > 0` (côté du soleil). */
function couperDemiEspace(pts: readonly Vec3[], h: (p: Vec3) => number): Vec3[] {
  const r: Vec3[] = [];
  for (let i = 0; i < pts.length; i++) {
    const P = pts[i]!;
    const Q = pts[(i + 1) % pts.length]!;
    const hp = h(P);
    const hq = h(Q);
    if (hp > 0) r.push(P);
    if (hp > 0 !== hq > 0) r.push(add(P, scale(sub(Q, P), hp / (hp - hq))));
  }
  return r;
}

/**
 * Ombre portée sur la face par les maillages, le soleil étant dans la direction `s` (unitaire, devant la face).
 * Réunion des triangles projetés, coupée au bord de la face : contour orienté (ombre à gauche) et aire exacte (formule
 * de Green sur le contour).
 */
export function ombreSurFace(face: Pick<FaceAnalyse, "exterieur" | "trous" | "normale">, maillages: readonly MaillageMasques[], s: Vec3): { readonly segments: [Vec3, Vec3][]; readonly aire: number } {
  const n = normalize(face.normale);
  const o = face.exterieur[0]!;
  const ref = Math.abs(n.z) < 0.9 ? v3(0, 0, 1) : v3(1, 0, 0);
  const u = normalize(cross(ref, n));
  const w = cross(n, u);
  const en2 = (p: Vec3): P2 => [dot(sub(p, o), u), dot(sub(p, o), w)];
  const en3 = (q: P2): Vec3 => add(o, add(scale(u, q[0]), scale(w, q[1])));
  // Contour de la face : extérieur dans le sens direct, trous dans l'autre (la face est à gauche de son bord).
  const oriente = (b: P2[], direct: boolean) => (aireSignee(b) > 0 === direct ? b : [...b].reverse());
  const boucles = [oriente(face.exterieur.map(en2), true), ...face.trous.map((t) => oriente(t.map(en2), false))];
  const xs = boucles[0]!.map((q) => q[0]);
  const ys = boucles[0]!.map((q) => q[1]);
  const [bx0, bx1, by0, by1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const taille = Math.max(1, bx1 - bx0, by1 - by0);
  const EPS = 1e-7 * taille;
  const dansFace = (q: P2) => dansPolygone(q[0], q[1], boucles[0]!) && !boucles.slice(1).some((t) => dansPolygone(q[0], q[1], t));
  // Hauteur au-dessus du plan, du côté de la normale (le soleil y est) : seule cette partie porte ombre.
  const h = (p: Vec3) => dot(sub(p, o), n) - 1e-9;

  const polygones: P2[][] = [];
  const aretes3: [Vec3, Vec3][] = [];
  for (const mm of maillages) {
    const P = mm.positions;
    for (let k = 0; k + 2 < mm.triangles.length; k += 3) {
      const tri = [0, 1, 2].map((j) => {
        const i = mm.triangles[k + j]! * 3;
        return v3(P[i]!, P[i + 1]!, P[i + 2]!);
      });
      const c = couperDemiEspace(tri, h);
      if (c.length < 3) continue;
      const proj = c.map((p) => projeterPointSurPlan(p, o, n, s)!);
      let q = proj.map(en2);
      const a = aireSignee(q);
      if (Math.abs(a) < EPS * EPS) continue;
      const qx = q.map((z) => z[0]);
      const qy = q.map((z) => z[1]);
      if (Math.max(...qx) < bx0 - EPS || Math.min(...qx) > bx1 + EPS || Math.max(...qy) < by0 - EPS || Math.min(...qy) > by1 + EPS) continue;
      const cc = a > 0 ? c : [...c].reverse();
      q = a > 0 ? q : [...q].reverse();
      polygones.push(q);
      // Arêtes du morceau de triangle côté soleil, avant projection : elles sont projetées par le calcul de F02.
      cc.forEach((p, i) => aretes3.push([p, cc[(i + 1) % cc.length]!]));
    }
  }
  if (!polygones.length) return { segments: [], aire: 0 };
  // Projection selon le soleil et coupe au bord de la face : le calcul de « Projeter sur une face » (F02).
  const coupees = projeterSurContour(face, aretes3, s).segments;
  const candidats: Morceau[] = coupees.map(([A, B]) => ({ a: en2(A), b: en2(B) }));
  for (const b of boucles) b.forEach((q, i) => candidats.push({ a: q, b: b[(i + 1) % b.length]! }));
  // Arêtes de découpe : toutes celles des ombres et du bord.
  const coupes: Morceau[] = [];
  for (const q of polygones) q.forEach((p, i) => coupes.push({ a: p, b: q[(i + 1) % q.length]! }));
  for (const b of boucles) b.forEach((q, i) => coupes.push({ a: q, b: b[(i + 1) % b.length]! }));

  // Index en grille des arêtes de découpe et des ombres : chaque recherche ne voit que ses voisines (calcul quasi
  // linéaire en nombre de triangles au lieu de quadratique ; le résultat est le même).
  const boiteDe = (pts: readonly P2[]): Boite2 => [Math.min(...pts.map((z) => z[0])), Math.min(...pts.map((z) => z[1])), Math.max(...pts.map((z) => z[0])), Math.max(...pts.map((z) => z[1]))];
  const indexCoupes = indexGrille(coupes.map((e) => boiteDe([e.a, e.b])));
  const indexOmbres = indexGrille(polygones.map(boiteDe));
  const dansOmbre = (q: P2) => dansFace(q) && indexOmbres([q[0], q[1], q[0], q[1]]).some((k) => { const poly = polygones[k]!; return poly.every((p, i) => croix2(p, poly[(i + 1) % poly.length]!, q) > 0); });
  const gardes = new Map<string, Morceau>();
  const cle = (q: P2) => `${Math.round(q[0] / EPS / 10)},${Math.round(q[1] / EPS / 10)}`;
  for (const m of candidats) {
    const dx = m.b[0] - m.a[0];
    const dy = m.b[1] - m.a[1];
    const l2 = dx * dx + dy * dy;
    if (l2 < EPS * EPS) continue;
    const ts = [0, 1];
    const mx0 = Math.min(m.a[0], m.b[0]) - EPS, mx1 = Math.max(m.a[0], m.b[0]) + EPS;
    const my0 = Math.min(m.a[1], m.b[1]) - EPS, my1 = Math.max(m.a[1], m.b[1]) + EPS;
    for (const ke of indexCoupes([mx0, my0, mx1, my1])) {
      const e = coupes[ke]!;
      if (Math.max(e.a[0], e.b[0]) < mx0 || Math.min(e.a[0], e.b[0]) > mx1 || Math.max(e.a[1], e.b[1]) < my0 || Math.min(e.a[1], e.b[1]) > my1) continue;
      const ex = e.b[0] - e.a[0];
      const ey = e.b[1] - e.a[1];
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12 * Math.sqrt(l2 * (ex * ex + ey * ey))) {
        // Parallèles : si alignées, les extrémités de l'autre arête découpent celle-ci.
        if (Math.abs(croix2(m.a, m.b, e.a)) / Math.sqrt(l2) > EPS) continue;
        for (const p of [e.a, e.b]) ts.push(((p[0] - m.a[0]) * dx + (p[1] - m.a[1]) * dy) / l2);
        continue;
      }
      const t = ((e.a[0] - m.a[0]) * ey - (e.a[1] - m.a[1]) * ex) / den;
      const v = ((e.a[0] - m.a[0]) * dy - (e.a[1] - m.a[1]) * dx) / den;
      if (v >= -1e-9 && v <= 1 + 1e-9) ts.push(t);
    }
    const tt = ts.filter((t) => t >= 0 && t <= 1).sort((x, y) => x - y);
    const l = Math.sqrt(l2);
    const nx = -dy / l;
    const ny = dx / l;
    const d = 20 * EPS;
    for (let i = 0; i + 1 < tt.length; i++) {
      if ((tt[i + 1]! - tt[i]!) * l < EPS) continue;
      const A: P2 = [m.a[0] + dx * tt[i]!, m.a[1] + dy * tt[i]!];
      const B: P2 = [m.a[0] + dx * tt[i + 1]!, m.a[1] + dy * tt[i + 1]!];
      const M: P2 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
      const gauche = dansOmbre([M[0] + nx * d, M[1] + ny * d]);
      const droite = dansOmbre([M[0] - nx * d, M[1] - ny * d]);
      if (gauche === droite) continue;
      const [p, q] = gauche ? [A, B] : [B, A];
      gardes.set(`${cle(p)}>${cle(q)}`, { a: p, b: q });
    }
  }
  // Extrémités presque confondues (arrondis de la projection) ramenées à un seul point : le contour se ferme.
  // Recherche dans les cases voisines d'une grille de pas 20 EPS : même règle que de parcourir tous les points retenus.
  const reps = new Map<string, P2[]>();
  const pasSnap = 20 * EPS;
  const snap = (q: P2): P2 => {
    const i = Math.floor(q[0] / pasSnap);
    const j = Math.floor(q[1] / pasSnap);
    let meilleur: P2 | null = null;
    for (let di = -1; di <= 1 && !meilleur; di++)
      for (let dj = -1; dj <= 1 && !meilleur; dj++) meilleur = reps.get(`${i + di},${j + dj}`)?.find((r) => Math.hypot(r[0] - q[0], r[1] - q[1]) < pasSnap) ?? null;
    if (meilleur) return meilleur;
    const k = `${i},${j}`;
    reps.set(k, [...(reps.get(k) ?? []), q]);
    return q;
  };
  const nets = new Map<string, Morceau>();
  for (const m of gardes.values()) {
    const a = snap(m.a);
    const b = snap(m.b);
    if (a !== b) nets.set(`${a[0]},${a[1]}>${b[0]},${b[1]}`, { a, b });
  }
  const morceaux = fusionnerAlignes([...nets.values()], EPS);
  const aire = morceaux.reduce((sum, m) => sum + (m.a[0] * m.b[1] - m.b[0] * m.a[1]) / 2, 0);
  return { segments: morceaux.map((m) => [en3(m.a), en3(m.b)]), aire: Math.max(0, aire) };
}

type Boite2 = readonly [number, number, number, number];

/**
 * Index en grille régulière de boîtes 2D (x0, y0, x1, y1) : rend, sans doublon, les éléments dont la boîte peut toucher
 * la boîte demandée (les éléments hors de l'étendue de la grille sont rangés dans les cases du bord).
 */
function indexGrille(boites: readonly Boite2[]): (b: Boite2) => number[] {
  if (!boites.length) return () => [];
  const n = Math.max(1, Math.min(256, Math.ceil(Math.sqrt(boites.length))));
  let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
  for (const b of boites) {
    gx0 = Math.min(gx0, b[0]); gy0 = Math.min(gy0, b[1]); gx1 = Math.max(gx1, b[2]); gy1 = Math.max(gy1, b[3]);
  }
  const cx = (gx1 - gx0) / n || 1;
  const cy = (gy1 - gy0) / n || 1;
  const col = (x: number) => Math.min(n - 1, Math.max(0, Math.floor((x - gx0) / cx)));
  const lig = (y: number) => Math.min(n - 1, Math.max(0, Math.floor((y - gy0) / cy)));
  const cases: number[][] = Array.from({ length: n * n }, () => []);
  boites.forEach((b, k) => {
    for (let j = lig(b[1]); j <= lig(b[3]); j++) for (let i = col(b[0]); i <= col(b[2]); i++) cases[j * n + i]!.push(k);
  });
  const vu = new Int32Array(boites.length);
  let tour = 0;
  return (b) => {
    tour++;
    const sortie: number[] = [];
    for (let j = lig(b[1]); j <= lig(b[3]); j++)
      for (let i = col(b[0]); i <= col(b[2]); i++)
        for (const k of cases[j * n + i]!) if (vu[k] !== tour) {
          vu[k] = tour;
          sortie.push(k);
        }
    return sortie;
  };
}

/** Réunit les morceaux bout à bout et alignés (un sommet traversé par un seul contour) : moins d'arêtes posées. */
function fusionnerAlignes(ms: Morceau[], eps: number): Morceau[] {
  const k = (q: P2) => `${Math.round(q[0] / eps / 10)},${Math.round(q[1] / eps / 10)}`;
  const depart = new Map<string, Morceau[]>();
  const arrivee = new Map<string, number>();
  for (const m of ms) {
    depart.set(k(m.a), [...(depart.get(k(m.a)) ?? []), m]);
    arrivee.set(k(m.b), (arrivee.get(k(m.b)) ?? 0) + 1);
  }
  const fait = new Set<Morceau>();
  const sortie: Morceau[] = [];
  const aligne = (m: Morceau, s: Morceau) => Math.abs(croix2(m.a, m.b, s.b)) / Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]) < eps && (m.b[0] - m.a[0]) * (s.b[0] - s.a[0]) + (m.b[1] - m.a[1]) * (s.b[1] - s.a[1]) > 0;
  const simple = (q: P2) => (depart.get(k(q))?.length ?? 0) === 1 && arrivee.get(k(q)) === 1;
  for (const m0 of ms) {
    if (fait.has(m0)) continue;
    // Remonte au début de la chaîne alignée, puis la parcourt.
    let debut = m0;
    for (let garde = 0; garde < ms.length && simple(debut.a); garde++) {
      const prec = ms.find((x) => !fait.has(x) && x !== debut && k(x.b) === k(debut.a));
      if (!prec || !aligne(prec, debut) || prec === m0) break;
      debut = prec;
    }
    let cur: Morceau = { a: debut.a, b: debut.b };
    fait.add(debut);
    for (;;) {
      if (!simple(cur.b)) break;
      const suiv = depart.get(k(cur.b))![0]!;
      if (fait.has(suiv) || !aligne(cur, suiv)) break;
      fait.add(suiv);
      cur = { a: cur.a, b: suiv.b };
    }
    sortie.push(cur);
  }
  return sortie;
}

const dateValide = (annee: number, d: { mois: number; jour: number }) => Number.isInteger(d.mois) && Number.isInteger(d.jour) && d.mois >= 1 && d.mois <= 12 && d.jour >= 1 && dateDuRang(annee, rangDuJour(annee, d.mois, d.jour)).jour === d.jour;

/** Ombre portée sur la face à l'instant demandé ; refus motivé si les données manquent ou si rien ne porte ombre. */
export function calculerOmbre(d: DemandeOmbre): ResultatOmbre {
  if (!d.lieu || !Number.isFinite(d.lieu.latitude)) return { ok: false, refus: "emplacement" };
  if (auPole(d.lieu.latitude)) return { ok: false, refus: "pole" };
  if (!d.face || d.face.exterieur.length < 3) return { ok: false, refus: "face" };
  if (!dateValide(d.lieu.annee, d.date)) return { ok: false, refus: "date" };
  if (!(d.heure >= 0 && d.heure <= 24)) return { ok: false, refus: "heure" };
  const motif = motifHeureAnalyse(d.lieu, d.date.mois, d.date.jour, d.heure);
  if (motif) return { ok: false, refus: motif === "sautee" ? "heure-sautee" : "heure-repetee" };
  const decalage = decalageAnalyse(d.lieu, d.date.mois, d.date.jour, d.heure);
  if (decalage === undefined) return { ok: false, refus: "fuseau" };
  const sol = positionSoleil({ annee: d.lieu.annee, mois: d.date.mois, jour: d.date.jour, heure: d.heure, decalageMinutes: decalage, latitude: d.lieu.latitude, longitude: d.lieu.longitude ?? null, nord: d.lieu.nord ?? 0 });
  if (sol.hauteur <= 0) return { ok: false, refus: "nuit" };
  if (dot(sol.direction, normalize(d.face.normale)) <= RASANT) return { ok: false, refus: "dos" };
  const r = ombreSurFace(d.face, d.maillages, sol.direction);
  if (!r.segments.length || r.aire < 1e-6) return { ok: false, refus: "rien" };
  const aireFace = Math.max(0, aireContourPlan(d.face.exterieur) - d.face.trous.reduce((s, t) => s + aireContourPlan(t), 0));
  return {
    ok: true,
    ombre: {
      nom: nomOmbre(d.date, d.heure),
      cle: d.face.cle,
      date: d.date,
      heure: d.heure,
      legale: sol.legale,
      azimut: sol.azimut,
      hauteur: sol.hauteur,
      direction: sol.direction,
      segments: r.segments,
      aire: Math.min(r.aire, aireFace),
      aireFace,
      hypotheses: HYPOTHESES_OMBRE,
      conformite: "non-evaluee",
    },
  };
}

// ——————————————————————————————————————————————————————————————— Série d'une journée

/** Plafond de la série (une ombre par heure demandée, comme les 96 scènes de l'étude solaire). */
export const MAX_SERIE_OMBRES = 96;

export interface DemandeSerieOmbres extends Omit<DemandeOmbre, "heure"> {
  /** Heures De / À (bornes comprises) et pas (minutes, 5 à 240). */
  readonly de: number;
  readonly a: number;
  readonly pasMinutes: number;
}

export type RefusSerieOmbres = RefusOmbre | "pas" | "trop";

/** Heures de la série : De, puis tous les pas, jusqu'à À compris (à la minute près). */
export function heuresSerieOmbres(de: number, a: number, pasMinutes: number): number[] {
  const r: number[] = [];
  const debut = Math.round(de * 60);
  const fin = Math.round(a * 60);
  for (let t = debut; t <= fin && r.length <= MAX_SERIE_OMBRES; t += pasMinutes) r.push(t / 60);
  return r;
}

/**
 * Série : une ombre par heure. Les heures sans ombre (nuit, soleil derrière la face, rien ne porte ombre) sont rendues à
 * part avec leur motif ; la série est refusée si aucune heure ne donne d'ombre (motif de la première heure).
 */
export interface ResultatSerieOmbres {
  readonly ok: true;
  readonly ombres: readonly OmbreCapturee[];
  readonly ignorees: readonly { readonly heure: number; readonly refus: RefusOmbre }[];
}

export function serieOmbres(d: DemandeSerieOmbres): ResultatSerieOmbres | { readonly ok: false; readonly refus: RefusSerieOmbres } {
  if (!d.lieu || !Number.isFinite(d.lieu.latitude)) return { ok: false, refus: "emplacement" };
  if (auPole(d.lieu.latitude)) return { ok: false, refus: "pole" };
  if (!d.face) return { ok: false, refus: "face" };
  if (!(d.de >= 0 && d.a <= 24 && d.de <= d.a)) return { ok: false, refus: "heure" };
  if (!(Number.isInteger(d.pasMinutes) && d.pasMinutes >= 5 && d.pasMinutes <= 240)) return { ok: false, refus: "pas" };
  const heures = heuresSerieOmbres(d.de, d.a, d.pasMinutes);
  if (heures.length > MAX_SERIE_OMBRES) return { ok: false, refus: "trop" };
  const ombres: OmbreCapturee[] = [];
  const ignorees: { heure: number; refus: RefusOmbre }[] = [];
  for (const heure of heures) {
    const r = calculerOmbre({ ...d, heure });
    if (r.ok) ombres.push(r.ombre);
    else if (r.refus === "date" || r.refus === "fuseau") return { ok: false, refus: r.refus };
    else ignorees.push({ heure, refus: r.refus });
  }
  if (!ombres.length) return { ok: false, refus: ignorees[0]?.refus ?? "rien" };
  return { ok: true, ombres, ignorees };
}

// ——————————————————————————————————————————————————————————————— Pose dans le modèle (un pas)

/** Texte rangé dans la description du groupe : date, heure, aire, soleil, conformité non évaluée. */
export function descriptionOmbre(o: OmbreCapturee, annee: number): string {
  const [h, mn] = heureMinute(o.heure);
  return [
    `Ombre portée le ${deux(o.date.jour)}.${deux(o.date.mois)}.${annee} à ${deux(h)} h ${deux(mn)} (heure ${o.legale ? "légale" : "solaire"}) sur la face ${o.cle}.`,
    `Aire : ${texteAire(o.aire)} sur ${texteAire(o.aireFace)}.`,
    o.azimut === null
      ? `Soleil : azimut non évalué, hauteur ${o.hauteur.toFixed(1).replace(".", ",")}°.`
      : `Soleil : azimut ${o.azimut.toFixed(1).replace(".", ",")}°, hauteur ${o.hauteur.toFixed(1).replace(".", ",")}°.`,
    "Conformité : non évaluée.",
  ].join(" ");
}

/** Le texte ci-dessus, et lui seul : jour, mois, année, heures, minutes. */
export const OMBRE_ECRITE = /^Ombre portée le (\d{2})\.(\d{2})\.(\d{4}) à (\d{2}) h (\d{2}) \(heure (?:légale|solaire)\) sur la face [A-Za-z0-9_:/|.-]{1,200}\. Aire : [\d,]+ m² sur [\d,]+ m²\. Soleil : azimut (?:non évalué|[\d,]+°), hauteur [\d,]+°\. Conformité : non évaluée\.$/;

/**
 * Pose les ombres dans le modèle, en un seul pas : un groupe par ombre, à la racine, nommé « Ombre JJ.MM HH h MM », fait
 * des faces de l'ombre (les zones éclairées enfermées sont retirées, leurs arêtes restent), rangé sous la balise
 * « Ombres capturées » (créée une fois). Rend les occurrences et l'aire de chacune (lue sur les faces posées).
 */
export function poserOmbres(m: Modele, ombres: readonly OmbreCapturee[], annee: number): Resultat & { readonly occurrences: readonly { readonly occurrence: Id; readonly nom: string; readonly aire: number }[] } {
  if (!ombres.length) throw new RangeError(MESSAGES_REFUS_OMBRE.rien);
  let balise = Object.values(m.annotations?.balises ?? {}).find((b) => b.nom === NOM_BALISE_OMBRES)?.id;
  let modele = m;
  if (!balise) {
    const r = modifierAnnotations(m, (a, id) => {
      const k = id("b");
      a.balises[k] = { id: k, nom: NOM_BALISE_OMBRES, couleur: COULEUR_BALISE_OMBRES, visible: true };
      return k;
    });
    modele = r.modele;
    balise = r.extra;
  }
  const poses: { occurrence: Id; nom: string; aire: number }[] = [];
  let rapport: Resultat["rapport"] | null = null;
  for (const o of ombres) {
    const g = grouperVide(modele, { nom: o.nom, description: descriptionOmbre(o, annee) });
    let r = ajouterSegments(g.modele, o.segments, { dans: g.occurrence });
    // Une face posée dont l'intérieur n'est pas à l'ombre (zone éclairée enfermée) est retirée ; ses arêtes restent.
    const c = contexte(r.modele, g.occurrence);
    const eclairees = Object.values(c.faces).filter((f) => !faceDansOmbre(positionsFace(c, f), o));
    if (eclairees.length) r = effacerEntites(r.modele, eclairees.map((f) => f.id), { dans: g.occurrence });
    const c2 = contexte(r.modele, g.occurrence);
    const aire = Object.values(c2.faces).reduce((s, f) => {
      const p = positionsFace(c2, f);
      return s + aireContourPlan(p.exterieur) - p.trous.reduce((t, q) => t + aireContourPlan(q), 0);
    }, 0);
    const b = baliserOccurrences(r.modele, [g.occurrence], balise);
    modele = b.modele;
    rapport = b.rapport;
    poses.push({ occurrence: g.occurrence, nom: o.nom, aire });
  }
  return { modele, rapport: rapport!, occurrences: poses };
}

/** Un point intérieur de la face posée est-il à l'ombre ? (contour orienté de l'ombre : nombre d'enroulement) */
function faceDansOmbre(p: { exterieur: Vec3[]; trous: Vec3[][] }, o: OmbreCapturee): boolean {
  const pt = pointInterieur(p);
  if (!pt) return true;
  // Enroulement du contour orienté autour du point, dans le plan de l'ombre (normale = côté où l'ombre est à gauche).
  const n = normalize(cross(sub(p.exterieur[1]!, p.exterieur[0]!), sub(p.exterieur[2]!, p.exterieur[0]!)));
  let angle = 0;
  for (const [A, B] of o.segments) {
    const a = sub(A, pt);
    const b = sub(B, pt);
    angle += Math.atan2(dot(n, cross(a, b)), dot(a, b));
  }
  return Math.abs(angle) > Math.PI;
}

/** Point strictement intérieur d'une face plane (centre d'un triangle de sa triangulation en éventail, vérifié). */
function pointInterieur(p: { exterieur: Vec3[]; trous: Vec3[][] }): Vec3 | null {
  const e = p.exterieur;
  if (e.length < 3) return null;
  const n = normalize(cross(sub(e[1]!, e[0]!), sub(e[2]!, e[0]!)));
  const ref = Math.abs(n.z) < 0.9 ? v3(0, 0, 1) : v3(1, 0, 0);
  const u = normalize(cross(ref, n));
  const w = cross(n, u);
  const en2 = (q: Vec3): P2 => [dot(sub(q, e[0]!), u), dot(sub(q, e[0]!), w)];
  const ext = e.map(en2);
  const trous = p.trous.map((t) => t.map(en2));
  const dedans = (q: P2) => dansPolygone(q[0], q[1], ext) && !trous.some((t) => dansPolygone(q[0], q[1], t));
  for (let i = 0; i < e.length; i++)
    for (let j = i + 1; j < e.length; j++)
      for (let k = j + 1; k < e.length; k++) {
        const q: P2 = [(ext[i]![0] + ext[j]![0] + ext[k]![0]) / 3, (ext[i]![1] + ext[j]![1] + ext[k]![1]) / 3];
        if (Math.abs(croix2(ext[i]!, ext[j]!, ext[k]!)) > 1e-12 && dedans(q)) return add(e[0]!, add(scale(u, q[0]), scale(w, q[1])));
      }
  return null;
}

/**
 * Objets qui portent ombre : ceux que la Planche affiche (ni masqués, ni sous une balise masquée, comme
 * `geometrieVisible`), sans les ombres déjà capturées.
 */
export function maillagesOmbre(m: Modele): MaillagePlanche[] {
  const balises = m.annotations?.balises ?? {};
  const balise = Object.values(balises).find((b) => b.nom === NOM_BALISE_OMBRES)?.id;
  // Faces et objets sous une balise masquée, à toute profondeur : traités comme masqués (règle de `geometrieVisible`).
  const cachee = (b: Id | undefined) => !!b && balises[b]?.visible === false;
  const filtrer = (c: Contexte): Contexte => {
    const faces = Object.values(c.faces).some((f) => !f.masquee && cachee(f.balise));
    const occ = Object.values(c.occurrences).some((o) => !o.masquee && cachee(o.balise));
    if (!faces && !occ) return c;
    return {
      ...c,
      faces: faces ? Object.fromEntries(Object.entries(c.faces).map(([k, f]) => [k, cachee(f.balise) ? { ...f, masquee: true } : f])) : c.faces,
      occurrences: occ ? Object.fromEntries(Object.entries(c.occurrences).map(([k, o]) => [k, cachee(o.balise) ? { ...o, masquee: true } : o])) : c.occurrences,
    };
  };
  const visible: Modele = Object.values(balises).some((b) => b.visible === false)
    ? { ...m, racine: filtrer(m.racine), definitions: Object.fromEntries(Object.entries(m.definitions).map(([k, d]) => [k, { ...d, contenu: filtrer(d.contenu) }])) }
    : m;
  return maillagesPlanche(visible).filter((x) => !balise || m.racine.occurrences[x.id]?.balise !== balise);
}

// ——————————————————————————————————————————————————————————————— Ombres cumulées (affichage seul)

export interface FaceOmbresCumulees {
  readonly cle: string;
  readonly objet: string | null;
  readonly aire: number;
  readonly points: number;
  /** Part du temps à l'ombre (0 à 1) : moyenne pondérée par l'aire, plus petite et plus grande valeur d'un point. */
  readonly moyenne: number;
  readonly min: number;
  readonly max: number;
  /** Heures d'ombre moyennes sur la période (soleil levé). */
  readonly heuresOmbre: number;
}

export interface ResultatOmbresCumulees {
  readonly faces: readonly FaceOmbresCumulees[];
  /** Part du temps à l'ombre de chaque point (0 à 1), face par face : la valeur de la carte. */
  readonly parts: readonly (readonly number[])[];
  /** Heures d'ombre de chaque point sur la période. */
  readonly heuresOmbre: readonly (readonly number[])[];
  /** Heures où le soleil est levé sur la période (dénominateur de la part). */
  readonly heuresSoleilLeve: number;
  /** Le résultat du lot 3 dont la carte est tirée (grille, période, jours, heure légale). */
  readonly ensoleillement: ResultatEnsoleillement;
  readonly hypotheses: readonly string[];
  readonly conformite: "non-evaluee";
}

export type RefusOmbresCumulees = RefusEnsoleillement | "nuit";

/** Ombres cumulées tirées d'un résultat d'heures d'ensoleillement (lot 3) et des heures de soleil levé. */
export function ombresCumuleesDe(e: ResultatEnsoleillement, heuresSoleilLeve: number): ResultatOmbresCumulees {
  const heuresOmbre = e.valeurs.map((vs) => vs.map((h) => Math.max(0, heuresSoleilLeve - h)));
  const parts = heuresOmbre.map((vs) => vs.map((h) => (heuresSoleilLeve > 0 ? Math.min(1, h / heuresSoleilLeve) : 0)));
  const faces = e.faces.map((f, i) => {
    const ps = parts[i]!;
    const pts = e.grille[i]!;
    const aire = pts.reduce((s, p) => s + p.aire, 0);
    const moyenne = aire > 0 ? pts.reduce((s, p, k) => s + p.aire * ps[k]!, 0) / aire : ps.reduce((s, v) => s + v, 0) / Math.max(1, ps.length);
    return { cle: f.cle, objet: f.objet, aire: f.aire, points: ps.length, moyenne, min: ps.length ? Math.min(...ps) : 0, max: ps.length ? Math.max(...ps) : 0, heuresOmbre: moyenne * heuresSoleilLeve };
  });
  return { faces, parts, heuresOmbre, heuresSoleilLeve, ensoleillement: e, hypotheses: HYPOTHESES_OMBRES_CUMULEES, conformite: "non-evaluee" };
}

/**
 * Calcul découpé des ombres cumulées : le générateur du lot 3 (même grille, même période, mêmes masques, même travailleur
 * hors du fil principal), puis la part à l'ombre. Refus « nuit » si le soleil ne se lève pas sur la période.
 */
export function* calculerOmbresCumulees(d: DemandeEnsoleillement): Generator<AvancementEnsoleillement, { readonly ok: true; readonly resultat: ResultatOmbresCumulees } | { readonly ok: false; readonly refus: RefusOmbresCumulees; readonly total?: number }, void> {
  const prep = preparerEnsoleillement(d);
  if (!prep.ok) return prep;
  const leve = prep.instants.reduce((s, t) => s + t.heures, 0);
  if (leve <= 0) return { ok: false, refus: "nuit" };
  const r = yield* calculerEnsoleillement(d);
  if (!r.ok) return r;
  return { ok: true, resultat: ombresCumuleesDe(r.resultat, leve) };
}

/** Calcul complet en une fois (tests, petites grilles). */
export function ombresCumulees(d: DemandeEnsoleillement): { readonly ok: true; readonly resultat: ResultatOmbresCumulees } | { readonly ok: false; readonly refus: RefusOmbresCumulees; readonly total?: number } {
  const g = calculerOmbresCumulees(d);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
