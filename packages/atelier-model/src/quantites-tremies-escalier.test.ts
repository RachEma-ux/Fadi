import { describe, expect, it } from "vitest";
import { verifierModele } from "./archive.js";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "./commandes/index.js";
import { csvTableau, genererTableau, rapportQuantitesHtml } from "./documents/tableaux.js";
import { csvQuantites } from "./echanges/plan.js";
import { modeleVide, type ModeleAtelier, type Occurrence } from "./modele.js";
import { commandesColler, copierSelection } from "./presse-papiers.js";
import { detailsTrousDalles } from "./quantites.js";
import { m, pt } from "./unites.js";

const lot = (commands: Commande[], id = "r") => ({ requestId: id, baseRevision: 0, contract: CONTRAT_COMMANDES, label: id, commands });
const rect = (x: number, y: number, l: number, h: number) => [pt(x, y), pt(x + l, y), pt(x + l, y + h), pt(x, y + h)];
const trouOrdinaire = rect(7, 7, 1, 1);
const base = (): ModeleAtelier =>
  appliquerLot(modeleVide(), lot([
    { type: "niveau.creer", params: { id: "n0", nom: "Rez", elevation: 0, hauteur: 3 } },
    { type: "niveau.creer", params: { id: "n1", nom: "Étage", elevation: 3, hauteur: 3 } },
    { type: "dalle.creer", params: { id: "d1", niveauId: "n1", nom: "Plancher", contour: rect(-1, -1, 10, 10), trous: [trouOrdinaire], epaisseur: m(0.2) } },
    { type: "escalier.creer", params: { id: "e", niveauId: "n0", a: pt(1, 1), b: pt(5, 1), largeur: m(1), hauteurAFranchir: m(3), niveauDepartId: "n0", niveauArriveeId: "n1" } },
  ])).etat;
const percee = () => appliquerLot(base(), lot([{ type: "escalier.tremie", params: { id: "e", dalleId: "d1" } }], "t"));
const dalleDe = (etat: ModeleAtelier) => etat.objets["d1"] as Occurrence<"dalle">;
const fonctions = (etat: ModeleAtelier) => detailsTrousDalles(etat)[0]?.trous.map((t) => t.fonction);
const TREMIE = { nature: "tremie-escalier", escalierId: "e" };

