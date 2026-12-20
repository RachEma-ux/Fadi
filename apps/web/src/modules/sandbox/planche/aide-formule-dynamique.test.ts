import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect,it } from "vitest";
import { creerGroupeDepuisFaces, definirDynamique, grapheFormulesDynamiques, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import { GrapheFormules } from "./aide-formule-dynamique";
import { PanneauDynamique } from "./panneau-dynamique";

it("signale le cycle avant les liens, dont les deux colonnes se replient",()=>{
  const g=grapheFormulesDynamiques({objets:[],projet:["Référence"],regles:[],parametres:[
    {nom:"Alpha",valeur:"=Beta"},{nom:"Beta",valeur:"=Alpha+Projet!Référence"},
  ]});
  const vue=renderToStaticMarkup(createElement(GrapheFormules, { graphe: g }));
  expect(vue.indexOf("data-planche-graphe-cycles")).toBeLessThan(vue.indexOf("data-planche-graphe-lien"));
  expect(vue).toContain("Projet!Référence");
  expect(vue).toContain("minmax(0,1fr) auto minmax(0,1fr)");
});

it("branche l’aide dans le vrai panneau dynamique et conserve l’édition groupée en lecture seule",()=>{
  const racine=creerGroupeDepuisFaces(modeleVide(),[[[v3(0,0,0),v3(1,0,0),v3(0,1,0)]]],{genre:"composant"});
  const a=definirDynamique(racine.modele,racine.definition,{parametres:[
    {nom:"Largeur",valeur:"1 m",option:{libelle:"Largeur"}},{nom:"Moitie",valeur:"=Largeur/2"},
  ],regles:[]});
  expect(a.erreurs).toEqual([]);
  const props={modele:a.modele,definition:racine.definition,erreurs:[],lecture:true,onDefinir:()=>{},onOption:()=>{},
    executer:()=>{},disponibilite:()=>({disponible:false,motif:null}),affichage:{unite:undefined,separateur:"," as const},onOptionGroupe:()=>{}};
  const seul=renderToStaticMarkup(createElement(PanneauDynamique, { ...props, groupe: null }));
  expect(seul).toContain('data-planche-aide-formule="parametre"');
  expect(seul).toContain('data-planche-dynamique-valeur=""');
  expect(seul).toContain('data-planche-graphe-lien="true"');
  expect(seul).toContain('data-planche-dynamique-option="Largeur"');
  const groupe=renderToStaticMarkup(createElement(PanneauDynamique, { ...props, groupe: { definitions: [racine.definition], composants: 2 } }));
  expect(groupe).toContain('data-planche-dynamique="groupe"');
  expect(groupe).not.toContain('data-planche-aide-formule');
  expect(groupe).toContain('data-planche-dynamique-option="Largeur"');
});
