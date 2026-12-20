import { expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, empreintePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { contexte, copier, effacerEntites, grouper, grouperVide, modeleVide, renommerOccurrence, type Modele } from "./geometrie-libre.js";
import { affecterMetreClasse, calculerMetreClasse, confirmerReglesMetre, ecrireClassementMetre, preparerReglesMetre } from "./metre-classe.js";
import { inventorierOccurrencesMetrees } from "./metres.js";
import { poserMurs } from "./murs.js";
import { v3 } from "./vecteur.js";

function reouvrir(m: Modele) {
  const lu = lireModelePlanche(JSON.parse(JSON.stringify(m)));
  if (!lu) throw Error("Relecture impossible");
  return lu;
}

function rejouer(avant: Modele, apres: Modele) {
  const delta = JSON.parse(JSON.stringify(differencePlanche(avant, apres)));
  if (!estDeltaPlanche(delta)) throw Error("Delta invalide");
  const resultat = appliquerDeltaPlanche(avant, delta);
  expect(empreintePlanche(resultat)).toBe(empreintePlanche(apres));
  return resultat;
}

function tableau(m: Modele) {
  const t = calculerMetreClasse(m, { portee: "tout" });
  if (!t.ok) throw Error(t.motif);
  return t;
}

it.each([false, true])("F11.4-R5 : supprimer puis recycler les ID du mur et de sa définition (groupe=%s)", imbrique => {
  const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
  if (!r.ok) throw Error(r.erreur);
  const mur = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  const def = r.modele.racine.occurrences[mur]!.definition;
  const parent = imbrique ? grouper(r.modele, [mur]) : undefined;
  const chemin = parent ? [parent.occurrence, mur] : [mur];
  const options = parent ? { dans: parent.occurrence } : {};
  const source = ecrireClassementMetre(parent?.modele ?? r.modele, {
    version: 1, categories: [{ id: "c", lot: "Lot", codeOuvrage: "Test", libelle: "Mur", unite: "u" }],
    affectations: [{ chemin, categorieId: "c" }], regles: [],
  })!;
  const classe = renommerOccurrence(source, mur, "Renommé", options).modele;
  expect(tableau(classe).lots[0]!.lignes[0]!.objets).toHaveLength(1);
  const retire = reouvrir(effacerEntites(classe, [mur], options).modele);
  expect(retire.definitions[def]).toBeUndefined();
  expect(tableau(retire).orphelins).toEqual([chemin]);
  // Forcer le générateur à réutiliser les deux identifiants libérés.
  const nouveau = grouperVide({ ...retire, prochainId: Number(def.slice(1)) }, options);
  expect([nouveau.definition, nouveau.occurrence]).toEqual([def, mur]);
  const apres = { ...nouveau.modele, prochainId: retire.prochainId };
  for (const m of [apres, reouvrir(apres), rejouer(retire, apres), rejouer(classe, apres),
    rejouer(rejouer(classe, retire), apres)]) {
    expect(contexte(m, parent?.occurrence).occurrences[mur]!.definition).toBe(def);
    const inv = inventorierOccurrencesMetrees(m, { portee: "tout" });
    if (!inv.ok) throw Error(inv.motif);
    const objet = inv.objets.find(o => o.chemin.at(-1) === mur)!;
    expect(objet.genreMetier).not.toBe("mur");
    expect(objet.surfaceMurNonQualifiee).toBe(false);
    expect(renommerOccurrence(m, mur, "Neuf", options).modele.definitions[def]!.provenanceMetre).toBe("groupement");
    expect(tableau(m).orphelins).toEqual([chemin]);
    expect(tableau(m).nonClasses.chemins).toContainEqual(chemin);
    expect(tableau(m).lots[0]!.lignes[0]!.objets).toEqual([]);
    const reclasse = affecterMetreClasse(m, [chemin], "c")!;
    expect(tableau(reclasse).lots[0]!.lignes[0]!.objets).toHaveLength(1);
    expect(tableau(reclasse).orphelins).toEqual([]);
  }
  expect(tableau(rejouer(apres, classe)).orphelins).toEqual([]);

  // Une ancienne sauvegarde peut encore porter le lien du mur déjà supprimé.
  const ancien = reouvrir({ ...retire, annotations: classe.annotations! });
  const recupere = grouperVide({ ...ancien, prochainId: Number(def.slice(1)) }, { ...options, nom: "Neuf" }).modele;
  expect(tableau(recupere).orphelins).toEqual([chemin]);
  expect(tableau(recupere).nonClasses.chemins).toContainEqual(chemin);
  expect(recupere.annotations!.murs![r.ids[0]!]!.occurrence).not.toBe(mur);
  const avecRegle = ecrireClassementMetre(recupere, { ...recupere.annotations!.classementMetre!,
    regles: [{ id: "r", critere: "nom-egal", valeur: "Neuf", categorieId: "c", active: true }],
  })!;
  const apercu = preparerReglesMetre(avecRegle, { portee: "tout" });
  expect(tableau(avecRegle).orphelins).toEqual([chemin]);
  const confirme = confirmerReglesMetre(avecRegle, apercu)!;
  expect(tableau(confirme).orphelins).toEqual([]);
  expect(tableau(confirme).lots[0]!.lignes[0]!.objets).toHaveLength(1);
});

it("F11.4-R5 : supprimer le mur ne retire pas la provenance à sa copie vivante", () => {
  const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
  if (!r.ok) throw Error(r.erreur);
  const mur = r.modele.annotations!.murs![r.ids[0]!]!.occurrence;
  const copie = copier(r.modele, [mur], v3(6, 0, 0)).modele;
  const apres = effacerEntites(copie, [mur]).modele;
  expect(apres.definitions[r.modele.racine.occurrences[mur]!.definition]!.provenanceMetre).toBe("mur");
});
