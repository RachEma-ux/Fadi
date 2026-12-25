/** Accords de « commande » : chaque texte composé se lit en anglais, au singulier comme au pluriel. */
import { expect, it } from "vitest";
import dico from "./en.json";
import { Traducteur } from "./traduire";

const en = new Traducteur(dico as Record<string, string>);
const CAS: [string, string][] = [
  ["Script valide : 1 commande avec les valeurs par défaut.", "Valid script: 1 command with the default values."],
  ["Script valide : 2 commandes avec les valeurs par défaut.", "Valid script: 2 commands with the default values."],
  ["Graphe valide : 3 nœuds, 1 lien ; 0 commande avec les valeurs par défaut.", "Valid graph: 3 nodes, 1 link; 0 commands with default values."],
  ["Graphe « Essai Z » v1 : 6 commandes, 1 règle tenue.", "Graph “Essai Z” v1: 6 commands, 1 rule met."],
  ["Graphe « Essai Z » v2 : 4 commandes dont 1 génération d'ontologie, 3 règles tenues.", "Graph “Essai Z” v2: 4 commands including 1 ontology generation, 3 rules met."],
  ["Séquence de 12 commandes", "Sequence of 12 commands"],
  ["Essai 1 : 1 commande", "Attempt 1: 1 command"],
  ["Essai 2 : 14 commandes", "Attempt 2: 14 commands"],
  [", valide", ", valid"],
  [" — 1 commande : ", " — 1 command: "],
  [" — 7 commandes : ", " — 7 commands: "],
  ["0 élément touché", "0 elements affected"],
  ["1 commande reportée sur la nouvelle version courante. Vérifiez le dessin, puis enregistrez.", "1 command carried over onto the new current version. Check the drawing, then save."],
  ["Enregistrement partiel : 1 lot sur 2 enregistré, la suite est refusée. 1 commande non envoyée reste en attente dans le brouillon, sur la dernière révision enregistrée.",
    "Partial save: 1 of 2 batches saved, the rest was refused. 1 unsent command remains pending in the draft, on the last saved revision."],
  ["Enregistrement partiel : 2 lots sur 3 enregistrés, puis une autre révision est devenue la version courante. Les 101 commandes non envoyées restent dans ce brouillon, sur votre dernière révision enregistrée ; recharger la version serveur les perdra.",
    "Partial save: 2 of 3 batches saved, then another revision became the current version. The 101 unsent commands remain in this draft, on your last saved revision; reloading the server version will lose them."],
];
it.each(CAS)("%s", (fr, attendu) => { expect(en.traduire(fr)).toBe(attendu); });
it("aucun « commande(s) » ne reste au dictionnaire, sauf les explications de graphes déjà enregistrées", () => {
  expect(Object.keys(dico).filter((k) => k.includes("commande(s)")).every((k) => k.startsWith("Graphe « {0} » v{1}"))).toBe(true);
});
