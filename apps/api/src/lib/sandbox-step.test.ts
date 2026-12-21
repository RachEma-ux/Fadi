import { MoteurExact } from "@parcours/geometry-exact";
import type { LectureStepFabricant } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { DELAI_LECTURE_STEP_MS, formatEnteteStep, lireStepSandbox } from "./sandbox-step.js";

const texte = (entete: string) => Buffer.from(`ISO-10303-21;\nHEADER;\n${entete}\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;`);

describe("Lecture STEP du Sandbox", () => {
  it("distingue FILE_SCHEMA de la description et des commentaires Part 21", () => {
    expect(formatEnteteStep(texte("FILE_DESCRIPTION(('IFC4'),'2;1'); FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));"))).toBe("step");
    expect(formatEnteteStep(texte("/* FILE_SCHEMA(('AUTOMOTIVE_DESIGN')); */ FILE_SCHEMA(('IFC4X3_ADD2'));"))).toBe("ifc");
    expect(formatEnteteStep(texte("FILE_DESCRIPTION(('FILE_SCHEMA((''IFC4''));'),'2;1');"))).toBeNull();
    expect(formatEnteteStep(texte("FILE_SCHEMA(('IFC4','AUTOMOTIVE_DESIGN'));"))).toBeNull();
    expect(formatEnteteStep(texte("FILE_SCHEMA((''));"))).toBeNull();
    expect(formatEnteteStep(Buffer.from("ISO-10303-21;"))).toBeNull();
  });

  it("renvoie des maillages métriques et l'unité source par le travailleur Node", async () => {
    const moteur = await MoteurExact.charger();
    const profil = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 }, { x: 0, y: 2 }];
    const step = moteur.exporterStepPieces([{ nom: "Bloc", solides: [{ extrusion: { profil, z0: 0, hauteur: 3 } }] }], {
      horodatage: "2026-12-19T00:00:00", nomFichier: "temoin-sandbox.step",
    });
    const r = await lireStepSandbox(Buffer.from(step), new AbortController().signal);
    if (!r.ok) throw new Error(r.code);
    const lu = JSON.parse(r.contenu) as LectureStepFabricant;
    expect(lu.lecture).toMatchObject({ format: "step", uniteFichier: 1, axeFichier: "z" });
    expect(lu.uniteSource.metresParUnite).toBe(0.001);
    expect(lu.chemins).toEqual([["Bloc"]]);
    expect(lu.lecture.objets).toHaveLength(1);
    expect(lu.lecture.objets[0]!.triangles.length).toBeGreaterThan(0);
    const positions = lu.lecture.objets[0]!.positions;
    const dimensions = [0, 1, 2].map((axe) => {
      const coordonnees = positions.filter((_, i) => i % 3 === axe);
      return Math.max(...coordonnees) - Math.min(...coordonnees);
    });
    expect(dimensions).toEqual([1, 2, 3]);
  });

  it("refuse avant le calcul un fichier IFC et libère une requête déjà annulée", async () => {
    const signal = new AbortController();
    expect(await lireStepSandbox(texte("FILE_SCHEMA(('IFC4'));"), signal.signal)).toEqual({ ok: false, code: "step_fichier" });
    signal.abort();
    expect(await lireStepSandbox(texte("FILE_SCHEMA(('AUTOMOTIVE_DESIGN'));"), signal.signal)).toEqual({ ok: false, code: "step_indisponible" });
  });

  it("rend le refus d'unité du lecteur par le travailleur, sans scène (B8.3b)", async () => {
    const moteur = await MoteurExact.charger();
    const profil = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 }, { x: 0, y: 2 }];
    const step = moteur.exporterStepPieces([{ nom: "Bloc", solides: [{ extrusion: { profil, z0: 0, hauteur: 3 } }] }], {
      horodatage: "2026-12-21T00:00:00", nomFichier: "temoin-unite.step",
    });
    const inconnue = step.replaceAll("SI_UNIT(.MILLI.,.METRE.)", "SI_UNIT(.INCONNUE.,.METRE.)");
    expect(inconnue).not.toBe(step);
    expect(await lireStepSandbox(Buffer.from(inconnue), new AbortController().signal)).toEqual({ ok: false, code: "step_unite" });
  });

  it("arrête le travailleur au délai et rend un code distinct de la taille (B8.3b)", async () => {
    const moteur = await MoteurExact.charger();
    const profil = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 }, { x: 0, y: 2 }];
    const step = moteur.exporterStepPieces([{ nom: "Bloc", solides: [{ extrusion: { profil, z0: 0, hauteur: 3 } }] }], {
      horodatage: "2026-12-21T00:00:00", nomFichier: "temoin-delai.step",
    });
    // Délai réglable pour le témoin seulement : le chargement d'OCCT dure à lui seul bien plus d'une milliseconde.
    expect(await lireStepSandbox(Buffer.from(step), new AbortController().signal, { delaiMs: 1 })).toEqual({ ok: false, code: "step_trop_long" });
    expect(DELAI_LECTURE_STEP_MS).toBe(15_000);
  });
});
