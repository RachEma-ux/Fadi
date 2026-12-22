import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DROITS_IMPORT_PERSONNEL } from "@parcours/geodata-model";
import { api, ErreurGeoData, type FormatExportTerrain, type JeuTerrainRecu, type ZoneRecue } from "../../client";
import en from "../../../../lib/i18n/en.json";
import { Traducteur } from "../../../../lib/i18n/traduire";
import { ExportRelief } from "./ExportRelief";
import { ATTENTES, couvertureZone, demandeExport, LIBELLES_FORMAT, lignesExport, lireSuivi, metres, motifErreurExport, motifExport, nomFichierRelief, tailleFichier, TITRES_SUIVI } from "./export-relief-ops";

// Données fictives.
const carre = (o: number, s: number, e: number, n: number) => ({ type: "Polygon", coordinates: [[[o, s], [e, s], [e, n], [o, n], [o, s]]] });
const jeu = { versionId: "v1", cle: "chemin-du-temoin-12", titre: "Levé du chemin du Témoin 12", produit: "MNT", pas: { metres: 0.5, declare: { valeur: 0.5, unite: "m" } },
  licence: { nom: "Licence témoin", url: null }, attribution: "Bureau témoin", referenceVerticale: { statut: "declaree", libelle: "Système témoin", code: "EPSG:5728" },
  couverture: carre(6, 46, 7, 47), droits: DROITS_IMPORT_PERSONNEL } as unknown as JeuTerrainRecu;
const zone = { id: "z1", nature: "zone", nom: "Parcelle témoin", geometrie: carre(6.2, 46.2, 6.3, 46.4) } as unknown as ZoneRecue;
const dico = new Traducteur(en as Record<string, string>), t = (s: string) => dico.traduire(s);

