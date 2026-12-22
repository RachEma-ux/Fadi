/**
 * Escaliers de la Planche (cas 4, lot C1, étape 4c : D4-F5-053, objets du bâtiment repris de l'Atelier). Pur : ni React,
 * ni DOM.
 *
 * La Planche reste indépendante de l'Atelier (décision du 28.11.2026) : l'escalier est recopié dans son modèle avec les
 * paramètres de l'escalier de l'Atelier (`ParamsEscalier` : pied et arrivée de la volée, largeur, contremarches, paillasse,
 * niveaux de départ et d'arrivée). Seul l'escalier droit est repris (décision du 29.11.2026).
 *
 * Un escalier (`annotations.escaliers`, préfixe « e ») relie deux niveaux. La hauteur à franchir est lue entre leurs niveaux
 * finis (altitude brute + sol fini) ; un niveau sans sol fini rend la hauteur « non évaluée » et l'escalier n'est pas posé.
 * Hauteur de contremarche (hauteur ÷ contremarches) et giron (longueur de la volée ÷ marches, une marche de moins que de
 * contremarches) sont calculés et affichés ; aucune règle de confort ni d'accessibilité n'est appliquée. La volée est un
 * groupe ordinaire de la racine rattaché au niveau de départ : profil en dents de scie sur une paillasse d'épaisseur
 * mesurée perpendiculairement à la pente, extrudé de la largeur, centré sur la ligne de foulée.
 */
import type { Niveau } from "./annotations.js";
import { aireSignee, dallesDuModele, type Dalle } from "./dalles.js";
import { type Contexte, type Id, type Modele, ajouterSegments, contexte, estSolide, grouperVide, modeleVide, modifierAnnotations, pousserTirer, rattacherOccurrencesNiveau, remplacerContenuDefinition, volume } from "./geometrie-libre.js";
import { signatureGroupe } from "./murs.js";
import type { Vec3 } from "./vecteur.js";

export const FORMAT_CONTEXTE_ESCALIER_DROIT = "fadi-escalier-contexte/1";
export const USAGES_ESCALIER_DROIT = ["habitation", "bureaux", "enseignement", "commerce-hotellerie", "sante", "industrie", "mixte", "autre"] as const;
export const EXPOSITIONS_ESCALIER_DROIT = ["interieur", "exterieur-abrite", "exterieur-expose"] as const;

export interface ContexteEscalierDroitV2 {
  readonly format: typeof FORMAT_CONTEXTE_ESCALIER_DROIT;
  /** Référence déclarative vers une matière réelle de la Planche, jamais une peinture implicite. */
  readonly materiau?: Id;
  readonly usage?: typeof USAGES_ESCALIER_DROIT[number];
  readonly exposition?: typeof EXPOSITIONS_ESCALIER_DROIT[number];
}

export function estContexteEscalierDroitV2(v: unknown): v is ContexteEscalierDroitV2 {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  if (r["format"] !== FORMAT_CONTEXTE_ESCALIER_DROIT || Object.keys(r).some(k => !["format", "materiau", "usage", "exposition"].includes(k))) return false;
  const { materiau, usage, exposition } = r;
  return (materiau !== undefined || usage !== undefined || exposition !== undefined)
    && (materiau === undefined || (typeof materiau === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(materiau)))
    && (usage === undefined || USAGES_ESCALIER_DROIT.some(x => x === usage))
    && (exposition === undefined || EXPOSITIONS_ESCALIER_DROIT.some(x => x === exposition));
}

export interface Escalier {
  readonly id: Id;
  /** Pied de la volée (en plan ; z = niveau fini de départ à la pose). */
  readonly a: Vec3;
  /** Arrivée de la volée (en plan). */
  readonly b: Vec3;
  readonly largeur: number;
  readonly contremarches: number;
  /** Épaisseur de paillasse (m), mesurée perpendiculairement à la pente. */
  readonly paillasse: number;
  readonly depart: Id;
  readonly arrivee: Id;
  readonly occurrence: Id;
  readonly signature: string;
  readonly bouclesOrientees?: string;
  /** Optionnel : les documents natifs historiques n’ont pas de déclaration de contexte. */
  readonly contexteV2?: ContexteEscalierDroitV2;
}

