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
      label: "Colorgram", shortcut: "Alt+W", onClick: () => {},
    }));
    expect(html).toContain('aria-controls="panel"');
    expect(html).toContain('aria-keyshortcuts="Alt+W"');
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

describe("Colorgram GeoData — branchement CG-B", () => {
  function rendu(extra: Partial<ColorgramProps<"Auto">>) {
    const props: ColorgramProps<"Auto"> = {
      session: { draft: palette, applied: palette, history: [], cursor: 0 },
      moods: ["Auto"], moodParameters: () => undefined, random: Math.random,
      catalog: [], personal: [], favorites: [], defaults, shades: () => [], onEdit: vi.fn(), onHistory: vi.fn(), onApply: vi.fn(),
      onSavePalette: vi.fn(), onDeletePalette: vi.fn(), onFavorite: vi.fn(), onClose: vi.fn(), ...extra,
    };
    return renderToStaticMarkup(createElement(ColorgramPanel<"Auto">, { ...props, id: "cg" }));
  }

  it("catalogue vide en base : dit comme tel, génération indisponible, aucun repli", () => {
    const html = rendu({ catalogState: { ambiances: "vide", palettes: "vide" } });
    expect(html).toContain("Aucune ambiance en base : génération indisponible.");
    expect(html).toContain("Aucune palette de démonstration en base.");
    expect(html).toMatch(/id="cg-view-1"[^]*Aucune palette de démonstration en base\.<\/p><\/div><div role="tabpanel" id="cg-view-2"/);
  });

  it("carte enregistrée : actions distinctes du style de la carte ; avis d'erreur annoncé", () => {
    const html = rendu({ mapStyle: { saved: false, onSave: vi.fn(), onReset: vi.fn() }, notice: { texte: "Réseau indisponible", erreur: true } });
    expect(html).toContain(">Enregistrer le style avec la carte</button>");
    expect(html).toMatch(/disabled="">Couleurs natives pour la carte/);
    expect(html).toContain('role="alert">Réseau indisponible</p>');
  });

  it("carte non enregistrée : aucun bouton de style, l'avis de l'hôte est affiché", () => {
    const html = rendu({ notice: { texte: "Carte non enregistrée", erreur: false } });
    expect(html).not.toContain("Enregistrer le style avec la carte");
    expect(html).toContain('role="note">Carte non enregistrée</p>');
  });

  it("les nouveaux textes du panneau ont leur traduction anglaise", () => {
    const d = en as Record<string, string>;
    for (const k of ["Chargement du catalogue…", "Aucune palette de démonstration en base.", "Catalogue indisponible.",
      "Aucune ambiance en base : génération indisponible.", "Enregistrer le style avec la carte", "Couleurs natives pour la carte",
      "Style enregistré avec la carte.", "La carte reprend les couleurs natives."]) expect(d[k], k).toBeTruthy();
  });
});

describe("B2 · brouillons Colorgram du compte", () => {
  it("liste les brouillons dans une section pliée, avec la carte ouverte reconnue et une suppression à confirmer", () => {
    const props: ColorgramProps<"Auto"> = {
      session: { draft: palette, applied: palette, history: [], cursor: 0 },
      moods: ["Auto"], moodParameters: () => undefined, random: Math.random,
      catalog: [], personal: [], favorites: [], defaults,
      shades: () => [], onEdit: vi.fn(), onHistory: vi.fn(), onApply: vi.fn(),
      onSavePalette: vi.fn(), onDeletePalette: vi.fn(), onFavorite: vi.fn(), onClose: vi.fn(),
      drafts: { state: "charges", limit: 20, onRead: vi.fn(), onDelete: vi.fn(),
        list: [{ map: "gdcarte_a", name: "Casablanca, densité", revision: 3, modifiedAt: "2026-12-22T20:00:00Z", current: true }, { map: "gdcarte_b", name: null, revision: 1, modifiedAt: "2026-12-21T08:00:00Z", current: false }] },
    };
    const html = renderToStaticMarkup(createElement(ColorgramPanel<"Auto">, { ...props, id: "t" }));
    expect(html).toContain("<details class=\"gd-colorgram-drafts\"");
    expect(html).not.toMatch(/gd-colorgram-drafts"[^>]* open/);
    expect(html).toContain("Brouillons enregistrés · 2/20");
    expect(html).toContain("Carte ouverte");
    expect(html).toContain("Casablanca, densité");
    expect(html).toContain("Carte sans nom");
    // L'identifiant technique ne se montre pas ; la date est la date commune (heure suisse), pas celle du navigateur.
    expect(html).not.toContain(">gdcarte_");
    expect(html).toContain("22.12.2026 21:00");
    expect(html.match(/data-gd-supprimer-brouillon/g)).toHaveLength(2);
    // La confirmation n'apparaît qu'après le premier geste.
    expect(html).not.toContain("data-gd-confirmer-suppression");
    for (const k of ["Brouillons enregistrés", "Carte ouverte", "Autre carte", "Supprimer le brouillon", "Supprimer définitivement", "Aucun brouillon enregistré.", "Carte sans nom"])
      expect((en as Record<string, string>)[k]).toBeTruthy();
  });
});
