// Hôte de recette hors du produit (Compute Engine, lot B8.2c) : le vrai volet Documents de l'Atelier sur le P.118 natif
// du dépôt, lectures HTTP interceptées par Playwright ; `window.__outils` donne le rendu direct (même code pur, fil
// principal) pour la comparaison.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import {
  appliquerLot, composerFeuille, CONTRAT_COMMANDES, genererVue, importerModeleNatif, paramsDeDefinition, pt, svgVue,
  type Commande, type JeuNatif, type ParamsFeuille,
} from "@parcours/atelier-model";
import JEU from "../../api/src/data/examples/p118-native-model.json";
import { Documents } from "../src/modules/atelier/nouveau/documents/Documents";
import "../src/style.css";
import "../src/modules/atelier/nouveau/atelier-nouveau.css";

const REVISION = 12;
const PROJET = { nom: "Escalier B et mezzanine", code: "P.118" };
const COMMANDES: Commande[] = [
  { type: "vue.creer", params: { id: "v-plan", type: "plan", titre: "Plan du RDC", echelle: 200, niveauId: "rdc" } },
  { type: "vue.creer", params: { id: "v-facade", type: "facade", titre: "Façade sud", echelle: 200, orientation: "sud" } },
  { type: "vue.creer", params: { id: "v-coupe", type: "coupe", titre: "Coupe AA", echelle: 200, ligneA: pt(-30, 5), ligneB: pt(30, 5) } },
  { type: "feuille.creer", params: { id: "f-a3", titre: "Plan et façade", numero: "A-101", format: "A3", orientation: "paysage", vues: [{ vueId: "v-plan", x: 120, y: 170 }, { vueId: "v-facade", x: 300, y: 200 }] } },
];
const etat = appliquerLot(importerModeleNatif(JEU as unknown as JeuNatif).modele, { requestId: "b82c", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "B8.2c", commands: COMMANDES }).etat;

const w = window as unknown as { __outils: object };
w.__outils = {
  svgVue: (id: string) => svgVue(genererVue(etat, paramsDeDefinition(etat.definitions[id]!), id), REVISION),
  empreinteVue: (id: string) => genererVue(etat, paramsDeDefinition(etat.definitions[id]!), id).empreinte,
  empreinteFeuille: (id: string) => composerFeuille(etat, etat.definitions[id]!.params as unknown as ParamsFeuille, REVISION, PROJET, id).empreinte,
};
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
createRoot(document.body.appendChild(document.createElement("main"))).render(
  <QueryClientProvider client={client}>
    <Documents projectId="projet-recette" code={PROJET.code} nomProjet={PROJET.nom} etat={etat} revision={REVISION} readOnly niveauId="rdc" onCommandes={() => undefined} />
  </QueryClientProvider>,
);
