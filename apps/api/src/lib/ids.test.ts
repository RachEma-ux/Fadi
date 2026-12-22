import { describe, expect, it } from "vitest";
import { idDeDemande } from "./ids.js";

describe("identifiant d'une demande de création", () => {
  it("même portée et même clé : même identifiant ; sinon un autre", () => {
    const id = idDeDemande("gdzone", "espace-1", "demande-0001");
    expect(id).toMatch(/^gdzone_[0-9a-f]{36}$/);
    expect(idDeDemande("gdzone", "espace-1", "demande-0001")).toBe(id);
    for (const autre of [idDeDemande("gdzone", "espace-2", "demande-0001"), idDeDemande("gdcol", "espace-1", "demande-0001"), idDeDemande("gdzone", "espace-1", "demande-0002")]) expect(autre).not.toBe(id);
  });
  it("sans clé, ou clé illisible : un identifiant neuf à chaque fois", () => {
    for (const cle of [undefined, "", "court", "a b c d e f g h", "x".repeat(101)]) expect(idDeDemande("gdzone", "e", cle)).not.toBe(idDeDemande("gdzone", "e", cle));
  });
});
