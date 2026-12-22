/** Skrine, M2 · armoire en colonnes : un aménagement par colonne, réservations comptées à part, modification après pose. */
import { describe, expect, it } from "vitest";
import { controlesArmoire, planCaisson, type AmenagementColonne, type CotesCaisson } from "./caissons-bois.js";
import { modifierCaissonNatif, poserCaissonNatif } from "./caissons-bois-natif.js";
import { csvReservationsBois, csvDebitPanneaux, listeDebitPanneaux, reservationsBoisDuModele } from "./debit-panneaux.js";
import { modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

const e = 0.019;
const tiroirs: AmenagementColonne = { genre: "tiroirs", hauteurs: [0.2, 0.2], jeu: 0.002, jeuCoulisse: 0.0125, profondeur: 0.45 };
const armoire = (amenagements: readonly AmenagementColonne[], extra: Partial<CotesCaisson> = {}): CotesCaisson => ({
  largeur: 2.4, hauteur: 2.3, profondeur: 0.6, epaisseur: e, fond: { mode: "rapporte", epaisseur: 0.008 },
  colonnes: { mode: "egale", nombre: amenagements.length }, rangees: { mode: "egale", nombre: 1 }, amenagements, ...extra,
});
const matiere = { id: "p", reference: "P", version: 1, source: "Fiche" };
const repere = { origine: v3(0, 0, 0), x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) };
const modele = () => modifierAnnotations(modeleVide(), (a) => { a.materiaux.p = { id: "p", nom: "Bois", couleur: "#cccccc" }; }).modele;

