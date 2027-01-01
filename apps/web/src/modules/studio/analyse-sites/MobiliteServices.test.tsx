import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { coucheEmployable, lireCoordonnee, MobiliteServices, texteValeur, type CoucheCatalogue } from "./MobiliteServices";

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

  it("lit une coordonnée avec une virgule ou un point, et refuse ce qui n'est pas sur le globe", () => {
    for (const t of ["6,63", "6.63", " 6,63 "]) expect(lireCoordonnee(t, 180)).toBe(6.63);
    expect([lireCoordonnee("-105,1786", 180), lireCoordonnee("\u22128", 90), lireCoordonnee("0", 90)]).toEqual([-105.1786, -8, 0]);
    for (const t of ["", "6,6,3", "1 000", "nord", "1e2"]) expect(lireCoordonnee(t, 90), t).toBe("illisible");
    for (const t of ["90,1", "-90.1", "1000"]) expect(lireCoordonnee(t, 90), t).toBe("hors-globe");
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

  it("motif plié de la maquette validée : sections pliées par défaut avec leur résumé d’une ligne", () => {
    const trajet = renderToStaticMarkup(<MobiliteServices selectionContexte={null} offreSeule={false} />);
    expect(trajet.match(/<details class="as-section-pliee">/g)).toHaveLength(3);
    expect(trajet).not.toMatch(/<details[^>]* open/);
    expect(trajet).toMatch(/<summary><svg[^>]*>.*?<\/svg><span class="as-section-titre">Paramètres du calcul<\/span><span class="as-section-ligne">Chargement des sources…<\/span><\/summary>/);
    expect(trajet).toMatch(/<summary><svg[^>]*>.*?<\/svg><span class="as-section-titre">Résultat<\/span><span class="as-section-ligne">Aucun calcul pour l’instant\.<\/span><\/summary>/);
    expect(trajet).toMatch(/<summary><svg[^>]*>.*?<\/svg><span class="as-section-titre">Isochrones<\/span><span class="as-section-ligne">Non évalué<\/span><\/summary>/);
    const offre = renderToStaticMarkup(<MobiliteServices selectionContexte={null} offreSeule />);
    expect(offre.match(/<details class="as-section-pliee">/g)).toHaveLength(2);
  });
});