describe("LOD-4b, fonction des trémies d'escalier", () => {
  it("la trémie d'escalier déclare sa fonction ; le trou ordinaire reste non évalué ; inverse exact", () => {
    const e = base();
    const r = percee();
    expect(fonctions(e)).toEqual([null]);
    expect(fonctions(r.etat)).toEqual([null, TREMIE]);
    expect(dalleDe(r.etat).params.fonctionsTrous).toEqual([{ ...TREMIE, empreinteContour: detailsTrousDalles(r.etat)[0]!.trous[1]!.empreinteContour }]);
    expect(appliquerLot(r.etat, lot([r.inverse], "inv")).etat).toEqual(e);
    expect(verifierModele(JSON.parse(JSON.stringify(r.etat))).ok).toBe(true);
    expect(detailsTrousDalles(JSON.parse(JSON.stringify(r.etat)))).toEqual(detailsTrousDalles(r.etat));
  });

  it("tableau : cellule Fonction renseignée ; empreinte de la synthèse et CSV historiques inchangés", () => {
    const declare = percee().etat;
    const trou = dalleDe(declare).params.trous[1]!;
    // Même géométrie, trou ajouté à la main : aucune déclaration, rien n'est déduit.
    const main = appliquerLot(base(), lot([{ type: "objet.modifier", params: { id: "d1", params: { trous: [trouOrdinaire, trou] } } }], "m")).etat;
    expect(fonctions(main)).toEqual([null, null]);
    const t = genererTableau(declare, "synthese");
    const tMain = genererTableau(main, "synthese");
    expect(t.sousSections?.[0]?.lignes.map((l) => l[7])).toEqual(["", null, "Trémie d'escalier e"]);
    expect(tMain.sousSections?.[0]?.lignes.map((l) => l[7])).toEqual(["", null, null]);
    expect(t.empreinte).toBe(tMain.empreinte);
    expect(csvTableau(t)).toBe(csvTableau(tMain));
    expect(csvQuantites(declare)).toBe(csvQuantites(main));
    expect(rapportQuantitesHtml(declare, { nom: "Témoin", code: "T" }, 1)).toMatch(/Trémie d(&#39;|&#x27;|')escalier e/);
  });

  it("modifier la dalle garde la déclaration ; modifier ou retirer le trou la fait tomber ; l'annulation la rend", () => {
    const etat = percee().etat;
    const nom = appliquerLot(etat, lot([{ type: "objet.modifier", params: { id: "d1", params: { nom: "Plancher haut" } } }], "n")).etat;
    expect(fonctions(nom)).toEqual([null, TREMIE]);
    const trous = dalleDe(etat).params.trous;
    const agrandi = rect(0.9, 0.4, 4.2, 1.2);
    const modif = appliquerLot(etat, lot([{ type: "objet.modifier", params: { id: "d1", params: { trous: [trous[0]!, agrandi] } } }], "g"));
    expect(fonctions(modif.etat)).toEqual([null, null]);
    expect(dalleDe(modif.etat).params).not.toHaveProperty("fonctionsTrous");
    expect(appliquerLot(modif.etat, lot([modif.inverse], "a")).etat).toEqual(etat);
    const retrait = appliquerLot(etat, lot([{ type: "objet.modifier", params: { id: "d1", params: { trous: [trous[0]!] } } }], "x")).etat;
    expect(fonctions(retrait)).toEqual([null]);
    expect(dalleDe(retrait).params).not.toHaveProperty("fonctionsTrous");
  });

  it("déplacer, mettre en miroir ou à l'échelle la dalle entière : la déclaration suit son trou", () => {
    const etat = percee().etat;
    const deplace = appliquerLot(etat, lot([{ type: "transformer.deplacer", params: { dx: 10, dy: 0 }, cibles: ["d1"] }], "d")).etat;
    expect(fonctions(deplace)).toEqual([null, TREMIE]);
    const miroir = appliquerLot(etat, lot([{ type: "transformer.miroir", params: { a: pt(0, 20), b: pt(10, 20) }, cibles: ["d1"] }], "mi")).etat;
    expect(fonctions(miroir)).toEqual([null, TREMIE]);
    for (const facteurY of [undefined, 1]) {
      const echelle = appliquerLot(etat, lot([{ type: "transformer.echelle", params: { centre: pt(0, 0), facteur: 2, ...(facteurY ? { facteurY } : {}) }, cibles: ["d1"] }], "s")).etat;
      expect(dalleDe(echelle).params.trous[1]).not.toEqual(dalleDe(etat).params.trous[1]);
      expect(fonctions(echelle)).toEqual([null, TREMIE]);
    }
  });

  it("supprimer l'escalier fait tomber sa déclaration dans la même opération ; l'annulation la rend", () => {
    const etat = percee().etat;
    for (const commande of [{ type: "objet.supprimer", params: { id: "e" } }, { type: "escalier.supprimer", params: { id: "e" } }] as Commande[]) {
      const r = appliquerLot(etat, lot([commande], "s"));
      expect(r.etat.objets["e"]).toBeUndefined();
      expect(dalleDe(r.etat).params).not.toHaveProperty("fonctionsTrous");
      expect(fonctions(r.etat)).toEqual([null, null]);
      expect(genererTableau(r.etat, "synthese").sousSections?.[0]?.lignes.map((l) => l[7])).toEqual(["", null, null]);
      expect(r.effets.modifies).toContain("d1");
      expect(appliquerLot(r.etat, lot([r.inverse], "a")).etat).toEqual(etat);
    }
    // Garde de lecture : une déclaration vers un escalier absent ne qualifie jamais le trou.
    const { e: _e, ...objets } = etat.objets;
    expect(fonctions({ ...etat, objets })).toEqual([null, null]);
  });

  it("copie : la fonction suit l'escalier copié avec la dalle, sinon le trou copié reste non évalué ; suppressions indépendantes", () => {
    const etat = percee().etat;
    for (const cibles of [["d1", "e"], ["e", "d1"]]) {
      const r = appliquerLot(etat, lot([{ type: "transformer.copier", params: { dx: 20, dy: 0 }, cibles }], "cp"));
      const dalleCopiee = r.effets.crees.find((id) => r.etat.objets[id]?.classe === "dalle")!;
      const escalierCopie = r.effets.crees.find((id) => r.etat.objets[id]?.classe === "escalier")!;
      const fonctionsDe = (e: ModeleAtelier, id: string) => detailsTrousDalles(e).find((d) => d.dalleId === id)?.trous.map((t) => t.fonction);
      expect(fonctionsDe(r.etat, "d1")).toEqual([null, TREMIE]);
      expect(fonctionsDe(r.etat, dalleCopiee)).toEqual([null, { nature: "tremie-escalier", escalierId: escalierCopie }]);
      const sansCopie = appliquerLot(r.etat, lot([{ type: "objet.supprimer", params: { id: escalierCopie } }], "s1")).etat;
      expect(fonctionsDe(sansCopie, "d1")).toEqual([null, TREMIE]);
      expect(fonctionsDe(sansCopie, dalleCopiee)).toEqual([null, null]);
      const sansOriginal = appliquerLot(r.etat, lot([{ type: "objet.supprimer", params: { id: "e" } }], "s2")).etat;
      expect(fonctionsDe(sansOriginal, "d1")).toEqual([null, null]);
      expect(fonctionsDe(sansOriginal, dalleCopiee)).toEqual([null, { nature: "tremie-escalier", escalierId: escalierCopie }]);
    }
    const seule = appliquerLot(etat, lot([{ type: "transformer.copier", params: { dx: 20, dy: 0 }, cibles: ["d1"] }], "seule"));
    const copie = seule.effets.crees.find((id) => seule.etat.objets[id]?.classe === "dalle")!;
    expect((seule.etat.objets[copie] as Occurrence<"dalle">).params).not.toHaveProperty("fonctionsTrous");
    expect(detailsTrousDalles(seule.etat).find((d) => d.dalleId === copie)?.trous.map((t) => t.fonction)).toEqual([null, null]);
    // Presse-papiers : la fonction n'est pas recréée au collage, et c'est dit.
    const pp = copierSelection(etat, ["d1", "e"]);
    const collage = commandesColler(etat, pp, "n1", { dx: 0, dy: 0 });
    expect(collage.remarques.some((r) => r.includes("fonction des trémies d'escalier non reprise"))).toBe(true);
    const colle = appliquerLot(etat, lot(collage.commandes, "colle")).etat;
    const dalleCollee = collage.ids.find((id) => colle.objets[id]?.classe === "dalle")!;
    expect((colle.objets[dalleCollee] as Occurrence<"dalle">).params).not.toHaveProperty("fonctionsTrous");
  });

  it("aucune déclaration par une autre voie : modification et création refusées ; à la relecture d'archive, une déclaration sans escalier tombe", () => {
    const etat = base();
    const empreinte = detailsTrousDalles(etat)[0]!.trous[0]!.empreinteContour;
    const decl = [{ empreinteContour: empreinte, nature: "tremie-escalier", escalierId: "e" }];
    expect(() => appliquerLot(etat, lot([{ type: "objet.modifier", params: { id: "d1", params: { fonctionsTrous: decl } } }])))
      .toThrow(/trémie d'escalier seulement/);
    for (const commande of [
      { type: "dalle.creer", params: { id: "d2", niveauId: "n1", contour: rect(-1, -1, 10, 10), trous: [trouOrdinaire], epaisseur: m(0.2), fonctionsTrous: decl } },
      { type: "objet.creer", params: { id: "d2", classe: "dalle", niveauId: "n1", params: { contour: rect(-1, -1, 10, 10), trous: [trouOrdinaire], epaisseur: m(0.2), fonctionsTrous: decl } } },
    ] as Commande[]) expect(() => appliquerLot(etat, lot([commande]))).toThrow(/trémie d'escalier seulement/);
    const declaree = percee().etat;
    const d = dalleDe(declaree);
    const forge = JSON.parse(JSON.stringify({ ...declaree, objets: { ...declaree.objets, d1: { ...d, params: { ...d.params, fonctionsTrous: [{ ...d.params.fonctionsTrous![0]!, escalierId: "inconnu" }] } } } }));
    const relu = verifierModele(forge);
    expect(relu.ok).toBe(true);
    if (relu.ok) expect((relu.modele.objets["d1"] as Occurrence<"dalle">).params).not.toHaveProperty("fonctionsTrous");
  });
});
