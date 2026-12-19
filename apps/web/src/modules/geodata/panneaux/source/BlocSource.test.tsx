import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BlocSource, type ChoixAxe } from "./BlocSource";
import { FILTRES_AXES_VIDES, type AxeSource } from "./filtres-source";

const choix: Record<AxeSource, ChoixAxe[]> = {
  familles: [{ code: "C01.01", libelle: "C01.01 — Altitude", pastille: "C01.01 Altitude" }],
  natures: [{ code: "N07", libelle: "Nature secondaire" }],
  fournisseurs: [{ code: "Atlas, Maroc", libelle: "Atlas, Maroc", externe: true }],
};

describe("Bloc Source", () => {
  it("présente trois vrais boutons sans sélectionner une option par défaut", () => {
    const texte = renderToStaticMarkup(createElement(BlocSource, { choix, filtres: FILTRES_AXES_VIDES, modifier: () => {}, pret: true }));
    expect([...texte.matchAll(/data-gd-source-axe="([^"]+)"/g)].map((m) => m[1])).toEqual(["familles", "natures", "fournisseurs"]);
    expect(texte.match(/aria-expanded="false"/g)).toHaveLength(3);
    expect(texte).not.toContain("data-gd-source-pastille");
    expect(texte.match(/>tous</g)).toHaveLength(3);
  });

  it("rend libellé et commande de retrait sans altérer un producteur déclaré", () => {
    const texte = renderToStaticMarkup(createElement(BlocSource, {
      choix, filtres: { familles: ["C01.01"], natures: ["N07"], fournisseurs: ["Atlas, Maroc"] }, modifier: () => {}, pret: true,
    }));
    expect(texte.match(/data-gd-source-pastille/g)).toHaveLength(3);
    expect(texte).toContain('<span translate="no">Atlas, Maroc</span>');
    expect(texte).toContain("Retirer le filtre");
    expect(texte).toContain('<span translate="no">C01.01 Altitude</span>');
    expect(texte.match(/data-gd-source-axe-filtre="true"/g)).toHaveLength(3);
    expect(texte).not.toContain(">tous<");
  });
});
