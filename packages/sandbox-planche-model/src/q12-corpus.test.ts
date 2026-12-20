import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { empreintePlanche, lireModelePlanche } from "./delta.js";
import { surfaceDalle } from "./dalles.js";
import { boiteOccurrence, volume } from "./geometrie-libre.js";
import { reconstruireCorpusQ12, type NiveauCorpusQ12, type ObjetCorpusQ12 } from "./q12-corpus.js";

type Admis = Extract<ObjetCorpusQ12, { etat: "admis" }>;

function resultat(source: unknown) {
  const r = reconstruireCorpusQ12(source);
  if (!r.ok) throw Error(JSON.stringify(r));
  return r;
}

function admis(niveau: NiveauCorpusQ12, sourceId: string): Admis {
  const o = niveau.objets.find(o => o.sourceId === sourceId);
  if (o?.etat !== "admis") throw Error(JSON.stringify(o));
  return o;
}

const mur = { id: "mur-test", kind: "wall", a: [1, 0], b: [7, 0], thickness: 0.2, height: 3, lineRef: "axe" };
const porte = { id: "porte-test", kind: "door", hostWallId: mur.id, t: 0.5, width: 1.2, height: 2, sill: 0 };
const fenetre = { ...porte, id: "fenetre-test", kind: "window", t: 0.8, width: 0.6, height: 0.8, sill: 1 };
const dalle = {
  id: "dalle-test", kind: "path", role: "floor-slab", closed: true, cadSolid: true, baseOffset: -0.2, height: 0.4,
  thickness: 0.1, points: [[0, 0], [6, 0], [6, 4], [0, 4]],
  holes: [{ id: "contour-lu", kind: "poly", poly: [[2, 1], [3, 1], [3, 2], [2, 2]] }],
};

function sourceDeTest() {
  const niveau = { id: "niveau-test", name: "Niveau témoin", elevation: 4, height: 3 };
  const plan = { ...niveau, walls: [mur], doors: [porte], windows: [fenetre], paths: [dalle] };
  return structuredClone({
    nativeId: "p118-demo-v819", sourceVersion: "8.19.0", exampleId: "p118-exemple-complet",
    domains: { levels: [niveau], floorDesign: { levels: { "niveau-test": plan } } },
  });
}

