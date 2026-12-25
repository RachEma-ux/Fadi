import { contourOuverture, geometrieMur, placerOuverture } from "../architecture/geometrie.js";
import { geometrieEchelle } from "../architecture/echelle.js";
import { cotesStructurelles, empriseStructurelle } from "../architecture/structure.js";
import type { StudioWall } from "../architecture/types.js";
import { studioMaillageComposant, studioMaillageOccurrence, type StudioMaillageComposant } from "../batiment/composants.js";
import { studioPointsInsertion } from "../blocs/blocs.js";
import type { StudioDocument } from "../composition/types.js";
import { studioShapeBoundPoints } from "../courbes.js";
import type { StudioPoint3 } from "../exporteurs/maillage.js";
import { studioPointBezier, studioPointsGraphisme, type StudioGraphisme } from "../graphismes/graphismes.js";
import { studioCotesExtrusion, type StudioPoint } from "../noyau/types.js";
import { studioTextBox } from "../objets/texte.js";
import { studioBoiteEnglobante } from "../objets-3d/exacts.js";
import { studioMaillageSubdivision } from "../objets-3d/subdivisions.js";
import { studioMaillageSurface, studioNombreTrianglesSurface } from "../objets-3d/surfaces-libres.js";

/**
 * Consultation spatiale d'un document Studio pour un agent (A15.2, extension 12 du concept V3 : « Agent spatial IA et
 * MCP ») : emprise de chaque objet, en mètres, calculée sur le document d'une révision enregistrée. Lecture seule.
 * Rien n'est inventé : chaque famille réutilise la fonction géométrique déjà livrée et testée qui l'interprète
 * (formes, textes, insertions, murs, ouvertures, échelles, éléments structurels, solides, surfaces, subdivisions,
 * graphismes, occurrences de composants) ; une famille sans géométrie propre (cote de face, objet importé sans
 * empreinte, implantation indicative) répond « non_evalue » avec son motif. L'emprise d'une surface libre est celle de son maillage d'affichage :
 * elle porte `approchee: true`. Plan (x, y) commun aux repères `local-2d` et `local-3d`,
 * comme le cadrage de la planche 2D ; z (repère `local-3d`) seulement pour les familles qui portent des cotes.
 * Pur : ni réseau, ni base, ni horloge.
 */

export const STUDIO_MAX_OBJETS_EMPRISES = 200;
/** Triangles maillés pour une même demande ; au-delà, l'objet est « non_evalue » (borne technique). */
export const STUDIO_MAX_TRIANGLES_EMPRISES = 500_000;

export type StudioFamilleEmprise =
  | "forme" | "cote" | "annotation" | "insertion" | "mur" | "ouverture" | "echelle" | "structure"
  | "solide" | "solide-exact" | "surface" | "subdivision" | "cote-face" | "graphisme" | "occurrence" | "non-natif" | "poteau-source";

export interface StudioEmpriseObjet {
  min: { x: number; y: number; z?: number };
  max: { x: number; y: number; z?: number };
  dimensions: { x: number; y: number; z?: number };
}

export type StudioEmpriseAgent =
  | { id: string; famille: StudioFamilleEmprise; etat: "evalue"; emprise: StudioEmpriseObjet; /** Emprise d'un maillage d'affichage, pas de la surface exacte. */ approchee?: true }
  | { id: string; famille: StudioFamilleEmprise; etat: "vide" | "non_evalue"; motif: string }
  | { id: string; etat: "introuvable" };

export interface StudioEmprisesAgent {
  unite: "m";
  repere: "plan local (x, y) ; z en local-3d";
  objets: StudioEmpriseAgent[];
  /** Emprise d'ensemble des objets évalués ; z seulement si au moins un objet évalué porte des cotes. */
  ensemble: StudioEmpriseObjet | null;
  /** Objets non rendus au-delà du plafond, quand aucune liste n'est donnée. */
  objetsOmis: number;
}

