/**
 * Cas 4, lot C1, étape 8 : élévations développées cotées (D5-F6-032). Déroulé d'un L, côté intérieur, objets jusqu'à la
 * profondeur saisie (0,05 m par défaut), numéros de la numérotation en série, objet sans numéro signalé, hauteurs depuis
 * le sol fini, composition sur une feuille.
 */
import { describe, expect, it } from "vitest";
import type { ElevationVue } from "./annotations.js";
import { PROFONDEUR_ELEVATION_DEFAUT, chaine, compteObjets, coteInterieur, estElevationVue, numeroObjet, projeterElevation, texteMillimetres, verifierElevation } from "./elevations.js";
import { ajouterFenetre, composerFeuille, creerFeuille, estFeuille } from "./feuilles.js";
import { type Modele, ajouterRectangle, boiteOccurrence, grouper, modeleVide, pousserTirer, renommerOccurrences } from "./geometrie-libre.js";
import { mursDuModele, poserMurs } from "./murs.js";
import { ajouterNiveau, modifierSolFini, rattacherAuNiveau } from "./niveaux.js";
import { activerVariante, creerVariante, suivreVariante } from "./variantes.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const P = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" as const };

/** Boîte groupée de coin (x, y, z), cotes (lx, ly, h), nommée (ou non). */
function boite(m: Modele, x: number, y: number, z: number, lx: number, ly: number, h: number, nom?: string): { modele: Modele; occurrence: string } {
  const avantF = new Set(Object.keys(m.racine.faces));
  const r = ajouterRectangle(m, v3(x, y, z), v3(lx, 0, 0), v3(0, ly, 0)).modele;
  const face = Object.keys(r.racine.faces).find((f) => !avantF.has(f))!;
  let p = pousserTirer(r, face, h).modele;
  const entites = [...Object.keys(p.racine.faces).filter((f) => !avantF.has(f)), ...Object.keys(p.racine.aretes).filter((a) => !(a in m.racine.aretes))];
  let g = grouper(p, entites);
  const b = boiteOccurrence(g.modele, g.occurrence)!;
  if (b.max.z < z + h / 2) {
    p = pousserTirer(r, face, -h).modele;
    g = grouper(p, [...Object.keys(p.racine.faces).filter((f) => !avantF.has(f)), ...Object.keys(p.racine.aretes).filter((a) => !(a in m.racine.aretes))]);
  }
  const modele = nom ? renommerOccurrences(g.modele, { [g.occurrence]: nom }).modele : g.modele;
  return { modele, occurrence: g.occurrence };
}

/** L intérieur : mur A de (4, 0) à (0, 0), puis mur B de (0, 0) à (0, 3) ; épaisseur 0,20 à l'axe. */
function cuisine(): { m: Modele; a: string; b: string } {
  let m = ok(poserMurs(modeleVide(), [[v3(4, 0, 0), v3(0, 0, 0)]], P)).modele;
  m = ok(poserMurs(m, [[v3(0, 0, 0), v3(0, 3, 0)]], P)).modele;
  const [a, b] = mursDuModele(m).sort((x, y) => x.id.localeCompare(y.id, "fr", { numeric: true }));
  return { m, a: a!.id, b: b!.id };
}

