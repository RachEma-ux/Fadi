import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { libelleNonEvalue } from "@parcours/geodata-model";
import en from "../../lib/i18n/en.json";
import type { ValeurRasterRecue } from "./client";
import { FicheValeur } from "./panneaux/consultation";

const recue = (motif: ValeurRasterRecue["motif"]) => ({ lon: 7, lat: 47, valeur: null, motif, classe: null, unite: "u", grandeur: "Valeur" }) as ValeurRasterRecue;

describe("valeur d'une grille au point (GWS-439)", () => {
  it("le motif du serveur est dit : droit, emprise ou cellule", () => {
    for (const [motif, texte] of [["calcul-interdit", /droits de cette couche/], ["hors-emprise", /hors emprise\)/], ["sans-donnee", /\(cellule sans donnée/]] as const) {
      expect(renderToStaticMarkup(createElement(FicheValeur, { titre: "Grille", etat: "ok", recue: recue(motif), onFermer: () => undefined }))).toMatch(texte);
      expect((en as Record<string, string>)[libelleNonEvalue(motif)]).toBeTruthy();
    }
  });
});
