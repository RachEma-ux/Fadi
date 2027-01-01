/**
 * Étages éclatés (axonométrie éclatée par niveau, n° 19, demande du 22 décembre 2026) : chaque étage déclaré s'écarte et
 * peut être déplacé à l'écran. Fonctions pures : elles donnent un modèle d'AFFICHAGE dérivé ; le modèle enregistré n'est
 * jamais modifié, et aucune mesure ne se lit sur le modèle dérivé.
 *
 * Un étage emporte ses objets (`occurrence.niveau`), les sols de ses locaux (géométrie nue de la racine), ses murs et ses
 * annotations. Une cote posée entre deux étages n'est pas montrée : la distance dessinée serait celle de l'éclatement.
 */
import { pointsCote, sommetsDeLaCote } from "./cotes.js";
import { type TraceBaie, traceBaie } from "./baies.js";
import { type Contexte, type Id, type Modele, type Sommet, composer, translation } from "./geometrie-libre.js";
import type { Annotations, BaieMur, Cote, Mur, TexteAnnotation } from "./annotations.js";
import { tableauLocaux } from "./locaux.js";
import { ErreurL8, boiteMonde } from "./modelisation-l8.js";
import { niveauxTries } from "./niveaux.js";
import type { Vec3 } from "./vecteur.js";

/** Tolérance d'altitude (m) : un ouvrage « couvre » un étage à un centimètre près. */
const TOL_ALTITUDE = 0.01;
const NUL: Vec3 = { x: 0, y: 0, z: 0 };

/** Groupe des ouvrages sur plusieurs étages quand ils sont mis à part. */
export const GROUPE_TRAVERSANTS = "ouvrages-traversants";
/** Ouvrages sur plusieurs étages : avec leur étage de rattachement, mis à part (un groupe de plus) ou non dessinés. */
export type ModeTraversants = "avec" | "a-part" | "masques";

export interface EtatEtagesEclates {
  /** Écart ajouté entre deux étages voisins (m, ≥ 0). */
  readonly ecart: number;
  /** Déplacement propre de chaque groupe (m), en plus de l'écart ; absent = à sa place. */
  readonly deplacements: Readonly<Record<string, Vec3>>;
  readonly traversants: ModeTraversants;
}

/** Ce qui porte un point coté : un objet, ou les étages possibles d'un point (`null` = aucun, il reste en place). */
export type PorteurDePoint = { readonly objet: Id } | { readonly etages: readonly (Id | null)[] };

export interface EtageEclate {
  readonly id: Id;
  readonly nom: string;
  readonly altitude: number;
  readonly objets: number;
}

export interface AnalyseEtages {
  /** Étages qui portent au moins un objet ou un local, du plus bas au plus haut. */
  readonly etages: readonly EtageEclate[];
  /** Étage de chaque objet de la racine rattaché à un niveau déclaré. */
  readonly objets: ReadonlyMap<Id, Id>;
  /** Objets sur plusieurs étages : ils occupent plus de la moitié de la hauteur d'au moins deux étages déclarés. */
  readonly traversants: ReadonlySet<Id>;
  /** Étage des sommets de la géométrie nue qui porte des locaux d'un seul étage. */
  readonly sommets: ReadonlyMap<Id, Id>;
  readonly locaux: ReadonlyMap<Id, Id>;
  /** Porteur de chaque point coté ; le groupe de la cote dépend du réglage (`groupeDeLaCote`). */
  readonly cotes: ReadonlyMap<Id, readonly PorteurDePoint[]>;
  /** Objets et tracés sans étage : ils restent en place. */
  readonly sansEtage: number;
  /** Plus grande hauteur d'étage déclarée ; `null` = aucune, l'écart est à saisir. */
  readonly ecartInitial: number | null;
  /** Largeur du dessin le long de l'axe rouge (place des ouvrages mis à part). */
  readonly largeur: number;
}

const plus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const nul = (d: Vec3 | undefined): boolean => !d || (d.x === 0 && d.y === 0 && d.z === 0);

/** Morceaux connexes de la géométrie nue : sommet → représentant. */
function morceaux(c: Contexte): (s: Id) => Id {
  const pere = new Map<Id, Id>();
  const racine = (s: Id): Id => {
    let r = s;
    while ((pere.get(r) ?? r) !== r) r = pere.get(r)!;
    pere.set(s, r);
    return r;
  };
  const unir = (a: Id, b: Id): void => {
    const [ra, rb] = [racine(a), racine(b)];
    if (ra !== rb) pere.set(ra, rb);
  };
  for (const a of Object.values(c.aretes)) unir(a.a, a.b);
  for (const f of Object.values(c.faces)) for (const s of [...f.exterieur, ...f.trous.flat()]) unir(s, f.exterieur[0]!);
  return racine;
}

