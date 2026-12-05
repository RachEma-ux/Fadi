import { describe, expect, it } from "vitest";
import { diagrammeZone, lireDefinitionPlanZone } from "./diagramme-zone.js";

describe("Plan de situation — zones synthétiques", () => {
  const anneau = [[1,1],[2,1],[2,2],[1,1]];
  const trou = [[1.6,1.1],[1.8,1.1],[1.8,1.2],[1.6,1.1]];
  const zone = { id: "test", revision: 4, geometrie: { type: "Polygon", coordinates: [anneau, trou] } };
  it("préserve les anneaux et la référence versionnée", () => {
    const plan = diagrammeZone(zone);
    expect(plan?.definition).toMatchObject({zoneId: "test", revision: 4});
    expect(plan?.chemins[0]?.match(/M/g)).toHaveLength(2);
  });
  it("relit la définition sans géométrie et rejette un autre repère", () => {
    const plan = diagrammeZone(zone)!;
    expect(lireDefinitionPlanZone(JSON.parse(JSON.stringify(plan.definition)))).toEqual(plan.definition);
    expect(lireDefinitionPlanZone({...plan.definition, crsSource: "local"})).toBeNull();
    expect(lireDefinitionPlanZone({...plan.definition, revision: 1.5})).toBeNull();
    expect(plan.barreMetres).toBeGreaterThan(0);
  });
  it("garde un tracé par polygone", () => {
    expect(diagrammeZone({...zone, geometrie: {type:"MultiPolygon",coordinates:[[anneau],[trou]]}})?.chemins).toHaveLength(2);
  });
  it("refuse une révision absente et un anneau ouvert", () => {
    expect(diagrammeZone({...zone, revision:0})).toBeNull();
    expect(diagrammeZone({...zone, geometrie:{type:"Polygon",coordinates:[anneau.slice(1)]}})).toBeNull();
  });
});
