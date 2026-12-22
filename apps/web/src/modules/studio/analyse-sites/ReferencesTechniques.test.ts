// Aperçus Studio 05 : identifiants et empreintes entières seulement dans la section pliée « Références techniques ».
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReferencesTechniques } from "./ReferencesTechniques";

describe("ReferencesTechniques", () => {
  it("pliée par défaut, identifiant et empreinte entière en entier ; rien sans ligne", () => {
    const empreinte = "a".repeat(64);
    const html = renderToStaticMarkup(createElement(ReferencesTechniques, {
      titre: "Références techniques", libelle: "Références des sources", "data-livrer-references-sources": "",
      lignes: [{ cle: "s1", texte: `src_1 / ${empreinte}` }],
    }));
    expect(html).toMatch(/^<details class="as-references-techniques" data-livrer-references-sources="">/);
    expect(html).not.toContain(" open");
    expect(html).toContain(`<code translate="no">src_1 / ${empreinte}</code>`);
    expect(renderToStaticMarkup(createElement(ReferencesTechniques, { titre: "T", libelle: "L", lignes: [] }))).toBe("");
  });

  it("ouverte à l'impression : un <details> plié ne s'imprime pas (contre-revue du 22.12.2026, P2)", () => {
    const html = renderToStaticMarkup(createElement(ReferencesTechniques, {
      titre: "Références techniques", libelle: "Références des sources", impression: true,
      lignes: [{ cle: "s1", texte: "src_1 / 3" }],
    }));
    expect(html).toMatch(/^<details class="as-references-techniques" open="">/);
    expect(html).toContain("src_1 / 3");
  });
});
