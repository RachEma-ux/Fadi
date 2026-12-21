import { OcctKernel } from "occt-wasm";
import { beforeAll, describe, expect, it } from "vitest";
import { ErreurExacte, MoteurExact, type ObjetSceneStep } from "./index.js";
import { uniteDansStep } from "./step-unite.js";

let moteur: MoteurExact;
let assemblage: string;
let avecSurface: string;
let surfaceSeule: string;
let mixte: string;

beforeAll(async () => {
  // Les données sont générées par XCAF en coordonnées millimétriques, sans passer par le lecteur à tester.
  const k = await OcctKernel.init();
  const marque = k.checkpoint();
  const a = k.makeBox(1000, 2000, 3000);
  const b = k.makeBox(500, 1500, 2000);
  const bPose = k.located(b, [1, 0, 0, 1000, 0, 0, -1, 2000, 0, 1, 0, 3000]);
  const sousAssemblage = k.makeCompound([bPose]);
  const modulePose = k.located(sousAssemblage, [0, -1, 0, 4000, 1, 0, 0, 5000, 0, 0, 1, 6000]);
  const compose = k.makeCompound([a, modulePose]);
  const p = [{ x: 0, y: 0, z: 0 }, { x: 1000, y: 0, z: 0 }, { x: 0, y: 1000, z: 0 }];
  const face = k.makeFace(k.makeWire(p.map((x, i) => k.makeLineEdge(x, p[(i + 1) % p.length]!))));

  const doc = k.createXCAFDocument();
  const docSurface = k.createXCAFDocument();
  const docMixte = k.createXCAFDocument();
  try {
    const racine = doc.addShape(compose, { name: "Assemblage", assembly: true });
    const [socle, module] = doc.getChildren(racine);
    const prototypeModule = doc.getReferredLabel(module!)!;
    const [pivot] = doc.getChildren(prototypeModule);
    for (const [tag, nom] of [[socle!, "Socle"], [module!, "Module"], [pivot!, "Pivot"]] as const) {
      doc.setName(tag, nom);
      doc.setName(doc.getReferredLabel(tag)!, nom);
    }
    assemblage = doc.exportSTEP();
    doc.addShape(face, { name: "Peau ouverte" });
    avecSurface = doc.exportSTEP();
    docSurface.addShape(face, { name: "Peau ouverte" });
    surfaceSeule = docSurface.exportSTEP();
    docMixte.addShape(k.makeCompound([a, k.makeCompound([face])]), { name: "Piece mixte" });
    mixte = docMixte.exportSTEP();
  } finally {
    doc.close();
    docSurface.close();
    docMixte.close();
    k.releaseSince(marque);
  }
  moteur = await MoteurExact.charger();
});

function boite({ positions, pose }: ObjetSceneStep): number[][] {
  const limites = Array.from({ length: 3 }, () => [Infinity, -Infinity]);
  for (let i = 0; i < positions.length; i += 3) {
    for (let axe = 0; axe < 3; axe++) {
      const j = axe * 4;
      const v = pose[j]! * positions[i]! + pose[j + 1]! * positions[i + 1]! + pose[j + 2]! * positions[i + 2]! + pose[j + 3]!;
      const plage = limites[axe]!;
      plage[0] = Math.min(plage[0]!, v);
      plage[1] = Math.max(plage[1]!, v);
    }
  }
  return limites;
}

