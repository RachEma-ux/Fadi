import { describe, expect, it } from "vitest";
import { lireDecisionTransmission } from "./decision-transmission.js";

const refus = (corps: unknown) => { const r = lireDecisionTransmission(corps); return r.ok ? null : [r.refus.statut, r.refus.code]; };

describe("décision sur une transmission (Studio 05 et 06)", () => {
  it("refuser ou retirer demande un motif : absent, nul ou blanc, il est réclamé", () => {
    for (const corps of [{ etat: "retiree" }, { etat: "retiree", motif: null }, { etat: "retiree", motif: "" }, { etat: "retiree", motif: " \n " }]) {
      expect(refus(corps)).toEqual([422, "reason_required"]);
    }
    expect(lireDecisionTransmission({ etat: "retiree", motif: "  Source à requalifier. " })).toEqual({ ok: true, decision: { etat: "retiree", motif: "Source à requalifier." } });
  });

  it("approuver se fait avec ou sans motif", () => {
    expect(lireDecisionTransmission({ etat: "approuvee", motif: null })).toEqual({ ok: true, decision: { etat: "approuvee", motif: null } });
    expect(lireDecisionTransmission({ etat: "approuvee", motif: "Relu." })).toEqual({ ok: true, decision: { etat: "approuvee", motif: "Relu." } });
  });

  it("une demande mal formée reste une demande invalide", () => {
    for (const corps of [null, {}, { etat: "perimee", motif: null }, { etat: "approuvee" }, { etat: "approuvee", motif: " " }, { etat: "retiree", motif: "x".repeat(2001) }, { etat: "retiree", motif: null, id: "1" }]) {
      expect(refus(corps)).toEqual([400, "invalid_input"]);
    }
  });
});
