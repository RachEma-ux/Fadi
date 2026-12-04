/** Famille F08, lot 1 : débit des panneaux (liste, totaux par matière, chants par matière, CSV de découpe). */
import { describe, expect, it } from "vitest";
import { definirPanneau, echelle, grouperVide, modeleVide, modifierAnnotations, transformer, type Id, type Modele } from "./geometrie-libre.js";
import { type MetadonneesPanneau, definirMatierePanneau, poserPanneau } from "./panneaux-bois.js";
import { chantsParMatiere, csvDebitPanneaux, mmAuDixieme, etiquettesPanneaux, listeDebitPanneaux, panneauxDuModele, reperesPanneauxRenumerotes, totauxParMatiere, trierDebitPanneaux } from "./debit-panneaux.js";
import { v3 } from "./vecteur.js";

const R0 = { origine: v3(0, 0, 0), x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) };

/** Pose un panneau, puis lui donne chants et fil (valeurs de dessin saisies par le test). */
function poser(m: Modele, nom: string, L: number, l: number, e: number, materiau: Id, plus: Partial<MetadonneesPanneau> = {}, dans?: Id): Modele {
  const r = poserPanneau(m, R0, { longueur: L, largeur: l, epaisseur: e }, { nom, materiau, ...(dans ? { dans } : {}) });
  if (!r.ok) throw new Error(r.erreur);
  const p = r.modele.definitions[r.definition]!.panneau!;
  return definirPanneau(r.modele, r.definition, { ...p, ...plus }).modele;
}

/** Caisson de la maquette 1a : deux joues, dessous, dessus chanté sur trois côtés, fond HDF. */
function caisson(): Modele {
  let m = modifierAnnotations(modeleVide(), (a) => {
    a.materiaux["chene"] = { id: "chene", nom: "Chêne plaqué 19", couleur: "#c8a070", epaisseur: 0.019, source: "Fiche fabricant", format: { longueur: 2.8, largeur: 2.07 } };
    a.materiaux["hdf"] = { id: "hdf", nom: "HDF 3", couleur: "#806040", epaisseur: 0.003 };
  }).modele;
  const L1 = { L1: { epaisseur: 0.0008, matiere: "Chêne" } };
  m = poser(m, "Joue gauche", 0.6, 0.4, 0.019, "chene", { chants: L1 });
  m = poser(m, "Joue droite", 0.6, 0.4, 0.019, "chene", { chants: L1 });
  m = poser(m, "Dessous", 0.762, 0.4, 0.019, "chene", { chants: L1 });
  m = poser(m, "Dessus", 0.8, 0.4, 0.019, "chene", { chants: { L1: { epaisseur: 0.002, matiere: "Chêne massif" }, l1: { epaisseur: 0.0008, matiere: "Chêne" }, l2: { epaisseur: 0.0008, matiere: "Chêne" } } });
  m = poser(m, "Fond", 0.79804, 0.58796, 0.003, "hdf", { filVerrouille: false });
  return m;
}