describe("élévations développées : murs et déroulé (D5-F6-032)", () => {
  it("L raccordé : côté intérieur trouvé, pans déroulés depuis l'angle 0, pli à l'angle intérieur", () => {
    const { m, a, b } = cuisine();
    expect(coteInterieur(m, [a, b])).toBe("droite");
    const e: ElevationVue = { nom: "E1", murs: [a, b], cote: "droite", profondeur: PROFONDEUR_ELEVATION_DEFAUT };
    expect(verifierElevation(m, e)).toBeNull();
    const p = projeterElevation(m, e)!;
    expect(p.pans).toHaveLength(2);
    expect(p.pans[0]!.x1).toBeCloseTo(3.9, 9);
    expect(p.longueur).toBeCloseTo(3.9 + 2.9, 9);
    expect(p.plis).toHaveLength(1);
    expect(p.plis[0]).toBeCloseTo(3.9, 9);
    expect(p.reference.genre).toBe("pied");
    expect(p.pans[0]!.haut).toBeCloseTo(2.5, 9);
    // Côté extérieur : le déroulé se lit dans l'autre sens, nus extérieurs (4,1 + 3,1).
    const ext = projeterElevation(m, { ...e, cote: "gauche" })!;
    expect(ext.longueur).toBeCloseTo(3.1 + 4.1, 9);
    expect(ext.murs.map((w) => w.mur)).toEqual([b, a]);
  });

  it("murs tracés en sens opposés, référence intérieure : le nu vu est le bon (Codex, #575)", () => {
    const Q = { ...P, reference: "interieur" as const };
    let m = ok(poserMurs(modeleVide(), [[v3(4, 0, 0), v3(0, 0, 0)]], Q)).modele;
    m = ok(poserMurs(m, [[v3(0, 3, 0), v3(0, 0, 0)]], Q)).modele;
    const [a, b] = mursDuModele(m).sort((x, y) => x.id.localeCompare(y.id, "fr", { numeric: true }));
    const cote = coteInterieur(m, [a!.id, b!.id]);
    const p = projeterElevation(m, { nom: "E1", murs: [a!.id, b!.id], cote: cote === "gauche" ? "droite" : "gauche", profondeur: 0.05 })!;
    const q = projeterElevation(m, { nom: "E1", murs: [a!.id, b!.id], cote, profondeur: 0.05 })!;
    // Murs posés à droite de leur tracé : A occupe y ∈ [0 ; 0,2], B occupe x ∈ [−0,2 ; 0]. Nus intérieurs y = 0,2 et
    // x = 0 (4 + 2,8 m) ; nus extérieurs y = 0 et x = −0,2 (4,2 + 3 m). Avant correctif : 6,6 m (mauvais nu de B).
    expect(q.longueur).toBeCloseTo(6.8, 9);
    expect(p.longueur).toBeCloseTo(7.2, 9);
  });

  it("murs refusés : absents, non raccordés, plus de trois, profondeur hors bornes, nom vide", () => {
    const { m, a, b } = cuisine();
    let m2 = ok(poserMurs(m, [[v3(10, 10, 0), v3(12, 10, 0)]], P)).modele;
    const c = mursDuModele(m2).find((w) => w.id !== a && w.id !== b)!.id;
    const base: ElevationVue = { nom: "E1", murs: [a, b], cote: "droite", profondeur: 0.05 };
    expect(verifierElevation(m2, { ...base, murs: [a, c] })).toBe("raccord");
    expect(verifierElevation(m2, { ...base, murs: [a, "w999"] })).toBe("absent");
    expect(verifierElevation(m2, { ...base, murs: [] })).toBe("murs");
    expect(verifierElevation(m2, { ...base, profondeur: -1 })).toBe("profondeur");
    expect(verifierElevation(m2, { ...base, nom: " " })).toBe("nom");
    m2 = ok(poserMurs(m2, [[v3(0, 3, 0), v3(4, 3, 0)]], P)).modele;
    const d = mursDuModele(m2).find((w) => w.axe[0]!.y === 3 && w.axe[1]!.y === 3)!.id;
    // U : trois murs raccordés.
    expect(verifierElevation(m2, { ...base, murs: [a, b, d] })).toBeNull();
    expect(verifierElevation(m2, { ...base, murs: [a, b, d, c] })).toBe("murs");
    expect(estElevationVue(base)).toBe(true);
    expect(estElevationVue({ ...base, autre: 1 })).toBe(false);
  });
});

describe("élévations développées : objets, numéros, hauteurs", () => {
  it("objets contre le nu montrés avec leur numéro ; sans numéro signalé ; au-delà de la profondeur : absents", () => {
    let { m, a, b } = cuisine();
    m = boite(m, 1, 0.1, 0.1, 0.6, 0.6, 0.8, "C.01 Bas évier").modele;
    m = boite(m, 0.1, 1, 0.1, 0.6, 0.5, 0.8).modele;
    m = boite(m, 2.5, 0.6, 0.1, 0.4, 0.4, 0.8, "C.09 Îlot").modele;
    const e: ElevationVue = { nom: "E1", murs: [a, b], cote: "droite", profondeur: PROFONDEUR_ELEVATION_DEFAUT };
    const p = projeterElevation(m, e)!;
    expect(p.objets).toHaveLength(2);
    const [c1, sans] = p.objets;
    expect(c1!.numero).toBe("C.01");
    expect(c1!.x0).toBeCloseTo(2.4, 6);
    expect(c1!.x1).toBeCloseTo(3.0, 6);
    expect(c1!.bas).toBeCloseTo(0.1, 6);
    expect(c1!.haut).toBeCloseTo(0.9, 6);
    expect(sans!.numero).toBeNull();
    expect(sans!.x0).toBeCloseTo(3.9 + 0.9, 6);
    expect(sans!.x1).toBeCloseTo(3.9 + 1.4, 6);
    expect(compteObjets(p)).toEqual({ numerotes: 1, sansNumero: 1 });
    // Profondeur saisie plus grande : l'îlot (dos à 0,50 m du nu) apparaît.
    expect(projeterElevation(m, { ...e, profondeur: 1 })!.objets.map((o) => o.numero)).toContain("C.09");
  });

  it("hauteurs depuis le sol fini du niveau du premier mur, sinon depuis le niveau brut", () => {
    let { m, a, b } = cuisine();
    const n = ajouterNiveau(m, { nom: "Rez", altitude: 0, hauteur: 2.8 });
    if (!("modele" in n)) throw new Error("niveau");
    m = n.modele;
    const nid = Object.keys(m.annotations!.niveaux!)[0]!;
    const r = rattacherAuNiveau(m, [m.annotations!.murs![a]!.occurrence], nid);
    if (!("modele" in r)) throw new Error("rattacher");
    m = r.modele;
    const e: ElevationVue = { nom: "E1", murs: [a, b], cote: "droite", profondeur: 0.05 };
    expect(projeterElevation(m, e)!.reference).toEqual({ genre: "brut", niveau: "Rez", z: 0 });
    const f = modifierSolFini(m, nid, 0.08);
    if (!("modele" in f)) throw new Error("sol fini");
    const p = projeterElevation(f.modele, e)!;
    expect(p.reference.genre).toBe("fini");
    expect(p.reference.z).toBeCloseTo(0.08, 9);
    expect(p.pans[0]!.bas).toBeCloseTo(-0.08, 9);
  });

  it("numéro : premier mot du nom finissant par un chiffre", () => {
    expect(numeroObjet("C.01 Bas évier")).toBe("C.01");
    expect(numeroObjet("12")).toBe("12");
    expect(numeroObjet("Caisson")).toBeNull();
    expect(numeroObjet(undefined)).toBeNull();
    expect(texteMillimetres(4.38)).toBe("4 380");
    expect(chaine([0, 0.6, 0.6002, 0.3])).toEqual([0, 0.3, 0.6]);
  });
});

