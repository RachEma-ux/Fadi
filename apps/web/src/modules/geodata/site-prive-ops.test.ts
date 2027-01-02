// Site de projet (SU-3) : opérations pures du volet et preuve statique que le fichier KML / KMZ ne quitte pas le navigateur.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validerSitePrive } from "@parcours/geodata-model";
import dico from "../../lib/i18n/en.json";
import { Traducteur } from "../../lib/i18n/traduire";
import { libelleForme } from "./panneaux/travail";
import { hauteurMasquee, avertissementsConfidentialite, cadrageInitialRenonce, cibleSiteOuvert, compteRenduKml, empriseACadrer, empriseAjoutCouche, empriseCadrageInitial, geometrieDEmplacement, geometrieDeTrace, geometrieDeZone, perimetresDeSaisie, phrasePlaceSite, saisiesDe, ZOOM_CADRAGE_SITE } from "./site-prive-ops";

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
    expect(appels).toEqual(["activerSite", "creerSite", "desactiverSites", "emplacements", "modifierSite", "sites", "sitesZones", "supprimerSite"]);
    expect(volet).toContain("const corps = { nom: edition.nom, origine: edition.origine, geometrie: edition.geometrie, perimetres: perimetresLus.perimetres };");
  });

  it("cadrage : la carte se cadre sur l'emprise du contour lu ou activé ; sans géométrie, elle ne bouge pas", () => {
    // Petite parcelle quelconque (quatre sommets, environ 40 m de côté) : invisible tant que la carte n'y est pas cadrée.
    const g = { repere: "geographic" as const, type: "Polygon" as const, coordinates: [[[10, 20], [10.0004, 20], [10.0004, 20.0003], [10, 20.0003], [10, 20]] as [number, number][]] };
    expect(empriseACadrer(g)).toEqual([10, 20, 10.0004, 20.0003]);
    expect(empriseACadrer(geometrieDEmplacement({ longitude: 3, latitude: 4 }))).toEqual([3, 4, 3, 4]);
    expect(empriseACadrer(null)).toBeNull();
    const volet = readFileSync(new URL("./panneaux/SitePrive.tsx", import.meta.url), "utf8");
    // Lecture d'un fichier, choix d'un polygone, activation : trois cadrages, en plus de l'ouverture d'un site.
    expect(volet.match(/if \(emprise\) p\.onCentrer\(emprise\);/g)).toHaveLength(2);
    // L'activation ne cadre qu'une fois la liste relue affichée (`relirePuisCadrer`, éprouvé dans derniere-lecture.test.ts).
    expect(volet).toContain("else await relirePuisCadrer(charger, () => p.onCentrer(empriseSite(s.geometrie)));");
    expect(volet.match(/p\.onCentrer\(empriseSite\(s\.geometrie\)\)/g)).toHaveLength(2);
  });

  it("premier affichage de la Carte avec un site actif : un seul cadrage, après la dernière carte, jamais contre une adresse de vue", () => {
    const site = { geometrie: { repere: "geographic" as const, type: "Polygon" as const, coordinates: [[[10, 20], [10.0004, 20], [10.0004, 20.0003], [10, 20.0003], [10, 20]] as [number, number][]] } };
    const base = { dejaCadre: false, vue: "libre" as const, onglet: "cartes", moteurPret: true, site };
    expect(empriseCadrageInitial(base)).toEqual([10, 20, 10.0004, 20.0003]);
    expect(empriseCadrageInitial({ ...base, dejaCadre: true })).toBeNull();
    expect(empriseCadrageInitial({ ...base, vue: "attente" })).toBeNull();
    expect(empriseCadrageInitial({ ...base, vue: "adresse" })).toBeNull();
    expect(empriseCadrageInitial({ ...base, onglet: "source" })).toBeNull();
    expect(empriseCadrageInitial({ ...base, moteurPret: false })).toBeNull();
    expect(empriseCadrageInitial({ ...base, site: null })).toBeNull();
    // X-263 : carte déplacée ou zoomée par la personne avant l'arrivée du site → sa vue est gardée.
    expect(empriseCadrageInitial({ ...base, deplaceeParPersonne: true })).toBeNull();
    expect(empriseCadrageInitial({ ...base, deplaceeParPersonne: false })).toEqual([10, 20, 10.0004, 20.0003]);
    // Quitter la Carte avant le cadrage y renonce : le retour rétablit la caméra publique (recette geodata-source-contexte).
    expect(cadrageInitialRenonce("source")).toBe(true);
    expect(cadrageInitialRenonce("cartes")).toBe(false);
    const page = readFileSync(new URL("./PageGeoData.tsx", import.meta.url), "utf8");
    expect(page).toContain("moteur.current.allerA({ emprise: e, zoomMax: ZOOM_CADRAGE_SITE });");
    expect(page).toContain('void ouvrirCarte(derniere, true).finally(() => setVueInitiale("libre"));');
    expect(page).toContain('if (adresse) { setVueInitiale("adresse"); void ouvrirAdresse(adresse); }');
  });

  it("un cadrage sur un site va jusqu'au zoom des tuiles : au zoom 13 commun, une parcelle de 40 m ne couvre que quelques pixels", () => {
    expect(ZOOM_CADRAGE_SITE).toBe(18);
    const moteur = readFileSync(new URL("./carte/moteur-maplibre.ts", import.meta.url), "utf8");
    expect(moteur).toContain("maxZoom: cible.zoomMax ?? 13");
    const page = readFileSync(new URL("./PageGeoData.tsx", import.meta.url), "utf8");
    // Volet du site : lecture du fichier, choix des polygones, activation et ouverture passent par ce cadrage.
    expect(page).toContain("moteur.current?.allerA({ emprise: e, zoomMax: ZOOM_CADRAGE_SITE,");
  });

  it("au téléphone, le site se cadre au-dessus du volet qui couvre le bas de la carte", () => {
    const carte = { left: 0, right: 390, top: 105, bottom: 844 };
    expect(hauteurMasquee(carte, { left: 0, right: 390, top: 322, bottom: 844 })).toBe(522);
    expect(hauteurMasquee(carte, { left: 0, right: 390, top: 130, bottom: 844 })).toBe(619);
    expect(hauteurMasquee({ ...carte, right: 920 }, { left: 920, right: 1280, top: 105, bottom: 844 })).toBe(0);
    expect(hauteurMasquee(carte, undefined)).toBe(0);
  });

  it("menu Sites : un site ouvert avec une zone se cadre sur son emprise jusqu'au zoom du site, sinon sur sa position", () => {
    const anneau = [[10, 20], [10.0004, 20], [10.0004, 20.0003], [10, 20.0003], [10, 20]] as [number, number][];
    expect(cibleSiteOuvert({ zone: { anneau }, parcelle: null, position: null })).toEqual({ emprise: [10, 20, 10.0004, 20.0003], zoomMax: ZOOM_CADRAGE_SITE });
    const position = { longitude: 10.0002, latitude: 20.0001 };
    expect(cibleSiteOuvert({ zone: null, parcelle: null, position })).toEqual({ lon: 10.0002, lat: 20.0001, zoom: 17 });
    // Parcelle cadastrale : la position calculée depuis son contour converti fait foi, comme avant.
    expect(cibleSiteOuvert({ zone: { anneau }, parcelle: {}, position })).toEqual({ lon: 10.0002, lat: 20.0001, zoom: 17 });
    expect(cibleSiteOuvert({ zone: null, parcelle: null, position: null })).toBeNull();
    const bouton = readFileSync(new URL("./panneaux/BoutonSites.tsx", import.meta.url), "utf8");
    expect(bouton).toContain("const cible = cibleSiteOuvert(s);");
  });

  it("F9-010 : le premier ajout de couche ne recadre que si aucun site, aucune adresse ni geste de la personne ne tient la vue", () => {
    const emprise: [number, number, number, number] = [-10, -5, 10, 5];
    const libre = { emprise, premiereCouche: true, siteActif: false, vueTenue: false };
    expect(empriseAjoutCouche(libre)).toEqual(emprise);
    expect(empriseAjoutCouche({ ...libre, siteActif: true })).toBeNull();
    expect(empriseAjoutCouche({ ...libre, vueTenue: true })).toBeNull();
    expect(empriseAjoutCouche({ ...libre, premiereCouche: false })).toBeNull();
    expect(empriseAjoutCouche({ ...libre, emprise: null })).toBeNull();
    const page = readFileSync(new URL("./PageGeoData.tsx", import.meta.url), "utf8");
    expect(page).toContain("siteActif: sitePriveActif, vueTenue: deplaceeParPersonne.current || vueInitiale === \"adresse\"");
    expect(page).not.toContain("if (e && !composition.couches.length) moteur.current?.allerA");
    const moteur = readFileSync(new URL("./carte/moteur-maplibre.ts", import.meta.url), "utf8");
    expect(moteur).toContain("\"originalEvent\" in e && !!(e as { originalEvent?: unknown }).originalEvent");
  });

  it("(A05) place du site : quatre phrases, l'écart n'est jamais arrondi à rien, et le nom de la zone reste tel quel en anglais", () => {
    const zone = { id: "z", nom: "Îlot Nord" }, t = new Traducteur(dico as Record<string, string>), dite = (p: Parameters<typeof phrasePlaceSite>[0]) => t.traduire(phrasePlaceSite(p));
    expect(phrasePlaceSite({ etat: "partiel", zone, partHors: 0.316, autresZones: false })).toBe("En partie hors de la zone «\u00a0Îlot Nord\u00a0» : 32 % de sa surface en dehors.");
    expect(phrasePlaceSite({ etat: "partiel", zone, partHors: 0.5, autresZones: true })).toBe("En partie hors de la zone «\u00a0Îlot Nord\u00a0» : 50 % de sa surface en dehors, mais dans vos autres zones.");
    expect(dite({ etat: "sans-zone" })).toBe("No study zone to compare this site with.");
    expect(dite({ etat: "dedans", zone })).toBe("Inside the zone “Îlot Nord”.");
    expect(dite({ etat: "partiel", zone, partHors: 0.316, autresZones: false })).toBe("Partly outside the zone “Îlot Nord”: 32% of its area outside.");
    expect(dite({ etat: "partiel", zone, partHors: 0.5, autresZones: true })).toBe("Partly outside the zone “Îlot Nord”: 50% of its area outside, but in your other zones.");
    expect(dite({ etat: "partiel", zone, partHors: 0.0004, autresZones: false })).toBe("Partly outside the zone “Îlot Nord”: less than 1% of its area outside.");
    expect(dite({ etat: "partiel", zone, partHors: 0.9996, autresZones: false })).toBe("Partly outside the zone “Îlot Nord”: more than 99% of its area outside.");
    expect(dite({ etat: "hors", zone, distanceM: 0 })).toBe("Outside your study zones; the nearest is “Îlot Nord”, less than 1 m away.");
    expect(dite({ etat: "hors", zone, distanceM: 340.2 })).toBe("Outside your study zones; the nearest is “Îlot Nord”, 340 m away.");
    expect(dite({ etat: "hors", zone, distanceM: 1234 })).toBe("Outside your study zones; the nearest is “Îlot Nord”, 1.23 km away.");
  });

  it("(A04) dimensions d'une zone, lues dans les deux langues", () => {
    const t = new Traducteur(dico as Record<string, string>), centre = { lon: 0, lat: 0 };
    const cercle = `Zone d'étude · ${libelleForme({ type: "cercle", centre, rayonM: 1250.5 })} · révision 1 · 4,91 km²`;
    const rectangle = `Zone d'étude · ${libelleForme({ type: "rectangle", centre, estOuestM: 180, nordSudM: 120 })} · révision 1 · 2,16 ha`;
    expect(rectangle).toBe("Zone d'étude · rectangle, 180 m est-ouest par 120 m nord-sud · révision 1 · 2,16 ha");
    expect([t.traduire(cercle), t.traduire(rectangle)]).toEqual([
      "Study zone · circle, radius 1,250.50 m · revision 1 · 4.91 km²", "Study zone · rectangle, 180 m east-west by 120 m north-south · revision 1 · 2.16 ha"]);
  });
});
