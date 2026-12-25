/** F07.4 · Ligne de foulée de l'escalier natif relu, en mètres monde. Lecture seule, rien n'est complété. */
import { longueurVolee, niveauFini } from "./escaliers.js";
import { appliquer, matriceMonde, type Id, type Modele } from "./geometrie-libre.js";
import { lireEscalierNatifParOccurrence } from "./objet-escalier-v2.js";
import { concevoirEscalierV2 } from "./escaliers-typologies-v2.js";
import { TOL, v3, type Vec3 } from "./vecteur.js";

type P2 = readonly [number, number];
const refus = (motif: string) => ({ ok: false, erreur: "non-evaluee", motif } as const);
const ecart = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const entre = (a: P2, b: P2, t: number): P2 => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];

function dansContour([x, y]: P2, contour: readonly P2[]): boolean {
  let dedans = false;
  for (const [i, [ax, ay]] of contour.entries()) {
    const [bx, by] = contour[(i + 1) % contour.length]!;
    if ((ay > y) !== (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay)) dedans = !dedans;
  }
  return dedans;
}

/** Milieu, en longueur, de la part de la foulée posée sur une marche ; `null` si la foulée ne la traverse pas. */
function milieuSurMarche(ligne: readonly P2[], contour: readonly P2[]): P2 | null {
  const parts: { a: P2; b: P2; l: number }[] = [];
  for (let i = 0; i + 1 < ligne.length; i++) {
    const a = ligne[i]!, b = ligne[i + 1]!;
    if (ecart(a, b) <= TOL) continue;
    const coupes = [0, 1];
    for (const [k, c] of contour.entries()) {
      const d = contour[(k + 1) % contour.length]!;
      const det = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
      if (Math.abs(det) <= Number.EPSILON) continue;
      const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / det;
      if (t > 0 && t < 1) coupes.push(t);
    }
    coupes.sort((x, y) => x - y);
    for (let k = 0; k + 1 < coupes.length; k++) {
      const p = entre(a, b, coupes[k]!), q = entre(a, b, coupes[k + 1]!), l = ecart(p, q);
      if (l > TOL && dansContour(entre(p, q, .5), contour)) parts.push({ a: p, b: q, l });
    }
  }
  let reste = parts.reduce((s, p) => s + p.l, 0) / 2;
  for (const { a, b, l } of parts) {
    if (reste <= l) return entre(a, b, reste / l);
    reste -= l;
  }
  return null;
}

export interface FouleeEscalier {
  readonly ok: true;
  readonly signature: string;
  /** Projection en plan (z = niveau fini de départ), orientée du bas vers le haut. */
  readonly ligneM: readonly Vec3[];
  /** Un point par marche ou palier traversé, au milieu de la foulée, sur la surface supérieure. */
  readonly marches: readonly { readonly rang: number; readonly role: "marche" | "palier"; readonly point: Vec3 }[];
}

/** Milieux des seuils de départ et d'arrivée en mètres monde, y compris quand la foulée n'est pas évaluée. */
export function reperesEscalier(m: Modele, occurrence: Id): { readonly departM: Vec3; readonly arriveesM: readonly Vec3[] } | null {
  const lu = lireEscalierNatifParOccurrence(m, occurrence);
  if (!lu || lu.geometrie !== "intacte") return null;
  if (lu.genre === "droit") {
    const { a, b, arrivee } = lu.objet, z = niveauFini(m.annotations?.niveaux?.[arrivee]);
    return z === null ? null : { departM: a, arriveesM: [v3(b.x, b.y, z)] };
  }
  const c = concevoirEscalierV2(lu.objet.parametres), monde = matriceMonde(m, occurrence);
  return c.ok && monde ? { departM: appliquer(monde, c.conception.departM), arriveesM: c.conception.arriveesM.map(p => appliquer(monde, p)) } : null;
}

