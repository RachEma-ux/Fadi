/** Famille F08, lot 0 : panneau (pose, déclaration d'une boîte, Info entité, cote de débit, repères dessinés). */
import { describe, expect, it } from "vitest";
import { boiteOccurrence, definirPanneau, modeleVide, modifierAnnotations, type Modele, ajouterSegment, panneauRedimensionnable, peindreFaces, pousserTirer } from "./geometrie-libre.js";
import {
  analyserBoite,
  coteDebit,
  declarerEnPanneau,
  definirMatierePanneau,
  formuleDebit,
  matricePanneau,
  modifierPanneau,
  panneauDeOccurrence,
  poserPanneau,
  reperesPanneau,
} from "./panneaux-bois.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const R0 = { origine: v3(0, 0, 0), x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) };
const poser = (m: Modele = modeleVide()) => ok(poserPanneau(m, R0, { longueur: 0.8, largeur: 0.4, epaisseur: 0.019 }));

/** Boîte ordinaire (groupe sans panneau) : un panneau posé puis « dé-déclaré ». */
function boiteSimple(): { m: Modele; occ: string; def: string } {
  const r = poser();
  return { m: definirPanneau(r.modele, r.definition, undefined).modele, occ: r.occurrence, def: r.definition };
}

describe("panneau : pose", () => {
  it("boîte longueur × largeur × épaisseur dans son groupe, fil le long de la longueur et verrouillé, sans chant", () => {
    const r = poser();
    const p = panneauDeOccurrence(r.modele, r.occurrence)!;
    expect(p.definition).toBe(r.definition);
    expect(p.panneau).toMatchObject({ longueur: 0.8, largeur: 0.4, epaisseur: 0.019, fil: "longueur", filVerrouille: true, chants: {} });
    const b = boiteOccurrence(r.modele, r.occurrence)!;
    expect(b.max.x - b.min.x).toBeCloseTo(0.8, 9);
    expect(b.max.y - b.min.y).toBeCloseTo(0.4, 9);
    expect(b.max.z - b.min.z).toBeCloseTo(0.019, 9);
    expect(analyserBoite(r.modele.definitions[r.definition]!.contenu)).not.toBeNull();
  });

  it("épaisseur du côté demandé, jamais de symétrie ; retrait : les quatre chants reculent", () => {
    const bas = ok(poserPanneau(modeleVide(), { ...R0, z: v3(0, 0, -1) }, { longueur: 1, largeur: 0.5, epaisseur: 0.02 }));
    const b = boiteOccurrence(bas.modele, bas.occurrence)!;
    expect(b.min.z).toBeCloseTo(-0.02, 9);
    expect(b.max.z).toBeCloseTo(0, 9);
    const M = matricePanneau({ ...R0, z: v3(0, 0, -1) }, 0.02);
    const det = M[0]! * (M[5]! * M[10]! - M[6]! * M[9]!) - M[1]! * (M[4]! * M[10]! - M[6]! * M[8]!) + M[2]! * (M[4]! * M[9]! - M[5]! * M[8]!);
    expect(det).toBeCloseTo(1, 9);
    const r = ok(poserPanneau(modeleVide(), R0, { longueur: 1, largeur: 0.5, epaisseur: 0.02, retrait: 0.01 }));
    const c = boiteOccurrence(r.modele, r.occurrence)!;
    expect(c.min.x).toBeCloseTo(0.01, 9);
    expect(c.max.x).toBeCloseTo(0.99, 9);
    expect(panneauDeOccurrence(r.modele, r.occurrence)!.panneau.longueur).toBeCloseTo(0.98, 9);
  });

  it("refuse des cotes nulles, négatives, ou un retrait qui mange le panneau", () => {
    expect(poserPanneau(modeleVide(), R0, { longueur: 0, largeur: 0.4, epaisseur: 0.019 })).toEqual({ ok: false, erreur: "cotes" });
    expect(poserPanneau(modeleVide(), R0, { longueur: 0.8, largeur: 0.4, epaisseur: -1 })).toEqual({ ok: false, erreur: "cotes" });
    expect(poserPanneau(modeleVide(), R0, { longueur: 0.8, largeur: 0.4, epaisseur: 0.019, retrait: 0.2 })).toEqual({ ok: false, erreur: "cotes" });
  });
});

