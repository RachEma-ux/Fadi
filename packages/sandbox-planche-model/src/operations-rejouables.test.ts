import { describe, expect, it } from "vitest";
import { ajouterRectangle, deplacer, grouper, modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { operationRejouable, pivotRelatif } from "./operations-rejouables.js";
import { v3 } from "./vecteur.js";
import { machineParId } from "./outils/index.js";
import { boite, clicVers, saisie, toutSelectionner, touche } from "./outils/essais-modification.js";
import type { ContexteOutil, EvenementOutil } from "./outils/machine.js";

function jouer(id: string, initial: ContexteOutil, ...evenements: EvenementOutil[]) {
  const outil = machineParId(id)!;
  let ctx = initial;
  let r = { etat: outil.initial() } as ReturnType<typeof outil.traiter>;
  for (const ev of evenements) {
    r = outil.traiter(r.etat, ev, ctx);
    ctx = { ...ctx, modele: r.modele ?? ctx.modele, selection: r.selection ?? ctx.selection };
  }
  return r;
}
const contexte = (modele = modeleVide(), selection: readonly string[] = []): ContexteOutil => ({ modele, selection, separateurDecimal: "." });
const sol = () => ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;

describe("F20.1 : opérations décrites par des transitions natives", () => {
  it("déplacer sans coordonnées ni identifiants de cibles", () => {
    const m = boite(1, 1, 1);
    const r = jouer("deplacer", contexte(m, toutSelectionner(m)), clicVers(v3(0, 0, 0), v3(-1, -1, -1)), touche("FlecheDroite"), saisie("5"));
    expect(r.modele).not.toBe(m);
    expect(r.operationRejouable).toEqual({ genre: "deplacer", delta: v3(5, 0, 0) });
  });

  it("rotation et choix d'échelle enregistrent un pivot relatif, jamais le pivot absolu", () => {
    const m = boite(4, 3, 2.7);
    const regarder = v3(1, 1, 1);
    const tourner = (o = 0) => {
      const situe = o ? deplacer(m, toutSelectionner(m), v3(o, 0, 0)).modele : m;
      return jouer("faire-pivoter", contexte(situe, toutSelectionner(situe)),
        touche("FlecheHaut"), clicVers(v3(o, 0, 0), regarder), clicVers(v3(o + 1, 0, 0), regarder), saisie("30"));
    };
    const r = tourner();
    expect(r.operationRejouable).toMatchObject({ genre: "tourner", copie: false, axe: v3(0, 0, 1), pivotRelatif: v3(-2, -1.5, -1.35) });
    expect(tourner(1000).operationRejouable).toEqual(r.operationRejouable);
    const e = jouer("echelle", contexte(m, toutSelectionner(m)), clicVers(v3(4, 3, 2.7), regarder), saisie("2"));
    expect(e.operationRejouable).toMatchObject({ genre: "echelle", facteurs: v3(2, 2, 2), ancreRelative: v3(-2, -1.5, -1.35) });
  });

  it("pousser/tirer, tracer et effacer conservent les données du geste", () => {
    const p = jouer("pousser-tirer", contexte(sol()), clicVers(v3(1, 1, 0)), saisie("2.7"));
    expect(p.operationRejouable).toMatchObject({ genre: "pousser-tirer", distance: 2.7, mode: "normal", faces: "une" });
    const l = jouer("ligne", contexte(), clicVers(v3(100, 100, 0)), clicVers(v3(103, 100, 0)));
    expect(l.operationRejouable).toEqual({ genre: "ligne", delta: v3(3, 0, 0), ancrage: { genre: "depart-fourni" } });
    const gomme = jouer("gomme", contexte(sol()), clicVers(v3(2, 0.001, 0)));
    expect(gomme.operationRejouable).toEqual({ genre: "effacer", cible: "trait" });
  });

  it("peinture et balise gardent le catalogue, mais refusent de décrire une propagation générale", () => {
    const m = modifierAnnotations(sol(), (a) => {
      a.materiaux.ma = { id: "ma", nom: "Brun", couleur: "#8b5a2b" };
      a.balises.ba = { id: "ba", nom: "Murs", couleur: "#123456", visible: true };
    }).modele;
    const groupe = grouper(m, toutSelectionner(m), { genre: "composant", nom: "Mur" }).modele;
    const sur = clicVers(v3(2, 1, 0));
    const ctx = { ...contexte(m), materiauCourant: "ma" };
    const ctx2 = { ...contexte(groupe), baliseCourante: "ba" };
    expect(jouer("peinture", ctx, sur).operationRejouable).toEqual({ genre: "peindre", materiau: "ma", cible: "face" });
    const partout = jouer("peinture", ctx, touche("Maj"), sur);
    expect(partout.modele).toBeDefined();
    expect(partout.operationRejouable).toBeNull();
    expect(jouer("balise", ctx2, sur).operationRejouable).toEqual({ genre: "baliser", balise: "ba" });
    expect(jouer("balise", ctx2, touche("Ctrl"), sur).operationRejouable).toBeNull();
  });

  it("refuse les traces invalides sans essai d'interprétation implicite", () => {
    expect(pivotRelatif(v3(3, 2, 1), null)).toBeNull();
    expect(operationRejouable({ genre: "copier", delta: v3(1, 0, 0), reseau: { copies: -1 } })).toBeNull();
    expect(operationRejouable({ genre: "echelle", ancreRelative: v3(0, 0, 0), facteurs: v3(2, 0, 2), axes: "contexte" })).toBeNull();
    expect(operationRejouable({ genre: "deplacer", delta: v3(Infinity, 0, 0) })).toBeNull();
  });
});
