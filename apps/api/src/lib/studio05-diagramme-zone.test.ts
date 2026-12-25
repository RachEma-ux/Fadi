// G7-020 : au gel comme à la relecture d'une publication, un diagramme cité doit porter sur la zone d'étude retenue.
import { describe, expect, it, vi } from "vitest";
import type { CarteRecit, ContexteSiteStudio05 } from "@parcours/domain-model";

// Le pool réel exige une base de test attestée (DB-3) : il n'est jamais ouvert ici.
vi.mock("../db/client.js", () => ({ pool: { query: () => { throw new Error("aucune base dans ce test"); } } }));
import { diagrammesHorsZone } from "./studio05-recit-relecture.js";

const carte = (id: string, reference: unknown) =>
  ({ format: "studio05-recit/2", id, titre: "", legende: "", mode: "Territorial / SIG", vue: "Plan 2D", reference }) as CarteRecit;
const diagramme = (id: string, zone: string, revision: number) => carte(id, { genre: "diagramme", diagramme: {
  format: "geospatial-diagram/1", id: "d-" + id, revision: 1, zone: { id: zone, revision }, empreinte: "a".repeat(64) } });
const contexte = (plus: Partial<ContexteSiteStudio05["perimetres"][number]> = {}): ContexteSiteStudio05 => ({
  format: "fadi.site-context/1", site: { id: "s", revision: "1" }, transformations: [],
  perimetres: [
    { role: "contexte", geometrie: { id: "z-9", revision: "1" }, repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null, surfaceMesuree: null },
    { role: "zone-etude", geometrie: { id: "z-1", revision: "2" }, repere: { type: "geographic", crs: "OGC:CRS84" }, surfaceDeclaree: null, surfaceMesuree: null, ...plus },
  ],
});

describe("Studio 05 · zone d'un diagramme cité (G7-020)", () => {
  it("refuse une autre zone et une autre révision de la zone, chacune avec son motif, garde la zone de l'étude et les autres genres", () => {
    const situation = carte("c4", { genre: "situation", zone: { id: "z-9", revision: 1 } });
    expect(diagrammesHorsZone([diagramme("c1", "z-1", 2), diagramme("c2", "z-9", 1), diagramme("c3", "z-1", 3), situation], contexte()))
      .toEqual([{ carte: "c2", genre: "diagramme", motif: "autre_zone" }, { carte: "c3", genre: "diagramme", motif: "zone_divergente" }]);
  });
  it("ne compare rien sans zone GeoData retenue : contexte absent ou contour estimé du site", () => {
    for (const c of [null, undefined, contexte({ estimee: true }), { ...contexte(), perimetres: [] }])
      expect(diagrammesHorsZone([diagramme("c2", "z-9", 1)], c)).toEqual([]);
  });
});
