import { describe, expect, it } from "vitest";
import { MAX_RECENTES, PREFERENCES_SANDBOX_DEFAUT, type PreferencesSandbox } from "@parcours/sandbox-planche-model";
import { fusionPreferences } from "./fusion-preferences";

const p = (x: Partial<PreferencesSandbox>): PreferencesSandbox => ({ ...PREFERENCES_SANDBOX_DEFAUT, ...x });
const script = (id: string, code = "", macros?: readonly number[]) => ({ id, nom: id, code, ...(macros ? { macros } : {}) }) as PreferencesSandbox["scripts"][number];
const [LIGNE, MUR, DALLE, CERCLE] = ["outil:ligne", "outil:mur", "outil:dalle", "outil:cercle"];

describe("réunion des préférences de deux onglets", () => {
  it("rien changé ici : le compte ; rien changé ailleurs : ce qui est ici", () => {
    const [a, b] = [p({ favoris: [LIGNE!], extensions: { bois: false } }), p({ profil: "personnel", scripts: [script("s")] })];
    expect(fusionPreferences(a, a, b)).toEqual(b);
    expect(fusionPreferences(a, b, a)).toEqual(b);
  });
  it("champs différents, ajouts et suppressions des deux côtés", () => {
    const base = p({ favoris: [LIGNE!, CERCLE!], extensions: { bois: true }, scripts: [script("a"), script("b")] });
    const ici = p({ profil: "personnel", favoris: [CERCLE!], extensions: { bois: true, scripts: true }, scripts: [script("a"), script("b"), script("c")] });
    const compte = p({ favoris: [LIGNE!, CERCLE!, "outil:rectangle"], extensions: { bois: false }, scripts: [script("b")] });
    expect(fusionPreferences(base, ici, compte)).toEqual(p({ profil: "personnel", favoris: [CERCLE!, "outil:rectangle"], extensions: { bois: false, scripts: true }, scripts: [script("b"), script("c")] }));
  });
  it("supprimé ici, changé ailleurs : gardé ; changé des deux côtés : le dernier enregistré", () => {
    expect(fusionPreferences(p({ scripts: [script("a")] }), p({}), p({ scripts: [script("a", "neuf")] })).scripts).toEqual([script("a", "neuf")]);
    expect(fusionPreferences(p({ scripts: [script("a")] }), p({ scripts: [script("a", "ici")] }), p({ scripts: [script("a", "ailleurs")] })).scripts).toEqual([script("a", "ici")]);
  });
  it("ordre changé ici : gardé, l'ajout de l'autre onglet suit son voisin", () => {
    const base = p({ barrePersonnelle: ["ligne", "cercle", "gomme"] });
    expect(fusionPreferences(base, p({ barrePersonnelle: ["gomme", "ligne", "cercle"] }), p({ barrePersonnelle: ["ligne", "rectangle", "cercle", "gomme"] })).barrePersonnelle).toEqual(["gomme", "ligne", "rectangle", "cercle"]);
  });
  it("récentes : celles d'ici d'abord, sans doublon, dans la limite", () => {
    expect(fusionPreferences(p({ recentes: [LIGNE!, CERCLE!] }), p({ recentes: [CERCLE!, LIGNE!] }), p({ recentes: [MUR!, LIGNE!, CERCLE!] })).recentes).toEqual([CERCLE, MUR, LIGNE]);
    const pleine = ["ligne", "cercle", "rectangle", "gomme", "orbite", "selection", "metre", "deplacer"].map((x) => `outil:${x}`);
    const r = fusionPreferences(p({ recentes: pleine }), p({ recentes: [DALLE!, ...pleine.slice(0, 7)] }), p({ recentes: [MUR!, ...pleine.slice(0, 7)] })).recentes;
    expect(r).toEqual([DALLE, MUR, ...pleine.slice(0, 6)]);
    expect(r).toHaveLength(MAX_RECENTES);
  });
  it("réunion refusée par les règles (même numéro de macro) : ce champ reste celui d'ici, les autres sont réunis", () => {
    const r = fusionPreferences(p({}), p({ scripts: [script("a", "", [1])] }), p({ scripts: [script("b", "", [1])], favoris: [LIGNE!] }));
    expect(r).toEqual(p({ scripts: [script("a", "", [1])], favoris: [LIGNE!] }));
  });
});
