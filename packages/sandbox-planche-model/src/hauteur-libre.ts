/**
 * Hauteur libre la plus basse d'un local (cas 4, lot C3, étape 5a). Pur : ni React, ni DOM.
 *
 * La hauteur est lue sur **toute** la surface du local, du sol fini à la première face rencontrée : dalle, faux plafond
 * saisi, poutre, gaine, plafond dessiné, rampant. Ce qui est masqué dans la vue existe quand même et compte. Le mobilier
 * posé au sol (classe IFC de mobilier, d'appareil sanitaire ou ménager, garde-corps, porte) ne compte pas.
 *
 * Tout ce que le modèle ne permet pas de lire rend la hauteur « non évaluée », avec son motif : sol fini ou faux plafond
 * non saisi, partie du local sans rien au-dessus, face illisible, objet posé au sol sans classe et plus bas que le reste
 * (table ou portique : le dessin seul ne le dit pas), fichier externe lié au dessin (son contenu n'est pas dans le
 * modèle). Aucune hauteur minimale n'est fournie ici.
 *
 * Les conduits de fluides sont lus à leur section et à leur altitude saisies ; un conduit incomplet qui passe au-dessus du
 * local rend sa hauteur « non évaluée ». Un appareil électrique n'est qu'un point sans volume : il n'est pas lu.
 */
import type { Local, Niveau } from "./annotations.js";
import { facesFluides } from "./controle-fluides.js";
import { type ConduitFluide, rangsFluides } from "./fluides.js";
import {
  IDENTITE, type Contexte, type Face, type Id, type Matrice4, type Modele, type StatutTravaux, appliquer, composer, positionsFace, transformerNormale,
} from "./geometrie-libre.js";
import { montreDansEtat } from "./inference.js";
import { triangulerFaceControlee } from "./maillage.js";
import { etageVoisin } from "./niveaux.js";
import { decouperPolygone } from "./plan-vectoriel.js";
import { traceConduit } from "./trace-conduits.js";
import { entitesCachees } from "./variantes.js";
import type { Vec3 } from "./vecteur.js";

export type NatureObstacle = "dalle" | "faux-plafond" | "plafond" | "poutre" | "gaine" | "tuyau" | "rampant" | "escalier" | "mur" | "poteau" | "objet";
export type MotifHauteur =
  | "contour" | "niveau" | "sol-fini" | "faux-plafond" | "dalle" | "faux-plafond-sans-dalle" | "sans-couverture"
  | "couverture-partielle" | "objet-non-classe" | "sol-dessine" | "reference" | "illisible" | "conduit-incomplet";

export type HauteurLaPlusBasse =
  | { readonly etat: "evaluee"; readonly hauteur: number; readonly point: Vec3; readonly nature: NatureObstacle; readonly nom: string | null; readonly objet: Id | null }
  | { readonly etat: "non-evaluee"; readonly motif: MotifHauteur; readonly point: Vec3 | null; readonly nom: string | null; readonly objet: Id | null };

/** Tolérance de pose au sol (m) : un objet qui repose à moins de 2 cm du sol est posé dessus. */
const EPS_POSE = 0.02;
/** Une face presque verticale n'a pas de sous-face (|n·z|). */
const EPS_VERTICAL = 1e-6;
/** Recouvrement plus mince qu'un millimètre : jeu de dessin contre une paroi, pas un obstacle. */
const EPS_LARGEUR = 1e-3;
/** Surface sans rien au-dessus tolérée (m²) : arrondis de découpe. */
const EPS_SURFACE = 1e-4;
const EPS_DALLE = 1e-3;
const MORCEAUX_MAX = 20000;