/** La foulée vient des paramètres enregistrés de l'objet intact. Une forme sans foulée reste non évaluée. */
export function lireFouleeEscalier(m: Modele, occurrence: Id): FouleeEscalier | ReturnType<typeof refus> {
  const lu = lireEscalierNatifParOccurrence(m, occurrence);
  if (!lu || lu.geometrie !== "intacte") return refus("escalier absent, ambigu, masqué ou périmé");
  if (lu.genre === "droit") {
    // L'escalier droit est centré sur sa ligne de foulée a → b (contrat de `escaliers.ts`).
    const e = lu.objet, haut = niveauFini(m.annotations?.niveaux?.[e.arrivee]);
    const L = longueurVolee(e), n = e.contremarches, h = haut === null ? NaN : (haut - e.a.z) / n;
    if (!(L > TOL) || !(h > TOL)) return refus("volée droite ou niveaux finis incohérents");
    const marches = Array.from({ length: n - 1 }, (_, i) => {
      const [x, y] = entre([e.a.x, e.a.y], [e.b.x, e.b.y], (i + .5) / (n - 1));
      return { rang: i + 1, role: "marche" as const, point: v3(x, y, e.a.z + (i + 1) * h) };
    });
    return { ok: true, signature: e.signature, ligneM: [e.a, v3(e.b.x, e.b.y, e.a.z)], marches };
  }
  const p = lu.objet.parametres;
  // Sans distance déclarée, le calcul prend la mi-largeur : c'est une convention de calcul, pas une foulée documentée.
  if ((p.type === "courbe" || p.type === "helicoidal") && p.fouleeM === undefined) return refus("distance de foulée non déclarée");
  const c = concevoirEscalierV2(p), monde = matriceMonde(m, occurrence);
  if (!c.ok || !monde) return refus("conception de l’escalier non relue");
  const ligne = c.conception.ligneFouleeM;
  if (!ligne || ligne.length < 2) return refus("ligne de foulée absente pour cette forme");
  const point = (q: P2, z: number) => appliquer(monde, v3(q[0], q[1], z));
  return { ok: true, signature: lu.objet.signature, ligneM: ligne.map(q => point(q, 0)),
    marches: c.conception.surfaces.flatMap(s => {
      const q = milieuSurMarche(ligne, s.contourM);
      return q ? [{ rang: s.rang, role: s.role, point: point(q, s.dessusM) }] : [];
    }) };
}

export interface MarcheEscalier { readonly rang: number; readonly role: "marche" | "palier"; readonly z: number }

/** Marches et paliers de l'objet intact, au niveau monde de leur dessus, y compris quand la foulée n'est pas évaluée. */
export function lireMarchesEscalier(m: Modele, occurrence: Id): readonly MarcheEscalier[] | null {
  const lu = lireEscalierNatifParOccurrence(m, occurrence);
  if (!lu || lu.geometrie !== "intacte") return null;
  if (lu.genre === "droit") {
    const { a, arrivee, contremarches: n } = lu.objet, haut = niveauFini(m.annotations?.niveaux?.[arrivee]);
    return haut === null ? null : Array.from({ length: n - 1 }, (_, i) => ({ rang: i + 1, role: "marche" as const, z: a.z + (i + 1) * (haut - a.z) / n }));
  }
  const c = concevoirEscalierV2(lu.objet.parametres), monde = matriceMonde(m, occurrence);
  return c.ok && monde ? c.conception.surfaces.map(s => ({ rang: s.rang, role: s.role, z: appliquer(monde, v3(0, 0, s.dessusM)).z })) : null;
}

/** Appartenance en plan d'un point de mesure à la foulée relue (tolérance du modèle). */
export function surLigneFoulee(f: FouleeEscalier, p: Vec3): boolean {
  return f.ligneM.some((a, i) => {
    const b = f.ligneM[i + 1];
    if (!b) return false;
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
    return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) <= TOL;
  });
}
