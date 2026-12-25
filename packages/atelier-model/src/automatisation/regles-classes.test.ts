/** Règles par classe pendant un import : seuls les objets créés sont jugés, avec le résultat d'un contrôle complet. */
import { describe, expect, it } from "vitest";
import { appliquerLot, CONTRAT_COMMANDES, type Commande } from "../commandes/index.js";
import { modeleVide, type ModeleAtelier } from "../modele.js";

const lot = (commands: Commande[], requestId = "regles") => ({ requestId, baseRevision: 0, contract: CONTRAT_COMMANDES, label: requestId, commands });
const texte = (id: string, x: number): Commande => ({ type: "texte.creer", params: { id, niveauId: "n", position: { x, y: 0, frame: "local", unit: "m" }, texte: id } });
const regle = (id: string, expression: string): Commande => ({ type: "regle.definir", params: { id, nom: id, classe: "texte", expression, message: "à revoir" } });
const base = (...regles: Commande[]): ModeleAtelier => appliquerLot(modeleVide(), lot([{ type: "niveau.creer", params: { id: "n", nom: "Rez", elevation: 0, hauteur: 3 } }, ...regles])).etat;
/** Le même travail, une commande par lot : chaque lot repart d'un contrôle complet. */
const unParUn = (e: ModeleAtelier, commandes: Commande[]) => {
  let etat = e;
  const parCommande = commandes.map((c) => { const r = appliquerLot(etat, lot([c])); etat = r.etat; return r.effets.problemes; });
  return { problemes: etat.problemes, parCommande };
};
const enUnLot = (e: ModeleAtelier, commandes: Commande[]) => {
  const r = appliquerLot(e, lot(commandes));
  return { problemes: r.etat.problemes, parCommande: r.parCommande.map((x) => x.problemes) };
};

describe("règles par classe dans un lot de créations", () => {
  const e = base(regle("r1", "position_x >= 0"), regle("r2", "absente > 1"), regle("r3", "position_x < 3"));
  it("même résultat qu'un contrôle complet après chaque commande", () => {
    const suite = [texte("a", -1), texte("b", 2), texte("c", 5), texte("d", -4)];
    const r = enUnLot(e, suite);
    expect(r).toEqual(unParUn(e, suite));
    expect(Object.keys(r.problemes).sort()).toEqual(["pb-regle-r1-a", "pb-regle-r1-d", "pb-regle-r2-non-evalue", "pb-regle-r3-c"]);
    expect(r.problemes["pb-regle-r2-non-evalue"]?.message).toContain("4 objets « texte » non évalués");
  });
  it("une autre commande au milieu du lot fait tout rejuger", () => {
    const suite = [texte("a", -1), regle("r4", "position_x > 100"), texte("b", 2), { type: "definition.supprimer", params: { id: "r1" } }, texte("c", -5), { type: "objet.supprimer", params: { id: "a" } }, texte("d", 9)];
    expect(enUnLot(e, suite)).toEqual(unParUn(e, suite));
  });
  it("le coût ne dépend plus du nombre d'objets déjà posés", () => {
    let lus = 0;
    const plein = appliquerLot(e, lot(Array.from({ length: 300 }, (_, i) => texte(`t${i}`, 1)))).etat;
    const suivis = { ...plein, objets: Object.fromEntries(Object.entries(plein.objets).map(([id, o]) => [id, { ...o, get params() { lus += 1; return o.params; } }])) } as ModeleAtelier;
    appliquerLot(suivis, lot([texte("u0", 1)], "un"));
    const pourUn = lus;
    lus = 0;
    appliquerLot(suivis, lot(Array.from({ length: 50 }, (_, i) => texte(`v${i}`, 1)), "cinquante"));
    expect(lus).toBeLessThan(pourUn * 2);
  });
});
