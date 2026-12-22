import { describe, expect, it } from "vitest";
import { dateRevision, rangRevision } from "./NomRevision";

describe("une révision se dit par son rang et sa date", () => {
  const historique = [{ id: "rev-c" }, { id: "rev-b" }, { id: "rev-a" }];
  it("rang compté depuis la première, dans l'historique rendu du plus récent au plus ancien", () => {
    expect(["rev-a", "rev-b", "rev-c"].map((id) => rangRevision(historique, id))).toEqual([1, 2, 3]);
  });
  it("une révision absente de l'historique n'a pas de rang inventé ; une date illisible reste telle quelle", () => {
    expect(rangRevision(historique, "ailleurs")).toBeNull();
    expect(dateRevision("pas une date")).toBe("pas une date");
  });
});