const HORS_MATIERE = new Set(["ifcspace", "ifcsite", "ifcopeningelement", "ifcannotation", "ifcgrid", "ifcvirtualelement"]);
const POSES_AU_SOL = new Set(["ifcfurniture", "ifcfurnishingelement", "ifcsystemfurnitureelement", "ifcsanitaryterminal", "ifcelectricappliance", "ifcrailing", "ifcdoor"]);
const SOLS = new Set(["ifcslab", "ifccovering"]);
const COUVERTURES = new Set(["ifcroof", "ifcslab", "ifccovering", "ifcplate"]);
const NATURES: Readonly<Record<string, NatureObstacle>> = {
  ifcslab: "dalle", ifccovering: "plafond", ifcbeam: "poutre", ifcmember: "poutre", ifcroof: "rampant", ifcstair: "escalier", ifcstairflight: "escalier",
  ifcramp: "escalier", ifcrampflight: "escalier", ifcwall: "mur", ifccurtainwall: "mur", ifccolumn: "poteau",
  ifcductsegment: "gaine", ifcductfitting: "gaine", ifccablecarriersegment: "gaine", ifccablecarrierfitting: "gaine",
  ifcpipesegment: "tuyau", ifcpipefitting: "tuyau",
};

interface Noeud {
  readonly parent: Noeud | null;
  readonly id: Id | null;
  readonly nom: string | null;
  readonly classe: string | null;
  readonly niveau: Id | undefined;
  /** Contexte aux arêtes libres : l'orientation de ses faces ne prouve rien. */
  readonly ouvert: boolean;
  /** Faces nues de la racine liées par leurs sommets. */
  readonly nue: boolean;
  /** Conduit de fluide : nommé, mais ce n'est pas un objet du dessin. */
  readonly conduit: boolean;
  zMin: number;
  zMax: number;
}
interface FaceMonde {
  readonly id: Id;
  readonly noeud: Noeud;
  readonly exterieur: readonly Vec3[];
  readonly trous: readonly (readonly Vec3[])[];
  readonly normale: Vec3;
  readonly min: Vec3;
  readonly max: Vec3;
}

const classeNette = (c: string | undefined): string | null => c?.toLowerCase().replace(/(standardcase|elementedcase)$/, "") ?? null;

/** Classe de l'objet : identité IFC importée, objet du bâtiment de la Planche, puis classe choisie dans la rubrique BIM. */
function classesAnnotees(m: Modele): Map<Id, string> {
  const a = m.annotations;
  const r = new Map<Id, string>();
  const poser = (liste: Readonly<Record<Id, { readonly occurrence: Id }>> | undefined, classe: string) => { for (const x of Object.values(liste ?? {})) r.set(x.occurrence, classe); };
  poser(a?.murs, "ifcwall");
  poser(a?.dalles, "ifcslab");
  poser(a?.toitures, "ifcroof");
  poser(a?.escaliers, "ifcstair");
  poser(a?.rampes, "ifcramp");
  poser(a?.gardeCorps, "ifcrailing");
  return r;
}

/** Conduits de fluides : le repère saisi, sinon le numéro d'usage, les nomme. */
function noeudsConduits(m: Modele): { readonly conduit: ConduitFluide; readonly noeud: Noeud }[] {
  const f = m.annotations?.fluides;
  if (!f) return [];
  const rangs = rangsFluides(f).conduits;
  return f.conduits.map((conduit) => ({ conduit, noeud: {
    parent: null, id: null, nom: conduit.balise?.trim() || String(rangs.get(conduit.id) ?? "") || null,
    classe: conduit.section.forme === "gaine" ? "ifcductsegment" : "ifcpipesegment",
    niveau: undefined, ouvert: false, nue: false, conduit: true, zMin: Infinity, zMax: -Infinity,
  } }));
}

