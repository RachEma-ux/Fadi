import { studioPlanArchitecture } from "../architecture/plan.js";
import { studioMaillageComposant, studioMaillageOccurrence, type StudioMaillageComposant } from "../batiment/composants.js";
import { studioFormesInsertion } from "../blocs/blocs.js";
import type { StudioDocument } from "../composition/types.js";
import { studioCirclePoints, studioShapeSegments } from "../courbes.js";
import { studioLayerState } from "../document-2d.js";
import type { StudioPoint3 } from "../exporteurs/maillage.js";
import { studioPointsSpline, studioPrimitivesGraphisme, type StudioGraphisme } from "../graphismes/graphismes.js";
import type { StudioPoint } from "../noyau/types.js";
import { dessinerAnnotation } from "../objets/annotation.js";
import { dessinerCote } from "../objets/cote.js";
import { coteAngulairePoints } from "../objets/cote-angulaire.js";
import { studioTextBox } from "../objets/texte.js";
import { studioMaillageExact } from "../objets-3d/exacts.js";
import { studioMaillageSolide } from "../objets-3d/maillage.js";
import { studioMaillageSubdivision } from "../objets-3d/subdivisions.js";
import { studioMaillageSurface, studioNombreTrianglesSurface } from "../objets-3d/surfaces-libres.js";
import { studioJsonStable } from "../projections.js";

/**
 * Aperçu d'une proposition d'agent avant l'accord de la personne (A15, manque M3 ; PLA-039) : traits du **plan** (x, y)
 * de l'ensemble du document, rangés selon ce que la proposition change. Calculé depuis deux documents, celui de la
 * révision de base et celui que les commandes proposées donneraient ; aucun des deux n'est modifié et rien n'est
 * enregistré. Chaque famille passe par sa fonction de dessin livrée ; un objet 3D est vu de dessus (ses arêtes
 * projetées). Les textes sont figurés par leur cadre. Les calques masqués ne sont pas dessinés : un objet changé mais
 * non dessiné est nommé avec son motif. Pur : ni image, ni réseau, ni base, ni horloge.
 */

export type StudioEtatTrait = "inchange" | "avant" | "supprime" | "modifie" | "cree";
export interface StudioTraitsApercu { etat: StudioEtatTrait; segments: [StudioPoint, StudioPoint][] }
export interface StudioApercuProposition {
  /** Du fond vers le dessus : inchangé, position d'avant, supprimé, modifié, créé. */
  traits: StudioTraitsApercu[];
  crees: string[];
  modifies: string[];
  supprimes: string[];
  /** Objets changés que l'aperçu ne montre pas, et pourquoi. */
  nonDessines: { id: string; motif: string }[];
}

/** Traits et triangles d'un document ; au-delà, l'aperçu est refusé plutôt que tronqué (bornes techniques). Les triangles se comptent avant tout maillage. */
export const STUDIO_MAX_SEGMENTS_APERCU = 50_000, STUDIO_MAX_TRIANGLES_APERCU = 200_000;
export class StudioApercuTropLourd extends Error {}

type Segments = [StudioPoint, StudioPoint][];
interface ObjetDessine { contenu: string; segments: Segments; motif?: string }

const suite = (p: readonly StudioPoint[], ferme: boolean): Segments => {
  const out: Segments = [];
  for (let i = 0; i + 1 < p.length; i++) out.push([p[i]!, p[i + 1]!]);
  if (ferme && p.length > 2) out.push([p[p.length - 1]!, p[0]!]);
  return out;
};
const deDessus = (m: { vertices: readonly StudioPoint3[]; edges: readonly [number, number][] }): Segments =>
  m.edges.map(([a, b]) => [{ x: m.vertices[a]!.x, y: m.vertices[a]!.y }, { x: m.vertices[b]!.x, y: m.vertices[b]!.y }]);
const segmentsGraphisme = (g: StudioGraphisme): Segments => (g.type === "spline" ? suite(studioPointsSpline(g), false)
  : studioPrimitivesGraphisme(g).flatMap((p): Segments => (p.genre === "segment" ? [[p.a, p.b]] : p.genre === "polygone" ? suite(p.points, true) : p.genre === "cercle" ? suite(studioCirclePoints(p.centre, p.rayon), true) : [])));

