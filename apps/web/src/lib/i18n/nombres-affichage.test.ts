/**
 * Nombres affichés en anglais : un nombre s'écrit en français dans les textes (« 20 000 », espace fine), la traduction
 * l'écrit à l'anglaise (« 20,000 »), que le nombre vienne du texte français ou du texte anglais du dictionnaire.
 * Les espaces sont écrites en code (F : fine insécable, N : insécable) pour rester visibles.
 */
import { describe, expect, it } from "vitest";
import en from "./en.json";
import { Traducteur } from "./traduire";

const F = "\u202f";
const N = "\u00a0";
const dico = en as Record<string, string>;
const t = new Traducteur(dico);
const nu = new Traducteur({});

describe("nombres affichés en anglais", () => {
  it.each([
    ["20 000 points au plus", "20,000 points at most"],
    ["hauteur de 1 000 000 m au plus", "enter a height of 1,000,000 m at most"],
    ["Saisissez l’épaisseur (de 0,000001 à 1 000 000 m).", "Enter the thickness (from 0.000001 to 1,000,000 m)."],
    ["min invalide.", "Invalid minimum elevation: enter a value between −12,000 m and 10,000 m."],
    ["12 / 1 200 caractères", "12 / 1,200 characters"],
    ["walls[0].height : hauteur de 1 000 000 m au plus", "walls[0].height : enter a height of 1,000,000 m at most"],
  ])("millier du texte anglais du dictionnaire : %s", (fr, attendu) => {
    expect(t.traduire(fr)).toBe(attendu);
    // Lu une seconde fois (mémoire), le même texte.
    expect(t.traduire(fr)).toBe(attendu);
  });

  it("aucune valeur du dictionnaire n'affiche plus un millier à l'espace fine", () => {
    const restes = Object.keys(dico).filter((k) => !/\{\d+\}/.test(k) && /\d[\u202f\u00a0]\d{3}(?!\d)/.test(t.traduire(k)));
    expect(restes).toEqual([]);
  });

  it("un texte déjà traduit, relu seul ou dans un texte plus long, garde sa grandeur", () => {
    for (const fr of ["20 000 points au plus", "Côté attendu entre 0 et 1 000 m.", "12 / 1 200 caractères"]) {
      const une = t.traduire(fr);
      expect(t.traduire(une)).toBe(une);
      expect(t.traduire(`Zorg ${une}`)).toBe(`Zorg ${une}`);
    }
  });

  it("milliers, espace fine ou insécable : virgule ; plusieurs groupes", () => {
    expect(nu.traduire(`20${F}000 zorg`)).toBe("20,000 zorg");
    expect(nu.traduire(`20${N}000 zorg`)).toBe("20,000 zorg");
    expect(nu.traduire(`−1${F}234${F}567 zorg`)).toBe("−1,234,567 zorg");
    expect(nu.traduire(`${(1234567.5).toLocaleString("fr-FR")} zorg`)).toBe("1,234,567.5 zorg");
  });

  it("décimales : point, avec ou sans millier", () => {
    expect(nu.traduire("zorg 12,5")).toBe("zorg 12.5");
    expect(nu.traduire(`zorg 1${F}234,56`)).toBe("zorg 1,234.56");
    expect(nu.traduire("zorg 0,001")).toBe("zorg 0.001");
  });

  it("unités : le nombre change, l'unité et son espace restent", () => {
    expect(nu.traduire(`1${F}250,5${N}m²`)).toBe(`1,250.5${N}m²`);
    expect(nu.traduire(`2${F}500${F}000${N}CHF`)).toBe(`2,500,000${N}CHF`);
    expect(nu.traduire(`12,5${N}%`)).toBe(`12.5${N}%`);
    expect(nu.traduire("45,5°")).toBe("45.5°");
    expect(nu.traduire(`zorg has no 7${F}500`)).toBe("zorg has no 7,500");
    expect(nu.traduire(`Zorg de référence 1${F}200 m²`)).toBe("Zorg de référence 1,200 m²");
  });

  it("valeur reprise dans une phrase du dictionnaire", () => {
    const m = new Traducteur({ "Emprise de {0} mètres carrés, limite 5 000": `Footprint of {0} square metres, limit 5${F}000` });
    expect(m.traduire(`Emprise de 12${F}345,5 mètres carrés, limite 5 000`)).toBe("Footprint of 12,345.5 square metres, limit 5,000");
  });

  it("dates et heures : jamais touchées", () => {
    for (const x of ["22.12.2026", "22.12.2026, 20:43", "2026-12-22", "22/12/2026", "20:43:05", "20 h 43", "December 2026", `22${N}décembre${N}2026`, `le${N}22.12.2026 à 9${N}h${N}05`])
      expect(nu.traduire(x)).toBe(x);
  });

  it("références et téléphones : jamais touchés", () => {
    for (const x of ["parcelle 12 345", "« 12 345 »", `« 12${F}345 »`, `n°${N}12${F}345`, `n° 12${N}345`, `Réf. 12${N}345`, `id : 12${F}345`, `B265${F}268`, `022${N}123${N}45${N}67`, `+41${N}22${N}123${N}45${N}67`, `Tél. 022${N}123${N}456`, "HEA 200 300", `CH${N}000${N}123`])
      expect(nu.traduire(x)).toBe(x);
  });

  it("nom saisi par une personne : jamais modifié", () => {
    for (const nom of [`« Lot 12${F}345 »`, "“Balise 12,5”", `“Zone 20${F}000”`, "‘A 1,5’"]) expect(nu.traduire(nom)).toBe(nom);
    expect(nu.traduire(`Zorg « Lot 12${F}345 » 20${F}000 m`)).toBe(`Zorg « Lot 12${F}345 » 20,000 m`);
    // Nom cité dans un gabarit : recopié tel quel, à côté d'un millier du dictionnaire.
    const m = new Traducteur({ "Zone « {0} » : 20 000 points au plus": `Zone “{0}”: 20${F}000 points at most` });
    expect(m.traduire(`Zone « Lot 12${F}345,5 » : 20 000 points au plus`)).toBe(`Zone “Lot 12${F}345,5”: 20,000 points at most`);
  });

  it("une énumération du texte anglais n'est pas un décimal", () => {
    const m = new Traducteur({ "trois facteurs au plus": "up to three factors (e.g. 1,2,3 or 2,3)" });
    expect(m.traduire("trois facteurs au plus")).toBe("up to three factors (e.g. 1,2,3 or 2,3)");
  });
});
