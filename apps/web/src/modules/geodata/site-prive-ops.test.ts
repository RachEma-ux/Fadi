// Site de projet (SU-3) : opérations pures du volet et preuve statique que le fichier KML / KMZ ne quitte pas le navigateur.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validerSitePrive } from "@parcours/geodata-model";
import { avertissementsConfidentialite, compteRenduKml, geometrieDEmplacement, geometrieDeTrace, geometrieDeZone, perimetresDeSaisie, saisiesDe } from "./site-prive-ops";

describe("Site de projet — opérations pures (SU-3)", () => {
  it("périmètres : vide = non défini (jamais zéro), virgule décimale, zéro ou texte refusé en nommant l'échelle ; aller-retour de saisie", () => {
    const r = perimetresDeSaisie({ local: "250,5", urbain: "", territorial: " 12 000 ", regional: "" });
    expect(r).toEqual({ ok: true, perimetres: [{ echelle: "local", rayonM: 250.5 }, { echelle: "urbain", rayonM: null }, { echelle: "territorial", rayonM: 12000 }, { echelle: "regional", rayonM: null }] });
    expect(perimetresDeSaisie({ local: "0", urbain: "", territorial: "", regional: "" })).toEqual({ ok: false, echelle: "local" });
    expect(perimetresDeSaisie({ local: "", urbain: "abc", territorial: "", regional: "" })).toEqual({ ok: false, echelle: "urbain" });
    if (r.ok) expect(saisiesDe(r.perimetres)).toEqual({ local: "250,5", urbain: "", territorial: "12000", regional: "" });
  });

  it("géométries : tracé refermé, zone polygonale reprise, emplacement en point ; toutes taguées geographic et valides pour l'API", () => {
    const t = geometrieDeTrace([[0, 0], [0.001, 0], [0.001, 0.001]])!;
    expect(t.coordinates).toEqual([[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0]]]);
    expect(geometrieDeTrace([[0, 0], [1, 1]])).toBeNull();
    expect(validerSitePrive({ nom: "S", origine: "dessin", geometrie: t }).ok).toBe(true);
    const z = geometrieDeZone({ type: "Polygon", coordinates: t.coordinates });
    expect(z?.repere).toBe("geographic");
    expect(geometrieDeZone({ type: "Point", coordinates: [0, 0] })).toBeNull();
    expect(validerSitePrive({ nom: "S", origine: "emplacement", geometrie: geometrieDEmplacement({ longitude: 0.5, latitude: 0.5 }) }).ok).toBe(true);
  });

  it("compte rendu de lecture : polygones toujours, écarts seulement s'il y en a ; avertissements : garanti et non garanti", () => {
    const l = { nom: "K", polygones: [], ecartes: { lignes: 2, points: 0, superpositions: 0, modeles3d: 0, trajets: 0, altitudesEcartees: false } };
    expect(compteRenduKml(l)).toEqual([{ libelle: "Polygones lus", nombre: 0 }, { libelle: "Lignes écartées", nombre: 2 }]);
    expect(avertissementsConfidentialite({ actif: true, fondExterne: true })).toHaveLength(3);
    expect(avertissementsConfidentialite({ actif: false, fondExterne: false })[0]).toMatch(/jamais envoyé/);
  });

  it("le fichier KML / KMZ ne quitte pas le navigateur : lu par le lecteur pur seulement, seule la géométrie va à l'API", () => {
    const volet = readFileSync(new URL("./panneaux/SitePrive.tsx", import.meta.url), "utf8");
    // Le fichier choisi n'est lu qu'une fois, par le lecteur pur, jamais transmis.
    expect([...volet.matchAll(/arrayBuffer\(\)/g)]).toHaveLength(1);
    expect(volet).toContain("lireFichierKmlSite(new Uint8Array(await f.arrayBuffer()))");
    // Appels à l'API depuis le volet : les sites et les emplacements, jamais un dépôt de fichier.
    const appels = [...new Set([...volet.matchAll(/api\.(\w+)\(/g)].map((m) => m[1]))].sort();
    expect(appels).toEqual(["activerSite", "creerSite", "desactiverSites", "emplacements", "modifierSite", "sites", "supprimerSite"]);
    expect(volet).toContain("const corps = { nom: edition.nom, origine: edition.origine, geometrie: edition.geometrie, perimetres: perimetresLus.perimetres };");
  });
});
