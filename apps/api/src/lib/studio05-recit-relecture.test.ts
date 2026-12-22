// Studio 05, publication : un diagramme cité doit porter sur la zone d'étude retenue. Fonction pure, aucune base lue.
import { describe, expect, it, vi } from "vitest";
import type { CarteRecit, SelectionContexteStudio05 } from "@parcours/domain-model";

// Le pool réel exige une base de test attestée (DB-3) : il n'est jamais ouvert ici.
vi.mock("../db/client.js", () => ({ pool: { query: () => { throw new Error("aucune base dans ce test"); } }, db: {} }));
import { refusAvecZoneEtude } from "./studio05-recit-relecture.js";

const carte = (id: string, reference: CarteRecit["reference"]): CarteRecit =>
  ({ format: "studio05-recit/2", id, titre: "", legende: "", mode: "Territorial / SIG", vue: "Plan 2D", reference });
const diagramme = (id: string, zone: string, revision: number) => carte(id, { genre: "diagramme", diagramme: {
  format: "geospatial-diagram/1", id: "d-1", revision: 1, zone: { id: zone, revision }, empreinte: "a".repeat(64) } });
const selection = (role: "zone-etude" | "contexte", id = "z-1", revision = "2"): SelectionContexteStudio05 =>
  ({ site: { id: "s-1", revision: "1" }, zones: [{ role, zone: { id, revision } }] });

describe("Studio 05 : diagramme cité et zone de l'étude", () => {
  it("refuse un diagramme d'une autre zone, accepte celui de la zone d'étude", () => {
    expect(refusAvecZoneEtude([], [diagramme("c1", "z-1", 2), diagramme("c2", "z-9", 2)], selection("zone-etude")))
      .toEqual([{ carte: "c2", genre: "diagramme", motif: "zone_divergente" }]);
  });

  it("accepte la même zone à une autre révision (une zone renommée reste la même zone)", () => {
    expect(refusAvecZoneEtude([], [diagramme("c1", "z-1", 3)], selection("zone-etude"))).toEqual([]);
  });

  it("ne juge pas sans zone d'étude retenue, ni les cartes d'un autre genre", () => {
    const autre = [diagramme("c1", "z-9", 2)];
    expect(refusAvecZoneEtude([], autre, null)).toEqual([]);
    expect(refusAvecZoneEtude([], autre, selection("contexte"))).toEqual([]);
    expect(refusAvecZoneEtude([], [carte("c1", { genre: "situation", zone: { id: "z-9", revision: 1 } })], selection("zone-etude"))).toEqual([]);
  });

  it("garde les refus de la relecture et leur motif, dans l'ordre du récit", () => {
    const cartes = [diagramme("c1", "z-9", 2), carte("c2", { genre: "situation", zone: { id: "z-1", revision: 1 } }), diagramme("c3", "z-9", 2)];
    const lus = [{ carte: "c2", genre: "situation", motif: "zone_absente" }, { carte: "c3", genre: "diagramme", motif: "absent" }] as const;
    expect(refusAvecZoneEtude(lus, cartes, selection("zone-etude")))
      .toEqual([{ carte: "c1", genre: "diagramme", motif: "zone_divergente" }, ...lus]);
  });
});
