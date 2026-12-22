/**
 * Suite P3 de #877 (relevé de F2) : chaque texte français du panneau « Assistant intégré », des Schémas et de l'avis
 * de schéma paramétrique a son entrée dans en.json, sinon le traducteur DOM le laisse en français dans l'interface
 * anglaise. Une traduction contextuelle déjà présente (Pas, Choisir, Refuser, Nombre, Mesure) n'est pas écrasée :
 * seule la présence de l'entrée est exigée pour un texte commun antérieur.
 */
import { describe, expect, it } from "vitest";
import en from "./lib/i18n/en.json";
import { CATALOGUE, type CleMessage } from "./modules/sandbox/messages";

const dictionnaire = en as Record<string, string>;
const cles = (Object.keys(CATALOGUE.fr) as CleMessage[]).filter((c) =>
  c.startsWith("planche.agents.assistant.") || c.startsWith("planche.schemas.") || c === "extensions.avis.schema");

describe("catalogue anglais : assistant intégré et schémas (suite P3 de #877)", () => {
  it("couvre les trois familles", () => {
    expect(cles.length).toBeGreaterThan(80);
  });
  it.each(cles)("%s a son entrée dans en.json", (cle) => {
    expect(Object.hasOwn(dictionnaire, CATALOGUE.fr[cle]), CATALOGUE.fr[cle]).toBe(true);
  });
  it("les entrées ajoutées reprennent la traduction du catalogue", () => {
    for (const cle of ["planche.agents.assistant.accord", "planche.schemas.erreur.unite", "extensions.avis.schema"] as CleMessage[])
      expect(dictionnaire[CATALOGUE.fr[cle]]).toBe(CATALOGUE.en[cle]);
  });
});
