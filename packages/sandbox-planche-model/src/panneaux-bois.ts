/**
 * Panneaux de bois (famille F08 « Bois, menuiserie, mobilier, agencement », lot 0 ; maquettes `f08-lot0a-panneau.png`,
 * `f08-lot0b-info-entite.png`, `f08-lot0c-porte-batiment.png`, validées par le maître d'ouvrage le 29 novembre 2026).
 * Pur : ni React, ni DOM.
 *
 * Un **panneau** est une pièce de débit plate : un groupe (ou composant) dont la géométrie est une boîte, et dont la
 * définition porte ses cotes finies (longueur, largeur, épaisseur), son sens du fil, verrouillé ou non, et ses chants côté
 * par côté. Il naît de l'outil Panneau (trois clics) ou de la commande « Déclarer en panneau » sur une boîte déjà
 * dessinée. La **cote de débit** est la cote finie moins l'épaisseur des chants des deux côtés concernés ; rien d'autre
 * n'est supposé (ni surcote, ni affleurage). Fadi ne fournit aucune valeur : épaisseurs, chants et matières sont saisis.
 *
 * Côtés d'un panneau, dans son repère (x le long de la longueur, y de la largeur) : L1 (y = 0, « avant ») et L2
 * (y = largeur, « arrière ») sont les deux grands côtés ; l1 (x = 0, « gauche ») et l2 (x = longueur, « droite ») les deux
 * petits. Les chants L1 et L2 réduisent la largeur de débit ; l1 et l2, la longueur de débit.
 */
import { type Contexte, type Id, type Matrice4, type Modele, type Occurrence, type ResultatGroupe, IDENTITE, appliquer, definirPanneau, matriceMonde, modifierAnnotations, poserBoitePanneau, redimensionnerBoitePanneau } from "./geometrie-libre.js";
import { type Vec3, add, cross, dot, len, normalize, scale, sub, v3 } from "./vecteur.js";

export type CotePanneau = "L1" | "L2" | "l1" | "l2";
export const COTES_PANNEAU: readonly CotePanneau[] = ["L1", "L2", "l1", "l2"];

/** Chant d'un côté : épaisseur (m) et matière (texte saisi) ; absent = aucun chant. */
export interface ChantPanneau {
  readonly epaisseur: number;
  readonly matiere?: string;
}

export interface MetadonneesPanneau {
  /** Cotes finies (m), le long des axes x, y et z du repère du panneau. */
  readonly longueur: number;
  readonly largeur: number;
  readonly epaisseur: number;
  /** Sens du fil : le long de la longueur (x) ou de la largeur (y). */
  readonly fil: "longueur" | "largeur";
  /** Fil verrouillé : le débit et l'optimisation ne tourneront jamais la pièce. Vrai par défaut (décision du 29.11). */
  readonly filVerrouille: boolean;
  readonly chants: Readonly<Partial<Record<CotePanneau, ChantPanneau>>>;
  /**
   * Repère de la boîte dans la définition (coin d'origine et axes x, y, z unitaires), pour un panneau déclaré sur une boîte
   * déjà dessinée ; absent = identité (panneau posé par l'outil, boîte au coin d'origine de la définition).
   */
  readonly repere?: Matrice4;
}

export type ErreurPanneau = "cotes" | "selection" | "deja" | "profile" | "pas-boite" | "echelle" | "absent" | "chant" | "geometrie-modifiee";

/** Messages des refus, par motif (l'interface traduit par la clé `planche.panneau.erreur.<motif>`). */
export const MOTIFS_ERREUR_PANNEAU: Readonly<Record<ErreurPanneau, string>> = {
  cotes: "Les cotes d'un panneau doivent être des longueurs positives.",
  selection: "Sélectionnez un seul groupe ou composant.",
  deja: "Cet objet est déjà un panneau.",
  profile: "Une pièce de profilé ne peut pas devenir un panneau.",
  "pas-boite": "Cet objet n'est pas une boîte (six faces rectangulaires, angles droits) : il ne peut pas devenir un panneau.",
  echelle: "Cet objet est mis à l'échelle : ses cotes ne sont plus celles de sa géométrie. Rendez-le unique et appliquez l'échelle d'abord.",
  absent: "Ce n'est pas un panneau.",
  "geometrie-modifiee": "La géométrie de ce panneau a été modifiée. Ses dimensions ne sont plus pilotables.",
  chant: "L'épaisseur d'un chant doit être positive et plus petite que la cote qu'elle réduit.",
};

