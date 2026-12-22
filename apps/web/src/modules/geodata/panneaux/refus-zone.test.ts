/**
 * Zone ou annotation refusée par le serveur : le refus et chacun de ses diagnostics s'affichent séparément, en liste,
 * chacun étant un texte que l'anglais traduit en entier (réunis en une seule phrase, ils restaient en français).
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { validerGeoJSON } from "@parcours/geodata-model";
import { describe, expect, it } from "vitest";
import en from "../../../lib/i18n/en.json";
import { Traducteur } from "../../../lib/i18n/traduire";
import { ErreurGeoData } from "../client";
import * as travail from "./travail";

/** Diagnostics réels d'une géométrie hors plage et d'un polygone sans anneau, tels que le serveur les renvoie. */
const diagnostics = [{ type: "Point", coordinates: [600000, 200000] }, { type: "Polygon", coordinates: [] }].flatMap((geometry) =>
  validerGeoJSON({ type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry }] }, { octets: 1e6, objets: 1, sommets: 100, proprietes: 0, longueurTexte: 0 }).rapport.diagnostics);
const refuse = new ErreurGeoData(400, "geometrie_invalide", "Géométrie refusée.", { diagnostics });
const rendre = (e: unknown) => renderToStaticMarkup(createElement(travail.AlerteRefus, { erreur: travail.lireRefus(e) }));
const textes = (html: string) => [...html.matchAll(/>([^<>]+)</g)].map((m) => m[1]!.replaceAll("&#x27;", "'"));

describe("refus d'une zone avec plusieurs messages", () => {
  it("en français : le refus, puis un élément de liste par message", () => {
    const html = rendre(refuse);
    expect(html).toContain('role="alert"');
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(textes(html)).toEqual(["Géométrie refusée.", "Coordonnées hors des plages géographiques : fichier projeté ou d'origine inconnue, non interprété.", "Polygone sans anneau."]);
  });

  it("en anglais : chaque texte affiché est traduit en entier", () => {
    const dictionnaire = en as Record<string, string>, t = new Traducteur(dictionnaire);
    for (const texte of textes(rendre(refuse))) {
      expect(dictionnaire[texte], texte).toBeTruthy();
      expect(t.traduire(texte)).toBe(dictionnaire[texte]);
    }
  });

  it("un refus sans diagnostic, ou aux diagnostics illisibles, garde son seul message", () => {
    for (const e of [new Error("Panne"), "Panne", new ErreurGeoData(400, "x", "Panne", { diagnostics: [null, {}, { message: "" }] })]) {
      expect(rendre(e)).toBe('<p role="alert" class="gd-alerte">Panne</p>');
    }
  });

  it("l'enregistrement d'une zone passe par cet affichage", () => {
    const etudes = readFileSync(new URL("./travail.tsx", import.meta.url), "utf8").split("export function Etudes(")[1]!.split("\nfunction Analyse(")[0]!;
    expect(etudes).toContain("setErreur(lireRefus(e))");
    expect(etudes).toContain("<AlerteRefus erreur={erreur} />");
  });
});