/** Premier conduit sans section, altitude ou pente qui passe au-dessus du local, et le point de son axe dans le local. */
function conduitIncomplet(m: Modele, pieces: readonly (readonly Vec3[])[], sol: number, plafond: number): { readonly noeud: Noeud; readonly point: Vec3 } | null {
  const f = m.annotations?.fluides;
  if (!f) return null;
  const incomplets = new Set(facesFluides(f).nonEvalues);
  for (const { conduit, noeud } of noeudsConduits(m)) {
    if (!incomplets.has(conduit.id)) continue;
    const { chemin } = traceConduit(f, conduit);
    // Axe entièrement connu, sous le sol du local ou au-dessus de son étage : il ne passe pas dans le local.
    if (chemin.every((p) => p.z !== null && p.z <= sol) || chemin.every((p) => p.z !== null && p.z >= plafond)) continue;
    const s = conduit.section;
    const largeur = Math.max(((s.forme === "gaine" ? s.largeur : s.diametre) ?? 0) / 1000, 2 * EPS_LARGEUR);
    for (let i = 1; i < chemin.length; i++) {
      const a = chemin[i - 1]!;
      const b = chemin[i]!;
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      const nx = (-(b.y - a.y) / l) * (largeur / 2);
      const ny = ((b.x - a.x) / l) * (largeur / 2);
      const bande = direct(([[a, 1], [b, 1], [b, -1], [a, -1]] as const).map(([p, c]) => ({ x: p.x + nx * c, y: p.y + ny * c, z: sol })));
      for (const p of pieces) {
        const commun = dedans(p, bande);
        if (commun.length >= 3 && Math.abs(aire(commun)) > 1e-9) return { noeud, point: { ...centreDe(commun), z: sol } };
      }
    }
  }
  return null;
}

const caches = new WeakMap<Modele, readonly FaceMonde[]>();