describe("panneau : déclarer une boîte", () => {
  it("la plus petite cote devient l'épaisseur, la plus grande la longueur ; la géométrie ne bouge pas", () => {
    const { m, occ, def } = boiteSimple();
    const avant = boiteOccurrence(m, occ)!;
    const r = ok(declarerEnPanneau(m, [occ]));
    expect(r.definition).toBe(def);
    const p = panneauDeOccurrence(r.modele, occ)!.panneau;
    expect(p.longueur).toBeCloseTo(0.8, 9);
    expect(p.largeur).toBeCloseTo(0.4, 9);
    expect(p.epaisseur).toBeCloseTo(0.019, 9);
    expect(p.fil).toBe("longueur");
    expect(p.filVerrouille).toBe(true);
    expect(boiteOccurrence(r.modele, occ)).toEqual(avant);
  });

  it("refus nommés : sélection, déjà panneau, rien de sélectionné", () => {
    const r = poser();
    expect(declarerEnPanneau(r.modele, [])).toEqual({ ok: false, erreur: "selection" });
    expect(declarerEnPanneau(r.modele, [r.occurrence, r.occurrence])).toEqual({ ok: false, erreur: "selection" });
    expect(declarerEnPanneau(r.modele, ["inconnu"])).toEqual({ ok: false, erreur: "selection" });
    expect(declarerEnPanneau(r.modele, [r.occurrence])).toEqual({ ok: false, erreur: "deja" });
  });
});

