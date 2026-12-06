import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { modeleVide } from "@parcours/sandbox-planche-model";
import { RecherchePieces } from "./recherche-pieces";

const locaux = { modele: modeleVide(), niveaux: [{ id: "n1", nom: "RDC", altitude: 0, hauteur: 3 }], niveauInitial: "n1",
  lecture: false, onApercu: () => {}, onCreer: () => true };

describe("F11.5 · point d’entrée dans Locaux", () => {
  it("une commande native, sans raccourci ni recherche à l’ouverture", () => {
    const r = renderToStaticMarkup(<RecherchePieces {...locaux} />);
    expect(r).toContain("Trouver les pièces");
    expect(r).not.toContain("aria-keyshortcuts");
    expect(r).not.toContain("data-planche-apercu-pieces");
    expect(r).not.toContain("disabled");
  });
  it("indisponible en lecture seule ou sans niveau", () => {
    expect(renderToStaticMarkup(<RecherchePieces {...locaux} lecture />)).toContain("disabled");
    expect(renderToStaticMarkup(<RecherchePieces {...locaux} niveaux={[]} />)).toContain("disabled");
  });
});
