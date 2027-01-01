/** Extension « Emplacement » : saisie validée, nord vrai. */
import { describe, expect, it } from "vitest";
import { directionNord, estEmplacement, lireEmplacement, nordDepuisArete, normaliserNord, qualiteAltitudeGardee } from "./emplacement.js";
import { v3 } from "./vecteur.js";

const SAISIE = { latitude: "46,2", longitude: "6.15", altitude: "", nord: "", lieu: " Atelier " };

describe("Emplacement", () => {
  it("saisie à virgule ou à point ; altitude et nord facultatifs ; lieu nettoyé", () => {
    expect(lireEmplacement(SAISIE)).toEqual({ emplacement: { latitude: 46.2, longitude: 6.15, nord: 0, lieu: "Atelier" } });
    // Un nord laissé vide reste sans statut : le 0° des ombres n'est pas une déclaration.
    expect(lireEmplacement({ ...SAISIE, nord: " ", nordStatut: "declaree" })).toEqual({ emplacement: { latitude: 46.2, longitude: 6.15, nord: 0, lieu: "Atelier" } });
    expect(lireEmplacement({ ...SAISIE, nord: "0", nordStatut: "declaree" })).toMatchObject({ emplacement: { nord: 0, nordStatut: "declaree" } });
    expect(lireEmplacement({ ...SAISIE, altitude: "375", nord: "-20" })).toEqual({ emplacement: { latitude: 46.2, longitude: 6.15, altitude: 375, nord: 340, lieu: "Atelier" } });
  });

  it("champ refusé nommé : latitude et longitude hors bornes, nombres illisibles", () => {
    expect(lireEmplacement({ ...SAISIE, latitude: "91" })).toEqual({ erreur: "latitude" });
    expect(lireEmplacement({ ...SAISIE, latitude: "" })).toEqual({ erreur: "latitude" });
    expect(lireEmplacement({ ...SAISIE, longitude: "181" })).toEqual({ erreur: "longitude" });
    expect(lireEmplacement({ ...SAISIE, altitude: "haut" })).toEqual({ erreur: "altitude" });
    expect(lireEmplacement({ ...SAISIE, nord: "nord" })).toEqual({ erreur: "nord" });
  });

  it("forme vérifiée à la relecture", () => {
    expect(estEmplacement({ latitude: 46, longitude: 6, nord: 0 })).toBe(true);
    expect(estEmplacement({ latitude: 146, longitude: 6, nord: 0 })).toBe(false);
    expect(estEmplacement({ latitude: 46, longitude: 6, nord: 360 })).toBe(false);
    expect(estEmplacement({ latitude: 46, longitude: 6 })).toBe(false);
  });

  it("source et statut de l'altitude : jamais sans altitude, gardés tant qu'elle ne change pas", () => {
    const avec = { latitude: 46, longitude: 6, nord: 0, altitude: 375, altitudeSource: "Levé d'essai", altitudeStatut: "estimee" as const };
    expect(estEmplacement(avec)).toBe(true);
    expect(estEmplacement({ ...avec, altitude: undefined })).toBe(false);
    expect(estEmplacement({ ...avec, altitudeStatut: "sûre" })).toBe(false);
    expect(qualiteAltitudeGardee(avec, 375)).toEqual({ altitudeSource: "Levé d'essai", altitudeStatut: "estimee" });
    expect(qualiteAltitudeGardee(avec, 376)).toEqual({});
    expect(qualiteAltitudeGardee({ latitude: 46, longitude: 6, nord: 0, altitude: 375 }, 375)).toEqual({});
  });

  it("nord : direction dans le dessin, alignement sur une arête au sens le plus proche du nord actuel", () => {
    expect(normaliserNord(-90)).toBe(270);
    expect(directionNord(90).x).toBeCloseTo(1, 9);
    expect(nordDepuisArete(v3(0, 0, 0), v3(1, 1, 0))).toBeCloseTo(45, 6);
    expect(nordDepuisArete(v3(1, 1, 0), v3(0, 0, 3))).toBeCloseTo(45, 6);
    expect(nordDepuisArete(v3(0, 0, 0), v3(1, 1, 0), 200)).toBeCloseTo(225, 6);
    expect(nordDepuisArete(v3(0, 0, 0), v3(0, 0, 2))).toBeNull();
  });
});