/** Étages possibles d'un point, du bas vers le haut : une altitude partagée (plancher haut de l'un, sol de l'autre) en donne deux. */
function etagesALAltitude(m: Modele, z: number): readonly (Id | null)[] {
  const ids = [...niveauxTries(m)].sort((a, b) => a.altitude - b.altitude).filter((n) => z >= n.altitude - TOL_ALTITUDE && z <= n.altitude + n.hauteur + TOL_ALTITUDE).map((n) => n.id);
  return ids.length ? ids : [null];
}

/** Lecture des étages d'un modèle : à refaire seulement quand le modèle change. */
export function analyserEtages(m: Modele): AnalyseEtages {
  const niveaux = [...niveauxTries(m)].sort((a, b) => a.altitude - b.altitude);
  const connus = new Set(niveaux.map((n) => n.id));
  const occs = Object.values(m.racine.occurrences);
  const mesures = tableauLocaux(m).lignes;
  // Le sol d'un local importé est un objet, sans niveau déclaré : il suit l'étage de son local.
  const niveauxSupports = new Map(mesures.flatMap((l) => (l.local.ifc?.support && l.niveau ? [[l.local.ifc.support.occurrence, l.niveau.id] as const] : [])));
  const objets = new Map<Id, Id>();
  const traversants = new Set<Id>();
  let xmin = Infinity;
  let xmax = -Infinity;
  for (const o of occs) {
    const niveau = o.niveau ?? niveauxSupports.get(o.id);
    if (niveau !== undefined && connus.has(niveau)) objets.set(o.id, niveau);
    const b = boiteMonde(m, o.id);
    if (!b) continue;
    xmin = Math.min(xmin, b.min.x);
    xmax = Math.max(xmax, b.max.x);
    // Un mur arrêté sous la dalle du haut est bien sur deux étages ; une volée qui dépasse d'une épaisseur de dalle n'en a qu'un.
    const couverts = niveaux.filter((n) => Math.min(b.max.z, n.altitude + n.hauteur) - Math.max(b.min.z, n.altitude) > n.hauteur / 2);
    if (couverts.length >= 2 && objets.has(o.id)) traversants.add(o.id);
  }
  // Sols des locaux : le morceau de géométrie nue qui les porte suit l'étage, s'il n'en porte qu'un.
  const de = morceaux(m.racine);
  const etagesDuMorceau = new Map<Id, Set<Id>>();
  for (const l of mesures) {
    const f = m.racine.faces[l.local.face];
    if (!f || !l.niveau) continue;
    const k = de(f.exterieur[0]!);
    etagesDuMorceau.set(k, (etagesDuMorceau.get(k) ?? new Set()).add(l.niveau.id));
  }
  const sommets = new Map<Id, Id>();
  const orphelins = new Set<Id>();
  for (const s of new Set([...Object.values(m.racine.aretes).flatMap((a) => [a.a, a.b]), ...Object.values(m.racine.faces).flatMap((f) => [...f.exterieur, ...f.trous.flat()])])) {
    const k = de(s);
    const e = etagesDuMorceau.get(k);
    if (e?.size === 1) sommets.set(s, [...e][0]!);
    else orphelins.add(k);
  }
  const locaux = new Map<Id, Id>();
  for (const l of mesures) {
    const support = l.local.ifc?.support;
    const f = support ? undefined : m.racine.faces[l.local.face];
    const e = support ? objets.get(support.occurrence) : f && sommets.get(f.exterieur[0]!);
    if (e) locaux.set(l.local.id, e);
  }
  const cotes = new Map<Id, readonly PorteurDePoint[]>();
  for (const c of Object.values(m.annotations?.cotes ?? {})) {
    const p = pointsCote(m, c);
    const objet = "chemin" in c ? c.chemin?.[0] : undefined;
    const ids = sommetsDeLaCote(m, c);
    const points = c.genre === "angulaire" ? [c.centre, c.a, c.b] : [p.a, p.b];
    cotes.set(c.id, points.map((q, i): PorteurDePoint => {
      const s = ids[i] ?? ids[0];
      // Cote associée : ce qu'elle mesure la porte, étage ou non ; son altitude ne décide que d'une cote libre.
      if (p.association !== "associee" || !s) return { etages: etagesALAltitude(m, q.z) };
      return objet !== undefined ? { objet } : { etages: [sommets.get(s) ?? null] };
    }));
  }
  const compte = (n: Id): number => [...objets.values()].filter((x) => x === n).length;
  const avecLocaux = new Set(locaux.values());
  const hauteurs = niveaux.map((n) => n.hauteur).filter((h) => Number.isFinite(h) && h > 0);
  return {
    etages: niveaux.map((n) => ({ id: n.id, nom: n.nom, altitude: n.altitude, objets: compte(n.id) })).filter((n) => n.objets > 0 || avecLocaux.has(n.id)),
    objets,
    traversants,
    sommets,
    locaux,
    cotes,
    sansEtage: occs.length - objets.size + orphelins.size,
    ecartInitial: hauteurs.length ? Math.max(...hauteurs) : null,
    largeur: xmax > xmin ? xmax - xmin : 0,
  };
}

