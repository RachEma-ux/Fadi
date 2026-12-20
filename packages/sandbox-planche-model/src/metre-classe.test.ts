import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, empreintePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { ajouterRectangle, copier, echelle, grouper, modeleVide, modifierAnnotations, peindreFaces, peindreFacesCote, pousserTirer, transformer, type Modele } from "./geometrie-libre.js";
import { affecterMetreClasse, calculerMetreClasse, classementMetre, confirmerReglesMetre, ecrireClassementMetre, estClassementMetre, preparerReglesMetre, supprimerCategorieMetre, type ClassementMetre } from "./metre-classe.js";
import { v3 } from "./vecteur.js";
import { geometrieVisible } from "./inference.js";

function temoin(): ClassementMetre {
  return {
    version: 1,
    categories: [{ id: "cat-1", lot: "Structure", codeOuvrage: "STR-1", libelle: "Cloisons", unite: "m²", couleur: "#123456" }],
    regles: [{ id: "regle-1", categorieId: "cat-1", critere: "nom-contient", valeur: "Cloison", active: true }],
    affectations: [{ chemin: ["i42", "i11"], categorieId: "cat-1" }],
  };
}

describe("données natives du métré classé", () => {
  it("n'initialise ni catalogue ni état caché dans une Planche historique", () => {
    const ancien = modeleVide();
    const d = classementMetre(ancien);
    expect(d).toEqual({ version: 1, categories: [], regles: [], affectations: [] });
    expect(ecrireClassementMetre(ancien, d)).toBe(ancien);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(ancien)))).toEqual(ancien);
    expect(ancien.annotations?.classementMetre).toBeUndefined();
  });

  it("conserve le sous-bloc et le chemin exact après édition et réouverture", () => {
    const ancien = modeleVide();
    const classe = ecrireClassementMetre(ancien, temoin())!;
    const annote = modifierAnnotations(classe, () => {}).modele;
    const edite = ajouterRectangle(annote, v3(0, 0, 0), v3(2, 0, 0), v3(0, 1, 0)).modele;
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(edite)))!;
    expect(classementMetre(relu)).toEqual(temoin());
    expect(empreintePlanche(relu)).toBe(empreintePlanche(edite));
    expect(classementMetre(ancien).categories).toHaveLength(0);
  });

  it("rejoue le delta validé et son inverse sans changer les autres données", () => {
    const ancien = modeleVide();
    const classe = ecrireClassementMetre(ancien, temoin())!;
    const delta = JSON.parse(JSON.stringify(differencePlanche(ancien, classe)));
    expect(estDeltaPlanche(delta)).toBe(true);
    expect(empreintePlanche(appliquerDeltaPlanche(ancien, delta))).toBe(empreintePlanche(classe));
    const retour = differencePlanche(classe, ancien)!;
    expect(retour.annotations?.classementMetre).toBeNull();
    expect(estDeltaPlanche(retour)).toBe(true);
    expect(empreintePlanche(appliquerDeltaPlanche(classe, retour))).toBe(empreintePlanche(ancien));
  });

  it("refuse une version inconnue, quantité dictée et référence invalide à chaque frontière", () => {
    const ancienne = modeleVide();
    for (const valeur of [
      { ...temoin(), version: 2 },
      { ...temoin(), categories: [{ ...temoin().categories[0], quantite: 25 }] },
      { ...temoin(), regles: [{ ...temoin().regles[0], categorieId: "autre" }] },
      { ...temoin(), affectations: [{ chemin: [null], categorieId: "cat-1" }] },
      { ...temoin(), affectations: [...temoin().affectations, ...temoin().affectations] },
    ]) {
      expect(estClassementMetre(valeur)).toBe(false);
      expect(estDeltaPlanche({ annotations: { classementMetre: valeur } })).toBe(false);
      expect(ecrireClassementMetre(ancienne, valeur)).toBeNull();
      expect(lireModelePlanche({ ...ancienne, annotations: { ...ancienne.annotations, classementMetre: valeur } })).toBeNull();
    }
  });

  it("refuse deux mêmes codes dans le même lot après normalisation, sans globaliser les codes", () => {
    const d = temoin();
    const c = d.categories[0]!;
    expect(estClassementMetre({ ...d, categories: [c, { ...c, id: "autre", lot: " STRUCTURE ", codeOuvrage: "ｓｔｒ-１" }] })).toBe(false);
    expect(estClassementMetre({ ...d, categories: [c, { ...c, id: "autre", lot: "second" }] })).toBe(true);
  });
});

