import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "../commandes/index.js";
import { modeleVide, type ModeleAtelier } from "../modele.js";
import { m, pt } from "../unites.js";
import { empreinteVue, genererVue, objetsVue, type ParamsVue } from "./vues.js";

const faire = (e: ModeleAtelier, ...commands: Commande[]) => appliquerLot(e, { requestId: "r", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "r", commands }).etat;
const params = (e: ModeleAtelier, id: string) => e.definitions[id]!.params as unknown as ParamsVue;
const plein = () => faire(modeleVide(),
  { type: "niveau.creer", params: { id: "n0", nom: "Rez", elevation: 0, hauteur: 3 } },
  { type: "calque.creer", params: { id: "baies", nom: "Baies" } },
  { type: "mur.tracer", params: { id: "w", niveauId: "n0", a: pt(0, 0), b: pt(6, 0), epaisseur: m(0.2), hauteur: m(3) } },
  { type: "mur.tracer", params: { id: "seul", niveauId: "n0", a: pt(0, 9), b: pt(6, 9), epaisseur: m(0.2), hauteur: m(3) } },
  { type: "vue.creer", params: { id: "f", type: "facade", titre: "Façade sud", echelle: 100, orientation: "sud" } },
  { type: "vue.creer", params: { id: "masse", type: "masse", titre: "Masse", echelle: 200 } });
const baie: Commande = { type: "ouverture.poser", params: { id: "o", classe: "ouverture", murHoteId: "w", position: 0.5, largeur: m(2), hauteur: m(2) } };
const ogive: Commande = { type: "objet.modifier", params: { id: "o", params: { cintre: { type: "ogive" } } } };

describe("empreinte d'une vue et baies de ses murs", () => {
  it("baie libre en façade : posée, cintrée puis retirée, le dessin et l'empreinte changent ensemble", () => {
    const etapes = [plein()];
    for (const c of [baie, ogive, { type: "objet.supprimer", params: { id: "o" } } as Commande]) etapes.push(faire(etapes.at(-1)!, c));
    const dessins = etapes.map((e) => JSON.stringify(genererVue(e, params(e, "f"), "f").primitives));
    const empreintes = etapes.map((e) => empreinteVue(e, params(e, "f")));
    expect(new Set(dessins.slice(0, 3)).size).toBe(3);
    expect(new Set(empreintes.slice(0, 3)).size).toBe(3);
    expect(dessins[3]).toBe(dessins[0]);
    expect(empreintes[3]).toBe(empreintes[0]);
  });

  it("une baie dont le mur n'est pas dessiné, ou un plan de masse : rien ne change", () => {
    const calque = faire(plein(), { type: "calque.creer", params: { id: "murs", nom: "Murs" } },
      { type: "calque.affecter", params: { cibles: ["w"], calqueId: "murs" } }, { type: "vue.modifier", params: { id: "f", params: { calquesMasques: ["murs"] } } });
    const avec = faire(calque, baie);
    const cintree = faire(avec, ogive);
    expect(objetsVue(avec, params(avec, "f"))).not.toContain("o");
    expect(empreinteVue(cintree, params(cintree, "f"))).toBe(empreinteVue(avec, params(avec, "f")));
    const e = faire(plein(), baie);
    expect(objetsVue(e, params(e, "masse"))).not.toContain("o");
  });

  it("fenêtre sur un calque masqué : le mur garde son vide, la fenêtre reste une dépendance", () => {
    const e = faire(plein(), { type: "ouverture.poser", params: { id: "x", classe: "fenetre", murHoteId: "w", position: 0.5, largeur: m(1), hauteur: m(1), allege: m(1) } },
      { type: "calque.affecter", params: { cibles: ["x"], calqueId: "baies" } }, { type: "vue.modifier", params: { id: "f", params: { calquesMasques: ["baies"] } } });
    const large = faire(e, { type: "objet.modifier", params: { id: "x", params: { largeur: m(1.5) } } });
    expect(JSON.stringify(genererVue(large, params(large, "f"), "f").primitives)).not.toBe(JSON.stringify(genererVue(e, params(e, "f"), "f").primitives));
    expect(empreinteVue(large, params(large, "f"))).not.toBe(empreinteVue(e, params(e, "f")));
  });
});
