import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as entree from "./diagramme";

const ici = new URL(".", import.meta.url);
const frontieres = JSON.parse(readFileSync(new URL("../../../../../../scripts/frontieres.json", import.meta.url), "utf8"));
const reference = { format: "geospatial-diagram/1", id: "d-1", revision: 2, zone: { id: "z-1", revision: 3 }, empreinte: "a".repeat(64) } as const;

describe("D6 · entrée publique GeoData, rendu du diagramme en lecture seule", () => {
  it("n'expose que le composant d'aperçu", () => {
    expect(Object.keys(entree)).toEqual(["ApercuDiagramme"]);
    expect(readdirSync(ici).sort()).toEqual(["diagramme-legende.test.ts", "diagramme.test.ts", "diagramme.tsx"]);
  });
  it("est la seule interface publique de GeoData déclarée dans la table des frontières", () => {
    const geodata = (frontieres.web.interfacesPubliques.liste as string[]).filter(i => i === "modules/geodata" || i.startsWith("modules/geodata/"));
    expect(geodata).toEqual(["modules/geodata/public/diagramme"]);
  });
  it("n'importe ni l'éditeur, ni les révisions, ni l'export, ni les opérations de composition", () => {
    const source = readFileSync(new URL("diagramme.tsx", ici), "utf8");
    const imports = [...source.matchAll(/from "([^"]+)"/g)].map(m => m[1]);
    expect(imports).toEqual([
      "react", "@parcours/geodata-model", "../client", "../etat/diagramme", "../etat/legende-effective", "../etat/revisions-diagramme",
      "../panneaux/AnnotationsPlan", "../panneaux/consultation", "../panneaux/MiseEnPage", "../panneaux/DessinDiagramme",
    ]);
    expect(source).not.toMatch(/method: "(PUT|PATCH|DELETE)"/);
  });
  it("attend la relecture sans rien dessiner ni écrire de texte", () => {
    const html = renderToStaticMarkup(createElement(entree.ApercuDiagramme, { reference }));
    expect(html).toBe('<figure data-gd-diagramme-public="lecture" aria-busy="true"></figure>');
  });
});
