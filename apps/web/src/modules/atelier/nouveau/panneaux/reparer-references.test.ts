import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CLASSES, CONTRAT_COMMANDES, appliquerLot, m, modeleVide, propositionsReparation, pt, type Commande, type ModeleAtelier } from "@parcours/atelier-model";
import { ReparerReferences, changement, extremiteDe, nomPoint } from "./ReparerReferences";

let n = 0;
const jouer = (e: ModeleAtelier, ...commands: Commande[]) => appliquerLot(e, { requestId: `r${++n}`, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "Essai", commands }).etat;
const mur = (id: string, x: number): Commande => ({ type: "mur.tracer", params: { id, niveauId: "n", nom: `Mur ${id}`, a: pt(0, 0), b: pt(x, 0), epaisseur: m(0.2), hauteur: m(3) } });
const perdu = () => jouer(jouer(modeleVide(), { type: "niveau.creer", params: { id: "n", nom: "RDC", elevation: 0, hauteur: 3 } }, mur("w", 8),
  { type: "cotation.creer", params: { id: "c", niveauId: "n", a: pt(0, 0), b: pt(8, 0), decalage: m(1) } },
  { type: "cotation.rattacher", params: { id: "c", referenceId: "c~b", objetId: "w", caracteristique: "arete-fin" } }), { type: "objet.supprimer", params: { id: "w" } });
const rendre = (e: ModeleAtelier) => renderToStaticMarkup(createElement(ReparerReferences, { o: e.objets["c"]!, etat: e, desactive: false, onCommandes: () => {} }));

describe("références à réparer (O72)", () => {
  it("rien de coché à l'ouverture, « Rattacher » inactif, trois propositions puis les autres", () => {
    const h = rendre(jouer(perdu(), mur("w2", 8), mur("w3", 8.4), mur("w4", 8.6), mur("w5", 7.8)));
    expect(h).toContain("La fin de la cote ne suit plus");
    expect(h.match(/type="radio"/g)).toHaveLength(3);
    expect(h).not.toMatch(/checked/);
    expect(h).toMatch(/<button[^>]*data-rattacher-reference[^>]*disabled/);
    expect(h).toContain("Voir l&#x27;autre");
    expect(h).not.toMatch(/arete-fin<|>w2</);
  });

  it("aucun objet proche : dit, et seule « Laisser libre » reste", () => {
    const h = rendre(perdu());
    expect(h).toContain("Aucun objet de ce niveau");
    expect(h).not.toContain("data-rattacher-reference");
    expect(h).toContain("data-laisser-libre");
  });

  it("objet choisi déplacé ou supprimé entre-temps : reconnu", () => {
    const e = jouer(perdu(), mur("w2", 8)), choix = { objetId: "w2", caracteristique: "arete-fin", x: 8, y: 0, nom: "Mur" };
    expect(changement(e, choix)).toBeNull();
    expect(changement(jouer(e, { type: "mur.modifier", params: { id: "w2", params: { b: pt(8.2, 0) } } }), choix)).toBe("deplace");
    expect(changement(jouer(e, { type: "objet.supprimer", params: { id: "w2" } }), choix)).toBe("supprime");
    expect(propositionsReparation(e, e.references["c~b"]!, extremiteDe(e, e.references["c~b"]!)!.point, "n")[0]!.objetId).toBe("w2");
  });

  it("chaque point nommable d'une classe a un nom lisible", () => {
    for (const c of new Set(Object.values(CLASSES).flatMap((x) => x.caracteristiques))) expect(nomPoint(["sommet", "segment"].includes(c) ? `${c}[0]` : c), c).not.toBe("Autre point");
  });
});
