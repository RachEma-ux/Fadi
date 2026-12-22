import { describe, expect, it } from "vitest";
import { COMPOSITION_INITIALE, couleurCategorie, type DescriptionRaster, type CoucheComposee, type StyleCouche } from "@parcours/geodata-model";
import { legendesEffectives, nombreEntrees, totalEntrees } from "./legende-effective";

function couche(coucheId: string, style: StyleCouche): CoucheComposee {
  return { coucheId, versionId: "v1", visible: true, opacite: 0, filtre: null, style };
}

describe("Légende effective de la carte et des sorties", () => {
  const a = couche("a", { mode: "simple", couleur: "#102030" });
  const b = couche("b", { mode: "categories" });
  it("garde la version, le zéro d’opacité et l’ordre visuel sans toucher à la composition", () => {
    const couches = Object.freeze([a, { ...a, coucheId: "c", visible: false }, b]);
    const resultat = legendesEffectives({ ...COMPOSITION_INITIALE, couches }, new Map(), new Map(), new Map());
    expect(resultat.map(l => l.coucheId)).toEqual(["b", "a"]);
    expect(resultat[1]).toMatchObject({ versionId: "v1", opacite: 0, couleur: "#102030" });
    expect(couches[0]).toBe(a);
  });
  it("reprend les classes affichées, y compris la classe vide et l’absence, puis revient au style enregistré", () => {
    const carte = { ...COMPOSITION_INITIALE, couches: [a] };
    const entrees = [
      { classe: 0, libelle: "0", couleur: "#abcdef", effectif: 0 },
      { classe: "absente", libelle: "Non évaluée", couleur: "#aaaaaa", effectif: 1 },
    ] as const;
    const couleurs = new Map([["a", { entrees }]]);
    expect(legendesEffectives(carte, couleurs, new Map(), new Map())[0]).toMatchObject({ mode: "indicateur", entrees });
    couleurs.clear();
    expect(legendesEffectives(carte, couleurs, new Map(), new Map())[0]).toMatchObject({ mode: "simple" });
  });
  it("distingue une liste vide d’une liste inconnue et un raster sans description", () => {
    const carte = { ...COMPOSITION_INITIALE, couches: [b, couche("r", { mode: "raster" })] };
    const listes = new Map<string, never[]>();
    const lire = () => legendesEffectives(carte, new Map(), listes, new Map());
    expect(lire()).toMatchObject([{ mode: "raster", entrees: null }, { mode: "categories", entrees: null }]);
    listes.set("b", []);
    expect(lire()[1]).toMatchObject({ entrees: [] });
  });
  it("reprend les couleurs par rang même quand le tri des noms inverse les entités", () => {
    const carte = { ...COMPOSITION_INITIALE, couches: [b] };
    const valeurs = [
      { code: "z", nom: null, rang: 0 },
      { code: "a", nom: "A", rang: 4 },
    ];
    const resultat = legendesEffectives(carte, new Map(), new Map([["b", valeurs]]), new Map());
    expect(resultat[0]).toMatchObject({ entrees: [
      { libelle: "A", couleur: couleurCategorie(4) },
      { libelle: "z", couleur: couleurCategorie(0) },
    ] });
    expect(valeurs[0]?.code).toBe("z");
  });

  const raster: DescriptionRaster = {
    grandeur: "Altitude de test", unite: "m", palette: "gris", min: -10, max: 10,
    largeur: 2, hauteur: 1, emprise: [0, 0, 2, 1], classes: null,
  };
  const grille = { ...COMPOSITION_INITIALE, couches: [couche("r", { mode: "raster" })] };
  function lireRaster(description: DescriptionRaster, id = "v1") {
    const sources = new Map([["r", { version: { id }, raster: description }]]);
    return legendesEffectives(grille, new Map([["r", { entrees: [] }]]), new Map(), sources)[0];
  }
  it("garde les extrémités et le zéro du dégradé raster malgré une coloration vectorielle résiduelle", () => {
    const legende = lireRaster(raster);
    expect(legende?.mode).toBe("raster");
    if (legende?.mode !== "raster") return;
    expect(legende.entrees?.[0]?.couleur).toBe("#000000");
    expect(legende.entrees?.[2]?.libelle).toMatch(/^0(,00)? m$/);
    expect(legende.entrees?.[4]?.couleur).toBe("#ffffff");
  });
  it("respecte les classes discrètes, y compris une classe de valeur zéro", () => {
    const classes = [{ valeur: 0, libelle: "Classe de test", couleur: "#453210" }];
    expect(lireRaster({ ...raster, unite: null, classes })).toMatchObject({
      mode: "raster", entrees: [{ libelle: "Classe de test", couleur: "#453210" }],
    });
  });
  it("ne décrit jamais une ancienne carte avec la palette d’une autre version", () => {
    expect(lireRaster(raster, "v2")).toEqual({
      coucheId: "r", versionId: "v1", opacite: 0, mode: "version-indisponible",
    });
  });
  it("compte les entrées montrées, sans total quand une légende est inconnue", () => {
    const carte = { ...COMPOSITION_INITIALE, couches: [a, b] };
    const trois = [1, 2, 3].map(n => ({ code: String(n), nom: `Entité ${n}` }));
    const connues = legendesEffectives(carte, new Map(), new Map([["b", trois]]) as never, new Map());
    expect(connues.map(nombreEntrees)).toEqual([3, 1]);
    expect(totalEntrees(connues)).toBe(4);
    const inconnue = legendesEffectives(carte, new Map(), new Map(), new Map());
    expect(inconnue.map(nombreEntrees)).toEqual([null, 1]);
    expect(totalEntrees(inconnue)).toBeNull();
  });
});
