import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyStudioCommands } from "../composition/commandes.js";
import { newStudioDocument, validateStudioDocument } from "../composition/document.js";
import type { StudioDocument } from "../composition/types.js";
import type { StudioSlab } from "../architecture/types.js";
import { quantitesStudio } from "../quantites.js";
import { exportStudioIfc } from "../ifc.js";
import { studioStepString } from "../exporteurs/ifc-step.js";
import { convertirExempleP118, convertirNiveauP118, lotsDeCommandes, ROLE_DALLE_P118, type ConversionNiveauP118 } from "./index.js";

/**
 * LOD-S2 : dalles du modèle natif P.118 reprises dans Studio. Les attentes sont DÉRIVÉES du corpus à chaque exécution
 * (identités, sommets, vides, aires par le calcul de Gauss sur les coordonnées brutes) : aucune aire ni empreinte figée.
 */

type Brut = Record<string, any>;
const JEU = JSON.parse(readFileSync(new URL("../../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as { domains: Brut };
const NIVEAUX = JEU.domains.floorDesign.levels as Record<string, Brut>;
const conversion = convertirExempleP118({ levels: JEU.domains.levels, floorDesign: JEU.domains.floorDesign });

function documentDe(c: ConversionNiveauP118): StudioDocument {
  let doc = newStudioDocument(`doc-${c.niveauId}`);
  for (const lot of lotsDeCommandes(c.commandes)) doc = applyStudioCommands(doc, lot);
  return validateStudioDocument(doc);
}
/** Aire de Gauss sur des paires brutes, sommets consécutifs répétés compris (ils n'ajoutent rien). */
const aire = (pts: number[][]) => Math.abs(pts.reduce((s, a, i) => { const b = pts[(i + 1) % pts.length]!; return s + a[0]! * b[1]! - b[0]! * a[1]!; }, 0) / 2);
const dallesSource = (n: Brut) => (n.paths as Brut[]).filter((p) => p.role === ROLE_DALLE_P118);
const dallesDe = (doc: StudioDocument) => (doc.architecture ?? []).filter((x): x is StudioSlab => x.type === "slab");

describe("LOD-S2 · dalles P.118 reprises dans Studio", () => {
  const sources = Object.values(NIVEAUX).flatMap((n) => dallesSource(n).map((p) => ({ n, p })));

  it("une dalle par tracé floor-slab du corpus, avec ses vides, sans doublon ni polyligne", () => {
    expect(conversion.version).toBe(7);
    const totalVides = sources.reduce((s, { p }) => s + (p.holes?.length ?? 0), 0);
    let dalles = 0, vides = 0;
    for (const c of conversion.niveaux) {
      const n = NIVEAUX[c.niveauId]!;
      const doc = documentDe(c);
      const attendues = dallesSource(n);
      const obtenues = dallesDe(doc);
      expect(obtenues.map((d) => d.id)).toEqual(attendues.map((p) => p.id));
      for (const p of attendues) {
        const d = obtenues.find((x) => x.id === p.id)!;
        expect(d.holes?.length ?? 0).toBe(p.holes?.length ?? 0);
        // Ni le contour ni un vide ne sont aussi dessinés en polyligne.
        const ids = new Set([p.id, ...(p.holes ?? []).map((h: Brut) => h.id)]);
        expect(doc.objects.filter((o) => ids.has(o.id))).toEqual([]);
        expect(d).toMatchObject({ statutEpaisseur: "representation", thickness: p.height, base: n.elevation + p.baseOffset, niveauId: c.niveauId });
        expect(d.layerId).toBe(doc.layers?.find((l) => l.name === p.layer)?.id);
      }
      expect(c.rapport.refus.filter((r) => r.famille.startsWith("paths · floor-slab"))).toEqual([]);
      dalles += obtenues.length;
      vides += obtenues.reduce((s, d) => s + (d.holes?.length ?? 0), 0);
    }
    expect(dalles).toBe(sources.length);
    expect(vides).toBe(totalVides);
    expect(sources.length).toBeGreaterThan(0);
  });

  it("aire nette en plan par niveau = aire du contour moins celle des vides, dérivée du corpus", () => {
    for (const c of conversion.niveaux) {
      const n = NIVEAUX[c.niveauId]!;
      for (const p of dallesSource(n)) {
        const brute = aire(p.points), nette = brute - (p.holes ?? []).reduce((s: number, h: Brut) => s + aire(h.poly), 0);
        const ligne = c.rapport.dalles!.dalles.find((d) => d.id === p.id)!;
        expect(ligne.aireContour).toBeCloseTo(brute, 9);
        expect(ligne.aireNette).toBeCloseTo(nette, 9);
        expect(ligne.vides).toEqual((p.holes ?? []).map((h: Brut) => h.id));
        expect(ligne.epaisseurRepresentation).toBe(p.height);
        expect(ligne.epaisseurDeclaree).toBe(p.thickness ?? null);
        // Le métré lit la même aire nette ; hauteur et volume restent non évalués.
        const q = quantitesStudio(documentDe(c)).objets.find((o) => o.objetId === p.id)!;
        expect(q.valeurs.find((v) => v.grandeur === "surface")?.valeur).toBeCloseTo(nette, 9);
        expect(q.valeurs.find((v) => v.grandeur === "volume")).toMatchObject({ valeur: null, motif: "epaisseur-representation" });
        expect(q.valeurs.find((v) => v.grandeur === "hauteur")).toMatchObject({ valeur: null, motif: "epaisseur-representation" });
      }
    }
  });

  it("bilan du rapport : sources, reprises, vides, épaisseur structurelle et matériau non évalués", () => {
    for (const c of conversion.niveaux) {
      const n = NIVEAUX[c.niveauId]!;
      const src = dallesSource(n);
      const vides = src.reduce((s, p) => s + (p.holes?.length ?? 0), 0);
      expect(c.rapport.dalles).toMatchObject({
        source: src.length, converties: src.length, refusees: 0, planSeul: 0, vides, videsConvertis: vides,
        epaisseursStructurellesNonEvaluees: src.length, materiauxNonEvalues: src.length,
      });
      expect(c.comptes.dalles).toBe(src.length);
    }
  });

  it("contour en anomalie dans la source : le sommet répété de la mezzanine est signalé, les autres dalles n'ont rien", () => {
    const repetes = (pts: number[][]) => pts.filter((p, i) => i > 0 && p[0] === pts[i - 1]![0] && p[1] === pts[i - 1]![1]).length;
    const attendus = sources.flatMap(({ p }) => (repetes(p.points) ? [{ id: p.id, sommetsRepetes: repetes(p.points) }] : []));
    expect(attendus).toEqual([{ id: "EX118-mezz-SLAB-0", sommetsRepetes: 1 }]);
    const signales = conversion.niveaux.flatMap((c) => c.rapport.dalles!.dalles.flatMap((d) => (d.anomalies ? [{ id: d.id, ...d.anomalies }] : [])));
    expect(signales).toEqual(attendus.map((x) => ({ ...x, cotesCourts: 0, contacts: 0 })));
  });

  it("l'écart entre thickness et height n'est pas masqué : la valeur non reprise est rapportée avec son motif", () => {
    for (const c of conversion.niveaux) {
      const src = dallesSource(NIVEAUX[c.niveauId]!).filter((p) => p.thickness !== undefined);
      if (!src.length) continue;
      const a = c.rapport.absents.find((x) => x.famille === "paths · floor-slab · thickness")!;
      expect(a.nombre).toBe(src.length);
      for (const p of src) {
        expect(a.raison).toContain(`${String(p.thickness).replace(".", ",")} m`);
        expect(a.raison).toContain(`height = ${String(p.height).replace(".", ",")} m`);
      }
      expect(a.raison).toMatch(/non reprise/);
      expect(a.raison).toMatch(/structurelle \(BET\) reste non évaluée/);
      expect(c.rapport.absents.find((x) => x.famille === "paths · floor-slab · structural")?.raison).toMatch(/aucune quantité ni vérification structurelle/);
    }
  });

  it("le nom de la dalle devient sa propriété « Nom » ; la relecture JSON du document est identique", () => {
    for (const c of conversion.niveaux) {
      const doc = documentDe(c);
      for (const p of dallesSource(NIVEAUX[c.niveauId]!)) {
        expect((doc.proprietes ?? []).find((x) => x.cibleId === p.id && x.nom === "Nom")?.valeur).toBe(p.name);
      }
      expect(validateStudioDocument(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
    }
  });
});

describe("LOD-S2 · refus d'une dalle : identifiant, motif, trace lisible", () => {
  const carre = [[0, 0], [10, 0], [10, 10], [0, 10]];
  const dalle = (over: Brut = {}) => ({ id: "S1", kind: "path", role: "floor-slab", closed: true, points: carre, height: 0.25, baseOffset: -0.25, thickness: 0.1, layer: "Dalles", ...over });
  const niveau = (...paths: Brut[]) => convertirNiveauP118({ id: "x", name: "Essai", elevation: 3, layers: { Dalles: { visible: true, locked: false } }, paths });
  const slabs = (c: ConversionNiveauP118) => c.commandes.filter((x) => x.toolId === "studio.structure.element");
  const polylignes = (c: ConversionNiveauP118) => c.commandes.filter((x) => x.toolId === "studio.dessin.polyligne").map((x) => (x.params as Brut).id);

  it("contour qui se croise : refusé, gardé en polyligne", () => {
    const c = niveau(dalle({ points: [[0, 0], [10, 10], [10, 0], [0, 10]] }));
    expect(slabs(c)).toEqual([]);
    expect(c.rapport.refus).toContainEqual(expect.objectContaining({ famille: "paths · floor-slab", id: "S1", code: "contour-invalide" }));
    expect(polylignes(c)).toEqual(["S1"]);
    expect(c.rapport.dalles).toMatchObject({ source: 1, converties: 0, refusees: 1 });
  });

  it("vide qui sort du contour, vides qui se recouvrent : refus par identifiant de vide et de dalle", () => {
    const dehors = niveau(dalle({ holes: [{ id: "V1", kind: "poly", poly: [[8, 8], [12, 8], [12, 12], [8, 12]] }] }));
    expect(dehors.rapport.refus).toEqual(expect.arrayContaining([
      expect.objectContaining({ famille: "paths · floor-slab · holes", id: "V1", code: "vides-incompatibles" }),
      expect.objectContaining({ famille: "paths · floor-slab", id: "S1", code: "vides-incompatibles", raison: expect.stringMatching(/^vide V1 : vide hors du contour/) }),
    ]));
    expect(polylignes(dehors)).toEqual(["S1", "V1"]);
    const recouvrement = niveau(dalle({ holes: [{ id: "V1", poly: [[1, 1], [3, 1], [3, 3], [1, 3]] }, { id: "V2", poly: [[2, 2], [4, 2], [4, 4], [2, 4]] }] }));
    expect(recouvrement.rapport.refus).toContainEqual(expect.objectContaining({ famille: "paths · floor-slab", id: "S1", raison: "vide V2 : vide qui recouvre le vide V1" }));
    expect(slabs(recouvrement)).toEqual([]);
  });

  it("vides qui se touchent : admis, aire nette sans double compte", () => {
    const c = niveau(dalle({ holes: [{ id: "V1", poly: [[1, 1], [3, 1], [3, 3], [1, 3]] }, { id: "V2", poly: [[3, 1], [5, 1], [5, 3], [3, 3]] }] }));
    expect(slabs(c)).toHaveLength(1);
    expect(c.rapport.dalles!.dalles[0]).toMatchObject({ aireContour: 100, aireNette: 92, vides: ["V1", "V2"], base: 2.75, epaisseurRepresentation: 0.25, epaisseurDeclaree: 0.1 });
  });

  it("identifiant déjà employé : refusé avec son code ; sans hauteur : plan seul, déclaré", () => {
    const double = niveau(dalle(), dalle());
    expect(slabs(double)).toHaveLength(1);
    expect(double.rapport.refus).toContainEqual(expect.objectContaining({ famille: "paths · floor-slab", id: "S1", code: "identifiant-duplique" }));
    const sansHauteur = niveau(dalle({ height: undefined }));
    expect(slabs(sansHauteur)).toEqual([]);
    expect(polylignes(sansHauteur)).toEqual(["S1"]);
    expect(sansHauteur.rapport.dalles).toMatchObject({ planSeul: 1, converties: 0, refusees: 0 });
    expect(sansHauteur.rapport.absents).toContainEqual(expect.objectContaining({ famille: "paths · floor-slab", nombre: 1, raison: expect.stringMatching(/plan seulement/) }));
  });

  it("reprises, refusées et plan seul font toujours le compte des sources ; aucun vide n'est oublié", () => {
    const vide = { id: "V1", kind: "poly", poly: [[1, 1], [3, 1], [3, 3], [1, 3]] };
    const cas = [dalle({ holes: [vide] }), dalle({ id: undefined, holes: [vide] }), dalle({ id: "S2", kind: "wall" }), dalle({ id: "S3", points: [["a", 0]] }), dalle({ id: "S4", closed: false }), dalle({ id: "S5", height: undefined })];
    const d = niveau(...cas).rapport.dalles!;
    expect(d).toMatchObject({ source: 6, converties: 1, refusees: 4, planSeul: 1, vides: 2, videsConvertis: 1 });
    expect(d.converties + d.refusees + d.planSeul).toBe(d.source);
    expect(niveau(dalle({ closed: false })).rapport.refus).toContainEqual(expect.objectContaining({ famille: "paths · floor-slab", id: "S1", code: "contour-invalide", raison: expect.stringMatching(/ouvert/) }));
  });

  it("le motif de l'épaisseur ne dit « diffère » que si elle diffère ; cadSolid, non lu, est déclaré", () => {
    const motif = (over: Brut) => niveau(dalle(over)).rapport.absents.find((x) => x.famille === "paths · floor-slab · thickness")!.raison;
    expect(motif({})).toMatch(/elle diffère de la hauteur dessinée/);
    for (const o of [{ thickness: 0.25 }, { height: undefined }]) expect(motif(o)).not.toMatch(/diffère/);
    // Sans hauteur, aucune hauteur n'est reprise : le motif le dit, sans contredire « en plan seul ».
    expect(motif({ height: undefined })).toContain("dessinée en plan seul");
    expect(motif({ height: undefined })).not.toContain("seule est reprise");
    expect(niveau(dalle({ cadSolid: true })).rapport.absents).toContainEqual(expect.objectContaining({ famille: "paths · floor-slab · cadSolid", raison: expect.stringMatching(/non lu/) }));
  });

  it("niveau refusé : chaque dalle l'est avec son identifiant", () => {
    const r = convertirExempleP118({ levels: [{ id: "a" }], floorDesign: { levels: { a: { id: "a", name: "A", paths: [dalle(), dalle({ id: "S2" })] } } } });
    expect(r.niveaux).toEqual([]);
    expect(r.niveauxRefuses[0]!.rapport.refus.filter((x) => x.famille === "paths · floor-slab").map((x) => [x.id, x.code])).toEqual([["S1", "niveau-invalide"], ["S2", "niveau-invalide"]]);
    expect(r.niveauxRefuses[0]!.rapport.dalles).toMatchObject({ source: 2, converties: 0, refusees: 2 });
  });

});

describe("LOD-S2/S3 · dalles P.118 dans l'IFC, dans l'étage de leur niveau", () => {
  it("IFC : chaque dalle est dans l'étage nommé de son niveau, avec les murs et ouvertures de la feuille, à sa cote absolue", () => {
    // LOD-S3 : chaque feuille définit son niveau (nom, cote de la source) ; bâtiment IFC nommé comme la feuille, étage
    // « Niveau de référence » (z = 0) vide de contenus, étage du niveau à sa cote contenant murs, ouvertures et dalle ;
    // la cote vient du placement (altitude + baseOffset), jamais comptée deux fois. Aucun poteau : ceux de source sont hors document.
    expect(conversion.niveaux.length).toBe(Object.keys(NIVEAUX).length);
    for (const c of conversion.niveaux) {
      const n = NIVEAUX[c.niveauId]!;
      const doc = documentDe(c);
      expect(doc.niveaux).toEqual([{ id: c.niveauId, nom: c.nom, cote: n.elevation }]);
      const ifc = exportStudioIfc(doc, { studyName: "P.118", variantName: c.nom, timestamp: "2026-12-22T00:00:00Z" });
      const lignes = new Map([...ifc.matchAll(/^#(\d+)=(.*);$/gm)].map((m) => [m[1]!, m[2]!]));
      const de = (r: string) => lignes.get(r.replace("#", ""))!;
      const batiments = [...lignes.values()].filter((l) => l.startsWith("IFCBUILDING("));
      expect(batiments.length).toBe(1);
      expect(batiments[0]!.startsWith("IFCBUILDING(") && batiments[0]!.includes(`,$,${studioStepString(c.nom)},`)).toBe(true);
      const etages = [...lignes.entries()].filter(([, l]) => l.startsWith("IFCBUILDINGSTOREY("));
      expect(etages.length).toBe(2);
      const reference = etages.find(([, l]) => l.includes(`,${studioStepString("Niveau de référence")},`))!;
      const etage = etages.find(([, l]) => l.includes(`,$,${studioStepString(c.nom)},`))!;
      expect(reference).toBeDefined();
      expect(etage).toBeDefined();
      expect(Number(etage[1].match(/,([^,]*)\)$/)![1])).toBeCloseTo(n.elevation, 9);
      const contenance = [...lignes.values()].filter((l) => l.startsWith("IFCRELCONTAINEDINSPATIALSTRUCTURE("));
      expect(contenance.length).toBe(1);
      const contenus = new Set(contenance[0]!.match(/\(([^()]*)\),#(\d+)\)$/)![1]!.split(",").map((r) => r.replace("#", "")));
      expect(contenance[0]!.endsWith(`#${etage[0]})`)).toBe(true);
      expect([...lignes.values()].some((l) => l.startsWith("IFCCOLUMN("))).toBe(false);
      const cote = (ligne: string) => {
        const placement = de(ligne.match(/#\d+/)![0]); // premier renvoi : le placement (le GUID n'emploie pas « # »)
        const axes = de(placement.match(/,(#\d+)\)$/)![1]!);
        return Number(de(axes.match(/\((#\d+),/)![1]!).match(/\(\(([^)]*)\)\)/)![1]!.split(",")[2]);
      };
      const slabs = [...lignes.entries()].filter(([, l]) => l.startsWith("IFCSLAB("));
      const murs = [...lignes.entries()].filter(([, l]) => l.startsWith("IFCWALL"));
      expect(slabs.length).toBe(dallesSource(n).length);
      expect(murs.length).toBeGreaterThan(0);
      const ouvertures = [...lignes.entries()].filter(([, l]) => l.startsWith("IFCDOOR(") || l.startsWith("IFCWINDOW("));
      expect(ouvertures.length).toBeGreaterThan(0);
      for (const [r] of [...slabs, ...murs, ...ouvertures]) expect(contenus.has(r)).toBe(true);
      for (const [r, l] of slabs) {
        const p = dallesSource(n).find((x) => l.includes(`'${x.id}'`))!;
        expect(cote(lignes.get(r)!)).toBeCloseTo(n.elevation + p.baseOffset, 9);
      }
      for (const [, l] of murs) expect(cote(l)).toBeCloseTo(n.elevation, 9);
    }
  });
});
