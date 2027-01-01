import { expect, it } from "vitest";
import { affectationsMetreClasse, chiffrer, lignesChiffrables } from "./chiffrage.js";
import { modifierDalle, poserDalle } from "./dalles.js";
import { appliquerDeltaPlanche, differencePlanche, empreintePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import {
  ajouterRectangle, collerDepuisInstantane, contexte, creerGroupeDepuisFaces, deplacerVersContexte,
  eclater, effacerEntites, grouper, grouperVide, modeleVide, type Modele,
} from "./geometrie-libre.js";
import { ecrireClassementMetre, preparerReglesMetre } from "./metre-classe.js";
import { inventorierOccurrencesMetrees } from "./metres.js";
import { poserMurs } from "./murs.js";
import { v3 } from "./vecteur.js";

const carre = [v3(0, 0, 0), v3(1, 0, 0), v3(1, 1, 0), v3(0, 1, 0)];
function dalle() {
  const r = poserDalle(modeleVide(), carre, [], { epaisseur: 0.2, usage: "plancher", decalage: 0 }, null);
  if (!r.ok) throw Error(r.erreur);
  return { modele: r.modele, id: r.modele.annotations!.dalles![r.id]!.occurrence };
}
function classer(m: Modele, ...chemins: string[][]) {
  return ecrireClassementMetre(m, {
    version: 1, categories: [{ id: "c", lot: "Essai", codeOuvrage: "P", libelle: "Plateau", unite: "m²" }],
    affectations: chemins.map(chemin => ({ chemin, categorieId: "c" })),
    regles: [{ id: "d", categorieId: "c", critere: "genre", valeur: "dalle", active: true }],
  })!;
}
function montant(m: Modele) {
  const l = lignesChiffrables(m, "metre-classe")!;
  return chiffrer(l, [{ code: "P", unite: "m²", prixUnitaire: "10", source: "Essai" }],
    affectationsMetreClasse(l, l.map(({ id }) => ({ id })))!, null)!.total;
}
function reprises(avant: Modele, apres: Modele) {
  const delta = JSON.parse(JSON.stringify(differencePlanche(avant, apres)));
  if (!estDeltaPlanche(delta)) throw Error("Delta invalide");
  const rejoue = appliquerDeltaPlanche(avant, delta);
  const relu = lireModelePlanche(JSON.parse(JSON.stringify(apres)))!;
  for (const m of [relu, rejoue]) expect(empreintePlanche(m)).toBe(empreintePlanche(apres));
  return [apres, relu, rejoue];
}
function rectangle(m: Modele, dans?: string) {
  return ajouterRectangle(m, v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0), dans ? { dans } : {}).modele;
}
/**
 * Le moteur réserve désormais les numéros cités par le classement : il ne les redonne plus. Un dessin écrit avant cette
 * réserve peut porter un numéro recyclé ; il est refait ici en retirant le classement le temps de la création.
 */
function grouperRecycle(m: Modele, prochainId: number, options: Parameters<typeof grouperVide>[1] = {}) {
  const { classementMetre, ...annotations } = m.annotations!;
  const g = grouperVide({ ...m, prochainId, annotations }, options);
  return { ...g, modele: { ...g.modele, annotations: { ...g.modele.annotations!, classementMetre: classementMetre! } } };
}

it.each([false, true])("R6 : après suppression de dalle, aucune proposition périmée (ID recyclé=%s)", recycle => {
  const { modele, id } = dalle();
  const retire = effacerEntites(classer(modele, [id]), [id]).modele;
  const g = recycle ? grouperRecycle(retire, 1) : grouperVide(retire);
  expect(g.occurrence === id).toBe(recycle);
  for (const m of reprises(retire, rectangle(g.modele, g.occurrence))) {
    const regles = preparerReglesMetre(m, { portee: "tout" });
    expect(regles).toMatchObject({ ok: true, propositions: [] });
    expect(m.annotations?.classementMetre?.affectations[0]?.orpheline).toBe(true);
  }
});

it("R6 : modifier une dalle qui porte un numéro recyclé ne reprend pas le classement de l'objet disparu", () => {
  const { modele, id } = dalle();
  const perdu = classer(modele, [id]);
  const d = perdu.annotations!.classementMetre!;
  const avant = { ...perdu, annotations: { ...perdu.annotations!, classementMetre: { ...d, affectations: [{ ...d.affectations[0]!, orpheline: true as const }] } } };
  const r = modifierDalle(avant, Object.keys(avant.annotations!.dalles!)[0]!, { epaisseur: 0.5 });
  if (!r.ok) throw Error(r.erreur);
  expect(r.modele.annotations!.classementMetre!.affectations).toEqual([{ chemin: [id], categorieId: "c", orpheline: true }]);
});

