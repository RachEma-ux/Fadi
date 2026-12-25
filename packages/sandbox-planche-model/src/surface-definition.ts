/**
 * Surface d'un objet du métré selon la définition de sa classe : la seule surface qui puisse porter un prix.
 *
 * - dalle et toiture plate : une face, le dessus (contour moins trémies), jamais le dessous ni les rives ;
 * - toiture en pente posée par la Planche : surface rampante ;
 * - porte, fenêtre et menuiserie générée : leur baie, largeur × hauteur ;
 * - objet plan (toutes ses faces dans un même plan) : cette surface ;
 * - mur : une face, au milieu de l'épaisseur, baies déduites (volume net ÷ épaisseur, soit la moyenne des deux grandes
 *   faces) ; une baie plus petite que le seuil saisi avec le classement n'est pas déduite (`surface-mur.ts`) ; deux murs
 *   qui se recouvrent gardent leur surface avec un avis jusqu'à `RECOUVREMENT_ADMIS`, et la perdent au-delà (`recouvrement-murs.ts`).
 *
 * Deux faces d'un même plan ne s'additionnent que si elles ne se recouvrent pas : un objet importé peut porter deux corps
 * qui se chevauchent, ou le même corps écrit deux fois.
 *
 * Toute autre classe n'a pas de surface définie : la ligne reste « non évaluée » avec son motif. La somme de toutes les
 * faces existe toujours (`GrandeursMetre.faces`), sous son nom, sans lien avec un prix.
 */
import { classementMetre } from "./metre-classe.js";
import { estRigide } from "./formats-3d.js";
import { appliquer, IDENTITE, positionsFace, videsNonPercesDe, type Contexte, type Id, type Matrice4, type Modele, type Occurrence } from "./geometrie-libre.js";
import { triangulerFaceControlee } from "./maillage.js";
import { baieDeMenuiserie, menuiserieDeOccurrence } from "./menuiseries-generees.js";
import { empreintesTopologiquesDe, estMatrice, longueursConservees } from "./qualification-baies-ifc.js";
import { estClasseMur, lecteurMurs, surfaceMur, type DetailMur } from "./surface-mur.js";
import { formeToitureConservee, surfaceRampante } from "./toitures.js";
import { aireFaceMonde } from "./metres.js";
import { cross, dot, len, normalize, sub, type Vec3 } from "./vecteur.js";

/** Numéro de la règle : un chiffrage enregistré sans numéro, ou avec un autre, a été calculé sur une autre surface. */
export const REGLE_SURFACE = 3;

export type DefinitionSurface = "dessus" | "rampante" | "baie" | "plane" | "mur";
export type MotifSurface = "definition-absente" | "geometrie-modifiee" | "vides-non-lus" | "corps-superposes" | "plaque-non-horizontale" | "mur-non-plan" | "mur-incline" | "murs-superposes" | "trace-absente" | "trace-contredite";
export type SurfaceDefinie =
  | { readonly surface: number; readonly definition: DefinitionSurface; readonly mur?: DetailMur }
  | { readonly surface: null; readonly motif: MotifSurface };

/**
 * Attestation écrite par l'import (`donnees.ifc.vides` de la définition) quand le corps et tous ses vides sont lus. Sans
 * elle (import antérieur, vide non percé), le dessus d'une dalle importée peut compter ses trémies : sa surface reste non évaluée.
 */
export const VIDES_IFC_LUS = "lus";
/** Classes IFC mesurées comme une plaque : leur dessus. */
export const CLASSES_PLAQUES_IFC: ReadonlySet<string> = new Set(["IfcSlab", "IfcRoof"]);
const TOLERANCE = 1e-6;
const absente: SurfaceDefinie = Object.freeze({ surface: null, motif: "definition-absente" });
const videsNonLus: SurfaceDefinie = Object.freeze({ surface: null, motif: "vides-non-lus" });
const modifiee: SurfaceDefinie = Object.freeze({ surface: null, motif: "geometrie-modifiee" });
const superposes: SurfaceDefinie = Object.freeze({ surface: null, motif: "corps-superposes" });
const nonHorizontale: SurfaceDefinie = Object.freeze({ surface: null, motif: "plaque-non-horizontale" });
const definie = (surface: number, definition: DefinitionSurface): SurfaceDefinie =>
  Number.isFinite(surface) && surface > 0 ? { surface: Math.round(surface * 1e9) / 1e9, definition } : absente;

const contour = (c: Contexte, f: Contexte["faces"][Id], W: Matrice4): readonly Vec3[] => {
  const p = positionsFace(c, f);
  return [...p.exterieur, ...p.trous.flat()].map((x) => appliquer(W, x));
};

type P2 = readonly [number, number];
type Triangle = readonly [P2, P2, P2];
/** Deux triangles d'un même plan sont séparés par l'un de leurs côtés, contact admis ; sinon ils se recouvrent. */
function separes(a: Triangle, b: Triangle): boolean {
  for (const [s, t] of [[a, b], [b, a]] as const) for (let i = 0; i < 3; i++) {
    const p = s[i]!, q = s[(i + 1) % 3]!, l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const ecart = (x: P2) => ((q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0])) / l;
    const cote = ecart(s[(i + 2) % 3]!) > 0 ? 1 : -1;
    if (t.every((x) => cote * ecart(x) <= TOLERANCE)) return true;
  }
  return false;
}
/**
 * Les faces d'un même plan ne se recouvrent pas, triangle contre triangle : leurs aires peuvent s'additionner. Une face
 * que l'on ne sait pas découper exactement ne prouve rien.
 */