describe("débit des panneaux : liste", () => {
  it("regroupe cotes, matière, chants et fil identiques quel que soit le nom ; cote de débit du lot 0", () => {
    const lignes = listeDebitPanneaux(caisson());
    expect(lignes.map((l) => [l.designation, l.nombre])).toEqual([
      ["Dessous", 1],
      ["Dessus", 1],
      ["Joue gauche", 2],
      ["Fond", 1],
    ]);
    const dessus = lignes.find((l) => l.designation === "Dessus")!;
    expect(dessus.debit.longueur).toBeCloseTo(0.7984, 9);
    expect(dessus.debit.largeur).toBeCloseTo(0.398, 9);
    const joues = lignes.find((l) => l.nombre === 2)!;
    expect(joues.occurrences).toHaveLength(2);
    expect(joues.debit.largeur).toBeCloseTo(0.3992, 9);
    expect(lignes.find((l) => l.designation === "Fond")!.filVerrouille).toBe(false);
  });

  it("un fil, un chant ou une matière différents séparent les lignes", () => {
    let m = caisson();
    m = poser(m, "Joue tournée", 0.6, 0.4, 0.019, "chene", { chants: { L1: { epaisseur: 0.0008, matiere: "Chêne" } }, fil: "largeur" });
    m = poser(m, "Joue sans chant", 0.6, 0.4, 0.019, "chene");
    m = poser(m, "Joue HDF", 0.6, 0.4, 0.019, "hdf", { chants: { L1: { epaisseur: 0.0008, matiere: "Chêne" } } });
    expect(listeDebitPanneaux(m)).toHaveLength(7);
  });

  it("épaisseur différente de la matière : signalée, rien n'est corrigé", () => {
    const m = poser(caisson(), "Tablette", 0.5, 0.3, 0.018, "chene");
    const l = listeDebitPanneaux(m).find((x) => x.designation === "Tablette")!;
    expect(l.epaisseurDiffere).toBe(true);
    expect(l.epaisseur).toBe(0.018);
    expect(listeDebitPanneaux(caisson()).every((x) => !x.epaisseurDiffere)).toBe(true);
  });

  it("matière héritée du groupe parent ; pièce mise à l'échelle signalée", () => {
    let m = modifierAnnotations(modeleVide(), (a) => {
      a.materiaux["mdf"] = { id: "mdf", nom: "MDF", couleur: "#aaaaaa" };
    }).modele;
    const g = grouperVide(m);
    m = g.modele;
    const r = poserPanneau(m, R0, { longueur: 1, largeur: 0.5, epaisseur: 0.02 }, { dans: g.occurrence, nom: "Plateau" });
    if (!r.ok) throw new Error(r.erreur);
    m = r.modele;
    const racine = Object.values(m.racine.occurrences)[0]!;
    m = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [racine.id]: { ...racine, materiau: "mdf" } } } };
    expect(panneauxDuModele(m)[0]!.materiau).toBe("mdf");
    const etire = transformer(m, [g.occurrence], echelle(v3(0, 0, 0), v3(2, 1, 1))).modele;
    expect(listeDebitPanneaux(etire)[0]!.miseAEchelle).toBe(true);
  });

  it("portée sélection : seulement sous les occurrences données", () => {
    const m = caisson();
    const premiere = Object.values(m.racine.occurrences)[0]!.id;
    expect(listeDebitPanneaux(m, { portee: "selection", selection: [premiere] }).reduce((s, l) => s + l.nombre, 0)).toBe(1);
  });
});

describe("débit des panneaux : affichage et totaux", () => {
  it("millimètres au dixième, « ≈ » quand la cote n'est pas un dixième exact", () => {
    expect(mmAuDixieme(0.3992)).toEqual({ texte: "399,2", approx: false });
    expect(mmAuDixieme(0.79804)).toEqual({ texte: "798,0", approx: true });
    expect(mmAuDixieme(0.019, ".").texte).toBe("19.0");
  });

  it("totaux par matière : surface des cotes de débit, format et source saisis, sinon non évalués", () => {
    const m = caisson();
    const t = totauxParMatiere(m, listeDebitPanneaux(m));
    const chene = t.find((x) => x.materiau === "chene")!;
    expect(chene.pieces).toBe(4);
    expect(chene.surface).toBeCloseTo(2 * 0.6 * 0.3992 + 0.762 * 0.3992 + 0.7984 * 0.398, 9);
    expect(chene.format).toEqual({ longueur: 2.8, largeur: 2.07 });
    expect(chene.source).toBe("Fiche fabricant");
    const hdf = t.find((x) => x.materiau === "hdf")!;
    expect(hdf.format).toBeNull();
    expect(hdf.source).toBeNull();
    expect(hdf.epaisseur).toBe(0.003);
  });

  it("chants par matière : L1, L2 le long de la longueur ; l1, l2 le long de la largeur ; fois le nombre", () => {
    const c = chantsParMatiere(listeDebitPanneaux(caisson()));
    expect(c).toHaveLength(2);
    expect(c[0]).toMatchObject({ matiere: "Chêne massif", epaisseur: 0.002 });
    expect(c[0]!.longueur).toBeCloseTo(0.8, 9);
    expect(c[1]!.matiere).toBe("Chêne");
    expect(c[1]!.longueur).toBeCloseTo(2 * 0.6 + 0.762 + 2 * 0.4, 9);
  });

  it("tri par colonne et renumérotation dans l'ordre affiché ; étiquettes une par pièce", () => {
    const m = caisson();
    const lignes = trierDebitPanneaux(m, listeDebitPanneaux(m), "nombre", -1);
    expect(lignes[0]!.nombre).toBe(2);
    const r = reperesPanneauxRenumerotes(lignes, "P", 1);
    expect(r.filter((x) => x.repere === "P1")).toHaveLength(2);
    expect(r).toHaveLength(5);
    expect(etiquettesPanneaux(m, lignes)).toHaveLength(5);
  });
});