export type ResultatPanneau<X = object> = ({ readonly ok: true; readonly modele: Modele } & X) | { readonly ok: false; readonly erreur: ErreurPanneau };

const TOL = 1e-7;
const positive = (x: number): boolean => Number.isFinite(x) && x > TOL;

/** Repère d'un panneau posé dans la vue : origine, axe de la longueur, axe de la largeur, côté de l'épaisseur. */
export interface ReperePanneau {
  readonly origine: Vec3;
  /** Direction de la longueur (unitaire). */
  readonly x: Vec3;
  /** Direction de la largeur (unitaire, perpendiculaire à x). */
  readonly y: Vec3;
  /** Côté de l'épaisseur (unitaire, perpendiculaire à x et y). */
  readonly z: Vec3;
}

/**
 * Matrice d'un repère direct pour la boîte `[0, L] × [0, l] × [0, e]` qui occupe le volume voulu : si `x × y` ne va pas
 * du côté de l'épaisseur, l'origine glisse de `e` le long de z et l'axe z est retourné (jamais de symétrie).
 */
export function matricePanneau(r: ReperePanneau, epaisseur: number): Matrice4 {
  const x = normalize(r.x);
  const y = normalize(r.y);
  const z = cross(x, y);
  const o = dot(z, r.z) >= 0 ? r.origine : add(r.origine, scale(normalize(r.z), epaisseur));
  return [x.x, y.x, z.x, o.x, x.y, y.y, z.y, o.y, x.z, y.z, z.z, o.z, 0, 0, 0, 1];
}

/**
 * Pose un panneau (outil Panneau) : boîte longueur × largeur × épaisseur dans son propre groupe, fil le long de la
 * longueur et verrouillé, sans chant. Retrait : les quatre chants reculent d'autant (la boîte reste centrée).
 */
export function poserPanneau(
  m: Modele,
  r: ReperePanneau,
  cotes: { readonly longueur: number; readonly largeur: number; readonly epaisseur: number; readonly retrait?: number },
  o: { readonly dans?: Id; readonly materiau?: Id; readonly nom?: string } = {},
): ResultatPanneau<{ readonly occurrence: Id; readonly definition: Id }> {
  const retrait = cotes.retrait ?? 0;
  const L = cotes.longueur - 2 * retrait;
  const l = cotes.largeur - 2 * retrait;
  if (!positive(L) || !positive(l) || !positive(cotes.epaisseur) || !Number.isFinite(retrait) || retrait < 0) return { ok: false, erreur: "cotes" };
  const x = normalize(r.x);
  const y = normalize(r.y);
  const origine = add(r.origine, add(scale(x, retrait), scale(y, retrait)));
  const M = matricePanneau({ ...r, origine }, cotes.epaisseur);
  const panneau: MetadonneesPanneau = { longueur: L, largeur: l, epaisseur: cotes.epaisseur, fil: "longueur", filVerrouille: true, chants: {} };
  const res: ResultatGroupe = poserBoitePanneau(m, M, panneau, { nom: o.nom ?? "Panneau", ...(o.dans ? { dans: o.dans } : {}), ...(o.materiau ? { materiau: o.materiau } : {}) });
  return { ok: true, modele: res.modele, occurrence: res.occurrence, definition: res.definition };
}

/** Occurrence `id` et son contexte (racine ou contenu d'une définition). */
function trouverOccurrence(m: Modele, id: Id): Occurrence | null {
  const dans = (c: Contexte): Occurrence | null => c.occurrences[id] ?? null;
  return dans(m.racine) ?? Object.values(m.definitions).reduce<Occurrence | null>((r, d) => r ?? dans(d.contenu), null);
}

/** Panneau de l'occurrence `id` (sa définition), sinon `null`. */
export function panneauDeOccurrence(m: Modele, id: Id): { readonly definition: Id; readonly panneau: MetadonneesPanneau } | null {
  const o = trouverOccurrence(m, id);
  const d = o ? m.definitions[o.definition] : undefined;
  return d?.panneau ? { definition: d.id, panneau: d.panneau } : null;
}

