import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lireDroits } from "@parcours/geodata-model";
import { couchesModeTableau, IndicateurModeTableau, ProvenanceModeTableau, ValeurModeTableau } from "./ModeTableau";

describe("Mode Tableau de Source", () => {
  it("accepte la couche vectorielle exacte sans droit de tuiles et écarte le raster", () => {
    const droits = lireDroits({ consultation: "autorise", tuiles: "refuse" });
    const couche = { id: "vecteur", typeGeometrie: "point", version: { id: "v1", etat: "publiee", droits } } as const;
    const raster = { id: "grille", typeGeometrie: "raster", version: { id: "v3", etat: "publiee", droits } } as const;

    expect(couchesModeTableau(
      [{ coucheId: "vecteur", versionId: "v1" }, { coucheId: "grille", versionId: "v3" }],
      [{ ...couche, version: { ...couche.version, id: "v2" } }, raster, couche],
    )).toEqual([couche]);
  });

  it("conserve toutes les décimales reçues et distingue le zéro d'une absence", () => {
    const cellule = (valeur: number) => renderToStaticMarkup(createElement(ValeurModeTableau, { recue: { valeur, motifAbsence: null } }));

    expect(cellule(1.2345678901234567)).toContain(">1,2345678901234567<");
    expect(cellule(108.125)).toContain(">108,125<");
    expect(cellule(0)).toContain(">0<");
    expect(renderToStaticMarkup(createElement(ValeurModeTableau, { recue: undefined }))).toBe("<span>Non évaluée</span>");
    expect(renderToStaticMarkup(createElement(ValeurModeTableau, {
      recue: { valeur: null, motifAbsence: "secret-statistique" },
    }))).toBe("<span>Valeur couverte par le secret statistique</span>");
  });

  it("affiche séparément la période de l’indicateur et celle de la version, sans déduire la période absente", () => {
    const version = { libelle: "Edition synthétique", periode: "2020", attribution: "Producteur synthétique", licence: "Licence de recette", source: { titre: "Source synthétique" } };
    const indicateur = { titre: "Indicateur synthétique", unite: "m", periode: "2024" };
    const provenances = renderToStaticMarkup(createElement(ProvenanceModeTableau, { version }));
    const colonne = renderToStaticMarkup(createElement(IndicateurModeTableau, { indicateur }));
    const colonneSansDate = renderToStaticMarkup(createElement(IndicateurModeTableau, { indicateur: { ...indicateur, periode: null } }));

    expect(provenances).toContain('<span>Période de la version</span> <span translate="no">2020</span>');
    expect(provenances).toContain('translate="no">Source synthétique<');
    expect(provenances).toContain('translate="no">Producteur synthétique<');
    expect(colonne).toContain('translate="no">Indicateur synthétique (m)<');
    expect(colonne).toContain('<span>Période de l’indicateur</span> <span translate="no">2024</span>');
    expect(colonneSansDate).toContain("Période de l’indicateur non évaluée.");
  });

  it("signale un jeu synthétique et une source provisoire dans la provenance du tableau", () => {
    const base = { libelle: "V", periode: null, attribution: "A", licence: "L", source: { titre: "S" } };
    const html = renderToStaticMarkup(createElement(ProvenanceModeTableau, { version: { ...base, synthetique: true,
      qualification: { etat: "provisoire", decision: "D-1", motif: "à qualifier" } as never } }));
    expect(html).toContain("data-gd-tableau-synthetique");
    expect(html).toContain("data-gd-tableau-provisoire");
    expect(renderToStaticMarkup(createElement(ProvenanceModeTableau, { version: base }))).not.toMatch(/data-gd-tableau-(synthetique|provisoire)/);
  });
});
