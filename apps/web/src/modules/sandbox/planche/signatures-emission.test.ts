import { expect, it } from "vitest";
import { motifSansPublication } from "./signatures-emission";
import type { DecisionC5, EtapeC5 } from "./planche-c3-c5-emission-client";

const signer = (etape: EtapeC5, accord = true): DecisionC5 => ({ etape, accord, auteur: "x", date: "2026-12-22T10:00:00Z" });
const tout = { verifier: true, approuver: true, publier: true };

it("nomme la première signature qui manque, un refus ou un droit perdu", () => {
  expect(motifSansPublication([], undefined)).toBe("planche.c5.manque.verifier");
  expect(motifSansPublication([signer("verifier")], tout)).toBe("planche.c5.manque.approuver");
  expect(motifSansPublication([signer("verifier"), signer("approuver")], tout)).toBe("planche.c5.manque.publier");
  expect(motifSansPublication([signer("verifier"), signer("approuver", false)], tout)).toBe("planche.c5.manque.refus");
  expect(motifSansPublication([signer("verifier")], { ...tout, verifier: false })).toBe("planche.c5.manque.droit");
  expect(motifSansPublication([signer("publier"), signer("verifier"), signer("approuver")], tout)).toBeNull();
});