/** Partie linéaire orthonormée (rotation, symétrie) : sans mise à l'échelle. */
function orthonorme(T: Matrice4): boolean {
  const col = (j: number): Vec3 => v3(T[j] ?? 0, T[4 + j] ?? 0, T[8 + j] ?? 0);
  const c = [col(0), col(1), col(2)];
  return c.every((v) => Math.abs(len(v) - 1) <= 1e-6) && Math.abs(dot(c[0]!, c[1]!)) <= 1e-6 && Math.abs(dot(c[0]!, c[2]!)) <= 1e-6 && Math.abs(dot(c[1]!, c[2]!)) <= 1e-6;
}

/**
 * Boîte d'un contenu : huit sommets, six faces à quatre sommets sans trou, trois arêtes d'angle droit au premier sommet
 * qui engendrent les sept autres. Renvoie le coin et les trois arêtes, sinon `null`.
 */
export function analyserBoite(c: Contexte): { readonly coin: Vec3; readonly aretes: readonly [Vec3, Vec3, Vec3] } | null {
  if (Object.keys(c.occurrences).length > 0) return null;
  const faces = Object.values(c.faces);
  if (faces.length !== 6 || faces.some((f) => f.exterieur.length !== 4 || f.trous.length > 0)) return null;
  const sommets = Object.values(c.sommets);
  if (sommets.length !== 8 || Object.keys(c.aretes).length !== 12) return null;
  const s0 = sommets[0]!;
  const voisins = Object.values(c.aretes)
    .filter((a) => a.a === s0.id || a.b === s0.id)
    .map((a) => c.sommets[a.a === s0.id ? a.b : a.a]?.position)
    .filter((p): p is Vec3 => !!p)
    .map((p) => sub(p, s0.position));
  if (voisins.length !== 3) return null;
  const [u, v, w] = voisins as [Vec3, Vec3, Vec3];
  const lmin = Math.min(len(u), len(v), len(w));
  if (lmin <= TOL) return null;
  const tol = Math.max(1e-6, lmin * 1e-6);
  if (Math.abs(dot(u, v)) > tol * len(v) || Math.abs(dot(u, w)) > tol * len(w) || Math.abs(dot(v, w)) > tol * len(w)) return null;
  const attendus: Vec3[] = [];
  for (const a of [0, 1]) for (const b of [0, 1]) for (const k of [0, 1]) attendus.push(add(s0.position, add(scale(u, a), add(scale(v, b), scale(w, k)))));
  const reste = sommets.map((s) => s.position);
  for (const p of attendus) {
    const i = reste.findIndex((q) => len(sub(p, q)) <= tol * 10);
    if (i < 0) return null;
    reste.splice(i, 1);
  }
  return { coin: s0.position, aretes: [u, v, w] };
}

/**
 * Déclarer en panneau : une boîte déjà dessinée (groupe ou composant) devient une pièce panneau. Sa plus petite cote
 * devient l'épaisseur, la plus grande la longueur (sens du fil) ; la géométrie ne bouge pas. Un composant posé plusieurs
 * fois devient panneau partout (une seule définition).
 */
export function declarerEnPanneau(m: Modele, selection: readonly Id[]): ResultatPanneau<{ readonly definition: Id }> {
  if (selection.length !== 1) return { ok: false, erreur: "selection" };
  const occ = trouverOccurrence(m, selection[0]!);
  const d = occ ? m.definitions[occ.definition] : undefined;
  if (!occ || !d) return { ok: false, erreur: "selection" };
  if (d.panneau) return { ok: false, erreur: "deja" };
  if (d.piece) return { ok: false, erreur: "profile" };
  if (!orthonorme(occ.transformation)) return { ok: false, erreur: "echelle" };
  const b = analyserBoite(d.contenu);
  if (!b) return { ok: false, erreur: "pas-boite" };
  const tri = [...b.aretes].sort((p, q) => len(q) - len(p));
  const [grand, moyen, petit] = tri as [Vec3, Vec3, Vec3];
  // Repère direct : x le long de la plus grande arête, y de la moyenne, z de la plus petite ; si (x, y, z) est indirect,
  // l'axe y est retourné et l'origine glisse au coin opposé le long de y.
  const x = normalize(grand);
  let y = normalize(moyen);
  let origine = b.coin;
  const z = normalize(petit);
  if (dot(cross(x, y), z) < 0) {
    origine = add(origine, moyen);
    y = scale(y, -1);
  }
  const repere: Matrice4 = [x.x, y.x, z.x, origine.x, x.y, y.y, z.y, origine.y, x.z, y.z, z.z, origine.z, 0, 0, 0, 1];
  const panneau: MetadonneesPanneau = { longueur: len(grand), largeur: len(moyen), epaisseur: len(petit), fil: "longueur", filVerrouille: true, chants: {}, repere };
  return { ok: true, modele: definirPanneau(m, d.id, panneau).modele, definition: d.id };
}