describe("panneau : Info entité", () => {
  it("cotes modifiables : la boîte suit ; refus d'une cote non positive", () => {
    const r = poser();
    const m = ok(modifierPanneau(r.modele, r.definition, { genre: "cotes", longueur: 1.2 })).modele;
    const b = boiteOccurrence(m, r.occurrence)!;
    expect(b.max.x - b.min.x).toBeCloseTo(1.2, 9);
    expect(panneauDeOccurrence(m, r.occurrence)!.panneau.longueur).toBe(1.2);
    expect(modifierPanneau(m, r.definition, { genre: "cotes", epaisseur: 0 })).toEqual({ ok: false, erreur: "cotes" });
    expect(modifierPanneau(m, "inconnu", { genre: "tourner-fil" })).toEqual({ ok: false, erreur: "absent" });
  });

  it("refuse d’écraser une face poussée ou de la géométrie ajoutée", () => {
    const r = poser();
    const haut = Object.values(r.modele.definitions[r.definition]!.contenu.faces).find((f) => f.normale.z > 0)!.id;
    const pousse = pousserTirer(r.modele, haut, 0.1, { dans: r.occurrence }).modele;
    expect(boiteOccurrence(pousse, r.occurrence)!.max.z).toBeCloseTo(0.119);
    expect(pousse.definitions[r.definition]!.panneau!.epaisseur).toBe(0.019);
    const ajout = ajouterSegment(r.modele, v3(2, 0, 0), v3(3, 0, 0), { dans: r.occurrence }).modele;
    for (const m of [pousse, ajout]) {
      expect(panneauRedimensionnable(m, r.definition)).toBe(false);
      expect(modifierPanneau(m, r.definition, { genre: "cotes", longueur: 1.2 })).toEqual({ ok: false, erreur: "geometrie-modifiee" });
    }
  });

  it("redimensionne une boîte intacte sans remplacer ses entités ni ses matériaux", () => {
    const r = poser();
    const d = r.modele.definitions[r.definition]!;
    const f = Object.keys(d.contenu.faces)[0]!;
    const peint = peindreFaces(r.modele, [f], "bois", { dans: r.occurrence }).modele;
    const avant = peint.definitions[r.definition]!.contenu;
    expect(panneauRedimensionnable(peint, r.definition)).toBe(true);
    const m = ok(modifierPanneau(peint, r.definition, { genre: "cotes", longueur: 1.2 })).modele;
    const apres = m.definitions[r.definition]!.contenu;
    expect(apres.faces).toEqual(avant.faces);
    expect(apres.faces[f]!.materiauRecto).toBe("bois");
    expect(apres.aretes).toEqual(avant.aretes);
    expect(Object.keys(apres.sommets)).toEqual(Object.keys(avant.sommets));
  });

  it("fil : tourner de 90° et verrouiller", () => {
    const r = poser();
    const a = ok(modifierPanneau(r.modele, r.definition, { genre: "tourner-fil" })).modele;
    expect(a.definitions[r.definition]!.panneau!.fil).toBe("largeur");
    const b = ok(modifierPanneau(a, r.definition, { genre: "verrouiller-fil", verrouille: false })).modele;
    expect(b.definitions[r.definition]!.panneau!.filVerrouille).toBe(false);
  });

  it("chants : la cote de débit retire les chants, formule affichée en mm ; un chant trop épais est refusé", () => {
    const r = poser();
    let m = ok(modifierPanneau(r.modele, r.definition, { genre: "chant", cote: "l1", chant: { epaisseur: 0.0008, matiere: " ABS chêne " } })).modele;
    m = ok(modifierPanneau(m, r.definition, { genre: "chant", cote: "l2", chant: { epaisseur: 0.0008 } })).modele;
    m = ok(modifierPanneau(m, r.definition, { genre: "chant", cote: "L1", chant: { epaisseur: 0.002 } })).modele;
    const p = m.definitions[r.definition]!.panneau!;
    expect(p.chants.l1).toEqual({ epaisseur: 0.0008, matiere: "ABS chêne" });
    const d = coteDebit(p);
    expect(d.longueur).toBeCloseTo(0.7984, 9);
    expect(d.largeur).toBeCloseTo(0.398, 9);
    expect(formuleDebit(p, ",")).toEqual({ longueur: "800,0 − 0,8 − 0,8 = 798,4", largeur: "400,0 − 2,0 − 0,0 = 398,0" });
    expect(modifierPanneau(m, r.definition, { genre: "chant", cote: "L2", chant: { epaisseur: 0.5 } })).toEqual({ ok: false, erreur: "chant" });
    expect(modifierPanneau(m, r.definition, { genre: "chant", cote: "L2", chant: { epaisseur: 0 } })).toEqual({ ok: false, erreur: "chant" });
    const sans = ok(modifierPanneau(m, r.definition, { genre: "chant", cote: "L1", chant: null })).modele;
    expect(sans.definitions[r.definition]!.panneau!.chants.L1).toBeUndefined();
  });

  it("matière : épaisseur et source saisies, effacées par null ; aucune valeur fournie par Fadi", () => {
    const base = modifierAnnotations(modeleVide(), (a) => {
      a.materiaux["mat1"] = { id: "mat1", nom: "Panneau mélaminé", couleur: "#dddddd" };
    }).modele;
    expect(base.annotations!.materiaux["mat1"]!.epaisseur).toBeUndefined();
    const a = ok(definirMatierePanneau(base, "mat1", { epaisseur: 0.019, source: " Fiche fabricant " })).modele;
    expect(a.annotations!.materiaux["mat1"]).toMatchObject({ epaisseur: 0.019, source: "Fiche fabricant" });
    const b = ok(definirMatierePanneau(a, "mat1", { epaisseur: null })).modele;
    expect(b.annotations!.materiaux["mat1"]!.epaisseur).toBeUndefined();
    expect(b.annotations!.materiaux["mat1"]!.source).toBe("Fiche fabricant");
    expect(definirMatierePanneau(base, "mat1", { epaisseur: -1 })).toEqual({ ok: false, erreur: "cotes" });
    expect(definirMatierePanneau(base, "inconnu", { epaisseur: 0.01 })).toEqual({ ok: false, erreur: "absent" });
  });
});

describe("panneau : repères dessinés", () => {
  it("fil au milieu de la face du dessus, faces des chants posés seulement", () => {
    const r = poser();
    const m = ok(modifierPanneau(r.modele, r.definition, { genre: "chant", cote: "L2", chant: { epaisseur: 0.001 } })).modele;
    const rep = reperesPanneau(m, r.occurrence)!;
    expect(rep.fil[0].z).toBeCloseTo(0.019, 9);
    expect(rep.fil[0].y).toBeCloseTo(0.2, 9);
    expect(rep.fil[1].x - rep.fil[0].x).toBeCloseTo(0.64, 9);
    expect(rep.chants.map((c) => c.cote)).toEqual(["L2"]);
    expect(rep.chants[0]!.face.every((p) => Math.abs(p.y - 0.4) < 1e-9)).toBe(true);
    expect(reperesPanneau(boiteSimple().m, boiteSimple().occ)).toBeNull();
  });
});
