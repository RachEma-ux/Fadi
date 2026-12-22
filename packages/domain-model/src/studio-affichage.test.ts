import { expect, it } from "vitest";
import { reviserAffichageEtude } from "./studio-affichage.js";
import {
  RepresentationEtudeSchema,
  type RepresentationEtude,
  type ResultatEtude,
} from "./studio-etude.js";

const resultat = {
  format: "studio.analysis-result/1",
  resultat: { id: "resultat-recette", revision: "7" },
  definition: { id: "definition-recette", revision: "3" },
  executionId: "execution-recette",
  empreinteEntrees: "a".repeat(64),
  methode: { id: "methode-recette", revision: "1" },
  sources: [{ id: "source-recette", revision: "2" }],
  valeurs: [{ grandeur: "aire", valeur: 0, unite: "m²" }],
  geometries: [{
    geometrie: { id: "zone-recette", revision: "4" },
    repere: { type: "geographic", crs: "OGC:CRS84" },
  }],
  couverture: 0,
  qualite: "partielle",
  limites: ["Couverture de recette"],
} satisfies ResultatEtude;

const actuelle = {
  format: "studio.representation/1",
  representation: { id: "representation-recette", revision: "1" },
  resultats: [resultat.resultat, { id: "autre-resultat", revision: "4" }],
  vue: "Plan 2D",
  mode: "Topographique",
  camera: { centre: { lon: 2, lat: 45 }, zoom: 1 },
  style: null,
  legendes: ["a", "b"],
  annotations: ["Observation de recette"],
  narration: { id: "recit-recette", revision: "2" },
} satisfies RepresentationEtude;

it("lie le résultat exact au premier changement de révision", () => {
  const vierge = { ...actuelle, resultats: [] };
  expect(() => reviserAffichageEtude(vierge, resultat, "1")).toThrow(/nouvelle révision/);
  const liee = reviserAffichageEtude(vierge, resultat, "2");
  expect(liee).toEqual({
    ...vierge,
    representation: { ...actuelle.representation, revision: "2" },
    resultats: [resultat.resultat],
  });
  expect(RepresentationEtudeSchema.parse(liee)).toEqual(liee);
  expect(vierge.resultats).toEqual([]);
});

it("révise exclusivement l'affichage et conserve l'identité du résultat et l'ordre des liaisons", () => {
  const camera = { centre: { lon: 2, lat: 45 }, zoom: 2 };
  const affichage = { vue: "Éclaté", camera, style: { id: "palette-recette", revision: "2" }, legendes: ["b", "a"] };
  const suivante = reviserAffichageEtude(actuelle, resultat, "2", affichage);
  expect(suivante).toEqual({
    ...actuelle,
    ...affichage,
    representation: { id: actuelle.representation.id, revision: "2" },
  });
  expect(suivante).not.toHaveProperty("definition");
  expect(suivante).not.toHaveProperty("empreinteEntrees");
  expect(resultat).toMatchObject({
    resultat: { id: "resultat-recette", revision: "7" },
    definition: { id: "definition-recette", revision: "3" },
    empreinteEntrees: "a".repeat(64),
    valeurs: [{ grandeur: "aire", valeur: 0, unite: "m²" }],
    couverture: 0,
  });
  expect(reviserAffichageEtude(suivante, resultat, "3", { style: null }).style).toBeNull();
  suivante.resultats[0]!.revision = "99";
  suivante.camera.zoom = 99;
  expect(resultat.resultat.revision).toBe("7");
  expect(actuelle.resultats[0]!.revision).toBe("7");
  expect(actuelle.camera.zoom).toBe(1);
  expect(camera.zoom).toBe(2);
});

it("garde la révision sur un affichage équivalent et en exige une nouvelle lors d'un changement réel", () => {
  const equivalent = { vue: "Plan 2D", camera: { zoom: 1, centre: { lat: 45, lon: 2 } } };
  expect(reviserAffichageEtude(actuelle, resultat, "2", equivalent)).toEqual(actuelle);
  expect(reviserAffichageEtude(actuelle, resultat, "1")).toEqual(actuelle);
  expect(() => reviserAffichageEtude(actuelle, resultat, " 1 ", { legendes: ["b", "a"] })).toThrow(/nouvelle révision/);
});

it("refuse le même résultat à une autre révision et un autre résultat à la même révision", () => {
  for (const reference of [{ id: resultat.resultat.id, revision: "8" }, { id: "inconnu", revision: "7" }]) {
    expect(() => reviserAffichageEtude(actuelle, { ...resultat, resultat: reference }, "2", { vue: "Éclaté" }))
      .toThrow(/ne référence pas ce résultat/);
  }
});

it("valide les échanges et refuse les champs analytiques dans l'affichage", () => {
  for (const affichage of [
    { resultats: [] },
    { definition: resultat.definition },
    { empreinteEntrees: resultat.empreinteEntrees },
    { vue: " " },
    { camera: { zoom: Infinity } },
  ]) {
    expect(() => reviserAffichageEtude(actuelle, resultat, "2", affichage)).toThrow();
  }
  expect(() => reviserAffichageEtude(actuelle, { ...resultat, empreinteEntrees: "absente" }, "2")).toThrow();
  expect(() => reviserAffichageEtude({ ...actuelle, format: "inconnu" }, resultat, "2")).toThrow();
  expect(() => reviserAffichageEtude(actuelle, resultat, " ")).toThrow();
});
