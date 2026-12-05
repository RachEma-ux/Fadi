import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ColorgramPanel, ColorgramWheel, libelleAmbiance, type ColorgramProps, type Palette } from "./Colorgram";
import en from "../../../../lib/i18n/en.json";
import { COLORGRAM_MOODS } from "@parcours/geodata-model";

const defaults = {
  ground: "#F3F4F1", vegetation: "#D4DACE", roads: "#FFFFFF",
  buildings: "#E6E6E6", studyBoundary: "#3A3F45",
} as const;

const palette: Palette<"Auto"> = {
  schemaVersion: 1,
  colors: [{ id: "sol", hex: "#112233", locked: true }, { id: "rue", hex: "#445566", locked: false }],
  bindings: { ground: "sol", vegetation: null, roads: "rue", buildings: null, studyBoundary: null },
  mood: "Auto",
};

function panel(applied = palette) {
  const props: ColorgramProps<"Auto"> = {
    session: { draft: palette, applied, history: [], cursor: 0 },
    moods: ["Auto"], moodParameters: () => undefined, random: Math.random,
    catalog: [], personal: [], favorites: [], defaults, unavailable: { buildings: "NO_GEOMETRY" },
    shades: () => [], onEdit: vi.fn(), onHistory: vi.fn(), onApply: vi.fn(),
    onSavePalette: vi.fn(), onDeletePalette: vi.fn(), onFavorite: vi.fn(), onClose: vi.fn(),
  };
  return renderToStaticMarkup(createElement(ColorgramPanel<"Auto">, { ...props, id: "test-colorgram" }));
}

describe("Colorgram GeoData", () => {
  it("affiche les couleurs et l'état du panneau dans la roue de la barre d'outils", () => {
    const html = renderToStaticMarkup(createElement(ColorgramWheel, {
      colors: palette.colors, expanded: true, controls: "panel",
      label: "Colorgram", shortcut: "Alt+B", onClick: () => {},
    }));
    expect(html).toContain('aria-controls="panel"');
    expect(html).toContain('aria-keyshortcuts="Alt+B"');
    expect(html).toContain("#112233 0% 50%,#445566 50% 100%");
  });

  it("verrouille les contrôles directs, affiche le défaut de contour et signale un rôle indisponible", () => {
    const html = panel();
    expect(html).toMatch(/type="color"[^>]+aria-label="Choisir · Couleur 1"[^>]+disabled/);
    expect(html).toMatch(/aria-pressed="true" aria-label="Verrouiller · Couleur 1"/);
    expect(html).toContain("Défaut natif · #3A3F45");
    expect(html).toContain("Géométrie absente");
    expect(html).toContain('class="gd-colorgram-primary" disabled="">Appliquer');
  });

  it("rend Appliquer disponible pour une affectation modifiée seule", () => {
    const html = panel({ ...palette, bindings: { ...palette.bindings, studyBoundary: "sol" } });
    expect(html).toContain("Brouillon modifié");
    expect(html).toContain('class="gd-colorgram-primary">Appliquer');
  });
  it("affiche les ambiances en français, l'identifiant restant la valeur de l'option", () => {
    const html = panel();
    expect(html).toContain('<option value="Auto" selected="">Automatique</option>');
    const dictionnaire = en as Record<string, string>;
    for (const mood of COLORGRAM_MOODS) {
      const libelle = libelleAmbiance(mood, (source) => source);
      if (mood !== "Nature" && mood !== "Pastel") expect(libelle, mood).not.toBe(mood);
      expect(dictionnaire[libelle], libelle).toBeTruthy();
    }
    expect(libelleAmbiance("Night", (source) => dictionnaire[source] ?? source)).toBe("Night");
    expect(libelleAmbiance("Inconnue", (source) => source)).toBe("Inconnue");
  });
});