/** Faces non verticales du projet, en coordonnées monde, objets masqués compris, variantes inactives et démolitions exclues. */
function facesDuProjet(m: Modele): readonly FaceMonde[] {
  const connues = caches.get(m);
  if (connues) return connues;
  const r: FaceMonde[] = [];
  const cachees = entitesCachees(m);
  const annotees = classesAnnotees(m);
  const etendre = (n: Noeud | null, min: number, max: number): void => {
    for (let x = n; x; x = x.parent) {
      x.zMin = Math.min(x.zMin, min);
      x.zMax = Math.max(x.zMax, max);
    }
  };
  const lire = (c: Contexte, M: Matrice4, faces: readonly Face[], noeud: Noeud): void => {
    for (const f of faces) {
      const p = positionsFace(c, f);
      const exterieur = p.exterieur.map((q) => appliquer(M, q));
      const trous = p.trous.map((t) => t.map((q) => appliquer(M, q)));
      const min = { x: Infinity, y: Infinity, z: Infinity };
      const max = { x: -Infinity, y: -Infinity, z: -Infinity };
      for (const q of exterieur) for (const k of ["x", "y", "z"] as const) {
        min[k] = Math.min(min[k], q[k]);
        max[k] = Math.max(max[k], q[k]);
      }
      etendre(noeud, min.z, max.z);
      const n = transformerNormale(M, f.normale);
      const l = Math.hypot(n.x, n.y, n.z);
      const normale = { x: n.x / l, y: n.y / l, z: n.z / l };
      if (Math.abs(normale.z) <= EPS_VERTICAL) continue;
      r.push({ id: f.id, noeud, exterieur, trous, normale, min, max });
    }
  };
  const ouvert = (faces: readonly Face[]): boolean => {
    const usages = new Map<string, number>();
    for (const f of faces) for (const b of [f.exterieur, ...f.trous]) b.forEach((s, i) => {
      const t = b[(i + 1) % b.length]!;
      const cle = s < t ? `${s}|${t}` : `${t}|${s}`;
      usages.set(cle, (usages.get(cle) ?? 0) + 1);
    });
    return [...usages.values()].some((n) => n < 2);
  };
  const noeudDe = (parent: Noeud | null, v: Partial<Noeud>, faces: readonly Face[]): Noeud =>
    ({ parent, id: null, nom: null, classe: null, niveau: undefined, nue: false, conduit: false, ...v, ouvert: ouvert(faces), zMin: Infinity, zMax: -Infinity });
  const parcourir = (c: Contexte, M: Matrice4, parent: Noeud | null, statut: StatutTravaux | undefined, profondeur: number): void => {
    if (profondeur > 32) return;
    for (const o of Object.values(c.occurrences)) {
      const d = m.definitions[o.definition];
      if (!d || (!parent && cachees.has(o.id))) continue;
      const s = o.statut ?? statut;
      const T = composer(M, o.transformation);
      const faces = Object.values(d.contenu.faces);
      const classe = classeNette(o.ifc?.classe) ?? (parent ? null : annotees.get(o.id)) ?? classeNette(d.classeIfc?.classe);
      const n = noeudDe(parent, { id: o.id, nom: o.nom?.trim() || d.nom.trim() || null, classe, niveau: o.niveau }, faces);
      if (montreDansEtat(s, "projete")) lire(d.contenu, T, faces, n);
      parcourir(d.contenu, T, n, s, profondeur + 1);
    }
  };
  // Faces nues de la racine : un ensemble par groupe de faces liées par leurs sommets.
  const chef = new Map<Id, Id>();
  const tete = (s: Id): Id => {
    let x = s;
    while (chef.get(x) !== undefined && chef.get(x) !== x) x = chef.get(x)!;
    chef.set(s, x);
    return x;
  };
  const nues = Object.values(m.racine.faces).filter((f) => !cachees.has(f.id));
  for (const f of nues) for (const s of [f.exterieur, ...f.trous].flat()) chef.set(tete(s), tete(f.exterieur[0]!));
  const ensembles = new Map<Id, Face[]>();
  for (const f of nues) {
    const t = tete(f.exterieur[0]!);
    const e = ensembles.get(t);
    if (e) e.push(f);
    else ensembles.set(t, [f]);
  }
  for (const faces of ensembles.values()) lire(m.racine, IDENTITE, faces, noeudDe(null, { nue: true }, faces));
  parcourir(m.racine, IDENTITE, null, undefined, 0);
  const f = m.annotations?.fluides;
  if (f) {
    const noeuds = new Map(noeudsConduits(m).map((x) => [x.conduit.id, x.noeud] as const));
    for (const x of facesFluides(f).faces) {
      const noeud = noeuds.get(x.chemin[0]!)!;
      const c = (k: "x" | "y" | "z") => x.exterieur.map((q) => q[k]);
      const min = { x: Math.min(...c("x")), y: Math.min(...c("y")), z: Math.min(...c("z")) };
      const max = { x: Math.max(...c("x")), y: Math.max(...c("y")), z: Math.max(...c("z")) };
      etendre(noeud, min.z, max.z);
      if (Math.abs(x.normale.z) > EPS_VERTICAL) r.push({ id: x.id, noeud, exterieur: x.exterieur, trous: x.trous, normale: x.normale, min, max });
    }
  }
  caches.set(m, r);
  return r;
}

const ancetres = (n: Noeud): Noeud[] => {
  const r: Noeud[] = [];
  for (let x: Noeud | null = n; x; x = x.parent) r.push(x);
  return r;
};

