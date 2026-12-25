/**
 * Hauteur libre la plus basse d'un local (cas 4, lot C3, étape 5a). Pur : ni React, ni DOM.
 *
 * La hauteur est lue sur **toute** la surface du local, du sol fini à la première face rencontrée : dalle, faux plafond
 * saisi, poutre, gaine, plafond dessiné, rampant. Ce qui est masqué dans la vue existe quand même et compte. Le mobilier,
 * les appareils sanitaires et ménagers, les garde-corps et les portes ne comptent pas, posés ou suspendus (classe IFC). Le
 * dessous d'un mur posé au sol, en bordure du local et pas plus profond que ce mur n'est épais, est un passage de porte ou
 * une baie : il ne compte pas non plus. L'épaisseur se lit sur ce que le mur pose au sol ; si elle ne tranche pas, la
 * hauteur n'est pas évaluée.
 *
 * Le dessous d'un obstacle fait foi. Exception, l'obstacle bas : son dessus est à `OBSTACLE_BAS` du sol au plus (réglage du
 * projet) ; on passe par-dessus, et la hauteur se lit de ce dessus à ce qui le surplombe.
 *
 * Le dessus et le dessous se prouvent par la géométrie, solide par solide (faces liées par leurs arêtes) : y a-t-il de la
 * matière sous la face ? Jamais par le sens des faces, qui peut être inversé, ni par les autres solides du même objet. Un
 * solide ouvert ne prouve rien : toutes ses faces comptent.
 *
 * Tout ce que le modèle ne permet pas de lire rend la hauteur « non évaluée », avec son motif et l'objet en cause.
 * Aucune hauteur minimale n'est fournie ici. Les conduits de fluides sont lus à leur section et à leur altitude saisies. Un appareil électrique n'est qu'un point sans volume : il n'est pas lu.
 *
 * Le calcul est gardé par dessin et par local : il n'est fait qu'à la demande, une fois.
 */
import type { Local, Niveau } from "./annotations.js";
import { facesFluides } from "./controle-fluides.js";
import { type ConduitFluide, rangsFluides } from "./fluides.js";
import { changerDonneesExtension, lireDonneesExtension } from "./donnees-extensions.js";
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
  | "couverture-partielle" | "objet-non-classe" | "objet-suspendu" | "escalier" | "sol-dessine" | "reference" | "illisible" | "mur" | "objet-haut" | "conduit-incomplet";

export type HauteurLaPlusBasse =
  /** `auSol` : lue au-dessus d'un obstacle bas, celui qui est nommé. */
  | { readonly etat: "evaluee"; readonly hauteur: number; readonly auSol: boolean; readonly point: Vec3; readonly nature: NatureObstacle; readonly nom: string | null; readonly objet: Id | null }
  | { readonly etat: "non-evaluee"; readonly motif: MotifHauteur; readonly point: Vec3 | null; readonly nom: string | null; readonly objet: Id | null };

/** Tolérance de pose au sol (m) : un objet qui repose à moins de 2 cm du sol est posé dessus. */
const EPS_POSE = 0.02;
/** Une face presque verticale n'a pas de sous-face (|n·z|). */
const EPS_VERTICAL = 1e-6;
/** Ce qui n'entre dans le local que d'un millimètre est un jeu de dessin contre une paroi, pas un obstacle. */
const EPS_JEU = 1e-3;
/** Pied d'un objet enfoncé dans le sol (m) : il y est encore posé. */
const EPS_ANCRAGE = 0.1;
const EPS_DALLE = 1e-3;
/** Distance (m) de son axe au local en deçà de laquelle un conduit de section inconnue empêche d'évaluer la hauteur. */
const MARGE_SECTION_INCONNUE = 0.5;
/** Deux arêtes à moins d'un dixième de micromètre sont confondues. */
const EPS_ARETE = 1e-7;

/** Dessus d'un obstacle bas (m au-dessus du sol fini) : choix de Fadi, à confirmer ; jamais une norme. */
export const OBSTACLE_BAS = 0.5;
export const OBSTACLE_BAS_MAX = 2;
const REGLAGE = "planche-c3-hauteurs";
const CLE = "obstacle-bas";
/** Réglage du projet ; `choisi` : saisi par une personne, sinon la valeur de départ de Fadi. */
export function obstacleBasDe(m: Modele): { readonly hauteur: number; readonly choisi: boolean } {
  const d = lireDonneesExtension(m, REGLAGE, { genre: "projet" });
  const v = d.ok ? (d.valeur[CLE] as { readonly hauteur?: unknown } | undefined)?.hauteur : undefined;
  return typeof v === "number" && v >= 0 && v <= OBSTACLE_BAS_MAX ? { hauteur: v, choisi: true } : { hauteur: OBSTACLE_BAS, choisi: false };
}
/** `null` rend la valeur de départ ; hors de 0 à `OBSTACLE_BAS_MAX`, rien n'est changé. */
export function reglerObstacleBas(m: Modele, hauteur: number | null): Modele | null {
  if (hauteur !== null && !(hauteur >= 0 && hauteur <= OBSTACLE_BAS_MAX)) return null;
  const r = changerDonneesExtension(m, REGLAGE, { genre: "projet" }, hauteur === null ? { cle: CLE } : { cle: CLE, valeur: { valeur: { hauteur } } });
  return r.ok ? r.valeur?.modele ?? m : null;
}

