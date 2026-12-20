import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chiffrer, formatMontantChiffrage, lignesChiffrables, type AffectationChiffrage, type LigneChiffrable } from "./chiffrage.js";
import { coutVarianteChiffrage, csvChiffragePublication } from "./chiffrage-sorties.js";

import { lireModelePlanche } from "./delta.js";
import { modeleDeVariante } from "./variantes.js";

const l = (id: string, chemin: string, quantite: string | null): LigneChiffrable => ({
  id, origine: "bois", libelle: "Nom PRIVÉ", chemins: [[chemin]], grandeurs: [{ unite: "m", quantite }],
});
const reference = [l("bois:0", "a", "2"), l("bois:1", "b", "3")];
const scenario = [{ code: "A", unite: "m", prixUnitaire: "3.2500", source: " \uFEFF@Formule" },
  { code: "B", unite: "m", prixUnitaire: "1.2", source: "Offre" },
  { code: "ZERO", unite: "m", prixUnitaire: "0", source: "Remise totale" }];
const choix: AffectationChiffrage[] = [
  { id: "bois:0", unite: "m", code: "A", lot: 'Lot; avec "guillemets"', libellePartage: "'visible" },
  { id: "bois:1", unite: "m", code: "B", lot: "=DANGER()" },
];
const coefficient = { valeur: "1.1000", motif: "Majoration approuvée" };
const essai = (cible: LigneChiffrable[] | null) => coutVarianteChiffrage(reference, cible, scenario, choix, coefficient);

describe("F11.6c : comparer sans inférer les sources", () => {
  it("réapplique mêmes prix et facteur aux quantités natives malgré réordonnancement des indices", () => {
    expect(essai([l("bois:0", "b", "9"), l("bois:1", "a", "4")])).toEqual({ montant: "26.18", motif: null });
    expect(essai(reference)).toEqual({ montant: "11.11", motif: null });
  });
  it("refuse les variantes ajoutées/supprimées ou portant les mêmes noms mais des identifiants distincts", () => {
    for (const v of [null, [], [reference[0]!], [...reference, l("bois:2", "c", "1")], [l("bois:0", "nouvelle", "2"), reference[1]!],
      [l("bois:0", "b", "2"), reference[1]!]]) {
      expect(essai(v)).toEqual({ montant: null, motif: "couverture" });
    }
  });
  it("compare base et variante depuis un véritable modèle de la recette Planche", () => {
    const brut = JSON.parse(readFileSync(new URL("../../../apps/web/e2e/donnees/planche-metres-modele.json", import.meta.url), "utf8"));
    brut.prochainId = 70;
    brut.annotations.variantes = { v69: { id: "v69", nom: "Sans terrasse", propres: [], masques: ["o39"] } };
    const modele = lireModelePlanche(brut);
    expect(modele).not.toBeNull();
    const ref = lignesChiffrables(modele!, "metres")!;
    expect(ref).toHaveLength(3);
    const prix = [{ code: "A", unite: "pièce", prixUnitaire: "2.125", source: "Offre" }];
    const affectations = ref.map(x => ({ id: x.id, unite: "pièce", code: "A", lot: "Planche" }));
    const base = lignesChiffrables(modeleDeVariante(modele!, null), "metres");
    const masquee = lignesChiffrables(modeleDeVariante(modele!, "v69"), "metres");
    expect(coutVarianteChiffrage(ref, base, prix, affectations, { valeur: "1.20", motif: "Pose" })).toEqual({ montant: "10.2", motif: null });
    expect(coutVarianteChiffrage(ref, masquee, prix, affectations, null)).toEqual({ montant: null, motif: "couverture" });
  });
  it("ne compare pas une sélection partielle ou une grandeur différente", () => {
    expect(coutVarianteChiffrage(reference, reference, scenario, [choix[0]!], coefficient)).toMatchObject({ montant: null });
    const mb = { ...reference[1]!, grandeurs: [{ unite: "m²", quantite: "3" }] };
    expect(essai([reference[0]!, mb])).toEqual({ montant: null, motif: "couverture" });
  });
  it("ne remplace pas l’inconnu par zéro et conserve le vrai zéro", () => {
    expect(essai([l("bois:0", "a", null), reference[1]!])).toEqual({ montant: null, motif: "calcul" });
    const z = choix.map(x => ({ ...x, code: "ZERO" }));
    expect(coutVarianteChiffrage(reference, reference, scenario, z, coefficient)).toEqual({ montant: "0", motif: null });
  });
});

describe("F11.6c : CSV publié canonique", () => {
  const exporte = (affectations = choix) => csvChiffragePublication({
    id: "12", portee: "debit", bordereau: "3", empreinteBordereau: "c".repeat(64), devise: "CHF", date: "2026-12-19",
    calcul: chiffrer(reference, scenario, affectations, coefficient)!,
  });
  it("garde les quantités en décimales canoniques : FR et EN donnent les mêmes octets", () => {
    const fr = Buffer.from(exporte());
    expect(formatMontantChiffrage("11.11", "fr-FR")).not.toBe(formatMontantChiffrage("11.11", "en-US"));
    const en = Buffer.from(exporte());
    expect(fr.equals(en)).toBe(true);
    expect(fr.toString()).toContain('"11.11"');
    expect(fr.toString()).toContain('"3.25"');
    expect(fr.toString()).toContain('"1.1"');
    expect(fr.toString()).not.toContain('"3.2500"');
    expect(fr.toString()).not.toContain('"1.1000"');
    expect(fr.toString()).not.toMatch(/(?<!\r)\n/);
    expect(fr.toString().endsWith("\r\n")).toBe(true);
    expect(fr.toString()).not.toContain("Nom PRIVÉ");
    expect(fr.toString()).not.toContain("bois:0");
  });
  it("échappe pour tableur les formules, guillemets et séparateurs, laisse l’explicite", () => {
    const r = exporte();
    expect(r).toContain(`"'=DANGER()"`);
    expect(r).toContain('"\' \uFEFF@Formule"');
    expect(r).toContain('"Lot; avec ""guillemets"""');
    expect(r).toContain('"\'visible"');
  });
  it("marque explicitement la cause et les totaux incomplets", () => {
    const r = exporte([choix[0]!, { ...choix[1]!, code: null }]);
    expect(r).toContain('"";"prix"');
    expect(r).toContain('"1";"2";"partiel"');
    const vide = exporte(choix.map(x => ({ ...x, code: null })));
    expect(vide).toContain('"0";"2";"non_evalue"');
  });
});
