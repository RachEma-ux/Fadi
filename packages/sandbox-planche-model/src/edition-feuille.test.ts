import { describe, expect, it } from "vitest";
import { deciderEmissionFeuille, lireRecuEditionFeuille, type RecuEdition } from "./edition-feuille.js";
const portee = { espace: "org1", projet: "p1", planche: "pl1", feuille: "f1" };
const A: RecuEdition = { portee, id: "edition-a", indice: "A", sha256: "a".repeat(64), tentative: "tentative-a" };

describe("C2 D6a : cohérence du reçu après émission", () => {
  it("la même tentative retourne le même reçu ; une autre tentative ne remplace pas l'indice", () => {
    expect(deciderEmissionFeuille(true, A, [A])).toEqual({ genre: "rejouer", recu: A });
    expect(deciderEmissionFeuille(true, { ...A, tentative: "tentative-b", sha256: "b".repeat(64) }, [A])).toEqual({ genre: "refus", motif: "indice-deja-emis" });
    expect(deciderEmissionFeuille(true, { ...A, sha256: "b".repeat(64) }, [A])).toEqual({ genre: "refus", motif: "tentative-differente" });
  });
  it("l'indice B et une feuille homonyme dans un autre projet ne remplacent pas A", () => {
    expect(deciderEmissionFeuille(true, { ...A, indice: " B ", tentative: "tentative-b" }, [A])).toMatchObject({ genre: "creer", candidat: { indice: "B" } });
    expect(deciderEmissionFeuille(true, { ...A, portee: { ...portee, projet: "p2" } }, [A])).toMatchObject({ genre: "creer" });
    expect(lireRecuEditionFeuille(A.id, [A], (p) => p.projet === "p1")).toBe(A);
  });
  it("retrouve un refus indifférencié après retrait de l'accès avant toute divulgation", () => {
    expect(deciderEmissionFeuille(false, A, [A])).toEqual({ genre: "refus", motif: "interdit" });
    expect(lireRecuEditionFeuille(A.id, [A], () => false)).toBeNull();
    expect(lireRecuEditionFeuille("inconnu", [A], () => true)).toBeNull();
  });
  it("aucune création avec un indice vide ou sans empreinte SHA-256", () => {
    expect(deciderEmissionFeuille(true, { ...A, indice: " " }, [])).toEqual({ genre: "refus", motif: "invalide" });
    expect(deciderEmissionFeuille(true, { ...A, sha256: "a" }, [])).toEqual({ genre: "refus", motif: "invalide" });
  });
});
