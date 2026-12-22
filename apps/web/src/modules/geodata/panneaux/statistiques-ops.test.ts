/** B4 : section « Statistiques du recensement », sur des données fictives. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { controlerNiveau, lireValeur, partDuPays, type StatistiquesTerritoire } from "@parcours/geodata-model";
import { Traducteur } from "../../../lib/i18n/traduire";
import en from "../../../lib/i18n/en.json";
import type { FicheRecue } from "../client";
import { BlocStatistiques, portePopulationLegale } from "./StatistiquesTerritoriales";
import { constatNiveau, CONTROLE_ABSENT, resumeStatistiques, texteDensite, texteEvolution, textePart } from "./statistiques-ops";

const v = (x: number) => lireValeur(x, null);
const absente = lireValeur(null, "non-evaluee");
const pop = (x: number) => ({ date: "RGPH 2024", unite: "personnes", mesure: v(x) });
const temoin: StatistiquesTerritoire = {
  periode: "RGPH 2024", population: v(12345), densite: { mesure: v(1234.56), raison: null }, part: partDuPays(pop(12345), pop(100000)),
  evolution: { mesure: absente, raison: "un-seul-recensement", depuis: null },
  controle: { pays: 100000, niveaux: [
    controlerNiveau("regions", 100000, { unites: 2, absences: 0, connu: 100000 }),
    controlerNiveau("provinces", 100000, { unites: 4, absences: 1, connu: 99999 }),
    controlerNiveau("communes", 100000, { unites: 9, absences: 2, connu: 97600 }),
  ] },
  sources: [{ attribution: "Institut témoin, RGPH 2024", periode: "RGPH 2024", licences: ["CC BY 4.0"] }],
};
const plat = (s: string) => s.replace(/\s/g, " ");

describe("textes", () => {
  it("écrit les nombres en fr-FR et accorde les noms", () => {
    expect(plat(resumeStatistiques(temoin))).toBe("1 234,6 hab./km² · 12,3 % du pays");
    expect(temoin.controle!.niveaux.map((n) => constatNiveau(n).map(plat))).toEqual([
      ["100 000 habitants", "égal au total du pays"],
      ["99 999 habitants", "1 habitant de moins que le pays", "1 province ou préfecture sans valeur"],
      ["97 600 habitants", "2 400 habitants de moins que le pays", "2 communes sans valeur"],
    ]);
  });
  it("n'arrondit pas à zéro une mesure positive, et garde un zéro réel", () => {
    expect(textePart({ ...temoin, part: { mesure: v(0.002), raison: null } })).toBe("moins de 0,1 %");
    expect(textePart({ ...temoin, part: { mesure: v(0), raison: null } })).toBe("0 %");
    expect(texteDensite({ ...temoin, densite: { mesure: v(0.01), raison: null } })).toBe("moins de 0,1 hab./km²");
  });
  it("donne la raison d'une mesure non évaluée", () => {
    expect(texteEvolution(temoin)).toBe("Non évaluée : un seul recensement est en base.");
    expect(texteEvolution({ ...temoin, evolution: { mesure: v(4.24), raison: null, depuis: "RGPH 2014" } })).toBe("+4,2 % par rapport au RGPH 2014");
    const s: StatistiquesTerritoire = { ...temoin, densite: { mesure: absente, raison: "contour-incomplet" }, part: { mesure: absente, raison: "sans-total" } };
    expect(resumeStatistiques(s)).toBe("Densité non évaluée · Part du pays non évaluée");
    expect(texteDensite(s)).toContain("ne couvre pas tout le territoire");
  });
});

describe("section", () => {
  it("est pliée, avec résumé, source, date et licence, sans identifiant", () => {
    const html = plat(renderToStaticMarkup(createElement(BlocStatistiques, { etat: { etat: "lue", s: temoin } })));
    expect(html).toMatch(/^<details class="gd-theme gd-statistiques" data-gd-statistiques="lue"><summary>/);
    expect(html).toMatch(/<summary>.*1 234,6 hab\.\/km² · 12,3 % du pays<\/span><\/summary>/);
    for (const t of ["Institut témoin, RGPH 2024", "CC BY 4.0", "un seul recensement est en base", "il n&#x27;est réparti sur aucun territoire"]) expect(html).toContain(t);
    expect(renderToStaticMarkup(createElement(BlocStatistiques, { etat: { etat: "lue", s: { ...temoin, controle: null } } }))).toContain(CONTROLE_ABSENT);
    expect(renderToStaticMarkup(createElement(BlocStatistiques, { etat: { etat: "erreur", message: "Ressource introuvable." } }))).toContain("Ressource introuvable.");
  });
  it("n'apparaît que pour un territoire portant la population légale totale", () => {
    const i = { titre: "Population légale", nature: "source", modalite: null, milieu: "ensemble", sexe: "ensemble" };
    const f = (x: object) => portePopulationLegale({ indicateurs: [x] } as unknown as FicheRecue);
    expect(f(i)).toBe(true);
    for (const x of [{ ...i, milieu: "urbain" }, { ...i, sexe: "feminin" }, { ...i, titre: "Ménages" }, { ...i, nature: "calcule" }]) expect(f(x)).toBe(false);
  });
});

it("tout est traduit en anglais, pluriels compris", () => {
  const t = new Traducteur(en as Record<string, string>);
  const tr = (s: string) => t.traduire(s);
  expect(tr(resumeStatistiques(temoin))).toBe("1,234.6 inhabitants/km² · 12.3 % of the country");
  expect(temoin.controle!.niveaux.map((n) => constatNiveau(n).map(tr))).toEqual([
    ["100,000 inhabitants", "equal to the country total"],
    ["99,999 inhabitants", "1 inhabitant fewer than the country", "1 province or prefecture without a value"],
    ["97,600 inhabitants", "2,400 inhabitants fewer than the country", "2 municipalities without a value"],
  ]);
  expect(tr("moins de 0,1 hab./km² · moins de 0,1 % du pays")).toBe("less than 0.1 inhabitants/km² · less than 0.1 % of the country");
  expect(tr("+4,2 % par rapport au RGPH 2014")).toBe("+4.2 % compared with RGPH 2014");
  const raisons = [
    ...(["sans-valeur", "sans-contour", "contour-incomplet"] as const).map((raison) => texteDensite({ ...temoin, densite: { mesure: absente, raison } })),
    ...(["sans-valeur", "sans-total", "non-comparable"] as const).map((raison) => textePart({ ...temoin, part: { mesure: absente, raison } })),
    ...(["un-seul-recensement", "sans-reference", "non-comparable", "sans-valeur"] as const).map((raison) => texteEvolution({ ...temoin, evolution: { mesure: absente, raison, depuis: null } })),
    CONTROLE_ABSENT, "Un écart est signalé tel quel : il n'est réparti sur aucun territoire.", "Aucune unité en base", "Lecture impossible", "Lecture en cours…",
    "Statistiques du recensement", "Population légale", "Densité", "Part du pays", "Évolution depuis le recensement précédent", "Contrôle des totaux", "Pays", "Régions", "Provinces et préfectures", "Communes",
  ];
  for (const r of raisons) expect(tr(r), r).not.toMatch(/[éèàê]|\b(du|pas|est|en base|aucun)\b/i);
});
