import { afterEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { rubrique, type RubriqueAnalyse } from "@parcours/geodata-model";
import { SectionPrix } from "./CatalogueThematique";
import { valeurExacte } from "./diagramme/Valeur";

afterEach(() => vi.unstubAllGlobals());

it("la ligne d'une commune sans prix nomme la sorte de prix de sa section", () => {
  const sans = (sorte: "vente" | "location"): RubriqueAnalyse => ({ ...rubrique(`prix-m2-${sorte}`, null, null, [], "Aucun prix publié et autorisé pour cette commune."), lieu: "Commune témoin" });
  const texte = (sorte: "vente" | "location") => renderToStaticMarkup(<SectionPrix rubriques={[sans(sorte)]} plusieurs ouverte />);
  expect(texte("vente")).toContain("Aucun prix de vente publié et autorisé pour cette commune.");
  expect(texte("location")).toContain("Aucun prix de location publié et autorisé pour cette commune.");
});

it("la valeur exacte garde toutes ses décimales, à la virgule en français et au point en anglais", () => {
  vi.stubGlobal("document", { documentElement: { lang: "fr" } });
  expect(valeurExacte(1234.56789012345)).toBe("1234,56789012345");
  vi.stubGlobal("document", { documentElement: { lang: "en" } });
  expect(valeurExacte(1234.56789012345)).toBe("1234.56789012345");
});
