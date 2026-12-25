import { describe, expect, it } from "vitest";
import { COMPOSITION_INITIALE } from "@parcours/geodata-model";
import { epoqueProposee, zonesDe } from "./epoque-diagramme";
import { lireDiagramme } from "./diagramme";

const carre = (n: number) => ({ type: "Polygon", coordinates: [[[0, 0], [n, 0], [n, n], [0, n], [0, 0]]] });

describe("PLA-517 composition d'époque", () => {
  const reference = { id: "d", revision: 1 };
  it("n'est proposée que si la zone a changé depuis la révision demandée", () => {
    expect(epoqueProposee(reference, { cause: "zone", revisionZone: 3 })).toEqual(reference);
    expect(epoqueProposee(reference, { cause: "couche" })).toBeUndefined();
    expect(epoqueProposee(reference, undefined)).toBeUndefined();
    expect(epoqueProposee(undefined, { cause: "zone", revisionZone: 3 })).toBeUndefined();
  });
  it("dessine la zone de l'époque, pas la zone courante", async () => {
    const zone = { id: "z", nature: "zone" as const, nom: "Zone", revision: 1, geometrie: carre(1) };
    const epoque = { etat: "disponible" as const, ...reference, nom: "D", creeLe: "2026-01-01T00:00:00Z", carte: COMPOSITION_INITIALE, traces: [], mode: "rectangle" as const, nonRepris: false, zone };
    const absent = () => { throw new Error("aucune couche à lire"); };
    const lu = await lireDiagramme(zone, epoque.carte, { zones: zonesDe(epoque), couche: absent, categories: absent, codesFiltres: absent });
    expect(lu.erreur).toBeUndefined();
    expect(lu.zone?.revision).toBe(1);
    expect(lu.emprise).toEqual([0, 0, 1, 1]);
  });
});
