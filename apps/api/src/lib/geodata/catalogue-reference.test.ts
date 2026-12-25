import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { composerCatalogue, FORME_ANALYSE, nonEvalue, rubrique, type PreuveCatalogue, type ResultatAnalyse } from "@parcours/geodata-model";
import { ArchiveCatalogueInvalide, archiverCatalogue, bilanCatalogueLivre, decoderCatalogue, lireArchiveCatalogue } from "./catalogue-reference.js";
import type { Executeur } from "./acces.js";

const contenu = readFileSync(new URL("../../../../../docs/workstreams/moteur-3d/GDE-L09-0-SOURCES.tsv", import.meta.url));
const archive = decoderCatalogue(contenu);
const preuve: PreuveCatalogue = {
  gabarit: { id:"superposition", version:"1" },
  methode: { id:"temoin", version:"1" },
  resultat: { id:"test", version:"1", empreinte:"a".repeat(64), empreinteEntrees:"b".repeat(64), artefacts:[] },
  unite:"m²", sources:["a","b"].map(id => ({ coucheId:id, versionId:id, empreinte:id.repeat(64), attribution:"test", licence:"test" })),
};

describe("GDE-L09", () => {
  it("ne transforme pas le stock documentaire en disponibilités", () => {
    const { familles } = composerCatalogue(archive,null,"Absence");
    expect(new Set(familles.map(f => f.famille)).size).toBe(36);
    expect(familles.every(f => !f.disponible && f.condition && f.motif)).toBe(true);
    expect(familles.filter(f => f.etat === "producteur-raccorde")).toHaveLength(13);
  });
  it("vérifie le contenu avant toute insertion et à la lecture", async () => {
    const query = vi.fn();
    const db = { query } as unknown as Executeur;
    await expect(archiverCatalogue(db,Buffer.from("invalide"))).rejects.toThrow(ArchiveCatalogueInvalide);
    expect(query).not.toHaveBeenCalled();
    query.mockResolvedValueOnce({ rows:[] }).mockResolvedValueOnce({ rows:[{ contenu:Buffer.alloc(contenu.length) }] });
    await expect(lireArchiveCatalogue(db)).rejects.toThrow(ArchiveCatalogueInvalide);
    await expect(lireArchiveCatalogue(db)).rejects.toThrow(ArchiveCatalogueInvalide);
  });
  it("charge l'édition livrée une seule fois ; une édition retirée ferme l'écran sans arrêter la migration", async () => {
    const requetes: unknown[][] = [];
    const db = (rows: unknown[]) => ({ query: async (_: string, args: unknown[]) => { requetes.push(args); return { rows }; } }) as unknown as Executeur;
    expect(await bilanCatalogueLivre(db([{ contenu }]))).toBe(`Catalogue thématique GeoData : 36 familles, édition ${archive.empreinte.slice(0, 12)}.`);
    expect(requetes[0]?.slice(2)).toEqual([archive.empreinte, contenu]);
    expect(await bilanCatalogueLivre(db([]))).toContain("écran fermé");
  });
  it("une preuve qualifiée n'active que sa famille", () => {
    const actifs = composerCatalogue(archive,preuve,"Absence").familles.filter(f => f.disponible);
    expect(actifs).toHaveLength(1);
    expect(actifs[0]?.preuve).toEqual(preuve);
  });
  it("conserve les blocages et refuse toute preuve incomplète", () => {
    for (const p of [{...preuve,unite:" "},{...preuve,sources:[]},
      {...preuve,gabarit:{id:"vent",version:"1"}},{...preuve,methode:{id:"",version:"1"}},
      {...preuve,resultat:{...preuve.resultat,empreinteEntrees:""}},
      {...preuve,sources:preuve.sources.map(s => ({...s,attribution:""}))}]) {
      expect(composerCatalogue(archive,p,"Absence").familles.some(f => f.disponible)).toBe(false);
    }
  });
  it("branche une analyse prouvée sur sa seule famille et donne le motif des autres", () => {
    const source = { nom:"Relief", edition:null, publieeLe:"2026-12-01T00:00:00.000Z", version:"v", empreinte:"a".repeat(64), periode:null, licence:"test", attribution:"test" };
    const analyse = (rubriques: ResultatAnalyse["rubriques"], nom: ResultatAnalyse["analyse"] = "topographie"): ResultatAnalyse =>
      ({ forme:FORME_ANALYSE, analyse:nom, mention:null, methode:{ id:"m", version:"1" }, portee:{ genre:"zone", id:"z", revision:1 }, rubriques });
    const lire = (a: ResultatAnalyse) => composerCatalogue(archive,preuve,"Absence",[a]).familles;
    const pleine = analyse([rubrique("altitude-minimale",0,"m",[source],"absente"), nonEvalue("altitude-maximale","absente")]);
    expect(lire(pleine).filter(f => f.disponible).map(f => f.famille)).toEqual(["topographie","superposition"]);
    expect(lire(pleine).find(f => f.famille === "topographie")).toMatchObject({ disponible:true, analyse:pleine });
    for (const [a, motif] of [
      [analyse([nonEvalue("x","Aucun relief.")]), "Aucun relief."],
      [analyse([rubrique("x",1,"m",[source],"absente"), rubrique("y",1,"m",[],"absente")]), "Preuve incomplète."],
      [{ ...pleine, methode:null }, "Preuve incomplète."],
      [analyse([]), "Preuve incomplète."],
    ] as const) expect(lire(a).find(f => f.famille === "topographie")).toMatchObject({ disponible:false, motif });
    // Un producteur branché ouvre sa famille, quel que soit l'état écrit dans la table ; sans lui, elle reste fermée.
    expect(lire(analyse(pleine.rubriques,"isochrones")).find(f => f.famille === "isochrones")?.disponible).toBe(true);
    expect(lire(pleine).find(f => f.famille === "isochrones")?.disponible).toBe(false);
    // Un motif lu sur la zone remplace la condition générale, avec les pièces attendues.
    expect(lire(analyse([nonEvalue("isochrones","Aucun réseau.",["Réseau qualifié"])],"isochrones")).find(f => f.famille === "isochrones"))
      .toMatchObject({ disponible:false, motif:"Aucun réseau.", condition:"Aucun réseau.", manques:["Réseau qualifié"] });
  });
});
