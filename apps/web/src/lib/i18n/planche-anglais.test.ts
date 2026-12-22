/**
 * Planche en anglais : chaque consigne de la barre d'aide et chaque nom d'outil du catalogue a sa traduction dans le
 * dictionnaire anglais (`lib/i18n/en.json`). Un mot identique dans les deux langues (« Zoom ») y est déclaré tel quel ;
 * une consigne ou un nom ajouté sans traduction fait échouer cet essai.
 */
import { describe, expect, it } from "vitest";
import { OUTILS } from "@parcours/sandbox-planche-model";
import { Traducteur } from "./traduire";
import en from "./en.json";

const dico = en as Record<string, string>;
const tr = new Traducteur(dico);
const normal = (s: string) => s.replace(/\s+/g, " ").trim();
const cles = new Set(Object.keys(dico).map(normal));
/** Traduit : déclaré au dictionnaire, ou rendu autrement par le traducteur (motif, morceaux). */
const traduit = (s: string) => cles.has(normal(s)) || tr.traduire(s) !== s.replace(/(\d),(\d)/g, "$1.$2");

describe("Planche en anglais : barre d'aide et noms d'outils", () => {
  it("chaque consigne du catalogue des outils a sa traduction", () => {
    const consignes = [...new Set(OUTILS.flatMap((o) => o.etapes.map((e) => e.consigne)).filter((c): c is string => !!c))];
    expect(consignes.length).toBeGreaterThanOrEqual(145);
    expect(consignes.filter((c) => !traduit(c))).toEqual([]);
  });
  it("chaque nom d'outil a sa traduction", () => {
    expect(OUTILS.map((o) => o.libelle).filter((n) => !traduit(n))).toEqual([]);
  });
  it("une consigne traduite ne garde aucun mot français courant", () => {
    const francais = /\b(Cliquez|Sélectionnez|Saisissez|saisissez|faites glisser|Maj\b|Flèches|élément|arête|le centre|ou)\b/;
    const restes = OUTILS.flatMap((o) => o.etapes.map((e) => e.consigne)).filter((c): c is string => !!c).map((c) => tr.traduire(c)).filter((t) => francais.test(t));
    expect(restes).toEqual([]);
  });
});
