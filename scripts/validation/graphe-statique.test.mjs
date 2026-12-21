// V03 (21.12.2026) : contenu des morceaux chargés avant le premier objet de l'Atelier. La mesure de la voie D (+653 ms à
// froid sur P.118) venait de tout le modèle Planche (1,5 Mio) importé par le contrat terrain A10, et de zod entré dans
// le morceau d'entrée. Ces gardes suivent les imports statiques depuis le source (voir graphe-statique.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { grapheStatique } from "./graphe-statique.mjs";

const PLANCHE = "packages/sandbox-planche-model/";

test("V03 : l'Atelier n'importe pas statiquement le modèle Planche", () => {
  const graphe = grapheStatique("apps/web/src/modules/atelier/nouveau/AtelierNouveau.tsx");
  assert.ok(graphe.has("apps/web/src/lib/contrats-projet/adaptateur-k1-terrain.ts"), "chemin témoin du contrat A10 absent");
  assert.deepEqual([...graphe].filter((n) => n.startsWith(PLANCHE)), []);
});

test("V03 : le morceau d'entrée n'importe pas zod", () => {
  const graphe = grapheStatique("apps/web/src/main.tsx");
  assert.ok(graphe.has("packages/domain-model/src/index.ts"), "domain-model attendu dans l'entrée");
  assert.equal(graphe.has("npm:zod"), false, "zod atteint depuis apps/web/src/main.tsx");
});
