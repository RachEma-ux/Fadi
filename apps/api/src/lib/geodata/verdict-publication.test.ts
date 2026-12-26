import { describe, expect, it } from "vitest";
import { controlesManquants } from "./verdict-publication.js";

const empreinte = { conforme: true };

describe("contrôles manquants avant publication", () => {
  it("rapport réussi : rien ; rapport absent ou illisible : dit absent, jamais réussi", () => {
    expect(controlesManquants({ ok: true })).toEqual([]);
    for (const c of [null, undefined, [], {}, { ok: "true" }]) expect(controlesManquants(c)).toEqual(["controle-absent"]);
  });
  it("nomme chaque contrôle non réussi du rapport", () => {
    expect(controlesManquants({ ok: false, empreinte: { conforme: false } })).toEqual(["controle-empreinte"]);
    expect(controlesManquants({ ok: false, empreinte, validation: { diagnostics: [{ niveau: "erreur" }] } })).toEqual(["controle-contenu"]);
    expect(controlesManquants({ ok: false, empreinte, raster: { cellulesValides: 0 } })).toEqual(["controle-contenu"]);
    expect(controlesManquants({ ok: false, empreinte, codes: { doublons: [], manquants: 2 } })).toEqual(["controle-codes"]);
    expect(controlesManquants({ ok: false, empreinte, codes: { doublons: ["a"], manquants: 0 }, douars: { conforme: false } })).toEqual(["controle-codes", "controle-annexe"]);
    expect(controlesManquants({ ok: false, empreinte, prixPublies: { conforme: true, retenues: 0, erreurs: [] } })).toEqual(["controle-annexe"]);
  });
  it("échec que le rapport n'explique pas : dit tel quel", () => {
    expect(controlesManquants({ ok: false, empreinte })).toEqual(["controle-autre"]);
  });
});
