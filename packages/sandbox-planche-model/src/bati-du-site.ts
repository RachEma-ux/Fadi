/**
 * Bâti du site (GEO-007) : dans une variante, les bâtiments du contexte qui coupent la limite cadastrale posée sont masqués
 * et comptés ; la base et les autres variantes les gardent, et « Réafficher » les ramène. Pur : ni React, ni DOM.
 *
 * Rien n'est supprimé : la variante masque le groupe entier du contexte et porte à sa place une copie sans ces bâtiments.
 * Le masquage suit donc la règle des variantes partout où elle vaut (vue, accrochage, tableaux, exports, présentation).
 */
import { type InfoContexteSite, CLE_CONTEXTE_SITE, aretesBatiment, contexteSiteDe, masquageDe, poserContexteSite } from "./contexte-site.js";
import { type Id, type Matrice4, type Modele, ajouterSegments, appliquer, definirDonneesOccurrence, effacerEntites, grouperVide, modifierAnnotations, verrouillerOccurrences } from "./geometrie-libre.js";
import { contourCadastralLocal } from "./planche-c3-parcelle.js";
import { estPointDeBase } from "./point-de-base.js";
import { entitesHorsVariante, varianteActive } from "./variantes.js";
import { TOL } from "./vecteur.js";

type Point = readonly [number, number];
type Anneaux = readonly (readonly Point[])[];

/**
 * Profondeur, en m, en deçà de laquelle deux contours se touchent sans se couper : l'arrondi des coordonnées lues (10⁻⁷
 * degré, environ 1 cm) sur chacun des deux contours. Tolérance de lecture, pas une règle de voisinage.
 */
export const CONTACT_BATI_SITE = 0.02;

const segmentsDe = (a: Anneaux) => a.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]!] as const));

/** Le point est dans les anneaux (pair-impair : un trou n'est pas dedans), à plus que la tolérance de leur bord. */
function dedans([x, y]: Point, anneaux: Anneaux): boolean {
  let pair = false;
  for (const [[ax, ay], [bx, by]] of segmentsDe(anneaux)) {
    const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2));
    if (Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) <= CONTACT_BATI_SITE) return false;
    if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) pair = !pair;
  }
  return pair;
}

/** Un bout du bord de `a`, découpé là où il croise `b`, passe dans `b`. */
function bordDans(a: Anneaux, b: Anneaux): boolean {
  const autres = segmentsDe(b);
  return segmentsDe(a).some(([p, q]) => {
    const dx = q[0] - p[0], dy = q[1] - p[1];
    const coupes = [0, 1];
    for (const [c, d] of autres) {
      const ex = d[0] - c[0], ey = d[1] - c[1], det = dx * ey - dy * ex;
      if (det === 0) continue;
      const t = ((c[0] - p[0]) * ey - (c[1] - p[1]) * ex) / det, u = ((c[0] - p[0]) * dy - (c[1] - p[1]) * dx) / det;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) coupes.push(t);
    }
    // Un segment qui longe `b` y entre et en sort à ses sommets.
    const l2 = dx * dx + dy * dy;
    for (const [c] of autres) {
      const t = ((c[0] - p[0]) * dx + (c[1] - p[1]) * dy) / l2;
      if (t > 0 && t < 1) coupes.push(t);
    }
    coupes.sort((m, n) => m - n);
    return coupes.some((t, i) => i > 0 && dedans([p[0] + (dx * (t + coupes[i - 1]!)) / 2, p[1] + (dy * (t + coupes[i - 1]!)) / 2], b));
  });
}

/** Un sommet intermédiaire aligné ne doit pas créer une coupure dans les tranches d'échantillonnage. */
function sommetDeTranche(p: Point, s: Point, q: Point): boolean {
  const dx = q[0] - p[0], dy = q[1] - p[1];
  const x = s[0] - p[0], y = s[1] - p[1];
  const longueur = Math.hypot(dx, dy);
  if (longueur === 0) return true;
  const entreLesBouts = x * (s[0] - q[0]) + y * (s[1] - q[1]) < 0;
  return !entreLesBouts || Math.abs(dx * y - dy * x) > TOL * longueur;
}

/** Vérifie les intervalles intérieurs de chaque composante, y compris ceux dont les bords coïncident. */
function interieurDans(a: Anneaux, b: Anneaux): boolean {
  const segments = segmentsDe(a);
  // Les bords d'origine restent ceux du calcul de distance et des croisements.
  const ordonnees = a.flatMap((r) => r.flatMap((s, i) =>
    sommetDeTranche(r[(i + r.length - 1) % r.length]!, s, r[(i + 1) % r.length]!) ? [s[1]] : []));
  const ys = [...new Set(ordonnees)].sort((m, n) => m - n);
  for (let i = 1; i < ys.length; i++) {
    const y = (ys[i - 1]! + ys[i]!) / 2;
    const xs = segments.flatMap(([p, q]) => (p[1] > y !== q[1] > y ? [p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1])] : [])).sort((m, n) => m - n);
    for (let k = 1; k < xs.length; k += 2) {
      const c: Point = [(xs[k - 1]! + xs[k]!) / 2, y];
      if (dedans(c, a) && dedans(c, b)) return true;
    }
  }
  return false;
}

