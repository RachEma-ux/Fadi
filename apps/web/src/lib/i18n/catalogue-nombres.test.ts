/**
 * Textes anglais (catalogue de la sandbox, valeurs et gabarits de `en.json`) : aucun nombre à milliers écrit à l'anglaise
 * sans décimale (« 2,000 »). La traduction de l'affichage le relirait comme français (« 2.000 », mille fois moins), par
 * exemple quand un texte déjà traduit repasse dans la page. Les milliers s'écrivent avec une espace fine insécable
 * (« 2 000 ») : la traduction la rend « 2,000 », et relue, elle ne change jamais de grandeur. Un vrai décimal anglais
 * (« 0.001 », « 1.054° ») et une forme anglaise certaine (« 6,371,008.8 ») ne sont pas en cause.
 */
import { describe, expect, it } from "vitest";
import { Traducteur } from "./traduire";
import en from "./en.json";
import { CATALOGUE } from "../../modules/sandbox/messages";

// Une virgule de ponctuation après le nombre (« 1:10,000, entier ») ne le rend pas sûr.
const AMBIGU = /(?<![\d.,])\d{1,3}(?:,\d{3})+(?!\d|,\d|\.\d)/;
const dico = en as Record<string, string>;

describe("textes anglais : milliers lisibles par la traduction", () => {
  it("aucun millier ambigu dans le catalogue anglais de la sandbox", () => {
    const fautifs = Object.entries(CATALOGUE.en).filter(([, v]) => AMBIGU.test(v)).map(([k, v]) => `${k} : ${v}`);
    expect(fautifs).toEqual([]);
  });
  it("aucun millier ambigu dans les valeurs anglaises de en.json (gabarits compris)", () => {
    const fautifs = Object.entries(dico).filter(([, v]) => AMBIGU.test(v)).map(([k, v]) => `${k} → ${v}`);
    expect(fautifs).toEqual([]);
  });
  it("aucune espace fine écrite en toutes lettres (« 10202F000 »)", () => {
    const fautifs = [...Object.entries(dico), ...Object.entries(CATALOGUE.en)].filter(([, v]) => /\d(?:\\?u)?(?:202f|00a0)\d/i.test(v)).map(([k, v]) => `${k} → ${v}`);
    expect(fautifs).toEqual([]);
  });
  it("le millier en espace fine ressort à l'anglaise ; relu, il garde sa grandeur", () => {
    const t = new Traducteur({});
    expect(t.traduire(CATALOGUE.en["planche.reserves.erreur.description"])).toBe("Description: 2,000 characters at most.");
    expect(t.traduire(CATALOGUE.en["planche.references.erreur.tolerance"])).toContain("from 0.01 to 1,000 cm");
    expect(t.traduire(CATALOGUE.en["planche.f17.irradiation.note"])).toContain("(8,760 per year)");
    expect(t.traduire(CATALOGUE.en["planche.feuilles.erreur.echelle"])).toContain("to 1:10,000, whole");
    const tr = new Traducteur(dico);
    for (const fr of ["Texte de 2 000 caractères au plus.", "Côté attendu entre 0 et 1 000 m."]) {
      const une = tr.traduire(fr);
      expect(une).not.toBe(fr);
      expect(tr.traduire(une)).not.toMatch(/\b\d\.000\b/);
    }
    // Un vrai décimal anglais n'est pas touché.
    expect(t.traduire("Slope 1.054°")).toBe("Slope 1.054°");
  });
});
