import { expect, it } from "vitest";
import { validerGeoJSON } from "@parcours/geodata-model";
import { codesDesObjets, declarationsDeStatut } from "./versions.js";

it("détecte les doublons après rognage du champ code, sans modifier les attributs importés", () => {
  const valeurs = [" T08-200 ", "T08-200", " 001 02 ", " \t ", 0];
  const lu = validerGeoJSON({ type: "FeatureCollection", features: valeurs.map(code => ({
    type: "Feature", properties: { code }, geometry: { type: "Point", coordinates: [1, 2] },
  })) });
  if (!lu.ok) throw new Error(JSON.stringify(lu.rapport));
  expect(codesDesObjets(lu.objets, "code")).toEqual({
    codes: ["T08-200", "T08-200", "001 02", "4", "0"], doublons: ["T08-200"], manquants: 1,
  });
  expect(lu.objets.map(o => o.proprietes.code)).toEqual(valeurs);
});

it("X-171 : le statut des valeurs vient de la fiche, jamais d'ailleurs", () => {
  const titre = "Hauteur mesurée";
  expect(declarationsDeStatut([
    { titre }, { titre, annotation: { statut: "mesure", versionMethode: "releve-1" } },
    { titre, calcul: "Somme", annotation: { statut: "calcule", versionMethode: "v2" } }, { titre, calcul: "Somme" },
  ])).toEqual([null, { statut: "mesure", versionMethode: "releve-1" }, { statut: "calcule", versionMethode: "v2" }, null]);
  const refuser = (ind: object) => expect(() => declarationsDeStatut([{ titre, ...ind }])).toThrow(/Statut de l'indicateur/);
  refuser({ annotation: { statut: "calcule", versionMethode: "v1" } });
  refuser({ calcul: "Somme", annotation: { statut: "mesure", versionMethode: "v1" } });
  refuser({ annotation: { statut: "mesure" } });
  refuser({ annotation: { statut: "illustratif", versionMethode: "v1" } });
  refuser({ annotation: { statut: "mesure", versionMethode: "avec espace" } });
});

it("L08 : la pièce justificative citée est un rôle des archives de la fiche", () => {
  const annotation = { statut: "mesure" as const, versionMethode: "releve-1", piece: "releve" };
  const archives = { releve: { fichier: "donnees/releve.pdf", empreinte: "a".repeat(64) } };
  expect(declarationsDeStatut([{ titre: "Hauteur", annotation }], archives)).toEqual([annotation]);
  for (const inventaire of [undefined, {}, { autre: archives.releve }]) {
    expect(() => declarationsDeStatut([{ titre: "Hauteur", annotation }], inventaire)).toThrow(/pièce justificative « releve » absente/);
  }
  expect(() => declarationsDeStatut([{ titre: "Hauteur", annotation: { ...annotation, piece: "toString" } }], archives)).toThrow(/absente des archives/);
});
