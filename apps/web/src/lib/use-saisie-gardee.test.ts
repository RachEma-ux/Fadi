import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { oublierSaisies, saisiePour } from "./saisie-gardee";
import { useSaisieGardee } from "./use-saisie-gardee";

function Champ({ valeur }: { valeur: string }) {
  const { etat } = useSaisieGardee(valeur, { cle: "essai:champ" });
  return createElement("input", { value: etat.saisie, readOnly: true });
}

describe("champ à saisie gardée, rendu sans navigateur", () => {
  beforeEach(oublierSaisies);
  it("affiche la valeur du serveur", () => {
    expect(renderToStaticMarkup(createElement(Champ, { valeur: "Zone I" }))).toContain('value="Zone I"');
  });
  it("affiche la saisie gardée quand il y en a une", () => {
    saisiePour("essai:champ", "Zone I").taper("Zone I secteur 5");
    expect(renderToStaticMarkup(createElement(Champ, { valeur: "Zone I" }))).toContain('value="Zone I secteur 5"');
  });
});