export interface ParametresEscalier {
  readonly depart: Id;
  readonly arrivee: Id;
  readonly largeur: number;
  readonly contremarches: number;
  readonly paillasse: number;
  readonly contexteV2?: ContexteEscalierDroitV2;
}

export type ErreurEscalier = "niveaux" | "non-evaluee" | "longueur" | "largeur" | "contremarches" | "paillasse" | "construction" | "absent";
export type ResultatEscalier = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurEscalier };

/** Niveau fini (altitude brute + sol fini), ou `null` s'il n'est pas évalué. */
export function niveauFini(n: Niveau | undefined): number | null {
  return n && n.solFini !== undefined ? n.altitude + n.solFini : null;
}

/** Hauteur à franchir entre les niveaux finis de départ et d'arrivée, ou `null` (non évaluée). */
export function hauteurAFranchir(m: Modele, depart: Id, arrivee: Id): number | null {
  const d = niveauFini(m.annotations?.niveaux?.[depart]);
  const a = niveauFini(m.annotations?.niveaux?.[arrivee]);
  return d === null || a === null ? null : Math.round((a - d) * 1e9) / 1e9;
}

/** Lit les sources de niveau courantes ; ne complète jamais une déclaration absente ou un libellé supprimé. */
export function lireContexteEscalierDroit(m: Modele, e: Escalier) {
  const niveau = (id: Id) => {
    const n = m.annotations?.niveaux?.[id];
    const z = niveauFini(n);
    return { id, nom: n?.nom ?? null, solFiniM: z !== null && Number.isFinite(z) ? z : null };
  };
  const d = e.contexteV2;
  const id = d?.materiau;
  return {
    depart: niveau(e.depart), arrivee: niveau(e.arrivee),
    materiau: id ? { id, nom: m.annotations?.materiaux?.[id]?.nom ?? null } : null,
    usage: d?.usage ?? null, exposition: d?.exposition ?? null,
  };
}

/** Longueur de la volée en plan. */
export const longueurVolee = (e: Pick<Escalier, "a" | "b">): number => Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y);

/** Hauteur de contremarche et giron calculés, ou `null` quand la hauteur n'est pas évaluée. */
export function calculEscalier(m: Modele, e: Pick<Escalier, "a" | "b" | "contremarches" | "depart" | "arrivee">): { readonly hauteur: number; readonly contremarche: number; readonly giron: number } | null {
  const h = hauteurAFranchir(m, e.depart, e.arrivee);
  if (h === null || e.contremarches < 2) return null;
  return { hauteur: h, contremarche: h / e.contremarches, giron: longueurVolee(e) / (e.contremarches - 1) };
}

/** Empreinte en plan de la volée (rectangle centré sur la ligne de foulée), sens trigonométrique, à l'altitude `z`. */
export function empreinteEscalier(e: Pick<Escalier, "a" | "b" | "largeur">, z: number): Vec3[] {
  const L = longueurVolee(e);
  const u = { x: (e.b.x - e.a.x) / L, y: (e.b.y - e.a.y) / L };
  const n = { x: -u.y, y: u.x };
  const w = e.largeur / 2;
  const p = (s: number, t: number): Vec3 => ({ x: e.a.x + u.x * s + n.x * t, y: e.a.y + u.y * s + n.y * t, z });
  return [p(0, -w), p(L, -w), p(L, w), p(0, w)];
}

/**
 * Profil de la volée (abscisse le long de la foulée, hauteur au-dessus du départ) : n − 1 contremarches et n − 1 girons (la
 * n-ième contremarche est le nez de la dalle d'arrivée), puis la sous-face de la paillasse parallèle à la ligne des angles rentrants, coupée au plancher de départ. `null` si la paillasse
 * ne tient pas dans la volée.
 */
export function profilVolee(L: number, H: number, n: number, paillasse: number): { s: number; z: number }[] | null {
  const h = H / n;
  const g = L / (n - 1);
  const pts: { s: number; z: number }[] = [{ s: 0, z: 0 }];
  for (let k = 0; k < n - 1; k++) pts.push({ s: k * g, z: (k + 1) * h }, { s: (k + 1) * g, z: (k + 1) * h });
  // La dernière contremarche est le nez de la dalle d'arrivée : la volée s'arrête au dernier giron, à (n − 1) × h.
  const cos = g / Math.hypot(g, h);
  const e = paillasse / cos;
  const zFin = H - h - e;
  const s0 = (e * g) / h;
  if (!(zFin > 1e-6) || !(s0 < L - 1e-6)) return null;
  pts.push({ s: L, z: zFin }, { s: s0, z: 0 });
  return pts;
}