describe("B6 · exporter le relief", () => {
  it("dit avant le clic la zone, la source, la résolution, la licence et le système de hauteur", () => {
    const valeurs = Object.fromEntries(lignesExport(jeu, zone).map(l => [l.libelle, l.valeur]));
    expect(valeurs).toEqual({ Zone: "Parcelle témoin", Source: "Levé du chemin du Témoin 12", Produit: "MNT (terrain nu)", "Résolution": "0,50 m",
      "Système de hauteur": "Système témoin (EPSG:5728)", Licence: "Licence témoin", Attribution: "Bureau témoin", "Couverture de la zone": "Non évalué" });
    const vide = { ...jeu, pas: { ...jeu.pas, metres: NaN }, licence: { nom: " ", url: null }, attribution: "", referenceVerticale: { statut: "non-declaree" } } as unknown as JeuTerrainRecu;
    for (const l of lignesExport(vide, zone).filter(x => ["Résolution", "Système de hauteur", "Licence", "Attribution"].includes(x.libelle))) expect(l).toMatchObject({ valeur: "Non évalué", libre: false });
  });
  it("n'affirme jamais une couverture complète", () => {
    expect(couvertureZone(jeu, zone)).toBe("non-evaluee");
    expect(couvertureZone(jeu, { ...zone, geometrie: carre(6.9, 46.2, 7.1, 46.4) })).toBe("partielle");
    expect(couvertureZone(jeu, { ...zone, geometrie: carre(8, 46, 9, 47) })).toBe("hors");
  });
  it("dit pourquoi la demande ne peut pas partir", () => {
    expect(motifExport(jeu, zone, "geotiff", null)).toBeNull();
    expect(motifExport(jeu, undefined, "geotiff", null)).toBe("Choisissez une zone.");
    expect(motifExport(jeu, zone, "courbes-dxf", null)).toMatch(/Aucune courbe/);
    expect(motifExport({ ...jeu, acces: "a-la-demande" }, zone, "geotiff", null)).toMatch(/fond mondial/);
    expect(motifExport({ ...jeu, droits: { ...DROITS_IMPORT_PERSONNEL, export: "refuse" } }, zone, "geotiff", null)).toMatch(/refusé par les conditions/);
    expect(motifExport({ ...jeu, droits: { ...DROITS_IMPORT_PERSONNEL, telechargement: "inconnu" } }, zone, "geotiff", null)).toMatch(/non qualifié/);
    expect(motifExport(jeu, { ...zone, geometrie: carre(8, 46, 9, 47) }, "geotiff", null)).toMatch(/ne couvre pas/);
  });
  it("demande le rectangle de la zone ; l'équidistance pour les courbes seulement", () => {
    expect(demandeExport(jeu, zone, "geotiff", 5)).toEqual({ versionId: "v1", format: "geotiff", emprise: [6.2, 46.2, 6.3, 46.4] });
    expect(demandeExport(jeu, zone, "courbes-dxf", 5)).toMatchObject({ equidistance: 5 });
  });
  it("une demande que personne n'a prise attend ; le suivi s'arrête de lui-même", () => {
    expect(TITRES_SUIVI[lireSuivi({ etat: "en_attente" })]).toBe("En attente du service d'export");
    expect(lireSuivi({ etat: "en_attente", enPreparation: true })).toBe("preparation");
    expect(lireSuivi({ etat: "pret", enPreparation: false })).toBe("pret");
    expect(ATTENTES.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(120_000);
  });
  it("le nom du fichier ne situe pas la parcelle", () => {
    expect(nomFichierRelief("geotiff", "chemin-du-temoin-12-mnt.tif")).toBe("relief-altitude.tif");
    expect(nomFichierRelief("courbes-dxf", null)).toBe("relief-courbes.dxf");
    expect(nomFichierRelief("courbes-dxf", "relief-mnt-courbes-0.5m.dxf")).toBe("relief-mnt-courbes-0.5m.dxf");
  });
  it("tailles et longueurs", () => {
    expect([tailleFichier(null), tailleFichier(12), tailleFichier(2_340_000)]).toEqual([null, "Taille du fichier : 1 Ko", "Taille du fichier : 2,3 Mo"]);
    expect([metres(10), metres(0.5), metres(2.5)]).toEqual(["10 m", "0,50 m", "2,5 m"]);
    expect([t("Taille du fichier : 2,3 Mo"), t("Taille du fichier : 12 Ko"), t("Zone à choisir")]).toEqual(["File size: 2.3 MB", "File size: 12 KB", "Zone to choose"]);
  });
  it("chaque phrase a son anglais, aucun code n'est montré", () => {
    const phrases: string[] = [...Object.values(TITRES_SUIVI), ...Object.values(LIBELLES_FORMAT)];
    for (const moment of ["demande", "suivi", "fichier"] as const) for (const statut of [0, 400, 403, 404, 409, 410, 413, 422, 500]) phrases.push(motifErreurExport(new ErreurGeoData(statut, "code_interne", "brut"), moment));
    for (const p of phrases) { expect(p).not.toMatch(/_|brut/); expect(t(p), p).not.toBe(p); }
  });
  it("section pliée : bouton actif seulement si tout est prêt, aucune demande à l'affichage", () => {
    const demander = vi.spyOn(api, "demanderExportTerrain"), lire = vi.spyOn(api, "exportTerrain");
    const rendre = (zoneActiveId: string | null, zones = [zone]) => renderToStaticMarkup(createElement(ExportRelief, { jeu, equidistances: [5], zones, zoneActiveId }));
    expect(rendre("z1")).toMatch(/^<details(?![^>]*\sopen)/);
    expect(rendre("z1")).toMatch(/<button type="button" aria-busy="false" data-gd-export-relief-demander="">/);
    expect(rendre(null)).toMatch(/Choisissez une zone\..*<button type="button" disabled=""/);
    expect(rendre("z1")).toMatch(/Ce fichier contient la position de la zone\..*data-gd-export-relief-demander/);
    expect(rendre(null, [])).toContain("Aucune zone enregistrée");
    const html = rendre("z1");
    for (const m of html.matchAll(/<(?:dt|p|span|dd|legend)[^>]*>([^<]*[a-zà-ÿ]{3}[^<]*)</g)) {
      if (m[0].includes('translate="no"') || m[1] === "Attribution" || m[1] === "Licence") continue;
      const s = m[1]!.replaceAll("&#x27;", "'").trim();
      expect(s in en || (Object.keys(LIBELLES_FORMAT) as FormatExportTerrain[]).some(f => LIBELLES_FORMAT[f] === s), s).toBe(true);
    }
    expect(demander).not.toHaveBeenCalled();
    expect(lire).not.toHaveBeenCalled();
  });
});