const HORS_MATIERE = new Set(["ifcspace", "ifcsite", "ifcopeningelement", "ifcannotation", "ifcgrid", "ifcvirtualelement"]);
/** Équipement et menuiserie : ils ne limitent pas la hauteur d'un local, posés ou suspendus. */
const EQUIPEMENTS = new Set(["ifcfurniture", "ifcfurnishingelement", "ifcsystemfurnitureelement", "ifcsanitaryterminal", "ifcelectricappliance", "ifcrailing", "ifcdoor"]);
const SOLS = new Set(["ifcslab", "ifccovering"]);
const MURS = new Set(["ifcwall", "ifccurtainwall"]);
/** Posés au sol, ils occupent leur place sur toute leur hauteur : rien ne se lit au-dessus d'eux. */
const DEBOUT = new Set([...MURS, "ifccolumn", "ifcwindow"]);
const ESCALIERS = new Set(["ifcstair", "ifcstairflight", "ifcramp", "ifcrampflight"]);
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
  /** Faces nues de la racine liées par leurs sommets. */
  readonly nue: boolean;
  /** Conduit de fluide : nommé, mais ce n'est pas un objet du dessin. */
  readonly conduit: boolean;
  zMin: number;
  zMax: number;
}
/** Faces d'un même objet liées par leurs arêtes. */
interface Solide {
  /** Arêtes libres : ce qui est dessus ou dessous ne se prouve pas. */
  readonly ouvert: boolean;
  /** Verticales exclues. */
  readonly faces: FaceMonde[];
  zMax: number;
}
interface FaceMonde {
  readonly id: Id;
  readonly noeud: Noeud;
  readonly solide: Solide;
  readonly exterieur: readonly Vec3[];
  readonly trous: readonly (readonly Vec3[])[];
  readonly normale: Vec3;
  readonly min: Vec3;
  readonly max: Vec3;
  /** Triangles convexes directs, en plan ; `null` : illisible. Calculés une fois. */
  triangles?: readonly Triangle[] | null;
  /** Matière sous la face, dans le même solide fermé, et l'altitude où elle s'arrête. Calculée une fois. */
  dessous?: { readonly pleine: boolean; readonly fond: number };
}
interface Triangle {
  readonly points: readonly Vec3[];
  readonly boite: Boite;
}
interface Boite { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number }

/** « IfcBuildingElementProxy » dit seulement que la nature de l'objet est inconnue. */
const classeNette = (c: string | undefined): string | null => {
  const n = c?.toLowerCase().replace(/(standardcase|elementedcase)$/, "") ?? null;
  return n === "ifcbuildingelementproxy" ? null : n;
};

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
    niveau: undefined, nue: false, conduit: true, zMin: Infinity, zMax: -Infinity,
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
    const saisie = s.forme === "gaine" ? s.largeur : s.diametre;
    // Section inconnue : un conduit qui longe le local de près y entre peut-être.
    const largeur = saisie ? Math.max(saisie / 1000, 2 * EPS_JEU) : 2 * MARGE_SECTION_INCONNUE;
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

/** Solides d'un objet : faces liées de proche en proche par une arête commune, et si le solide a une arête libre. */
function solidesDe(faces: readonly Face[]): readonly { readonly liees: readonly Face[]; readonly ouvert: boolean }[] {
  const chef = faces.map((_, i) => i);
  const tete = (i: number): number => {
    let x = i;
    while (chef[x] !== x) x = chef[x] = chef[chef[x]!]!;
    return x;
  };
  const aretes = new Map<string, { readonly face: number; n: number }>();
  faces.forEach((f, i) => {
    for (const b of [f.exterieur, ...f.trous]) b.forEach((s, j) => {
      const t = b[(j + 1) % b.length]!;
      const cle = s < t ? `${s}|${t}` : `${t}|${s}`;
      const a = aretes.get(cle);
      if (!a) return void aretes.set(cle, { face: i, n: 1 });
      a.n++;
      chef[tete(i)] = tete(a.face);
    });
  });
  const ouverts = new Set([...aretes.values()].filter((a) => a.n % 2 !== 0).map((a) => tete(a.face)));
  const r = new Map<number, Face[]>();
  faces.forEach((f, i) => { const t = tete(i); const e = r.get(t); if (e) e.push(f); else r.set(t, [f]); });
  return [...r].map(([t, liees]) => ({ liees, ouvert: ouverts.has(t) }));
}

interface Dessin {
  readonly faces: readonly FaceMonde[];
  /** Faces verticales d'un solide ouvert, vues en plan : leur épaisseur ne se prouve pas. */
  readonly minces: readonly { readonly noeud: Noeud; readonly a: Vec3; readonly b: Vec3; readonly zMin: number; readonly zMax: number }[];
  /** Objet imbriqué trop profond pour être lu. */
  readonly nonLu: Noeud | null;
}
const caches = new WeakMap<Modele, Dessin>();

