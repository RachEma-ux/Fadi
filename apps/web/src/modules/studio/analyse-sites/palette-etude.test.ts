import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  chargerPalettePresentation, creerPalettePresentation, lireCouleurPresentation, modifierCouleurPresentation, paletteDeLEtude,
} from "./palette-presentation";

/** L16-5.3 · Une palette choisie dans une étude ne passe pas à une autre. */
const couleursA = { Bâti: "#c8c0b4", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" };
const couleursB = { Bâti: "#112233", Végétation: "#a1b59a", Eau: "#b5d3d6", Voirie: "#e5e2db" };
const action = (id: string) => ({ id, at: "2026-12-22T00:00:00Z", action: id });

describe("L16-5.3 · palette propre à chaque étude", () => {
  const ouverte = creerPalettePresentation("studio05-brouillon", "3", couleursA, action("ouvrir"));
  const modifiee = modifierCouleurPresentation(ouverte, "Bâti", "#445566", action("modifier"));
  if (!modifiee.ok) throw new Error("modification refusée");
  const nouvelle = (couleurs: typeof couleursA) => () => creerPalettePresentation("studio05-brouillon", "1", couleurs, action("ouvrir"));

  it("dans la même étude, la palette choisie reste", () => {
    expect(paletteDeLEtude({ etude: "A", session: modifiee.value }, "A", nouvelle(couleursB))).toBe(modifiee.value);
  });

  it("une autre étude repart de ses propres couleurs, jamais de la palette de la précédente", () => {
    const vue = paletteDeLEtude({ etude: "A", session: modifiee.value }, "B", nouvelle(couleursB));
    expect(vue).not.toBe(modifiee.value);
    expect(lireCouleurPresentation(vue, "Bâti").hex).toBe("#112233");
    expect(vue.history).toHaveLength(1);
  });

  it("un brouillon sans étude ne reprend pas la palette d'une étude, ni l'inverse", () => {
    expect(lireCouleurPresentation(paletteDeLEtude({ etude: "A", session: modifiee.value }, undefined, nouvelle(couleursA)), "Bâti").hex).toBe("#C8C0B4");
    expect(lireCouleurPresentation(paletteDeLEtude({ etude: undefined, session: modifiee.value }, "A", nouvelle(couleursA)), "Bâti").hex).toBe("#C8C0B4");
  });

  it("une palette enregistrée chargée dans une étude ne suit pas l'étude suivante", () => {
    const chargee = chargerPalettePresentation(ouverte, modifiee.value.draft, action("charger"));
    if (!chargee.ok) throw new Error("chargement refusé");
    expect(lireCouleurPresentation(paletteDeLEtude({ etude: "A", session: chargee.value }, "B", nouvelle(couleursA)), "Bâti").hex).toBe("#C8C0B4");
  });

  it("l'écran rattache la palette à l'étude et remonte le Colorgram (choix, nom, messages) à chaque étude", () => {
    const analyse = readFileSync(new URL("./AnalyseSites.tsx", import.meta.url), "utf8");
    expect(analyse).toMatch(/paletteDeLEtude\(/);
    expect(analyse).toMatch(/<ColorgramEtude\s+key=\{idEtude \?\? ""\}/);
  });
});
