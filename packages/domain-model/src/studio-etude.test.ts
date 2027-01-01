import { expect, it, vi } from "vitest";
import { aDonneeReelle, DefinitionEtudeSchema, HandoffEtudeSchema, ouvrirTransfertPrive, ReferenceDiagrammeEtudeSchema, RepresentationEtudeSchema, ResultatEtudeSchema, sansEstimationRemplacee, SelectionContexteStudio05Schema, SiteContextSchema } from "./studio-etude.js";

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
it("refuse de greffer un brouillon graphique à une définition et une méthode à sa vue", () => {
  const etude = {
    format: "studio.study-definition/1", etude: ref, espaceId: "w", proprietaireId: "u",
    question: "Accès au site", site: ref, sources: [], scenarios: [], methode: ref,
    parametres: {}, unites: [], reperes: [], hypotheses: [],
  };
  const vue = {
    format: "studio.representation/1", representation: ref, resultats: [ref], vue: "plan",
    camera: {}, style: null, legendes: [], annotations: [], narration: null,
  };
  expect(DefinitionEtudeSchema.parse(etude)).toEqual(etude);
  expect(RepresentationEtudeSchema.parse(vue)).toEqual(vue);
  const vueAvecMode = { ...vue, mode: "analytique" };
  expect(RepresentationEtudeSchema.parse(vueAvecMode)).toEqual(vueAvecMode);
  expect(RepresentationEtudeSchema.safeParse({ ...vue, mode: " " }).success).toBe(false);
  expect(DefinitionEtudeSchema.safeParse({ ...etude, camera: {} }).success).toBe(false);
  expect(RepresentationEtudeSchema.safeParse({ ...vue, methode: ref }).success).toBe(false);
});
it("valide l'intégrité du manifeste attendu pour une remise", () => {
  const remise = {
    format: "studio.parcours-handoff/1", publication: ref, transfert, preuves: [ref],
    artefacts: [{ fichier: ref, sha256: "a".repeat(64) }], permissions: [ref], recu: null,
  };
  expect(HandoffEtudeSchema.parse(remise)).toEqual(remise);
  expect(HandoffEtudeSchema.safeParse({ ...remise, artefacts: [{ fichier: ref, sha256: "absent" }] }).success).toBe(false);
});
it("désigne une révision publiée d'un diagramme sans la copier (GDE-L12b-0)", () => {
  const vue = {
    format: "studio.representation/1", representation: ref, resultats: [ref], vue: "plan",
    camera: {}, style: null, legendes: [], annotations: [], narration: null,
  };
  const diagramme = { format: "geospatial-diagram/1", id: "gdd_1", revision: 2, zone: { id: "z1", revision: 3 }, empreinte: "c".repeat(64) };
  expect(RepresentationEtudeSchema.parse({ ...vue, diagramme })).toEqual({ ...vue, diagramme });
  expect(RepresentationEtudeSchema.parse(vue)).toEqual(vue);
  for (const diff of [
    { format: "geospatial-diagram-reference/1" }, { revision: 0 }, { revision: "2" }, { id: "../x" },
    { zone: { id: "z1" } }, { empreinte: "C".repeat(64) }, { definition: {} }, { projet: "p" },
  ]) expect(ReferenceDiagrammeEtudeSchema.safeParse({ ...diagramme, ...diff }).success, JSON.stringify(diff)).toBe(false);
  expect(RepresentationEtudeSchema.safeParse({ ...vue, diagramme: { ...diagramme, etat: "publie" } }).success).toBe(false);
});
it("borne la révision d'une référence de diagramme à la colonne integer (GDE-L12b-0)", () => {
  const diagramme = { format: "geospatial-diagram/1", id: "gdd_1", revision: 2, zone: { id: "z1", revision: 3 }, empreinte: "c".repeat(64) };
  for (const n of [1, 2147483647]) {
    expect(ReferenceDiagrammeEtudeSchema.safeParse({ ...diagramme, revision: n }).success, String(n)).toBe(true);
    expect(ReferenceDiagrammeEtudeSchema.safeParse({ ...diagramme, zone: { id: "z1", revision: n } }).success, String(n)).toBe(true);
  }
  for (const n of [2147483648, Number.MAX_SAFE_INTEGER]) {
    expect(ReferenceDiagrammeEtudeSchema.safeParse({ ...diagramme, revision: n }).success, String(n)).toBe(false);
    expect(ReferenceDiagrammeEtudeSchema.safeParse({ ...diagramme, zone: { id: "z1", revision: n } }).success, String(n)).toBe(false);
  }
});
it("retire l'estimation dès que la donnée réelle est là : les deux surfaces ne se lisent jamais ensemble (STU-671)", () => {
  const perimetre = (role: string, surfaceDeclaree: number | null, estimee?: true) => ({
    role, geometrie: ref, repere: { type: "geographic", crs: "OGC:CRS84" },
    surfaceDeclaree: surfaceDeclaree === null ? null : { m2: surfaceDeclaree, source: ref }, surfaceMesuree: null, ...(estimee ? { estimee } : {}),
  });
  const contexte = (...perimetres: unknown[]) => SiteContextSchema.parse({ format: "fadi.site-context/1", site: ref, transformations: [], perimetres });
  const roles = (c: ReturnType<typeof contexte>) => sansEstimationRemplacee(c).perimetres.map(p => [p.role, p.estimee ?? false]);
  const estimee = perimetre("zone-etude", 100, true);
  expect(roles(contexte(perimetre("parcelle-juridique", 400), estimee))).toEqual([["parcelle-juridique", false]]);
  // Une parcelle sans surface connue ne remplace rien ; sans donnée réelle, l'objet reste le même.
  expect(roles(contexte(perimetre("parcelle-juridique", null), estimee))).toHaveLength(2);
  const seule = contexte(estimee);
  expect(sansEstimationRemplacee(seule)).toBe(seule);
  expect([aDonneeReelle(seule), aDonneeReelle(contexte(perimetre("zone-etude", null)))]).toEqual([false, true]);
  // La reprise est une demande explicite, jamais un « non » enregistré.
  const selection = { site: ref, zones: [] };
  expect(SelectionContexteStudio05Schema.safeParse({ ...selection, reprendreEstimation: true }).success).toBe(true);
  expect(SelectionContexteStudio05Schema.safeParse({ ...selection, reprendreEstimation: false }).success).toBe(false);
});