/** Faces non verticales du projet, en coordonnées monde, objets masqués compris, variantes inactives et démolitions exclues. */
function facesDuProjet(m: Modele): Dessin {
  const connues = caches.get(m);
  if (connues) return connues;
  const r: FaceMonde[] = [];
  const minces: Dessin["minces"][number][] = [];
  let nonLu = null as Noeud | null;
  const cachees = entitesCachees(m);
  const annotees = classesAnnotees(m);
  const etendre = (n: Noeud | null, min: number, max: number): void => {
    for (let x = n; x; x = x.parent) {
      x.zMin = Math.min(x.zMin, min);
      x.zMax = Math.max(x.zMax, max);
    }
  };
  const lire = (c: Contexte, M: Matrice4, faces: readonly Face[], noeud: Noeud): void => {
    for (const { liees, ouvert } of solidesDe(faces)) {
      const solide: Solide = { ouvert, faces: [], zMax: -Infinity };
      for (const f of liees) {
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
        solide.zMax = Math.max(solide.zMax, max.z);
        const n = transformerNormale(M, f.normale);
        const l = Math.hypot(n.x, n.y, n.z);
        const normale = { x: n.x / l, y: n.y / l, z: n.z / l };
        if (Math.abs(normale.z) <= EPS_VERTICAL) {
          if (ouvert) {
            const long = [...exterieur].sort((p, q) => (q.y - p.y) * normale.x - (q.x - p.x) * normale.y);
            minces.push({ noeud, a: long[0]!, b: long.at(-1)!, zMin: min.z, zMax: max.z });
          }
          continue;
        }
        const face: FaceMonde = { id: f.id, noeud, solide, exterieur, trous, normale, min, max };
        solide.faces.push(face);
        r.push(face);
      }
    }
  };
  const noeudDe = (parent: Noeud | null, v: Partial<Noeud>): Noeud =>
    ({ parent, id: null, nom: null, classe: null, niveau: undefined, nue: false, conduit: false, ...v, zMin: Infinity, zMax: -Infinity });
  const parcourir = (c: Contexte, M: Matrice4, parent: Noeud | null, statut: StatutTravaux | undefined, profondeur: number): void => {
    if (profondeur > 32) return void (nonLu ??= Object.keys(c.occurrences).length ? parent : null);
    for (const o of Object.values(c.occurrences)) {
      const d = m.definitions[o.definition];
      if (!d || (!parent && cachees.has(o.id))) continue;
      const s = o.statut ?? statut;
      const T = composer(M, o.transformation);
      const faces = Object.values(d.contenu.faces);
      const classe = classeNette(o.ifc?.classe) ?? (parent ? null : annotees.get(o.id)) ?? classeNette(d.classeIfc?.classe);
      const n = noeudDe(parent, { id: o.id, nom: o.nom?.trim() || d.nom.trim() || null, classe, niveau: o.niveau });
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
  for (const faces of ensembles.values()) lire(m.racine, IDENTITE, faces, noeudDe(null, { nue: true }));
  parcourir(m.racine, IDENTITE, null, undefined, 0);
  const f = m.annotations?.fluides;
  if (f) {
    const noeuds = new Map(noeudsConduits(m).map((x) => [x.conduit.id, x.noeud] as const));
    // Un solide par tronçon droit : un conduit qui monte n'est obstacle bas que là où il est au sol.
    for (const troncon of facesFluides(f).troncons) {
      const noeud = noeuds.get(troncon.conduit)!;
      const solide: Solide = { ouvert: false, faces: [], zMax: -Infinity };
      for (const x of troncon.faces) {
        const c = (k: "x" | "y" | "z") => x.exterieur.map((q) => q[k]);
        const min = { x: Math.min(...c("x")), y: Math.min(...c("y")), z: Math.min(...c("z")) };
        const max = { x: Math.max(...c("x")), y: Math.max(...c("y")), z: Math.max(...c("z")) };
        etendre(noeud, min.z, max.z);
        solide.zMax = Math.max(solide.zMax, max.z);
        if (Math.abs(x.normale.z) <= EPS_VERTICAL) continue;
        const face: FaceMonde = { id: x.id, noeud, solide, exterieur: x.exterieur, trous: x.trous, normale: x.normale, min, max };
        solide.faces.push(face);
        r.push(face);
      }
    }
  }
  const lu = { faces: r, minces, nonLu };
  caches.set(m, lu);
  return lu;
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
const boiteDe = (p: readonly Vec3[]): Boite => ({ x0: Math.min(...p.map((q) => q.x)), x1: Math.max(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), y1: Math.max(...p.map((q) => q.y)) });
const seTouchent = (a: Boite, b: Boite, e = 0): boolean => a.x0 <= b.x1 + e && b.x0 <= a.x1 + e && a.y0 <= b.y1 + e && b.y0 <= a.y1 + e;
/** Point dans un contour, en plan (règle paire-impaire, demi-ouverte : un point sur une arête n'est compté qu'une fois). */
function dansContour(q: { readonly x: number; readonly y: number }, contour: readonly Vec3[]): boolean {
  let r = false;
  for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) {
    const a = contour[i]!;
    const b = contour[j]!;
    if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) r = !r;
  }
  return r;
}
const dansSurface = (q: { readonly x: number; readonly y: number }, exterieur: readonly Vec3[], trous: readonly (readonly Vec3[])[]): boolean =>
  dansContour(q, exterieur) && !trous.some((t) => dansContour(q, t));
/** Distance d'un point au bord du local, en plan. */
function distanceAuBord(q: Vec3, bords: readonly (readonly Vec3[])[]): number {
  let d = Infinity;
  for (const b of bords) for (let i = 0; i < b.length; i++) {
    const a = b[i]!;
    const c = b[(i + 1) % b.length]!;
    const ux = c.x - a.x;
    const uy = c.y - a.y;
    const t = Math.max(0, Math.min(1, ((q.x - a.x) * ux + (q.y - a.y) * uy) / (ux * ux + uy * uy || 1)));
    d = Math.min(d, Math.hypot(q.x - a.x - t * ux, q.y - a.y - t * uy));
  }
  return d;
}
/** Jusqu'où une forme entre dans le local : sommets, milieux des côtés et centre. */
const profondeur = (p: readonly Vec3[], bords: readonly (readonly Vec3[])[]): number =>
  Math.max(...[...p, ...p.map((a, i) => centreDe([a, p[(i + 1) % p.length]!])), centreDe(p)].map((q) => distanceAuBord(q, bords)));
/** Plus petite largeur en plan d'une face : l'épaisseur, pour le dessous d'un mur. */
function largeurDe(p: readonly Vec3[]): number {
  let l = Infinity;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    if (Math.hypot(b.x - a.x, b.y - a.y) < EPS_JEU) continue;
    const d = p.map(gauche(a, b));
    l = Math.min(l, Math.max(...d) - Math.min(...d));
  }
  return l;
}

