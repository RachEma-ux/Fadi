import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { exporterIfc, guidIfc, importerModeleNatif, type JeuNatif, type Point2 } from "@parcours/atelier-model";
import {
  lireStep, refDe, refsDe, texteDe, SCHEMAS_IFC, exporterIfcStructure, importerIfcStructure, lireIfcStructure, metrePourAgent, modeleVide,
} from "@parcours/sandbox-planche-model";
import { z } from "zod";

// Contrat vérifié à l’exécution pour cette recette inter-paquets. Le relevé reste privé à Planche.
const matrice = z.object({
  concordant: z.boolean(),
  toitures: z.array(z.object({
    toit: z.string(), usage: z.string(), niveauSource: z.string(), corpsParent: z.null(), parentRetour: z.string(), niveauRetour: z.string(), corpsRetour: z.null(),
    pans: z.array(z.object({
      relationSource: z.string(), relationRetour: z.string(), etageRetour: z.string(),
      globalIdRetour: z.string(), classe: z.string(), type: z.string().nullable(), niveau: z.string(),
      altitude: z.number(), representationSource: z.string(), representation: z.string(),
      penteSource: z.null(), penteGeometrique: z.number(), projectionLue: z.number(), surface: z.number().nullable(),
    })).length(1),
  })).length(2),
  motifs: z.array(z.object({ toit: z.string(), motif: z.string() })),
});

function boucle(points: Point2[]) {
  assert(points.length >= 3);
  let double = 0, longueur = 0;
  points.forEach((p, i) => {
    const q = points[(i+1)%points.length]!;
    double += p.x*q.y - p.y*q.x;
    longueur += Math.hypot(q.x-p.x, q.y-p.y);
  });
  return { aire: Math.abs(double)/2, longueur };
}

/**
 * Surfaces attendues, calculées à part du code testé : aire du contour moins celle du trou (`EX118-roof`, `EX118-parapet`
 * du jeu natif, formule des lacets), sommets arrondis au micromètre comme dans le fichier IFC. Sans l'arrondi : 673,0000
 * et 16,2954 m² ; un acrotère dont le trou serait perdu mesurerait 673 m².
 */
const SURFACES_AU_MICROMETRE = { couverture: 672.9999929131048, acrotère: 16.29538565228095 } as const;

