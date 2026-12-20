import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { modeleVide, v3, ajouterScenes } from "@parcours/sandbox-planche-model";
import { LotScenes, type ActionsLotsScenes } from "./lot-scenes-ui";
import { ListeMesScenes, type ActionsListeScenes } from "./liste-scenes";

const vue = { nom: "Vue courante", position: v3(4, 8, 6), cible: v3(0, 0, 0), projection: "parallele" as const, champDeVision: 50 };
const lots: ActionsLotsScenes = {
  preparerCreation: (_s, n) => Array.from({ length: n }, () => vue),
  noms: () => false,
  propager: () => false,
};

it("affiche dans Mes scènes les noms proposés avant confirmation, et le refus de doublon", () => {
  const m = ajouterScenes(modeleVide(), [{ ...vue, nom: "Façade 2" }]).modele;
  const html = renderToStaticMarkup(createElement(LotScenes, { modele: m, active: null, actions: lots }));
  expect(html).toContain("data-planche-scenes-lot-apercu");
  expect(html).toContain("Façade 1");
  expect(html).toContain("Façade 2");
  expect(html).toContain("Un nom existe déjà");
  expect(html).toMatch(/<button[^>]+data-planche-scenes-lot-appliquer="true"[^>]+disabled=""/);
});

it("ne propose pas les batchs sur une Planche en lecture seule", () => {
  const vide = () => {};
  const actions: ActionsListeScenes = { appliquer: vide, renommer: vide, dupliquer: vide, supprimer: vide, creerDossier: vide,
    supprimerDossier: vide, deplacer: vide, decaler: vide, lots };
  const props = { modele: modeleVide(), lecture: true, active: null, edition: null, onEdition: vide, actions };
  const html = renderToStaticMarkup(createElement(ListeMesScenes, props));
  expect(html).not.toContain("data-planche-scenes-lot=");
  expect(renderToStaticMarkup(createElement(ListeMesScenes, { ...props, lecture: false }))).toContain("data-planche-scenes-lot=");
});
