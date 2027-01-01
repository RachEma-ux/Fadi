import { describe, expect, it } from "vitest";
import { delaiDemande } from "./api";

describe("délai demandé par le serveur", () => {
  it("lit des secondes, et n'invente rien d'un texte illisible", () => {
    expect(delaiDemande("40")).toBe(40);
    expect(delaiDemande("0")).toBe(0);
    for (const v of [null, "", "-1", "1.5", "Wed, 21 Oct 2026 07:28:00 GMT"]) expect(delaiDemande(v)).toBeNull();
  });
});
