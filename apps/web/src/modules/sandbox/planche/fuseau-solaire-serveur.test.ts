import { describe, expect, it } from "vitest";
import { decalageAnalyse, instantsPeriode } from "@parcours/sandbox-planche-model";
import { decalageSolaireUtc, instantSolaireCivil, lireTableFuseauSolaire, type TableFuseauSolaire } from "./fuseau-solaire-serveur";

const zone = "Africa/Casablanca";
const table: TableFuseauSolaire = { format:"fuseau-solaire/1", etat:"qualifie", zone, tzdata:"2026c",
  deUtc:Date.UTC(2026,0,1), aUtc:Date.UTC(2027,0,1), initial:60, transitions:[{utc:Date.UTC(2026,8,20,2),minutes:0}] };

describe("F17 : le navigateur applique uniquement la table reçue", () => {
  it("décalage légal et instant UTC exacts aux trois dates", () => {
    expect(instantSolaireCivil(table,2026,9,19,12)).toEqual({utc:Date.UTC(2026,8,19,11),minutes:60});
    expect(instantSolaireCivil(table,2026,9,21,12)).toEqual({utc:Date.UTC(2026,8,21,12),minutes:0});
    expect(instantSolaireCivil(table,2026,12,21,12)).toEqual({utc:Date.UTC(2026,11,21,12),minutes:0});
  });
  it("refuse date non couverte, heure ambiguë et horaire inexistant", () => {
    expect(decalageSolaireUtc(table,table.aUtc)).toBeNull();
    expect(instantSolaireCivil(table,2026,9,20,2.5)).toBeNull();
    expect(instantSolaireCivil({...table, initial:0, transitions:[{utc:Date.UTC(2026,8,20,2),minutes:60}]},2026,9,20,2.5)).toBeNull();
  });
  it("le modèle légal refuse une table manquante ; une période sur la transition est calculée au vrai pas horaire", () => {
    const lieu = {annee:2026,latitude:33.6,longitude:-7.6,fuseauSolaire:table};
    expect(decalageAnalyse(lieu,9,20,1.5)).toBe(60);
    expect(decalageAnalyse(lieu,9,20,2.5)).toBeUndefined();
    expect(decalageAnalyse(lieu,9,20,3.5)).toBe(0);
    const jour = {mois:9,jour:20};
    const periode = { du:jour, au:jour, de:1, a:4, pasJours:1, pasMinutes:60 };
    // Une période qui contient l'heure répétée n'est pas refusée : l'heure existe deux fois (intégration de l'item 111).
    expect(instantsPeriode(periode,lieu)).toMatchObject({ok:true});
    expect(instantsPeriode({ ...periode, de:10, a:12 },{...lieu,fuseauSolaire:null})).toEqual({ok:false,refus:"fuseau"});
    expect(instantsPeriode({ ...periode, de:10, a:12 },lieu)).toMatchObject({ok:true});
  });
  it("ne lit pas autre zone, version périmée, état non évalué ou transition hors bornes", () => {
    expect(lireTableFuseauSolaire(table,zone)).toEqual(table);
    expect(lireTableFuseauSolaire(table,"UTC")).toBeNull();
    expect(lireTableFuseauSolaire({...table,tzdata:"2026b"},zone)).toBeNull();
    expect(lireTableFuseauSolaire({...table,etat:"non-evalue"},zone)).toBeNull();
    expect(lireTableFuseauSolaire({...table,transitions:[{utc:table.aUtc,minutes:0}]},zone)).toBeNull();
  });
});
