import { expect, it } from "vitest";
import { ajouterRectangle, copier, echelle, grouper, modeleVide, modifierAnnotations, peindreFaces, peindreOccurrences, transformer } from "./geometrie-libre.js";
import { aireMetree, metre } from "./metres.js";
import { cleFaceMetre, cleOccurrenceMetre, csvNomenclature, nomenclaturesMetre } from "./metres-nomenclatures.js";
import { geometrieVisible } from "./inference.js";
import { v3 } from "./vecteur.js";

it("F11.2 : un même identifiant de face n'identifie pas les faces de deux occurrences imbriquées", () => {
  const m0 = modifierAnnotations(modeleVide(), (a) => {
    a.materiaux.ma = { id: "ma", nom: "Chêne", couleur: "#a2754c" };
    a.materiaux.mb = { id: "mb", nom: "Béton", couleur: "#c1c2c0" };
  }).modele;
  const m1 = ajouterRectangle(m0, v3(0, 0, 0), v3(2, 0, 0), v3(0, 3, 0)).modele;
  const face = Object.keys(m1.racine.faces)[0]!;
  const enfant = grouper(m1, [face], { nom: "Parement" });
  const parent = grouper(enfant.modele, [enfant.occurrence], { nom: "Élément identique", genre: "composant" });
  const aller = copier(parent.modele, [parent.occurrence], v3(8, 0, 0)).modele;
  const seconde = Object.keys(aller.racine.occurrences).find((id) => id !== parent.occurrence)!;
  const facteur = transformer(aller, [seconde], echelle(v3(8, 0, 0), v3(2, 2, 1))).modele;
  const m2 = peindreOccurrences(peindreOccurrences(facteur, [parent.occurrence], "ma").modele, [seconde], "mb").modele;
  const m = ajouterRectangle(m2, v3(16, 0, 0), v3(1, 0, 0), v3(0, 2, 0)).modele;
  const nue = Object.keys(m.racine.faces)[0]!;

  expect(m.racine.occurrences[parent.occurrence]!.definition).toBe(m.racine.occurrences[seconde]!.definition);
  expect(metre(m, { portee: "tout" }).total.faces).toBeCloseTo(32, 9);
  expect(aireMetree(m, "materiau", [face], [parent.occurrence, enfant.occurrence])).toEqual({ aire: 6, nombre: 1 });
  expect(aireMetree(m, "materiau", [face], [seconde, enfant.occurrence])).toEqual({ aire: 24, nombre: 1 });
  expect(aireMetree(m, "materiau", [nue])).toEqual({ aire: 2, nombre: 1 });
  expect(aireMetree(m, "selection", [face], [seconde, enfant.occurrence])).toEqual({ aire: 24, nombre: 1 });

  const n = nomenclaturesMetre(m, { portee: { portee: "tout" } });
  expect(n.matieres.map((l) => [l.materiau,l.surface,l.faces.length,l.objets.length]).sort()).toEqual([[null,2,1,1],["ma",6,1,1],["mb",24,1,1]].sort());
  const chemins = n.matieres.flatMap((l) => l.faces.map((f) => cleFaceMetre(f.id,f.chemin)));
  expect(new Set(chemins).size).toBe(3);
  expect(n.composants[0]?.occurrences.map((o) => o.id)).toEqual([parent.occurrence, seconde]);
  const sel = nomenclaturesMetre(m, { portee:{portee:"selection",ids:[face],chemin:[seconde,enfant.occurrence]} });
  expect(sel.matieres.map((l) => [l.materiau,l.surface])).toEqual([["mb",24]]);
  const visible = geometrieVisible(m,{chemin:[seconde,enfant.occurrence],masquerReste:true,avecCheminsOccurrences:true});
  const filtre = nomenclaturesMetre(m, {
    portee:{portee:"tout"},visibles:true,
    facesVisibles:new Set(visible.faces.map((f)=>cleFaceMetre(f.id,f.cheminOccurrence ?? []))),
    occurrencesVisibles:new Set(visible.faces.flatMap((f)=>(f.cheminOccurrence ?? []).map((_,i)=>cleOccurrenceMetre(f.cheminOccurrence!.slice(0,i+1))))),
  });
  expect(filtre.matieres.map((l)=>[l.materiau,l.surface])).toEqual([["mb",24]]);
  expect(filtre.composants[0]?.occurrences.map((o) => o.id)).toEqual([seconde]);
  const surcharge = peindreFaces(m, [face], "mb", { dans: enfant.occurrence }).modele;
  expect(aireMetree(surcharge, "materiau", [face], [parent.occurrence, enfant.occurrence])).toEqual({ aire: 30, nombre: 2 });
  expect(aireMetree(surcharge, "materiau", [nue])).toEqual({ aire: 2, nombre: 1 });
});


it("F11.2 : groupe plusieurs définitions par code article et distingue absence, texte et nombre", () => {
  const vide = modeleVide();
  const feuilleA = ajouterRectangle(vide,v3(0,0,0),v3(1,0,0),v3(0,2,0)).modele;
  const a = grouper(feuilleA,Object.keys(feuilleA.racine.faces),{genre:"composant",nom:"A"});
  const feuilleB = ajouterRectangle(a.modele,v3(3,0,0),v3(1,0,0),v3(0,2,0)).modele;
  const b = grouper(feuilleB,Object.keys(feuilleB.racine.faces),{genre:"composant",nom:"B"});
  const fa = b.modele.racine.occurrences[a.occurrence]!.definition, fb = b.modele.racine.occurrences[b.occurrence]!.definition;
  const m = {...b.modele, definitions:{...b.modele.definitions,
    [fa]:{...b.modele.definitions[fa]!,description:"Meuble",dynamique:{regles:[],parametres:[{nom:"Code_article",valeur:"S-19"},{nom:"Famille",valeur:"1"}]}},
    [fb]:{...b.modele.definitions[fb]!,dynamique:{regles:[],parametres:[{nom:"SKU",valeur:"S-19"}]}},
  }};
  const p = {portee:{portee:"tout"} as const};
  expect(nomenclaturesMetre(m,p).composants.map((c)=>c.valeur)).toEqual(["A","B"]);
  const code = nomenclaturesMetre(m,{...p,grouper:{genre:"article"}}).composants;
  expect(code).toHaveLength(1);
  expect(code[0]).toMatchObject({valeur:"S-19",definitions:[fa,fb],occurrences:[{id:a.occurrence},{id:b.occurrence}]});
  const attr = nomenclaturesMetre(m,{...p,grouper:{genre:"attribut", nom:"famille"}}).composants;
  expect(attr.map((i)=>i.valeur)).toEqual([1,null]);
  expect(nomenclaturesMetre(m,{...p,grouper:{genre:"description"}}).composants.map((i)=>i.valeur)).toEqual(["Meuble",null]);
  expect(nomenclaturesMetre(m,{...p,grouper:{genre:"description"}}).attributs).toEqual(["Code_article","Famille","SKU"]);
});

it("export CSV UTF-8 protecteur : des champs affichés ne deviennent pas des formules", () => {
  expect(csvNomenclature(["Libellé","Nombre"], [[" =1+1",2],['A;"B"',3]])).toBe("\ufeff\"Libell\u00e9\";\"Nombre\"\r\n\"' =1+1\";\"2\"\r\n\"A;\"\"B\"\"\";\"3\"\r\n");
});
