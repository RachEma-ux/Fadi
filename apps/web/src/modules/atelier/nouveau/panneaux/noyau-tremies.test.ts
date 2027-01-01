/** Niveau traversé sans trémie (PL2-013) : la première cause est nommée ; seul un sommet répété se corrige d'ici. */
import { appliquerLot, CONTRAT_COMMANDES, detailsTrousDalles, modeleVide, m, pt, type ModeleAtelier } from "@parcours/atelier-model";
import { describe, expect, it } from "vitest";
import { niveauSansTremie } from "./noyau-tremies";

const carre = (a: number, b: number) => [pt(a, a), pt(b, a), pt(b, b), pt(a, b)];
function modele(contour: ReturnType<typeof carre> | null, trous: ReturnType<typeof carre>[] = [carre(2, 3)]): ModeleAtelier {
  const etat = modeleVide();
  etat.niveaux = { n: { id: "n", nom: "Mezzanine", elevation: 0, hauteur: 3, ordre: 0 } };
  if (contour) etat.objets = { d: { id: "d", classe: "dalle", niveauId: "n", definitionId: null, calqueId: null, groupeId: null, phase: null, proprietes: {}, params: { nom: "D", contour, trous, epaisseur: m(0.2), decalageBase: m(0) } } } as unknown as ModeleAtelier["objets"];
  return etat;
}
const lire = (etat: ModeleAtelier, reliees = new Set<string>()) => niveauSansTremie(etat, "n", detailsTrousDalles(etat), reliees);

describe("niveau traversé sans trémie", () => {
  it("un sommet répété qui empêche la lecture se retire", () => {
    const [a, b, c, d] = carre(0, 10);
    const etat = modele([a!, b!, { ...b! }, c!, d!]);
    const illisible = (e: ModeleAtelier) => niveauSansTremie(e, "n", detailsTrousDalles(e).map((l) => ({ ...l, aireBrute: null })), new Set());
    const s = illisible(etat);
    expect([s.niveauNom, s.raison, s.correction?.verrou]).toEqual(["Mezzanine", "Le contour de la dalle répète un sommet.", false]);
    expect(s.correction?.retombee).toBe(false);
    const avec = { ...etat, objets: { d: { ...etat.objets["d"]!, params: { ...etat.objets["d"]!.params, retombee: { largeur: m(0.2), hauteur: m(0.3) } } } } } as ModeleAtelier;
    expect(illisible(avec).correction?.retombee).toBe(true);
    const r = appliquerLot(etat, { requestId: "e", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "essai", commands: [s.correction!.commande] });
    expect((r.etat.objets["d"]!.params as { contour: unknown[] }).contour).toHaveLength(4);
    expect(detailsTrousDalles(r.etat).flatMap((l) => l.trous).every((t) => !t.anomalies.length)).toBe(true);
  });
  it("un sommet répété mais lu une seule fois n'est pas donné pour cause", () => {
    const [a, b, c, d] = carre(0, 10);
    const etat = modele([a!, b!, { ...b! }, c!, d!]);
    expect(detailsTrousDalles(etat)[0]!.sommetsRepetes).toBe(1);
    expect([lire(etat).raison, lire(etat).correction]).toEqual(["Aucun vide de la dalle n'est dans la gaine.", null]);
  });
  it("tout autre défaut est nommé, sans correction", () => {
    const [a, b, c, d] = carre(0, 10);
    const cas: [ModeleAtelier, string][] = [
      [modele(null), "Aucune dalle à ce niveau."],
      [modele(carre(0, 10), []), "Les dalles de ce niveau n'ont aucun vide."],
      [modele([a!, c!, b!, d!]), "Le contour de la dalle se croise. À corriger dans le plan."],
      [modele(carre(0, 10), [carre(8, 12)]), "Un vide sort du contour de la dalle. À corriger dans le plan."],
      [modele(carre(0, 10), [carre(2, 4), carre(3, 5)]), "Deux vides de la dalle se recouvrent. À corriger dans le plan."],
      [modele(carre(0, 10)), "Aucun vide de la dalle n'est dans la gaine."],
    ];
    for (const [etat, raison] of cas) expect([lire(etat).raison, lire(etat).correction]).toEqual([raison, null]);
  });
  it("une trémie déjà reliée à un autre noyau est dite", () => {
    const etat = modele(carre(0, 10));
    const t = detailsTrousDalles(etat)[0]!;
    expect(lire(etat, new Set([JSON.stringify([t.dalleId, t.trous[0]!.empreinteContour])])).raison).toBe("La trémie est déjà reliée à un autre noyau.");
  });
});