/** Les deux emprises ont une surface commune ; se toucher par un bord ou un angle ne suffit pas. Pur, testé. */
export function emprisesSeCoupent(a: Anneaux, b: Anneaux): boolean {
  return bordDans(a, b) || bordDans(b, a) || interieurDans(a, b) || interieurDans(b, a);
}

const plan = (M: Matrice4, points: readonly Point[]): Point[] => points.map(([x, y]) => { const p = appliquer(M, { x, y, z: 0 }); return [p.x, p.y]; });

/** Limites cadastrales posées et vues avec la variante : référence et contour dans le repère du dessin. */
function limitesDuSite(m: Modele, variante: Id | null): { readonly reference: string | null; readonly contour: Anneaux }[] {
  const hors = entitesHorsVariante(m, variante);
  return Object.values(m.racine.occurrences).flatMap((o) => {
    const d = o.donnees?.["limite-cadastrale"] as { reference?: unknown; contour?: unknown; base?: unknown } | undefined;
    if (!d || hors.has(o.id) || !Array.isArray(d.contour) || !estPointDeBase(d.base)) return [];
    const contour = d.contour as { x: number; y: number }[];
    if (contour.length < 3 || contour.some((p) => !Number.isFinite(p?.x) || !Number.isFinite(p?.y))) return [];
    return [{ reference: typeof d.reference === "string" ? d.reference : null, contour: [plan(o.transformation, contourCadastralLocal(contour, d.base).map((p) => [p.x, p.y]))] }];
  });
}

/** Pourquoi le bâti du site n'est pas évalué : aucun contexte, aucun bâti lu, contexte posé avant cette lecture, aucune limite. */
export type MotifBatiDuSite = "sans-contexte" | "sans-bati" | "a-recharger" | "sans-limite";
export type BatiDuSite =
  | { readonly etat: "non-evalue"; readonly motif: MotifBatiDuSite; readonly masques: number }
  | {
    readonly etat: "evalue";
    /** Références des limites posées ; `null` pour une limite sans référence. */
    readonly limites: readonly (string | null)[];
    /** Bâtiments lus dans le contexte. */
    readonly batiments: number;
    /** Codes des bâtiments qui coupent le site. */
    readonly coupent: readonly string[];
    /** Bâtiments masqués par la variante. */
    readonly masques: number;
  };

const copieMasquee = (m: Modele, variante: Id | null): Id | null =>
  (variante && m.annotations?.variantes?.[variante]?.propres.find((id) => masquageDe(m, id))) || null;

/** Bâti du contexte qui coupe le site, vu avec la variante (`null` : la base). Lecture seule. */
export function batiDuSite(m: Modele, variante: Id | null): BatiDuSite {
  const copie = copieMasquee(m, variante);
  const masques = copie ? masquageDe(m, copie)!.codes.length : 0;
  const non = (motif: MotifBatiDuSite): BatiDuSite => ({ etat: "non-evalue", motif, masques });
  const c = contexteSiteDe(m, variante);
  if (!c) return non("sans-contexte");
  if (c.info.bati.etat !== "evalue" || c.info.bati.batiments.length === 0) return non("sans-bati");
  const { batiments } = c.info.bati;
  if (!c.info.traces || batiments.some((b) => !b.anneaux)) return non("a-recharger");
  const limites = limitesDuSite(m, variante);
  if (limites.length === 0) return non("sans-limite");
  const M = m.racine.occurrences[c.occurrence]!.transformation;
  const coupent = batiments.filter((b) => { const a = b.anneaux!.map((r) => plan(M, r.map((p) => [p.x, p.y]))); return limites.some((l) => emprisesSeCoupent(a, l.contour)); }).map((b) => b.code);
  return { etat: "evalue", limites: limites.map((l) => l.reference), batiments: batiments.length, coupent, masques };
}

export type ErreurBatiDuSite = "base" | MotifBatiDuSite | "aucun";
export type ResultatBatiDuSite = { readonly ok: true; readonly modele: Modele; readonly masques: number } | { readonly ok: false; readonly erreur: ErreurBatiDuSite };

