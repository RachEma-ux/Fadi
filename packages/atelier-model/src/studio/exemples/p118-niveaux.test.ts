import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyStudioCommands } from "../composition/commandes.js";
import { newStudioDocument, validateStudioDocument } from "../composition/document.js";
import type { StudioDocument } from "../composition/types.js";
import { exportStudioIfc } from "../ifc.js";
import { convertirExempleP118, convertirNiveauP118, lotsDeCommandes, ROLE_DALLE_P118, type ConversionNiveauP118 } from "./index.js";

/**
 * LOD-S3 : niveaux de P.118. Chaque feuille définit son niveau de document (clé, nom, cote de la source) ; murs et
 * dalles y sont rattachés, les ouvertures par leur mur ; les bases restent absolues. Attentes DÉRIVÉES du corpus.
 */

type Brut = Record<string, any>;
const JEU = JSON.parse(readFileSync(new URL("../../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as { domains: Brut };
const NIVEAUX = JEU.domains.floorDesign.levels as Record<string, Brut>;
const conversion = convertirExempleP118({ levels: JEU.domains.levels, floorDesign: JEU.domains.floorDesign });

function documentDe(c: Pick<ConversionNiveauP118, "niveauId" | "commandes">): StudioDocument {
  let doc = newStudioDocument(`doc-${c.niveauId}`);
  for (const lot of lotsDeCommandes(c.commandes)) doc = applyStudioCommands(doc, lot);
  return validateStudioDocument(doc);
}
/** Même conversion sans le niveau de document ni les rattachements : l'état LOD-S2 de la feuille. */
function sansNiveau(c: ConversionNiveauP118): ConversionNiveauP118 {
  const commandes = c.commandes.filter((x) => x.toolId !== "studio.niveau.definir").map((x) => {
    if (!("params" in x) || typeof x.params !== "object" || x.params === null || !("niveauId" in x.params)) return x;
    const { niveauId: _n, ...params } = x.params as unknown as Record<string, unknown>;
    return { ...x, params } as typeof x;
  });
  return { ...c, commandes };
}
/** Cote (z) du placement de chaque élément IFC nommé, par son nom (identifiant Studio). */
function cotesIfc(doc: StudioDocument, nom: string): Map<string, number> {
  const ifc = exportStudioIfc(doc, { studyName: "P.118", variantName: nom, timestamp: "2026-12-22T00:00:00Z" });
  const lignes = new Map([...ifc.matchAll(/^#(\d+)=(.*);$/gm)].map((m) => [m[1]!, m[2]!]));
  const de = (r: string) => lignes.get(r.replace("#", ""))!;
  const out = new Map<string, number>();
  for (const l of lignes.values()) {
    if (!/^IFC(WALL|WALLSTANDARDCASE|SLAB|DOOR|WINDOW)\(/.test(l)) continue;
    const nomElement = l.match(/^[A-Z]+\('[^']*',\$,'([^']*)'/)![1]!;
    const placement = de(l.match(/#\d+/)![0]);
    const axes = de(placement.match(/,(#\d+)\)$/)![1]!);
    out.set(nomElement, Number(de(axes.match(/\((#\d+),/)![1]!).match(/\(\(([^)]*)\)\)/)![1]!.split(",")[2]));
  }
  return out;
}

describe("LOD-S3 · niveaux de P.118", () => {
  it("un niveau de document par feuille : clé, nom et cote de la source, en tête des commandes", () => {
    expect(conversion.version).toBe(6);
    expect(conversion.niveaux.map((c) => c.niveauId)).toEqual(Object.keys(NIVEAUX).filter((k) => conversion.niveaux.some((c) => c.niveauId === k)));
    for (const c of conversion.niveaux) {
      const n = NIVEAUX[c.niveauId]!;
      expect(c.commandes[0]).toEqual({ toolId: "studio.niveau.definir", params: { id: c.niveauId, nom: n.name, cote: n.elevation } });
      expect(c.commandes.filter((x) => x.toolId === "studio.niveau.definir")).toHaveLength(1);
      expect(documentDe(c).niveaux).toEqual([{ id: c.niveauId, nom: n.name, cote: n.elevation }]);
    }
  });

  it("murs et dalles rattachés à leur niveau, ouvertures par leur mur ; poteaux de source hors document", () => {
    for (const c of conversion.niveaux) {
      const doc = documentDe(c);
      const archi = doc.architecture ?? [];
      const murs = archi.filter((x) => x.type === "wall");
      const dalles = archi.filter((x) => x.type === "slab");
      expect(murs.length).toBe(c.comptes.murs);
      expect(dalles.length).toBe(c.comptes.dalles);
      for (const x of [...murs, ...dalles]) expect(x).toMatchObject({ niveauId: c.niveauId });
      const ids = new Set(murs.map((m) => m.id));
      for (const o of archi.filter((x) => x.type === "opening")) expect(ids.has((o as { hostId: string }).hostId)).toBe(true);
      // Les poteaux de source ne sont pas des objets du document : aucun poteau, aucun rattachement annoncé.
      expect(archi.filter((x) => x.type === "column")).toEqual([]);
      expect(c.poteauxSource.length).toBe((NIVEAUX[c.niveauId]!.columns ?? []).length);
      const convention = c.rapport.conventions.find((x) => x.nom === "niveau · document")!;
      expect(convention.raison).toContain("poteaux de source hors document, non rattachés");
      expect(c.rapport.conventions.find((x) => x.nom === "IFC · Niveau de référence")).toMatchObject({ valeur: "étage vide à z = 0" });
      expect(c.rapport.conventions.some((x) => x.nom === "niveau · nom")).toBe(false);
    }
  });

  it("cotes jamais comptées deux fois : bases et cotes IFC identiques avec ou sans niveau", () => {
    for (const c of conversion.niveaux) {
      const avec = documentDe(c), sans = documentDe(sansNiveau(c));
      expect((avec.architecture ?? []).map((x) => ("base" in x ? x.base : null))).toEqual((sans.architecture ?? []).map((x) => ("base" in x ? x.base : null)));
      const cAvec = cotesIfc(avec, c.nom), cSans = cotesIfc(sans, c.nom);
      expect(cAvec.size).toBeGreaterThan(0);
      expect([...cAvec]).toEqual([...cSans]);
      for (const m of (avec.architecture ?? []).filter((x) => x.type === "wall")) expect(cAvec.get(m.id)).toBeCloseTo(NIVEAUX[c.niveauId]!.elevation, 9);
    }
  });

  it("changer la cote du niveau translate une seule fois tout ce qui lui est rattaché", () => {
    const c = conversion.niveaux.find((x) => (NIVEAUX[x.niveauId]!.paths as Brut[]).some((p) => p.role === ROLE_DALLE_P118))!;
    const doc = documentDe(c);
    const niveau = doc.niveaux![0]!;
    const deplace = applyStudioCommands(doc, [{ toolId: "studio.niveau.definir", params: { ...niveau, cote: niveau.cote + 1.5 } }]);
    const avant = new Map((doc.architecture ?? []).map((x) => [x.id, "base" in x ? x.base : null]));
    for (const x of deplace.architecture ?? []) {
      if (!("base" in x)) continue;
      expect(x.base).toBeCloseTo((avant.get(x.id) as number) + 1.5, 9);
    }
    expect(deplace.niveaux![0]!.cote).toBeCloseTo(niveau.cote + 1.5, 9);
  });

  it("nom absent dans la source : l'identifiant sert de nom, et le rapport le signale", () => {
    const { name: _nom, ...sansNom } = NIVEAUX["rdc"]!;
    const c = convertirNiveauP118(sansNom);
    expect(c.commandes[0]).toEqual({ toolId: "studio.niveau.definir", params: { id: "rdc", nom: "rdc", cote: NIVEAUX["rdc"]!.elevation } });
    expect(c.rapport.conventions.find((x) => x.nom === "niveau · nom")).toEqual({ nom: "niveau · nom", valeur: "rdc", raison: "nom absent dans la source : l'identifiant du niveau sert de nom" });
  });

  it("niveau impossible à créer : refus identifié, objets laissés sur la feuille à leur cote", () => {
    const c = convertirNiveauP118({ ...NIVEAUX["rdc"]!, name: "x".repeat(200) });
    expect(c.commandes.some((x) => x.toolId === "studio.niveau.definir")).toBe(false);
    expect(c.rapport.refus.find((r) => r.famille === "niveau")?.raison).toMatch(/^niveau de document non créé/);
    const doc = documentDe(c);
    expect(doc.niveaux ?? []).toEqual([]);
    expect((doc.architecture ?? []).every((x) => !("niveauId" in x))).toBe(true);
    expect(c.rapport.conventions.some((x) => x.nom === "niveau · document")).toBe(false);
  });
});
