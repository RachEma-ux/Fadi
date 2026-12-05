import { describe, expect, it } from "vitest";
import { lireRegistreDocumentaire } from "./registre-documentaire.js";
const fixture = () => ({
  schema: "fadi-geodata/source-registry-seed/2",
  taxonomie: { domaines: { A: "Domaine" }, familles: { A01: "Famille" }, sous_familles: [{ code: "A01.01", nom: "Sous-famille", famille: "A01", pistes_ordonnees: ["S"] }] },
  sources: [{ id: "S", producteur: "P", jeu_ou_service: "J", territoire_declare: "T", niveau_preuve: "C", preuve: "P", acces: "A", formats: "F", licence_indicative: "L", limites: "L", statut: "C", verification_connecteur: "non_testee", couverture_effective: "inconnue", stockage_effectif: "inconnu", droits: {}, politique_candidate: ["Permanent"], taxonomie: ["A01.01"], autorisation_exploitation: false }],
});
describe("registre documentaire", () => {
  it("accepte le registre sans activation", () => { const r = fixture(); expect(lireRegistreDocumentaire(r)).toBe(r); });
  it("refuse une activation", () => { const r = fixture(); r.sources[0]!.autorisation_exploitation = true; expect(() => lireRegistreDocumentaire(r)).toThrow(); });
  it("refuse un lien inverse absent", () => { const r = fixture(); r.taxonomie.sous_familles[0]!.pistes_ordonnees = []; expect(() => lireRegistreDocumentaire(r)).toThrow(); });
  it("refuse un doublon", () => { const r = fixture(); r.sources.push(r.sources[0]!); expect(() => lireRegistreDocumentaire(r)).toThrow(); });
});
