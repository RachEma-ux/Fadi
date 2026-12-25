/**
 * Vides bornés entre murs séparés : partie commune de la recherche des locaux (F11.5) et de la dalle posée entre des
 * murs (F2-021). Pur : l'union plane est injectée. Aucune fermeture n'est inventée : un écart laisse la pièce ouverte.
 */
import type { Mur } from "./annotations.js";
import { type Id, type Modele, boiteOccurrence } from "./geometrie-libre.js";
import { empreinteMur, geometrieMurIntacte, mursDuModele } from "./murs.js";
import type { AdaptateurPlans, PointPlan, PolygonePlan } from "./outils/machine.js";
import { entitesCachees } from "./variantes.js";
import type { Vec3 } from "./vecteur.js";

/** Tolérance de raccord des murs, pas une largeur de fermeture. */
export const EPS_RACCORD_MURS = 1e-4;
/** Nombre de points d'axe lus au plus en une recherche. */
export const LIMITE_SOMMETS_MURS = 4096;
export type AnneauPlan = readonly PointPlan[];

export const aireSigneePlan = (c: AnneauPlan): number => {
  const origine = c[0];
  if (!origine) return 0;
  return c.reduce((s, a, i) => {
    const b = c[(i + 1) % c.length]!;
    return s + (a[0] - origine[0]) * (b[1] - origine[1]) - (a[1] - origine[1]) * (b[0] - origine[0]);
  }, 0) / 2;
};
export const airePlan = (p: PolygonePlan): number => Math.abs(aireSigneePlan(p.exterieur)) - p.trous.reduce((s, t) => s + Math.abs(aireSigneePlan(t)), 0);
export const versPlan = ({ x, y }: Vec3): PointPlan => [x, y];
export function anneauContient(c: AnneauPlan, p: PointPlan): boolean {
  return c.reduce((dedans, a, i) => {
    const b = c[(i + 1) % c.length]!;
    return (a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) ? !dedans : dedans;
  }, false);
}
export function pointSurSegment(p: PointPlan, a: PointPlan, b: PointPlan, eps = EPS_RACCORD_MURS): boolean {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const u = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + u * dx), p[1] - (a[1] + u * dy)) <= eps;
}

/** Murs que l'écran montre : ni cachés par la variante active, ni masqués, ni sur une balise masquée. */
export function mursVisibles(m: Modele): Mur[] {
  const caches = entitesCachees(m), balises = m.annotations?.balises;
  return mursDuModele(m).filter((w) => {
    const o = m.racine.occurrences[w.occurrence]!;
    return !caches.has(o.id) && !o.masquee && !(o.balise && balises?.[o.balise]?.visible === false);
  });
}

/** Emprise d'un mur dans le plan ; `resolue` : faux quand une de ses jonctions n'a pas de forme sûre. */
export function empriseMur(w: Mur, tous: readonly Mur[]): { readonly polygones: readonly PolygonePlan[]; readonly resolue: boolean } {
  const e = empreinteMur(w, tous);
  const b = e.boucles.map((c) => c.map(versPlan));
  const resolue = !e.erreur && !e.jonctions.includes("noeud") && (!e.anneau || b.length === 2);
  if (!e.anneau || b.length !== 2) return { polygones: b.map((exterieur) => ({ exterieur, trous: [] })), resolue };
  const [ext, int] = b.sort((x, y) => Math.abs(aireSigneePlan(y)) - Math.abs(aireSigneePlan(x)));
  return { polygones: [{ exterieur: ext!, trous: [int!] }], resolue };
}

/** Vides bornés de murs réunis ; un mur séparé à l'intérieur d'une pièce y reste un îlot occupé (un trou). */
export function videsEntreMurs(murs: readonly PolygonePlan[]): { exterieur: AnneauPlan; trous: AnneauPlan[] }[] {
  const vides = murs.flatMap((p) => p.trous.map((c) => ({ exterieur: c, trous: [] as AnneauPlan[] })));
  for (const p of murs) {
    const conteneur = vides.filter((v) => p.exterieur[0] && anneauContient(v.exterieur, p.exterieur[0]))
      .sort((a, b) => airePlan(a) - airePlan(b))[0];
    if (conteneur) conteneur.trous.push(p.exterieur);
  }
  return vides;
}

/**
 * - `aucun` : aucun mur ouvert à lire ; `ouvert` : des murs, mais aucun contour fermé autour du point ;
 * - `moteur` : union plane pas encore chargée ; `altitudes` : un contour fermé à plusieurs altitudes ;
 * - `modifie`, `jonction` : un mur du contour a été modifié à la main, ou une de ses jonctions n'est pas résolue.
 */
export type RefusContourMurs = "aucun" | "ouvert" | "moteur" | "altitudes" | "modifie" | "jonction" | "limite";
export type ResultatContourMurs = { readonly ok: true; readonly contour: readonly Vec3[]; readonly murs: readonly Id[] } | { readonly ok: false; readonly motif: RefusContourMurs };

