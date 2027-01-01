import { describe, expect, it } from "vitest";
import { ajouterRectangle, echelle, modeleVide, poserPiece, transformer } from "./geometrie-libre.js";
import { poserPanneau } from "./panneaux-bois.js";
import { creerLocal } from "./locaux.js";
import { PLACEMENT_DEFAUT, type SectionProfil } from "./profiles.js";
import { BUDGET_METRE_CLASSE } from "./metres.js";
import { v3 } from "./vecteur.js";
import {
  chiffrer, coefficientChiffrageValide, decimalQuantite, formatMontantChiffrage, lignesChiffrables,
  type AffectationChiffrage, type LigneChiffrable,
} from "./chiffrage.js";

const candidat = (id: string, quantite: string | null, chemin: string[] = [id]): LigneChiffrable => ({
  id, origine: "bois", libelle: "Nom privé", chemins: [chemin], grandeurs: [{ unite: "m", quantite }],
});
const choix = (id: string, code: string | null, lot = "Menuiserie"): AffectationChiffrage => ({ id, unite: "m", code, lot });
const prix = [
  { code: "A", unite: "m", prixUnitaire: "9007199254740993.123456789012", source: "Offre" },
  { code: "B", unite: "m²", prixUnitaire: "2", source: "Offre" },
  { code: "C", unite: "m", prixUnitaire: "0", source: "Offre" },
];
describe("F11.6b : chiffrage exact, indépendant du modèle de prix et de la locale", () => {
  it("ne convertit aucune grandeur et ne donne pas de montant aux prix manquants ou unités incompatibles", () => {
    const r = chiffrer([candidat("a", "0.1"), candidat("b", "2"), candidat("c", null), candidat("d", "3"), candidat("e", "4")], prix,
      [choix("a", "A"), choix("b", "B"), choix("c", "A"), choix("d", null), choix("e", "C", "Finitions")], { valeur: "1.1", motif: "Pose" });
    expect(r?.postes.map(p => [p.montant, p.motif])).toEqual([
      ["900719925474099.3123456789012", null], [null, "unite"], [null, "quantite"], [null, "prix"], ["0", null],
    ]);
    expect(r?.sousTotal).toBe("900719925474099.3123456789012");
    expect(r?.total).toBe("990791918021509.24358024679132");
    expect(r?.lots).toEqual([{ lot: "Menuiserie", montant: "900719925474099.3123456789012", evalues: 1, nombre: 4 }, { lot: "Finitions", montant: "0", evalues: 1, nombre: 1 }]);
    expect(r?.evalues).toBe(2);
    expect(JSON.stringify(r)).not.toContain("Nom privé");
  });
  it("somme les postes exactement et applique le coefficient une seule fois, sans inventer l'arrondi", () => {
    const p = [{ code: "A", unite: "m", prixUnitaire: "0.103", source: "Offre" }];
    const r = chiffrer([candidat("a", "1"), candidat("b", "2")], p, [
      { ...choix("a", "A"), libellePartage: "Public" }, choix("b", "A"),
    ], { valeur: "1.20", motif: "Pose" });
    expect(r?.sousTotal).toBe("0.309");
    expect(r?.total).toBe("0.3708");
    expect(r?.postes.map(x => x.libelle)).toEqual(["Public", ""]);
  });
  it("refuse le parent et la pièce imbriquée, mais pas un objet d'une autre branche", () => {
    const r = chiffrer([candidat("a", "1", ["x"]), candidat("b", "1", ["x", "y"]), candidat("c", "1", ["z"])],
      prix, [choix("a", "A"), choix("b", "A"), choix("c", "A")], null);
    expect(r?.postes.map(p => p.motif)).toEqual(["chevauchement", "chevauchement", null]);
    expect(r?.evalues).toBe(1);
    expect(r?.total).toBe("9007199254740993.123456789012");
  });
  it("refuse double affectation, unité non issue du dessin et coefficient incomplet", () => {
    const l = [candidat("a", "1")];
    expect(chiffrer(l, prix, [choix("a", "A"), choix("a", "B")], null)).toBeNull();
    expect(chiffrer(l, prix, [{ ...choix("a", "A"), unite: "cm" }], null)).toBeNull();
    expect(chiffrer(l, prix, [choix("a", "A")], { valeur: "1", motif: " " })).toBeNull();
    expect(coefficientChiffrageValide({ valeur: "0", motif: "Frais" })).toBe(false);
    expect(coefficientChiffrageValide({ valeur: "2e3", motif: "Frais" })).toBe(false);
    expect(chiffrer(l, prix, [choix("a", null)], null)?.total).toBeNull();
  });
  it("n'invente pas de métrés ni de ligne dans une Planche vide et localise seulement l'affichage", () => {
    for (const p of ["debit", "locaux", "metres"] as const) expect(lignesChiffrables(modeleVide(), p)).toEqual([]);
    expect(formatMontantChiffrage("144", "fr-FR")).toBe("144,00");
    expect(formatMontantChiffrage("144", "en-US")).toBe("144.00");
    expect(formatMontantChiffrage("9007199254740993.1234", "en-US")).toBe("9,007,199,254,740,993.1234");
    expect(decimalQuantite(1e-8)).toBe("0.00000001");
    expect(decimalQuantite(null)).toBeNull();
    expect(decimalQuantite(Number.NaN)).toBeNull();
  });
  it("reprend le débit natif bois/panneau et respecte la surface refusée d’un panneau mis à l’échelle", () => {
    const profil: SectionProfil = { exterieur: [{ y: -.05, z: -.025 }, { y: .05, z: -.025 }, { y: .05, z: .025 }, { y: -.05, z: .025 }], trous: [] };
    const piece = poserPiece(modeleVide(), { a: v3(0, 0, 0), b: v3(2, 0, 0) }, profil, PLACEMENT_DEFAUT,
      { designation: "Pièce témoin", source: { genre: "saisie" } });
    const repere = { origine: v3(0, 0, 0), x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) };
    const panneau = poserPanneau(piece.modele, repere, { longueur: 1, largeur: .5, epaisseur: .02 }, { nom: "Panneau témoin" });
    if (!panneau.ok) throw new Error(panneau.erreur);
    const l = lignesChiffrables(panneau.modele, "debit")!;
    expect(l.find(x => x.origine === "bois")?.grandeurs).toEqual([
      { unite: "pièce", quantite: "1" }, { unite: "m", quantite: "2" }, { unite: "kg", quantite: null },
    ]);
    expect(l.find(x => x.origine === "panneaux")?.grandeurs).toContainEqual({ unite: "m²", quantite: "0.5" });
    const etire = transformer(panneau.modele, [panneau.occurrence], echelle(v3(0, 0, 0), v3(2, 1, 1))).modele;
    expect(lignesChiffrables(etire, "debit")?.find(x => x.origine === "panneaux")?.grandeurs).toContainEqual({ unite: "m²", quantite: null });
  });

  it("utilise l’aire et le périmètre natifs, sans fabriquer le volume d’un local sans hauteur", () => {
    const m = ajouterRectangle(modeleVide(), v3(0,0,0), v3(5,0,0), v3(0,4,0)).modele;
    const l = creerLocal(m, Object.keys(m.racine.faces)[0]!, { nom: "Séjour", numero: "1" });
    if (!l.ok) throw new Error(l.erreur);
    expect(lignesChiffrables(l.modele, "locaux")?.[0]?.grandeurs).toEqual([
      { unite: "m²", quantite: "20" }, { unite: "m", quantite: "18" }, { unite: "m³", quantite: null },
    ]);
  });
});

it("chiffre un dessin de la taille d'un immeuble importé (1 420 objets) avec la garde du processus séparé", () => {
  // Autant d'objets et de facettes que l'essai d'un bâtiment entier : environ 190 000 unités de parcours.
  const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const face = Object.values(r.racine.faces)[0]!, arete = Object.values(r.racine.aretes)[0]!;
  const contenu = { ...r.racine, occurrences: {},
    faces: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f-${i}`, { ...face, id: `f-${i}` }])),
    aretes: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`a-${i}`, { ...arete, id: `a-${i}` }])) };
  const occurrences = Object.fromEntries(Array.from({ length: 1420 }, (_, i) => [`o-${i}`, { id: `o-${i}`, definition: "d-1", transformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }]));
  const m = { ...r, definitions: { "d-1": { id: "d-1", nom: "Mur", genre: "composant", contenu } }, racine: { ...modeleVide().racine, occurrences } } as unknown as typeof r;
  expect(lignesChiffrables(m, "metres", BUDGET_METRE_CLASSE)).toHaveLength(1);
  expect(lignesChiffrables(m, "metre-classe", BUDGET_METRE_CLASSE)).toEqual([]);
});