/** Parties [t0, t1] de l'arête a → b que les formes convexes ne couvrent pas. `rang` : celui de la forme qui porte l'arête. */
function partiesNues(a: Vec3, b: Vec3, formes: readonly Triangle[], rang: number): (readonly [number, number])[] {
  const couvertes: [number, number][] = [];
  const boite = boiteDe([a, b]);
  for (const [j, f] of formes.entries()) {
    if (j === rang || !seTouchent(boite, f.boite, EPS_ARETE)) continue;
    let t0 = 0;
    let t1 = 1;
    for (let i = 0; i < f.points.length && t0 < t1; i++) {
      const p = f.points[i]!;
      const q = f.points[(i + 1) % f.points.length]!;
      const cote = gauche(p, q);
      const da = cote(a);
      const db = cote(b);
      if (Math.abs(da) <= EPS_ARETE && Math.abs(db) <= EPS_ARETE) {
        // Arêtes confondues : de même sens, une seule des deux formes garde l'arête ; de sens contraire, elle est intérieure.
        const memeSens = (q.x - p.x) * (b.x - a.x) + (q.y - p.y) * (b.y - a.y) > 0;
        if (memeSens && rang >= 0 && j > rang) t1 = t0;
      } else if (da <= 0 && db <= 0) t1 = t0;
      else if (da < 0) t0 = Math.max(t0, da / (da - db));
      else if (db < 0) t1 = Math.min(t1, da / (da - db));
    }
    if (t0 <= 0 && t1 >= 1) return [];
    if (t1 > t0) couvertes.push([t0, t1]);
  }
  couvertes.sort((x, y) => x[0] - y[0]);
  const nues: (readonly [number, number])[] = [];
  let t = 0;
  for (const [t0, t1] of couvertes) {
    if (t0 > t) nues.push([t, t0]);
    t = Math.max(t, t1);
  }
  if (t < 1) nues.push([t, 1]);
  return nues;
}
const surArete = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z });

/** Les plus grandes d'abord : elles couvrent presque toutes les arêtes des autres, qui sont alors écartées aussitôt. */
const parTaille = (formes: readonly Triangle[]): Triangle[] => formes.map((f) => [aire(f.points), f] as const).sort((a, b) => b[0] - a[0]).map(([, f]) => f);

/** Aire en plan de la réunion de formes convexes directes : intégrale le long de son seul bord, sans découper la surface. */
function aireReunie(formes: readonly Triangle[]): number {
  const o = formes[0]?.points[0];
  if (!o) return 0;
  let s = 0;
  formes.forEach((f, rang) => f.points.forEach((a, i) => {
    const b = f.points[(i + 1) % f.points.length]!;
    for (const [t0, t1] of partiesNues(a, b, formes, rang)) s += ((a.x - o.x) * (b.y - o.y) - (b.x - o.x) * (a.y - o.y)) * (t1 - t0);
  }));
  return s / 2;
}

/**
 * Un point du local que rien ne couvre, à plus d'un millimètre de toute forme ; `null` si tout est couvert. Une partie
 * découverte est bordée par une arête nue d'une forme, ou par le bord du local : il suffit de regarder juste à côté.
 */
function pointDecouvert(exterieur: readonly Vec3[], trous: readonly (readonly Vec3[])[], formes: readonly Triangle[]): Vec3 | null {
  const libre = (q: Vec3): boolean => {
    if (!dansSurface(q, exterieur, trous)) return false;
    const b = boiteDe([q]);
    return !formes.some((f) => seTouchent(b, f.boite) && f.points.every((p, i) => gauche(p, f.points[(i + 1) % f.points.length]!)(q) >= -EPS_ARETE));
  };
  let meilleur: { readonly point: Vec3; readonly pas: number } | null = null;
  const regarder = (a: Vec3, b: Vec3, rang: number): void => {
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l < EPS_ARETE) return;
    for (const [t0, t1] of partiesNues(a, b, formes, rang)) for (const t of [0.5, 0.05, 0.95]) for (const sens of [1, -1]) {
      const q = surArete(a, b, t0 + (t1 - t0) * t);
      const a1 = (pas: number): Vec3 => ({ x: q.x + (sens * pas * (b.y - a.y)) / l, y: q.y - (sens * pas * (b.x - a.x)) / l, z: q.z });
      if (!libre(a1(EPS_JEU))) continue;
      // Le point montré est pris le plus loin possible du bord de la partie découverte.
      let pas = EPS_JEU;
      while (pas < 0.5 && libre(a1(pas * 2))) pas *= 2;
      if (!meilleur || pas > meilleur.pas) meilleur = { point: a1(pas), pas };
    }
  };
  for (const c of [exterieur, ...trous]) c.forEach((a, i) => regarder(a, c[(i + 1) % c.length]!, -1));
  formes.forEach((f, rang) => f.points.forEach((a, i) => regarder(a, f.points[(i + 1) % f.points.length]!, rang)));
  return (meilleur as { readonly point: Vec3 } | null)?.point ?? null;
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

function trianglesDe(x: FaceMonde): readonly Triangle[] | null {
  if (x.triangles === undefined) x.triangles = triangles(x.exterieur, x.trous, x.normale)?.map((points) => ({ points, boite: boiteDe(points) })) ?? null;
  return x.triangles;
}
/** Altitude du plan de la face à l'aplomb d'un point. */
function altitudeEn(x: FaceMonde, q: Vec3): number {
  const o = x.exterieur[0]!;
  return o.z - (x.normale.x * (q.x - o.x) + x.normale.y * (q.y - o.y)) / x.normale.z;
}

