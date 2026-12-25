import { appliquer, composer, transformerNormale, type Contexte, type Matrice4, type Modele } from "./geometrie-libre.js";
import { fluidesDuModele } from "./commandes-fluides.js";
import { triangulerFace } from "./maillage.js";
import { distancePointTriangle } from "./references.js";
import type { Vec3 } from "./vecteur.js";

/** Écart admis entre un port et son composant, en mètres : le millimètre, précision des cotes affichées. */
const ECART_PORT = 0.001;
const triplet = (p: Vec3) => [p.x, p.y, p.z] as const;

/** Le point est-il sur une face, une arête ou un centre de l'objet ? Un élément masqué compte : le masquer ne déplace rien. */
function surObjet(m: Modele, c: Contexte, M: Matrice4, point: Vec3, profondeur = 0): boolean {
  if (profondeur > 32) return false;
  const p = triplet(point);
  const proche = (contour: readonly Vec3[]) => (["x", "y", "z"] as const).every(k =>
    contour.some(q => q[k] >= point[k] - ECART_PORT) && contour.some(q => q[k] <= point[k] + ECART_PORT));
  for (const f of Object.values(c.faces)) {
    const exterieur = f.exterieur.map(s => appliquer(M, c.sommets[s]!.position));
    if (!proche(exterieur)) continue;
    const trous = f.trous.map(t => t.map(s => appliquer(M, c.sommets[s]!.position)));
    const points = [exterieur, ...trous].flat().map(triplet);
    const indices = triangulerFace(exterieur, trous, transformerNormale(M, f.normale));
    for (let i = 0; i < indices.length; i += 3)
      if (distancePointTriangle(p, points[indices[i]!]!, points[indices[i + 1]!]!, points[indices[i + 2]!]!) <= ECART_PORT) return true;
  }
  for (const a of Object.values(c.aretes)) {
    const u = appliquer(M, c.sommets[a.a]!.position), v = appliquer(M, c.sommets[a.b]!.position);
    if (proche([u, v]) && distancePointTriangle(p, triplet(u), triplet(v), triplet(v)) <= ECART_PORT) return true;
  }
  for (const k of Object.values(c.courbes)) {
    if (k.genre === "libre") continue;
    const q = appliquer(M, k.centre);
    if (Math.hypot(q.x - point.x, q.y - point.y, q.z - point.z) <= ECART_PORT) return true;
  }
  return Object.values(c.occurrences).some(o => {
    const d = m.definitions[o.definition];
    return !!d && surObjet(m, d.contenu, composer(M, o.transformation), point, profondeur + 1);
  });
}

/** Ports d'un composant déclaré qui ne sont plus sur lui : sa forme a changé après la déclaration. Ils sont signalés,
 * jamais replacés, car rien ne dit où ils devraient aller. Un port sans altitude n'est pas jugé. */
export function portsHorsComposant(m: Modele): { equipement: string; port: string }[] {
  return fluidesDuModele(m).equipements.flatMap(e => {
    const o = e.origine.genre === "composant" ? m.racine.occurrences[e.origine.instance] : undefined;
    const d = o && m.definitions[o.definition];
    if (!o || !d) return [];
    return e.ports.filter(p => p.z != null && !surObjet(m, d.contenu, o.transformation, { x: p.x, y: p.y, z: p.z }))
      .map(p => ({ equipement: e.id, port: p.id }));
  });
}