/** Groupe d'un objet de la racine dans la vue ; `null` = sans étage, il reste en place. */
export const groupeDeLObjet = (a: AnalyseEtages, etat: EtatEtagesEclates, objet: Id): string | null =>
  etat.traversants === "a-part" && a.traversants.has(objet) ? GROUPE_TRAVERSANTS : (a.objets.get(objet) ?? null);

/** Groupe d'une cote : celui de ce qu'elle mesure ; `entre` = deux groupes différents (masquée) ; `null` = elle reste en place. */
export function groupeDeLaCote(a: AnalyseEtages, etat: EtatEtagesEclates, cote: Id): string | "entre" | null {
  const points = (a.cotes.get(cote) ?? []).map((p): readonly (string | null)[] => ("objet" in p ? [groupeDeLObjet(a, etat, p.objet)] : p.etages));
  const communs = (points[0] ?? [null]).filter((g) => points.every((q) => q.includes(g)));
  return communs.length ? communs[communs.length - 1]! : "entre";
}

/** Groupe d'un texte à repère : celui de ce qu'il commente ; sans entité, l'étage de son ancre. */
export function groupeDuTexte(m: Modele, a: AnalyseEtages, etat: EtatEtagesEclates, t: Extract<TexteAnnotation, { genre: "repere" }>): string | null {
  const o = t.chemin?.[0] ?? t.entite;
  if (o !== undefined && m.racine.occurrences[o]) return groupeDeLObjet(a, etat, o);
  const s = o === undefined ? undefined : m.racine.faces[o]?.exterieur[0] ?? m.racine.aretes[o]?.a;
  return s !== undefined ? a.sommets.get(s) ?? null : etagesALAltitude(m, t.ancre.z).at(-1) ?? null;
}

/** Place d'un groupe avant tout déplacement : k × écart pour le k-ième étage, à côté du dessin pour les ouvrages à part. */
export function placeDuGroupe(a: AnalyseEtages, ecart: number, groupe: string): Vec3 {
  if (groupe === GROUPE_TRAVERSANTS) return { x: a.largeur + ecart, y: 0, z: 0 };
  const k = a.etages.findIndex((e) => e.id === groupe);
  return k < 0 ? NUL : { x: 0, y: 0, z: k * ecart };
}

/** Décalage total de chaque groupe : sa place plus son déplacement. */
export function decalagesEtages(a: AnalyseEtages, etat: EtatEtagesEclates): Map<string, Vec3> {
  if (!Number.isFinite(etat.ecart) || etat.ecart < 0) throw new ErreurL8("ecart-invalide");
  const groupes = [...a.etages.map((e) => e.id), ...(etat.traversants === "a-part" && a.traversants.size ? [GROUPE_TRAVERSANTS] : [])];
  return new Map(groupes.map((g) => [g, plus(placeDuGroupe(a, etat.ecart, g), etat.deplacements[g] ?? NUL)]));
}

/** Cote posée à sa place dans la vue : points résolus sur le modèle réel, puis décalés d'un bloc. */
function decalerCote(m: Modele, c: Cote, d: Vec3): Cote {
  const p = pointsCote(m, c);
  const libre = p.association === "associee";
  switch (c.genre) {
    case "lineaire":
    case "pente": {
      const { sommets, ...reste } = c;
      return { ...reste, ...(sommets && !libre ? { sommets } : {}), a: plus(p.a, d), b: plus(p.b, d), position: plus(c.position, d) } as Cote;
    }
    case "niveau": {
      const { sommet, ...reste } = c;
      return { ...reste, ...(sommet && !libre ? { sommet } : {}), point: plus(p.a, d), position: plus(c.position, d) } as Cote;
    }
    case "diametre": {
      // Le dessin dérivé ne déplace pas la courbe : la cote y est figée, sa valeur se lit sur le modèle réel.
      const { mesure, ...reste } = c;
      return { ...reste, ...(mesure && !libre ? { mesure } : {}), centre: plus(p.a, d), position: plus(c.position, d) };
    }
    case "angulaire":
      return { ...c, centre: plus(c.centre, d), a: plus(c.a, d), b: plus(c.b, d), position: plus(c.position, d) };
  }
}

