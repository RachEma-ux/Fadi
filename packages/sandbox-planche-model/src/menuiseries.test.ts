/**
 * Famille F07, lot 2 : tableau des menuiseries (D4-F5-008). Une ligne par baie lue sur son mur, niveau du mur, type et
 * épaisseur du mur hôte, tri naturel des repères, filtres, totaux par genre, export CSV (« ; », virgule décimale, BOM).
 */
import { describe, expect, it } from "vitest";
import { type Modele, modeleVide, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { poserBaie, type SaisieBaie } from "./baies.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau } from "./niveaux.js";
import { creerTypeMur, remplacerTypeMurs } from "./types-murs.js";
import { csvMenuiseries, filtrerMenuiseries, lignesMenuiseries, texteMetresCsv, totauxMenuiseries, trierMenuiseries, type TextesCsvMenuiseries } from "./menuiseries.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const fen = (distance: number, largeur = 1.2, vantaux: 1 | 2 = 2): SaisieBaie => ({ genre: "fenetre", distance, largeur, hauteur: 1.25, allege: 0.95, vantaux, main: "droite", cote: "gauche" });
const porte: SaisieBaie = { genre: "porte", distance: 0.4, largeur: 0.83, hauteur: 2.04, allege: 0, vantaux: 1, main: "gauche", cote: "droite" };
const trou: SaisieBaie = { genre: "ouverture", distance: 6, largeur: 0.9, hauteur: 2, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" };

/** Deux murs : façade typée (0,30) au Rez, cloison sans type (0,12) à l'Étage ; F1…F11 sur la façade. */
function planche(): { m: Modele; facade: string; cloison: string } {
  let m = modeleVide();
  m = ok(ajouterNiveau(m, { nom: "Rez", altitude: 0, hauteur: 2.8 })).modele;
  const rez = Object.keys(m.annotations!.niveaux!)[0]!;
  m = ok(ajouterNiveau(m, { nom: "Étage", altitude: 2.8, hauteur: 2.8 })).modele;
  const etage = Object.keys(m.annotations!.niveaux!).find((k) => k !== rez)!;
  const r1 = ok(poserMurs(m, [[v3(0, 0, 0), v3(30, 0, 0)]], { epaisseur: 0.3, hauteur: 2.5, reference: "axe" }));
  m = r1.modele;
  const facade = r1.ids[0]!;
  const r2 = ok(poserMurs(m, [[v3(0, 5, 2.8), v3(8, 5, 2.8)]], { epaisseur: 0.12, hauteur: 2.5, reference: "axe" }));
  m = r2.modele;
  const cloison = r2.ids[0]!;
  m = rattacherOccurrencesNiveau(m, [m.annotations!.murs![facade]!.occurrence], rez).modele;
  m = rattacherOccurrencesNiveau(m, [m.annotations!.murs![cloison]!.occurrence], etage).modele;
  const t = ok(creerTypeMur(m, "Façade 30", [{ nom: "Béton", epaisseur: 0.2 }, { nom: "Isolant", epaisseur: 0.1 }]));
  m = ok(remplacerTypeMurs(t.modele, [facade], t.id)).modele;
  for (let i = 0; i < 11; i++) m = ok(poserBaie(m, facade, fen(0.5 + i * 2.5))).modele;
  m = ok(poserBaie(m, cloison, porte)).modele;
  m = ok(poserBaie(m, cloison, trou)).modele;
  return { m, facade, cloison };
}

const TEXTES: TextesCsvMenuiseries = {
  entetes: ["Repère", "Niveau", "Genre", "Largeur (m)", "Hauteur (m)", "Allège (m)", "Vantaux", "Main", "Poussée", "Mur", "Type de mur", "Épaisseur du mur (m)"],
  genre: { fenetre: "Fenêtre", porte: "Porte", "porte-fenetre": "Porte-fenêtre", ouverture: "Ouverture" },
  cote: { gauche: "gauche", droite: "droite" },
};

describe("tableau des menuiseries", () => {
  it("une ligne par baie, lue sur son mur : niveau, type et épaisseur du mur hôte", () => {
    const { m, facade, cloison } = planche();
    const l = lignesMenuiseries(m);
    expect(l).toHaveLength(13);
    const f1 = l.find((x) => x.repere === "F1")!;
    expect(f1).toMatchObject({ genre: "fenetre", largeur: 1.2, hauteur: 1.25, allege: 0.95, vantaux: 2, sens: null, mur: facade });
    expect(f1.epaisseur).toBeCloseTo(0.3, 9);
    expect(f1.niveau?.nom).toBe("Rez");
    expect(f1.type?.nom).toBe("Façade 30");
    const p1 = l.find((x) => x.repere === "P1")!;
    expect(p1).toMatchObject({ mur: cloison, type: null, epaisseur: 0.12, vantaux: 1, sens: { main: "gauche", cote: "droite" } });
    expect(p1.niveau?.nom).toBe("Étage");
    expect(l.find((x) => x.repere === "O1")).toMatchObject({ vantaux: null, sens: null });
  });

  it("fenêtre à un vantail : main et poussée gardées", () => {
    let m = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" })).modele;
    const id = Object.keys(m.annotations!.murs!)[0]!;
    m = ok(poserBaie(m, id, fen(1, 0.6, 1))).modele;
    const [x] = lignesMenuiseries(m);
    expect(x).toMatchObject({ niveau: null, type: null, sens: { main: "droite", cote: "gauche" } });
  });

  it("ordre naturel des repères (F2 avant F10), tri par colonne, sans niveau en dernier", () => {
    const { m } = planche();
    const l = lignesMenuiseries(m);
    expect(l.map((x) => x.repere)).toEqual(["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "O1", "P1"]);
    expect(trierMenuiseries(l, "repere", -1)[0]!.repere).toBe("P1");
    expect(trierMenuiseries(l, "niveau", -1).slice(0, 2).map((x) => x.repere)).toEqual(["O1", "P1"]);
    expect(trierMenuiseries(l, "dimensions", 1)[0]!.repere).toBe("P1");
    expect(trierMenuiseries(l, "mur", 1)[0]!.type).toBeNull();
  });

  it("filtres par niveau et par genre ; totaux par genre", () => {
    const { m } = planche();
    const l = lignesMenuiseries(m);
    const etage = l.find((x) => x.repere === "P1")!.niveau!.id;
    expect(filtrerMenuiseries(l, { niveau: etage, genre: null }).map((x) => x.repere)).toEqual(["O1", "P1"]);
    expect(filtrerMenuiseries(l, { niveau: null, genre: "porte" }).map((x) => x.repere)).toEqual(["P1"]);
    expect(filtrerMenuiseries(l, { niveau: "", genre: null })).toEqual([]);
    expect(totauxMenuiseries(l)).toEqual([{ genre: "fenetre", nombre: 11 }, { genre: "porte", nombre: 1 }, { genre: "ouverture", nombre: 1 }]);
  });

  it("aucune baie : aucune ligne", () => {
    expect(lignesMenuiseries(modeleVide())).toEqual([]);
  });

  it("mètres à virgule : deux décimales, trois si le millimètre compte", () => {
    expect(texteMetresCsv(1.2)).toBe("1,20");
    expect(texteMetresCsv(0.835)).toBe("0,835");
    expect(texteMetresCsv(0)).toBe("0,00");
  });

  it("CSV : BOM, « ; », virgule décimale, une valeur par colonne, cellules vides quand rien ne s'applique", () => {
    const { m, facade, cloison } = planche();
    const l = filtrerMenuiseries(lignesMenuiseries(m), { niveau: null, genre: null }).filter((x) => ["F1", "O1", "P1"].includes(x.repere));
    const csv = csvMenuiseries(l, TEXTES);
    expect(csv.startsWith("﻿Repère;Niveau;Genre;")).toBe(true);
    const lignes = csv.slice(1).trimEnd().split("\r\n");
    expect(lignes).toHaveLength(4);
    expect(lignes[1]).toBe(`F1;Rez;Fenêtre;1,20;1,25;0,95;2;;;${facade};Façade 30;0,30`);
    expect(lignes[2]).toBe(`O1;Étage;Ouverture;0,90;2,00;0,00;;;;${cloison};;0,12`);
    expect(lignes[3]).toBe(`P1;Étage;Porte;0,83;2,04;0,00;1;gauche;droite;${cloison};;0,12`);
  });

  it("CSV : cellule avec « ; » ou guillemet entourée de guillemets", () => {
    let m = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" })).modele;
    const id = Object.keys(m.annotations!.murs!)[0]!;
    const t = ok(creerTypeMur(m, 'Mur "A"; enduit', [{ nom: null, epaisseur: 0.2 }]));
    m = ok(remplacerTypeMurs(t.modele, [id], t.id)).modele;
    m = ok(poserBaie(m, id, porte)).modele;
    expect(csvMenuiseries(lignesMenuiseries(m), TEXTES)).toContain(';"Mur ""A""; enduit";0,20');
  });
});