/** Morceaux convexes les plus larges d'un pavage de triangles, réunis de proche en proche par leurs côtés communs. */
function morceauxConvexes(formes: readonly Triangle[]): (readonly Vec3[])[] {
  const pres = (a: Vec3, b: Vec3): boolean => Math.hypot(a.x - b.x, a.y - b.y) < 1e-5;
  const reunir = (a: readonly Vec3[], b: readonly Vec3[]): readonly Vec3[] | null => {
    for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
      if (!pres(a[i]!, b[(j + 1) % b.length]!) || !pres(a[(i + 1) % a.length]!, b[j]!)) continue;
      const r = [...a.slice(i + 1), ...a.slice(0, i + 1), ...b.slice(2).map((_, k) => b[(j + 2 + k) % b.length]!)];
      const convexe = r.every((p, k) => { const cote = gauche(p, r[(k + 1) % r.length]!); return r.every((q) => cote(q) >= -1e-5); });
      return convexe ? r : null;
    }
    return null;
  };
  const r = formes.map((f) => f.points);
  for (let i = 0; i < r.length; i++) for (let j = 0; j < r.length; j++) {
    if (j === i) continue;
    const u = reunir(r[i]!, r[j]!);
    if (!u) continue;
    r[i] = u;
    r.splice(j, 1);
    if (j < i) i--;
    j = -1;
  }
  return r;
}
/** Plus petite et plus grande épaisseur de ce qui est dessiné par ces faces, en plan. */
function epaisseursDe(faces: readonly FaceMonde[]): { readonly min: number; readonly max: number } {
  const l = morceauxConvexes(faces.flatMap((x) => trianglesDe(x) ?? [])).map(largeurDe);
  return l.length === 0 ? { min: 0, max: Infinity } : { min: Math.min(...l), max: Math.max(...l) };
}

/** Y a-t-il de la matière du même solide fermé juste sous la face ? Compté sur une verticale : le sens des faces n'intervient pas. */
function dessousDe(x: FaceMonde): { readonly pleine: boolean; readonly fond: number } {
  if (x.dessous) return x.dessous;
  let r = { pleine: false, fond: -Infinity };
  const plusGrand = trianglesDe(x)?.reduce<Triangle | null>((a, b) => (!a || aire(b.points) > aire(a.points) ? b : a), null);
  if (plusGrand && !x.solide.ouvert) {
    const q = centreDe(plusGrand.points);
    let sous = 0;
    let fond = -Infinity;
    for (const y of x.solide.faces) {
      if (y === x || q.x < y.min.x || q.x > y.max.x || q.y < y.min.y || q.y > y.max.y || y.min.z >= q.z || !dansSurface(q, y.exterieur, y.trous)) continue;
      const z = altitudeEn(y, q);
      if (z >= q.z - 1e-9) continue;
      sous++;
      fond = Math.max(fond, z);
    }
    r = { pleine: sous % 2 === 1, fond };
  }
  x.dessous = r;
  return r;
}

