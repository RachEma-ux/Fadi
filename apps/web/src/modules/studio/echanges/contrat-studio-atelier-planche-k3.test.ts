import { describe, expect, it } from "vitest";
import { FORMAT_K3, lireContratK3, type ContratK3, type DecisionK3 } from "./contrat-studio-atelier-planche-k3";

const source = { projet: "p1", etude: "s1", variante: "v1", revision: "r1" };
const cible = { origine: "planche", id: "modele1", revision: 0 } as const;
const d: DecisionK3 = { id: "d1", etat: "approuvee", source, cible, empreinte: "a".repeat(64),
  programme: [{ id: "p", texte: "Ajouter une entrée" }], contraintes: [{ id: "c", texte: "Ne pas modifier le nord" }],
  recommandations: [{ id: "r", texte: "Examiner une autre variante" }] };
const { id, etat: _etat, ...contenu } = d;
const c: ContratK3 = { format: FORMAT_K3, decision: id, ...contenu };
const porte = { projetStudio: "p1", cible };

describe("K3 : seul le contenu Studio effectivement approuvé", () => {
  it("aller-retour exact, aucune fusion entre catégories", () => {
    const resultat = lireContratK3(JSON.parse(JSON.stringify(c)), porte, d);
    expect(resultat).toEqual({ ok: true, contrat: c });
    expect(resultat.ok && resultat.contrat.programme).not.toBe(c.programme);
  });
  it("refuse format inconnu, autre projet et révision cible de type différent", () => {
    expect(lireContratK3({ ...c, format: "studio-vers-atelier-planche/2" }, porte, d)).toMatchObject({ erreur: "format-inconnu" });
    expect(lireContratK3(c, { ...porte, projetStudio: "autre" }, d)).toMatchObject({ erreur: "portee-interdite" });
    expect(lireContratK3({ ...c, cible: { ...cible, revision: "0" } }, porte, d)).toMatchObject({ erreur: "portee-interdite" });
  });
  it("refuse décision absente ou périmée et texte modifié même si son hash annoncé est intact", () => {
    expect(lireContratK3(c, porte, null)).toMatchObject({ erreur: "decision-non-valide" });
    expect(lireContratK3(c, porte, { ...d, etat: "perimee" })).toMatchObject({ erreur: "decision-non-valide" });
    expect(lireContratK3({ ...c, programme: [{ id: "p", texte: "Modifier la façade" }] }, porte, d)).toMatchObject({ erreur: "decision-divergente" });
    expect(lireContratK3({ ...c, recommandations: c.programme }, porte, d)).toMatchObject({ erreur: "contenu-invalide" });
  });
});
