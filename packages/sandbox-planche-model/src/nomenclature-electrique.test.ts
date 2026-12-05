/** F21, lot 3 : nomenclature électrique (appareils par local, câbles par circuit) et fichier CSV. Comptage seul. */
import { describe, expect, it } from "vitest";
import { type Modele, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { csvNomenclatureElectrique, nomenclatureAppareils, nomenclatureCables, reperesRegroupes } from "./nomenclature-electrique.js";
import type { AppareilElectrique } from "./reseaux-electriques.js";
import { v3 } from "./vecteur.js";

const PRISE = { id: "prise-2pt", version: 1, nom: "Prise 2P+T", largeur: 0.08, hauteur: 0.08 };
function projet(): Modele {
  return modifierAnnotations(modeleVide(), (a) => {
    a.locaux["l1"] = { id: "l1", face: "f1", numero: "2", nom: "Cuisine" } as never;
    a.locaux["l2"] = { id: "l2", face: "f2", numero: "1", nom: "Séjour" } as never;
    a.circuits["e1"] = { id: "e1", nom: "C1 Prises séjour", tableau: "TD", cable: "3G2,5" };
    a.circuits["e2"] = { id: "e2", nom: "C2 Éclairage", tableau: "", cable: null };
    const app = (id: string, repere: string, genre: AppareilElectrique["genre"], local: string | null, element: AppareilElectrique["element"] = null): AppareilElectrique => ({ id, element, genre, repere, circuit: "e1", support: null, cote: null, distance: null, point: v3(0, 0, 0), local, hauteur: 0.3, reference: "fini", balise: null });
    for (const x of [app("x1", "P2", "prise", "l2", PRISE), app("x2", "P1", "prise", "l2", PRISE), app("x3", "P3", "prise", "l2", PRISE), app("x4", "L1", "luminaire", "l2"), app("x5", "P4", "prise", "l1", PRISE), app("x6", "S1", "interrupteur", null)]) a.appareils[x.id] = x;
    a.cables["k1"] = { id: "k1", circuit: "e1", depart: "x2", arrivee: "x1", chemin: [v3(0, 0, 0), v3(3, 0, 0)], reserve: 0.5, passage: 0, coins: null, balise: null };
    a.cables["k2"] = { id: "k2", circuit: "e1", depart: "x2", arrivee: "x3", chemin: [v3(0, 0, 0), v3(0, 4, 0)], reserve: null, passage: 0, coins: null, balise: null };
  }).modele;
}

describe("Nomenclature électrique (F21, lot 3)", () => {
  it("appareils par local (ordre des numéros) puis par appareil, repères triés, « hors local » en dernier", () => {
    const l = nomenclatureAppareils(projet());
    expect(l.map((x) => [x.nomLocal, x.element?.nom ?? x.genre, x.reperes.join(","), x.nombre])).toEqual([
      ["Séjour", "luminaire", "L1", 1],
      ["Séjour", "Prise 2P+T", "P1,P2,P3", 3],
      ["Cuisine", "Prise 2P+T", "P4", 1],
      [null, "interrupteur", "S1", 1],
    ]);
  });

  it("câbles par circuit : désignation saisie, trajets, longueur réserves comprises ; non évaluée sans câble", () => {
    const c = nomenclatureCables(projet());
    expect(c[0]).toMatchObject({ nom: "C1 Prises séjour", cable: "3G2,5", trajets: ["P1 à P2", "P1 à P3"], nombre: 2, avecReserve: true });
    expect(c[0]!.longueur).toBeCloseTo(7.5, 9);
    expect(c[1]).toMatchObject({ nom: "C2 Éclairage", cable: null, nombre: 0, longueur: null });
  });

  it("repères regroupés : trois consécutifs ou plus en « à », sinon virgules", () => {
    expect(reperesRegroupes(["P1", "P2", "P3"])).toBe("P1 à P3");
    expect(reperesRegroupes(["L1", "L2"])).toBe("L1, L2");
    expect(reperesRegroupes(["P1", "P2", "P3", "P5", "S1"])).toBe("P1 à P3, P5, S1");
    expect(reperesRegroupes([])).toBe("");
    expect(reperesRegroupes(["P1", "P2", "P3"], "to")).toBe("P1 to P3");
  });

  it("CSV : BOM, point-virgule, une ligne par groupe et par circuit, total séparé appareils / câbles", () => {
    const csv = csvNomenclatureElectrique(projet());
    expect(csv.startsWith("﻿")).toBe(true);
    const lignes = csv.slice(1).trimEnd().split("\r\n");
    expect(lignes[0]).toBe('"Section";"Local / circuit";"Désignation";"Repère(s)";"Nombre (u)";"Longueur (m)";"Source"');
    expect(lignes[2]).toBe('"Appareils";"Séjour";"Prise 2P+T";"P1, P2, P3";3;;"bibliothèque v1, fichier sourcé"');
    expect(lignes[4]).toBe('"Appareils";"hors local";"Interrupteur";"S1";1;;"symbole conventionnel"');
    expect(lignes[5]).toBe('"Câbles";"C1 Prises séjour";"3G2,5";"P1 à P2 ; P1 à P3";2;7,500;"tracé + réserve saisie"');
    expect(lignes[6]).toBe('"Câbles";"C2 Éclairage";"non saisi";"";0;"non évaluée";');
    expect(lignes[7]).toBe('"Total";;;;"6 appareils, 2 câbles";7,500;');
  });

  it("modèle vide : seulement l'en-tête et le total « non évaluée »", () => {
    const lignes = csvNomenclatureElectrique(modeleVide()).slice(1).trimEnd().split("\r\n");
    expect(lignes).toHaveLength(2);
    expect(lignes[1]).toBe('"Total";;;;"0 appareil, 0 câble";"non évaluée";');
  });
});
