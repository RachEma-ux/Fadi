import { expect, it } from "vitest";
import { lignesChiffrables } from "./chiffrage.js";
import { appliquerDeltaPlanche, differencePlanche, empreintePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { ajouterRectangle, deplacer, deplacerVersContexte, eclater, effacerEntites, grouper, grouperVide, modeleVide, type Modele } from "./geometrie-libre.js";
import { calculerMetreClasse, ecrireClassementMetre, preparerReglesMetre } from "./metre-classe.js";
import { poserPanneau } from "./panneaux-bois.js";
import { poserToiture, toitureDeOccurrence } from "./toitures.js";
import { v3 } from "./vecteur.js";

function reprises(avant: Modele, apres: Modele) {
  const delta = JSON.parse(JSON.stringify(differencePlanche(avant, apres)));
  if (!estDeltaPlanche(delta)) throw Error("Delta invalide");
  const relu = lireModelePlanche(JSON.parse(JSON.stringify(apres)))!;
  const rejoue = appliquerDeltaPlanche(avant, delta);
  for (const m of [relu, rejoue]) expect(empreintePlanche(m)).toBe(empreintePlanche(apres));
  return [apres, relu, rejoue];
}

it.each([true, false])("R7 : un plateau ne reprend pas le genre de la toiture supprimée (ID recyclé=%s)", recycle => {
  const r = poserToiture(modeleVide(), [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0)],
    { type: "plate", pente: null, epaisseur: 0.3, decalage: 0 }, null);
  if (!r.ok) throw Error(r.erreur);
  const id = r.modele.annotations!.toitures![r.id]!.occurrence;
  const source = ecrireClassementMetre(r.modele, {
    version: 1, categories: [{ id: "c", lot: "Essai", codeOuvrage: "T", libelle: "Toiture", unite: "m²" }],
    affectations: [], regles: [{ id: "r", categorieId: "c", critere: "genre", valeur: "toiture", active: true }],
  })!;
  const cible = grouperVide(source);
  const deplace = deplacer(cible.modele, [id], v3(2, 0, 0)).modele;
  const range = deplacerVersContexte(deplace, [id], cible.occurrence).modele;
  const retour = deplacerVersContexte(range, [id], undefined, { dans: cible.occurrence }).modele;
  expect(preparerReglesMetre(retour, { portee: "tout" })).toMatchObject({ propositions: [{ chemin: [id], categorieId: "c" }] });
  const retire = effacerEntites(retour, [id]).modele;
  const g = grouperVide(retire);
  const plateau = ajouterRectangle(g.modele, v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0), { dans: g.occurrence }).modele;
  // Réutiliser seulement l’ID d’occurrence, en gardant la définition neuve.
  const { [g.occurrence]: neuf, ...autres } = plateau.racine.occurrences;
  const fin = recycle ? { ...plateau, racine: { ...plateau.racine, occurrences: { ...autres, [id]: { ...neuf!, id } } } } : plateau;
  expect(neuf!.definition).not.toBe(source.racine.occurrences[id]!.definition);
  for (const m of [...reprises(retour, fin), ...reprises(retire, fin)]) {
    expect(preparerReglesMetre(m, { portee: "tout" })).toMatchObject({ ok: true, propositions: [] });
    expect(toitureDeOccurrence(m, recycle ? id : g.occurrence)).toBeNull();
  }
});

it("limite connue : panneau bois F08 neuf sans provenance de métré, surface non évaluée faute de définition", () => {
  const r = poserPanneau(modeleVide(), { origine: v3(0, 0, 0), x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) },
    { longueur: 0.8, largeur: 0.4, epaisseur: 0.019 }, { nom: "Panneau" });
  if (!r.ok) throw Error(r.erreur);
  expect(r.modele.definitions[r.definition]!.provenanceMetre).toBeUndefined();
  const classe = ecrireClassementMetre(r.modele, {
    version: 1, categories: [{ id: "c", lot: "Essai", codeOuvrage: "P", libelle: "Panneau", unite: "m²" }],
    affectations: [{ chemin: [r.occurrence], categorieId: "c" }], regles: [],
  })!;
  for (const m of reprises(r.modele, classe)) expect(lignesChiffrables(m, "metre-classe")).toMatchObject([
    { grandeurs: [{ unite: "m²", quantite: null }], motifsQuantite: ["definition-absente"] },
  ]);
});

it("ancien groupe sans provenance : éclaté puis regroupé, sa surface revient et l'objet se reclasse", () => {
  const face = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 3, 0)).modele;
  const g = grouper(face, Object.keys(face.racine.faces), { nom: "Terrasse" });
  const { provenanceMetre: _retiree, ...definition } = g.modele.definitions[g.definition]!;
  const ancien: Modele = { ...g.modele, definitions: { ...g.modele.definitions, [g.definition]: definition } };
  const avant = calculerMetreClasse(ancien, { portee: "tout" });
  expect(avant).toMatchObject({ ok: true, nonClasses: { sansSurface: [{ motif: "provenance-non-prouvee", n: 1 }] } });
  const nu = eclater(ancien, g.occurrence).modele;
  const refait = grouper(nu, [...Object.keys(nu.racine.faces), ...Object.keys(nu.racine.aretes)], { nom: "Terrasse" });
  const apres = calculerMetreClasse(refait.modele, { portee: "tout" });
  if (!apres.ok) throw Error(apres.motif);
  expect(apres.nonClasses.sansSurface).toBeUndefined();
  expect(apres.nonClasses.parUnite).toContainEqual({ unite: "m²", quantite: "6", objets: 1, evalues: 1 });
});

it("ancien groupe dans un groupe récent : refaire le groupe récent ne suffit pas, refaire celui de l'intérieur suffit", () => {
  const face = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 3, 0)).modele;
  const g = grouper(face, Object.keys(face.racine.faces), { nom: "Terrasse" });
  const { provenanceMetre: _retiree, ...definition } = g.modele.definitions[g.definition]!;
  const ancien: Modele = { ...g.modele, definitions: { ...g.modele.definitions, [g.definition]: definition } };
  const tout = (m: Modele) => [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes), ...Object.keys(m.racine.occurrences)];
  const surface = (m: Modele) => {
    const r = calculerMetreClasse(m, { portee: "tout" });
    if (!r.ok) throw Error(r.motif);
    return r.nonClasses.parUnite.find(v => v.unite === "m²")?.quantite ?? r.nonClasses.sansSurface?.[0]?.motif;
  };
  const recent = grouper(ancien, tout(ancien), { nom: "Lot" });
  expect(surface(recent.modele)).toBe("provenance-non-prouvee");
  const eclate = eclater(recent.modele, recent.occurrence).modele;
  expect(surface(grouper(eclate, tout(eclate), { nom: "Lot" }).modele)).toBe("provenance-non-prouvee");
  // Dans le groupe récent ouvert : éclater l'ancien, puis grouper son contenu.
  const dans = recent.occurrence;
  const interieur = Object.keys(recent.modele.definitions[recent.definition]!.contenu.occurrences)[0]!;
  const ouvert = eclater(recent.modele, interieur, { dans }).modele;
  const contenu = ouvert.definitions[recent.definition]!.contenu;
  const refait = grouper(ouvert, [...Object.keys(contenu.faces), ...Object.keys(contenu.aretes)], { nom: "Terrasse", dans }).modele;
  expect(surface(refait)).toBe("6");
});