describe("débit des panneaux : revue de #673", () => {
  /** Plateau 1000 × 500 dans un groupe ; le groupe est ensuite étiré ×2 le long de la longueur. */
  function etire(): Modele {
    let m = modifierAnnotations(modeleVide(), (a) => {
      a.materiaux["mdf"] = { id: "mdf", nom: "MDF", couleur: "#aaaaaa" };
    }).modele;
    const g = grouperVide(m);
    m = poser(g.modele, "Plateau", 1, 0.5, 0.02, "mdf", { chants: { L1: { epaisseur: 0.001 } } }, g.occurrence);
    m = poser(m, "Tablette", 0.6, 0.3, 0.02, "mdf");
    return transformer(m, [g.occurrence], echelle(v3(0, 0, 0), v3(2, 1, 1))).modele;
  }

  it("pièce mise à l'échelle : surface non évaluée, chants et CSV sans elle", () => {
    const m = etire();
    const lignes = listeDebitPanneaux(m);
    expect(lignes.find((l) => l.designation === "Plateau")!.miseAEchelle).toBe(true);
    expect(totauxParMatiere(m, lignes)[0]).toMatchObject({ pieces: 2, surface: null });
    expect(chantsParMatiere(lignes)).toEqual([]);
    const csv = csvDebitPanneaux(m, lignes);
    expect(csv).not.toContain("Plateau");
    expect(csv).toContain(";Tablette;MDF;20.0;600.0;300.0;1;");
  });

  it("occurrence partagée par deux lignes (instances de matières différentes) : le premier repère est gardé", () => {
    let m = modifierAnnotations(modeleVide(), (a) => {
      a.materiaux["a"] = { id: "a", nom: "A", couleur: "#000000" };
      a.materiaux["b"] = { id: "b", nom: "B", couleur: "#ffffff" };
    }).modele;
    const g = grouperVide(m);
    const r = poserPanneau(g.modele, R0, { longueur: 0.5, largeur: 0.3, epaisseur: 0.018 }, { dans: g.occurrence, nom: "Côté" });
    if (!r.ok) throw new Error(r.erreur);
    m = r.modele;
    const o1 = m.racine.occurrences[g.occurrence]!;
    m = { ...m, racine: { ...m.racine, occurrences: { [o1.id]: { ...o1, materiau: "a" }, x2: { ...o1, id: "x2", materiau: "b" } } } };
    const lignes = listeDebitPanneaux(m);
    expect(lignes).toHaveLength(2);
    expect(lignes[0]!.occurrences).toEqual(lignes[1]!.occurrences);
    expect(reperesPanneauxRenumerotes(lignes, "P", 1)).toEqual([{ occurrence: r.occurrence, repere: "P1" }]);
  });
});

describe("débit des panneaux : CSV de découpe", () => {
  it("gabarit générique : BOM, « ; », point décimal, millimètres au dixième, chant par côté", () => {
    const m = caisson();
    const csv = csvDebitPanneaux(m, listeDebitPanneaux(m));
    expect(csv.startsWith("﻿")).toBe(true);
    const l = csv.slice(1).trim().split("\r\n");
    expect(l[0]).toBe("Repère;Désignation;Matière;Épaisseur (mm);Longueur de débit (mm);Largeur de débit (mm);Quantité;Fil;Chant L1;Chant L2;Chant l1;Chant l2");
    expect(l).toContain(";Dessus;Chêne plaqué 19;19.0;798.4;398.0;1;longueur;Chêne massif 2.0;;Chêne 0.8;Chêne 0.8");
    expect(l).toContain(";Fond;HDF 3;3.0;798.0;588.0;1;libre;;;;");
    expect(csvDebitPanneaux(m, [{ ...listeDebitPanneaux(m)[0]!, designation: 'Joue "A"; gauche' }])).toContain('"Joue ""A""; gauche"');
  });
});

describe("matière : format brut", () => {
  it("saisi, puis effacé ; un format nul est refusé", () => {
    let m = modifierAnnotations(modeleVide(), (a) => {
      a.materiaux["m"] = { id: "m", nom: "M", couleur: "#000000", epaisseur: 0.019 };
    }).modele;
    const r = definirMatierePanneau(m, "m", { format: { longueur: 2.8, largeur: 2.07 } });
    if (!r.ok) throw new Error(r.erreur);
    m = r.modele;
    expect(m.annotations!.materiaux["m"]).toMatchObject({ epaisseur: 0.019, format: { longueur: 2.8, largeur: 2.07 } });
    expect(definirMatierePanneau(m, "m", { format: { longueur: 0, largeur: 1 } })).toEqual({ ok: false, erreur: "cotes" });
    const e = definirMatierePanneau(m, "m", { format: null });
    expect(e.ok && e.modele.annotations!.materiaux["m"]!.format).toBeUndefined();
  });
});