it("P.118 via Atelier puis Planche, deux parents et leurs pans dans chaque schéma", async () => {
  const brut = readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url), "utf8");
  const jeu = JSON.parse(brut) as JeuNatif & { nativeId: string; registry: { name: string }; exampleId: string };
  const atelier = importerModeleNatif(jeu).modele;
  const projet = { id: jeu.nativeId, nom: jeu.registry.name, code: jeu.exampleId };
  const horodatage = "2026-12-20T00:00:00Z";
  const entree = exporterIfc(atelier, { projet, revision: 1, horodatage }).contenu;
  const lecture = lireIfcStructure(entree);
  const m = importerIfcStructure(modeleVide(), lecture, { niveaux: true, trame: false, georef: false }, "P118.ifc").modele;
  const sources: { toit: string; usage: "couverture" | "acrotère"; etage: string; altitude: number;
    pente: number | null; pans: { globalId: string; projection: number; perimetre: number }[] }[] = [];
  for (const o of Object.values(atelier.objets)) {
    if (o.classe !== "toiture") continue;
    assert(o.niveauId);
    const contour = boucle(o.params.contour), trous = o.params.trous.map(boucle);
    const toit = guidIfc(`${projet.id}|${o.id}`);
    const globalId = guidIfc(`${projet.id}|pan|${o.id}`);
    expect(lecture.sansForme).toContainEqual({ globalId: toit, classe: "IfcRoof" });
    const etage = guidIfc(`${projet.id}|niveau|${o.niveauId}`);
    expect(lecture.objets.find(x => x.globalId === globalId)).toMatchObject({ classe: "IfcSlab", etage });
    assert(o.id === "EX118-roof" || o.id === "EX118-parapet");
    const usage = o.id === "EX118-roof" ? "couverture" : "acrotère";
    expect(trous).toHaveLength(usage === "couverture" ? 0 : 1);
    sources.push({ toit, usage, etage, altitude: atelier.niveaux[o.niveauId]!.elevation,
      pente: o.params.pente?.value ?? null, pans: [{ globalId,
        projection: contour.aire - trous.reduce((s,t) => s+t.aire, 0),
        perimetre: contour.longueur + trous.reduce((s,t) => s+t.longueur, 0) }] });
  }
  expect(sources).toHaveLength(2);
  const { capturerToituresIfc } = await vi.importActual<{
    capturerToituresIfc(modele: typeof m, options: Parameters<typeof exporterIfcStructure>[1],
      entree: string, attentes: typeof sources): { relire(modele: typeof m, fichier: string): unknown };
  }>("../../../../packages/sandbox-planche-model/src/qualification-toiture-ifc.ts");
  const avant = JSON.stringify(m), quantites = metrePourAgent(m);
  for (const schema of SCHEMAS_IFC) {
    const options = { schema, maintenant: new Date(horodatage), georef: false, reference: null, nom: "P118" };
    const stock = exporterIfcStructure(m, options);
    expect(stock.renouveles).toBe(0);
    expect(stock.objets).toBe(1421);
    // (LOD-V) 58 456 + 740 : les trous relus de cinq dalles (144 triangles chacune) et de l'acrotère (20).
    expect(stock.triangles).toBe(59196);
    const entites = [...lireStep(stock.contenu).entites.values()];
    const contenances = entites.filter(e => e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE");
    const preuve = capturerToituresIfc(m, options, entree, sources);
    const r = matrice.parse(preuve.relire(m, stock.contenu));
    expect(r.concordant).toBe(true);
    for (const s of sources) {
      const ligne = r.toitures.find(t => t.toit === s.toit)!;
      expect(ligne).toMatchObject({ usage: s.usage, niveauSource: s.etage, corpsParent: null, parentRetour: s.toit, corpsRetour: null });
      expect(ligne.pans).toHaveLength(1);
      const pan = ligne.pans[0]!;
      const niveau = s.etage; // Q15 : l'étage source garde son GlobalId au retour.
      expect(ligne.niveauRetour).toBe(niveau);
      expect(pan.etageRetour).toBe(niveau);
      expect(pan.relationRetour).toBe(pan.relationSource);
      const ref = (id: string) => {
        const candidats = entites.filter(e => texteDe(e.args[0]) === id);
        expect(candidats).toHaveLength(1);
        return candidats[0]!;
      };
      const parent = ref(s.toit), dalle = ref(pan.globalIdRetour), lien = ref(pan.relationRetour);
      expect(parent.type).toBe("IFCROOF");
      expect(lien.type).toBe("IFCRELAGGREGATES");
      expect(refDe(lien.args[4])).toBe(parent.id);
      expect(refsDe(lien.args[5])).toEqual([dalle.id]);
      expect(contenances.filter(c => refsDe(c.args[4]).includes(dalle.id))).toHaveLength(0);
      const uniques = contenances.filter(c => refsDe(c.args[4]).includes(parent.id));
      expect(uniques).toHaveLength(1);
      expect(refDe(uniques[0]!.args[5])).toBe(ref(niveau).id);
      expect(pan).toMatchObject({ classe: "IFCSLAB", type: "ROOF", globalIdRetour: s.pans[0]!.globalId,
        altitude: s.altitude, representationSource: "SweptSolid", penteSource: null, penteGeometrique: 0,
        representation: schema === "IFC2X3" ? "SurfaceModel" : "Tessellation" });
      const motifs = r.motifs.filter(x => x.toit === s.toit).map(x => x.motif);
      expect(motifs).toEqual(expect.arrayContaining(["corps-absent", "pente-absente"]));
      for (const perte of ["parent-perdu", "agregation-perdue", "type-roof-perdu"]) expect(motifs).not.toContain(perte);
      // (LOD-V) L'évidement de l'acrotère revient : même surface que la source, comme la toiture, et aucun autre motif.
      expect(motifs).toEqual(["corps-absent", "pente-absente", "representation-transformee"]);
      expect(pan.surface).toBeCloseTo(s.pans[0]!.projection!, 3);
      expect(pan.surface).toBe(SURFACES_AU_MICROMETRE[s.usage]);
    }
    expect(exporterIfcStructure(m, options).contenu).toBe(stock.contenu);
    expect(JSON.stringify(m)).toBe(avant);
    expect(metrePourAgent(m)).toEqual(quantites);
  }
  expect(JSON.parse(brut)).toEqual(jeu);
}, 240_000);
