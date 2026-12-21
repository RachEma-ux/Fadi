import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cadreFlux, indicateursFlux } from "./flux";
import { MESSAGES_FLUX } from "./messages";
import dicoEn from "../../../../lib/i18n/en.json";
import { definirTraducteurInterface } from "../../../../lib/i18n";
import { Traducteur } from "../../../../lib/i18n/traduire";

// D-163 : l'anglais des gabarits chiffrés vient de en.json, chargé au démarrage de l'interface (`demarrerLangue`).
beforeAll(() => definirTraducteurInterface(new Traducteur(dicoEn as Record<string, string>)));
afterAll(() => definirTraducteurInterface(null));

describe("flux (relecture ECO-L07)", () => {
  it("accorde l'horizon d'une période au singulier par son propre gabarit", () => {
    expect(cadreFlux("annee", 1, "20.12.2026", "fr")).toBe("Pas : année ; Horizon : 1 période ; Période 0 : 20.12.2026 (date de référence)");
    expect(cadreFlux("annee", 1, null, "en")).toBe("Step: year; Horizon: 1 period; Period 0: reference date not declared");
    expect(cadreFlux("mois", 2, null, "fr")).toBe("Pas : mois ; Horizon : 2 périodes ; Période 0 : date de référence non déclarée");
  });

  it("donne un motif dédié quand il y a moins de deux périodes", () => {
    const f = { ok: true as const, pas: "annee" as const, horizon: 0, periodes: [{ periode: 0, sorties: 100, entrees: 0, solde: -100, cumul: -100 }], incomplets: [] };
    expect(indicateursFlux(f, "XTS", { tauxPourcent: 5, justification: "Test", auteur: "r" }, [])).toEqual({
      van: null, tri: null, motifVan: MESSAGES_FLUX.deuxPeriodes, motifTri: MESSAGES_FLUX.deuxPeriodes,
    });
  });

  it("un scénario sans poste compté reçoit son propre motif, jamais une VAN nulle (revue D #881)", () => {
    expect(indicateursFlux({ ok: false, motif: "aucun-poste" }, "XTS", { tauxPourcent: 5, justification: "Test", auteur: "r" }, [])).toEqual({
      van: null, tri: null, motifVan: MESSAGES_FLUX.aucunPoste, motifTri: MESSAGES_FLUX.aucunPoste,
    });
  });
});