interface MurDeGroupe {
  readonly mur: Mur;
  readonly polygones: readonly PolygonePlan[];
  readonly defaut: "modifie" | "jonction" | null;
}

/**
 * Nu intérieur du plus petit vide borné par des murs séparés qui contient le point (vu en plan). Seuls des murs de même
 * altitude d'axe se ferment entre eux ; un mur que l'écran ne montre pas n'est pas lu ; `etage` : ceux de ce niveau seulement.
 */
export function contourEntreMurs(m: Modele, p: Vec3, plans: Pick<AdaptateurPlans, "union"> | undefined, etage?: Id): ResultatContourMurs {
  const refus = (motif: RefusContourMurs): ResultatContourMurs => ({ ok: false, motif });
  const lus = mursVisibles(m).filter((w) => etage === undefined || m.racine.occurrences[w.occurrence]?.niveau === etage);
  // Un mur fermé seul est lu sans calcul par l'outil : sans mur ouvert, il n'y a rien de plus à chercher.
  if (!lus.some((w) => !w.ferme)) return refus("aucun");
  if (!plans) return refus("moteur");
  if (lus.reduce((s, w) => s + w.axe.length, 0) > LIMITE_SOMMETS_MURS) return refus("limite");

  const trouves: ResultatContourMurs[] = [];
  let empeche: "modifie" | "jonction" | null = null;
  for (const groupe of parAltitude(lus)) {
    const murs = groupe.map((mur): MurDeGroupe => {
      const { polygones, resolue } = empriseMur(mur, groupe);
      return { mur, polygones: polygones.map((q) => recentrer(q, p, -1)), defaut: !geometrieMurIntacte(m, mur) ? "modifie" : resolue ? null : "jonction" };
    });
    const vide = videsEntreMurs(unirScelle(plans, murs.flatMap((w) => w.polygones)))
      .filter((v) => anneauContient(v.exterieur, [0, 0]))
      .sort((a, b) => Math.abs(aireSigneePlan(a.exterieur)) - Math.abs(aireSigneePlan(b.exterieur)))[0];
    if (!vide) {
      empeche ??= murs.some((w) => w.defaut) && entoure(murs, [0, 0]) ? murs.find((w) => w.defaut)!.defaut : null;
      continue;
    }
    const bordants = murs.filter((w) => borde(w, vide.exterieur));
    const mauvais = bordants.find((w) => w.defaut) ?? murs.find((w) => w.defaut === "modifie" && empiete(m, w.mur, recentrer(vide, p, 1)));
    if (mauvais) {
      trouves.push(refus(mauvais.defaut!));
      continue;
    }
    const z = groupe[0]!.axe[0]!.z;
    const contour = vide.exterieur.map(([x, y]) => ({ x: x + p.x, y: y + p.y, z }));
    trouves.push({ ok: true, contour, murs: bordants.map((w) => w.mur.id) });
  }
  if (trouves.length > 1) return refus("altitudes");
  return trouves[0] ?? refus(empeche ?? "ouvert");
}

const anneaux = (q: PolygonePlan): AnneauPlan[] => [q.exterieur, ...q.trous];

/**
 * Demi-côté des scellements. Un mur en biais s'arrête contre un autre à l'arrondi près : sans eux, l'union laisse une
 * fente de quelques nanomètres et deux pièces voisines n'en font plus qu'une. Très en dessous de `EPS_RACCORD_MURS`.
 */
const SCELLEMENT = 1e-6;
const scellement = ([x, y]: PointPlan, d: number): PolygonePlan => ({ exterieur: [[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d]], trous: [] });

/**
 * Union de murs scellée à chaque sommet, à donner près de l'origine. L'union arrondit : chaque sommet rendu reprend
 * ensuite celui de l'emprise dont il vient.
 */
export function unirScelle(plans: Pick<AdaptateurPlans, "union">, murs: readonly PolygonePlan[], d = SCELLEMENT): PolygonePlan[] {
  const sommets = murs.flatMap(anneaux).flat();
  const net = (c: AnneauPlan): PointPlan[] => c.map((q) => sommetProche(q, sommets, 10 * d)).filter((q, i, t) => q !== t[(i + t.length - 1) % t.length]);
  return plans.union([...murs, ...sommets.map((p) => scellement(p, d))]).map((q) => ({ exterieur: net(q.exterieur), trous: q.trous.map(net).filter((t) => t.length > 2) }));
}

function sommetProche(q: PointPlan, sommets: AnneauPlan, rayon: number): PointPlan {
  let proche = q, d = rayon;
  for (const s of sommets) {
    if (Math.abs(s[0] - q[0]) >= d || Math.abs(s[1] - q[1]) >= d) continue;
    const e = Math.hypot(s[0] - q[0], s[1] - q[1]);
    if (e < d) (proche = s, d = e);
  }
  return proche;
}

