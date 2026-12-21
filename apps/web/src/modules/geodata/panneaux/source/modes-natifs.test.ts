import { lireDroits } from "@parcours/geodata-model";
import { describe, expect, it } from "vitest";
import { modesNatifsSource, type ObservationModeNatif } from "./modes-natifs";

type Entrees = Parameters<typeof modesNatifsSource>[0];
const premiere = { coucheId: "couche-a", versionId: "edition-a" };
const seconde = { coucheId: "couche-b", versionId: "edition-b" };
const droits = lireDroits({ consultation: "autorise", calcul: "autorise" });
const disponible = { disponible: true };

function couche(
  reference: typeof premiere,
  periode: string | null,
  etat = "publiee",
): Entrees["couchesRelues"][number] {
  return { id: reference.coucheId, version: { id: reference.versionId, etat, droits, periode } };
}

function observation(
  reference: typeof premiere,
  valeur: number | null,
  unite = "personnes",
  denominateur: string | null = null,
  tauxDeclare = false,
): ObservationModeNatif {
  return { reference, valeur, indicateur: { unite, denominateur }, tauxDeclare };
}

const valeurs = [observation(premiere, 0), observation(seconde, null)];
const profil: NonNullable<Entrees["profil"]> = {
  reference: premiere,
  jeu: {
    versionId: "terrain-a",
    droits,
    referenceVerticale: { statut: "declaree", code: null, libelle: "Référence de test", origine: "fichier", source: "Fixture" },
    pas: { metres: 25, declare: { valeur: 25, unite: "m" } },
  },
  longueurLigneM: 100,
  lectureNative: { versionCatalogueId: premiere.versionId, versionTerrainId: "terrain-a" },
};

function modes(surcharge: Partial<Entrees> = {}) {
  return modesNatifsSource({
    retenues: [premiere, seconde],
    couchesRelues: [couche(premiere, "2019"), couche(seconde, "2024")],
    diagramme: valeurs,
    serie: valeurs,
    profil: null,
    ...surcharge,
  });
}

