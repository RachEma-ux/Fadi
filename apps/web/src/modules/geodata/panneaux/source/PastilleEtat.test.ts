import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Pastille } from "./PastilleEtat";

it("une pastille sans état porte une icône, jamais un caractère", () => {
  const html = renderToStaticMarkup(createElement(Pastille, { etat: "aucun" } as never));
  expect(html).toContain("<svg");
  expect(html.replace(/<[^>]*>/g, "")).toBe("");
});