function valider(p: ParametresEscalier): ErreurEscalier | null {
  if (!Number.isFinite(p.largeur) || p.largeur <= 0) return "largeur";
  if (!Number.isInteger(p.contremarches) || p.contremarches < 2 || p.contremarches > 200) return "contremarches";
  if (!Number.isFinite(p.paillasse) || p.paillasse <= 0) return "paillasse";
  if (p.depart === p.arrivee) return "niveaux";
  return null;
}

/** Construit la volée : profil tracé dans le plan vertical décalé d'une demi-largeur, poussé de la largeur ; volume vérifié. */
function construire(m: Modele, a: Vec3, b: Vec3, z0: number, H: number, p: ParametresEscalier): { modele: Modele; occurrence: Id } | null {
  try {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const profil = profilVolee(L, H, p.contremarches, p.paillasse);
    if (!profil) return null;
    const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    const n = { x: -u.y, y: u.x };
    const w = p.largeur / 2;
    const pt = (q: { s: number; z: number }): Vec3 => ({ x: a.x + u.x * q.s - n.x * w, y: a.y + u.y * q.s - n.y * w, z: z0 + q.z });
    const g = grouperVide(m, { nom: "Escalier" });
    const occ = g.occurrence;
    const segments: [Vec3, Vec3][] = profil.map((q, i) => [pt(q), pt(profil[(i + 1) % profil.length]!)]);
    let modele = ajouterSegments(g.modele, segments, { dans: occ }).modele;
    const faces = Object.values(contexte(modele, occ).faces);
    if (faces.length !== 1) return null;
    const f = faces[0]!;
    // Pousser vers +n (la face est dans le plan décalé de −n).
    const sens = f.normale.x * n.x + f.normale.y * n.y >= 0 ? 1 : -1;
    modele = pousserTirer(modele, f.id, sens * p.largeur, { dans: occ }).modele;
    if (!estSolide(modele, occ)) return null;
    const v = volume(modele, occ);
    const aire = Math.abs(aireSignee(profil.map((q) => ({ x: q.s, y: q.z }))));
    const attendu = aire * p.largeur;
    if (v === null || Math.abs(Math.abs(v) - attendu) > 1e-6 * Math.max(1, attendu)) return null;
    return { modele, occurrence: occ };
  } catch {
    return null;
  }
}

/**
 * Pose un escalier droit du pied `a` à l'arrivée `b` (en plan), entre deux niveaux (un pas d'historique à l'appelant). La
 * volée part du niveau fini de départ et rejoint le niveau fini d'arrivée ; elle est rattachée au niveau de départ.
 */
export function poserEscalier(m: Modele, a: Vec3, b: Vec3, p: ParametresEscalier): ResultatEscalier {
  const e = valider(p);
  if (e) return { ok: false, erreur: e };
  const contexteV2 = p.contexteV2;
  if (contexteV2 !== undefined && (!estContexteEscalierDroitV2(contexteV2) ||
      (contexteV2.materiau !== undefined && !Object.hasOwn(m.annotations?.materiaux ?? {}, contexteV2.materiau))))
    return { ok: false, erreur: "construction" };
  const nd = m.annotations?.niveaux?.[p.depart];
  const na = m.annotations?.niveaux?.[p.arrivee];
  if (!nd || !na) return { ok: false, erreur: "niveaux" };
  const H = hauteurAFranchir(m, p.depart, p.arrivee);
  if (H === null) return { ok: false, erreur: "non-evaluee" };
  if (!(H > 0)) return { ok: false, erreur: "niveaux" };
  if (!(Math.hypot(b.x - a.x, b.y - a.y) > 1e-3) || ![a.x, a.y, b.x, b.y].every(Number.isFinite)) return { ok: false, erreur: "longueur" };
  const z0 = niveauFini(nd)!;
  const pa = { x: a.x, y: a.y, z: z0 };
  const pb = { x: b.x, y: b.y, z: z0 };
  const c = construire(m, pa, pb, z0, H, p);
  if (!c) return { ok: false, erreur: "paillasse" };
  let modele = rattacherOccurrencesNiveau(c.modele, [c.occurrence], nd.id).modele;
  const signature = signatureGroupe(modele, c.occurrence) ?? "";
  let id = "";
  modele = modifierAnnotations(modele, (an, nouvelId) => {
    id = nouvelId("e");
    an.escaliers[id] = { id, a: pa, b: pb, largeur: p.largeur, contremarches: p.contremarches, paillasse: p.paillasse, depart: p.depart, arrivee: p.arrivee, occurrence: c.occurrence, signature, bouclesOrientees: signatureBoucles(contexte(modele,c.occurrence)), ...(contexteV2 ? { contexteV2: { ...contexteV2 } } : {}) };
  }).modele;
  return { ok: true, modele, id };
}

