import { describe, expect, it } from "vitest";
import { demandeDifferente, empreinteDeDemande, idDeDemande, newUuidV7, RE_UUID } from "./ids.js";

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

describe("contenu d'une demande de création", () => {
  it("même clé : le même contenu se reconnaît, un autre se refuse ; l'empreinte dépend de la clé", () => {
    const e = empreinteDeDemande("demande-0001", { nom: "A", vue: { x: 1, y: [1, 2] } });
    expect(demandeDifferente(e, empreinteDeDemande("demande-0001", { vue: { y: [1, 2], x: 1 }, nom: "A" }))).toBe(false);
    expect(demandeDifferente(e, empreinteDeDemande("demande-0001", { nom: "A", vue: { x: 1, y: [2, 1] } }))).toBe(true);
    expect(empreinteDeDemande("demande-0002", { nom: "A", vue: { x: 1, y: [1, 2] } })).not.toBe(e);
  });
  it("sans clé, rien n'est gardé ; un objet sans empreinte n'est pas mis en doute", () => {
    expect(empreinteDeDemande(undefined, {})).toBeNull();
    expect(empreinteDeDemande("court", {})).toBeNull();
    expect(demandeDifferente(null, empreinteDeDemande("demande-0001", {}))).toBe(false);
  });
});

describe("UUIDv7", () => {
  it("porte la version 7, la variante RFC et l'horodatage en tête", () => {
    const t = Date.UTC(2026, 11, 22, 4, 30);
    const u = newUuidV7(t);
    expect(u).toMatch(RE_UUID);
    expect(u[14]).toBe("7");
    expect("89ab").toContain(u[19]);
    expect(parseInt(u.replace(/-/g, "").slice(0, 12), 16)).toBe(t);
  });
  it("se trie dans l'ordre de création et ne se répète pas", () => {
    const a = newUuidV7(1_000), b = newUuidV7(2_000);
    expect(a < b).toBe(true);
    expect(new Set(Array.from({ length: 1000 }, () => newUuidV7(5_000))).size).toBe(1000);
  });
});
