import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { coucheEmployable, MobiliteServices, texteValeur, type CoucheCatalogue } from "./MobiliteServices";

const couche = (change: Partial<CoucheCatalogue> = {}, version: Partial<CoucheCatalogue["version"]> = {}): CoucheCatalogue => ({
  id: "e", titre: "Équipements", typeGeometrie: "point", proprietesExposees: ["categorie", "portee_service"],
  ...change, version: { periode: "2025", synthetique: false, qualification: { etat: "qualifiee" }, ...version },
});

describe("MobiliteServices", () => {
  it("ne retient que les couches qualifiées, datées, non synthétiques et au profil publié", () => {
    const champs = ["categorie", "portee_service"];
    expect(coucheEmployable(couche(), "point", champs)).toBe(true);
    expect(coucheEmployable(couche({}, { qualification: { etat: "provisoire" } }), "point", champs)).toBe(false);
    expect(coucheEmployable(couche({}, { periode: null }), "point", champs)).toBe(false);
    expect(coucheEmployable(couche({}, { periode: "  " }), "point", champs)).toBe(false);
    expect(coucheEmployable(couche({}, { synthetique: true }), "point", champs)).toBe(false);
    expect(coucheEmployable(couche({ proprietesExposees: ["categorie"] }), "point", champs)).toBe(false);
    expect(coucheEmployable(couche({ proprietesExposees: null }), "point", champs)).toBe(false);
    expect(coucheEmployable(couche(), "ligne", champs)).toBe(false);
  });

  it("écrit les mètres et les secondes rendus par la route", () => {
    expect(texteValeur(60, "m")).toMatch(/^60 m$/);
    expect(texteValeur(750, "s")).toBe("12 min 30 s");
    expect(texteValeur(45, "s")).toBe("45 s");
  });

  it("charge le catalogue avant toute saisie et déclare les isochrones non évaluées", () => {
    const trajet = renderToStaticMarkup(<MobiliteServices selectionContexte={null} offreSeule={false} />);
    expect(trajet).toContain("Chargement des sources…");
    expect(trajet).toContain("Non évalué : aucune méthode surfacique qualifiée.");
    expect(trajet).not.toContain("<form");
    const offre = renderToStaticMarkup(<MobiliteServices selectionContexte={null} offreSeule />);
    expect(offre).toContain("Offre de services");
    expect(offre).not.toContain("Isochrones");
  });
});
