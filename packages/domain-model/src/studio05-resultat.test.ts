import { describe, expect, it } from "vitest";
import { reviserAffichageEtude } from "./studio-affichage.js";
import {
  entreesCanoniques, mesureDuResultat, METHODE_RATIO_SPATIAL, representationDuResultat, resultatDepuisRatio,
} from "./studio05-resultat.js";

const empreinte = "a".repeat(64);
const entrees = { zone: { id: "z1", revision: 3 }, couche: { id: "c1", version: "v1", empreinte } };
const mesure = { etat: "mesure", numerateurM2: 687.5, denominateurM2: 1000, nonClasseM2: 312.5, pourcentage: 68.75 } as const;
const demande = {
  resultatId: "0b8f6a0e-6d0c-4c1e-9b7a-2f3c1d4e5a6b", etude: { id: "42", revision: "2" },
  executionId: "9d1b0c4a-1f2e-4d3c-8b7a-6e5f4d3c2b1a", empreinteEntrees: "b".repeat(64), entrees, mesure,
  limites: ["hors périmètre, trous et contacts de bord"],
};

describe("résultat de ratio L05", () => {
  it("donne une forme canonique indépendante de l'ordre des clés", () => {
    const melange = { couche: { empreinte, version: "v1", id: "c1" }, zone: { revision: 3, id: "z1" } };
    expect(entreesCanoniques(melange)).toBe(entreesCanoniques(entrees));
    expect(entreesCanoniques(entrees)).toBe(
      '{"methode":"emprise-couche-sur-perimetre/1","zone":{"id":"z1","revision":3},' +
      '"couche":{"id":"c1","version":"v1","empreinte":"' + empreinte + '"}}');
    expect(entreesCanoniques({ ...entrees, zone: { id: "z1", revision: 4 } })).not.toBe(entreesCanoniques(entrees));
  });

  it("refuse des entrées incomplètes ou une empreinte de version mal formée", () => {
    expect(() => entreesCanoniques({ ...entrees, couche: { ...entrees.couche, empreinte: "x" } })).toThrow();
    expect(() => entreesCanoniques({ ...entrees, zone: { id: "z1", revision: 0 } })).toThrow();
    expect(() => entreesCanoniques({ ...entrees, valeur: 50 } as never)).toThrow();
  });

  it("met la mesure sous studio.analysis-result/1, révision 1, sans couverture inventée", () => {
    const r = resultatDepuisRatio(demande);
    expect(r.resultat).toEqual({ id: demande.resultatId, revision: "1" });
    expect(r.definition).toEqual({ id: "42", revision: "2" });
    expect(r.methode).toEqual(METHODE_RATIO_SPATIAL);
    expect(r.sources).toEqual([{ id: "v1", revision: empreinte }]);
    expect(r.geometries).toEqual([{ geometrie: { id: "z1", revision: "3" }, repere: { type: "cadastral", crs: "EPSG:6933", unite: "m" } }]);
    expect(r.couverture).toBeNull();
    expect(r.qualite).toBe("mesure");
    expect(mesureDuResultat(r)).toEqual(mesure);
  });

  it("refuse une mesure incohérente ou indisponible", () => {
    expect(() => resultatDepuisRatio({ ...demande, mesure: { ...mesure, pourcentage: 70 } })).toThrow(/cohérente/);
    expect(() => resultatDepuisRatio({ ...demande, mesure: { ...mesure, nonClasseM2: 300 } })).toThrow(/cohérente/);
    expect(() => resultatDepuisRatio({ ...demande, mesure: { etat: "indisponible" } as never })).toThrow();
    expect(() => resultatDepuisRatio({ ...demande, empreinteEntrees: "court" })).toThrow();
  });

  it("ne lit pas une autre méthode comme un ratio", () => {
    const r = resultatDepuisRatio(demande);
    expect(mesureDuResultat({ ...r, methode: { id: "autre", revision: "1" } })).toBeNull();
    expect(mesureDuResultat({ ...r, valeurs: r.valeurs.slice(1) })).toBeNull();
  });

  it("lie la représentation première au résultat exact, révisable par reviserAffichageEtude", () => {
    const r = resultatDepuisRatio(demande);
    const v = representationDuResultat(r, "rep-1", "plan", "analytique");
    expect(v.resultats).toEqual([r.resultat]);
    expect(v.representation).toEqual({ id: "rep-1", revision: "1" });
    expect(reviserAffichageEtude(v, r, "2", { legendes: ["Part du périmètre"] }).representation.revision).toBe("2");
    expect(representationDuResultat(r, "rep-1", "plan")).not.toHaveProperty("mode");
  });
});