export function facesDisjointes(c: Contexte, faces: readonly Contexte["faces"][Id][], W: Matrice4): boolean {
  if (faces.length < 2) return true;
  const monde: { readonly face: number; readonly t: readonly [Vec3, Vec3, Vec3]; readonly normale: Vec3; readonly aire: number }[] = [];
  for (const [face, f] of faces.entries()) {
    const { exterieur, trous } = positionsFace(c, f);
    const { triangles, exacte } = triangulerFaceControlee(exterieur, trous, f.normale);
    if (!exacte) return false;
    const pts = [...exterieur, ...trous.flat()].map((p) => appliquer(W, p));
    for (let i = 0; i < triangles.length; i += 3) {
      const t = [pts[triangles[i]!]!, pts[triangles[i + 1]!]!, pts[triangles[i + 2]!]!] as const;
      const normale = cross(sub(t[1], t[0]), sub(t[2], t[0])), aire = len(normale) / 2;
      // Un triangle sans aire ne recouvre rien.
      if (aire > TOLERANCE * TOLERANCE) monde.push({ face, t, normale, aire });
    }
  }
  const premier = monde[0];
  if (!premier) return true;
  const plus = monde.reduce((x, y) => (y.aire > x.aire ? y : x), premier);
  const u = normalize(sub(plus.t[1], plus.t[0])), w = normalize(cross(plus.normale, u)), o = plus.t[0];
  const tris = monde.map(({ face, t }) => {
    const p = t.map((x): P2 => [dot(sub(x, o), u), dot(sub(x, o), w)]) as unknown as Triangle;
    const [xs, ys] = [p.map((x) => x[0]), p.map((x) => x[1])];
    return { face, p, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }).sort((a, b) => a.x0 - b.x0);
  for (let i = 0; i < tris.length; i++) for (let j = i + 1; j < tris.length; j++) {
    const a = tris[i]!, b = tris[j]!;
    if (b.x0 > a.x1 - TOLERANCE) break;
    if (a.face === b.face || b.y0 > a.y1 - TOLERANCE || a.y0 > b.y1 - TOLERANCE) continue;
    if (!separes(a.p, b.p)) return false;
  }
  return true;
}

/**
 * Dessus d'une plaque horizontale d'épaisseur constante. `null` si l'objet n'en est pas une : plus de deux niveaux,
 * dessus et dessous différents, ou face oblique ; « corps-superposes » si des faces du dessus se recouvrent.
 */
export function surfacePlaque(c: Contexte, W: Matrice4): number | "corps-superposes" | null {
  const niveaux: { z: number; aire: number; faces: Contexte["faces"][Id][] }[] = [];
  for (const f of Object.values(c.faces)) {
    const pts = contour(c, f, W);
    const zs = pts.map((p) => p.z);
    const bas = Math.min(...zs), haut = Math.max(...zs);
    if (haut - bas <= TOLERANCE) {
      const niveau = niveaux.find((n) => Math.abs(n.z - bas) <= TOLERANCE);
      const aire = aireFaceMonde(c, f, W);
      if (niveau) { niveau.aire += aire; niveau.faces.push(f); }
      else if (niveaux.push({ z: bas, aire, faces: [f] }) > 2) return null;
      continue;
    }
    // Une rive est verticale : sa projection en plan a une aire nulle.
    const enPlan = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]!; return s + (p.x - pts[0]!.x) * (q.y - pts[0]!.y) - (q.x - pts[0]!.x) * (p.y - pts[0]!.y); }, 0);
    if (Math.abs(enPlan) / 2 > TOLERANCE * Math.max(1, aireFaceMonde(c, f, W))) return null;
  }
  const [a, b] = niveaux;
  if (!a || !b || Math.abs(a.aire - b.aire) > TOLERANCE * Math.max(1, a.aire)) return null;
  const dessus = a.z > b.z ? a : b;
  return facesDisjointes(c, dessus.faces, W) ? dessus.aire : "corps-superposes";
}

