/**
 * Réseaux électriques (famille F21, lot 0) : circuits, tables appareils et câbles, balise « Électricité » posée d'office,
 * relecture et delta. Aucune valeur électrique fournie par le code.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { type Id, type Modele, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import {
  assurerBaliseElectricite,
  baliseElectricite,
  bilanCircuits,
  circuits,
  creerCircuit,
  estAppareilElectrique,
  estCableElectrique,
  estCircuit,
  longueurCable,
  modifierCircuit,
  nomCircuitSuivant,
  NOM_BALISE_ELECTRICITE,
  supprimerCircuit,
} from "./reseaux-electriques.js";
import { v3 } from "./vecteur.js";

const creer = (m: Modele, nom: string, tableau = "", cable: string | null = null) => {
  const r = creerCircuit(m, { nom, tableau, cable });
  if (!r.ok) throw new Error(r.erreur);
  return r;
};

describe("Circuits électriques (F21, lot 0)", () => {
  it("création : nom, tableau et câble saisis, espaces retirés ; câble vide = non saisi ; un pas", () => {
    const r = creer(modeleVide(), "  C1 Prises séjour ", " TD rez ", "  ");
    expect(r.modele.annotations?.circuits?.[r.id]).toEqual({ id: r.id, nom: "C1 Prises séjour", tableau: "TD rez", cable: null });
    expect(estCircuit(r.id, r.modele.annotations!.circuits![r.id])).toBe(true);
  });

  it("refus motivés : nom vide, trop long, déjà pris (casse ignorée), texte trop long", () => {
    const m = creer(modeleVide(), "C1").modele;
    expect(creerCircuit(m, { nom: " ", tableau: "", cable: null })).toEqual({ ok: false, erreur: "nom-vide" });
    expect(creerCircuit(m, { nom: "x".repeat(61), tableau: "", cable: null })).toEqual({ ok: false, erreur: "nom-long" });
    expect(creerCircuit(m, { nom: "c1", tableau: "", cable: null })).toEqual({ ok: false, erreur: "nom-pris" });
    expect(creerCircuit(m, { nom: "C2", tableau: "t".repeat(61), cable: null })).toEqual({ ok: false, erreur: "texte-long" });
  });

  it("tri naturel et nom suivant : C1, C2, C10 ; le premier numéro libre est proposé", () => {
    let m = modeleVide();
    for (const n of ["C10 Four", "C2 Éclairage", "C1 Prises"]) m = creer(m, n).modele;
    expect(circuits(m).map((c) => c.nom)).toEqual(["C1 Prises", "C2 Éclairage", "C10 Four"]);
    expect(nomCircuitSuivant(m)).toBe("C3");
    expect(nomCircuitSuivant(modeleVide())).toBe("C1");
  });

  it("renommer, changer le tableau ou le câble ; nom déjà pris refusé", () => {
    const a = creer(modeleVide(), "C1");
    const b = creer(a.modele, "C2");
    const r = modifierCircuit(b.modele, a.id, { nom: "C1 Cuisine", cable: "3G2,5" });
    expect(r.ok && r.modele.annotations!.circuits![a.id]).toEqual({ id: a.id, nom: "C1 Cuisine", tableau: "", cable: "3G2,5" });
    expect(modifierCircuit(b.modele, a.id, { nom: "c2" })).toEqual({ ok: false, erreur: "nom-pris" });
    expect(modifierCircuit(b.modele, "absent" as Id, { nom: "X" })).toEqual({ ok: false, erreur: "absent" });
  });

  it("suppression : refusée tant qu'un appareil ou un câble est rattaché", () => {
    const a = creer(modeleVide(), "C1");
    const avecAppareil = modifierAnnotations(a.modele, (an) => void (an.appareils["x1"] = { id: "x1", element: null, genre: "prise", repere: "P1", circuit: a.id, support: null, cote: null, distance: null, point: v3(0, 0, 0), local: null, hauteur: 0.3, reference: "fini", balise: null })).modele;
    expect(supprimerCircuit(avecAppareil, a.id)).toEqual({ ok: false, erreur: "circuit-utilise" });
    const r = supprimerCircuit(a.modele, a.id);
    expect(r.ok && r.modele.annotations?.circuits).toBeUndefined();
  });

  it("bilan : appareils comptés, longueur « non évaluée » (null) sans câble, sinon chemin + réserve saisie", () => {
    const a = creer(modeleVide(), "C1");
    expect(bilanCircuits(a.modele)).toEqual([{ circuit: a.modele.annotations!.circuits![a.id], appareils: 0, longueur: null }]);
    const cable = { id: "y1", circuit: a.id, depart: "x1", arrivee: "x2", chemin: [v3(0, 0, 0.3), v3(0, 0, 2.5), v3(3, 0, 2.5)], reserve: 0.5, passage: 0, coins: null, balise: null };
    expect(longueurCable(cable)).toBeCloseTo(5.7, 12);
    const m = modifierAnnotations(a.modele, (an) => {
      an.cables["y1"] = cable;
      an.appareils["x1"] = { id: "x1", element: null, genre: "prise", repere: "P1", circuit: a.id, support: null, cote: null, distance: null, point: v3(0, 0, 0), local: null, hauteur: null, reference: "brut", balise: null };
    }).modele;
    const [l] = bilanCircuits(m);
    expect(l!.appareils).toBe(1);
    expect(l!.longueur).toBeCloseTo(5.7, 12);
  });

  it("validation des appareils et des câbles : genre connu, hauteur finie ou null, chemin d'au moins deux points", () => {
    const ok = { id: "x1", element: null, genre: "luminaire", repere: "L1", circuit: null, support: null, cote: null, distance: null, point: v3(1, 2, 0), local: null, hauteur: null, reference: "fini", balise: null };
    expect(estAppareilElectrique("x1", ok)).toBe(true);
    expect(estAppareilElectrique("x1", { ...ok, genre: "radiateur" })).toBe(false);
    expect(estAppareilElectrique("x1", { ...ok, hauteur: Number.NaN })).toBe(false);
    expect(estAppareilElectrique("x2", ok)).toBe(false);
    expect(estAppareilElectrique("x1", { ...ok, point: null })).toBe(false);
    expect(estAppareilElectrique("x1", { ...ok, support: "w1", cote: "gauche", distance: 1.2, point: null })).toBe(true);
    expect(estAppareilElectrique("x1", { ...ok, support: "w1", cote: null, distance: 1.2, point: null })).toBe(false);
    expect(estAppareilElectrique("x1", { ...ok, element: { id: "prise-2pt", version: 1, nom: "Prise 2P+T", largeur: 0.08, hauteur: 0.08 } })).toBe(true);
    expect(estAppareilElectrique("x1", { ...ok, element: { id: "prise-2pt", version: 0, nom: "Prise", largeur: 0.08, hauteur: 0.08 } })).toBe(false);
    const c = { id: "y1", circuit: "e1", depart: "x1", arrivee: "x2", chemin: [v3(0, 0, 0), v3(1, 0, 0)], reserve: null, passage: 0.15, coins: [{ x: 1, y: 2 }], balise: null };
    expect(estCableElectrique("y1", c)).toBe(true);
    expect(estCableElectrique("y1", { ...c, chemin: [v3(0, 0, 0)] })).toBe(false);
    expect(estCableElectrique("y1", { ...c, reserve: -1 })).toBe(false);
    expect(estCableElectrique("y1", { ...c, passage: -0.1 })).toBe(false);
    expect(estCableElectrique("y1", { ...c, coins: [{ x: 1 }] })).toBe(false);
  });

  it("balise « Électricité » posée d'office : créée une fois, reprise si elle existe déjà (même nom)", () => {
    const r1 = assurerBaliseElectricite(modeleVide(), "#E0A100");
    expect(r1.modele.annotations!.balises[r1.id]).toEqual({ id: r1.id, nom: NOM_BALISE_ELECTRICITE, couleur: "#e0a100", visible: true });
    const r2 = assurerBaliseElectricite(r1.modele, "#000000");
    expect(r2.modele).toBe(r1.modele);
    expect(r2.id).toBe(r1.id);
    const existante = modifierAnnotations(modeleVide(), (a) => void (a.balises["b9"] = { id: "b9", nom: "électricité", couleur: "#123456", visible: false })).modele;
    expect(baliseElectricite(existante)).toBe("b9");
    expect(() => assurerBaliseElectricite(modeleVide(), "jaune")).toThrow(RangeError);
  });

  it("relecture et delta : circuits, appareils et câbles traversent la sauvegarde ; une entrée invalide est refusée", () => {
    const a = creer(modeleVide(), "C1", "TD rez", "3G1,5");
    const m = modifierAnnotations(a.modele, (an) => {
      an.appareils["x1"] = { id: "x1", element: null, genre: "interrupteur", repere: "S1", circuit: a.id, support: "w9", cote: "droite", distance: 0.4, point: null, local: null, hauteur: 1.1, reference: "fini", balise: null };
      an.cables["y1"] = { id: "y1", circuit: a.id, depart: "x1", arrivee: "x1", chemin: [v3(0, 0, 1.1), v3(0, 0, 2.5)], reserve: null, passage: 0, coins: null, balise: null };
    }).modele;
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(m)));
    expect(relu?.annotations?.circuits).toEqual(m.annotations!.circuits);
    expect(relu?.annotations?.appareils).toEqual(m.annotations!.appareils);
    expect(relu?.annotations?.cables).toEqual(m.annotations!.cables);
    const casse = JSON.parse(JSON.stringify(m));
    casse.annotations.circuits[a.id].nom = "";
    expect(lireModelePlanche(casse)).toBeNull();
    const d = differencePlanche(modeleVide(), m);
    expect(d && estDeltaPlanche(JSON.parse(JSON.stringify(d)))).toBe(true);
    expect(appliquerDeltaPlanche(modeleVide(), d!).annotations?.circuits).toEqual(m.annotations!.circuits);
  });

  it("reseaux-electriques.ts ne porte ni hauteur, ni section, ni norme", () => {
    const src = readFileSync(new URL("./reseaux-electriques.ts", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(src).not.toMatch(/NF ?C|15-100|IEC|mm²|\b(1[.,]5|2[.,]5)\b/);
  });
});
