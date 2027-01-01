import { describe, expect, it, vi } from "vitest";
vi.mock("../db/client.js", () => ({ pool: { query: vi.fn() } }));
import { compilerGraphe, generateurGraphe, modeleVide, validerGraphe, validerScript } from "@parcours/atelier-model";
import { FORMES } from "./position-formes.js";
import { sansPosition } from "./position-projet.js";
import { PROPRIETE_MASQUEE } from "./position-proprietes.js";

const TEXTE = "Face à la mairie", lire = <T>(v: T, fichier = "atelier-automatisation.ts") => sansPosition(v, [], FORMES[fichier]) as T;
const script = (notes: string) => validerScript({
  id: "pose", nom: "Pose", parametres: [{ nom: "note", libelle: "Note", type: "chaine", defaut: TEXTE }, { nom: "nom", libelle: "Nom", type: "chaine", defaut: "Salle" }, { nom: "n", libelle: "Rang", type: "entier", defaut: 3 }],
  commandes: [{ type: "piece.creer", params: { nom: "$nom", notes } }],
});
const graphe = validerGraphe({
  id: "pose", nom: "Pose", description: "", version: 1,
  noeuds: [
    { id: "a", type: "parametre", nom: "note", libelle: "Note = lieu", typeParametre: "chaine", defaut: TEXTE, x: 0, y: 0 }, { id: "b", type: "parametre", nom: "nom", libelle: "Nom", typeParametre: "chaine", defaut: "Salle", x: 0, y: 1 },
    { id: "c", type: "commande", commande: { type: "piece.creer", params: { nom: "$nom", notes: "Vue : {note}" } }, x: 1, y: 0 },
  ],
  liens: [{ de: "a", a: "c" }, { de: "b", a: "c" }],
});

describe("textes qui alimentent une phrase libre", () => {
  it.each(["$note", "Vue : {note}"])("script, note écrite « %s » : la valeur proposée est masquée, les autres restent", (notes) => {
    for (const lu of [lire({ projet: [script(notes)] }).projet[0]!, lire({ versions: [{ version: 1, script: script(notes) }] }).versions[0]!.script]) expect(lu.parametres.map((p) => p.defaut)).toEqual([PROPRIETE_MASQUEE, "Salle", 3]);
  });
  it("un paramètre qu'aucune phrase ne cite garde sa valeur", () => {
    expect(lire({ projet: [script("$autre")] }).projet[0]!.parametres[0]!.defaut).toBe(TEXTE);
  });
  it("graphe : bibliothèque, modèle et journal", () => {
    const params = { noeuds: graphe.noeuds, liens: graphe.liens };
    const lus = [lire({ projet: [graphe] }), lire({ modele: { definitions: { pose: { id: "pose", classe: "graphe", params } } } }, "atelier-commands.ts"), lire({ entrees: [{ commands: [{ type: "graphe.definir", params: graphe }] }] }, "atelier-commands.ts")];
    for (const lu of lus) expect(JSON.stringify(lu)).not.toContain("mairie");
    expect(lus[0]).toMatchObject({ projet: [{ noeuds: [{ defaut: PROPRIETE_MASQUEE }, { defaut: "Salle" }, {}] }] });
  });
  it("proposition d'un graphe : la ligne qui rappelle la valeur proposée est masquée, les autres restent", () => {
    expect(compilerGraphe(graphe).parametres).toHaveLength(2);
    const g = generateurGraphe(graphe, {}).proposer("", modeleVide(), { niveauId: null })!;
    expect(lire({ commandes: g.commandes, hypotheses: g.hypotheses }).hypotheses.map((h) => h.texte)).toEqual([`Note = lieu = ${PROPRIETE_MASQUEE}`, "Nom = Salle"]);
  });
});
