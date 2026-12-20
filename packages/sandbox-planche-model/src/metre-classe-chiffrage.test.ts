import { expect, it } from "vitest";
import { affectationsMetreClasse, chiffrer, lignesChiffrables, type PrixChiffrage } from "./chiffrage.js";
import { coutVarianteChiffrage, csvChiffragePublication } from "./chiffrage-sorties.js";
import { ajouterRectangle, copier, echelle, grouper, inverserFace, modeleVide, pousserTirer, transformer, type Modele } from "./geometrie-libre.js";
import { calculerMetreClasse, ecrireClassementMetre, type UniteMetreClasse } from "./metre-classe.js";
import { poserMurs } from "./murs.js";
import { v3 } from "./vecteur.js";

function temoin(unite: UniteMetreClasse = "m³") {
  function avecObjet(m: Modele, x: number, nom: string, hauteur?: number) {
    const face = ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    const id = Object.keys(face.racine.faces).find(f => !m.racine.faces[f])!;
    const objet = hauteur ? pousserTirer(face, id, hauteur).modele : face;
    return grouper(objet, Object.keys(objet.racine.faces), { nom, genre: "composant" });
  }
  const a = avecObjet(modeleVide(), 0, "Boîte", 2);
  let m = copier(a.modele, [a.occurrence], v3(5, 0, 0)).modele;
  const b = Object.keys(m.racine.occurrences).find(id => id !== a.occurrence)!;
  m = transformer(m, [b], echelle(v3(5, 0, 0), v3(2, 2, 2))).modele;
  const c = avecObjet(m, 10, "Volume inconnu");
  const nc = avecObjet(c.modele, 15, "Non classé");
  const classe = ecrireClassementMetre(nc.modele, { version: 1,
    categories: [{ id: "cat-7", lot: "Structure", codeOuvrage: "STD", libelle: "Coques", unite }],
    regles: [], affectations: [a.occurrence, b, c.occurrence].map(id => ({ chemin: [id], categorieId: "cat-7" })),
  })!;
  return { classe, a: a.occurrence, b, c: c.occurrence };
}
const prix: PrixChiffrage = { code: "STD", unite: "m³", prixUnitaire: "1.15", source: "Prix témoin" };

it("reprend le total exact du tableau sans compter le volume inconnu ni le non-classé", () => {
  const { classe, a, b, c } = temoin();
  const rapport = calculerMetreClasse(classe, { portee: "tout" });
  if (!rapport.ok) throw Error(rapport.motif);
  const ls = lignesChiffrables(classe, "metre-classe")!;
  expect(ls.map(l => l.grandeurs[0]?.quantite)).toEqual([rapport.lots[0]!.sousTotaux[0]!.quantite, null]);
  expect(ls[0]?.chemins).toEqual([[a], [b]]);
  expect(ls[1]?.chemins).toEqual([[c]]);
  expect(rapport.nonClasses.chemins).toHaveLength(1);
  expect(affectationsMetreClasse(ls, [ls[0]!.id])).toBeNull();
  expect(affectationsMetreClasse(ls, ["classe:99"])).toBeNull();
  const aff = affectationsMetreClasse(ls, ls.map(v => v.id))!;
  expect(aff).toEqual(ls.map(l => ({ id: l.id, code: "STD", lot: "Structure", unite: "m³", libellePartage: "Coques" })));
  const devis = chiffrer(ls, [prix], aff, null)!;
  expect(devis).toMatchObject({ evalues: 1, nombre: 2, total: "20.7" });
  expect(devis.postes[1]?.motif).toBe("quantite");
  expect(chiffrer(ls, [{ ...prix, unite: "m²" }], aff, null)?.postes[0]?.motif).toBe("unite");
  expect(chiffrer(ls, [{ ...prix, code: "AUTRE" }], aff, null)?.postes[0]?.motif).toBe("prix");
});

it("n'accepte l'alias u/pièce que pour le métré classé et conserve le code natif en comparaison", () => {
  const { classe } = temoin("u");
  const ls = lignesChiffrables(classe, "metre-classe")!;
  const aff = affectationsMetreClasse(ls, ls.map(v => v.id))!;
  const p = { ...prix, unite: "u" };
  expect(chiffrer(ls, [p], aff, null)?.total).toBe("3.45");
  expect(chiffrer(ls.map(l => ({ ...l, origine: "metres" })), [p], aff, null)?.postes[0]?.motif).toBe("unite");
  expect(coutVarianteChiffrage(ls, ls, [p], aff, null).montant).toBe("3.45");
  const cible = ls.map(l => ({ ...l, classement: { ...l.classement!, code: "AUTRE" } }));
  expect(coutVarianteChiffrage(ls, cible, [p], aff, null)).toEqual({ montant: null, motif: "couverture" });
});