function signatureBoucles(c: Contexte): string {
  return JSON.stringify(Object.values(c.faces).map(f => [f.id,f.exterieur,f.trous]).sort());
}

export function escalierIntact(m: Modele, e: Pick<Escalier, "occurrence" | "signature" | "bouclesOrientees">): boolean {
  if (signatureGroupe(m,e.occurrence) !== e.signature) return false;
  const c = contexte(m,e.occurrence);
  if (e.bouclesOrientees !== undefined) return e.bouclesOrientees === signatureBoucles(c);
  // Anciens documents sans empreinte de boucles. Comparer à la construction
  // native en coordonnées locales, sans exiger les mêmes numéros de sommets.
  const ancien = Object.values(m.annotations?.escaliers ?? {}).find(x => x.occurrence === e.occurrence);
  if (!ancien) return false;
  const n = ancien.contremarches;
  const haut = Math.max(...Object.values(c.sommets).map(s => s.position.z));
  const h = Math.round((haut-ancien.a.z)*n/(n-1)*1e9)/1e9;
  const ref = construire(modeleVide(),ancien.a,ancien.b,ancien.a.z,h,ancien);
  if (!ref) return false;
  const boucles = (t: Contexte) => Object.values(t.faces).map(f => JSON.stringify(
    [f.exterieur,...f.trous].map(b => b.map(id => t.sommets[id]?.position)))).sort();
  return JSON.stringify(boucles(c)) === JSON.stringify(boucles(contexte(ref.modele,ref.occurrence)));
}

/** Forme topologique et attributs des sous-entités, sans les identifiants alloués par le noyau. */
function signatureContenuNatif(c: Contexte): string | null {
  if (Object.keys(c.occurrences).length || Object.keys(c.courbes).length) return null;
  const points = Object.values(c.sommets).map((s) => [s.id, JSON.stringify(s.position)] as const);
  const aretes = Object.values(c.aretes);
  const faces = Object.values(c.faces);
  // La construction native est bornée à 200 contremarches. Refuser les contenus démesurés avant de comparer leurs boucles.
  if (points.length > 1600 || aretes.length > 2600 || faces.length > 1000 || faces.some((f) => f.trous.length || f.exterieur.length > 900)) return null;
  const positions = new Map(points);
  if (new Set(positions.values()).size !== points.length ||
      aretes.some((a) => !positions.has(a.a) || !positions.has(a.b)) ||
      faces.some((f) => f.exterieur.some((id) => !positions.has(id)))) return null;
  const couronne = (ids: readonly Id[]): string => {
    const q = ids.map((id) => positions.get(id) ?? "inconnu");
    return q.map((_, i) => [...q.slice(i), ...q.slice(0, i)].join(";")).sort()[0] ?? "";
  };
  return JSON.stringify([
    points.map(([, p]) => p).sort(),
    aretes.map(({ id: _id, a, b, ...attributs }) => JSON.stringify([[positions.get(a), positions.get(b)].sort(), attributs])).sort(),
    faces.map(({ id: _id, exterieur, trous, ...attributs }) => JSON.stringify([couronne(exterieur), trous.map(couronne).sort(), attributs])).sort(),
  ]);
}

