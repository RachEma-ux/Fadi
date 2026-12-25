/**
 * Aperçu d'une proposition d'agent avant l'accord de la personne (A15, manque M3 ; PLA-039) : traits du dessin vu de
 * dessus (x, y), rangés selon ce que la proposition change. Lit le modèle enregistré et celui que l'essai à blanc a
 * rendu (`simulerPropositionAgent`) ; ne modifie ni l'un ni l'autre. Ce qui est masqué, ou porté par une balise
 * masquée, n'est pas dessiné : changé, il est nommé. Même budget que les quantités de l'agent (`metrePourAgent`).
 * Pur : ni image, ni réseau, ni base, ni horloge.
 */
import type { BilanProposition } from "./agents-planche.js";
import { appliquer, composer, IDENTITE, type Contexte, type Id, type Matrice4, type Modele } from "./geometrie-libre.js";
import { metrePourAgent } from "./metres.js";

type Point = { readonly x: number; readonly y: number };
type Segment = [Point, Point];
export type EtatTraitAgent = "inchange" | "avant" | "supprime" | "modifie" | "cree";
export type ApercuAgent =
  | { readonly etat: "evalue"; readonly traits: { etat: EtatTraitAgent; segments: Segment[] }[]; readonly nonDessines: Id[] }
  | { readonly etat: "non_evalue"; readonly motif: "budget_metres_depasse" | "profondeur_metres_depassee" | "dessin_trop_lourd" };

/** Au-delà, l'aperçu est refusé plutôt que tronqué (borne technique, comme l'aperçu Studio). */
export const MAX_SEGMENTS_APERCU = 50_000;
const TROP = Symbol("aperçu trop lourd");

/** Traits de chaque élément de la racine : arêtes, faces (leur contour) et objets avec tout leur contenu. */
function traitsRacine(m: Modele, compteur: { n: number }): { aretes: Map<Id, Segment[]>; faces: Map<Id, Segment[]>; objets: Map<Id, Segment[]> } {
  const balises = m.annotations?.balises ?? {};
  const montre = (o: { readonly masquee?: boolean; readonly balise?: Id }) => !o.masquee && (o.balise === undefined || balises[o.balise]?.visible !== false);
  const trait = (c: Contexte, M: Matrice4, a: Id, b: Id): Segment => {
    if (++compteur.n > MAX_SEGMENTS_APERCU) throw TROP;
    const p = appliquer(M, c.sommets[a]!.position), q = appliquer(M, c.sommets[b]!.position);
    return [{ x: p.x, y: p.y }, { x: q.x, y: q.y }];
  };
  const contenu = (c: Contexte, M: Matrice4, out: Segment[]): Segment[] => {
    for (const a of Object.values(c.aretes)) if (!a.adoucie && montre(a)) out.push(trait(c, M, a.a, a.b));
    for (const o of Object.values(c.occurrences)) {
      const d = m.definitions[o.definition];
      if (d && montre(o)) contenu(d.contenu, composer(M, o.transformation), out);
    }
    return out;
  };
  const c = m.racine;
  return {
    aretes: new Map(Object.values(c.aretes).map((a) => [a.id, a.adoucie || !montre(a) ? [] : [trait(c, IDENTITE, a.a, a.b)]])),
    faces: new Map(Object.values(c.faces).map((f) => [f.id, !montre(f) ? [] : [f.exterieur, ...f.trous].flatMap((b) => b.map((s, i) => trait(c, IDENTITE, s, b[(i + 1) % b.length]!)))])),
    objets: new Map(Object.values(c.occurrences).map((o) => { const d = m.definitions[o.definition]; return [o.id, d && montre(o) ? contenu(d.contenu, o.transformation, []) : []]; })),
  };
}

export function apercuPropositionAgent(avant: Modele, apres: Modele, bilan: BilanProposition): ApercuAgent {
  for (const m of [avant, apres]) { const b = metrePourAgent(m); if (!b.ok) return { etat: "non_evalue", motif: b.motif }; }
  const g: Record<EtatTraitAgent, Segment[]> = { inchange: [], avant: [], supprime: [], modifie: [], cree: [] };
  const crees = new Set(bilan.crees), modifies = new Set(bilan.modifies), nonDessines: Id[] = [];
  const ranger = (etat: EtatTraitAgent, s: readonly Segment[]) => { for (const x of s) g[etat].push(x); };
  try {
    const compteur = { n: 0 }, a = traitsRacine(avant, compteur), b = traitsRacine(apres, compteur);
    for (const genre of ["aretes", "faces", "objets"] as const) {
      for (const [id, s] of a[genre]) if (!b[genre].has(id)) { ranger("supprime", s); if (!s.length) nonDessines.push(id); }
      for (const [id, s] of b[genre]) {
        const ancien = a[genre].get(id);
        // Un objet dont seul le contenu change (groupe ouvert, composant redéfini) se voit à son tracé.
        const deplace = ancien !== undefined && JSON.stringify(ancien) !== JSON.stringify(s);
        if (!crees.has(id) && !modifies.has(id) && !deplace) { if (genre !== "faces") ranger("inchange", s); continue; }
        if (deplace) ranger("avant", ancien);
        ranger(ancien === undefined ? "cree" : "modifie", s);
        if (!s.length) nonDessines.push(id);
      }
    }
  } catch (e) {
    if (e === TROP) return { etat: "non_evalue", motif: "dessin_trop_lourd" };
    throw e;
  }
  return { etat: "evalue", traits: (["inchange", "avant", "supprime", "modifie", "cree"] as const).map((etat) => ({ etat, segments: g[etat] })), nonDessines: nonDessines.sort() };
}
