/** STEP abîmé ou incomplet (E71) : aucune forme déclarée n'est perdue sans être comptée ; aller et retour mesuré. */
import { beforeAll, describe, expect, it } from "vitest";
import { MoteurExact } from "./index.js";
import { formesDuStep } from "./step-formes.js";

const H = { horodatage: "2026-12-25T10:00:00", nomFichier: "essai.step" };
const carre = (c: number, x: number) => [{ x, y: 0 }, { x: x + c, y: 0 }, { x: x + c, y: c }, { x, y: c }];
const prisme = (c: number, x: number) => ({ extrusion: { profil: carre(c, x), z0: 0, hauteur: 1 } });

describe("STEP abîmé : ce qui n'est pas lu est compté", () => {
  let M: MoteurExact;
  /** Une pièce de deux solides, et une autre d'un seul. */
  let step: string;
  beforeAll(async () => {
    M = await MoteurExact.charger();
    step = M.exporterStepPieces([{ nom: "double", solides: [prisme(1, 0), prisme(2, 5)] }, { nom: "simple", solides: [prisme(1, 10)] }], H);
  });
  const motifs = (t: string) => M.lireSceneStep(t).ignores.map((i) => i.motif);

  it("fichier sain : trois solides déclarés, trois lus, rien d'ignoré", () => {
    expect(formesDuStep(step)).toEqual({ solides: 3, ouvertes: 0, ouvertesVoisines: 0, representationsOuvertes: 0, repetees: false, abimes: 0 });
    expect(M.lireSolidesStep(step)).toMatchObject({ solides: { length: 3 }, nonReprises: 0 });
    expect(motifs(step)).toEqual([]);
  });

  it.each(["MANIFOLD_SOLID_BREP", "CLOSED_SHELL", "ADVANCED_FACE", "PLANE", "EDGE_LOOP"])("%s remplacée par une entité inconnue : un solide de moins, et c'est dit", (type) => {
    const abime = step.replace(new RegExp(`= ?${type}\\(`), "= ENTITE_INCONNUE(");
    expect(M.lireSolidesStep(abime)).toMatchObject({ solides: { length: 2 }, nonReprises: 1 });
    expect(M.lireSceneStep(abime).objets).toHaveLength(2);
    // Solide entier perdu : le noyau se tait. Solide troué : il rend une coque ouverte, déjà signalée.
    expect(new Set(motifs(abime))).toEqual(new Set([["MANIFOLD_SOLID_BREP", "CLOSED_SHELL"].includes(type) ? "solide-non-lu" : "sans-solide"]));
  });

  it.each(["CLOSED_SHELL", "ADVANCED_FACE"])("%s absente alors qu'un solide la cite : même compte", (type) => {
    const troue = step.replace(new RegExp(`#\\d+ ?= ?${type}\\([^;]*;`), "");
    expect(M.lireSolidesStep(troue)).toMatchObject({ solides: { length: 2 }, nonReprises: 1 });
    expect(motifs(troue)).toHaveLength(1);
  });

  it("pièce d'un seul solide perdue : déjà dite par le noyau, pas une seconde fois", () => {
    const i = step.lastIndexOf("MANIFOLD_SOLID_BREP(");
    const abime = `${step.slice(0, i)}ENTITE_INCONNUE(${step.slice(i + "MANIFOLD_SOLID_BREP(".length)}`;
    expect(M.lireSolidesStep(abime).nonReprises).toBe(1);
    expect(motifs(abime)).toEqual(["sans-solide"]);
  });

  it("entité inconnue que rien ne cite : aucun solide perdu, rien de signalé", () => {
    const de_plus = step.replace("DATA;", "DATA;\n#900001 = ENTITE_INCONNUE('x',(1.,2.));");
    expect(M.lireSolidesStep(de_plus)).toMatchObject({ solides: { length: 3 }, nonReprises: 0 });
    expect(motifs(de_plus)).toEqual([]);
  });

  it("noms et commentaires qui ressemblent à des entités : sans effet sur le compte", () => {
    const pieges = step.replace("DATA;", "DATA;\n/* #900002 = SHAPE_REPRESENTATION('',(#1),#2); */ #900003 = ENTITE_INCONNUE('SHAPE_REPRESENTATION('''',(#1));');");
    expect(formesDuStep(pieges)).toMatchObject({ solides: 3, ouvertes: 0 });
  });

  it("coupé au milieu, ou aucune forme lisible : refus en français, rien de lu", () => {
    expect(() => M.lireSolidesStep(step.slice(0, step.length / 2))).toThrow(/fin du fichier STEP absente/);
    const vide = step.replace(/= ?CARTESIAN_POINT\(/g, "= ENTITE_INCONNUE(");
    expect(M.lireSolidesStep(vide)).toEqual({ solides: [], nonReprises: 3 });
    expect(() => M.lireSceneStep(vide)).toThrow(/aucun solide STEP exploitable/);
  });

  it("aller et retour de trois prismes : écart de volume et de boîte sous le micromètre", () => {
    const lus = M.lireSolidesStep(step).solides;
    const attendus = [{ v: 1, min: 0, max: 1 }, { v: 4, min: 5, max: 7 }, { v: 1, min: 10, max: 11 }];
    let ecart = 0;
    lus.forEach((s, i) => {
      const xs = s.maillage.positions.filter((_, k) => k % 3 === 0);
      ecart = Math.max(ecart, Math.abs(s.volume - attendus[i]!.v), Math.abs(Math.min(...xs) - attendus[i]!.min), Math.abs(Math.max(...xs) - attendus[i]!.max));
    });
    expect(lus).toHaveLength(3);
    expect(ecart).toBeLessThan(1e-6);
  });
});

describe("relevé des formes déclarées", () => {
  const fichier = (...lignes: string[]) => `ISO-10303-21;\nDATA;\n${lignes.join("\n")}\nENDSEC;\nEND-ISO-10303-21;`;

  it("surface seule, solide et triangulation : trois natures", () => {
    const f = formesDuStep(fichier(
      "#1=SHAPE_REPRESENTATION('',(#10,#11),#99);", "#10=AXIS2_PLACEMENT_3D('',#50,$,$);", "#11=SHELL_BASED_SURFACE_MODEL('',(#51));",
      "#2=ADVANCED_BREP_SHAPE_REPRESENTATION('',(#10,#12),#99);", "#12=MANIFOLD_SOLID_BREP('',#52);",
      "#3=TESSELLATED_SHAPE_REPRESENTATION('',(#13,#14),#99);", "#13=TESSELLATED_SOLID('',(#53),#12);", "#14=TESSELLATED_SOLID('',(#54),$);",
    ));
    // La triangulation rattachée au solide n'est que son affichage ; l'autre est une forme sans solide exact.
    expect(f).toMatchObject({ solides: 1, ouvertes: 2, representationsOuvertes: 2, repetees: false });
  });

  it("pièce posée deux fois : le compte passe par les solides abîmés", () => {
    const pose = ["#1=NEXT_ASSEMBLY_USAGE_OCCURRENCE('1','','',#70,#71,$);", "#2=NEXT_ASSEMBLY_USAGE_OCCURRENCE('2','','',#70,#71,$);"];
    const vue = "#3=ADVANCED_BREP_SHAPE_REPRESENTATION('',(#4),#99);";
    expect(formesDuStep(fichier(...pose, vue, "#4=MANIFOLD_SOLID_BREP('',#5);", "#5=CLOSED_SHELL('',());"))).toMatchObject({ repetees: true, abimes: 0 });
    expect(formesDuStep(fichier(...pose, vue, "#4=MANIFOLD_SOLID_BREP('',#5);"))).toMatchObject({ repetees: true, abimes: 1 });
  });
});
