/**
 * P.118 bis, constat d (maquette visée le 21.12.2026) : case « Étiquettes des locaux » dans Affichage — en fin de « Voir »
 * dans le panneau, après « Objets masqués » dans le menu Affichage —, cochée par défaut ; décochée, les étiquettes des
 * locaux quittent la vue 3D, rien d'autre ne change.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OPTIONS_AFFICHAGE_DEFAUT } from "./vue-planche";
import { PanneauAffichage } from "./panneaux-objets";

const lire = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8");
const panneau = (etiquettesLocaux: boolean) =>
  renderToStaticMarkup(createElement(PanneauAffichage, { options: { ...OPTIONS_AFFICHAGE_DEFAUT, etiquettesLocaux }, onOptions: () => undefined, onReafficher: () => undefined, onSupprimerGuides: () => undefined, lecture: false }));

describe("P.118 bis — case « Étiquettes des locaux »", () => {
  it("cochée par défaut", () => {
    expect(OPTIONS_AFFICHAGE_DEFAUT.etiquettesLocaux).toBe(true);
    expect(panneau(true)).toMatch(/<input type="checkbox" data-planche-option="etiquettesLocaux" checked=""\/> Étiquettes des locaux/);
    expect(panneau(false)).toMatch(/<input type="checkbox" data-planche-option="etiquettesLocaux"\/> Étiquettes des locaux/);
  });
  it("panneau : dernière case de « Voir », après « Guides », avant « Supprimer tous les guides »", () => {
    const html = panneau(true);
    const ordre = [...html.matchAll(/data-planche-option="([^"]+)"/g)].map((m) => m[1]);
    expect(ordre.at(-1)).toBe("etiquettesLocaux");
    expect(ordre.at(-2)).toBe("guides");
    expect(html.indexOf('data-planche-option="etiquettesLocaux"')).toBeLessThan(html.indexOf("data-planche-supprimer-guides"));
  });
  it("menu Affichage : après « Objets masqués », au bloc des cases d'affichage", () => {
    const src = lire("./Planche.tsx");
    const i = src.indexOf('caseAffichage("objets-masques"');
    const j = src.indexOf('caseAffichage("etiquettes-locaux", t("planche.affichage.etiquettes-locaux"), "etiquettesLocaux")');
    expect(i).toBeGreaterThan(0);
    expect(j).toBeGreaterThan(i);
    expect(src.slice(i, j).split("\n")).toHaveLength(2);
  });
  it("vue : décochée, aucune étiquette de local ; rien d'autre ne dépend de la case", () => {
    const vue = lire("./vue-planche.ts");
    expect(vue).toContain("for (const l of this.options.etiquettesLocaux ? tableauLocauxGarde(modele).lignes : []) {");
    // L'option seule (la liste interne this.etiquettesLocaux de la vue est un autre nom).
    expect(vue.match(/(?<!this\.)(?<!private )\betiquettesLocaux\b/g)).toHaveLength(3);
  });
});
