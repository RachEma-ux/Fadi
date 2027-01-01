import { describe, expect, it } from "vitest";
import { MOTIFS_ECHEC_EXPORT } from "@parcours/geodata-model";
import en from "../../lib/i18n/en.json";
import { Traducteur } from "../../lib/i18n/traduire";
import type { ExportTerrainRecu, JeuTerrainRecu } from "./client";
import { empriseAExporter, FORMATS_EXPORT_TERRAIN, refusExport, repereFichier, resumeExports, tailleEmprise, tailleFichier, texteEquidistance } from "./export-terrain-ops";

const jeu = (o: object = {}) => ({ pas: { metres: 1 }, acces: "local", droits: { export: "autorise", telechargement: "autorise" },
  couverture: { type: "MultiPolygon", coordinates: [[[[7, 47], [7.2, 47], [7.2, 47.2], [7, 47.2], [7, 47]]]] }, ...o }) as unknown as JeuTerrainRecu;
const recu = (etat: string) => ({ etat }) as ExportTerrainRecu;
const traducteur = new Traducteur(en as Record<string, string>);
const enAnglais = (s: string) => traducteur.traduire(s);

describe("Exporter ce terrain (GWS-409)", () => {
  it("droit manquant ou relief absent : un motif, sans formulaire", () => {
    expect(refusExport(null)).toMatch(/Aucun relief/);
    expect(refusExport(jeu({ acces: "a-la-demande" }))).toBeNull();
    expect(refusExport(jeu({ acces: "a-la-demande", droits: { export: "refuse", telechargement: "autorise" } }))).toMatch(/droits/);
    for (const d of [{ export: "autorise" }, { export: "inconnu", telechargement: "autorise" }, { export: "refuse", telechargement: "autorise" }]) expect(refusExport(jeu({ droits: d }))).toMatch(/droits/);
    expect(refusExport(jeu())).toBeNull();
  });
  it("le fichier dit son système et son unité ; un repère inconnu ne s'invente pas", () => {
    const monde = jeu({ repere: { crs: "EPSG:4326", unite: "degre" } }), plan = jeu({ repere: { crs: "EPSG:2056", unite: "metre" } });
    expect(repereFichier("courbes-dxf", monde)).toMatch(/EPSG:4326, coordonnées en degrés.*logiciel de dessin/);
    expect(repereFichier("geotiff", monde)).toBe("Système EPSG:4326, coordonnées en degrés, altitudes en mètres.");
    expect(repereFichier("courbes-dxf", plan)).toBe("Système EPSG:2056, coordonnées et altitudes en mètres.");
    expect(repereFichier("courbes-geojson", plan)).toMatch(/EPSG:4326, coordonnées en degrés/);
    expect(repereFichier("courbes-dxf", jeu())).toBeNull();
    for (const j of [monde, plan]) expect(enAnglais(repereFichier("courbes-dxf", j)!)).toMatch(/^EPSG:\d+ system, coordinates/);
  });
  it("trop grande : le motif donne la limite ; les courbes n'ont pas de budget de points", () => {
    const vue = [6, 46, 8, 48] as const;
    expect(empriseAExporter(vue, jeu(), "geotiff")).toEqual({ motif: expect.stringMatching(/^Emprise trop grande : \S+\s?km²\. Limite pour ce relief : 25\skm²\. Zoomez/) });
    expect(empriseAExporter(vue, jeu(), "courbes-dxf")).toEqual({ emprise: [7, 47, 7.2, 47.2] });
    expect(empriseAExporter([7.01, 47.01, 7.02, 47.02], jeu(), "geotiff")).toEqual({ emprise: [7.01, 47.01, 7.02, 47.02] });
    expect(empriseAExporter([1, 1, 2, 2], jeu(), "geotiff")).toEqual({ motif: expect.stringMatching(/ne touche pas/) });
    expect(empriseAExporter(null, jeu(), "geotiff")).toEqual({ motif: expect.stringMatching(/inconnue/) });
  });
  it("fond mondial lu à la demande : quatre millions de points au plus, courbes comprises (GWS-448)", () => {
    const mondial = jeu({ acces: "a-la-demande", pas: { metres: 30 } });
    for (const f of ["geotiff", "courbes-dxf"] as const) expect(empriseAExporter([6, 46, 9, 48], jeu({ acces: "a-la-demande" }), f)).toEqual({ motif: expect.stringMatching(/Limite pour ce relief : 4,00\skm²/) });
    expect(empriseAExporter([7, 47, 7.1, 47.1], mondial, "geotiff")).toEqual({ emprise: [7, 47, 7.1, 47.1] });
  });
  it("deux exports du même relief se distinguent par leur rectangle", () => {
    expect(tailleEmprise([7, 47, 7.01, 47.01])).toBe("Rectangle de 758\u00a0m sur 1\u202f112\u00a0m");
    expect(tailleEmprise([7, 47, 7.02, 47.01])).not.toBe(tailleEmprise([7, 47, 7.01, 47.01]));
    expect([tailleFichier(420), tailleFichier(42_000), tailleFichier(3_200_000)]).toEqual(["Taille : 1\u00a0ko", "Taille : 42\u00a0ko", "Taille : 3,2\u00a0Mo"]);
  });
  it("aucun texte ne reste en français", () => {
    const textes = [...Object.values(MOTIFS_ECHEC_EXPORT), ...Object.values(FORMATS_EXPORT_TERRAIN), refusExport(null)!, refusExport(jeu({ droits: {} }))!,
      ...[[6, 46, 8, 48], [1, 1, 2, 2], null].map((e) => (empriseAExporter(e as never, jeu(), "geotiff") as { motif: string }).motif),
      ...[[], ["pret"], ["pret", "pret"], ["en_attente"], ["pret", "en_attente"], ["pret", "pret", "en_attente"]].map((l) => resumeExports(l.map(recu))),
      tailleEmprise([7, 47, 7.01, 47.01]), tailleEmprise([7, 47, 7.02, 47.02]), tailleFichier(3_200_000), tailleFichier(42_000)];
    expect(textes.filter((s) => { const r = enAnglais(s); return r === s || /[éèàùô]|\b(de|le|la|les|du|des|une?|sur)\b/.test(r); })).toEqual([]);
    expect(enAnglais(textes.find((s) => s.startsWith("Emprise trop"))!)).toMatch(/Limit for this relief: 25\u00a0km²/);
    expect(enAnglais(texteEquidistance(0.5)).replace(/\s/, " ")).toBe("0.50 m");
  });
});
