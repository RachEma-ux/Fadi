import { z } from "zod";
import { crsDiagramme } from "./crs-diagramme.js";

export const schemaFeuillePlan = z.strictObject({
  gabarit: z.enum(["situation", "topographie", "superposition"]),
  version: z.literal("1"),
  orientation: z.enum(["paysage", "portrait"]),
  legende: z.enum(["droite", "dessous"]),
  terrain: z.strictObject({
    versionId: z.string().trim().min(1).max(256),
    equidistance: z.number().positive().max(10000),
  }).nullable(),
});
export type FeuillePlan = z.infer<typeof schemaFeuillePlan>;

// Les styles et l'ordre des couches proviennent de la composition versionnée.
// Les traces de zone sont superposées au fond, dans leur ordre édité.
export const gabaritsPlan = [
  { id: "situation", contexte: 1, relief: false, titre: "Situation", icone: "map-pin",
    motif: "Zone et contexte versionné requis." },
  { id: "topographie", contexte: 0, relief: true, titre: "Topographie et courbes", icone: "map-2",
    motif: "Terrain publié et courbes qualifiées requis." },
  { id: "superposition", contexte: 2, relief: false, titre: "Superposition", icone: "stack-2",
    motif: "Deux calques compatibles requis." },
] as const;

type PreuvePlan = { qualification: unknown; empreinte: unknown; crs: unknown };

/** Après contrôle des droits et des références exactes. Aucune couche visible ignorée. */
export function resoudrePlan(id: FeuillePlan["gabarit"], zoneValide: boolean,
  visibles: PreuvePlan[], terrainQualifie: boolean) {
  const definition = gabaritsPlan.find(g => g.id === id);
  if (!definition || !zoneValide || definition.relief !== terrainQualifie ||
      visibles.length < definition.contexte || !visibles.every(v =>
        // Chaîne brute de l'import (« EPSG:4326 (GeoTIFF) ») ou code du contrat : même lecture côté API et interface.
        v.qualification === "qualifiee" && crsDiagramme(v.crs) !== null &&
        typeof v.empreinte === "string" && /^[0-9a-f]{64}$/i.test(v.empreinte))) return null;
  return definition;
}