interface Plaque extends Triangle {
  readonly face: FaceMonde;
  readonly fauxPlafond: number;
  /** Hauteur lue au-dessus d'un obstacle bas : `points` porte sol + hauteur, pas une altitude du dessin. */
  readonly auSol?: true;
}
/** Ce que le dessin ne permet pas de trancher : jamais une hauteur, un motif de ne pas la donner. */
interface Douteuse extends Plaque {
  readonly motif: MotifHauteur;
}
interface Lecture {
  readonly resultat: HauteurLaPlusBasse;
  readonly sol: number;
  readonly plaques: readonly Plaque[];
  readonly douteuses: readonly Plaque[];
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
const motifDoute = (n: Noeud): MotifHauteur => {
  const classe = ancetres(n).find((x) => x.classe)?.classe;
  return !classe ? "objet-non-classe" : MURS.has(classe) ? "mur" : "escalier";
};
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

function lire(m: Modele, l: Local, niveau: Niveau | null, dalle: number | null): Lecture {
  const refus = (motif: MotifHauteur, point: Vec3 | null = null, n: Noeud | null = null): Lecture =>
    ({ resultat: { etat: "non-evaluee", motif, point, ...(n ? objetDe(n) : { nom: null, objet: null }) }, sol: 0, plaques: [], douteuses: [] });
  const f = m.racine.faces[l.face];
  if (!f) return refus("contour");
  if (!niveau) return refus("niveau");
  if (niveau.solFini === undefined) return refus("sol-fini");
  if (l.fauxPlafond === undefined) return refus("faux-plafond");
  const reference = Object.values(m.annotations?.references ?? {})[0];
  if (reference) return { resultat: { etat: "non-evaluee", motif: "reference", point: null, nom: reference.nom, objet: null }, sol: 0, plaques: [], douteuses: [] };
  const idDessus = etageVoisin(m, niveau.id, 1);
  const dessus = idDessus ? (m.annotations?.niveaux?.[idDessus] ?? null) : null;
  const pos = positionsFace(m.racine, f);
  const bords = [pos.exterieur, ...pos.trous];
  const pieces = triangles(pos.exterieur, pos.trous, f.normale)?.map((points) => ({ points, boite: boiteDe(points) }));
  if (!pieces) return refus("contour");
  const sol = niveau.altitude + niveau.solFini;
  const surAppui = (z: number): boolean => z >= niveau.altitude - EPS_ANCRAGE && z <= sol + EPS_POSE;
  const boite = boiteDe(pos.exterieur);
  const incomplet = conduitIncomplet(m, pieces.map((p) => p.points), sol, dessus?.altitude ?? Infinity);
  if (incomplet) return refus("conduit-incomplet", incomplet.point, incomplet.noeud);
  const bas0 = sol + obstacleBasDe(m).hauteur;
  const { faces: toutes, nonLu } = facesDuProjet(m);
  if (nonLu) return refus("illisible", null, nonLu);
  const enceinte = toutes.find((x) => x.noeud.nue && x.id === l.face)?.noeud ?? null;
  /** Ce qui couvre le local, linteaux de bordure compris. */
  const couvrantes: Triangle[] = [];
  let certaines: Plaque[] = [];
  const douteuses: Douteuse[] = [];
  const douter = (liste: readonly Plaque[], motif: MotifHauteur): number => douteuses.push(...liste.map((p) => ({ ...p, motif })));
  const sansClasse: Plaque[] = [];
  /** Dessus des obstacles bas, et ce qui est posé au sol sans que le dessin dise si l'on passe dessus. */
  const dessusBas: Plaque[] = [];
  const dessusDouteux: Douteuse[] = [];
  let dalleLue = false;
  /** Ce que le mur pose au sol, dont l'épaisseur se lit : au contact de la face d'abord, sinon partout. */
  const pieds = new Map<Noeud, readonly FaceMonde[]>();
  const piedsDe = (mur: Noeud): readonly FaceMonde[] => {
    let r = pieds.get(mur);
    if (!r) pieds.set(mur, (r = toutes.filter((y) => y.max.z <= sol + EPS_POSE && ancetres(y.noeud).includes(mur) && !dessousDe(y).pleine)));
    return r;
  };
  /** Dessous d'un mur posé au sol, tout entier dans l'épaisseur de ce mur en bordure du local : passage de porte ou baie. */
  const passage = (x: FaceMonde, lignee: readonly Noeud[], classe: string | null, entree: number): "oui" | "non" | "doute" => {
    if (classe === "ifcwindow") return entree <= epaisseursDe(x.solide.faces.filter((y) => Math.abs(y.min.z - x.min.z) <= EPS_JEU)).max + EPS_JEU ? "oui" : "non";
    if (!classe || !MURS.has(classe) || !lignee.some((n) => n.zMin <= sol + EPS_POSE)) return "non";
    const tous = piedsDe(lignee.find((n) => n.classe === classe || (n.classe && MURS.has(n.classe)))!);
    const contre = tous.filter((y) => y.min.x <= x.max.x + EPS_ANCRAGE && y.max.x >= x.min.x - EPS_ANCRAGE && y.min.y <= x.max.y + EPS_ANCRAGE && y.max.y >= x.min.y - EPS_ANCRAGE);
    const e = epaisseursDe(contre.length ? contre : tous);
    return entree <= e.min + EPS_JEU ? "oui" : entree <= e.max + EPS_JEU ? "doute" : "non";
  };
  for (const x of toutes) {
    if (x.max.z <= sol + EPS_POSE || x.max.x <= boite.x0 || x.min.x >= boite.x1 || x.max.y <= boite.y0 || x.min.y >= boite.y1) continue;
    const lignee = ancetres(x.noeud);
    const classe = lignee.find((n) => n.classe)?.classe ?? null;
    if (classe && (HORS_MATIERE.has(classe) || EQUIPEMENTS.has(classe))) continue;
    const racine = lignee.at(-1)!;
    const estDalle = dessus !== null && racine.niveau === dessus.id && Math.abs(racine.zMax - dessus.altitude) <= EPS_DALLE;
    const tris = trianglesDe(x);
    if (!tris) return refus("illisible", null, x.noeud);
    const plaques: Plaque[] = [];
    for (const tri of tris) for (const p of pieces) {
      if (!seTouchent(tri.boite, p.boite)) continue;
      const points = decouperPolygone(dedans(tri.points, p.points), (q) => q.z - sol - EPS_POSE);
      if (points.length < 3 || Math.abs(aire(points)) < 1e-12) continue;
      plaques.push({ points: direct(points), boite: boiteDe(points), face: x, fauxPlafond: estDalle ? l.fauxPlafond : 0 });
    }
    if (plaques.length === 0) continue;
    const entree = Math.max(...plaques.map((p) => profondeur(p.points, bords)));
    const raison = motifDoute(x.noeud);
    // Dessus d'un objet : on ne passe pas dedans. Un sol plus haut que le sol fini saisi se dit.
    const bas1 = x.solide.zMax <= bas0 + 1e-9;
    if (x.noeud !== enceinte && dessousDe(x).pleine) {
      const auSol = dessousDe(x).fond <= sol + EPS_POSE;
      if (entree > EPS_JEU && classe && SOLS.has(classe) && auSol) return refus("sol-dessine", plusBas(plaques[0]!.points), x.noeud);
      if (!bas1) {
        // Plein depuis le sol et trop haut pour un obstacle bas : estrade, coffre, socle ? Seul un mur ou un poteau est sûr.
        if (entree > EPS_JEU && auSol && !(classe && DEBOUT.has(classe))) dessusDouteux.push(...plaques.map((p) => ({ ...p, motif: classe && !ESCALIERS.has(classe) ? "objet-haut" as const : raison })));
        continue;
      }
    }
    const baie = entree <= EPS_JEU ? "oui" : passage(x, lignee, classe, entree);
    if (x.noeud !== enceinte && bas1) {
      if (baie === "oui") continue;
      if (baie === "non" && (classe && !ESCALIERS.has(classe) || x.noeud.nue)) dessusBas.push(...plaques);
      else dessusDouteux.push(...plaques.map((p) => ({ ...p, motif: raison })));
      continue;
    }
    couvrantes.push(...plaques);
    if (estDalle) dalleLue = true;
    if (baie === "oui") continue;
    const pose = x.noeud !== enceinte && lignee.some((n) => surAppui(n.zMin));
    // Une face nue liée au sol du local et presque au sol n'est pas son plafond : marche, socle ?
    if (baie === "doute" || pose && (!classe || ESCALIERS.has(classe)) || x.noeud === enceinte && x.max.z <= bas0 + 1e-9) douter(plaques, raison);
    else (!classe && !estDalle && !x.noeud.nue ? sansClasse : certaines).push(...plaques);
  }
  // Un objet sans classe est le seul plafond du local, ou bien il pend sous un autre : lampe, tableau, poutre ? Le dessin ne le dit pas.
  if (certaines.length === 0) certaines = sansClasse;
  else douter(sansClasse, "objet-suspendu");
  // Dalle attendue mais non rattachée au niveau du dessus : seule une couverture déclarée comme telle la remplace.
  if (dessus && dalle === null && !certaines.some((p) => ancetres(p.face.noeud).some((n) => n.classe && COUVERTURES.has(n.classe)))) return refus("dalle");
  if (couvrantes.length === 0) return refus("sans-couverture");
  if (l.fauxPlafond > 0 && !dalleLue) return refus("faux-plafond-sans-dalle");
  // Hauteur entre ce qui est au sol et tout ce qui le surplombe, morceau par morceau. L'un des deux douteux : l'entre-deux l'est.
  const entreDeux = (d: Plaque, c: Plaque): { readonly points: readonly Vec3[]; readonly boite: Boite } | null => {
    if (!seTouchent(d.boite, c.boite)) return null;
    const commun = dedans(d.points, c.points);
    if (commun.length < 3 || Math.abs(aire(commun)) < 1e-12) return null;
    const ecarts = commun.map((q) => ({ x: q.x, y: q.y, z: sol + altitudeEn(c.face, q) - c.fauxPlafond - altitudeEn(d.face, q) }));
    // Là où les deux se touchent, on ne passe pas.
    const points = decouperPolygone(ecarts, (q) => q.z - sol - EPS_JEU);
    return points.length < 3 || Math.abs(aire(points)) < 1e-12 ? null : { points, boite: boiteDe(points) };
  };
  const dessousSurs = certaines;
  const dessousDouteux = [...douteuses];
  const auDessus: Plaque[] = [];
  for (const d of dessusBas) {
    for (const c of dessousSurs) { const e = entreDeux(d, c); if (e) auDessus.push({ ...e, face: d.face, fauxPlafond: 0, auSol: true }); }
    // L'objet nommé est celui dont on doute.
    for (const c of dessousDouteux) { const e = entreDeux(d, c); if (e) douteuses.push({ ...e, face: c.face, fauxPlafond: 0, auSol: true, motif: c.motif }); }
  }
  for (const d of dessusDouteux) for (const c of [...dessousSurs, ...dessousDouteux]) { const e = entreDeux(d, c); if (e) douteuses.push({ ...e, face: d.face, fauxPlafond: 0, auSol: true, motif: d.motif }); }
  certaines = [...certaines, ...auDessus];
  const bas = <P extends Plaque>(liste: readonly P[]) => liste.reduce<{ z: number; point: Vec3; plaque: P } | null>((r, plaque) => {
    const q = plusBas(plaque.points);
    const z = q.z - plaque.fauxPlafond;
    // À hauteur égale, la plus grande plaque : le point est plus facile à trouver.
    const mieux = !r || z < r.z - 1e-6 || (z < r.z + 1e-6 && aire(plaque.points) > aire(r.plaque.points));
    return mieux ? { z, point: { ...q, z: plaque.auSol ? altitudeEn(plaque.face, q) : z }, plaque } : r;
  }, null);
  const certain = bas(certaines);
  const doute = bas(douteuses);
  if (doute && (!certain || doute.z < certain.z - 1e-6)) return refus(doute.plaque.motif, doute.point, doute.plaque.face.noeud);
  const decouvert = pointDecouvert(pos.exterieur, pos.trous, parTaille(couvrantes));
  if (decouvert) return refus("couverture-partielle", { ...decouvert, z: sol });
  if (!certain) return refus("sans-couverture");
  const { point, plaque, z } = certain;
  return {
    resultat: { etat: "evaluee", hauteur: Math.round((z - sol) * 1e9) / 1e9, auSol: plaque.auSol === true, point, nature: plaque.fauxPlafond > 0 ? "faux-plafond" : natureDe(plaque.face), ...objetDe(plaque.face.noeud) },
    sol, plaques: certaines, douteuses,
  };
}

/** Lectures gardées : un dessin ne change jamais sur place, un local non plus. */
const lectures = new WeakMap<Modele, WeakMap<Local, Lecture>>();
function lecture(m: Modele, l: Local, niveau: Niveau | null, dalle: number | null): Lecture {
  let duDessin = lectures.get(m);
  if (!duDessin) lectures.set(m, (duDessin = new WeakMap()));
  let r = duDessin.get(l);
  if (!r) duDessin.set(l, (r = lire(m, l, niveau, dalle)));
  return r;
}
/** La hauteur de ce local est-elle déjà calculée pour ce dessin ? */
export const hauteurDejaLue = (m: Modele, l: Local): boolean => lectures.get(m)?.has(l) ?? false;

/** Ce qui occupe le sol d'un local, en plan. */
export interface EmpriseAuSol {
  /** Polygone convexe direct, à l'altitude du sol. */
  readonly points: readonly Vec3[];
  readonly nom: string | null;
  /** Occurrence de la racine qui le porte ; `null` : conduit ou faces nues. */
  readonly objet: Id | null;
  /** Sans classe, posé au sol : objet, estrade, coffre ? Le dessin ne le dit pas. */
  readonly sansClasse: boolean;
}
export interface SolDuLocal {
  readonly sol: number;
  readonly exterieur: readonly Vec3[];
  readonly trous: readonly (readonly Vec3[])[];
  readonly emprises: readonly EmpriseAuSol[];
}

/**
 * Emprises posées au sol d'un local. Un mur, un poteau ou une fenêtre compte pour ce qu'il pose au sol : sous un linteau, on
 * passe. Tout autre objet posé compte pour sa projection entière. Portes, sols et objets suspendus ne comptent pas.
 */
export function empreinteAuSol(m: Modele, l: Local, niveau: Niveau | null): SolDuLocal | { readonly motif: "contour" | "reference" | "illisible" | "face-seule"; readonly nom: string | null } {
  const f = m.racine.faces[l.face];
  if (!f || Math.abs(f.normale.z) < 1 - 1e-6) return { motif: "contour", nom: null };
  const pos = positionsFace(m.racine, f);
  const pieces = triangles(pos.exterieur, pos.trous, f.normale);
  if (!pieces) return { motif: "contour", nom: null };
  const reference = Object.values(m.annotations?.references ?? {})[0];
  if (reference) return { motif: "reference", nom: reference.nom };
  const { faces, minces, nonLu } = facesDuProjet(m);
  if (nonLu) return { motif: "illisible", nom: objetDe(nonLu).nom };
  const sol = niveau?.solFini === undefined ? pos.exterieur[0]!.z : niveau.altitude + niveau.solFini;
  const boite = boiteDe(pos.exterieur);
  const bords = [pos.exterieur, ...pos.trous];
  const enceinte = faces.find((x) => x.noeud.nue && x.id === l.face)?.noeud ?? null;
  const entre = (points: readonly Vec3[]) => pieces.some((p) => {
    const commun = dedans(points, p);
    return commun.length >= 3 && Math.abs(aire(commun)) > 1e-12 && profondeur(commun, bords) > EPS_JEU;
  });
  const compte = (classe: string | null) => !classe || !(HORS_MATIERE.has(classe) || SOLS.has(classe) || classe === "ifcdoor");
  for (const { noeud, a, b, zMin, zMax } of minces) {
    if (zMin > sol + EPS_POSE || zMax <= sol + EPS_POSE || !compte(ancetres(noeud).find((n) => n.classe)?.classe ?? null)) continue;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l < 1e-9) continue;
    const [nx, ny] = [(-(b.y - a.y) / l) * EPS_JEU, ((b.x - a.x) / l) * EPS_JEU];
    if (entre(direct([{ x: a.x + nx, y: a.y + ny, z: sol }, { x: b.x + nx, y: b.y + ny, z: sol }, { x: b.x - nx, y: b.y - ny, z: sol }, { x: a.x - nx, y: a.y - ny, z: sol }])))
      return { motif: "face-seule", nom: objetDe(noeud).nom };
  }
  const emprises: EmpriseAuSol[] = [];
  for (const x of faces) {
    if (x.noeud === enceinte || !seTouchent(boite, { x0: x.min.x, x1: x.max.x, y0: x.min.y, y1: x.max.y })) continue;
    const lignee = ancetres(x.noeud);
    const porteur = lignee.find((n) => n.classe) ?? null;
    const classe = porteur?.classe ?? null;
    if (!compte(classe)) continue;
    if (!(porteur ? [porteur] : lignee).some((n) => n.zMin <= sol + EPS_POSE && n.zMax > sol + EPS_POSE)) continue;
    if (classe && DEBOUT.has(classe) ? x.max.z > sol + EPS_POSE || dessousDe(x).pleine : x.solide.zMax <= sol + EPS_POSE) continue;
    const tris = trianglesDe(x);
    if (!tris) return { motif: "illisible", nom: objetDe(x.noeud).nom };
    for (const t of tris) {
      if (!entre(t.points)) continue;
      emprises.push({ points: t.points.map((p) => ({ x: p.x, y: p.y, z: sol })), ...objetDe(x.noeud), sansClasse: !classe });
    }
  }
  return { sol, exterieur: pos.exterieur, trous: pos.trous, emprises };
}

