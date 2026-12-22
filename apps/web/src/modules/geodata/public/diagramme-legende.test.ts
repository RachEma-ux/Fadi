// GDE-L12b-r2 : témoin de la propriété facultative `legende` de D6, avec et sans elle. Sans DOM ici, la relecture
// déjà reçue est posée dans le premier état du composant ; les panneaux GeoData sont remplacés par des témoins.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const relu = vi.hoisted(() => ({ valeur: undefined as unknown }));
const legendesEffectives = vi.hoisted(() => vi.fn(() => [{ couche: "a" }, { couche: "b" }]));

vi.mock("react", async importer => {
  const reel = await importer<typeof import("react")>();
  const useState = ((initial: unknown) => {
    if (relu.valeur === undefined) return reel.useState(initial);
    const valeur = relu.valeur;
    relu.valeur = undefined;
    return [valeur, () => {}];
  }) as typeof reel.useState;
  return { ...reel, default: { ...reel, useState }, useState };
});
vi.mock("@parcours/geodata-model", async importer => ({
  ...await importer<typeof import("@parcours/geodata-model")>(),
  resoudreDessinPlan: () => ({ relief: true, couches: [], traces: [] }),
}));
vi.mock("../etat/legende-effective", () => ({ legendesEffectives }));
vi.mock("../panneaux/AnnotationsPlan", async () => {
  const { createElement: h } = await import("react");
  return { useAnnotations: () => ({ visibles: [{ id: "n-1" }] }), LegendeAnnotations: () => h("i", { "data-temoin": "annotations" }) };
});
vi.mock("../panneaux/consultation", async () => {
  const { createElement: h } = await import("react");
  return { PanneauLegende: () => h("i", { "data-temoin": "couches" }) };
});
vi.mock("../panneaux/MiseEnPage", async () => {
  const { createElement: h } = await import("react");
  return { usePlan: () => ({ primitives: [], attente: false, terrain: { id: "t" } }), LegendeRelief: () => h("i", { "data-temoin": "relief" }) };
});
vi.mock("../panneaux/DessinDiagramme", async () => {
  const { createElement: h } = await import("react");
  return { DessinDiagramme: () => h("svg", { "data-temoin": "dessin" }) };
});

const { ApercuDiagramme } = await import("./diagramme");

const reference = { format: "geospatial-diagram/1", id: "d-1", revision: 2, zone: { id: "z-1", revision: 3 }, empreinte: "a".repeat(64) } as const;
const cle = JSON.stringify([reference.id, reference.revision, reference.zone.id, reference.zone.revision, reference.empreinte]);

beforeEach(() => {
  legendesEffectives.mockClear();
  relu.valeur = {
    cle,
    diagramme: { id: "d-1", revision: 2, nom: "Plan", zoneId: "z-1", revisionZone: 3, carte: { couches: [] }, traces: [], mode: "rectangle" },
    lecture: { plan: {}, colorations: [], categories: [], couches: [] },
  };
});

describe("D6 · légende facultative (GDE-L12b-r2)", () => {
  it("sans `legende`, dessine le diagramme sans légende et sans la calculer", () => {
    const html = renderToStaticMarkup(createElement(ApercuDiagramme, { reference }));
    expect(html).toContain('data-gd-diagramme-public="disponible"');
    expect(html).toContain('data-temoin="dessin"');
    expect(html).not.toContain("data-gd-diagramme-legende");
    expect(html).not.toContain("data-temoin=\"couches\"");
    expect(legendesEffectives).not.toHaveBeenCalled();
  });

  it("avec `legende`, remet le contenu GeoData et le compte d'entrées à l'appelant, qui le place", () => {
    const recus: number[] = [];
    const html = renderToStaticMarkup(createElement(ApercuDiagramme, {
      reference,
      legende: (contenu, entrees) => { recus.push(entrees); return createElement("aside", { "data-appelant": "" }, contenu); },
    }));
    // 2 légendes de couches + 1 repère + 1 relief.
    expect(recus).toEqual([4]);
    expect(legendesEffectives).toHaveBeenCalledTimes(1);
    expect(html).toContain('data-temoin="dessin"');
    expect(html).toMatch(/<aside data-appelant=""><div data-gd-diagramme-legende="">.*data-temoin="annotations".*data-temoin="couches".*data-temoin="relief".*<\/div><\/aside>/);
  });

  it("l'appelant peut refuser de placer la légende", () => {
    const html = renderToStaticMarkup(createElement(ApercuDiagramme, { reference, legende: () => null }));
    expect(html).toContain('data-temoin="dessin"');
    expect(html).not.toContain("data-gd-diagramme-legende");
  });
});