const aire = (p: readonly Vec3[]): number => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
};
const direct = (p: readonly Vec3[]): readonly Vec3[] => (aire(p) < 0 ? [...p].reverse() : p);
/** Côté gauche de l'arête a → b, en distance (m). */
const gauche = (a: Vec3, b: Vec3) => {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return (q: Vec3): number => ((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / l;
};
/** Partie d'un polygone convexe qui se trouve, en plan, dans un autre polygone convexe direct. */
function dedans(p: readonly Vec3[], q: readonly Vec3[]): readonly Vec3[] {
  let r = p;
  for (let i = 0; i < q.length && r.length >= 3; i++) r = decouperPolygone(r, gauche(q[i]!, q[(i + 1) % q.length]!));
  return r;
}
/** Partie d'un polygone convexe hors d'un autre, en morceaux convexes. */
function dehors(p: readonly Vec3[], q: readonly Vec3[]): (readonly Vec3[])[] {
  const morceaux: (readonly Vec3[])[] = [];
  let r = p;
  for (let i = 0; i < q.length && r.length >= 3; i++) {
    const f = gauche(q[i]!, q[(i + 1) % q.length]!);
    const hors = decouperPolygone(r, (x) => -f(x));
    if (hors.length >= 3 && Math.abs(aire(hors)) > 1e-10) morceaux.push(hors);
    r = decouperPolygone(r, f);
  }
  return morceaux;
}
function mince(p: readonly Vec3[]): boolean {
  let l = 0;
  for (const a of p) for (const b of p) l = Math.max(l, Math.hypot(a.x - b.x, a.y - b.y));
  return l === 0 || Math.abs(aire(p)) / l < EPS_LARGEUR;
}
function triangles(exterieur: readonly Vec3[], trous: readonly (readonly Vec3[])[], normale: Vec3): (readonly Vec3[])[] | null {
  const pts = [...exterieur, ...trous.flat()];
  if (pts.some((p) => !Number.isFinite(p.x + p.y + p.z))) return null;
  const t = triangulerFaceControlee(exterieur, trous, normale);
  if (!t.exacte) return null;
  const r: (readonly Vec3[])[] = [];
  for (let i = 0; i + 2 < t.triangles.length; i += 3) r.push(direct([pts[t.triangles[i]!]!, pts[t.triangles[i + 1]!]!, pts[t.triangles[i + 2]!]!]));
  return r;
}

interface Plaque {
  readonly forme: readonly Vec3[];
  readonly face: FaceMonde;
  readonly fauxPlafond: number;
}
interface Lecture {
  readonly resultat: HauteurLaPlusBasse;
  readonly sol: number;
  readonly pieces: readonly (readonly Vec3[])[];
  readonly plaques: readonly Plaque[];
}

function natureDe(f: FaceMonde): NatureObstacle {
  for (const n of ancetres(f.noeud)) {
    const nature = n.classe ? NATURES[n.classe] : undefined;
    // Une toiture-terrasse n'est pas un rampant : la pente se lit sur la face.
    if (nature === "rampant" && Math.abs(f.normale.z) > 1 - 1e-6) return "plafond";
    if (nature) return nature;
  }
  return "objet";
}
const objetDe = (n: Noeud): { nom: string | null; objet: Id | null } => {
  if (n.conduit) return { nom: n.nom, objet: null };
  const a = ancetres(n).filter((x) => x.id !== null);
  return { nom: (a.find((x) => x.classe) ?? a.at(-1))?.nom ?? null, objet: a.at(-1)?.id ?? null };
};
const centreDe = (p: readonly Vec3[]): Vec3 => ({ x: p.reduce((s, q) => s + q.x, 0) / p.length, y: p.reduce((s, q) => s + q.y, 0) / p.length, z: p.reduce((s, q) => s + q.z, 0) / p.length });
/** Point le plus bas d'une plaque ; plaque horizontale : son centre, qui est dans le local (plaque convexe). */
function plusBas(p: readonly Vec3[]): Vec3 {
  const z = Math.min(...p.map((q) => q.z));
  return centreDe(p.filter((q) => q.z - z <= 1e-6));
}

/** Morceaux de la surface qui restent une fois les plaques retirées ; `null` : découpe trop lourde pour conclure. */
function reste(pieces: readonly (readonly Vec3[])[], plaques: readonly (readonly Vec3[])[]): (readonly Vec3[])[] | null {
  let r = [...pieces];
  for (const q of [...plaques].sort((a, b) => Math.abs(aire(b)) - Math.abs(aire(a)))) {
    if (r.length === 0) break;
    r = r.flatMap((p) => dehors(p, direct(q)));
    if (r.length > MORCEAUX_MAX) return null;
  }
  return r;
}

function lire(m: Modele, l: Local, niveau: Niveau | null, dalle: number | null): Lecture {
  const refus = (motif: MotifHauteur, point: Vec3 | null = null, n: Noeud | null = null, sol = 0, pieces: Lecture["pieces"] = [], plaques: readonly Plaque[] = []): Lecture =>
    ({ resultat: { etat: "non-evaluee", motif, point, ...(n ? objetDe(n) : { nom: null, objet: null }) }, sol, pieces, plaques });
  const f = m.racine.faces[l.face];
  if (!f) return refus("contour");
  if (!niveau) return refus("niveau");
  if (niveau.solFini === undefined) return refus("sol-fini");
  if (l.fauxPlafond === undefined) return refus("faux-plafond");
  const reference = Object.values(m.annotations?.references ?? {})[0];
  if (reference) return { resultat: { etat: "non-evaluee", motif: "reference", point: null, nom: reference.nom, objet: null }, sol: 0, pieces: [], plaques: [] };
  const idDessus = etageVoisin(m, niveau.id, 1);
  const dessus = idDessus ? (m.annotations?.niveaux?.[idDessus] ?? null) : null;
  const pos = positionsFace(m.racine, f);
  const pieces = triangles(pos.exterieur, pos.trous, f.normale);
  if (!pieces) return refus("illisible");
  const sol = niveau.altitude + niveau.solFini;
  const surAppui = (z: number): boolean => z >= niveau.altitude - EPS_POSE && z <= sol + EPS_POSE;
  const boite = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  for (const p of pos.exterieur) {
    boite.x0 = Math.min(boite.x0, p.x);
    boite.x1 = Math.max(boite.x1, p.x);
    boite.y0 = Math.min(boite.y0, p.y);
    boite.y1 = Math.max(boite.y1, p.y);
  }
  const incomplet = conduitIncomplet(m, pieces, sol, dessus?.altitude ?? Infinity);
  if (incomplet) return refus("conduit-incomplet", incomplet.point, incomplet.noeud, sol, pieces);
  const toutes = facesDuProjet(m);
  const enceinte = toutes.find((x) => x.noeud.nue && x.id === l.face)?.noeud ?? null;
  const certaines: Plaque[] = [];
  const douteuses: Plaque[] = [];
  let dalleLue = false;
  for (const x of toutes) {
    if (x.max.z <= sol + EPS_POSE || x.max.x <= boite.x0 || x.min.x >= boite.x1 || x.max.y <= boite.y0 || x.min.y >= boite.y1) continue;
    const lignee = ancetres(x.noeud);
    if (lignee.some((n) => n.classe && HORS_MATIERE.has(n.classe))) continue;
    const pose = x.noeud !== enceinte && lignee.some((n) => surAppui(n.zMin));
    if (pose && lignee.some((n) => n.classe && POSES_AU_SOL.has(n.classe) && surAppui(n.zMin))) continue;
    const classe = lignee.find((n) => n.classe)?.classe ?? null;
    // Le dessus d'un objet fermé posé au sol n'est pas un obstacle : rien ne passe dessous.
    const dessusSeul = pose && !x.noeud.ouvert && x.normale.z > 0;
    if (dessusSeul && !(classe && SOLS.has(classe))) continue;
    const t = triangles(x.exterieur, x.trous, x.normale);
    if (!t) return refus("illisible", null, x.noeud, sol, pieces);
    const racine = lignee.at(-1)!;
    const estDalle = dessus !== null && racine.niveau === dessus.id && Math.abs(racine.zMax - dessus.altitude) <= EPS_DALLE;
    for (const tri of t) for (const p of pieces) {
      const forme = decouperPolygone(dedans(tri, p), (q) => q.z - sol - EPS_POSE);
      if (forme.length < 3 || mince(forme)) continue;
      if (dessusSeul) return refus("sol-dessine", plusBas(forme), x.noeud, sol, pieces);
      const plaque = { forme, face: x, fauxPlafond: estDalle ? l.fauxPlafond : 0 };
      if (estDalle) dalleLue = true;
      (pose && !classe ? douteuses : certaines).push(plaque);
    }
  }
  // Dalle attendue mais non rattachée au niveau du dessus : seule une couverture déclarée comme telle la remplace.
  if (dessus && dalle === null && !certaines.some((p) => ancetres(p.face.noeud).some((n) => n.classe && COUVERTURES.has(n.classe)))) return refus("dalle", null, null, sol, pieces, certaines);
  if (certaines.length === 0 && douteuses.length === 0) return refus("sans-couverture", null, null, sol, pieces);
  if (l.fauxPlafond > 0 && !dalleLue) return refus("faux-plafond-sans-dalle", null, null, sol, pieces, certaines);
  const bas = (liste: readonly Plaque[]) => liste.reduce<{ z: number; point: Vec3; plaque: Plaque } | null>((r, plaque) => {
    const q = plusBas(plaque.forme);
    const z = q.z - plaque.fauxPlafond;
    // À hauteur égale, la plus grande plaque : le point est plus facile à trouver.
    const mieux = !r || z < r.z - 1e-6 || (z < r.z + 1e-6 && Math.abs(aire(plaque.forme)) > Math.abs(aire(r.plaque.forme)));
    return mieux ? { z, point: { ...q, z }, plaque } : r;
  }, null);
  const certain = bas(certaines);
  const doute = bas(douteuses);
  if (doute && (!certain || doute.z < certain.z - 1e-6)) return refus("objet-non-classe", doute.point, doute.plaque.face.noeud, sol, pieces, certaines);
  const nues = reste(pieces, certaines.map((p) => p.forme));
  if (!nues) return refus("illisible", null, null, sol, pieces, certaines);
  const plusGrande = nues.reduce<readonly Vec3[] | null>((r, p) => (!r || Math.abs(aire(p)) > Math.abs(aire(r)) ? p : r), null);
  // Les restes plus minces qu'un millimètre (jeu contre une paroi) ne sont pas une partie découverte.
  if (plusGrande && nues.filter((p) => !mince(p)).reduce((s, p) => s + Math.abs(aire(p)), 0) > EPS_SURFACE) return refus("couverture-partielle", { ...centreDe(plusGrande), z: sol }, null, sol, pieces, certaines);
  const { point, plaque, z } = certain!;
  const suspendu = plaque.fauxPlafond > 0;
  return {
    resultat: { etat: "evaluee", hauteur: Math.round((z - sol) * 1e9) / 1e9, point, nature: suspendu ? "faux-plafond" : natureDe(plaque.face), ...objetDe(plaque.face.noeud) },
    sol, pieces, plaques: certaines,
  };
}

/** Hauteur libre la plus basse du local, son lieu et ce qui la limite ; sinon le motif qui empêche de la donner. */
export const hauteurLaPlusBasse = (m: Modele, l: Local, niveau: Niveau | null, dalle: number | null): HauteurLaPlusBasse => lire(m, l, niveau, dalle).resultat;

/** Surface du local (m²) où la hauteur libre est inférieure au seuil ; `null` si la hauteur n'est pas évaluée. */
export function surfaceSousHauteur(m: Modele, l: Local, niveau: Niveau | null, dalle: number | null, seuil: number): number | null {
  const x = lire(m, l, niveau, dalle);
  if (x.resultat.etat !== "evaluee" || !Number.isFinite(seuil)) return null;
  if (x.resultat.hauteur >= seuil) return 0;
  const basses = x.plaques.map((p) => decouperPolygone(p.forme, (q) => x.sol + seuil - (q.z - p.fauxPlafond))).filter((p) => p.length >= 3);
  // Une plaque horizontale exactement au seuil n'est pas sous le seuil.
  const nues = reste(x.pieces, basses.filter((p, i) => p.some((q) => q.z - (x.plaques[i]?.fauxPlafond ?? 0) < x.sol + seuil - 1e-9)));
  if (!nues) return null;
  const total = (l2: readonly (readonly Vec3[])[]) => l2.reduce((s, p) => s + Math.abs(aire(p)), 0);
  return Math.round((total(x.pieces) - total(nues)) * 1e6) / 1e6;
}