it.each(["vide", "faces", "rectangle"])("R6 : plateau neuf de 1 m² par %s", voie => {
  const m = modeleVide();
  const r = rectangle(m);
  const g = voie === "vide" ? grouperVide(m) : voie === "faces" ? creerGroupeDepuisFaces(m, [[carre]])
    : grouper(r, Object.keys(r.racine.faces));
  const classe = classer(voie === "vide" ? rectangle(g.modele, g.occurrence) : g.modele, [g.occurrence]);
  for (const x of reprises(m, classe)) expect(montant(x)).toBe("10");
});

it("R6 : deux plateaux à 20 CHF après retour du seul ancêtre ou du plateau", () => {
  const r = rectangle(modeleVide());
  const a = grouper(r, Object.keys(r.racine.faces));
  const s = rectangle(a.modele);
  const b = grouper(s, Object.keys(s.racine.faces));
  const parent = grouper(b.modele, [a.occurrence]);
  const cible = grouperVide(parent.modele);
  const classe = classer(cible.modele, [parent.occurrence, a.occurrence], [b.occurrence]);
  expect(montant(classe)).toBe("20");
  for (const id of [parent.occurrence, b.occurrence]) {
    const range = deplacerVersContexte(classe, [id], cible.occurrence).modele;
    const retour = deplacerVersContexte(range, [id], undefined, { dans: cible.occurrence }).modele;
    for (const m of reprises(range, retour)) expect(montant(m)).toBe("20");
  }
});

function mur(couches = false) {
  const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], {
    reference: "axe", epaisseur: 0.2, hauteur: 2.5,
    ...(couches ? { couches: [{ nom: "A", epaisseur: 0.1 }, { nom: "B", epaisseur: 0.1 }] } : {}),
  });
  if (!r.ok) throw Error(r.erreur);
  return { modele: r.modele, id: r.modele.annotations!.murs![r.ids[0]!]!.occurrence };
}

it("limite connue : deux anciens deltas sans invalidation réactivent le mur et son classement", () => {
  const { modele, id } = mur();
  const avant = classer(modele, [id]);
  // Les anciennes écritures ne touchaient ni l’annotation du mur ni l’affectation.
  const retire = { ...effacerEntites(avant, [id]).modele, annotations: avant.annotations! };
  const groupe = grouperRecycle(retire, 1);
  expect(groupe.occurrence).toBe(id);
  const apres = { ...groupe.modele, annotations: avant.annotations!, prochainId: avant.prochainId };
  const sans = reprises(avant, retire)[2]!;
  const rejoue = reprises(sans, apres)[2]!;
  const inv = inventorierOccurrencesMetrees(rejoue, { portee: "tout" });
  expect(inv).toMatchObject({ ok: true, objets: [{ genreMetier: "mur" }] });
  expect(rejoue.annotations!.classementMetre!.affectations).toEqual([{ chemin: [id], categorieId: "c" }]);
});

it("limite connue : après annulation, le collage du mur reprend la définition de dalle homonyme en ID", () => {
  const source = mur();
  const cible = dalle();
  const d = source.modele.racine.occurrences[source.id]!.definition;
  expect(cible.modele.racine.occurrences[cible.id]!.definition).toBe(d);
  const copie = collerDepuisInstantane(cible.modele, source.modele, [source.id], v3(8, 0, 0));
  const occ = copie.modele.racine.occurrences[copie.selection[0]!]!;
  expect(copie.modele.definitions[occ.definition]!.contenu).toEqual(cible.modele.definitions[d]!.contenu);
  expect(copie.modele.definitions[occ.definition]!.contenu).not.toEqual(source.modele.definitions[d]!.contenu);
});

it("une couche éclatée puis regroupée ne se chiffre plus : un solide sans classe n’a pas de surface définie", () => {
  const source = mur(true);
  const separe = eclater(source.modele, source.id).modele;
  const couche = Object.keys(separe.racine.occurrences)[0]!;
  expect(contexte(separe, couche).faces).toBeDefined();
  const faces = eclater(separe, couche).modele;
  expect(Object.keys(faces.racine.faces)).toHaveLength(6);
  const g = grouper(faces, Object.keys(faces.racine.faces));
  expect(montant(classer(g.modele, [g.occurrence]))).toBeNull();
});
