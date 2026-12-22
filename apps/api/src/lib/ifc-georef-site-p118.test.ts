/**
 * IFC-GEO (constats P.118 bis) : témoin du géoréférencement de l'export IFC tiré du site du projet.
 * Le site déclare le système de sa parcelle (EPSG:26191, Merchich / Nord Maroc) ; l'origine du dessin est
 * l'Emplacement de la Planche. La projection est celle de `/sandbox/projections` (proj4 et les définitions de Fadi).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import proj4 from "proj4";
import { exporterIfc, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import {
  altitudeZeroIfc, annotationsDe, controlerAvantEmissionIfc, depuisDessin, exporterIfcStructure, importerIfcStructure, lireIfcStructure,
  modeleVide, pointDeBaseDepuisSite, REGLAGES_DEFAUT, pointsAProjeterSite, relireIfcStructure, SITE_CRS_DEFINITIONS, versProjete, type Emplacement, type Modele, type QualiteAltitude, type SchemaIfc,
} from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";

const SYSTEME = "EPSG:26191";
const projeter = (points: readonly (readonly [number, number])[]) =>
  points.map((p) => proj4("EPSG:4326", SITE_CRS_DEFINITIONS[SYSTEME]!, [p[0], p[1]]) as [number, number]);
// Casablanca, loin du méridien central de la projection (−5,4°) : la convergence des méridiens n'est pas nulle.
const EMPLACEMENT: Emplacement = { latitude: 33.5899, longitude: -7.6039, nord: 12 };
const SITE = "P.118 bis";
const QUALITE: QualiteAltitude = { systemeVertical: "EGM2008", statut: "estimee" };

function modeleP118(): Modele {
  const jeu = JSON.parse(readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
  const ifc = exporterIfc(importerModeleNatif(jeu).modele, { projet: { id: "corpus-P118", nom: "Corpus P.118", code: "P118" }, revision: 1, horodatage: "2026-10-04T00:00:00" });
  const lu = lireIfcStructure(ifc.contenu);
  const r = importerIfcStructure(modeleVide(), { ...lu, objets: lu.objets.filter((o) => o.classe === "IfcColumn"), axes: [] }, { niveaux: true, trame: false, georef: false }, "p118.ifc");
  expect(r.objets).toBeGreaterThan(0);
  return r.modele;
}

describe("IFC-GEO : point de base tiré du site", () => {
  const calcule = pointDeBaseDepuisSite(EMPLACEMENT, true, SYSTEME, projeter(pointsAProjeterSite(EMPLACEMENT)));
  const pb = calcule?.point;

  it("place chaque point du dessin à sa projection réelle, à 50, 200 et 500 m de l'origine (seule reste la courbure du parallèle)", () => {
    assert(pb, "point de base non calculé");
    expect(pb.systeme).toBe(SYSTEME);
    // Le nord du quadrillage diffère du nord vrai : la rotation n'est pas celle de l'emplacement.
    expect(Math.abs(pb.rotation - EMPLACEMENT.nord)).toBeGreaterThan(0.5);
    // Le facteur d'échelle de la projection n'est pas 1 : l'ignorer coûterait 10 cm à 500 m.
    expect(Math.abs(calcule!.echelle - 1) * 500).toBeGreaterThan(0.1);
    const k = calcule!.echelle;
    for (const [x, y] of [[30, 0], [-25, 18], [35, 35], [200, 0], [0, -200], [500, 0], [0, 500], [-350, 350]] as const) {
      const vrai = projeter([depuisDessin(EMPLACEMENT, x, y)])[0]!;
      const p = versProjete(pb, { x: k * x, y: k * y, z: 0 }, 0);
      // Le dessin est un plan tangent : à la distance d, le parallèle s'en écarte de d²·tan(latitude)/2R (13 mm à 500 m).
      const courbure = (x * x + y * y) / (2 * 6_371_000);
      expect(Math.hypot(p.e - vrai[0], p.n - vrai[1]), `${x};${y}`).toBeLessThan(0.001 + courbure);
    }
  });

  it("refuse une projection inutilisable plutôt que d'inventer un point", () => {
    expect(pointDeBaseDepuisSite(EMPLACEMENT, true, "", projeter(pointsAProjeterSite(EMPLACEMENT)))).toBeNull();
    expect(pointDeBaseDepuisSite(EMPLACEMENT, true, SYSTEME, [[1, 2]])).toBeNull();
    expect(pointDeBaseDepuisSite(EMPLACEMENT, true, SYSTEME, [[1, 2], [1, 2]])).toBeNull();
    expect(pointDeBaseDepuisSite(EMPLACEMENT, true, SYSTEME, [[0, 100], [0, 0]])).toBeNull();
    expect(pointDeBaseDepuisSite(EMPLACEMENT, true, SYSTEME, [[Number.NaN, 0], [0, 100]])).toBeNull();
  });

  it("un nord non évalué ne donne aucun point de base : aucune orientation n'est inventée", () => {
    const defaut = { ...EMPLACEMENT, nord: 0 };
    expect(pointDeBaseDepuisSite(defaut, false, SYSTEME, projeter(pointsAProjeterSite(defaut)))).toBeNull();
    const x = exporterIfcStructure(modele, { schema: "IFC4", georef: true, nom: "P.118", maintenant: new Date("2026-10-04T00:00:00Z"), reference: 57.3, qualiteReference: QUALITE });
    expect(x.georef).toBeNull();
    expect(x.contenu).not.toMatch(/IFCMAPCONVERSION|IFCPROJECTEDCRS/);
    // Un nord déclaré à 0° reste une déclaration.
    expect(pointDeBaseDepuisSite(defaut, true, SYSTEME, projeter(pointsAProjeterSite(defaut)))?.point.systeme).toBe(SYSTEME);
  });

  it("lit le ±0,00 sur la Planche, sinon sur le site, sinon « non évaluée »", () => {
    expect(altitudeZeroIfc({ altitude: 42.5 }, { valeur: 57.3 })).toMatchObject({ h: 42.5, source: "planche" });
    expect(altitudeZeroIfc({ altitude: null }, { valeur: 57.3 })).toMatchObject({ h: 57.3, source: "site" });
    expect(altitudeZeroIfc({ altitude: null }, null)).toMatchObject({ h: null, source: null, statut: null });
  });

  const modele = modeleP118();
  const exporter = (schema: SchemaIfc, reference: number | null, m: Modele = modele, qualite: QualiteAltitude = QUALITE) => {
    assert(pb);
    return exporterIfcStructure(m, { schema, georef: true, nom: "P.118 - poteaux", maintenant: new Date("2026-10-04T00:00:00Z"), reference, qualiteReference: qualite, pointDeBaseSite: { point: pb, echelle: calcule!.echelle, site: SITE, statutNord: "estimee" } });
  };

  it("témoin P.118 : IfcMapConversion et IfcProjectedCRS du site, relus sans écart (IFC4X3 et IFC4)", () => {
    assert(pb);
    const h = altitudeZeroIfc({ altitude: null }, { valeur: 57.3 }).h;
    for (const schema of ["IFC4X3_ADD2", "IFC4"] as const) {
      const x = exporter(schema, h);
      expect(x.georef).toMatchObject({ systeme: SYSTEME, e: pb.e, n: pb.n, h: 57.3 });
      expect(x.contenu).toMatch(/IFCPROJECTEDCRS\('EPSG:26191','Tir/);
      expect(x.contenu).toContain("IFCMAPCONVERSION(");
      expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
      const lu = lireIfcStructure(x.contenu);
      expect(lu.objets).toHaveLength(Object.keys(modele.racine.occurrences).length);
      expect(lu.georef?.systeme).toBe(SYSTEME);
      expect(lu.georef?.e).toBeCloseTo(pb.e, 3);
      expect(lu.georef?.n).toBeCloseTo(pb.n, 3);
      expect(lu.georef?.h).toBeCloseTo(57.3, 3);
      expect(lu.georef?.echelle).toBeCloseTo(calcule!.echelle, 10);
      // Une échelle perdue dans le fichier est vue à la relecture.
      const sansEchelle = x.contenu.replace(/(IFCMAPCONVERSION\(.*),[^,]*\);/, "$1,1.);");
      expect(relireIfcStructure(x, schema, sansEchelle).ecarts.map((ecart) => ecart.cle)).toEqual(["georef"]);
    }
    const constats = controlerAvantEmissionIfc(modele, { schema: "IFC4X3_ADD2", georef: true, reference: h, qualiteReference: QUALITE, pointDeBaseSite: { point: pb, echelle: calcule!.echelle, site: SITE, statutNord: "estimee" } });
    expect(constats).toContainEqual({ cle: "georef-site", niveau: "ok", noms: SITE });
  });

  it("témoin P.118 en IFC2X3 : jeux ePset_MapConversion et ePset_ProjectedCRS, avec l'origine du site", () => {
    const x = exporter("IFC2X3", 57.3);
    expect(x.contenu).toContain("'ePset_MapConversion'");
    expect(x.contenu).toContain("'ePset_ProjectedCRS'");
    expect(x.contenu).toMatch(/IFCPROPERTYSINGLEVALUE\('Description',\$,IFCTEXT\('Tir/);
    expect(relireIfcStructure(x, "IFC2X3", x.contenu).ecarts).toEqual([]);
    expect(lireIfcStructure(x.contenu).georef?.echelle).toBeCloseTo(calcule!.echelle, 10);
  });

  it("sans altitude du ±0,00 ni sur la Planche ni sur le site : rien n'est géoréférencé (pas de zéro inventé)", () => {
    assert(pb);
    const h = altitudeZeroIfc({ altitude: null }, null).h;
    const x = exporter("IFC4X3_ADD2", h);
    expect(x.georef).toBeNull();
    expect(x.contenu).not.toContain("IFCMAPCONVERSION");
    expect(x.contenu).not.toContain("IFCPROJECTEDCRS");
    expect(relireIfcStructure(x, "IFC4X3_ADD2", x.contenu).ecarts).toEqual([]);
    const constats = controlerAvantEmissionIfc(modele, { schema: "IFC4X3_ADD2", georef: true, reference: h, qualiteReference: QUALITE, pointDeBaseSite: { point: pb, echelle: calcule!.echelle, site: SITE, statutNord: "estimee" } });
    expect(constats).toContainEqual({ cle: "reference-absente", niveau: "attention" });
  });

  it.each(["IFC2X3", "IFC4", "IFC4X3_ADD2"] as const)("%s : le système vertical et les statuts sont écrits, relus, et jamais présentés comme déclarés", (schema) => {
    const x = exporter(schema, 42.84);
    expect(x.contenu).toContain("'Fadi_Georeferencement'");
    expect(x.contenu).not.toMatch(/NGF|NGM/);
    expect(lireIfcStructure(x.contenu).georef).toMatchObject({ h: 42.84, systemeVertical: "EGM2008", statutAltitude: "estimee", statutNord: "estimee" });
    expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
    // Une estimation maquillée en valeur déclarée est vue à la relecture.
    const maquille = { ...x, georef: { ...x.georef!, statutAltitude: "declaree" as const } };
    expect(relireIfcStructure(maquille, schema, x.contenu).ecarts.map((e) => e.cle)).toEqual(["georef"]);
    const sansStatut = exporter(schema, 42.84, modele, { systemeVertical: "EGM2008", statut: null });
    expect(lireIfcStructure(sansStatut.contenu).georef?.statutAltitude).toBeNull();
    expect(sansStatut.contenu).toContain("non pr");
  });

  it("sans système vertical : aucune position écrite, et le contrôle le dit", () => {
    assert(calcule);
    const sans = { systemeVertical: "", statut: "declaree" as const };
    const x = exporter("IFC4", 42.84, modele, sans);
    expect(x.georef).toBeNull();
    expect(x.contenu).not.toMatch(/IFCMAPCONVERSION|Fadi_Georeferencement/);
    const options = { schema: "IFC4" as const, georef: true, reference: 42.84, pointDeBaseSite: { ...calcule, site: SITE, statutNord: null } };
    expect(controlerAvantEmissionIfc(modele, { ...options, qualiteReference: sans })).toContainEqual({ cle: "vertical-absent", niveau: "attention" });
    const constats = controlerAvantEmissionIfc(modele, { ...options, qualiteReference: QUALITE });
    expect(constats).toContainEqual({ cle: "valeurs-estimees", niveau: "attention", champs: ["altitude"] });
    expect(constats).toContainEqual({ cle: "statuts-non-precises", niveau: "attention", champs: ["nord"] });
    const { pointDeBaseSite: _site, ...sansSite } = options;
    expect(controlerAvantEmissionIfc(modele, { ...sansSite, empechementSite: "nord-non-evalue" })).toContainEqual({ cle: "nord-non-evalue", niveau: "attention" });
  });

  it("la rotation du point de base déclaré n'est dite déclarée que si son statut est choisi", () => {
    const pointDeBase = { e: 1, n: 2, systeme: SYSTEME, rotation: 0 };
    const avec = (rotationStatut: "declaree" | "estimee" | undefined): Modele => ({ ...modele, annotations: { ...annotationsDe(modele.annotations), reglages: { ...REGLAGES_DEFAUT, ...modele.annotations?.reglages, pointDeBase: { ...pointDeBase, ...(rotationStatut ? { rotationStatut } : {}) } } } });
    for (const statut of [undefined, "estimee", "declaree"] as const) {
      expect(lireIfcStructure(exporter("IFC4", 42.84, avec(statut)).contenu).georef?.statutNord).toBe(statut ?? null);
      const cles = controlerAvantEmissionIfc(avec(statut), { schema: "IFC4", georef: true, reference: 42.84, qualiteReference: { systemeVertical: "EGM2008", statut: "declaree" } }).map((c) => c.cle);
      expect(cles.includes("statuts-non-precises")).toBe(statut === undefined);
    }
  });

  it("projet ancien : deux systèmes verticaux en désaccord, aucun n'est choisi et rien n'est géoréférencé", () => {
    const avec = (systemeVertical: string): Modele => ({ ...modele, annotations: { ...annotationsDe(modele.annotations), reglages: { ...REGLAGES_DEFAUT, pointDeBase: { e: 1, n: 2, systeme: SYSTEME, systemeVertical, rotation: 0 } } } });
    const x = exporter("IFC4", 42.84, avec("NGF-IGN69"));
    expect(x.georef).toBeNull();
    expect(x.contenu).not.toMatch(/IFCMAPCONVERSION|Fadi_Georeferencement|EGM2008|NGF-IGN69/);
    const options = { schema: "IFC4" as const, georef: true, reference: 42.84, qualiteReference: QUALITE };
    expect(controlerAvantEmissionIfc(avec("NGF-IGN69"), options)).toContainEqual({ cle: "vertical-desaccord", niveau: "attention", noms: "EGM2008 / NGF-IGN69" });
    // Désaccord levé : la valeur commune est écrite.
    expect(exporter("IFC4", 42.84, avec("EGM2008")).georef?.systemeVertical).toBe("EGM2008");
  });

  it("P.118 : la convergence saisie comme nord vrai n'est retirée qu'une fois, le dessin reste sur le quadrillage", () => {
    const natif = JSON.parse(readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url), "utf8")) as { domains: { nativeParcel: { crs: string; centroid: [number, number] } } };
    const { crs, centroid } = natif.domains.nativeParcel;
    expect(crs).toBe(SYSTEME);
    const [longitude, latitude] = proj4(SITE_CRS_DEFINITIONS[SYSTEME]!, "EPSG:4326", centroid) as [number, number];
    // Le dessin de P.118 est en Lambert moins centroïde, sans rotation : son axe vert est le nord du quadrillage.
    const site = (nord: number) => pointDeBaseDepuisSite({ latitude, longitude, nord }, true, SYSTEME, projeter(pointsAProjeterSite({ latitude, longitude, nord })))!.point;
    const ecart = (r: number) => Math.min(r, 360 - r);
    // Convergence de la conique : γ = n · (λ − λ₀), avec n = sin φ₀ pour un seul parallèle ; calculée, jamais recopiée.
    const parametre = (nom: string) => Number(new RegExp(`\\+${nom}=(-?[\\d.]+)`).exec(SITE_CRS_DEFINITIONS[SYSTEME]!)![1]);
    const convergence = Math.abs(Math.sin((parametre("lat_1") * Math.PI) / 180) * (longitude - parametre("lon_0")));
    expect(convergence).toBeGreaterThan(1);
    expect(ecart(site(convergence).rotation)).toBeLessThan(0.002);
    // Témoin contraire : à 0°, la rotation serait la convergence entière ; comptée deux fois, elle vaudrait le double.
    expect(ecart(site(0).rotation)).toBeCloseTo(convergence, 2);
    const p = site(convergence);
    expect(p.e).toBeCloseTo(centroid[0], 2);
    expect(p.n).toBeCloseTo(centroid[1], 2);
  });

  it("le point de base déclaré dans la Planche prime sur celui du site", () => {
    assert(pb);
    const declare = { e: 300000, n: 370000, systeme: SYSTEME, rotation: 0 };
    const m: Modele = { ...modele, annotations: { ...annotationsDe(modele.annotations), reglages: { ...REGLAGES_DEFAUT, ...modele.annotations?.reglages, pointDeBase: declare } } };
    const x = exporter("IFC4X3_ADD2", 57.3, m);
    expect(x.georef).toMatchObject({ e: 300000, n: 370000, echelle: 1 });
    expect(x.contenu).toMatch(/IFCPROJECTEDCRS\('EPSG:26191',\$/);
    const constats = controlerAvantEmissionIfc(m, { schema: "IFC4X3_ADD2", georef: true, reference: 57.3, qualiteReference: QUALITE, pointDeBaseSite: { point: pb, echelle: calcule!.echelle, site: SITE, statutNord: "estimee" } });
    expect(constats).toContainEqual({ cle: "georef-declare", niveau: "ok" });
  });
});