describe("M2 · armoire en colonnes", () => {
  it("chaque colonne reçoit ses propres pièces ; les séparations vont du dessous au dessus", () => {
    const p = planCaisson(armoire([{ genre: "etageres", cases: { mode: "egale", nombre: 6 } }, { genre: "penderie", hauteur: 1.7 }, tiroirs]));
    if (!p.ok) throw new Error(p.motif);
    const role = (r: string, c?: number) => p.panneaux.filter((x) => x.role === r && (c === undefined || x.colonne === c)).length;
    expect(role("separation")).toBe(2);
    expect(p.panneaux.filter((x) => x.role === "separation").every((x) => Math.abs(x.cotes[2] - (2.3 - 2 * e)) < 1e-9)).toBe(true);
    expect(role("etagere", 0)).toBe(5);
    expect(role("etagere", 1)).toBe(1);
    expect(role("facade-tiroir", 2)).toBe(2);
    expect(role("cote-tiroir", 2)).toBe(4);
    expect(role("fond-tiroir", 2)).toBe(2);
    expect(role("arriere-tiroir", 2)).toBe(2);
    expect(p.reservations.map((r) => [r.genre, r.colonne])).toEqual([["tringle", 1], ["coulisses", 2], ["coulisses", 2]]);
    // Étagère de penderie : son dessous à la cote saisie au-dessus du bas.
    const haute = p.panneaux.find((x) => x.role === "etagere" && x.colonne === 1)!;
    expect(haute.origine[2]).toBeCloseTo(e + 1.7, 9);
  });
  it("une colonne vide n'a aucune pièce intérieure ; un aménagement par colonne est exigé", () => {
    const p = planCaisson(armoire([{ genre: "vide" }, { genre: "vide" }]));
    if (!p.ok) throw new Error(p.motif);
    expect(p.panneaux.filter((x) => x.colonne !== undefined)).toEqual([]);
    expect(planCaisson({ ...armoire([{ genre: "vide" }]), colonnes: { mode: "egale", nombre: 2 } })).toEqual({ ok: false, motif: "amenagement" });
  });
  it("des cotes impossibles sont refusées avec la colonne en cause, sans rien supposer", () => {
    expect(planCaisson(armoire([{ genre: "vide" }, { genre: "penderie", hauteur: 2.5 }]))).toEqual({ ok: false, motif: "amenagement", colonne: 1 });
    expect(planCaisson(armoire([{ ...tiroirs, hauteurs: [1.5, 1.5] } as AmenagementColonne]))).toMatchObject({ ok: false, colonne: 0 });
    expect(planCaisson(armoire([{ ...tiroirs, profondeur: 0.7 } as AmenagementColonne]))).toMatchObject({ ok: false, colonne: 0 });
    expect(planCaisson(armoire([{ ...tiroirs, jeuCoulisse: Number.NaN } as AmenagementColonne]))).toMatchObject({ ok: false, colonne: 0 });
  });
  it("contrôles signalés, jamais corrigés : somme des colonnes et cases trop basses", () => {
    const c = armoire([{ genre: "etageres", cases: { mode: "egale", nombre: 12 } }, { genre: "vide" }], { colonnes: { mode: "cotes", valeurs: [1, 1.3] } });
    const r = controlesArmoire(c, 0.2);
    expect(r.ecartColonnes).toBeCloseTo(1 + 1.3 - (2.4 - 3 * e), 9);
    expect(r.casesBasses.length).toBe(12);
    expect(controlesArmoire(c, null).casesBasses).toEqual([]);
  });
  it("pose : un seul groupe « Armoire » ; les réservations sont dessinées et comptées à part, jamais au débit", () => {
    const r = poserCaissonNatif(modele(), repere, armoire([{ genre: "penderie", hauteur: 1.7 }, tiroirs]), matiere);
    if (!r.ok) throw new Error(r.motif);
    expect(Object.keys(r.modele.racine.occurrences)).toEqual([r.occurrence]);
    expect(r.modele.definitions[r.definition]!.nom).toBe("Armoire");
    expect(reservationsBoisDuModele(r.modele)).toEqual([{ genre: "tringle", nombre: 1 }, { genre: "coulisses", nombre: 2 }]);
    const lignes = listeDebitPanneaux(r.modele);
    expect(lignes.some((l) => /réservation/i.test(l.designation))).toBe(false);
    expect(lignes.some((l) => l.designation === "Façade de tiroir")).toBe(true);
    expect(csvDebitPanneaux(r.modele, lignes)).not.toMatch(/tringle|coulisse/i);
    expect(csvReservationsBois(reservationsBoisDuModele(r.modele))).toBe("\ufeffRéservation;Quantité;Référence;Prix\r\nTringle de penderie;1;non évalué;non évalué\r\nPaire de coulisses;2;non évalué;non évalué\r\n");
  });
  it("modifiable après la pose : mêmes colonnes relues, nouvel aménagement, occurrence conservée", () => {
    const c = armoire([{ genre: "penderie", hauteur: 1.7 }, tiroirs]);
    const r = poserCaissonNatif(modele(), repere, c, matiere);
    if (!r.ok) throw new Error(r.motif);
    const lu = r.modele.definitions[r.definition]!.donnees?.["bois"] as { cotes: CotesCaisson };
    expect(lu.cotes.amenagements).toEqual(c.amenagements);
    const m = modifierCaissonNatif(r.modele, r.occurrence, { ...c, amenagements: [{ genre: "vide" }, tiroirs] }, matiere);
    if (!m.ok) throw new Error(m.motif);
    expect(m.occurrence).toBe(r.occurrence);
    expect(reservationsBoisDuModele(m.modele)).toEqual([{ genre: "coulisses", nombre: 2 }]);
  });
  it("un caisson sans aménagement garde ses rangées communes et aucune réservation", () => {
    const { amenagements: _a, ...base } = armoire([{ genre: "vide" }]);
    const p = planCaisson({ ...base, rangees: { mode: "egale", nombre: 3 } });
    if (!p.ok) throw new Error(p.motif);
    expect(p.reservations).toEqual([]);
    expect(p.panneaux.filter((x) => x.role === "etagere")).toHaveLength(2);
  });
});
