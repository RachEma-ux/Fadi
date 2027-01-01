import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SectionEtudes } from "../panneaux/SectionEtudes";
import { SECTIONS_ETUDES, sectionDeAdresse } from "./sections-etudes";

describe("sections du volet Études", () => {
  it("l'adresse nomme une section connue, ou aucune", () => {
    for (const s of SECTIONS_ETUDES) expect(sectionDeAdresse(`?etudes=${s}`)).toBe(s);
    expect(sectionDeAdresse("")).toBeNull();
    expect(sectionDeAdresse("?etudes=inconnue")).toBeNull();
    expect(sectionDeAdresse("?autre=zones")).toBeNull();
  });

  const rendre = (ouverte: boolean) => renderToStaticMarkup(createElement(SectionEtudes, {
    cle: "zones", icone: "map-2", titre: "Zones et annotations", resume: "2 zones d'étude",
    pliage: { ouverte: () => ouverte, basculer: () => undefined }, children: createElement("input", { name: "saisie" })
  }));

  it("pliée, elle garde son résumé et son contenu monté", () => {
    const html = rendre(false);
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(html).toContain("2 zones d&#x27;étude");
    expect(html).toContain('name="saisie"');
  });

  it("ouverte, le contenu est visible", () => { expect(rendre(true)).toMatch(/<details[^>]* open/); });
});
