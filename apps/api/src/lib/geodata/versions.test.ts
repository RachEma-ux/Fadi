import { expect, it } from "vitest";
import { validerGeoJSON } from "@parcours/geodata-model";
import { codesDesObjets } from "./versions.js";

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
