import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SectionPliable } from "./section-pliable";

const rendu = (resultat?: unknown) => renderToStaticMarkup(<SectionPliable nom="coupe" titre="Coupe" resume="Non évaluée" resultat={resultat}><p>Motif</p></SectionPliable>);

describe("section pliable d'une carte de la Planche", () => {
  it("est pliée par défaut, son résumé reste dans la ligne d'en-tête", () => {
    expect(rendu()).not.toMatch(/<details[^>]* open/);
    expect(rendu()).toMatch(/<summary>.*Coupe.*Non évaluée.*<\/summary>/);
  });
  it("montre l'avertissement dans la ligne d'en-tête, donc section pliée", () => {
    const html = renderToStaticMarkup(<SectionPliable nom="zero" titre="±0,00" resume={<span>42,84 m</span>} alerte><p>Détail</p></SectionPliable>);
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(html).toMatch(/<summary>.*est-alerte.*<svg.*42,84 m.*<\/summary>/);
    expect(rendu()).not.toContain("est-alerte");
  });
  it("s'ouvre avec un résultat qui vient d'être calculé", () => {
    expect(rendu({ ok: false })).toMatch(/<details[^>]* open=""/);
  });
});