const table = <T>(t: Readonly<Record<Id, T>> | undefined, f: (x: T) => T | null): Record<Id, T> =>
  Object.fromEntries(Object.entries(t ?? {}).flatMap(([id, x]) => { const y = f(x); return y === null ? [] : [[id, y] as const]; }));

/** Modèle d'affichage des étages éclatés. Les valeurs des cotes se lisent toujours sur `m`, jamais sur le résultat. */
export function modeleEtagesEclates(m: Modele, a: AnalyseEtages, etat: EtatEtagesEclates): { readonly modele: Modele; readonly decalages: ReadonlyMap<string, Vec3> } {
  const decalages = decalagesEtages(a, etat);
  const objet = (id: Id): Vec3 | undefined => decalages.get(groupeDeLObjet(a, etat, id) ?? "");
  const etage = (id: Id | undefined): Vec3 | undefined => (id === undefined ? undefined : decalages.get(id));
  const deZ = (z: number): Vec3 | undefined => etage(etagesALAltitude(m, z).at(-1) ?? undefined);
  const occurrences = table(m.racine.occurrences, (o) => {
    const d = objet(o.id);
    return nul(d) ? o : { ...o, transformation: composer(translation(d!), o.transformation) };
  });
  const sommets = table<Sommet>(m.racine.sommets, (s) => {
    const d = etage(a.sommets.get(s.id));
    return nul(d) ? s : { ...s, position: plus(s.position, d!) };
  });
  const courbes = table(m.racine.courbes, (c) => {
    const d = etage(a.sommets.get(m.racine.aretes[c.aretes[0]!]?.a ?? ""));
    return nul(d) ? c : { ...c, centre: plus(c.centre, d!) };
  });
  const an = m.annotations;
  const annotations: Annotations | undefined = an && {
    ...an,
    cotes: table(an.cotes, (c) => {
      const g = groupeDeLaCote(a, etat, c.id);
      if (g === "entre") return null;
      const d = decalages.get(g ?? "");
      return nul(d) ? c : decalerCote(m, c, d!);
    }),
    textes: table(an.textes, (t) => {
      if (t.genre !== "repere") return t;
      const d = decalages.get(groupeDuTexte(m, a, etat, t) ?? "");
      return nul(d) ? t : { ...t, ancre: plus(t.ancre, d!), position: plus(t.position, d!) };
    }),
    // Altitudes d'affichage : une baie se cale sur le sol fini de son niveau, un local retrouve le sien par l'altitude.
    ...(an.niveaux ? { niveaux: table(an.niveaux, (n) => {
      const d = etage(n.id);
      return !d || d.z === 0 ? n : { ...n, altitude: n.altitude + d.z };
    }) } : {}),
    ...(an.murs ? { murs: table(an.murs, (w) => {
      const d = objet(w.occurrence);
      return nul(d) ? w : { ...w, axe: w.axe.map((p) => plus(p, d!)) };
    }) } : {}),
    ...(an.reserves ? { reserves: table(an.reserves, (r) => {
      const d = r.objet !== null && m.racine.occurrences[r.objet] ? objet(r.objet) : deZ(r.point.z);
      return nul(d) ? r : { ...r, point: plus(r.point, d!) };
    }) } : {}),
  };
  return { modele: { ...m, racine: { ...m.racine, occurrences, sommets, courbes }, ...(annotations ? { annotations } : {}) }, decalages };
}

/** Battants et arcs d'une baie, lus sur le modèle réel puis décalés avec leur mur : mis à part, il quitte l'altitude de son étage. */
export function traceBaieEclatee(m: Modele, mur: Mur, baie: BaieMur, decalage: Vec3 | undefined): TraceBaie | null {
  const tr = traceBaie(m, mur, baie);
  if (!tr || nul(decalage)) return tr;
  const poser = (p: Vec3): Vec3 => plus(p, decalage!);
  return { trou: tr.trou.map(poser), battants: tr.battants.map(([p, q]) => [poser(p), poser(q)] as const), arcs: tr.arcs.map((arc) => arc.map(poser)) };
}
