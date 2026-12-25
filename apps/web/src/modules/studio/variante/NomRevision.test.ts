import { describe, expect, it } from "vitest";
import { dateRevision, nommerRevision, rangRevision } from "./NomRevision";

describe("une révision se dit par son rang et sa date", () => {
  const historique = [{ id: "rev-c" }, { id: "rev-b" }, { id: "rev-a" }];
  it("rang compté depuis la première, dans l'historique rendu du plus récent au plus ancien", () => {
    expect(["rev-a", "rev-b", "rev-c"].map((id) => rangRevision(historique, id))).toEqual([1, 2, 3]);
  });
  it("une révision absente de l'historique n'a pas de rang inventé ; une date illisible reste telle quelle", () => {
    expect(rangRevision(historique, "ailleurs")).toBeNull();
    expect(dateRevision("pas une date")).toBe("pas une date");
  });
  it("dans une phrase : rang et date, d'une variante ou d'une autre ; « … » pendant la lecture ; à défaut, la fin de l'identifiant", () => {
    const a = [{ id: "rev-a2", createdAt: "2026-12-22T15:50:00Z" }, { id: "rev-a1", createdAt: "2026-12-21T08:00:00Z" }], b = [{ id: "rev-b1", createdAt: "2026-12-20T08:00:00Z" }];
    expect(nommerRevision([a, b], "rev-a2")).toBe(`2 · ${dateRevision("2026-12-22T15:50:00Z")}`);
    expect(nommerRevision([a, b], "rev-b1")).toBe(`1 · ${dateRevision("2026-12-20T08:00:00Z")}`);
    expect(nommerRevision([], "revision-12345678", true)).toBe("…");
    expect(nommerRevision([a], "revision-12345678")).toBe("12345678");
  });
});
