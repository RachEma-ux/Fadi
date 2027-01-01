/**
 * Surface d'un objet du métré selon la définition de sa classe : la seule surface qui puisse porter un prix.
 *
 * - dalle et toiture plate : une face, le dessus (contour moins trémies), jamais le dessous ni les rives ;
 * - toiture en pente posée par la Planche : surface rampante ;
 * - porte, fenêtre et menuiserie générée : leur baie, largeur × hauteur ;
 * - objet plan (toutes ses faces dans un même plan) : cette surface.
 *
 * Toute autre classe n'a pas de surface définie : la ligne reste « non évaluée » avec son motif. La somme de toutes les
 * faces existe toujours (`GrandeursMetre.faces`), sous son nom, sans lien avec un prix.
 */
import { estRigide } from "./formats-3d.js";
import { appliquer, importeEnPartieDe, positionsFace, videsNonPercesDe, type Contexte, type Id, type Matrice4, type Modele, type Occurrence } from "./geometrie-libre.js";
import { baieDeMenuiserie, menuiserieDeOccurrence } from "./menuiseries-generees.js";
import { empreintesTopologiquesDe, estMatrice, longueursConservees } from "./qualification-baies-ifc.js";
import { surfaceRampante, toitureIntacte } from "./toitures.js";
import { aireFaceMonde } from "./metres.js";
import type { Vec3 } from "./vecteur.js";

/** Numéro de la règle : un chiffrage enregistré sans numéro, ou avec un autre, a été calculé sur une autre surface. */
export const REGLE_SURFACE = 2;

export type DefinitionSurface = "dessus" | "rampante" | "baie" | "plane";
export type MotifSurface = "definition-absente" | "geometrie-modifiee" | "vides-non-lus";
export type SurfaceDefinie =
  | { readonly surface: number; readonly definition: DefinitionSurface }
  | { readonly surface: null; readonly motif: MotifSurface };

/**
 * Attestation écrite par l'import (`occurrence.donnees.ifc.vides`) quand tous les vides déclarés pour l'objet ont été
 * percés. Sans elle, le dessus d'une dalle importée peut compter ses trémies : sa surface reste non évaluée.
 */
export const VIDES_IFC_LUS = "lus";
const TOLERANCE = 1e-6;
const absente: SurfaceDefinie = Object.freeze({ surface: null, motif: "definition-absente" });
const videsNonLus: SurfaceDefinie = Object.freeze({ surface: null, motif: "vides-non-lus" });
const modifiee: SurfaceDefinie = Object.freeze({ surface: null, motif: "geometrie-modifiee" });
const definie = (surface: number, definition: DefinitionSurface): SurfaceDefinie =>
  Number.isFinite(surface) && surface > 0 ? { surface: Math.round(surface * 1e9) / 1e9, definition } : absente;

const contour = (c: Contexte, f: Contexte["faces"][Id], W: Matrice4): readonly Vec3[] => {
  const p = positionsFace(c, f);
  return [...p.exterieur, ...p.trous.flat()].map((x) => appliquer(W, x));
};

/**
 * Dessus d'une plaque horizontale d'épaisseur constante. `null` si l'objet n'en est pas une : plus de deux niveaux,
 * dessus et dessous différents, ou face oblique.
 */
export function surfacePlaque(c: Contexte, W: Matrice4): number | null {
  const niveaux: { z: number; aire: number }[] = [];
  for (const f of Object.values(c.faces)) {
    const pts = contour(c, f, W);
    const zs = pts.map((p) => p.z);
    const bas = Math.min(...zs), haut = Math.max(...zs);
    if (haut - bas <= TOLERANCE) {
      const niveau = niveaux.find((n) => Math.abs(n.z - bas) <= TOLERANCE);
      const aire = aireFaceMonde(c, f, W);
      if (niveau) niveau.aire += aire;
      else if (niveaux.push({ z: bas, aire }) > 2) return null;
      continue;
    }
    // Une rive est verticale : sa projection en plan a une aire nulle.
    const enPlan = pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]!; return s + (p.x - pts[0]!.x) * (q.y - pts[0]!.y) - (q.x - pts[0]!.x) * (p.y - pts[0]!.y); }, 0);
    if (Math.abs(enPlan) / 2 > TOLERANCE * Math.max(1, aireFaceMonde(c, f, W))) return null;
  }
  const [a, b] = niveaux;
  return a && b && Math.abs(a.aire - b.aire) <= TOLERANCE * Math.max(1, a.aire) ? (a.z > b.z ? a : b).aire : null;
}

/** Aire des faces d'un contexte quand elles sont toutes dans un même plan ; sinon `null`. */
function surfacePlane(c: Contexte, W: Matrice4): number | null {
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
  return plan ? aire : null;
}

/** Seul contexte de l'objet qui porte des faces ; `null` s'il y en a plusieurs ou aucun (leurs faces pourraient se recouvrir). */
export interface SupportFaces { readonly contexte: Contexte; readonly monde: Matrice4 }

/** Lecteur des surfaces définies d'un modèle ; les empreintes des baies importées ne se calculent qu'une fois. */
export function lecteurSurfaces(m: Modele): (o: Occurrence, genre: string | undefined, support: SupportFaces | null, W: Matrice4) => SurfaceDefinie {
  let empreinte: ((definition: Id) => string | null) | undefined;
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
    const original = genreLu ? undefined : (originaux ??= lireOriginaux()).get(o.definition);
    const genre = genreLu ?? original?.genre;
    const id = original?.id ?? o.id;
    const plaque = (): SurfaceDefinie => {
      const s = support && surfacePlaque(support.contexte, support.monde);
      return s ? definie(s, "dessus") : modifiee;
    };
    if (genre === "dalle") return plaque();
    if (genre === "toiture") {
      const t = Object.values(m.annotations?.toitures ?? {}).find((x) => x.occurrence === id);
      if (!t || t.type === "plate") return plaque();
      const s = toitureIntacte(m, t) && estRigide(W) ? surfaceRampante(t) : null;
      return s === null ? modifiee : definie(s, "rampante");
    }
    if (genre === "menuiserie") {
      const g = menuiserieDeOccurrence(m, id);
      const b = g && baieDeMenuiserie(m, g)?.baie;
      return b && estRigide(W) ? definie(b.largeur * b.hauteur, "baie") : modifiee;
    }
    if (genre) return absente;
    // Objet reçu avec un vide non percé, ou lu en partie seulement : sa surface se tait, comme son volume.
    const recue = m.definitions[o.definition];
    const incomplet = videsNonPercesDe(o, recue) > 0 || importeEnPartieDe(recue);
    if (o.ifc) {
      const { classe, baie } = o.ifc;
      if (classe === "IfcSlab" || classe === "IfcRoof") return !incomplet && o.donnees?.["ifc"]?.["vides"] === VIDES_IFC_LUS ? plaque() : videsNonLus;
      if (classe !== "IfcDoor" && classe !== "IfcWindow") return absente;
      const { largeur, hauteur } = baie ?? {};
      if (!baie || baie.motif !== null || typeof largeur !== "number" || typeof hauteur !== "number" || !(largeur > 0) || !(hauteur > 0)) return absente;
      empreinte ??= empreintesTopologiquesDe(m);
      const { pose } = baie;
      return pose && estMatrice(pose.transformation) && longueursConservees(pose.transformation, W) && empreinte(o.definition) === pose.empreinte
        ? definie(largeur * hauteur, "baie") : modifiee;
    }
    if (incomplet) return videsNonLus;
    const s = support && surfacePlane(support.contexte, support.monde);
    return s ? definie(s, "plane") : absente;
  };
}
