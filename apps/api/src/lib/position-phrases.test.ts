import { describe, expect, it, vi } from "vitest";
vi.mock("../db/client.js", () => ({ pool: { query: vi.fn() } }));
import { generateurGraphe, GRAPHES_INTEGRES, modeleVide, SCRIPTS_INTEGRES, validerGraphe, validerScript, type Commande } from "@parcours/atelier-model";
import { FORMES } from "./position-formes.js";
import { sansPosition } from "./position-projet.js";
import { PROPRIETE_MASQUEE } from "./position-proprietes.js";

const TEXTE = "Face à la mairie", lire = <T>(v: T, fichier = "atelier-automatisation.ts") => sansPosition(v, [], FORMES[fichier]) as T;
const script = (commande: Commande, defaut: string | number = TEXTE) => validerScript({
  id: "pose", nom: "Pose", parametres: [{ nom: "note", libelle: "Note", type: "chaine", defaut }, { nom: "n", libelle: "Rang", type: "entier", defaut: 3 }, { nom: "l", libelle: "Long", type: "longueur", defaut: TEXTE }, { nom: "z", libelle: "Sans", type: "chaine" }], commandes: [commande],
});
const graphe = (defaut: string | number = TEXTE, fin = 1) => validerGraphe({
  id: "pose", nom: "Pose", description: "", version: 1,
  noeuds: [
    { id: "a", type: "parametre", nom: "note", libelle: "Note = lieu", typeParametre: "chaine", defaut, x: 0, y: 0 }, { id: "b", type: "parametre", nom: "n", libelle: "Rang", typeParametre: "entier", defaut: 3, x: 0, y: 1 },
    { id: "k", type: "calcul", nom: "k", expression: "n * 2", x: 1, y: 1 }, { id: "s", type: "serie", variable: "i", de: 1, a: fin, x: 1, y: 2 },
    { id: "c", type: "commande", commande: { type: "piece.creer", params: { nom: "S", notes: "Vue : {note}" } }, x: 2, y: 0 },
  ],
  liens: [{ de: "a", a: "c" }, { de: "b", a: "k" }, { de: "s", a: "c" }],
});

describe("valeurs proposées d'un script ou d'un graphe", () => {
  it.each<[string, Commande]>([
    ["une note", { type: "piece.creer", params: { nom: "S", notes: "$note" } }],
    ["un texte composé", { type: "piece.creer", params: { nom: "S", notes: "Vue : {note}" } }],
    ["une propriété libre", { type: "propriete.definir", params: { id: "p", nom: "Remarque", valeur: "$note" } }],
    ["un autre graphe", { type: "graphe.definir", params: { noeuds: [{ type: "parametre", typeParametre: "chaine", defaut: "$note" }] } }],
    ["nulle part", { type: "piece.creer", params: { nom: "S" } }],
  ])("script, texte qui va dans %s : masqué ; un nombre demandé comme nombre reste, une absence aussi", (_cas, commande) => {
    for (const d of [TEXTE, "0612345678", 612345678]) for (const lu of [lire({ projet: [script(commande, d)] }).projet[0]!, lire({ versions: [{ version: 1, script: script(commande, d) }] }).versions[0]!.script])
      expect(lu.parametres.map((p) => p.defaut)).toEqual([PROPRIETE_MASQUEE, 3, PROPRIETE_MASQUEE, undefined]);
  });
  it("graphe : bibliothèque, modèle et journal", () => {
    const g = graphe(), params = { noeuds: g.noeuds, liens: g.liens };
    const lus = [lire({ projet: [g] }), lire({ modele: { definitions: { pose: { id: "pose", classe: "graphe", params } } } }, "atelier-commands.ts"), lire({ entrees: [{ commands: [{ type: "graphe.definir", params: g }] }] }, "atelier-commands.ts")];
    for (const lu of lus) expect(JSON.stringify(lu)).not.toContain("mairie");
    expect(lus[0]).toMatchObject({ projet: [{ noeuds: [{ defaut: PROPRIETE_MASQUEE }, { defaut: 3 }, {}, {}, {}] }] });
  });
  it.each([[TEXTE, 1], ["0612345678", 1], [612345678, 1], [TEXTE, 0], ["0612345678", 0]])("proposition, valeur %s et série de 1 à %i : chaque ligne perd sa valeur, sauf un calcul", (defaut, fin) => {
    const p = generateurGraphe(graphe(defaut, fin), {}).proposer("", modeleVide(), { niveauId: null })!;
    expect(p.commandes).toHaveLength(fin);
    expect(lire({ commandes: p.commandes, hypotheses: p.hypotheses }).hypotheses.map((h) => h.texte)).toEqual([`Note = ${PROPRIETE_MASQUEE}`, `Rang = ${PROPRIETE_MASQUEE}`, "k = 6"]);
  });
  it("les scripts et les graphes de Fadi se lisent sans perte", () => {
    expect(lire({ integres: SCRIPTS_INTEGRES }).integres.map((s) => s.parametres)).toEqual(SCRIPTS_INTEGRES.map((s) => s.parametres));
    expect(lire({ integres: GRAPHES_INTEGRES }).integres.map((g) => g.noeuds.map((n) => ("defaut" in n ? n.defaut : null)))).toEqual(GRAPHES_INTEGRES.map((g) => g.noeuds.map((n) => ("defaut" in n ? n.defaut : null))));
  });
});
