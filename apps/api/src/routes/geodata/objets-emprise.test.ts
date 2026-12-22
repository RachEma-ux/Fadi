/**
 * F09.9 : emprise de la lecture des objets exacts (WGS 84, bornée) et demandes refusées avant toute lecture.
 * Aucune base : les appels ci-dessous sont refusés à la validation. La lecture elle-même est jouée en base jetable
 * (scénario « F09.9 » de `geodata-diagrammes.scenarios.ts`).
 */
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../../db/client.js", () => ({ pool: { query: vi.fn(), connect: vi.fn() }, db: {} }));

const { COTE_MAX_DEGRES, lireEmprise, objetsEmpriseRouter, proprietesExposees } = await import("./objets-emprise.js");

let base = "";
let fermer = () => {};
beforeAll(async () => {
  const serveur = express().use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: "a" };
    next();
  }).use(objetsEmpriseRouter).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  fermer = () => serveur.close();
});
afterAll(() => fermer());

describe("F09.9 · emprise de lecture", () => {
  it("accepte une emprise WGS 84 ordonnée et bornée", () => {
    expect(lireEmprise([6.63, 46.51, 6.64, 46.52])).toEqual([6.63, 46.51, 6.64, 46.52]);
    expect(lireEmprise([0, 0, COTE_MAX_DEGRES, COTE_MAX_DEGRES])).not.toBeNull();
    // Écrite pile à 0,02° : 6.64 - 6.62 vaut 0.020000000000003126 en flottant, admise.
    expect(lireEmprise([6.62, 46.51, 6.64, 46.53])).toEqual([6.62, 46.51, 6.64, 46.53]);
    expect(lireEmprise([6.6200001, 46.51, 6.6400001, 46.5300001])).not.toBeNull();
  });
  it("refuse une emprise vide, inversée, hors domaine ou trop grande", () => {
    expect(lireEmprise([1, 1, 1, 1.001])).toBeNull();
    expect(lireEmprise([1.001, 1, 1, 1.001])).toBeNull();
    expect(lireEmprise([179.999, 0, 180.001, 0.001])).toBeNull();
    expect(lireEmprise([0, 0, COTE_MAX_DEGRES + 2e-6, 0.001])).toBeNull();
    expect(lireEmprise([0, 0, 0.001, COTE_MAX_DEGRES + 2e-6])).toBeNull();
    expect(lireEmprise([6.62, 46.51, 6.6401, 46.53])).toBeNull();
  });
  it("répond 400 avant toute lecture à une demande invalide", async () => {
    for (const q of ["", "?version=v", "?bbox=0,0,0.001,0.001", "?version=v&bbox=0,0,0.001", "?version=v&bbox=0,0,1,1",
      "?version=v&bbox=a,0,0.001,0.001", "?version=v/x&bbox=0,0,0.001,0.001", "?version=v&bbox=0,0,0.001,0.001&autre=1",
      // T12 : filtre incomplet ou hors bornes (mêmes règles que le comptage).
      "?version=v&bbox=0,0,0.001,0.001&propriete=highway", "?version=v&bbox=0,0,0.001,0.001&valeurs=primary",
      `?version=v&bbox=0,0,0.001,0.001&propriete=highway&${Array.from({ length: 21 }, (_, i) => `valeurs=v${i}`).join("&")}`]) {
      const r = await fetch(`${base}/couches/c1/objets-emprise${q}`);
      expect(r.status, q).toBe(400);
    }
    expect((await fetch(`${base}/couches/c%201/objets-emprise?version=v&bbox=0,0,0.001,0.001`)).status).toBe(400);
  });
});

describe("F09.9 · propriétés exposées", () => {
  it("ne rend que les clés déclarées par la couche, valeurs scalaires telles quelles", () => {
    const p = { height: "12.5", "building:levels": "4", building: "yes", source: "survey", vide: null, liste: [1], objet: { a: 1 }, nan: Number.NaN, n: 3, b: true };
    expect(proprietesExposees(p, ["height", "building:levels", "vide", "liste", "objet", "nan", "n", "b", "absente"]))
      .toEqual({ height: "12.5", "building:levels": "4", n: 3, b: true });
  });
  it("rend un objet vide sans déclaration ou sur des propriétés illisibles", () => {
    expect(proprietesExposees({ height: "9" }, null)).toEqual({});
    expect(proprietesExposees({ height: "9" }, [])).toEqual({});
    expect(proprietesExposees(null, ["height"])).toEqual({});
    expect(proprietesExposees(["9"], ["0"])).toEqual({});
    expect(proprietesExposees(Object.create({ height: "9" }), ["height"])).toEqual({});
  });
});
