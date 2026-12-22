import { appliquer, contexte, disposer, positionsFace, type Id, type Modele, type PoseDisperser } from "./geometrie-libre.js";
import { triangulerFace } from "./maillage.js";
import { ORIGINE } from "./vecteur.js";
import { proposerDispersionFaces, type ReglagesDispersionFaces, type TriangleDispersion } from "./dispersion-faces.js";

/** Calcul dans le contexte édité ; l'application et son aperçu utilisent la même géométrie des faces. */
export function dispersionNative(m: Modele, ids: readonly Id[], r: ReglagesDispersionFaces, dans?: Id) {
  const c = contexte(m, dans);
  const triangles: TriangleDispersion[] = [];
  for (const id of [...new Set(ids)].sort()) {
    const f = c.faces[id];
    if (!f || f.masquee) return { ok: false, raison: "faces", face: id } as const;
    const { exterieur, trous } = positionsFace(c, f);
    const index = triangulerFace(exterieur, trous, f.normale, { strict: true });
    if (!index.length) return { ok: false, raison: "triangulation", face: id } as const;
    const points = [...exterieur, ...trous.flat()];
    for (let i = 0; i < index.length; i += 3) {
      triangles.push({ a: points[index[i]!]!, b: points[index[i + 1]!]!, c: points[index[i + 2]!]!, normale: f.normale });
      if (triangles.length > 100_000) return { ok: false, raison: "triangles", limite: 100_000 } as const;
    }
  }
  return proposerDispersionFaces(triangles, r);
}

export function appliquerDispersionNative(m: Modele, objet: Id, poses: readonly PoseDisperser[], dans?: Id) {
  const o = contexte(m, dans).occurrences[objet];
  if (!o || o.masquee || m.definitions[o.definition]?.genre !== "composant" || poses.length === 0 || poses.length > 2000) return null;
  return disposer(m, [objet], appliquer(o.transformation, ORIGINE), poses, dans ? { dans } : {});
}
