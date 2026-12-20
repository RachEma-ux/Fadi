import { expect, it } from "vitest";
import { affectationsMetreClasse, chiffrer, lignesChiffrables, type PrixChiffrage } from "./chiffrage.js";
import { coutVarianteChiffrage } from "./chiffrage-sorties.js";
import { ajouterRectangle, copier, echelle, grouper, modeleVide, pousserTirer, transformer, type Modele } from "./geometrie-libre.js";
import { calculerMetreClasse, ecrireClassementMetre, type UniteMetreClasse } from "./metre-classe.js";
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
