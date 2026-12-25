import { describe, expect, it } from "vitest";
import { apercuPropositionAgent, type EtatTraitAgent } from "./agents-apercu.js";
import { bilanEntre } from "./agents-planche.js";
import { simulerPropositionAgent } from "./agents-propositions.js";
import { ajouterRectangle, modeleVide, type Modele } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
const face = Object.keys(m.racine.faces)[0]!, aretes = Object.keys(m.racine.aretes);
const simuler = (action: string, params: Record<string, unknown>, x: Modele = m) => {
  const r = simulerPropositionAgent(x, 1, { versionBase: 1, portee: { genre: "selection", ids: [face, ...aretes] }, demande: "Essai", proposition: { contrat: "planche-actions/1", nom: "Essai", actions: [{ action, params }] } });
  if (!r.ok) throw new Error(r.raison);
  return r;
};
const lire = (avant: Modele, apres: Modele, bilan = bilanEntre(avant.racine, apres.racine)) => {
  const a = apercuPropositionAgent(avant, apres, bilan);
  if (a.etat !== "evalue") throw new Error(a.motif);
  return { ...a, de: (etat: EtatTraitAgent) => a.traits.find((t) => t.etat === etat)!.segments };
};

describe("PLA-039 — aperçu d'une proposition Planche", () => {
  it("[+] face déplacée : nouvelle place, place d'avant ; le modèle lu n'est pas touché", () => {
    const copie = JSON.stringify(m), r = simuler("deplacer", { elements: face, vecteur: [10, 0, 0] });
    const a = lire(m, r.modele, r.bilan);
    expect(Math.min(...a.de("modifie").flat().map((p) => p.x))).toBe(10);
    expect(Math.max(...a.de("avant").flat().map((p) => p.x))).toBe(4);
    expect(a.de("inchange")).toEqual([]);
    expect(JSON.stringify(m)).toBe(copie);
  });
  it("[+] un déplacement vertical ne se voit pas de dessus : l'objet reste marqué modifié, sans place d'avant", () => {
    const r = simuler("deplacer", { elements: face, vecteur: [0, 0, 2] }), a = lire(m, r.modele, r.bilan);
    expect(a.de("modifie").length).toBeGreaterThan(0);
    expect(a.de("avant")).toEqual([]);
  });
  it("[+] créé et supprimé ; ce qui ne change pas reste au fond", () => {
    const deux = ajouterRectangle(m, v3(20, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
    expect(lire(m, deux).de("cree").length).toBe(8); // quatre arêtes et le contour de la face
    expect(lire(m, deux).de("inchange")).toHaveLength(4);
    expect(lire(deux, m).de("supprime")).toHaveLength(8);
  });
  it("[−] un élément masqué par la proposition est nommé, pas dessiné", () => {
    const apres: Modele = { ...m, racine: { ...m.racine, aretes: { ...m.racine.aretes, [aretes[0]!]: { ...m.racine.aretes[aretes[0]!]!, masquee: true } } } };
    const a = lire(m, apres);
    expect(a.nonDessines).toEqual([aretes[0]]);
    expect(a.de("avant")).toHaveLength(1);
  });
});
