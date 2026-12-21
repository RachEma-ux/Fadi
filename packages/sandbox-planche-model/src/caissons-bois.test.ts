import { describe, expect, it } from "vitest";
import { cotesCases, planCaisson, type CotesCaisson } from "./caissons-bois.js";

const c: CotesCaisson = {
  largeur: 1, hauteur: 2, profondeur: 0.6, epaisseur: 0.02,
  colonnes: { mode: "egale", nombre: 2 }, rangees: { mode: "egale", nombre: 3 },
  fond: { mode: "rapporte", epaisseur: 0.01 },
};

describe("préparation d'un caisson", () => {
  it("produit des panneaux natifs débitables, partitions coupées aux étagères et fond dans le hors-tout", () => {
    const r = planCaisson(c);
    if (!r.ok) throw Error(r.motif);
    expect(r.panneaux).toHaveLength(10);
    expect(r.panneaux.filter(p => p.role === "separation")).toHaveLength(3);
    expect(r.panneaux.filter(p => p.role === "etagere")).toHaveLength(2);
    for (const p of r.panneaux) {
      expect(p.cotes.every(v => v > 0)).toBe(true);
      p.origine.forEach((v, axe) => expect(v + p.cotes[axe]!).toBeLessThanOrEqual([1, 0.6, 2][axe]! + 1e-7));
    }
  });
  it("cote le fond rainuré d'après ses valeurs au lieu de supposer une prise", () => {
    const r = planCaisson({ ...c, fond: { mode: "rainure", epaisseur: 0.006, recul: 0.01, profondeurRainure: 0.004 } });
    if (!r.ok) throw Error(r.motif);
    const fond = r.panneaux.find(p => p.role === "fond")!;
    expect(fond.cotes[0]).toBeCloseTo(0.968);
    expect(fond.origine[1]).toBeCloseTo(0.584);
  });
  it("conserve le vide exact après épaisseurs en cotes et en pourcentages", () => {
    expect(cotesCases(1, 0.02, { mode: "cotes", valeurs: [0.4, 0.58] })).toEqual([0.4, 0.58]);
    expect(cotesCases(1, 0.02, { mode: "pourcentages", valeurs: [25, 75] })?.[0]).toBeCloseTo(0.245);
    expect(cotesCases(1, 0.02, { mode: "cotes", valeurs: [0.4, 0.5] })).toBeNull();
  });
  it("refuse les épaisseurs, partitionnements et fonds géométriquement impossibles", () => {
    expect(planCaisson({ ...c, epaisseur: NaN })).toEqual({ ok: false, motif: "cotes" });
    expect(planCaisson({ ...c, colonnes: { mode: "egale", nombre: 1000 } })).toEqual({ ok: false, motif: "repartition" });
    expect(planCaisson({ ...c, fond: { mode: "rapporte", epaisseur: c.profondeur } })).toEqual({ ok: false, motif: "fond" });
    expect(planCaisson({ ...c, fond: { mode: "rainure", epaisseur: 0.01, recul: 0.01, profondeurRainure: c.epaisseur } })).toEqual({ ok: false, motif: "fond" });
  });
});

import { poserCaissonNatif } from "./caissons-bois-natif.js";
import { modeleVide, modifierAnnotations, nombreOccurrences, contexte, volume } from "./geometrie-libre.js";
import { listeDebitPanneaux } from "./debit-panneaux.js";
import { v3 } from "./vecteur.js";

const repere = { origine: v3(4, 5, 6), x: v3(0, 1, 0), y: v3(-1, 0, 0), z: v3(0, 0, 1) };
const matiere = { id: "pin", version: 2, reference: "ref-2", source: "Catalogue d’essai" };
it("positionne dix panneaux natifs sans mise à l’échelle et les retrouve au débit", () => {
  const m = modifierAnnotations(modeleVide(), a => {
    a.materiaux.pin = { id: "pin", nom: "Pin d’essai", couleur: "#CCCCCC" };
  }).modele;
  const r = poserCaissonNatif(m, repere, c, matiere);
  if (!r.ok) throw Error(r.motif);
  expect(Object.keys(m.definitions)).toHaveLength(0);
  expect(nombreOccurrences(r.modele, r.definition)).toBe(1);
  const debit = listeDebitPanneaux(r.modele, { portee: "selection", selection: [r.occurrence] });
  expect(debit.reduce((n, x) => n + x.nombre, 0)).toBe(10);
  expect(debit.every(x => x.materiau === "pin" && !x.miseAEchelle)).toBe(true);
  expect(r.modele.racine.occurrences[r.occurrence]?.transformation.slice(0, 4)).toEqual([0, -1, 0, 4]);
});
it("ne substitue pas de matière quand la référence native manque", () => {
  expect(poserCaissonNatif(modeleVide(), repere, c, matiere)).toEqual({ ok: false, motif: "matiere" });
});

it("creuse quatre rainures et conserve les cotes du débit natif", () => {
  const m = modifierAnnotations(modeleVide(), a => {
    a.materiaux.pin = { id: "pin", nom: "Pin d’essai", couleur: "#CCCCCC" };
  }).modele;
  const r = poserCaissonNatif(m, repere, { ...c, fond: { mode: "rainure", epaisseur: 0.006, recul: 0.01, profondeurRainure: 0.004 } }, matiere);
  if (!r.ok) throw Error(r.motif);
  const pieces = Object.values(contexte(r.modele, r.occurrence).occurrences);
  const rainurees = pieces.filter(o => Object.keys(r.modele.definitions[o.definition]!.contenu.faces).length === 10);
  expect(rainurees).toHaveLength(4);
  for (const piece of rainurees) {
    const d = r.modele.definitions[piece.definition]!;
    const p = d.panneau!;
    const longueurRainure = d.nom.startsWith("Joue") ? c.hauteur : c.largeur - 2 * c.epaisseur;
    expect(volume(r.modele, piece.id)).toBeCloseTo(p.longueur * p.largeur * p.epaisseur - 0.006 * 0.004 * longueurRainure, 8);
  }
  expect(listeDebitPanneaux(r.modele).reduce((n, ligne) => n + ligne.nombre, 0)).toBe(10);
});