const AIRE_DOUTE = 1e-4; // 1 cm² : en dessous, un vide n'est pas une pièce.
/**
 * Vides sûrs, et endroits où la séparation ne l'est pas : une fente plus fine que `EPS_RACCORD_MURS` réunit deux pièces
 * ou ouvre un contour. Un vide douteux n'est jamais rendu : ni réuni, ni partagé d'office.
 */
export function videsSurs(plans: Pick<AdaptateurPlans, "union">, unis: readonly PolygonePlan[], murs: readonly PolygonePlan[]): { readonly vides: { exterieur: AnneauPlan; trous: AnneauPlan[] }[]; readonly douteux: readonly PointPlan[] } {
  const vides = videsEntreMurs(unis);
  const larges = videsEntreMurs(unirScelle(plans, murs, EPS_RACCORD_MURS)).filter((v) => airePlan(v) > AIRE_DOUTE);
  const commun = (a: PolygonePlan, b: PolygonePlan): boolean => {
    const [e, f] = [etendue(a.exterieur), etendue(b.exterieur)];
    return e[0] < f[2] && f[0] < e[2] && e[1] < f[3] && f[1] < e[3] && airePlan(a) + airePlan(b) - plans.union([a, b]).reduce((s, q) => s + airePlan(q), 0) > AIRE_DOUTE / 2;
  };
  const parVide = vides.map((v) => larges.filter((l) => commun(v, l)));
  const ouverts = larges.filter((l) => !parVide.some((p) => p.includes(l)));
  const douteux: PointPlan[] = [];
  const noter = (contours: readonly AnneauPlan[], pres: PolygonePlan): void => {
    const lieux = fentes(contours).filter((p) => anneaux(pres).some((c) => c.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 10 * EPS_RACCORD_MURS)));
    for (const p of lieux.length ? lieux : [pres.exterieur[0]!]) if (!douteux.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= 10 * EPS_RACCORD_MURS)) douteux.push(p);
  };
  vides.forEach((v, i) => { if (parVide[i]!.length > 1) noter(anneaux(v), v); });
  for (const l of ouverts) noter(unis.flatMap(anneaux), l);
  return { vides: vides.filter((_, i) => parVide[i]!.length < 2), douteux };
}

/** Sommets à moins de trois tolérances d'un côté qui ne les touche pas. */
function fentes(contours: readonly AnneauPlan[]): PointPlan[] {
  return contours.flatMap((c, i) => c.filter((p, j) => contours.some((t, k) => t.some((a, l) => {
    const b = t[(l + 1) % t.length]!;
    return !(k === i && (l === j || (l + 1) % t.length === j)) && a !== p && b !== p && pointSurSegment(p, a, b, 3 * EPS_RACCORD_MURS);
  }))));
}

function parAltitude(murs: readonly Mur[]): Mur[][] {
  const groupes: Mur[][] = [];
  for (const w of [...murs].sort((a, b) => (a.axe[0]?.z ?? 0) - (b.axe[0]?.z ?? 0))) {
    const g = groupes[groupes.length - 1];
    if (g && Math.abs((g[0]!.axe[0]?.z ?? 0) - (w.axe[0]?.z ?? 0)) <= EPS_RACCORD_MURS) g.push(w);
    else groupes.push([w]);
  }
  return groupes;
}

/** Coordonnées relatives au point visé : l'union reste précise loin de l'origine. */
export const recentrer = (q: PolygonePlan, o: { readonly x: number; readonly y: number }, sens: 1 | -1): PolygonePlan => {
  const f = (c: AnneauPlan): PointPlan[] => c.map(([x, y]) => [x + sens * o.x, y + sens * o.y]);
  return { exterieur: f(q.exterieur), trous: q.trous.map(f) };
};

function borde(w: MurDeGroupe, contour: AnneauPlan): boolean {
  const sur = (p: PointPlan, c: AnneauPlan): boolean => c.some((a, i) => pointSurSegment(p, a, c[(i + 1) % c.length]!));
  return w.polygones.some((q) => anneaux(q).some((c) => c.some((p) => sur(p, contour)) || contour.some((p) => sur(p, c))));
}

const etendue = (points: AnneauPlan): readonly [number, number, number, number] => points.reduce<readonly [number, number, number, number]>(
  (b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);

function entoure(murs: readonly MurDeGroupe[], [x, y]: PointPlan): boolean {
  const b = etendue(murs.flatMap((w) => w.polygones.flatMap((q) => q.exterieur)));
  return x > b[0] && y > b[1] && x < b[2] && y < b[3];
}

/** Mur modifié à la main dont le groupe se trouve maintenant dans la pièce : son axe enregistré ne le dit pas. */
function empiete(m: Modele, w: Mur, vide: PolygonePlan): boolean {
  const o = boiteOccurrence(m, w.occurrence);
  if (!o) return false;
  const b = etendue(vide.exterieur), e = EPS_RACCORD_MURS;
  return o.min.x < b[2] - e && o.max.x > b[0] + e && o.min.y < b[3] - e && o.max.y > b[1] + e;
}
