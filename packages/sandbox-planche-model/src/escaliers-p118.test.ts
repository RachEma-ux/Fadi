import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { releverEscaliersP118 } from "./escaliers-p118.js";

const source = readFileSync(new URL("../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8");
type Etage = {
  elevation: number;
  meta: { stairA: { endLevel: string; distribution: number[]; landings: number[]; risers: number } };
  stairs: Record<string, unknown>[];
};
function temoin() {
  const modele = JSON.parse(source) as {
    sourceVersion?: string;
    domains: { floorDesign: {
      levels: Record<string, Etage> & { ss: Etage; rdc: Etage };
      meta: { stairAV818: { checks: { modelMetres: boolean } } };
    } };
  };
  const niveaux = modele.domains.floorDesign.levels;
  const ss = niveaux.ss;
  const premiere = ss.stairs.find(s => s.id === "EX118-ss-V818-A-S1")!;
  return { modele, niveaux, ss, premiere };
}

describe("LOD-1 · relevé documentaire des escaliers P.118", () => {
  it("trace chaque ligne du témoin et écarte les cinq références sans compter les arrivées deux fois", () => {
    const { modele, niveaux } = temoin();
    const avant = JSON.stringify(modele);
    const r = releverEscaliersP118(modele);
    expect(JSON.stringify(modele)).toBe(avant);
    expect(r.source).toMatchObject({ nativeId: "p118-demo-v819", version: "8.19.0" });
    expect(r.motifs).toEqual([]);
    expect(r.entrees).toHaveLength(32);
    expect(new Set(r.entrees.map(v => v.id)).size).toBe(32);
    for (const v of r.entrees) {
      const brut = niveaux[v.niveau]!.stairs[v.index]!;
      expect(v.id).toBe(brut.id);
      expect(v.a).toEqual(brut.a);
      expect(v.b).toEqual(brut.b);
      expect(v.referencePlan).toBe(brut.planReferenceOnly ?? null);
      expect(v.contremarches).toBe(brut.risers ?? null);
    }
    const references = r.entrees.filter(v => v.statut === "référence de plan");
    expect(references.map(v => v.niveau).sort()).toEqual(["mezz", "mezz", "r3", "r3", "r3"]);
    const ids = r.liaisons.flatMap(l => l.volees);
    expect(ids).toHaveLength(15);
    expect(new Set(ids)).toEqual(new Set(r.entrees.filter(v => v.statut === "documentée").map(v => v.id)));
    expect(references.every(v => !ids.includes(v.id!))).toBe(true);
  });

  it("recoupe les cinq liaisons avec les fiches d’étage et conserve le repère, les valeurs et leur révision", () => {
    const { modele, premiere, ss } = temoin();
    const r = releverEscaliersP118(modele);
    expect(r.liaisons.map(l => [l.depart, l.arrivee])).toEqual([
      ["ss", "rdc"], ["rdc", "mezz"], ["mezz", "r1"], ["r1", "r2"], ["r2", "r3"],
    ]);
    expect(r.liaisons.reduce((n, l) => n + l.contremarches, 0)).toBe(115);
    expect(r.liaisons[0]).toEqual({
      groupe: "A", depart: "ss", arrivee: "rdc", altitudeDepart: -3.2, altitudeArrivee: 0,
      volees: ["EX118-ss-V818-A-S1", "EX118-ss-V818-A-S2", "EX118-ss-V818-A-S3"],
      contremarches: 23, paliers: [1.5, 1.5],
    });
    const v = r.entrees.find(e => e.id === premiere.id)!;
    expect(v).toMatchObject({ revision: "8.18", decalage: 0, largeur: 1.3, epaisseurPaillasse: 0.18, contremarches: 7 });
    expect(v.a).not.toBe(premiere.a);
    expect(r.liaisons[0]!.paliers).not.toBe(ss.meta.stairA.landings);
  });

  it("conserve les motifs des quatre B-bas et des huit entrées incomplètes, sans déduire les contremarches", () => {
    const r = releverEscaliersP118(temoin().modele);
    const refus = r.entrees.filter(v => v.statut === "non évaluée");
    expect(refus).toHaveLength(12);
    const bas = refus.filter(v => v.groupe === "B-bas");
    expect(bas).toHaveLength(4);
    expect(bas.every(v => v.arrivee === null && v.motifs.includes("targetLevel absent ou invalide"))).toBe(true);
    const autres = refus.filter(v => v.referencePlan === null);
    expect(autres).toHaveLength(8);
    for (const v of autres) {
      expect(v.marches).toBe(10);
      expect(v.contremarches).toBeNull();
      expect(v.motifs).toEqual(expect.arrayContaining([
        "planReferenceOnly absent ou invalide", "stairGroup absent ou invalide", "risers absent ou invalide",
      ]));
    }
  });

  it("ignore l’ordre des niveaux et des lignes pour déterminer les liaisons", () => {
    const { modele, niveaux } = temoin();
    const attendu = releverEscaliersP118(modele);
    for (const n of Object.values(niveaux)) n.stairs.reverse();
    modele.domains.floorDesign.levels = Object.fromEntries(Object.entries(niveaux).reverse()) as typeof niveaux;
    expect(releverEscaliersP118(modele).liaisons).toEqual([...attendu.liaisons].reverse());
  });

  it.each([
    ["targetLevel", undefined], ["targetLevel", "mezz"], ["sourceLevel", "rdc"],
    ["risers", undefined], ["risers", 7.5], ["baseOffset", 1], ["height", 0],
    ["width", NaN], ["waistThickness", null], ["designRevision", "autre"],
    ["a", [1, Infinity]], ["planReferenceOnly", "false"], ["id", "EX118-ss-V818-A-S2"],
  ])("isole une anomalie de %s (%j) sans compléter la volée ni affecter les autres départs", (cle, valeur) => {
    const { modele, premiere } = temoin();
    premiere[cle as string] = valeur;
    const r = releverEscaliersP118(modele);
    expect(r.liaisons).toHaveLength(4);
    expect(r.liaisons.some(l => l.depart === "ss")).toBe(false);
    const groupe = r.entrees.filter(v => v.niveau === "ss" && v.groupe === "A");
    expect(groupe.every(v => v.statut === "non évaluée" && v.motifs.length)).toBe(true);
  });

  it("ne remplace pas une fiche incohérente par un calcul", () => {
    const { modele, ss } = temoin();
    ss.meta.stairA.risers++;
    const r = releverEscaliersP118(modele);
    expect(r.liaisons).toHaveLength(4);
    expect(r.entrees[0]!.motifs).toContain("total de contremarches ou dénivelé incohérent");
  });

  it("refuse le rapprochement sans source ou unité, sans perdre les entrées", () => {
    const { modele } = temoin();
    delete modele.sourceVersion;
    modele.domains.floorDesign.meta.stairAV818.checks.modelMetres = false;
    const r = releverEscaliersP118(modele);
    expect(r.motifs).toEqual(["provenance du modèle incomplète", "unité du relevé A non documentée"]);
    expect(r.liaisons).toEqual([]);
    expect(r.entrees).toHaveLength(32);
  });

  it("signale une source absente ou mal formée", () => {
    expect(releverEscaliersP118(null).motifs).toContain("domains.floorDesign.levels absent ou vide");
    const { modele, niveaux } = temoin();
    Object.assign(niveaux.ss, { stairs: null });
    expect(releverEscaliersP118(modele).motifs).toContain("ss : tableau stairs absent ou invalide");
  });

  it("distingue un départ déclaré sans volées d’un niveau sans départ", () => {
    const { modele, ss } = temoin();
    ss.stairs = [];
    const r = releverEscaliersP118(modele);
    expect(r.motifs).toEqual(["ss : départ A déclaré sans volée physique identifiable"]);
    expect(r.liaisons).toHaveLength(4);
  });

  it("ne restitue pas de liaison lorsque la cible ou les paliers sont absents", () => {
    const { modele, niveaux, ss } = temoin();
    ss.meta.stairA.landings = [];
    delete niveaux.r3;
    const r = releverEscaliersP118(modele);
    expect(r.liaisons.map(l => l.depart)).toEqual(["rdc", "mezz", "r1"]);
    expect(r.entrees.filter(v => v.groupe === "A" && (v.niveau === "ss" || v.niveau === "r2"))
      .every(v => v.statut === "non évaluée" && v.motifs.length)).toBe(true);
  });
});