it("pose un socle ou quatre pieds à partir de dimensions saisies, refuse un débordement", () => {
  const socle = planCaisson({ ...c, assise: { mode: "socle", hauteur: 0.1, retrait: 0.05, epaisseur: 0.019 } });
  const pieds = planCaisson({ ...c, assise: { mode: "pieds", hauteur: 0.1, retrait: 0.05, largeur: 0.02, profondeur: 0.03 } });
  if (!socle.ok || !pieds.ok) throw Error("assise refusée");
  for (const [r, role] of [[socle, "socle"], [pieds, "pied"]] as const) {
    const assise = r.panneaux.filter(p => p.role === role);
    expect(assise).toHaveLength(4);
    expect(assise.every(p => p.origine[2] === -0.1 && p.cotes[2] === 0.1 && p.origine[0] >= 0.05)).toBe(true);
  }
  expect(planCaisson({ ...c, assise: { mode: "pieds", hauteur: 0.1, retrait: 0.05, largeur: 0.5, profondeur: 0.03 } })).toEqual({ ok: false, motif: "assise" });
});

import { copier, rendreUnique } from "./geometrie-libre.js";
import { modifierCaissonNatif } from "./caissons-bois-natif.js";

it("met à jour toutes les occurrences liées puis laisse une copie rendue unique indépendante", () => {
  const m = modifierAnnotations(modeleVide(), a => {
    a.materiaux.pin = { id: "pin", nom: "Pin d’essai", couleur: "#CCCCCC" };
  }).modele;
  const r = poserCaissonNatif(m, repere, c, matiere);
  if (!r.ok) throw Error(r.motif);
  const avecCopie = copier(r.modele, [r.occurrence], v3(3, 0, 0), { copies: 1 }).modele;
  const autre = Object.keys(avecCopie.racine.occurrences).find(x => x !== r.occurrence)!;
  expect(nombreOccurrences(avecCopie, r.definition)).toBe(2);
  const change = modifierCaissonNatif(avecCopie, r.occurrence, { ...c, largeur: 1.2 }, matiere);
  if (!change.ok) throw Error(change.motif);
  expect(change.modele.racine.occurrences[autre]?.definition).toBe(r.definition);
  expect(change.modele.racine.occurrences[autre]?.transformation).toEqual(avecCopie.racine.occurrences[autre]?.transformation);
  const unique = rendreUnique(change.modele, autre).modele;
  const idCopie = unique.racine.occurrences[autre]!.definition;
  const modif = modifierCaissonNatif(unique, r.occurrence, { ...c, largeur: 1.5 }, matiere);
  if (!modif.ok) throw Error(modif.motif);
  expect(modif.modele.definitions[idCopie]?.donnees?.bois?.cotes).toMatchObject({ largeur: 1.2 });
  expect(modif.modele.definitions[r.definition]?.donnees?.bois?.cotes).toMatchObject({ largeur: 1.5 });
  expect(listeDebitPanneaux(modif.modele).reduce((n, ligne) => n + ligne.nombre, 0)).toBe(20);
});

import { boiteOccurrence, definirPanneau, transformer } from "./geometrie-libre.js";
import { convertirBoiteEnCaisson } from "./caissons-bois-natif.js";
import { poserPanneau } from "./panneaux-bois.js";

it("convertit une vraie boîte sans changer son emprise ni son identité ; préserve le repère aux éditions", () => {
  const m = modifierAnnotations(modeleVide(), a => {
    a.materiaux.pin = { id: "pin", nom: "Pin d’essai", couleur: "#CCCCCC" };
  }).modele;
  const source = poserPanneau(m, repere, { longueur: 1, largeur: 0.6, epaisseur: 2 });
  if (!source.ok) throw Error(source.erreur);
  const boite = definirPanneau(source.modele, source.definition, undefined).modele;
  const axes = { x: v3(0,-1,0), y: v3(1,0,0), z: v3(0,0,1) };
  const avant = boiteOccurrence(boite, source.occurrence);
  const convertie = convertirBoiteEnCaisson(boite, source.occurrence, axes, c, matiere);
  if (!convertie.ok) throw Error(convertie.motif);
  expect(convertie.occurrence).toBe(source.occurrence);
  expect(convertie.definition).toBe(source.definition);
  expect(convertie.modele.racine.occurrences[source.occurrence]).toEqual(boite.racine.occurrences[source.occurrence]);
  const apres = boiteOccurrence(convertie.modele, source.occurrence)!;
  for (const axe of ["x", "y", "z"] as const) {
    expect(apres.min[axe]).toBeCloseTo(avant!.min[axe]);
    expect(apres.max[axe]).toBeCloseTo(avant!.max[axe]);
  }
  const change = modifierCaissonNatif(convertie.modele, source.occurrence, { ...c, largeur: 0.6, profondeur: 1 }, matiere);
  if (!change.ok) throw Error(change.motif);
  expect(boiteOccurrence(change.modele, source.occurrence)).toEqual(apres);
  const agrandie = transformer(boite, [source.occurrence], [2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).modele;
  expect(convertirBoiteEnCaisson(agrandie, source.occurrence, axes, c, matiere)).toEqual({ ok: false, motif: "selection" });
});
