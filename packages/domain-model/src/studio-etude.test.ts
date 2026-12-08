import { expect, it, vi } from "vitest";
import { ouvrirTransfertPrive, ResultatEtudeSchema, SiteContextSchema } from "./studio-etude.js";

const ref = { id: "r", revision: "v1" };
const transfert = { format: "fadi.private-transfer/1", requeteId: "t1", ressource: ref, espaceSource: "a", destinataireId: "b", usage: "partage" };
it("réévalue le droit au nouvel accès avec le même transfert", async () => {
  const autorite = { autoriser: vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false), ouvrir: vi.fn().mockResolvedValue(ref) };
  expect(await ouvrirTransfertPrive(transfert, autorite)).toEqual(ref);
  await expect(ouvrirTransfertPrive(transfert, autorite)).rejects.toThrow(/refusé/);
  expect(autorite.ouvrir).toHaveBeenCalledTimes(1);
  await expect(ouvrirTransfertPrive({ ...transfert, autorise: true }, autorite)).rejects.toThrow();
  expect(autorite.autoriser).toHaveBeenCalledTimes(2);
});
it("distingue surface déclarée, mesure absente et repère cadastral", () => {
  const perimetre = { role: "parcelle-juridique", geometrie: ref, repere: { type:"cadastral",crs:"EPSG:2056",unite:"m" },surfaceDeclaree:{ m2:800, source:ref },surfaceMesuree:null };
  const site = { format:"fadi.site-context/1",site:ref,perimetres:[perimetre],transformations:[] };
  expect(SiteContextSchema.parse(site)).toEqual(site);
  expect(SiteContextSchema.safeParse({ ...site, perimetres:[{ ...perimetre,repere:{type:"local"} }] }).success).toBe(false);
});
it("sépare la représentation du résultat et exige unités et versions", () => {
  const resultat = { format:"studio.analysis-result/1",resultat:ref,definition:ref,executionId:"job",empreinteEntrees:"f".repeat(64),methode:ref,sources:[ref],valeurs:[{ grandeur:"aire",valeur:1,unite:"m2" }],geometries:[],couverture:0.5,qualite:"partielle",limites:["hors emprise"] };
  expect(ResultatEtudeSchema.parse(resultat)).toEqual(resultat);
  for (const diff of [{ style:ref },{ valeurs:[{ grandeur:"aire",valeur:1 }] },{ definition:{ id:"r" } }]) {
    expect(ResultatEtudeSchema.safeParse({ ...resultat,...diff }).success).toBe(false);
  }
});
