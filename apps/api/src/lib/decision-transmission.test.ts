import { describe, expect, it } from "vitest";
import { lireDecisionTransmission } from "./decision-transmission.js";

const refus = (corps: unknown) => { const r = lireDecisionTransmission(corps); return r.ok ? null : [r.refus.statut, r.refus.code]; };

describe("décision sur une transmission (Studio 05 et 06)", () => {
  it("refuser ou retirer demande un motif : absent, nul ou blanc, il est réclamé", () => {
    for (const corps of [{ etat: "retiree" }, { etat: "retiree", motif: null }, { etat: "retiree", motif: "" }, { etat: "retiree", motif: " \n " },
      { etat: "retiree", motif: "\u200b\u200b" }, { etat: "retiree", motif: "\u3164" }, { etat: "retiree", motif: "\u2800 \u00ad" }]) {
      expect(refus(corps)).toEqual([422, "reason_required"]);
    }
    expect(lireDecisionTransmission({ etat: "retiree", motif: "  Source à requalifier. " })).toEqual({ ok: true, decision: { etat: "retiree", motif: "Source à requalifier." } });
  });

  it("refuse un caractère de contrôle ou un signe qui retourne le texte, garde les accents et les retours à la ligne", () => {
    for (const etat of ["retiree", "approuvee"]) for (const motif of ["Prix\u0000 à revoir", "\u0000", "Prix \u202e à revoir"]) {
      expect(refus({ etat, motif })).toEqual([400, "invalid_input"]);
    }
    expect(lireDecisionTransmission({ etat: "retiree", motif: "Été :\nà revoir 👩‍🔧" })).toMatchObject({ ok: true, decision: { motif: "Été :\nà revoir 👩‍🔧" } });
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
