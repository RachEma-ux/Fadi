import { describe, expect, it, vi } from "vitest";
import { COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL, type DefinitionDiagramme } from "@parcours/geodata-model";
import type { Executeur } from "./acces.js";
import { decouperGDE, lireCalculGDE, METHODE_GDE, spatialGDE } from "./decoupage-gde.js";
import { lireCercle, perimetre, segmentation, selectionGDE } from "./perimetre-gde.js";
import { BUDGET_GDE, intersecter } from "./intersection-gde.js";

const portee = { espaceId: "espace", cloisonId: "auteur", versionsPubliees: async (ids: string[]) => ids.every(id => id === "version") };
const empreinte = "a".repeat(64);
function definition(): DefinitionDiagramme {
  const ref = { coucheId: "sol", versionId: "version" };
  return {
    format: "geospatial-diagram/1", id: "t02", revision: 1, gabarit: { id: "plan", version: "1" },
    demande: { format: "geospatial-diagram-reference/1", methode: METHODE_GDE,
      zone: { zoneId: "zone", revision: 2, crsSource: "OGC:CRS84" }, composition: { carteId: "carte", revision: 3 } },
    sources: [{ ...ref, empreinte, analytique: true, spatial: spatialGDE("CRS84") }],
    decoupage: { mode: "zone", tolerance: 0, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
    presentation: { carte: { ...COMPOSITION_INITIALE, couches: [
      { ...ref, visible: false, opacite: 1, filtre: null, style: { mode: "categories" } },
    ] }, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
  };
}

// Réponses de l'hôte uniquement. Les intersections réelles sont vérifiées par la recette Chromium T02.
function hote() {
  const version = { id: "sol", version_id: "version", source_id: "source", empreinte, droits: { ...DROITS_IMPORT_PERSONNEL },
    attribution: "T02", licence: "T02", crs_source: "CRS84", nombre_objets: 1, type_geometrie: "polygone" };
  const stock = { couches: 1, surface: true, nombre: 1, sommets: 5, valides: true };
  const z = { valide: true, geometrie_reparee: false, lon: 0, lat: 0, geom: "zone", provenance_detail: null };
  const etat = { lectures: 0, retirer: false, ecritures: 0, ref: null as unknown, contenu: null as unknown };
  const query = vi.fn(async (sql: string, valeurs: string[]) => {
    if (sql.includes("FROM geodata_cartes")) return { rows: [{ composition: definition().presentation.carte }] };
    if (sql.includes("FROM geodata_couches")) {
      if (++etat.lectures === 2 && etat.retirer) version.droits.calcul = "refuse";
      return { rows: [version] };
    }
    if (sql.includes("FROM geodata_zones")) return { rows: [z] };
    if (sql.startsWith("SELECT ST_Transform")) return { rows: [{ geom: "plan" }] };
    if (sql.includes("PostGIS_Full_Version")) return { rows: [{ valide: true, aire: 96, moteur: "T02", emprise: "bbox" }] };
    // Nature de la couche entière (surfacique ou non), lue avant la présélection des candidats.
    if (sql.includes("AS surface FROM geodata_objets")) return { rows: [{ couches: stock.couches, surface: stock.surface }] };
    if (sql.includes("bool_and(NOT geometrie")) return { rows: [stock] };
    if (sql.includes("ST_Intersection")) return { rows: [{ nombre: 1, ok: true, valide: true, sommets: 5,
      taille: 100, couverture: 96, objets: [] }] };
    if (sql.includes("INSERT INTO geodata_decoupages")) {
      etat.ecritures++;
      etat.ref = JSON.parse(valeurs[4]!);
      etat.contenu = JSON.parse(valeurs[5]!);
      return { rows: [] };
    }
    if (sql.includes("FROM geodata_decoupages")) return { rows: [{ reference: etat.ref, resultat: etat.contenu }] };
    throw Error(sql);
  });
  return { db: { query } as unknown as Executeur, etat, z, version, stock, query };
}

describe("GDE-L02 · T02", () => {
  it("borne la flèche par le premier multiple de quatre admissible", () => {
    const { segments, flecheM } = segmentation(10,0.01);
    expect(segments % 4).toBe(0);
    expect(flecheM).toBeCloseTo(10*(1-Math.cos(Math.PI/segments)),12);
    expect(flecheM).toBeLessThanOrEqual(0.01);
    expect(10*(1-Math.cos(Math.PI/(segments-4)))).toBeGreaterThan(0.01);
  });
  it.each([0,-1,NaN,Infinity,1e-20])("refuse la tolérance circulaire %s", t => {
    expect(() => segmentation(10,t)).toThrow();
  });
  it("refuse un anneau ouvert, une altitude et une provenance de cercle altérée", () => {
    for (const dernier of [[1,1],[0,0,0]]) expect(selectionGDE.safeParse({ nom: "zone", forme: {
      type: "Polygon", coordinates: [[[0,0],[1,0],[0,1],dernier]],
    } }).success).toBe(false);
    expect(() => lireCercle("gde-cercle/1:{}")).toThrow("geometrie");
  });
  it("n'accepte ni un CRS supposé ni des degrés comme des mètres", () => {
    expect(() => spatialGDE("EPSG:3857")).toThrow("crs");
    expect(spatialGDE("EPSG:4326").transformationZone).toBeDefined();
    const d = definition();
    expect(lireCalculGDE(d,false).toleranceM).toBe(0);
    for (const decoupage of [{ mode: "aucun" }, { mode: "zone", unite: "m" }, { mode: "zone", unite: "deg", tolerance: 1 }]) {
      expect(() => lireCalculGDE({ ...d, decoupage },false)).toThrow("definition");
    }
  });
  it("refuse une zone réparée avant transformation", async () => {
    const { db, z } = hote();
    z.geometrie_reparee = true;
    await expect(perimetre(db,"espace","zone",2,0)).rejects.toThrow("geometrie");
  });
  it("refuse le dépassement avant toute intersection, sans tronquer", async () => {
    const { db, stock, query } = hote();
    stock.nombre = BUDGET_GDE.objets + 1;
    await expect(intersecter(db,"zone","projection",["sol"])).rejects.toThrow("budget");
    expect(query.mock.calls.some(([q]) => q.includes("ST_Intersection"))).toBe(false);
  });
  it("relit sous un masque différent sans calcul ni écriture, bloque une altération", async () => {
    const { db, etat, query } = hote(), d = definition();
    const premier = await decouperGDE(db,portee,d,false,() => false);
    d.presentation.masque = "cercle";
    d.resultats = [premier.reference];
    expect(await decouperGDE(db,portee,d,true,() => false)).toEqual(premier);
    expect(etat.ecritures).toBe(1);
    expect(query.mock.calls.filter(([q]) => q.includes("ST_Intersection"))).toHaveLength(1);
    await expect(decouperGDE(db,{ ...portee, cloisonId: "autre" },d,true,() => false)).rejects.toThrow("indisponible");
    etat.contenu = { aireZoneM2: 0 };
    await expect(decouperGDE(db,portee,d,true,() => false)).rejects.toThrow("indisponible");
  });
  it.each(["calcul","consultation","stockage","telechargement"] as const)("bloque le droit inconnu %s même masqué", async usage => {
    const { db, version, etat } = hote();
    version.droits[usage] = "inconnu";
    await expect(decouperGDE(db,portee,definition(),false,() => false)).rejects.toThrow("indisponible");
    expect(etat.ecritures).toBe(0);
  });
  it("ne résout pas une version non accessible dans la transaction", async () => {
    const { db, etat } = hote();
    await expect(decouperGDE(db,{ ...portee, versionsPubliees: async () => false },definition(),false,() => false))
      .rejects.toThrow("indisponible");
    expect(etat.lectures).toBe(0);
  });
  it("refuse source vide, empreinte étrangère, révocation en vol et annulation sans engagement", async () => {
    for (const cas of ["vide","empreinte","retrait","annulation"]) {
      const { db, version, etat } = hote();
      if (cas === "vide") version.nombre_objets = 0;
      if (cas === "empreinte") version.empreinte = "b".repeat(64);
      etat.retirer = cas === "retrait";
      await expect(decouperGDE(db,portee,definition(),false,() => cas === "annulation" && etat.lectures > 0))
        .rejects.toThrow(cas === "annulation" ? "annule" : "indisponible");
      expect(etat.ecritures).toBe(0);
    }
  });
});
