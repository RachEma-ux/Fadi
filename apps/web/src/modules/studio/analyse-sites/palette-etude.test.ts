import { describe, expect, it } from "vitest";
import { couleursInitiales, ouvrirPalette, reduirePalette } from "./palette-etude";
import registre from "./registre-gde.json";

describe("Colorgram Studio 05", () => {
  it("applique seulement les rôles déverrouillés et garde les instantanés indépendants", () => {
    const init = ouvrirPalette(couleursInitiales);
    const verrou = reduirePalette(init, {type:"verrou", role:"Bâti"});
    const couleurs = { Bâti:"#010101", Eau:"#111111" };
    const applique = reduirePalette(verrou, {type:"appliquer", couleurs});
    expect(applique.couleurs).toEqual({...couleursInitiales, Eau:"#111111"});
    expect(init.couleurs).toEqual(couleursInitiales);
    const annule = reduirePalette(applique, {type:"annuler"});
    expect(annule.couleurs).toEqual(couleursInitiales);
    expect(reduirePalette(annule, {type:"retablir"}).couleurs).toEqual(applique.couleurs);
    const divergent = reduirePalette(annule, {type:"appliquer", couleurs:{Eau:"#222222"}});
    expect(divergent.apres).toHaveLength(0);
  });
  it("borne l’historique et vide l’historique en ouvrant une autre étude", () => {
    let etat = ouvrirPalette(couleursInitiales);
    for(let i=0;i<50;i++) etat=reduirePalette(etat,{type:"appliquer",couleurs:{Eau:"#"+i.toString(16).padStart(6,"0")}});
    expect(etat.avant).toHaveLength(40);
    etat=reduirePalette(etat,{type:"ouvrir",couleurs:couleursInitiales});
    expect(etat.avant).toHaveLength(0);
    expect(etat.apres).toHaveLength(0);
  });
  it("limite la collection à 20 noms non vides de 60 caractères maximum", () => {
    let etat=ouvrirPalette(couleursInitiales);
    for(const nom of [" ", "a".repeat(61)]) expect(reduirePalette(etat,{type:"sauver",nom})).toBe(etat);
    for(let i=0;i<21;i++) etat=reduirePalette(etat,{type:"sauver",nom:"Palette "+i});
    expect(etat.personnelles).toHaveLength(20);
  });
  it("conserve les 36 qualifications de l’audit et leurs limites", () => {
    expect(new Set(registre.map(f=>f.famille)).size).toBe(36);
    expect(registre.every(f=>f.prerequis && f.producteur && f.preuve)).toBe(true);
    expect(registre[0]?.qualification).toMatch(/^IC/);
  });
});