describe("élévations développées : sur une feuille", () => {
  it("fenêtre d'élévation : relue par le contrôle de la feuille, composée (nus, plis, numéros, cotes au mm)", () => {
    let { m, a, b } = cuisine();
    m = boite(m, 1, 0.1, 0.1, 0.6, 0.6, 0.8, "C.01 Bas").modele;
    const k = ok(creerFeuille(m, { numero: "2", nom: "Cuisine" }));
    const e: ElevationVue = { nom: "E1", murs: [a, b], cote: "droite", profondeur: 0.05 };
    const r = ok(ajouterFenetre(k.modele, k.id, { scene: null, echelle: 20, coupe: "aucune", x: 40, y: 30, elevation: e }));
    const f = r.modele.annotations!.feuilles![k.id]!;
    expect(estFeuille(k.id, JSON.parse(JSON.stringify(f)))).toBe(true);
    const c = composerFeuille(r.modele, f, { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Dessus" });
    const textes = c.primitives.filter((x) => x.genre === "texte").map((x) => (x as { texte: string }).texte);
    expect(textes).toContain("C.01");
    expect(textes).toContain("1 — E1");
    expect(textes).toContain("6 800");
    expect(textes).toContain("3 900");
    expect(textes).toContain("2 900");
    expect(c.primitives.some((x) => x.genre === "trait" && x.tirets?.length === 4)).toBe(true);
    // Mur effacé : la fenêtre reste, signalée.
    const sansMur = { ...r.modele, annotations: { ...r.modele.annotations!, murs: {} } } as Modele;
    const c2 = composerFeuille(sansMur, f, { projet: "", phase: "", titre: "", date: "", numero: "", indice: "", echelles: "", vueDessus: "" });
    expect(c2.fenetres[0]!.vide).toBe(true);
    // Élévation invalide refusée à la pose.
    expect(ajouterFenetre(k.modele, k.id, { scene: null, echelle: 20, coupe: "aucune", x: 40, y: 30, elevation: { ...e, murs: [a, "w999"] } })).toEqual({ ok: false, erreur: "elevation" });
  });

  it("mur en L tracé d'un seul tenant : une cote par pan (3 900, 2 900) et la cote totale", () => {
    const m = ok(poserMurs(modeleVide(), [[v3(4, 0, 0), v3(0, 0, 0), v3(0, 3, 0)]], P)).modele;
    const [w] = mursDuModele(m);
    const e: ElevationVue = { nom: "E1", murs: [w!.id], cote: coteInterieur(m, [w!.id])!, profondeur: 0.05 };
    const k = ok(creerFeuille(m, { numero: "1", nom: "" }));
    const r = ok(ajouterFenetre(k.modele, k.id, { scene: null, echelle: 20, coupe: "aucune", x: 40, y: 30, elevation: e }));
    const c = composerFeuille(r.modele, r.modele.annotations!.feuilles![k.id]!, { projet: "", phase: "", titre: "", date: "", numero: "", indice: "", echelles: "", vueDessus: "" });
    const textes = c.primitives.filter((x) => x.genre === "texte").map((x) => (x as { texte: string }).texte);
    expect(textes).toContain("3 900");
    expect(textes).toContain("2 900");
    expect(textes).toContain("6 800");
  });
});

it("les objets d'une autre variante ne sont pas dans l'élévation", () => {
  const { m, a, b } = cuisine();
  const e: ElevationVue = { nom: "E1", murs: [a, b], cote: "droite", profondeur: 1 };
  const v = ok(creerVariante(m, "A"));
  const enA = suivreVariante(v.modele, boite(v.modele, 1, 0.1, 0, 0.6, 0.5, 0.9, "C.01").modele);
  expect(projeterElevation(enA, e)!.objets).toHaveLength(1);
  expect(projeterElevation(ok(activerVariante(enA, null)).modele, e)!.objets).toHaveLength(0);
});