describe("Q12 · reconstruction du corpus à l'aide des poseurs natifs", () => {
  it("conserve les liens source, le niveau et le métré de chaque objet après relecture", () => {
    const source = sourceDeTest();
    const avant = structuredClone(source);
    const r = resultat(source);
    const n = r.niveaux[0]!;
    expect(r.provenance).toEqual({
      nativeId: "p118-demo-v819", sourceVersion: "8.19.0", unite: "m", statut: "reconstruit depuis le corpus versionné",
    });
    const murLu = admis(n, mur.id), porteLue = admis(n, porte.id), fenetreLue = admis(n, fenetre.id), dalleLue = admis(n, dalle.id);
    expect(porteLue).toMatchObject({ famille: "porte", hoteId: murLu.id, hoteSourceId: mur.id, occurrence: murLu.occurrence, pivotement: "non évalué" });
    expect(fenetreLue).toMatchObject({ famille: "fenetre", hoteId: murLu.id, hoteSourceId: mur.id, occurrence: murLu.occurrence });
    expect(dalleLue).toMatchObject({ tremies: [{ rang: 0, sourceId: "contour-lu" }] });
    const modele = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))!;
    expect(modele).not.toBeNull();
    expect(empreintePlanche(modele)).toBe(empreintePlanche(r.modele));
    for (const o of [murLu, dalleLue]) expect(modele.racine.occurrences[o.occurrence]?.niveau).toBe(n.id);
    expect(modele.annotations?.menuiseriesGenerees).toBeUndefined();
    const murNatif = modele.annotations!.murs![murLu.id]!;
    expect(murNatif.baies).toHaveLength(2);
    expect(murNatif.baies?.[0]).toMatchObject({ id: porteLue.id, distance: 2.4, allege: 0 });
    expect(volume(modele, murLu.occurrence)).toBeCloseTo(6 * 0.2 * 3 - (1.2 * 2 + 0.6 * 0.8) * 0.2, 8);
    const dalleNative = modele.annotations!.dalles![dalleLue.id]!;
    expect(dalleNative.epaisseur).toBe(0.4);
    expect(surfaceDalle(dalleNative)).toBe(23);
    expect(volume(modele, dalleLue.occurrence)).toBeCloseTo(23 * 0.4, 8);
    const boite = boiteOccurrence(modele, dalleLue.occurrence)!;
    expect(boite.min.z).toBeCloseTo(3.8, 8);
    expect(boite.max.z).toBeCloseTo(4.2, 8);
    expect(source).toEqual(avant);
  });

  it("consigne le mur et l'hôte ambigus, l'identifiant absent et le contour invalide sans attribuer de quantité", () => {
    const source = sourceDeTest();
    const plan = source.domains.floorDesign.levels["niveau-test"];
    plan.walls.push(structuredClone(mur));
    plan.windows.push({ ...fenetre, id: "" });
    plan.paths[0]!.holes[0]!.poly[0] = [30, 50];
    const r = resultat(source);
    const n = r.niveaux[0]!;
    expect(n.comptes).toEqual({
      mur: { admis: 0, refuses: 2 }, porte: { admis: 0, refuses: 1 }, fenetre: { admis: 0, refuses: 2 }, dalle: { admis: 0, refuses: 1 },
    });
    expect(n.objets).toEqual([
      { etat: "refuse", famille: "mur", sourceId: mur.id, motif: "identifiant-double", detail: mur.id },
      { etat: "refuse", famille: "mur", sourceId: mur.id, motif: "identifiant-double", detail: mur.id },
      { etat: "refuse", famille: "porte", sourceId: porte.id, motif: "hote-refuse", detail: mur.id },
      { etat: "refuse", famille: "fenetre", sourceId: fenetre.id, motif: "hote-refuse", detail: mur.id },
      { etat: "refuse", famille: "fenetre", sourceId: null, motif: "identifiant-absent" },
      { etat: "refuse", famille: "dalle", sourceId: dalle.id, motif: "pose-refusee", detail: "tremie" },
    ]);
    expect(Object.keys(r.modele.racine.occurrences)).toEqual([]);
  });

  it("différencie un niveau incohérent, un hôte d'un autre niveau et une allège invalide", () => {
    const source = sourceDeTest();
    const { domains } = source;
    const plan = domains.floorDesign.levels["niveau-test"];
    const autre = { id: "autre", name: "Autre niveau", elevation: 10, height: 3 };
    domains.levels.push(autre);
    const plans = domains.floorDesign.levels as Record<string, typeof plan>;
    plans[autre.id] = {
      ...autre, elevation: 11, walls: [{ ...mur, id: "autre-mur" }], doors: [], windows: [], paths: [],
    };
    plan.doors[0]!.hostWallId = "autre-mur";
    plan.windows[0]!.sill = -1;
    const r = resultat(source);
    expect(r.niveaux[0]!.objets).toEqual(expect.arrayContaining([
      { etat: "refuse", famille: "porte", sourceId: porte.id, motif: "hote-contradictoire", detail: "autre-mur" },
      { etat: "refuse", famille: "fenetre", sourceId: fenetre.id, motif: "champ-invalide", detail: "sill" },
    ]));
    expect(r.niveaux[1]).toMatchObject({
      id: null, comptes: { mur: { admis: 0, refuses: 1 } },
      objets: [{ etat: "refuse", famille: "mur", sourceId: "autre-mur", motif: "niveau-refuse" }],
    });
  });

  it("refuse une version étrangère et signale un registre ou une famille non fournis", () => {
    expect(reconstruireCorpusQ12(null)).toEqual({ ok: false, motif: "corpus-inconnu" });
    const source = sourceDeTest();
    expect(reconstruireCorpusQ12({ ...source, sourceVersion: "0" })).toEqual({ ok: false, motif: "corpus-inconnu" });
    expect(reconstruireCorpusQ12({ ...source, domains: { ...source.domains, levels: [] } })).toEqual({ ok: false, motif: "niveaux-incoherents" });
    const fragments = source.domains.floorDesign.levels as Record<string, Record<string, unknown>>;
    delete fragments["niveau-test"]!["doors"];
    expect(reconstruireCorpusQ12(source)).toEqual({ ok: false, motif: "famille-invalide", detail: "niveau-test.doors" });
  });
});

it("reconstruit la source P.118 par niveau avec les témoins du RDC", () => {
  const chemin = new URL("../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url);
  const r = resultat(JSON.parse(readFileSync(chemin, "utf8")));
  expect(r.niveaux.map(n => [n.sourceId, ...Object.values(n.comptes).map(c => c.admis)])).toEqual([
    ["ss", 23, 10, 0, 1], ["rdc", 39, 16, 22, 1], ["mezz", 45, 12, 26, 1],
    ["r1", 40, 17, 26, 1], ["r2", 37, 14, 26, 1], ["r3", 36, 15, 26, 1],
  ]);
  const objets = r.niveaux.flatMap(n => n.objets);
  expect(objets.filter(o => o.etat === "refuse")).toEqual([]);
  const baies = objets.flatMap(o => o.etat === "admis" && (o.famille === "porte" || o.famille === "fenetre") ? [o.id] : []);
  expect(new Set(baies).size).toBe(210);
  expect(r.niveaux.map(n => n.objets.reduce((total, o) => total + (o.etat === "admis" && o.famille === "dalle" ? o.tremies.length : 0), 0))).toEqual([0, 4, 4, 4, 4, 4]);
  expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))).not.toBeNull();
  const rdc = r.niveaux[1]!;
  const murRdc = admis(rdc, "EX118-rdc-W-009");
  expect(admis(rdc, "EX118-rdc-D-002")).toMatchObject({ hoteId: murRdc.id, hoteSourceId: murRdc.sourceId, occurrence: murRdc.occurrence });
  expect(admis(rdc, "EX118-rdc-SLAB-0")).toMatchObject({
    tremies: [
      { rang: 0, sourceId: "EX118-rdc-V815-MC-VOID" }, { rang: 1, sourceId: "EX118-rdc-V818-VOID-ASC" },
      { rang: 2, sourceId: "EX118-rdc-V818-VOID-A" }, { rang: 3, sourceId: "EX118-rdc-V819-B-VOID" },
    ],
  });
}, 40_000);