describe("Disponibilité des modes natifs de Source", () => {
  it("ignore les versions non retenues et fait prévaloir un retrait sur une publication", () => {
    const toutRetire = modes({
      retenues: [premiere],
      couchesRelues: [couche(premiere, "2019"), couche(premiere, "2019", "retiree"), couche(seconde, "2024")],
      profil,
    });
    for (const mode of Object.values(toutRetire)) {
      expect(mode).toEqual({ disponible: false, motif: "aucune-retenue-consultable" });
    }
    expect(modes({ retenues: [premiere] }).serie).toEqual({ disponible: false, motif: "une-seule-date" });
  });

  it("préserve le zéro et une période déclarée dont la valeur manque", () => {
    expect(modes()).toEqual({
      diagramme: disponible,
      serie: disponible,
      profil: { disponible: false, motif: "aucun-jeu-altitude" },
    });
  });

  it("bloque la série entière quand une version retenue a été retirée même si deux dates restent consultables", () => {
    const retiree = { coucheId: "couche-c", versionId: "edition-c" };
    const etat = modes({
      retenues: [premiere, retiree, seconde],
      couchesRelues: [couche(premiere, "2019"), couche(retiree, "2021", "retiree"), couche(seconde, "2024")],
      serie: [observation(premiere, 1), observation(retiree, 2), observation(seconde, 3)],
    });
    expect(etat.serie).toEqual({ disponible: false, motif: "versions-non-consultables" });
    expect(etat.diagramme).toEqual(disponible);
  });

  it("refuse une série qui omet complètement une édition retenue et consultable", () => {
    const intermediaire = { coucheId: "couche-c", versionId: "edition-c" };
    expect(modes({
      retenues: [premiere, intermediaire, seconde],
      couchesRelues: [couche(premiere, "2019"), couche(intermediaire, "2021"), couche(seconde, "2024")],
    }).serie).toEqual({ disponible: false, motif: "versions-non-comparables" });
  });

  it("exige une valeur chiffrée finie", () => {
    const absentes = [observation(premiere, null), observation(seconde, Number.NaN)];
    expect(modes({ diagramme: absentes, serie: absentes })).toMatchObject({
      diagramme: { disponible: false, motif: "aucune-variable-chiffree" },
      serie: { disponible: false, motif: "aucune-variable-chiffree" },
    });
  });

  it.each([
    ["2024", "2024", "une-seule-date"],
    ["2024", null, "dates-sans-periode-declaree"],
    ["2019", " ", "dates-sans-periode-declaree"],
    ["2024", "2024-03", "periodes-non-comparables"],
    ["2024-02-29", "2024-02-30", "periodes-non-comparables"],
    ["2019", "Édition 2024", "periodes-non-comparables"],
  ])("qualifie les périodes déclarées %s et %s", (a, b, motif) => {
    expect(modes({ couchesRelues: [couche(premiere, a), couche(seconde, b)] }).serie)
      .toEqual({ disponible: false, motif });
  });

  it("écarte les observations concurrentes pour une même période", () => {
    const serie = [...valeurs, observation(premiere, 1)];
    expect(modes({ serie }).serie).toEqual({ disponible: false, motif: "periodes-non-comparables" });
  });

  it("refuse les valeurs négatives au Diagramme seulement : une Série peut en contenir", () => {
    const observations = [observation(premiere, -1), observation(seconde, 1)];
    const etat = modes({ diagramme: observations, serie: observations });
    expect(etat.diagramme).toEqual({ disponible: false, motif: "valeurs-negatives" });
    expect(etat.serie).toEqual(disponible);
  });

  it("accepte les dates de calendrier valides de même précision", () => {
    expect(modes({ couchesRelues: [couche(premiere, "2024-02-29"), couche(seconde, "2024-04-03")] }).serie)
      .toEqual(disponible);
  });

  it.each([
    [observation(premiere, 1, "m"), observation(seconde, 1, "km"), "unites-non-superposables"],
    [observation(premiere, 1, "%"), observation(seconde, 1, "%", "ménages"), "denominateur-non-declare"],
    [observation(premiere, 1, "%", "ménages"), observation(seconde, 1, "%", "personnes"), "denominateurs-non-superposables"],
    [observation(premiere, 1, "indice", null, true), observation(seconde, 1, "indice"), "denominateur-non-declare"],
  ])("écarte les unités, les taux ou les valeurs incompatibles", (a, b, motif) => {
    const observations = [a, b];
    const etat = modes({ diagramme: observations, serie: observations });
    expect(etat.diagramme).toEqual({ disponible: false, motif });
    expect(etat.serie).toEqual({ disponible: false, motif });
  });

  it("accepte un taux dont l’unité et le dénominateur sont déclarés et comparables", () => {
    const taux = [observation(premiere, 0, "%", "ménages"), observation(seconde, 3, "%", "ménages")];
    const etat = modes({ diagramme: taux, serie: taux });
    expect(etat.diagramme).toEqual(disponible);
    expect(etat.serie).toEqual(disponible);
  });

  it("exige la correspondance native entre les versions catalogue et terrain", () => {
    expect(modes({ profil: { ...profil, jeu: { ...profil.jeu, versionId: "terrain-autre" } } }).profil)
      .toEqual({ disponible: false, motif: "lecture-native-non-garantie" });
    expect(modes({ profil: { ...profil, lectureNative: { versionCatalogueId: seconde.versionId, versionTerrainId: profil.jeu.versionId } } }).profil)
      .toEqual({ disponible: false, motif: "lecture-native-non-garantie" });
  });

  it("exige le jeu retenu et un droit de calcul", () => {
    expect(modes({ profil: { ...profil, reference: { coucheId: "non-retenue", versionId: "edition-autre" } } }).profil)
      .toEqual({ disponible: false, motif: "aucun-jeu-altitude" });
    expect(modes({ profil: { ...profil, jeu: { ...profil.jeu, droits: lireDroits({ consultation: "autorise" }) } } }).profil)
      .toEqual({ disponible: false, motif: "aucun-jeu-altitude" });
  });

  it("fait prévaloir le droit de calcul de la version relue sur un jeu déjà chargé", () => {
    const relue = couche(premiere, "2019");
    const version = { ...relue.version, droits: lireDroits({ consultation: "autorise", calcul: "interdit" }) };
    expect(modes({ profil, couchesRelues: [{ ...relue, version }] }).profil)
      .toEqual({ disponible: false, motif: "aucun-jeu-altitude" });
  });

  it("ne promeut pas un indice en référence verticale déclarée", () => {
    const jeu = { ...profil.jeu, referenceVerticale: { statut: "non-declaree", indice: "indice de test" } as const };
    expect(modes({ profil: { ...profil, jeu } }).profil)
      .toEqual({ disponible: false, motif: "reference-verticale-non-declaree" });
  });

  it("écarte une ligne trop courte pour le pas natif", () => {
    expect(modes({ profil: { ...profil, longueurLigneM: 10 } }).profil)
      .toEqual({ disponible: false, motif: "resolution-inadaptee" });
  });

  it("exige la garantie native même lorsque la longueur et le pas sont compatibles", () => {
    expect(modes({ profil }).profil).toEqual(disponible);
    expect(modes({ profil: { ...profil, lectureNative: null } }).profil)
      .toEqual({ disponible: false, motif: "lecture-native-non-garantie" });
  });
});
