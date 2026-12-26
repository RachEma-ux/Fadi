import { expect, it } from "vitest";
import {
  ajouterRectangle, appliquerDeltaPlanche, calculerMetreClasse, contexte, copier,
  differencePlanche, ecrireClassementMetre, empreintePlanche, estDeltaPlanche,
  grouper, grouperVide, lireModelePlanche, modeleVide, v3, type Modele,
} from "@parcours/sandbox-planche-model";
import { annuler, enregistrer, historiqueInitial, retablir } from "./historique";

const relire = (m: Modele) => {
  const lu = lireModelePlanche(JSON.parse(JSON.stringify(m)));
  if (!lu) throw Error("Planche illisible");
  return lu;
};

it.each([1, 2])("une copie à profondeur %i conserve le classement orphelin", profondeur => {
  const groupe = grouperVide({ ...modeleVide(), prochainId: 6 });
  expect(groupe.occurrence).toBe("o7");
  const enfant = profondeur === 2 ? grouperVide(groupe.modele, { dans: groupe.occurrence }) : null;
  const parents = enfant ? [groupe.occurrence, enfant.occurrence] : [groupe.occurrence];
  const orphelin = [...parents, "o42"];
  const options = { dans: parents.at(-1)! };
  const rectangle = ajouterRectangle(enfant?.modele ?? groupe.modele, v3(0, 0, 0), v3(2, 0, 0), v3(0, 3, 0), options);
  const source = grouper(rectangle.modele, Object.keys(contexte(rectangle.modele, options.dans).faces), {
    ...options, genre: "composant", nom: "Plateau",
  });
  expect(source.modele.prochainId).toBeLessThan(42);
  const legitime = [...parents, source.occurrence];
  const affectations = [legitime, orphelin].map(chemin => ({ chemin, categorieId: "cat" }));
  const classe = ecrireClassementMetre({ ...source.modele, prochainId: 42 }, {
    version: 1,
    categories: [{ id: "cat", lot: "Structure", codeOuvrage: "STR-1", libelle: "Plateaux", unite: "m²" }],
    regles: [],
    affectations,
  });
  if (!classe) throw Error("Classement du témoin refusé");
  const avant = relire(classe);
  const copie = copier(avant, [source.occurrence], v3(8, 0, 0), { copies: 1 }, options);
  const nouvelId = copie.rapport.crees.find(id => contexte(copie.modele, options.dans).occurrences[id]);
  expect(nouvelId).toBeDefined();
  expect.soft(nouvelId).not.toBe("o42");
  const aller = differencePlanche(avant, copie.modele)!;
  const retour = differencePlanche(copie.modele, avant)!;
  expect(estDeltaPlanche(aller)).toBe(true);
  expect(estDeltaPlanche(retour)).toBe(true);
  const rejoue = appliquerDeltaPlanche(avant, aller);
  const historique = enregistrer(historiqueInitial(avant), copie.modele, "Copie");
  const annule = annuler(historique)!;
  const retabli = retablir(annule)!;
  expect(empreintePlanche(rejoue)).toBe(empreintePlanche(copie.modele));
  expect(empreintePlanche(annule.present.modele)).toBe(empreintePlanche(avant));
  expect(empreintePlanche(appliquerDeltaPlanche(rejoue, retour))).toBe(empreintePlanche(avant));
  expect(empreintePlanche(retabli.present.modele)).toBe(empreintePlanche(copie.modele));
  const etats = [
    ["initial", avant], ["création", copie.modele], ["delta", rejoue],
    ["annulation", annule.present.modele], ["rétablissement", retabli.present.modele],
    ["relecture JSON", relire(retabli.present.modele)],
  ] as const;
  for (const [etape, modele] of etats) {
    const metre = calculerMetreClasse(modele, { portee: "tout" });
    if (!metre.ok) throw Error(metre.motif);
    const classes = metre.lots.flatMap(lot => lot.lignes.flatMap(ligne => ligne.objets.map(objet => objet.chemin)));
    expect.soft(classes, etape).toEqual([legitime]);
    expect.soft(metre.orphelins, etape).toEqual([orphelin]);
    expect(modele.annotations?.classementMetre?.affectations, etape).toEqual(affectations);
  }
});