function classerPourChiffrage(m: Modele, chemin: string[], unite: UniteMetreClasse) {
  return ecrireClassementMetre(m, {
    version: 1, categories: [{ id: "temoin", lot: "Bois", codeOuvrage: "Mur", libelle: "Dalle", unite }],
    regles: [], affectations: [{ chemin, categorieId: "temoin" }],
  })!;
}
function devisDuTemoin(modele: Modele, unite: UniteMetreClasse) {
  const lignes = lignesChiffrables(modele, "metre-classe")!;
  return chiffrer(lignes, [{ code: "Mur", unite, prixUnitaire: "10", source: "Témoin" }],
    affectationsMetreClasse(lignes, lignes.map(l => l.id))!, null)!;
}

it("exclut la surface sans preuve du mur 4 × 2,5 × 0,20 m, y compris les couches et les agrégats", () => {
  for (const couches of [undefined, [{ nom: "Gauche", epaisseur: 0.1 }, { nom: "Droite", epaisseur: 0.1 }]]) {
    const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]],
      { epaisseur: 0.2, hauteur: 2.5, reference: "axe", ...(couches ? { couches } : {}) });
    if (!r.ok) throw Error(r.erreur);
    const mur = r.modele.annotations!.murs![r.ids[0]!]!;
    const contexte = r.modele.definitions[r.modele.racine.occurrences[mur.occurrence]!.definition]!.contenu;
    const volume = devisDuTemoin(classerPourChiffrage(r.modele, [mur.occurrence], "m³"), "m³");
    expect(volume.evalues).toBe(1);
    expect(Number(volume.postes[0]?.quantite)).toBeCloseTo(2, 9);
    const parent = grouper(r.modele, [mur.occurrence], { nom: "Ouvrage" });
    const copie = copier(r.modele, [mur.occurrence], v3(8, 0, 0)).modele;
    const alias = Object.keys(copie.racine.occurrences).find(id => id !== mur.occurrence)!;
    const cas: [Modele, string[]][] = [
      [r.modele, [mur.occurrence]], [parent.modele, [parent.occurrence]], [copie, [alias]],
      ...Object.keys(contexte.occurrences).map((id): [Modele, string[]] => [r.modele, [mur.occurrence, id]]),
    ];
    for (const [m, chemin] of cas) {
      const classe = classerPourChiffrage(m, chemin, "m²");
      const rapport = calculerMetreClasse(classe, { portee: "tout" });
      if (!rapport.ok) throw Error(rapport.motif);
      expect(rapport.lots[0]?.lignes[0]?.objets[0]).toMatchObject({ quantite: null, motif: "surface-mur-non-qualifiee" });
      const calcul = devisDuTemoin(classe, "m²");
      expect(calcul).toMatchObject({ total: null, evalues: 0, nombre: 1 });
      expect(calcul.postes[0]).toMatchObject({ quantite: null, montant: null, motifsQuantite: ["surface-mur-non-qualifiee"] });
      expect(csvChiffragePublication({ id: "preuve", portee: "metre-classe", bordereau: "1",
        empreinteBordereau: "preuve", date: "2026-12-20", devise: "CHF", calcul })).toContain('"surface-mur-non-qualifiee"');
    }
  }
});

it("écarte un volume incohérent après une inversion de face, sans prendre 1 m³ pour 3", () => {
  const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  const p = pousserTirer(r, Object.keys(r.racine.faces)[0]!, 3).modele;
  const g = grouper(p, Object.keys(p.racine.faces), { nom: "Boîte contrôlée" });
  const definition = g.modele.racine.occurrences[g.occurrence]!.definition;
  const avant = g.modele.definitions[definition]!.contenu;
  expect(devisDuTemoin(classerPourChiffrage(g.modele, [g.occurrence], "m³"), "m³").total).toBe("30");
  for (const id of Object.keys(avant.faces)) {
    const inv = inverserFace(g.modele, id, { dans: g.occurrence }).modele;
    expect(inv.definitions[definition]?.contenu.sommets).toEqual(avant.sommets);
    const classe = classerPourChiffrage(inv, [g.occurrence], "m³");
    const rapport = calculerMetreClasse(classe, { portee: "tout" });
    if (!rapport.ok) throw Error(rapport.motif);
    expect(rapport.lots[0]?.lignes[0]?.objets[0]).toMatchObject({ quantite: null, motif: "orientation-incoherente" });
    expect(devisDuTemoin(classe, "m³")).toMatchObject({ evalues: 0, total: null, postes: [
      { quantite: null, montant: null, motifsQuantite: ["orientation-incoherente"] },
    ] });
  }
});