const tout = { portee: "tout" } as const;
function objets() {
  const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 3, 0)).modele;
  const f = grouper(r, Object.keys(r.racine.faces), { nom: "Cloison", genre: "composant" });
  const p = grouper(f.modele, [f.occurrence], { nom: "Ensemble", genre: "composant" });
  const m = copier(p.modele, [p.occurrence], v3(8, 0, 0)).modele;
  const b = Object.keys(m.racine.occurrences).find(id => id !== p.occurrence)!;
  return { m: transformer(m, [b], echelle(v3(8, 0, 0), v3(2, 2, 2))).modele, a: p.occurrence, b, f: f.occurrence };
}

describe("métré classé par chemin natif", () => {
  it("mesure deux occurrences d'une même définition aux dimensions monde propres, avec une sélection imbriquée exacte", () => {
    const { m, a, b, f } = objets();
    const e = ecrireClassementMetre(m, { ...temoin(), affectations: [[a, f], [b, f]].map(chemin => ({ chemin, categorieId: "cat-1" })) })!;
    const r = calculerMetreClasse(e, tout);
    if (!r.ok) throw Error(r.motif);
    expect(r.lots[0]?.lignes[0]?.objets.map(o => [o.chemin, o.quantite])).toEqual([[[a, f], 6], [[b, f], 24]]);
    expect(r.lots[0]?.sousTotaux[0]).toEqual({ unite: "m²", quantite: "30", evalues: 2, objets: 2 });
    expect(r.nonClasses.chemins).toEqual([[a], [b]]);
    expect(r.nonClasses.parUnite).toEqual([{ unite: "u", quantite: "2", evalues: 2, objets: 2 }]);
    const s = calculerMetreClasse(e, { portee: "selection", chemin: [b], ids: [f] });
    if (!s.ok) throw Error(s.motif);
    expect(s.lots[0]?.sousTotaux[0]?.quantite).toBe("24");
    expect(s.orphelins).toEqual([]);
  });

  it("distingue chevauchement, volume non solide et non classé ; ne cumule pas les unités", () => {
    const { m, a, b, f } = objets();
    const d = temoin();
    const e = ecrireClassementMetre(m, {
      ...d, categories: [...d.categories, { ...d.categories[0]!, id: "vol", codeOuvrage: "V", unite: "m³" }],
      affectations: [{ chemin: [a], categorieId: "cat-1" }, { chemin: [a, f], categorieId: "cat-1" }, { chemin: [b, f], categorieId: "vol" }],
    })!;
    const r = calculerMetreClasse(e, tout);
    if (!r.ok) throw Error(r.motif);
    expect(r.lots[0]?.lignes[0]?.objets.map(o => o.motif)).toEqual(["chevauchement", "chevauchement"]);
    expect(r.lots[0]?.lignes[1]?.objets[0]?.motif).toBe("non-solide");
    expect(r.lots[0]?.sousTotaux).toEqual([
      { unite: "m²", quantite: null, evalues: 0, objets: 2 }, { unite: "m³", quantite: null, evalues: 0, objets: 1 },
    ]);
    expect(r.nonClasses.chemins).toEqual([[b]]);
    const seul = calculerMetreClasse(e, { portee: "selection", chemin: [a], ids: [f] });
    if (!seul.ok) throw Error(seul.motif);
    expect(seul.lots[0]?.lignes[0]?.objets).toEqual([
      { chemin: [a, f], unite: "m²", quantite: null, motif: "chevauchement" },
    ]);
    const regle = affecterMetreClasse(e, [[a]], null)!;
    const resolu = calculerMetreClasse(regle, { portee: "selection", chemin: [a], ids: [f] });
    if (!resolu.ok) throw Error(resolu.motif);
    expect(resolu.lots[0]?.lignes[0]?.objets[0]?.quantite).toBe(6);

  });

  it("prévisualise sans écrire ; un conflit n'écrase pas une affectation et une version périmée est refusée", () => {
    const { m, a, b, f } = objets();
    const d = temoin();
    const e = ecrireClassementMetre(m, { ...d,
      categories: [...d.categories, { ...d.categories[0]!, id: "autre", codeOuvrage: "B" }],
      affectations: [{ chemin: [a, f], categorieId: "cat-1" }],
      regles: [...d.regles, { ...d.regles[0]!, id: "concurrente", categorieId: "autre" }],
    })!;
    const apercu = preparerReglesMetre(e, tout);
    if (!apercu.ok) throw Error(apercu.motif);
    expect(apercu.conflits).toEqual([{ chemin: [b, f], categories: ["cat-1", "autre"] }]);
    expect(apercu.propositions).toEqual([]);
    expect(confirmerReglesMetre(e, apercu)).toBe(e);
    expect(confirmerReglesMetre({ ...e }, apercu)).toBeNull();

    const fige = supprimerCategorieMetre(e, "autre", true)!;
    const p = preparerReglesMetre(fige, tout);
    const confirme = confirmerReglesMetre(fige, p)!;
    expect(classementMetre(fige).affectations).toHaveLength(1);
    expect(classementMetre(confirme).affectations).toHaveLength(2);
    expect(supprimerCategorieMetre(confirme, "cat-1", false)).toBeNull();
    expect(classementMetre(supprimerCategorieMetre(confirme, "cat-1", true)!).affectations).toEqual([]);
    expect(affecterMetreClasse(fige, [[a, f], ["absent"]], null)).toBeNull();
  });
});