/** Des cotes et autres annotations peuvent viser une sous-entité : ne pas rendre leur ancrage orphelin. */
function referenceSousEntite(valeur: unknown, ids: ReadonlySet<Id>): boolean {
  if (typeof valeur === "string") return ids.has(valeur);
  if (Array.isArray(valeur)) return valeur.some((x) => referenceSousEntite(x, ids));
  if (valeur === null || typeof valeur !== "object") return false;
  return Object.entries(valeur).some(([k, v]) => ids.has(k) || referenceSousEntite(v, ids));
}

/** Met à jour la volée droite d’une annotation native, sans remplacer son occurrence ni sa définition. */
export function modifierEscalier(m: Modele, id: Id, changement: Partial<Pick<ParametresEscalier, "largeur" | "contremarches" | "paillasse">>, signatureAttendue?: string): ResultatEscalier {
  const e = m.annotations?.escaliers?.[id];
  if (!e) return { ok: false, erreur: "absent" };
  const echec = { ok: false, erreur: "construction" } as const;
  if ((signatureAttendue !== undefined && signatureAttendue !== e.signature) || !escalierIntact(m, e)) return echec;
  const o = m.racine.occurrences[e.occurrence];
  const d = o ? m.definitions[o.definition] : undefined;
  if (!o || !d || d.genre !== "groupe" || o.verrouille || (o.balise && m.annotations?.balises?.[o.balise]?.verrouillee)) return echec;
  const contextes = [m.racine, ...Object.values(m.definitions).map((x) => x.contenu)];
  if (contextes.flatMap((c) => Object.values(c.occurrences)).filter((i) => i.definition === d.id).length !== 1) return echec;
  const p: ParametresEscalier = { depart: e.depart, arrivee: e.arrivee, largeur: changement.largeur ?? e.largeur, contremarches: changement.contremarches ?? e.contremarches, paillasse: changement.paillasse ?? e.paillasse };
  const invalide = valider(p);
  if (invalide) return { ok: false, erreur: invalide };
  if (p.largeur > 1e6) return { ok: false, erreur: "largeur" };
  if (p.paillasse > 1e6) return { ok: false, erreur: "paillasse" };
  if (p.largeur === e.largeur && p.contremarches === e.contremarches && p.paillasse === e.paillasse) return { ok: true, modele: m, id };
  const z = niveauFini(m.annotations?.niveaux?.[e.depart]);
  const H = hauteurAFranchir(m, e.depart, e.arrivee);
  if (z === null || H === null) return { ok: false, erreur: "non-evaluee" };
  if (!(H > 0 && longueurVolee(e) > 1e-3)) return echec;
  const signature = signatureContenuNatif(d.contenu);
  if (!signature) return echec;
  // Le nez le plus haut est celui de la dernière marche, à (n - 1) / n de la hauteur
  // posée. Relire cette hauteur dans le contenu LOCAL authentifié, sans la prendre
  // dans des niveaux qui ont pu changer depuis la pose. Même précision que hauteurAFranchir.
  const zHaut = Object.values(d.contenu.sommets).reduce((zMax, sommet) => Math.max(zMax, sommet.position.z), -Infinity);
  const hauteurPosee = Math.round(((zHaut - e.a.z) * e.contremarches / (e.contremarches - 1)) * 1e9) / 1e9;
  // À très haute altitude, la soustraction du nez et du sol peut perdre de la
  // précision. La hauteur courante est aussi recevable si elle restitue EXACTEMENT
  // l’ancien contenu. Aucun candidat n’est accepté sur la seule base de sa hauteur.
  const hauteursCandidates = new Set([hauteurPosee, H]);
  if (![...hauteursCandidates].some((hauteur) => {
    if (!(Number.isFinite(hauteur) && hauteur > 0)) return false;
    const ancienne = construire(modeleVide(), e.a, e.b, e.a.z, hauteur, e);
    return ancienne !== null && signature === signatureContenuNatif(contexte(ancienne.modele, ancienne.occurrence));
  })) return echec;
  const ids = new Set([...Object.keys(d.contenu.sommets), ...Object.keys(d.contenu.aretes), ...Object.keys(d.contenu.faces)]);
  if (referenceSousEntite(m.annotations, ids) || referenceSousEntite(o.donnees, ids)) return echec;
  const aNiveau = { ...e.a, z }, bNiveau = { ...e.b, z };
  const nouvelle = construire(modeleVide(), aNiveau, bNiveau, z, H, p);
  if (!nouvelle) return { ok: false, erreur: "paillasse" };
  try {
    const modifie = remplacerContenuDefinition(m, o.id, contexte(nouvelle.modele, nouvelle.occurrence)).modele;
    const signature = signatureGroupe(modifie, o.id);
    if (!signature || !estSolide(modifie, o.id)) return echec;
    const modele = modifierAnnotations(modifie, (a) => {
      a.escaliers[id] = { ...e, a: aNiveau, b: bNiveau, largeur: p.largeur, contremarches: p.contremarches, paillasse: p.paillasse, signature, bouclesOrientees: signatureBoucles(contexte(modifie,o.id)) };
    }).modele;
    return { ok: true, modele, id };
  } catch {
    return echec;
  }
}