/** Modification d'un panneau depuis l'Info entité ; chaque appel est un pas d'historique. */
export type ChangementPanneau =
  | { readonly genre: "cotes"; readonly longueur?: number; readonly largeur?: number; readonly epaisseur?: number }
  | { readonly genre: "tourner-fil" }
  | { readonly genre: "verrouiller-fil"; readonly verrouille: boolean }
  | { readonly genre: "chant"; readonly cote: CotePanneau; readonly chant: ChantPanneau | null };

export function modifierPanneau(m: Modele, definition: Id, ch: ChangementPanneau): ResultatPanneau {
  const p = m.definitions[definition]?.panneau;
  if (!p) return { ok: false, erreur: "absent" };
  switch (ch.genre) {
    case "cotes": {
      const q = { ...p, longueur: ch.longueur ?? p.longueur, largeur: ch.largeur ?? p.largeur, epaisseur: ch.epaisseur ?? p.epaisseur };
      if (!positive(q.longueur) || !positive(q.largeur) || !positive(q.epaisseur)) return { ok: false, erreur: "cotes" };
      if (!debitPositif(q)) return { ok: false, erreur: "chant" };
      const r = redimensionnerBoitePanneau(m, definition, q);
      return r ? { ok: true, modele: r.modele } : { ok: false, erreur: "geometrie-modifiee" };
    }
    case "tourner-fil":
      return { ok: true, modele: definirPanneau(m, definition, { ...p, fil: p.fil === "longueur" ? "largeur" : "longueur" }).modele };
    case "verrouiller-fil":
      return { ok: true, modele: definirPanneau(m, definition, { ...p, filVerrouille: ch.verrouille }).modele };
    case "chant": {
      const chants: Partial<Record<CotePanneau, ChantPanneau>> = { ...p.chants };
      if (ch.chant === null) delete chants[ch.cote];
      else {
        if (!positive(ch.chant.epaisseur)) return { ok: false, erreur: "chant" };
        const matiere = ch.chant.matiere?.trim();
        chants[ch.cote] = { epaisseur: ch.chant.epaisseur, ...(matiere ? { matiere } : {}) };
      }
      const q = { ...p, chants };
      if (!debitPositif(q)) return { ok: false, erreur: "chant" };
      return { ok: true, modele: definirPanneau(m, definition, q).modele };
    }
  }
}

const ep = (c: ChantPanneau | undefined): number => c?.epaisseur ?? 0;

/** Cote de débit : cote finie moins les chants des deux côtés concernés (L1, L2 sur la largeur ; l1, l2 sur la longueur). */
export function coteDebit(p: Pick<MetadonneesPanneau, "longueur" | "largeur" | "chants">): { readonly longueur: number; readonly largeur: number } {
  return { longueur: p.longueur - ep(p.chants.l1) - ep(p.chants.l2), largeur: p.largeur - ep(p.chants.L1) - ep(p.chants.L2) };
}

const debitPositif = (p: Pick<MetadonneesPanneau, "longueur" | "largeur" | "chants">): boolean => {
  const d = coteDebit(p);
  return d.longueur > TOL && d.largeur > TOL;
};

