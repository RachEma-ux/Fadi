import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SectionPliable } from "./SectionPliable";

const rendre = (p: Partial<Parameters<typeof SectionPliable>[0]> = {}) =>
  renderToStaticMarkup(createElement(SectionPliable, { nom: "essai", titre: "Titre", resume: "Résumé d’une ligne", children: createElement("input", { id: "champ" }), ...p }));

describe("Section pliable commune", () => {
  it("pliée par défaut : bouton aria-expanded=false relié au corps, chevron, corps monté mais caché", () => {
    const html = rendre();
    expect(html).toMatch(/<h2 class="section-pliable-tete"><button type="button" class="section-pliable-bouton" aria-expanded="false" aria-controls="([^"]+)"/);
    const id = /aria-controls="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`<div id="${id}" class="section-pliable-corps" hidden=""><input id="champ"/></div>`);
    expect(html).toContain('<path d="m9 6 6 6-6 6"></path>');
    expect(html).toContain('data-section-pliable-resume="essai">Résumé d’une ligne</span>');
    expect(html).toContain('data-ouverte="non"');
  });
  it("ouverte au départ, ou par un résultat ; sous-pli en h3", () => {
    expect(rendre({ ouverte: true })).toContain('aria-expanded="true"');
    expect(rendre({ ouverte: true })).not.toContain("hidden=\"\"");
    expect(rendre({ resultat: 3 })).toContain('aria-expanded="true"');
    expect(rendre({ sous: true })).toMatch(/^<section class="section-pliable est-sous"[^>]*><h3 /);
  });
  it("à remplir : marque discrète ; alerte : icône et ton, lisibles section pliée", () => {
    expect(rendre({ aRemplir: true })).toContain('data-ton="a-remplir"');
    const alerte = rendre({ alerte: true, aRemplir: true });
    expect(alerte).toContain('data-ton="alerte"');
    expect(alerte).toContain('class="section-pliable-alerte"');
  });
  it("montage à l'ouverture : rien de monté tant que la section n'a pas été ouverte", () => {
    expect(rendre({ montage: "ouverture" })).toContain('hidden=""></div>');
    expect(rendre({ montage: "ouverture", ouverte: true })).toContain('<input id="champ"/>');
  });
  it("résumé d'invitation : montré section pliée, retiré section ouverte, repéré pour l'impression", () => {
    expect(rendre({ invitation: true })).toContain('data-invitation="" data-section-pliable-resume="essai">Résumé d’une ligne</span>');
    expect(rendre({ invitation: true, ouverte: true })).not.toContain("Résumé d’une ligne");
    expect(rendre({ ouverte: true })).toContain("Résumé d’une ligne");
  });
});
