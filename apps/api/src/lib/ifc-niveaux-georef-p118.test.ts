/**
 * Croisement LOD-S3 × IFC-GEO : l'IFC Studio d'une feuille de P.118 (étage nommé) repris dans la Planche puis réexporté
 * géoréférencé. L'altitude du ±0,00 est portée une seule fois, par IfcMapConversion : les étages, leur placement et la
 * géométrie restent relatifs au ±0,00. Attentes dérivées du corpus.
 */
import { readFileSync } from "node:fs";
import {
  applyStudioCommands, exportStudioIfc, newStudioDocument, type StudioDocument,
} from "@parcours/atelier-model";
import { convertirExempleP118, lotsDeCommandes } from "@parcours/atelier-model/studio-exemples";
import {
  exporterIfcStructure, importerIfcStructure, lireIfcStructure, modeleVide, modifierAnnotations, refDe, lireStep, nombreDe, REGLAGES_DEFAUT,
  relireIfcStructure, SCHEMAS_IFC, type LectureIfcStructure,
} from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";

const { domains } = JSON.parse(readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url), "utf8"));
const { niveaux } = convertirExempleP118({ levels: domains.levels, floorDesign: domains.floorDesign });
const ZERO = 42.84;

const cotes = (l: LectureIfcStructure) => l.objets.map((o) => {
  const z = o.positions.filter((_, i) => i % 3 === 2);
  return [o.globalId, Math.min(...z).toFixed(6), Math.max(...z).toFixed(6)].join(" ");
}).sort();

describe("P.118 : étage nommé et géoréférencement ensemble", () => {
  it("le corpus a bien des étages hors du ±0,00 (sinon le témoin ne prouverait rien)", () => {
    expect(niveaux.filter((n) => domains.floorDesign.levels[n.niveauId].elevation !== 0).length).toBeGreaterThan(1);
  });

  it.each(niveaux.flatMap((n) => SCHEMAS_IFC.map((schema) => [n.niveauId, schema, n] as const)))("%s en %s", (niveauId, schema, n) => {
    const source = domains.floorDesign.levels[niveauId] as { name: string; elevation: number };
    let doc: StudioDocument = newStudioDocument(`croisement-${niveauId}`);
    for (const lot of lotsDeCommandes(n.commandes)) doc = applyStudioCommands(doc, lot);
    const studio = lireIfcStructure(exportStudioIfc(doc, { studyName: "P.118", variantName: source.name, timestamp: "2026-12-22T00:00:00Z" }));
    const importe = importerIfcStructure(modeleVide(), studio, { niveaux: true, georef: false, trame: false }, "studio.ifc").modele;
    const modele = modifierAnnotations(importe, (a) => {
      a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), pointDeBase: { e: 300000, n: 350000, systeme: "EPSG:26191", systemeVertical: "EGM2008", rotation: 12 } };
    }).modele;
    const options = { schema, nom: "P.118", maintenant: new Date(0), reference: ZERO, qualiteReference: { systemeVertical: "EGM2008", statut: "estimee" } } as const;
    const avec = exporterIfcStructure(modele, { ...options, georef: true });
    const sans = exporterIfcStructure(modele, { ...options, georef: false });
    const lu = lireIfcStructure(avec.contenu);

    // Le même étage, nommé, à sa cote relative ; ±0,00 seulement dans le géoréférencement.
    expect(lu.etages.find((e) => e.nom === source.name)?.altitude).toBeCloseTo(source.elevation, 6);
    expect(lu.etages).toEqual(lireIfcStructure(sans.contenu).etages);
    expect(lu.georef).toMatchObject({ h: ZERO, systemeVertical: "EGM2008" });
    // Le placement de l'étage dit la même cote que son altitude, sans le ±0,00.
    const { entites } = lireStep(avec.contenu);
    const pointZ = (placement: number): number => {
      const p = entites.get(placement)!;
      const axes = entites.get(refDe(p.args[1])!)!;
      const c = entites.get(refDe(axes.args[0])!)!.args[0];
      return nombreDe(Array.isArray(c) ? c[2]! : null)!;
    };
    for (const e of entites.values()) if (e.type === "IFCBUILDINGSTOREY") expect(pointZ(refDe(e.args[5])!)).toBeCloseTo(nombreDe(e.args[9])!, 6);
    for (const e of entites.values()) if (e.type === "IFCSITE") expect([null, 0]).toContain(nombreDe(e.args[11]) ?? null);
    // La géométrie est la même qu'à la sortie de Studio, avec ou sans géoréférencement.
    expect(lu.objets.length).toBeGreaterThan(0);
    expect(cotes(lu)).toEqual(cotes(lireIfcStructure(sans.contenu)));
    expect(cotes(lu)).toEqual(cotes(studio));
    expect(relireIfcStructure(avec, schema, avec.contenu).ecarts).toEqual([]);
  });
});