type Calcul = { famille: StudioFamilleEmprise; calcul: () => StudioEmpriseAgent };

const arrondi = (v: number) => Math.round(v * 1e6) / 1e6;

function empriseDe(points: readonly StudioPoint[], z?: { zMin: number; zMax: number }): StudioEmpriseObjet | null {
  const p = points.filter((q) => Number.isFinite(q.x) && Number.isFinite(q.y));
  if (!p.length) return null;
  const min: StudioEmpriseObjet["min"] = { x: arrondi(Math.min(...p.map((q) => q.x))), y: arrondi(Math.min(...p.map((q) => q.y))) };
  const max: StudioEmpriseObjet["max"] = { x: arrondi(Math.max(...p.map((q) => q.x))), y: arrondi(Math.max(...p.map((q) => q.y))) };
  const dimensions: StudioEmpriseObjet["dimensions"] = { x: arrondi(max.x - min.x), y: arrondi(max.y - min.y) };
  if (z) { min.z = arrondi(z.zMin); max.z = arrondi(z.zMax); dimensions.z = arrondi(z.zMax - z.zMin); }
  return { min, max, dimensions };
}

function evaluer(id: string, famille: StudioFamilleEmprise, points: () => readonly StudioPoint[], z?: () => { zMin: number; zMax: number }): StudioEmpriseAgent {
  const e = empriseDe(points(), z?.());
  return e ? { id, famille, etat: "evalue", emprise: e } : { id, famille, etat: "vide", motif: "aucun point exploitable" };
}

const nonEvalue = (id: string, famille: StudioFamilleEmprise, motif: string): StudioEmpriseAgent => ({ id, famille, etat: "non_evalue", motif });

/** Boîte d'une liste de sommets 3D ; en boucle : un maillage subdivisé en a trop pour `Math.min(...)`. */
function boiteSommets(sommets: readonly StudioPoint3[]): { min: StudioPoint3; max: StudioPoint3 } {
  const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
  for (const p of sommets) for (const a of ["x", "y", "z"] as const) { if (p[a] < min[a]) min[a] = p[a]; if (p[a] > max[a]) max[a] = p[a]; }
  return { min, max };
}

/** Points extrêmes d'un graphisme : pour une spline, extrémités et extremums exacts de chaque morceau de Bézier. */
function pointsGraphisme(g: StudioGraphisme): StudioPoint[] {
  if (g.type === "hachure") return g.contour;
  if (g.type !== "spline") return studioPointsGraphisme(g);
  const out: StudioPoint[] = [g.points[0]!];
  for (let i = 0; i + 3 < g.points.length; i += 3) {
    const [p0, p1, p2, p3] = [g.points[i]!, g.points[i + 1]!, g.points[i + 2]!, g.points[i + 3]!];
    out.push(p3);
    for (const k of ["x", "y"] as const) {
      // Dérivée (à un facteur 3 près) : a t² + b t + c.
      const a = p3[k] - 3 * p2[k] + 3 * p1[k] - p0[k], b = 2 * (p2[k] - 2 * p1[k] + p0[k]), c = p1[k] - p0[k];
      const d = b * b - 4 * a * c, q = -(b + (b < 0 ? -1 : 1) * Math.sqrt(Math.max(0, d))) / 2;
      if (d >= 0) for (const t of [q / a, c / q]) if (t > 0 && t < 1) out.push(studioPointBezier(p0, p1, p2, p3, t));
    }
  }
  return out;
}

