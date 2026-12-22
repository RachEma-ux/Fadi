import { describe, expect, it } from "vitest";
import { type EtatScene, type Modele, type Scene, ajouterNiveau, ajouterRectangle, effacerEntites, modeleVide, modifierAnnotations, v3 } from "@parcours/sandbox-planche-model";
import { memeDessin, memeDessinPourScene } from "./dessin-vignette";

const vue: Scene = { id: "s1", nom: "Vue 1", position: v3(12, -12, 10), cible: v3(3, 2, 0), champDeVision: 35, projection: "perspective" };
const base = modifierAnnotations(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(6, 0, 0), v3(0, 4, 0)).modele, (a) => {
  a.scenes.s1 = vue;
  a.balises.b1 = { id: "b1", nom: "Toiture", visible: true } as (typeof a.balises)[string];
}).modele;
const relu = (m: Modele): Modele => JSON.parse(JSON.stringify(m)) as Modele;

describe("dessin d'une vignette", () => {
  it("relu du serveur, le dessin est un autre objet au même contenu", () => {
    expect(memeDessin(base, relu(base))).toBe(true);
  });

  it("une face ajoutée, supprimée ou un niveau ajouté changent l'image", () => {
    const autre = ajouterRectangle(base, v3(10, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    expect(memeDessin(base, autre)).toBe(false);
    expect(memeDessin(autre, effacerEntites(autre, [Object.keys(autre.racine.faces)[0]!]).modele)).toBe(false);
    const niveau = ajouterNiveau(base, { nom: "Étage", altitude: 3, hauteur: 3 });
    if (!("modele" in niveau)) throw new Error("niveau");
    expect(memeDessin(base, niveau.modele)).toBe(false);
  });

  it("une scène ajoutée, renommée ou rangée ne périme pas les autres", () => {
    const m = modifierAnnotations(base, (a) => {
      a.scenes.s1 = { ...vue, nom: "Entrée", dossier: "d1" };
      a.scenes.s2 = { ...vue, id: "s2" };
      a.reglages = { ...a.reglages!, dossiersScenes: [{ id: "d1", nom: "Façades" }] };
    }).modele;
    expect(memeDessin(base, m)).toBe(true);
  });

  it("une balise masquée périme la scène qui la suit, pas celle qui a son propre état", () => {
    const m = modifierAnnotations(base, (a) => { a.balises.b1 = { ...a.balises.b1!, visible: false }; }).modele;
    const etat: EtatScene = { balisesVisibles: ["b1"], plansActifs: [], masques: [] } as unknown as EtatScene;
    expect(memeDessinPourScene(base, m, vue)).toBe(false);
    expect(memeDessinPourScene(base, m, { ...vue, etat })).toBe(true);
  });
});
