// GDE-L12b : chaque texte de Présenter › Vues a sa traduction anglaise, par le vrai traducteur.
import { describe, expect, it } from "vitest";
import en from "./en.json";
import { Traducteur } from "./traduire";
import { MESSAGES_PRESENTER, MESSAGES_VUES, MOTIFS_VUES_PROPRES } from "../../modules/studio/analyse-sites/messages";
import { remplir } from "../../modules/studio/analyse-sites/messages-recit";

const t = new Traducteur(en);

describe("GDE-L12b · Présenter › Vues en anglais", () => {
  it.each([...Object.values(MESSAGES_VUES), ...Object.values(MOTIFS_VUES_PROPRES), MESSAGES_PRESENTER.preferences]
    .filter(texte => !/\{\d\}/.test(texte)))("traduit « %s »", texte => {
    // « Source » et « Provenance » s'écrivent de même dans les deux langues : l'entrée doit exister.
    expect(t.traduire(texte) !== texte || (en as Record<string, string>)[texte] === texte).toBe(true);
  });
  it("traduit les textes composés une fois remplis", () => {
    expect(t.traduire(remplir(MESSAGES_VUES.revisionValeur, 3, 1))).toBe("3, zone revision 1");
    expect(t.traduire(remplir(MESSAGES_VUES.provenanceResume, 3, "18.12.2026"))).toBe("Revision 3, published on 18.12.2026");
    expect(t.traduire(remplir(MESSAGES_VUES.diagrammeRetenu, 3))).toBe("Selected diagram, revision 3");
    expect(t.traduire(remplir(MESSAGES_VUES.entreesPlusieurs, 3))).toBe("3 entries");
    expect(t.traduire(remplir(MESSAGES_VUES.entreesUne, 1))).toBe("1 entry");
    expect(t.traduire("Superposition, témoin · " + remplir(MESSAGES_VUES.optionRevision, 3))).toBe("Superposition, témoin · revision 3");
    expect(t.traduire("Territorial / SIG · Plan 2D")).toBe("Territorial / GIS · 2D plan");
  });
});

describe("GDE-L12c · Portfolio, diagrammes cités en anglais", () => {
  it("traduit la section et ses lignes", async () => {
    const { MESSAGES_PORTFOLIO: P } = await import("../../modules/parcours/messages");
    expect(t.traduire(P.diagrammes)).toBe("Cited GeoData diagrams");
    expect(t.traduire(remplir(P.diagrammesUn, 1))).toBe("1 diagram");
    expect(t.traduire(remplir(P.diagrammesPlusieurs, 2))).toBe("2 diagrams");
    expect(t.traduire(remplir(P.diagramme, 3, 2))).toBe("Published GeoData diagram, revision 3, zone revision 2");
    expect(t.traduire(P.diagrammesLecture)).toBe("Read-only. Revision, zone and layer rights checked each time the Portfolio opens.");
  });
});
