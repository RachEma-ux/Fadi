/**
 * Décompte de la vue 3D : tout ce que le maillage dérivé montre, par nature. `solids` ne contient que les objets 2D
 * extrudés ; murs, dalles et poteaux viennent de `architecture`, les formes de `subdivisions` et de `surfaces`. Pur.
 */
import type { StudioMesh3d } from "@parcours/atelier-model";

const accord = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

/** Une phrase courte par nature présente ; une nature absente n'est pas citée. */
export function decompte3d(mesh: StudioMesh3d): string[] {
  const type = (t: NonNullable<StudioMesh3d["architecture"]>[number]["type"]) => mesh.architecture?.filter((a) => a.type === t).length ?? 0;
  const natures: [number, string, string][] = [
    [mesh.solids.length, "volume extrudé", "volumes extrudés"],
    [type("wall"), "mur", "murs"],
    [type("opening"), "baie", "baies"],
    [type("slab"), "dalle", "dalles"],
    [type("column"), "poteau", "poteaux"],
    [type("beam"), "poutre", "poutres"],
    [type("ladder"), "échelle", "échelles"],
    [(mesh.freeSolids?.length ?? 0) + (mesh.exacts?.length ?? 0), "solide libre", "solides libres"],
    [mesh.subdivisions?.filter((s) => s.ouvrage).length ?? 0, "ouvrage", "ouvrages"],
    [mesh.subdivisions?.filter((s) => !s.ouvrage).length ?? 0, "forme", "formes"],
    [mesh.surfaces?.length ?? 0, "surface libre", "surfaces libres"],
    [mesh.occurrences?.length ?? 0, "composant posé", "composants posés"],
    [mesh.nonExtruded, "objet dessiné à plat", "objets dessinés à plat"],
  ];
  const phrases = natures.filter(([n]) => n > 0).map(([n, un, plusieurs]) => accord(n, un, plusieurs));
  return phrases.length ? phrases : ["Aucun objet visible"];
}