describe("F15.3 — assemblage STEP XCAF", () => {
  it("lit les groupes nommés et compose les placements du sous-assemblage en mètres", () => {
    const scene = moteur.lireSceneStep(assemblage);
    expect(scene.uniteSource).toEqual({ libelle: "mm", metresParUnite: 0.001 });
    expect(scene.objets.map(({ chemin }) => chemin)).toEqual([["Assemblage", "Socle"], ["Assemblage", "Module", "Pivot"]]);
    expect(scene.objets.map(({ nom }) => nom)).toEqual(["Socle", "Pivot"]);
    expect(scene.objets.map(({ triangles }) => triangles.length / 3)).toEqual([12, 12]);
    expect(boite(scene.objets[0]!)).toEqual([[0, 1], [0, 2], [0, 3]]);
    expect(boite(scene.objets[1]!)).toEqual([[2, 4], [6, 6.5], [9, 10.5]]);
    expect(scene.ignores).toEqual([]);
  });

  it.each([[".CENTI.", "cm", 0.01, 10], ["$", "m", 1, 1000]] as const)(
    "confirme la longueur déclarée %s, avec une seule conversion de géométrie et de poses",
    (prefixe, libelle, metresParUnite, facteur) => {
      const step = assemblage.replaceAll("SI_UNIT(.MILLI.,.METRE.)", `SI_UNIT(${prefixe},.METRE.)`);
      const scene = moteur.lireSceneStep(step);
      expect(scene.uniteSource).toEqual({ libelle, metresParUnite });
      expect(boite(scene.objets[1]!)).toEqual([[2, 4], [6, 6.5], [9, 10.5]].map((axe) => axe.map((v) => v * facteur)));
    },
  );

  it("signale séparément une racine non solide dans un document lisible", () => {
    const scene = moteur.lireSceneStep(avecSurface);
    expect(scene.objets.map(({ nom }) => nom)).toEqual(["Socle", "Pivot"]);
    expect(scene.ignores).toEqual([{ chemin: ["Peau ouverte"], motif: "sans-solide" }]);
  });

  it("signale une branche ouverte à côté d'un solide du même produit composé", () => {
    const scene = moteur.lireSceneStep(mixte);
    expect(scene.objets.map(({ nom }) => nom)).toEqual(["Piece mixte"]);
    expect(scene.ignores).toEqual([{ chemin: ["Piece mixte"], motif: "sans-solide" }]);
  });

  it("accepte les mêmes fins de fichier que l'archive : espace avant « ; » et commentaire final (revue Codex)", () => {
    for (const fin of ["END-ISO-10303-21 ;\n", "END-ISO-10303-21; /* fin */\n", "END-ISO-10303-21;/*a*//*b*/ "]) {
      const step = assemblage.replace(/END-ISO-10303-21;\s*$/, fin);
      expect(moteur.lireSceneStep(step).objets).toHaveLength(2);
    }
    expect(() => moteur.lireSceneStep(assemblage.replace(/END-ISO-10303-21;\s*$/, "END-ISO-10303-21; /* coupé"))).toThrow(expect.objectContaining<Partial<ErreurExacte>>({ chemin: "fichier" }));
  });

  it("refuse un fichier irrécupérable ou sans solide exploitable", () => {
    expect(() => moteur.lireSceneStep(assemblage.replace(/END-ISO-10303-21;\s*$/, ""))).toThrow(expect.objectContaining<Partial<ErreurExacte>>({ chemin: "fichier" }));
    expect(() => moteur.lireSceneStep(surfaceSeule)).toThrow(expect.objectContaining<Partial<ErreurExacte>>({ chemin: "solides" }));
  });

  it("refuse une unité inconnue ou des unités différentes dans les représentations", () => {
    expect(() => moteur.lireSceneStep(assemblage.replaceAll("SI_UNIT(.MILLI.,.METRE.)", "SI_UNIT(.INCONNUE.,.METRE.)")))
      .toThrow(expect.objectContaining<Partial<ErreurExacte>>({ chemin: "unite" }));
    expect(() => moteur.lireSceneStep(assemblage.replace("SI_UNIT(.MILLI.,.METRE.)", "SI_UNIT(.CENTI.,.METRE.)")))
      .toThrow(expect.objectContaining<Partial<ErreurExacte>>({ chemin: "unite" }));
  });
});

describe("F15.3 — déclaration des unités STEP", () => {
  it("lit les unités de la représentation et non une définition orpheline, un commentaire ou une chaîne", () => {
    const step = `ISO-10303-21; DATA;
      /* #98 = (LENGTH_UNIT() SI_UNIT($,.METRE.)); */
      #10 = SHAPE_REPRESENTATION('SI_UNIT($,.METRE.);',(),#23);
      #23 = (GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNIT_ASSIGNED_CONTEXT((#24,#25)) REPRESENTATION_CONTEXT('',''));
      #24 /* unité de #10 */ = (LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.));
      #25 = (NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.));
      #30 = (GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNIT_ASSIGNED_CONTEXT((#31)) REPRESENTATION_CONTEXT('',''));
      #31 = (LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT($,.METRE.));
      ENDSEC; END-ISO-10303-21;`;
    expect(uniteDansStep(step)).toEqual({ libelle: "mm", metresParUnite: 0.001 });
    expect(uniteDansStep(step.replace("#23);", "#99);"))).toBeNull();
  });

  it("décide par le lexeur quand un commentaire précède la parenthèse : même unité homogène, même refus mm/cm (revue F15.3)", () => {
    const step = (unite36: string, commentaire: string) => `ISO-10303-21; DATA;
      #10 = SHAPE_REPRESENTATION('',(),#23);
      #23 = (GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNIT_ASSIGNED_CONTEXT((#24)) REPRESENTATION_CONTEXT('',''));
      #24 = (LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.));
      #36 = ADVANCED_BREP_SHAPE_REPRESENTATION${commentaire}('socle',(),#367);
      #367 = (GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNIT_ASSIGNED_CONTEXT((#368)) REPRESENTATION_CONTEXT('',''));
      #368 = (LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(${unite36},.METRE.));
      ENDSEC; END-ISO-10303-21;`;
    for (const commentaire of ["", " /* socle */ ", "/*a*//*b*/"]) {
      expect(uniteDansStep(step(".MILLI.", commentaire)), commentaire).toEqual({ libelle: "mm", metresParUnite: 0.001 });
      expect(uniteDansStep(step(".CENTI.", commentaire)), commentaire).toBeNull();
    }
  });

  it("lit le facteur d'une unité de longueur dérivée de la mesure liée", () => {
    const step = `ISO-10303-21; DATA;
      #10 = (REPRESENTATION('',(),#23) SHAPE_REPRESENTATION());
      #23 = (GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNIT_ASSIGNED_CONTEXT((#24)) REPRESENTATION_CONTEXT('',''));
      #24 = (CONVERSION_BASED_UNIT('INCH',#25) LENGTH_UNIT() NAMED_UNIT(#26));
      #25 = LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4),#27);
      #27 = (LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.));
      ENDSEC; END-ISO-10303-21;`;
    const unite = uniteDansStep(step)!;
    expect(unite.libelle).toBe("INCH");
    expect(unite.metresParUnite).toBeCloseTo(0.0254, 12);
    expect(uniteDansStep(step.replace("25.4),#27", "25.4),#24"))).toBeNull();
  });
});
