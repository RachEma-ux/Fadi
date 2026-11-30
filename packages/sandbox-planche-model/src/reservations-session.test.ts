import { describe, expect, it } from "vitest";
import { creerBalisesPhase } from "./balises-l4.js";
import { differencePlanche } from "./delta.js";
import { ajouterRectangle, baliserEntites, baliserOccurrences, deplacer, grouper, modeleVide, peindreOccurrences, modifierDefinition, type Modele } from "./geometrie-libre.js";
import { cibleReservable, entreesReservees, objetsReserves, reservationTouchee, type ReservationSession } from "./reservations-session.js";
import { v3 } from "./vecteur.js";

const boite = (m: Modele, x: number, nom: string): Modele => {
  const r = ajouterRectangle(m, v3(x, 0, 0), v3(x + 2, 0, 0), v3(x, 2, 0)).modele;
  const neuves = [...Object.keys(r.racine.faces), ...Object.keys(r.racine.aretes)].filter((k) => !m.racine.faces[k] && !m.racine.aretes[k]);
  return grouper(r, neuves, { nom, genre: "groupe" }).modele;
};
const m1 = boite(boite(modeleVide(), 0, "Abri"), 5, "Remise");
const [abri, remise] = Object.keys(m1.racine.occurrences) as [string, string];
const res = (genre: "objet" | "balise", cible: string, auteurId = "anne"): ReservationSession => ({ genre, cible, auteurId, depuis: "2026-11-30T19:31:00.000Z" });
const delta = (avant: Modele, apres: Modele) => differencePlanche(avant, apres)!;

describe("F19, lot 4 : réservations en session", () => {
  it("objet réservé : occurrence et définition ; une opération d'un autre qui le touche est refusée", () => {
    const r = res("objet", abri);
    const e = entreesReservees(m1, r);
    expect(e.has(`racine.occurrences:${abri}`)).toBe(true);
    expect(e.has(`definitions:${m1.racine.occurrences[abri]!.definition}`)).toBe(true);
    const bouge = delta(m1, deplacer(m1, [abri], v3(0, 1, 0)).modele);
    expect(reservationTouchee(m1, bouge, [r], "roch")).toBe(r);
    expect(reservationTouchee(m1, delta(m1, modifierDefinition(m1, m1.racine.occurrences[abri]!.definition, { nom: "X" }).modele), [r], "roch")).toBe(r);
  });
  it("celui qui a réservé change librement ; un autre objet reste libre", () => {
    const r = res("objet", abri);
    expect(reservationTouchee(m1, delta(m1, deplacer(m1, [abri], v3(0, 1, 0)).modele), [r], "anne")).toBeNull();
    expect(reservationTouchee(m1, delta(m1, peindreOccurrences(m1, [remise], "m1").modele), [r], "roch")).toBeNull();
  });
  it("balise réservée : les objets qui la portent au moment de l'opération", () => {
    const b = creerBalisesPhase(m1, { existant: "#111111", demolir: "#222222", projete: "#333333" });
    const balise = b.extra.existant;
    const m2 = baliserOccurrences(b.modele, [remise], balise).modele;
    const r = res("balise", balise);
    expect(cibleReservable(m2, "balise", balise)).toBe(true);
    expect(reservationTouchee(m2, delta(m2, deplacer(m2, [remise], v3(1, 0, 0)).modele), [r], "roch")).toBe(r);
    expect(reservationTouchee(m2, delta(m2, deplacer(m2, [abri], v3(1, 0, 0)).modele), [r], "roch")).toBeNull();
    // Retiré de la balise : redevient libre.
    const m3 = baliserOccurrences(m2, [remise], null).modele;
    expect(reservationTouchee(m3, delta(m3, deplacer(m3, [remise], v3(1, 0, 0)).modele), [r], "roch")).toBeNull();
    expect([...objetsReserves(m2, [r]).keys()]).toEqual([remise]);
  });
  it("balise réservée sur une face de la racine : déplacer sa géométrie (sommets seuls) est refusé (revue Codex de #638)", () => {
    const r0 = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
    const b = creerBalisesPhase(r0, { existant: "#111111", demolir: "#222222", projete: "#333333" });
    const balise = b.extra.existant;
    const face = Object.keys(b.modele.racine.faces)[0]!;
    const m2 = baliserEntites(b.modele, [face], balise).modele;
    const bouge = delta(m2, deplacer(m2, [face], v3(1, 0, 0)).modele);
    const r = res("balise", balise);
    expect(reservationTouchee(m2, bouge, [r], "roch")).toBe(r);
    expect(reservationTouchee(m2, bouge, [r], "anne")).toBeNull();
  });
  it("cible : un objet de la racine ou une balise existante", () => {
    expect(cibleReservable(m1, "objet", abri)).toBe(true);
    expect(cibleReservable(m1, "objet", "o999")).toBe(false);
    expect(cibleReservable(m1, "balise", "b999")).toBe(false);
  });
});