/**
 * Dalle du niveau d'arrivée sous laquelle passe la volée (rattachée à ce niveau, ou dessus à son altitude brute, et qui
 * contient l'empreinte de la volée en plan), ou `null`. La trémie y est proposée, jamais percée sans accord.
 */
export function dalleDArrivee(m: Modele, e: Pick<Escalier, "a" | "b" | "largeur" | "arrivee">): Dalle | null {
  const n = m.annotations?.niveaux?.[e.arrivee];
  if (!n) return null;
  const emp = empreinteEscalier(e, 0);
  const dedans = (q: { x: number; y: number }, poly: readonly { x: number; y: number }[]) => {
    let r = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const A = poly[i]!;
      const B = poly[j]!;
      if (A.y > q.y !== B.y > q.y && q.x < ((B.x - A.x) * (q.y - A.y)) / (B.y - A.y) + A.x) r = !r;
    }
    return r;
  };
  return (
    dallesDuModele(m).find((d) => {
      const duNiveau = m.racine.occurrences[d.occurrence]?.niveau === n.id || Math.abs((d.contour[0]?.z ?? 0) - d.decalage - n.altitude) < 1e-6;
      return duNiveau && emp.every((q) => dedans(q, d.contour));
    }) ?? null
  );
}

/** La trémie proposée (empreinte de la volée) est déjà percée dans la dalle d'arrivée. */
export function tremiePercee(d: Dalle, e: Pick<Escalier, "a" | "b" | "largeur">): boolean {
  const emp = empreinteEscalier(e, 0);
  return d.tremies.some((t) => t.length === emp.length && emp.every((q) => t.some((r) => Math.hypot(r.x - q.x, r.y - q.y) < 1e-6)));
}

/** Escaliers du modèle dont le groupe existe encore. */
export function escaliersDuModele(m: Modele): Escalier[] {
  return Object.values(m.annotations?.escaliers ?? {}).filter((e) => m.racine.occurrences[e.occurrence]);
}

export function escalierDeOccurrence(m: Modele, occurrence: Id): Escalier | null {
  return Object.values(m.annotations?.escaliers ?? {}).find((e) => e.occurrence === occurrence) ?? null;
}

export function oublierEscalier(m: Modele, id: Id): Modele {
  if (!m.annotations?.escaliers?.[id]) return m;
  return modifierAnnotations(m, (a) => {
    delete a.escaliers[id];
  }).modele;
}

/** Escalier reçu (document, delta) : jamais cru sur parole. */
export function estEscalier(id: Id, v: unknown): v is Escalier {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  const fini = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  const point = (p: unknown): boolean => typeof p === "object" && p !== null && fini((p as Vec3).x) && fini((p as Vec3).y) && fini((p as Vec3).z);
  return (
    d["id"] === id &&
    point(d["a"]) &&
    point(d["b"]) &&
    fini(d["largeur"]) &&
    d["largeur"] > 0 &&
    Number.isInteger(d["contremarches"]) &&
    (d["contremarches"] as number) >= 2 &&
    (d["contremarches"] as number) <= 200 &&
    fini(d["paillasse"]) &&
    d["paillasse"] > 0 &&
    typeof d["depart"] === "string" &&
    typeof d["arrivee"] === "string" &&
    typeof d["occurrence"] === "string" &&
    typeof d["signature"] === "string" &&
    (d["bouclesOrientees"] === undefined || typeof d["bouclesOrientees"] === "string") &&
    (d["contexteV2"] === undefined || estContexteEscalierDroitV2(d["contexteV2"]))
  );
}