/** Tous les objets du document, dans l'ordre des familles, chacun avec son calcul différé. */
function calculs(doc: StudioDocument): Map<string, Calcul> {
  const m = new Map<string, Calcul>();
  const ajouter = (id: string, famille: StudioFamilleEmprise, calcul: () => StudioEmpriseAgent) => { if (!m.has(id)) m.set(id, { famille, calcul }); };
  for (const o of doc.objects) {
    // Forme extrudée : cotes du volume enregistré (direction comprise) ; non extrudée : plan seul.
    const ext = "extrusion" in o ? o.extrusion : undefined;
    ajouter(o.id, "forme", () => evaluer(o.id, "forme", () => studioShapeBoundPoints(o), ext ? () => studioCotesExtrusion(ext) : undefined));
  }
  for (const d of doc.dimensions ?? []) ajouter(d.id, "cote", () => evaluer(d.id, "cote", () => [d.start, d.end]));
  for (const a of doc.annotations ?? []) ajouter(a.id, "annotation", () => evaluer(a.id, "annotation", () => (a.type === "text" ? studioTextBox(a) : [a.vertex, a.first, a.second])));
  const defs = new Map((doc.blocs ?? []).map((b) => [b.id, b]));
  for (const i of doc.insertions ?? []) ajouter(i.id, "insertion", () => {
    const d = defs.get(i.bloc);
    return d ? evaluer(i.id, "insertion", () => studioPointsInsertion(d, i)) : { id: i.id, famille: "insertion", etat: "vide", motif: `définition de bloc introuvable : ${i.bloc}` };
  });
  const murs = new Map((doc.architecture ?? []).flatMap((e): [string, StudioWall][] => (e.type === "wall" ? [[e.id, e]] : [])));
  for (const e of doc.architecture ?? []) {
    if (e.type === "wall") ajouter(e.id, "mur", () => {
      const g = geometrieMur(e);
      return g.ok ? evaluer(e.id, "mur", () => g.valeur.anneau, () => ({ zMin: e.base, zMax: e.base + e.height })) : nonEvalue(e.id, "mur", `géométrie du mur refusée : ${g.raison}`);
    });
    else if (e.type === "ladder") ajouter(e.id, "echelle", () => evaluer(e.id, "echelle", () => geometrieEchelle(e).emprise, () => ({ zMin: e.base, zMax: e.base + e.height })));
    else if (e.type === "opening") ajouter(e.id, "ouverture", () => {
      // Le vide à travers toute l'épaisseur du mur hôte ; cotes : base du mur, puis allège et hauteur de l'ouverture.
      const mur = murs.get(e.hostId);
      if (!mur) return nonEvalue(e.id, "ouverture", `mur hôte introuvable : ${e.hostId}`);
      const g = geometrieMur(mur);
      if (!g.ok) return nonEvalue(e.id, "ouverture", `géométrie du mur hôte refusée : ${g.raison}`);
      const p = placerOuverture(mur, g.valeur, e);
      if (!p.ok) return nonEvalue(e.id, "ouverture", `placement refusé : ${p.raison}`);
      return evaluer(e.id, "ouverture", () => contourOuverture(mur, p.valeur), () => ({ zMin: mur.base + e.sill, zMax: mur.base + e.sill + e.height }));
    });
    else ajouter(e.id, "structure", () => evaluer(e.id, "structure", () => empriseStructurelle(e), () => cotesStructurelles(e)));
  }
  const boite = (id: string, famille: StudioFamilleEmprise, s: Parameters<typeof studioBoiteEnglobante>[0]) => () => {
    const b = studioBoiteEnglobante(s);
    return evaluer(id, famille, () => [b.min, b.max], () => ({ zMin: b.min.z, zMax: b.max.z }));
  };
  for (const s of doc.solides ?? []) ajouter(s.id, "solide", boite(s.id, "solide", s));
  for (const s of doc.exacts ?? []) ajouter(s.id, "solide-exact", boite(s.id, "solide-exact", s));
  let triangles = 0;
  const maille = (id: string, famille: StudioFamilleEmprise, nombre: number, sommets: () => readonly StudioPoint3[]) => () => {
    if (triangles + nombre > STUDIO_MAX_TRIANGLES_EMPRISES) return nonEvalue(id, famille, "maillages trop lourds pour une seule demande : demandez moins d’objets");
    triangles += nombre;
    const b = boiteSommets(sommets());
    return evaluer(id, famille, () => [b.min, b.max], () => ({ zMin: b.min.z, zMax: b.max.z }));
  };
  for (const s of doc.surfaces ?? []) ajouter(s.id, "surface", () => {
    const r = maille(s.id, "surface", studioNombreTrianglesSurface(s), () => studioMaillageSurface(s).vertices)();
    return "emprise" in r ? { ...r, approchee: true } : r;
  });
  for (const s of doc.subdivisions ?? []) ajouter(s.id, "subdivision", maille(s.id, "subdivision", s.faces.length * 4 ** s.niveau, () => studioMaillageSubdivision(s).vertices));
  for (const c of doc.cotesFaces ?? []) ajouter(c.id, "cote-face", () => nonEvalue(c.id, "cote-face", `une cote de face n’a pas d’emplacement propre : voir l’emprise du solide ${c.solidId}`));
  for (const g of doc.graphismes ?? []) ajouter(g.id, "graphisme", () => evaluer(g.id, "graphisme", () => pointsGraphisme(g)));
  const composants = new Map((doc.composants ?? []).map((c) => [c.id, c]));
  const maillages = new Map<string, StudioMaillageComposant>();
  for (const o of doc.occurrences ?? []) ajouter(o.id, "occurrence", () => {
    const c = composants.get(o.composantId);
    if (!c) return nonEvalue(o.id, "occurrence", `définition de composant introuvable : ${o.composantId}`);
    let d = maillages.get(c.id);
    if (!d) maillages.set(c.id, d = studioMaillageComposant(c));
    const definition = d;
    return maille(o.id, "occurrence", d.triangles.length, () => studioMaillageOccurrence(o, definition).vertices)();
  });
  for (const n of doc.nonNatifs ?? []) ajouter(n.id, "non-natif", () => (n.empreinte?.length
    ? evaluer(n.id, "non-natif", () => n.empreinte!)
    : nonEvalue(n.id, "non-natif", "objet importé sans empreinte en plan dans le fichier lu")));
  for (const q of doc.poteauxSource ?? []) ajouter(q.id, "poteau-source", () => nonEvalue(q.id, "poteau-source", "implantation indicative d’une source : une position seule, sans section dessinée"));
  return m;
}