/** Hauteur libre la plus basse du local, son lieu et ce qui la limite ; sinon le motif qui empêche de la donner. */
export const hauteurLaPlusBasse = (m: Modele, l: Local, niveau: Niveau | null, dalle: number | null): HauteurLaPlusBasse => lecture(m, l, niveau, dalle).resultat;

/** Surface du local (m²) où la hauteur libre est inférieure au seuil ; `null` si la hauteur ou cette surface ne l'est pas. */
export function surfaceSousHauteur(m: Modele, l: Local, niveau: Niveau | null, dalle: number | null, seuil: number): number | null {
  const x = lecture(m, l, niveau, dalle);
  if (x.resultat.etat !== "evaluee" || !Number.isFinite(seuil)) return null;
  if (x.resultat.hauteur >= seuil) return 0;
  // Un objet dont on doute passe sous le seuil : la surface serait incomplète.
  if (x.douteuses.some((p) => p.points.some((q) => q.z - p.fauxPlafond < x.sol + seuil - 1e-9))) return null;
  const basses = x.plaques.flatMap((p) => {
    const sous = (q: Vec3): number => x.sol + seuil - (q.z - p.fauxPlafond);
    // Une plaque horizontale exactement au seuil n'est pas sous le seuil.
    if (!p.points.some((q) => sous(q) > 1e-9)) return [];
    const points = decouperPolygone(p.points, sous);
    return points.length >= 3 ? [{ points, boite: boiteDe(points) }] : [];
  });
  return Math.round(aireReunie(parTaille(basses)) * 1e6) / 1e6;
}