/** Réaffiche le bâti masqué par la variante : la copie part, le contexte entier revient tel qu'il a été posé. */
export function reafficherBatiDuSite(m: Modele, variante: Id): Modele {
  const copie = copieMasquee(m, variante);
  if (!copie) return m;
  const { source } = masquageDe(m, copie)!;
  const sans = effacerEntites(verrouillerOccurrences(m, [copie], false).modele, [copie]).modele;
  return modifierAnnotations(sans, (a) => {
    const v = a.variantes[variante]!;
    a.variantes[variante] = { ...v, propres: v.propres.filter((x) => x !== copie), masques: v.masques.filter((x) => x !== source) };
  }).modele;
}

/**
 * Masque dans la variante les bâtiments qui coupent le site (un pas, annulable) : le contexte entier est masqué par la
 * variante, qui porte à sa place une copie sans eux, au même endroit. Un masquage déjà fait est recompté.
 */
export function masquerBatiDuSite(m: Modele, variante: Id): ResultatBatiDuSite {
  if (!m.annotations?.variantes?.[variante]) return { ok: false, erreur: "base" };
  const depart = reafficherBatiDuSite(m, variante);
  const lu = batiDuSite(depart, variante);
  if (lu.etat !== "evalue") return { ok: false, erreur: lu.motif };
  if (lu.coupent.length === 0) return { ok: false, erreur: "aucun" };
  const { occurrence: source, info } = contexteSiteDe(depart, variante)!;
  if (info.bati.etat !== "evalue") return { ok: false, erreur: "sans-bati" };
  const omis = new Set(lu.coupent);
  const restent = info.bati.batiments.filter((b) => !omis.has(b.code));
  const o = depart.racine.occurrences[source]!;
  const g = grouperVide(depart, { nom: o.nom ?? "Contexte GeoData" });
  const traces = info.traces!.map((t) => [{ x: t[0]!, y: t[1]!, z: t[2]! }, { x: t[3]!, y: t[4]!, z: t[5]! }] as const);
  let modele = ajouterSegments(g.modele, [...traces, ...restent.flatMap((b) => aretesBatiment(b.anneaux!, b.hauteur))], { dans: g.occurrence, sansFaces: true }).modele;
  // La copie garde la provenance et les emprises restantes : la scène publiée en monte les volumes (X-360).
  const { traces: _t, ...provenance } = info;
  const copie: InfoContexteSite = {
    ...provenance, masquage: { source, codes: lu.coupent },
    bati: { ...info.bati, emprises: restent.length, hauteursEvaluees: restent.filter((b) => b.hauteur.etat === "evaluee").length, batiments: restent },
  };
  modele = definirDonneesOccurrence(modele, g.occurrence, { [CLE_CONTEXTE_SITE]: copie as unknown as Readonly<Record<string, unknown>> }).modele;
  const { id: _i, definition: _d, donnees: _x, ...place } = o;
  modele = { ...modele, racine: { ...modele.racine, occurrences: { ...modele.racine.occurrences, [g.occurrence]: { ...modele.racine.occurrences[g.occurrence]!, ...place, verrouille: true } } } };
  modele = modifierAnnotations(modele, (a) => {
    const v = a.variantes[variante]!;
    a.variantes[variante] = { ...v, propres: [...v.propres.filter((x) => x !== g.occurrence), g.occurrence], masques: [...v.masques.filter((x) => x !== source), source] };
  }).modele;
  return { ok: true, modele, masques: lu.coupent.length };
}

/**
 * Pose le contexte (`poserContexteSite`) et refait, sur le nouveau contexte, le masquage des variantes qui masquaient du
 * bâti dans celui qu'il remplace : le compte est refait avec le bâti relu, jamais repris.
 */
export function chargerContexteSite(...args: Parameters<typeof poserContexteSite>): ReturnType<typeof poserContexteSite> {
  const [m, ...reste] = args;
  const avant = contexteSiteDe(m);
  const active = varianteActive(m)?.id ?? null;
  const vs = Object.values(m.annotations?.variantes ?? {});
  // Avec une variante active, le nouveau contexte est le sien : la base et les autres variantes gardent le leur.
  const concernees = avant ? vs.filter((v) => (active === null || v.id === active) && v.propres.some((id) => masquageDe(m, id)?.source === avant.occurrence)).map((v) => v.id) : [];
  const r = poserContexteSite(concernees.reduce(reafficherBatiDuSite, m), ...reste);
  if (!r.ok) return r;
  let modele = r.modele;
  for (const id of concernees) {
    // Une variante active reçoit d'abord le contexte relu, comme tout ce qui est posé pendant qu'elle est active.
    if (id === active) modele = modifierAnnotations(modele, (a) => { const v = a.variantes[id]!; a.variantes[id] = { ...v, propres: [...v.propres, r.occurrence] }; }).modele;
    const x = masquerBatiDuSite(modele, id);
    if (x.ok) modele = x.modele;
  }
  return { ...r, modele };
}