/**
 * Emprises des objets demandés (`objets`, dédoublonnés, dans l'ordre donné) ou, sans liste, des premiers objets du
 * document jusqu'au plafond. Un identifiant absent répond « introuvable » ; un calcul qui échoue répond « non_evalue ».
 */
export function emprisesStudioPourAgent(doc: StudioDocument, objets?: readonly string[]): StudioEmprisesAgent {
  const tous = calculs(doc);
  const demandes = objets ? [...new Set(objets)].slice(0, STUDIO_MAX_OBJETS_EMPRISES) : [...tous.keys()].slice(0, STUDIO_MAX_OBJETS_EMPRISES);
  const objetsOmis = objets ? 0 : Math.max(0, tous.size - STUDIO_MAX_OBJETS_EMPRISES);
  const rendus = demandes.map((id): StudioEmpriseAgent => {
    const c = tous.get(id);
    if (!c) return { id, etat: "introuvable" };
    try { return c.calcul(); } catch (err) { return nonEvalue(id, c.famille, `calcul refusé : ${err instanceof Error ? err.message : String(err)}`); }
  });
  const evalues = rendus.flatMap((r) => (r.etat === "evalue" ? [r.emprise] : []));
  let ensemble: StudioEmpriseObjet | null = null;
  if (evalues.length) {
    const avecZ = evalues.filter((e) => e.min.z !== undefined && e.max.z !== undefined);
    ensemble = empriseDe(evalues.flatMap((e) => [e.min, e.max]),
      avecZ.length ? { zMin: Math.min(...avecZ.map((e) => e.min.z!)), zMax: Math.max(...avecZ.map((e) => e.max.z!)) } : undefined);
  }
  return { unite: "m", repere: "plan local (x, y) ; z en local-3d", objets: rendus, ensemble, objetsOmis };
}
