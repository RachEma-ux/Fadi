/**
 * Décompte de la vue 3D : tout ce que le maillage dérivé montre, par nature. `solids` ne contient que les objets 2D
 * extrudés ; murs, dalles et poteaux viennent de `architecture`, les formes de `subdivisions` et de `surfaces`.
 * `decompteDessin` compte de même tout le document, pour l'en-tête des propriétés. Pur.
 */
import type { StudioDocument, StudioMesh3d } from "@parcours/atelier-model";

const accord = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

type Nature = readonly [nombre: number, un: string, plusieurs: string];
const phrases = (natures: readonly Nature[]): string[] => natures.filter(([n]) => n > 0).map(([n, un, plusieurs]) => accord(n, un, plusieurs));

/** Ouvrages d'architecture et objets 3D : mêmes mots dans la vue 3D et dans les propriétés du dessin. */
const naturesCommunes = (architecture: readonly { type: string }[] | undefined, solides: number, subdivisions: readonly { ouvrage?: unknown }[] | undefined, surfaces: number, poses: number): Nature[] => {
  const type = (t: string) => architecture?.filter((a) => a.type === t).length ?? 0;
  return [
    [type("wall"), "mur", "murs"],
    [type("opening"), "ouverture", "ouvertures"],
    [type("slab"), "dalle", "dalles"],
    [type("column"), "poteau", "poteaux"],
    [type("beam"), "poutre", "poutres"],
    [type("ladder"), "échelle", "échelles"],
    [solides, "solide libre", "solides libres"],
    [subdivisions?.filter((s) => s.ouvrage).length ?? 0, "ouvrage", "ouvrages"],
    [subdivisions?.filter((s) => !s.ouvrage).length ?? 0, "forme", "formes"],
    [surfaces, "surface libre", "surfaces libres"],
    [poses, "composant posé", "composants posés"],
  ];
};

/** Une phrase courte par nature présente ; une nature absente n'est pas citée. */
export function decompte3d(mesh: StudioMesh3d): string[] {
  const l = phrases([
    [mesh.solids.length, "volume extrudé", "volumes extrudés"],
    ...naturesCommunes(mesh.architecture, (mesh.freeSolids?.length ?? 0) + (mesh.exacts?.length ?? 0), mesh.subdivisions, mesh.surfaces?.length ?? 0, mesh.occurrences?.length ?? 0),
    [mesh.nonExtruded, "objet dessiné à plat", "objets dessinés à plat"],
  ]);
  return l.length ? l : ["Aucun objet visible"];
}

/** Tout le dessin, tous étages compris : les locaux et les tracés à part des ouvrages, puis les cotes. */
export function decompteDessin(doc: StudioDocument): string[] {
  const locaux = doc.objects.filter((o) => o.type === "polyline" && o.local).length;
  const l = phrases([
    ...naturesCommunes(doc.architecture, (doc.solides?.length ?? 0) + (doc.exacts?.length ?? 0), doc.subdivisions, doc.surfaces?.length ?? 0, doc.occurrences?.length ?? 0),
    [locaux, "local", "locaux"],
    [doc.objects.length - locaux, "objet tracé", "objets tracés"],
    [doc.insertions?.length ?? 0, "bloc posé", "blocs posés"],
    [doc.annotations?.length ?? 0, "annotation", "annotations"],
    [doc.dimensions?.length ?? 0, "cote", "cotes"],
  ]);
  return l.length ? l : ["Aucun objet"];
}
