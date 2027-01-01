import { describe, expect, it } from "vitest";
import { mesureDuResultat, resultatDepuisRatio } from "./studio05-resultat.js";
import {
  choixDeVariante, coucheDuCritere, definitionDeCritere, EntreesRatioVarianteSchema, entreesVarianteCanoniques, mesureDeVariante, METHODE_RATIO_VARIANTE, resultatDepuisRatioVariante, revisionDeMesure,
} from "./studio05-resultat-variante.js";

const empreinte = "a".repeat(64);
const entrees = { perimetre: { id: "p", revision: 2 }, variante: { id: "va", revision: 3 }, couche: { id: "c1", version: "v1", empreinte } };
const mesure = { etat: "mesure", numerateurM2: 687.5, denominateurM2: 1000, nonClasseM2: 312.5, pourcentage: 68.75, precision: 0.03, couverture: 0.75 } as const;
const demande = {
  resultatId: "0b8f6a0e-6d0c-4c1e-9b7a-2f3c1d4e5a6b", etude: { id: "42", revision: "2" },
  executionId: "9d1b0c4a-1f2e-4d3c-8b7a-6e5f4d3c2b1a", empreinteEntrees: "b".repeat(64), entrees, mesure, limites: ["trous"],
};

describe("résultat mesuré sur une variante", () => {
  it("donne une forme canonique qui distingue la variante, le périmètre et leurs révisions", () => {
    const formes = [
      entrees, { ...entrees, variante: { id: "vb", revision: 3 } }, { ...entrees, variante: { id: "va", revision: 4 } },
      { ...entrees, perimetre: { id: "p", revision: 3 } }, { ...entrees, perimetre: entrees.variante, variante: entrees.perimetre },
    ].map(e => entreesVarianteCanoniques(e));
    expect(new Set(formes).size).toBe(formes.length);
    expect(entreesVarianteCanoniques({ couche: entrees.couche, variante: entrees.variante, perimetre: entrees.perimetre })).toBe(formes[0]);
  });

  it("refuse le périmètre pris comme sa propre variante, et toute valeur du client", () => {
    expect(EntreesRatioVarianteSchema.safeParse({ ...entrees, variante: { id: "p", revision: 3 } }).success).toBe(false);
    expect(EntreesRatioVarianteSchema.safeParse({ ...entrees, pourcentage: 99 }).success).toBe(false);
  });

  it("désigne la variante puis le périmètre, avec la couverture de la source", () => {
    const r = resultatDepuisRatioVariante(demande);
    expect(r.methode).toEqual(METHODE_RATIO_VARIANTE);
    expect(r.geometries.map(g => g.geometrie)).toEqual([{ id: "va", revision: "3" }, { id: "p", revision: "2" }]);
    expect(r.couverture).toBe(0.75);
    expect(mesureDeVariante(r)).toEqual(mesure);
    expect(mesureDeVariante(resultatDepuisRatioVariante({ ...demande, mesure: { ...mesure, couverture: null } }))?.couverture).toBeNull();
  });

  it("refuse une mesure incohérente ou une couverture hors de 0 à 1", () => {
    expect(() => resultatDepuisRatioVariante({ ...demande, mesure: { ...mesure, pourcentage: 70 } })).toThrow(/cohérente/);
    expect(() => resultatDepuisRatioVariante({ ...demande, mesure: { ...mesure, couverture: 1.01 } })).toThrow();
  });

  it("relie une variante et un critère à des révisions exactes", () => {
    expect(choixDeVariante(entrees.variante)).toEqual({ scenario: { id: "va", revision: "3" }, definition: { id: "va", revision: "3" } });
    const definition = definitionDeCritere(entrees.couche);
    expect(definition).toEqual({ id: "emprise-couche-sur-variante/1:c1", revision: empreinte });
    expect(coucheDuCritere(definition)).toEqual({ id: "c1", empreinte });
    for (const autre of [{ id: "emprise-couche-sur-perimetre/1:c1", revision: empreinte }, { ...definition, revision: "x" },
      { id: "emprise-couche-sur-variante/1:", revision: empreinte }]) expect(coucheDuCritere(autre)).toBeNull();
  });

  it("ne confond pas les deux méthodes", () => {
    const { couverture: _c, precision: _p, ...ratio } = mesure;
    const { resultatId, etude, executionId, empreinteEntrees, limites } = demande;
    const surPerimetre = resultatDepuisRatio({ resultatId, etude, executionId, empreinteEntrees, limites,
      entrees: { zone: entrees.perimetre, couche: entrees.couche }, mesure: ratio });
    expect(mesureDeVariante(surPerimetre)).toBeNull();
    expect(mesureDuResultat(resultatDepuisRatioVariante(demande))).toBeNull();
  });
});

it("distingue la révision 2 de la mesure, sans changer ce que la 1 a écrit", () => {
  expect(entreesVarianteCanoniques(entrees, "1")).toBe(entreesVarianteCanoniques(entrees));
  expect(entreesVarianteCanoniques(entrees, "2")).not.toBe(entreesVarianteCanoniques(entrees));
  const definition = definitionDeCritere(entrees.couche, "2");
  expect(definition.id).toBe("emprise-couche-sur-variante/2:c1");
  expect(coucheDuCritere(definition)).toEqual({ id: "c1", empreinte });
  expect([definition, definitionDeCritere(entrees.couche), { ...definition, id: "emprise-couche-sur-variante/3:c1" }].map(revisionDeMesure))
    .toEqual(["2", "1", null]);
});
