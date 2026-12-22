import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SectionPliable } from "./section-pliable";

const rendu = (resultat?: unknown) => renderToStaticMarkup(<SectionPliable nom="coupe" titre="Coupe" resume="Non évaluée" resultat={resultat}><p>Motif</p></SectionPliable>);

describe("section pliable d'une carte de la Planche", () => {
  it("est pliée par défaut, son résumé reste dans la ligne d'en-tête", () => {
    expect(rendu()).not.toMatch(/<details[^>]* open/);
    expect(rendu()).toMatch(/<summary>.*Coupe.*Non évaluée.*<\/summary>/);
  });
  it("s'ouvre avec un résultat qui vient d'être calculé", () => {
    expect(rendu({ ok: false })).toMatch(/<details[^>]* open=""/);
  });
});