/** Formule affichée de la cote de débit, en millimètres au dixième (« 800,0 − 0,8 − 0,8 = 798,4 »). */
export function formuleDebit(p: Pick<MetadonneesPanneau, "longueur" | "largeur" | "chants">, separateur: "." | ",", ajout: { readonly longueur: number; readonly largeur: number } = { longueur: 0, largeur: 0 }): { readonly longueur: string; readonly largeur: string } {
  const mm = (x: number): string => (x * 1000).toFixed(1).replace(".", separateur);
  const d = coteDebit(p);
  // (F08.10) Tenons et queues d'aronde, au-delà de la cote finie.
  const plus = (x: number): string => (x > 0 ? ` + ${mm(x)}` : "");
  return {
    longueur: `${mm(p.longueur)} − ${mm(ep(p.chants.l1))} − ${mm(ep(p.chants.l2))}${plus(ajout.longueur)} = ${mm(d.longueur + ajout.longueur)}`,
    largeur: `${mm(p.largeur)} − ${mm(ep(p.chants.L1))} − ${mm(ep(p.chants.L2))}${plus(ajout.largeur)} = ${mm(d.largeur + ajout.largeur)}`,
  };
}

/** Matière-panneau : épaisseur (m), source et format brut (m) saisis ; `null` efface la valeur. */
export function definirMatierePanneau(
  m: Modele,
  materiau: Id,
  valeurs: { readonly epaisseur?: number | null; readonly source?: string | null; readonly format?: { readonly longueur: number; readonly largeur: number } | null },
): ResultatPanneau {
  const mat = m.annotations?.materiaux[materiau];
  if (!mat) return { ok: false, erreur: "absent" };
  if (valeurs.epaisseur !== undefined && valeurs.epaisseur !== null && !positive(valeurs.epaisseur)) return { ok: false, erreur: "cotes" };
  if (valeurs.format && (!positive(valeurs.format.longueur) || !positive(valeurs.format.largeur))) return { ok: false, erreur: "cotes" };
  const modele = modifierAnnotations(m, (a) => {
    const { epaisseur, source, format, ...reste } = mat;
    const e = valeurs.epaisseur === undefined ? epaisseur : valeurs.epaisseur ?? undefined;
    const s = valeurs.source === undefined ? source : valeurs.source?.trim() || undefined;
    const f = valeurs.format === undefined ? format : valeurs.format ? { longueur: valeurs.format.longueur, largeur: valeurs.format.largeur } : undefined;
    a.materiaux[materiau] = { ...reste, ...(e !== undefined ? { epaisseur: e } : {}), ...(s !== undefined ? { source: s } : {}), ...(f !== undefined ? { format: f } : {}) };
  }).modele;
  return { ok: true, modele };
}

/**
 * Repères dessinés sur un panneau sélectionné (maquette 0b) : le sens du fil (segment au milieu de la face du dessus) et
 * les faces de ses chants, en coordonnées monde. `null` : pas un panneau, ou occurrence introuvable.
 */
export function reperesPanneau(m: Modele, occurrence: Id): { readonly fil: readonly [Vec3, Vec3]; readonly chants: readonly { readonly cote: CotePanneau; readonly face: readonly Vec3[] }[] } | null {
  const pn = panneauDeOccurrence(m, occurrence);
  const W = matriceMonde(m, occurrence);
  if (!pn || !W) return null;
  const p = pn.panneau;
  const R = p.repere ?? IDENTITE;
  const monde = (x: number, y: number, z: number): Vec3 => appliquer(W, appliquer(R, v3(x, y, z)));
  const { longueur: L, largeur: l, epaisseur: e } = p;
  const fil: [Vec3, Vec3] = p.fil === "longueur" ? [monde(L * 0.1, l / 2, e), monde(L * 0.9, l / 2, e)] : [monde(L / 2, l * 0.1, e), monde(L / 2, l * 0.9, e)];
  const faces: Record<CotePanneau, Vec3[]> = {
    L1: [monde(0, 0, 0), monde(L, 0, 0), monde(L, 0, e), monde(0, 0, e)],
    L2: [monde(0, l, 0), monde(L, l, 0), monde(L, l, e), monde(0, l, e)],
    l1: [monde(0, 0, 0), monde(0, l, 0), monde(0, l, e), monde(0, 0, e)],
    l2: [monde(L, 0, 0), monde(L, l, 0), monde(L, l, e), monde(L, 0, e)],
  };
  return { fil, chants: COTES_PANNEAU.filter((c) => p.chants[c]).map((c) => ({ cote: c, face: faces[c] })) };
}
