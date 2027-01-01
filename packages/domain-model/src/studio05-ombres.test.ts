import { describe, expect, it } from "vitest";
import { lireConfigurationStudio05 } from "./studio05-configuration.js";
import { OBSTACLES_MAX, OmbresEtudeSchema, type ObstacleSolaire, type OmbresEtude } from "./studio05-ombres.js";

const obstacle: ObstacleSolaire = { id: "mur", nom: "Mur fictif", est: 0, nord: -10, largeur: 6, profondeur: 1, rotation: 0, bas: 100, haut: 104 };
const ombres: OmbresEtude = { repereVertical: "Relevé fictif", recepteur: { est: 0, nord: 0, altitude: 101 }, obstacles: [obstacle] };
const configuration = {
  schema: "studio05-brouillon/1", cadre: { nom: "Étude de recette", territoire: "", question: "", scenario: "B", phase: "Faisabilité" },
  revision: 3, references: [], poids: [10, 20, 30, 40], contraintes: true, mode: "Environnemental", vue: "Perspective",
  couleurs: { Bâti: "#000000", Végétation: "#111111", Eau: "#222222", Voirie: "#333333" }, recit: [],
};

describe("récepteur et obstacles d'une étude", () => {
  it("relit la saisie telle quelle, et une étude sans saisie reste sans la clé", () => {
    expect(lireConfigurationStudio05({ ...configuration, ombres }).ombres).toEqual(ombres);
    expect("ombres" in lireConfigurationStudio05(configuration)).toBe(false);
  });
  it.each([
    ["sans repère vertical", { ...ombres, repereVertical: " " }],
    ["récepteur sans altitude", { ...ombres, recepteur: { est: 0, nord: 0 } }],
    ["haut au niveau du bas", { ...ombres, obstacles: [{ ...obstacle, haut: 100 }] }],
    ["largeur nulle", { ...ombres, obstacles: [{ ...obstacle, largeur: 0 }] }],
    ["rotation d'un tour entier", { ...ombres, obstacles: [{ ...obstacle, rotation: 360 }] }],
    ["deux obstacles au même identifiant", { ...ombres, obstacles: [obstacle, obstacle] }],
    ["trop d'obstacles", { ...ombres, obstacles: Array.from({ length: OBSTACLES_MAX + 1 }, (_, i) => ({ ...obstacle, id: `o${i}` })) }],
    ["clé inconnue", { ...ombres, latitude: 1 }],
  ])("refuse : %s", (_cas, valeur) => {
    expect(OmbresEtudeSchema.safeParse(valeur).success).toBe(false);
    expect(() => lireConfigurationStudio05({ ...configuration, ombres: valeur })).toThrow("Obstacles invalides.");
  });
});
