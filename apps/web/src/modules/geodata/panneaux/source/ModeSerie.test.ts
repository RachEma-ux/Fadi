import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { lireDroits } from "@parcours/geodata-model";
import { describe, expect, it } from "vitest";
import type { CoucheRecue, IndicateurRecu, LigneTable, VersionRecue } from "../../client";
import type { LectureCoucheNative } from "./ModeDiagramme";
import { ModeSerie, preparerSeriesSource } from "./ModeSerie";

const zone = "001";
const droits = lireDroits({ consultation: "autorise" });
function edition(annee: string, valeur: number | null, options: {
  periode?: string | null; unite?: string; source?: string; objetAbsent?: boolean; code?: string;
  indicateur?: Partial<Pick<IndicateurRecu, "titre" | "description" | "theme" | "famille">>;
  synthetique?: boolean;
  qualification?: VersionRecue["qualification"];
} = {}): LectureCoucheNative {
  const indicateur: IndicateurRecu = {
    id: `effectif-${annee}`, titre: "Ménages recensés", unite: options.unite ?? "ménages",
    periode: "2000", nature: "source", methode: "effectif déclaré", denominateur: null, description: "", absentes: 0, total: 1,
    theme: "Population", famille: "Ménages", modalite: null, milieu: "ensemble", sexe: "ensemble",
    ...options.indicateur,
  };
  const couche: CoucheRecue = {
    id: `c-${annee}`, titre: `Unités ${annee}`, typeGeometrie: "polygone", description: "",
    niveau: "ADM2", proprietesExposees: [], styleDefaut: { mode: "simple", couleur: "#235045" },
    nombreObjets: 1, emprise: null, indicateurs: [indicateur], raster: null,
    niveauAdministratif: { pays: "MA", code: "ADM2", rang: 2, singulier: "Commune", pluriel: "Communes" },
    version: {
      id: `v-${annee}`, libelle: `Version ${annee}`, empreinte: "", urlSource: null, recupereLe: "2000-01-01",
      periode: options.periode === undefined ? annee : options.periode, licence: "Licence", attribution: "Attribution témoin",
      droits, crsSource: "EPSG:4326", precision: null, transformations: [], synthetique: options.synthetique ?? true,
      etat: "publiee", publieeLe: "2001-01-01", privee: false,
      qualification: options.qualification,
      source: { id: options.source ?? "s", titre: "Source témoin", producteur: "", theme: "", couverture: "", description: "" },
    },
  };
  const ligne: LigneTable = { code: options.code ?? zone, nom: "Unité témoin", niveau: null, geometrieReparee: false,
    proprietes: {}, valeurs: { [indicateur.id]: { valeur, motifAbsence: valeur === null ? "non-publiee" : null } } };
  return { couche, lignes: options.objetAbsent ? [] : [ligne], total: options.objetAbsent ? 0 : 1 };
}

function preparer(lectures: readonly LectureCoucheNative[], ajoutee?: LectureCoucheNative) {
  const couches = lectures.map((l) => l.couche);
  const retenues = couches.map((c) => ({ coucheId: c.id, versionId: c.version.id }));
  return preparerSeriesSource(retenues, ajoutee ? [...couches, ajoutee.couche] : couches,
    ajoutee ? [...lectures, ajoutee] : lectures, zone);
}