/** Objets du document et leurs traits en plan ; un objet sans dessin porte son motif. */
function dessiner(doc: StudioDocument): Map<string, ObjetDessine> {
  const m = new Map<string, ObjetDessine>();
  let total = 0, triangles = 0;
  const mailler = (n: number) => { triangles += n; if (triangles > STUDIO_MAX_TRIANGLES_APERCU) throw new StudioApercuTropLourd(); };
  const poser = (o: { id: string; layerId?: string }, calcul: () => Segments, calque = o.layerId) => {
    const contenu = studioJsonStable(o);
    if (!studioLayerState(doc, calque)?.visible) { m.set(o.id, { contenu, segments: [], motif: "calque masqué" }); return; }
    const segments = calcul();
    total += segments.length;
    if (total > STUDIO_MAX_SEGMENTS_APERCU) throw new StudioApercuTropLourd();
    m.set(o.id, { contenu, segments, ...(segments.length ? {} : { motif: "aucun trait en plan" }) });
  };
  const sansDessin = (o: { id: string }, motif: string) => { m.set(o.id, { contenu: studioJsonStable(o), segments: [], motif }); };

  for (const o of doc.objects) poser(o, () => studioShapeSegments(o));
  for (const d of doc.dimensions ?? []) poser(d, () => { const c = dessinerCote(d, "fr-FR", 0.25); return [[c.a, c.b], ...c.extensions]; });
  for (const a of doc.annotations ?? []) poser(a, () => {
    if (a.type === "text") return suite(studioTextBox(a), true);
    const c = dessinerAnnotation(a, "fr-FR", 0.25).cote!;
    return [...suite(coteAngulairePoints(c), false), ...c.extensions];
  });
  const defs = new Map((doc.blocs ?? []).map((b) => [b.id, b]));
  for (const i of doc.insertions ?? []) poser(i, () => { const d = defs.get(i.bloc); return d ? studioFormesInsertion(d, i).flatMap(studioShapeSegments) : []; });
  if (doc.architecture?.length) {
    const plan = studioPlanArchitecture(doc.architecture), items = new Map(doc.architecture.map((e) => [e.id, e]));
    for (const w of plan.murs) poser(w.mur, () => w.morceaux.flatMap((p) => suite(p, true)));
    for (const o of plan.ouvertures) poser(items.get(o.id)!, () => o.montants, o.layerId);
    for (const e of plan.echelles ?? []) poser(e.echelle, () => [...e.montants, e.echelons].flatMap((p) => suite(p, true)));
    for (const e of plan.structure ?? []) poser(e.element, () => [e.emprise, ...(e.vides ?? [])].flatMap((p) => suite(p, true)));
  }
  for (const s of doc.solides ?? []) poser(s, () => deDessus(studioMaillageSolide(s)));
  for (const s of doc.exacts ?? []) poser(s, () => deDessus(studioMaillageExact(s)));
  for (const s of doc.surfaces ?? []) poser(s, () => { mailler(studioNombreTrianglesSurface(s)); return deDessus(studioMaillageSurface(s)); });
  for (const s of doc.subdivisions ?? []) poser(s, () => {
    mailler(s.faces.length * 4 ** s.niveau);
    // Un maillage fermé n'a pas de bord libre : ses arêtes de contrôle le montrent.
    const g = studioMaillageSubdivision(s);
    return g.edges.length ? deDessus(g) : deDessus({ vertices: g.controle.points, edges: g.controle.segments });
  });
  const composants = new Map((doc.composants ?? []).map((c) => [c.id, c])), maillages = new Map<string, StudioMaillageComposant>();
  for (const o of doc.occurrences ?? []) poser(o, () => {
    const c = composants.get(o.composantId);
    if (!c) return [];
    let d = maillages.get(c.id);
    if (!d) maillages.set(c.id, d = studioMaillageComposant(c));
    mailler(d.triangles.length);
    return deDessus(studioMaillageOccurrence(o, d));
  });
  for (const g of doc.graphismes ?? []) poser(g, () => segmentsGraphisme(g));
  for (const n of doc.nonNatifs ?? []) poser(n, () => suite(n.empreinte ?? [], true));
  for (const c of doc.cotesFaces ?? []) sansDessin(c, "cote de face 3D, sans tracé en plan");
  for (const q of doc.poteauxSource ?? []) sansDessin(q, "implantation indicative, sans section dessinée");
  return m;
}

export function apercuPropositionStudio(avant: StudioDocument, apres: StudioDocument): StudioApercuProposition {
  const a = dessiner(avant), b = dessiner(apres);
  const groupes: Record<StudioEtatTrait, Segments> = { inchange: [], avant: [], supprime: [], modifie: [], cree: [] };
  const crees: string[] = [], modifies: string[] = [], supprimes: string[] = [], nonDessines: StudioApercuProposition["nonDessines"] = [];
  const ranger = (etat: StudioEtatTrait, s: Segments) => { for (const x of s) groupes[etat].push(x); };
  const signaler = (id: string, o: ObjetDessine) => { if (!o.segments.length) nonDessines.push({ id, motif: o.motif! }); };
  for (const [id, o] of a) {
    const n = b.get(id);
    if (!n) { supprimes.push(id); ranger("supprime", o.segments); signaler(id, o); continue; }
    // Modifié par son contenu, ou par ce dont son dessin dépend (un mur percé, une occurrence redéfinie, un calque masqué).
    const memeTrace = studioJsonStable(o.segments) === studioJsonStable(n.segments);
    if (o.contenu === n.contenu && memeTrace) { ranger("inchange", n.segments); continue; }
    modifies.push(id);
    if (!memeTrace) ranger("avant", o.segments);
    ranger("modifie", n.segments);
    signaler(id, n);
  }
  for (const [id, n] of b) if (!a.has(id)) { crees.push(id); ranger("cree", n.segments); signaler(id, n); }

  return { traits: (["inchange", "avant", "supprime", "modifie", "cree"] as const).map((etat) => ({ etat, segments: groupes[etat] })), crees, modifies, supprimes, nonDessines };
}