/** Aire des faces d'un contexte quand elles sont toutes dans un même plan ; sinon `null`. */
function surfacePlane(c: Contexte, W: Matrice4): number | "corps-superposes" | null {
  let plan: { o: Vec3; n: Vec3 } | null = null;
  let aire = 0;
  for (const f of Object.values(c.faces)) {
    const pts = contour(c, f, W);
    if (!plan) {
      const o = pts[0]!;
      let n = { x: 0, y: 0, z: 0 };
      const ext = positionsFace(c, f).exterieur.map((x) => appliquer(W, x));
      ext.forEach((p, i) => {
        const q = ext[(i + 1) % ext.length]!;
        const [ax, ay, az, bx, by, bz] = [p.x - o.x, p.y - o.y, p.z - o.z, q.x - o.x, q.y - o.y, q.z - o.z];
        n = { x: n.x + ay * bz - az * by, y: n.y + az * bx - ax * bz, z: n.z + ax * by - ay * bx };
      });
      const l = Math.hypot(n.x, n.y, n.z);
      if (!(l > 0)) return null;
      plan = { o, n: { x: n.x / l, y: n.y / l, z: n.z / l } };
    }
    const { o, n } = plan;
    if (pts.some((p) => Math.abs((p.x - o.x) * n.x + (p.y - o.y) * n.y + (p.z - o.z) * n.z) > TOLERANCE)) return null;
    aire += aireFaceMonde(c, f, W);
  }
  return !plan ? null : facesDisjointes(c, Object.values(c.faces), W) ? aire : "corps-superposes";
}

/** Seul contexte de l'objet qui porte des faces ; `null` s'il y en a plusieurs ou aucun (leurs faces pourraient se recouvrir). */
export interface SupportFaces { readonly contexte: Contexte; readonly monde: Matrice4 }

/** Lecteur des surfaces définies d'un modèle ; les empreintes des baies importées ne se calculent qu'une fois. */
export function lecteurSurfaces(m: Modele): (o: Occurrence, genre: string | undefined, support: SupportFaces | null, W: Matrice4) => SurfaceDefinie {
  let empreinte: ((definition: Id) => string | null) | undefined;
  const mesurerMur = lecteurMurs(m);
  const seuil = classementMetre(m).seuilBaies ?? null;
  // Une copie partage la définition de l'original sans son annotation : elle a la même surface que lui.
  let originaux: Map<Id, { readonly genre: string; readonly id: Id }> | undefined;
  const lireOriginaux = () => {
    const annotes = new Map<Id, string>();
    const a = m.annotations;
    for (const [genre, table] of [["dalle", a?.dalles], ["toiture", a?.toitures], ["menuiserie", a?.menuiseriesGenerees]] as const)
      for (const x of Object.values(table ?? {})) annotes.set(x.occurrence, genre);
    const r = new Map<Id, { readonly genre: string; readonly id: Id }>();
    if (annotes.size) for (const c of [m.racine, ...Object.values(m.definitions).map((d) => d.contenu)])
      for (const x of Object.values(c.occurrences)) { const genre = annotes.get(x.id); if (genre) r.set(x.definition, { genre, id: x.id }); }
    return r;
  };
  return (o, genreLu, support, W) => {
    if (genreLu === "mur" || (!genreLu && estClasseMur(o.ifc?.classe))) {
      const f = mesurerMur(o, W);
      if (typeof f === "string") return { surface: null, motif: f };
      const { surface, detail } = surfaceMur(f, seuil);
      const d = definie(surface, "mur");
      return d.surface === null ? d : { ...d, mur: detail };
    }
    const original = genreLu ? undefined : (originaux ??= lireOriginaux()).get(o.definition);
    const genre = genreLu ?? original?.genre;
    const id = original?.id ?? o.id;
    const plaque = (sinon: SurfaceDefinie): SurfaceDefinie => {
      const s = support && surfacePlaque(support.contexte, support.monde);
      return s === "corps-superposes" ? superposes : s ? definie(s, "dessus") : sinon;
    };
    if (genre === "dalle") return plaque(modifiee);
    if (genre === "toiture") {
      const t = Object.values(m.annotations?.toitures ?? {}).find((x) => x.occurrence === id);
      if (!t || t.type === "plate") return plaque(modifiee);
      const s = formeToitureConservee(m, t) && longueursConservees(IDENTITE, W) ? surfaceRampante(t) : null;
      return s === null ? modifiee : definie(s, "rampante");
    }
    if (genre === "menuiserie") {
      const g = menuiserieDeOccurrence(m, id);
      const b = g && baieDeMenuiserie(m, g)?.baie;
      return b && estRigide(W) ? definie(b.largeur * b.hauteur, "baie") : modifiee;
    }
    if (genre) return absente;
    if (o.ifc) {
      const { classe, baie } = o.ifc;
      if (classe && CLASSES_PLAQUES_IFC.has(classe)) {
        const d = m.definitions[o.definition];
        return d?.donnees?.["ifc"]?.["vides"] === VIDES_IFC_LUS && !videsNonPercesDe(o, d) ? plaque(nonHorizontale) : videsNonLus;
      }
      if (classe !== "IfcDoor" && classe !== "IfcWindow") return absente;
      const { largeur, hauteur } = baie ?? {};
      if (!baie || baie.motif !== null || typeof largeur !== "number" || typeof hauteur !== "number" || !(largeur > 0) || !(hauteur > 0)) return absente;
      empreinte ??= empreintesTopologiquesDe(m);
      const { pose } = baie;
      return pose && estMatrice(pose.transformation) && longueursConservees(pose.transformation, W) && empreinte(o.definition) === pose.empreinte
        ? definie(largeur * hauteur, "baie") : modifiee;
    }
    const s = support && surfacePlane(support.contexte, support.monde);
    return s === "corps-superposes" ? superposes : s ? definie(s, "plane") : absente;
  };
}
