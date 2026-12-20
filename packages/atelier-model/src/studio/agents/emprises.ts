import { geometrieMur } from "../architecture/geometrie.js";
import { geometrieEchelle } from "../architecture/echelle.js";
import { cotesStructurelles, empriseStructurelle } from "../architecture/structure.js";
import { studioPointsInsertion } from "../blocs/blocs.js";
import type { StudioDocument } from "../composition/types.js";
import { studioShapeBoundPoints } from "../courbes.js";
import { studioCotesExtrusion, type StudioPoint } from "../noyau/types.js";
import { studioTextBox } from "../objets/texte.js";
import { studioBoiteEnglobante } from "../objets-3d/exacts.js";

/**
 * Consultation spatiale d'un document Studio pour un agent (A15.2, extension 12 du concept V3 : « Agent spatial IA et
 * MCP ») : emprise de chaque objet, en mètres, calculée sur le document d'une révision enregistrée. Lecture seule.
 * Rien n'est inventé : chaque famille réutilise la fonction géométrique déjà livrée et testée qui l'interprète
 * (formes, textes, insertions, murs, échelles, éléments structurels, solides libres et exacts) ; une famille sans telle
 * fonction côté modèle répond « non_evalue » avec son motif. Plan (x, y) commun aux repères `local-2d` et `local-3d`,
 * comme le cadrage de la planche 2D ; z (repère `local-3d`) seulement pour les familles qui portent des cotes.
 * Pur : ni réseau, ni base, ni horloge.
 */

export const STUDIO_MAX_OBJETS_EMPRISES = 200;

export type StudioFamilleEmprise =
  | "forme" | "cote" | "annotation" | "insertion" | "mur" | "ouverture" | "echelle" | "structure"
  | "solide" | "solide-exact" | "surface" | "subdivision" | "cote-face" | "graphisme" | "occurrence" | "non-natif";

export interface StudioEmpriseObjet {
  min: { x: number; y: number; z?: number };
  max: { x: number; y: number; z?: number };
  dimensions: { x: number; y: number; z?: number };
}

export type StudioEmpriseAgent =
  | { id: string; famille: StudioFamilleEmprise; etat: "evalue"; emprise: StudioEmpriseObjet }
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
const SANS_FONCTION = "aucune fonction d’emprise livrée côté modèle pour cette famille";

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
  for (const e of doc.architecture ?? []) {
    if (e.type === "wall") ajouter(e.id, "mur", () => {
      const g = geometrieMur(e);
      return g.ok ? evaluer(e.id, "mur", () => g.valeur.anneau, () => ({ zMin: e.base, zMax: e.base + e.height })) : nonEvalue(e.id, "mur", `géométrie du mur refusée : ${g.raison}`);
    });
    else if (e.type === "ladder") ajouter(e.id, "echelle", () => evaluer(e.id, "echelle", () => geometrieEchelle(e).emprise, () => ({ zMin: e.base, zMax: e.base + e.height })));
    else if (e.type === "opening") ajouter(e.id, "ouverture", () => nonEvalue(e.id, "ouverture", "emprise portée par le mur hôte, non calculée seule"));
    else ajouter(e.id, "structure", () => evaluer(e.id, "structure", () => empriseStructurelle(e), () => cotesStructurelles(e)));
  }
  const boite = (id: string, famille: StudioFamilleEmprise, s: Parameters<typeof studioBoiteEnglobante>[0]) => () => {
    const b = studioBoiteEnglobante(s);
    return evaluer(id, famille, () => [b.min, b.max], () => ({ zMin: b.min.z, zMax: b.max.z }));
  };
  for (const s of doc.solides ?? []) ajouter(s.id, "solide", boite(s.id, "solide", s));
  for (const s of doc.exacts ?? []) ajouter(s.id, "solide-exact", boite(s.id, "solide-exact", s));
  const autres: [StudioFamilleEmprise, readonly { id: string }[] | undefined][] = [
    ["surface", doc.surfaces], ["subdivision", doc.subdivisions], ["cote-face", doc.cotesFaces], ["graphisme", doc.graphismes],
    ["occurrence", doc.occurrences], ["non-natif", doc.nonNatifs],
  ];
  for (const [famille, liste] of autres) for (const o of liste ?? []) ajouter(o.id, famille, () => nonEvalue(o.id, famille, SANS_FONCTION));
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