describe("Série temporelle des versions effectivement retenues", () => {
  it("garde une ligne pour chaque période déclarée, y compris l’objet absent et le zéro", () => {
    const resultat = preparer([
      edition("2024", 55), edition("2018", 0), edition("2021", null, { objetAbsent: true }),
      edition("2019", 45), edition("2023", 51),
    ], edition("2022", 900));
    expect(resultat.etat.disponible).toBe(true);
    expect(resultat.series[0]).toMatchObject({ axeIrregulier: true, periode: "2018 - 2024" });
    expect(resultat.series[0]!.lignes.map((l) => [l.periode, l.observation.valeur])).toEqual([
      ["2018", 0], ["2019", 45], ["2021", null], ["2023", 51], ["2024", 55],
    ]);
    const html = renderToStaticMarkup(createElement(ModeSerie, { series: resultat.series }));
    expect(html).toContain('data-gd-graphique="courbe"');
    expect(html).toContain('data-gd-source-serie-version="v-2021"');
    expect(html).not.toContain("n. d.");
    expect(html).toContain('gd-txt-nd">Non évaluée</text>');
    expect(html).toContain("<td>Non évaluée</td>");
    expect(html).toContain("L’axe horizontal n’est pas proportionnel");
    expect(html.match(/<path d="([^"]*)"/)?.[1]?.match(/M/g)).toHaveLength(2);
    expect(html).not.toContain("2022");
  });

  it("ne signale pas un axe irrégulier quand les périodes déclarées sont régulièrement espacées", () => {
    expect(preparer([edition("2024", 1), edition("2022", 0), edition("2023", 2)]).series[0]?.axeIrregulier).toBe(false);
  });

  it("ne tire aucune période d’un titre, d’une date de publication ou d’une période d’indicateur", () => {
    const sansPeriode = preparer([edition("2024", 6, { periode: null }), edition("2023", 3)]);
    expect(sansPeriode.etat).toEqual({ disponible: false, motif: "dates-sans-periode-declaree" });
  });

  it.each([
    [edition("2024", 6, { unite: "personnes" }), "unites-non-superposables"],
    [edition("2024", 6, { source: "une-autre-source" }), "versions-non-comparables"],
    [edition("2024", 6, { code: "autre-code" }), "versions-non-comparables"],
  ] as const)("refuse les observations non superposables", (incompatible, motif) => {
    expect(preparer([edition("2023", 3), incompatible]).etat).toEqual({ disponible: false, motif });
  });

  it("garde une série dont les valeurs sont négatives (solde, température)", () => {
    const resultat = preparer([edition("2023", 3), edition("2024", -6)]);
    expect(resultat.etat.disponible).toBe(true);
    expect(resultat.series[0]!.lignes.map((l) => l.observation.valeur)).toEqual([3, -6]);
  });

  it("garde une variable sans thème ni famille (D-GD-17)", () => {
    const sansFamille = { indicateur: { theme: null, famille: null } };
    const resultat = preparer([edition("2023", 3, sansFamille), edition("2024", 4, sansFamille)]);
    expect(resultat.etat.disponible).toBe(true);
    expect(resultat.series[0]!.lignes.map((l) => l.observation.valeur)).toEqual([3, 4]);
  });

  it("refuse une série partielle après la perte de consultation d’une version retenue", () => {
    const reponses = [edition("2019", 4), edition("2021", 8)];
    const perdue = edition("2024", 9).couche;
    const retenues = [...reponses.map((l) => l.couche), perdue].map((c) => ({
      coucheId: c.id, versionId: c.version.id,
    }));
    const etat = preparerSeriesSource(retenues, reponses.map((l) => l.couche), reponses, zone).etat;
    expect(etat).toEqual({ disponible: false, motif: "versions-non-consultables" });
  });

  it("conserve le motif d'une seule date si une seule édition a été retenue", () => {
    expect(preparer([edition("2024", 3)]).etat).toEqual({ disponible: false, motif: "une-seule-date" });
  });

  it.each([
    [{ titre: "Ménages propriétaires" }, { titre: "Ménages locataires" }],
    [{ description: "Ménages dont le logement est occupé par ses propriétaires" }, { description: "Ménages dont le logement est loué" }],
  ])("refuse une différence d’identité dans le titre ou la description publiée", (a, b) => {
    const resultat = preparer([edition("2022", 20, { indicateur: a }), edition("2024", 30, { indicateur: b })]);
    expect(resultat).toEqual({ series: [], etat: { disponible: false, motif: "versions-non-comparables" } });
  });

  it("rapproche les mêmes marqueurs publiés malgré les identifiants propres à chaque version", () => {
    const indicateur = { titre: "Ménages propriétaires", description: "Ménages dont le logement est occupé par ses propriétaires" };
    const resultat = preparer([edition("2022", 20, { indicateur }), edition("2024", 30, { indicateur })]);
    expect(resultat.series).toHaveLength(1);
    expect(resultat.series[0]!.lignes.map((l) => l.observation.valeur)).toEqual([20, 30]);
  });

  it("signale l’édition synthétique et provisoire au milieu de la série", () => {
    const resultat = preparer([
      edition("2022", 20, { synthetique: false }),
      edition("2023", 25, { synthetique: true, qualification: { etat: "provisoire", decision: "D-GD-54", motif: "Droits à qualifier" } }),
      edition("2024", 30, { synthetique: false }),
    ]);
    const html = renderToStaticMarkup(createElement(ModeSerie, { series: resultat.series }));
    expect(html).toContain("data-gd-source-synthetique");
    const provisoire = html.match(/<p[^>]*data-gd-source-provisoire="v-2023"[^>]*>.*?<\/p>/)?.[0];
    expect(provisoire).toContain("Version 2023");
    expect(provisoire).toContain("D-GD-54");
    expect(provisoire).toContain("Droits à qualifier");
  });

  it("distingue 0,001 du zéro dans les cellules de la série", () => {
    const resultat = preparer([edition("2023", 0), edition("2024", 0.001)]);
    const html = renderToStaticMarkup(createElement(ModeSerie, { series: resultat.series }));
    const ligne = (annee: string) => html.match(new RegExp(`<tr data-gd-source-serie-version="v-${annee}">.*?</tr>`))?.[0];
    expect(ligne("2023")).toContain('<td><span translate="no">0</span></td>');
    expect(ligne("2024")).toContain('<td><span translate="no">0,001</span></td>');
  });

  it.each([
    ["2022", "0"],
    ["2023", "0,001"],
    ["2024", "0,000000000000000000001"],
  ])("préserve la valeur publiée de %s dans l’infobulle SVG", (annee, valeur) => {
    const resultat = preparer([edition("2022", 0), edition("2023", 0.001), edition("2024", 1e-21)]);
    const html = renderToStaticMarkup(createElement(ModeSerie, { series: resultat.series }));
    expect(html).toContain(`<title translate="no">${annee} — ménages : ${valeur}</title>`);
  });

  it("conserve les graduations sans zéros ajoutés en présence d’une valeur fractionnaire", () => {
    const resultat = preparer([edition("2023", 0.001), edition("2024", 55)]);
    const html = renderToStaticMarkup(createElement(ModeSerie, { series: resultat.series }));
    const graduations = [...html.matchAll(/<text[^>]*text-anchor="end"[^>]*>([^<]*)<\/text>/g)].map((g) => g[1]);
    expect(graduations).toEqual(["0", "27,5", "55"]);
  });
});