it("reconnaît une matière native uniforme, pas une occurrence peinte de deux matières", () => {
  let m = modifierAnnotations(modeleVide(), a => {
    a.materiaux.a = { id: "a", nom: "A", couleur: "#ffffff" };
    a.materiaux.b = { id: "b", nom: "B", couleur: "#000000" };
  }).modele;
  m = ajouterRectangle(m, v3(0, 0, 0), v3(3, 0, 0), v3(0, 2, 0)).modele;
  const face = Object.keys(m.racine.faces)[0]!;
  const d = temoin();
  for (const mixte of [false, true]) {
    const recto = peindreFaces(m, [face], "a").modele;
    const p = mixte ? peindreFacesCote(recto, [face], "verso", "b").modele : recto;
    const o = grouper(p, [face], { nom: "A" });
    const source = ecrireClassementMetre(o.modele, { ...d, affectations: [], regles: [{ ...d.regles[0]!, critere: "matiere", valeur: "a" }] })!;
    const a = preparerReglesMetre(source, tout);
    if (!a.ok) throw Error(a.motif);
    expect(a.propositions).toEqual(mixte ? [] : [{ chemin: [o.occurrence], categorieId: "cat-1" }]);
  }
});

it("le rendu du métré distingue deux chemins de la même face et n'altère pas le modèle", () => {
  const { m, a, b, f } = objets();
  const empreinte = empreintePlanche(m);
  const nu = geometrieVisible(m);
  const marque = geometrieVisible(m, { avecCheminsOccurrences: true });
  expect(nu.faces.map(x => x.cheminOccurrence)).toEqual([undefined, undefined]);
  expect(marque.faces.map(x => x.cheminOccurrence)).toEqual([[a, f], [b, f]]);
  expect(marque.faces[0]?.id).toBe(marque.faces[1]?.id);
  expect(marque.aretes.some(x => x.cheminOccurrence?.[0] === a)).toBe(true);
  expect(empreintePlanche(m)).toBe(empreinte);
});

it("témoin de livraison : 2 + 16 = 18 m³, un volume inconnu et un non classé à part", () => {
  const face = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const f = Object.keys(face.racine.faces)[0]!;
  const volume = pousserTirer(face, f, 2).modele;
  const a = grouper(volume, Object.keys(volume.racine.faces), { nom: "Boîte", genre: "composant" });
  let m = copier(a.modele, [a.occurrence], v3(5, 0, 0)).modele;
  const b = Object.keys(m.racine.occurrences).find(id => id !== a.occurrence)!;
  m = transformer(m, [b], echelle(v3(5, 0, 0), v3(2, 2, 2))).modele;
  const ajouterFace = (m: Modele, x: number, nom: string) => {
    const p = ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const id = Object.keys(p.racine.faces).find(id => !(id in m.racine.faces))!;
    return grouper(p, [id], { nom });
  };
  const c = ajouterFace(m, 10, "Ouvert");
  const nc = ajouterFace(c.modele, 15, "Non classé");
  const d = temoin();
  const classe = ecrireClassementMetre(nc.modele, { ...d,
    categories: [{ ...d.categories[0]!, unite: "m³" }],
    affectations: [a.occurrence, b, c.occurrence].map(id => ({ chemin: [id], categorieId: "cat-1" })),
  })!;
  const r = calculerMetreClasse(classe, tout);
  if (!r.ok) throw Error(r.motif);
  const l = r.lots[0]!.lignes[0]!;
  expect(l.objets.find(o => o.chemin[0] === a.occurrence)?.quantite).toBe(2);
  expect(l.objets.find(o => o.chemin[0] === b)?.quantite).toBe(16);
  expect(l.objets.find(o => o.chemin[0] === c.occurrence)?.motif).toBe("non-solide");
  expect(l.couverture).toEqual({ unite: "m³", quantite: "18", objets: 3, evalues: 2 });
  expect(r.nonClasses.chemins).toEqual([[nc.occurrence]]);
});
