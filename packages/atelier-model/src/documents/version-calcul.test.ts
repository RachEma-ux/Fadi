/**
 * Garde de la version du calcul des documents (PLA-064, CPT-086). Un modèle d'essai synthétique (aucune donnée de projet)
 * donne des octets figés pour chaque version. Si cet essai rougit, le résultat du calcul a changé : changer la version
 * dans `version-calcul.ts`, puis ajouter ici une ligne pour la nouvelle version. Ne jamais remplacer les octets d'une
 * version déjà en ligne : des documents produits avec elle resteraient dits « à jour ».
 */
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "../commandes/index.js";
import { exporterIfc } from "../echanges/ifc.js";
import { modeleVide } from "../modele.js";
import { m, pt } from "../unites.js";
import { composerFeuilleDefinition, empreinteFeuille, type ParamsFeuille } from "./feuilles.js";
import { dxfFeuille, dxfVue } from "./rendu-dxf.js";
import { pdfFeuille, pdfVue } from "./rendu-pdf.js";
import { svgFeuille, svgVue } from "./rendu-svg.js";
import { entreesVersionnees, VERSION_CALCUL_DESSINS, VERSION_CALCUL_IFC } from "./version-calcul.js";
import { empreinteVue, genererVueDefinition, paramsDeDefinition } from "./vues.js";

const COMMANDES: Commande[] = [
  { type: "niveau.creer", params: { id: "n0", nom: "Rez", elevation: 0, hauteur: 3 } },
  { type: "mur.tracer", params: { id: "w1", niveauId: "n0", a: pt(0, 0), b: pt(6, 0), epaisseur: m(0.2), hauteur: m(3) } },
  { type: "mur.tracer", params: { id: "w2", niveauId: "n0", a: pt(6, 0), b: pt(6, 4), epaisseur: m(0.2), hauteur: m(3) } },
  { type: "mur.tracer", params: { id: "w3", niveauId: "n0", a: pt(6, 4), b: pt(0, 0), epaisseur: m(0.2), hauteur: m(3) } },
  { type: "ouverture.poser", params: { id: "p1", classe: "porte", murHoteId: "w1", position: 0.25, largeur: m(1), hauteur: m(2.1), ouvrant: { charniere: "debut", cote: "droite" } } },
  { type: "ouverture.poser", params: { id: "f1", classe: "fenetre", murHoteId: "w1", position: 0.7, largeur: m(1.2), hauteur: m(1.2), allege: m(0.9) } },
  { type: "dalle.creer", params: { id: "d1", niveauId: "n0", contour: [pt(0, 0), pt(6, 0), pt(6, 4)], trous: [], epaisseur: m(0.2) } },
  { type: "vue.creer", params: { id: "plan", type: "plan", titre: "Plan", echelle: 50, niveauId: "n0" } },
  { type: "vue.creer", params: { id: "facade", type: "facade", titre: "Façade", echelle: 50, orientation: "sud" } },
  { type: "vue.creer", params: { id: "coupe", type: "coupe", titre: "Coupe", echelle: 50, ligneA: pt(3, -1), ligneB: pt(3, 5) } },
  { type: "feuille.creer", params: { id: "a3", titre: "Essai", numero: "E-1", format: "A3", orientation: "paysage", vues: [{ vueId: "plan", x: 120, y: 170 }, { vueId: "facade", x: 300, y: 200 }] } },
];
const ETAT = appliquerLot(modeleVide(), { requestId: "e25", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "essai", commands: COMMANDES }).etat;
const PROJET = { nom: "Essai", code: "ESSAI" };
const feuille = ETAT.definitions["a3"]!.params as unknown as ParamsFeuille;
const sha = (...octets: (string | Uint8Array)[]) => {
  const h = createHash("sha256");
  for (const o of octets) h.update(o);
  return h.digest("hex").slice(0, 32);
};

function dessins(): Record<string, string> {
  const rendus: Record<string, string> = {};
  for (const id of ["plan", "facade", "coupe"]) {
    const v = genererVueDefinition(ETAT, id)!;
    rendus[id] = sha(svgVue(v, 1), pdfVue(v, 1), dxfVue(v, 1, null));
  }
  const f = composerFeuilleDefinition(ETAT, "a3", 1, PROJET)!;
  rendus.feuille = sha(svgFeuille(f), pdfFeuille(f), dxfFeuille(f, 1));
  return rendus;
}
const empreintes = () => ({ plan: empreinteVue(ETAT, paramsDeDefinition(ETAT.definitions["plan"]!)), feuille: empreinteFeuille(ETAT, feuille, PROJET) });
const ifc = () => sha(exporterIfc(ETAT, { projet: { id: "essai", ...PROJET }, revision: 1, horodatage: "2026-01-01T00:00:00" }).contenu);

/** Octets figés par version du calcul : une ligne par version, jamais réécrite. */
const DESSINS: Record<string, { rendus: Record<string, string>; empreintes: Record<string, string> }> = {
  "1": {
    rendus: {
      plan: "09ef2d1006de64b9c371705ddefdfac8",
      facade: "3d6ba2e3375694bc97636c43e93a37c7",
      coupe: "4fe461c20094f18f421379d4c98769d7",
      feuille: "acfb27406206940af20b4ec6ebc7fe92",
    },
    empreintes: { plan: "aef5c75963e06ae3", feuille: "6550c42db0a9c964" },
  },
  // Même dessin pour ce modèle ; seules changent les empreintes, écrites dans les documents, qui nomment la version.
  "2": {
    rendus: {
      plan: "773624d45cfb4471117ff8338ffd0e43",
      facade: "0e118cfd238f82adda4ce6227e818c7c",
      coupe: "c347fab932ee93cfade26bee9ce59d62",
      feuille: "dfc2257c5d6e27aefae86022262b3204",
    },
    empreintes: { plan: "044be9a90d27b54b", feuille: "18500e639d6360ea" },
  },
  "3": {
    rendus: {
      plan: "11727fce7d5ea0180c3d0aa67d3784c7",
      facade: "ef8cd46ad369cc79b55b487150ff2b29",
      coupe: "0d815f13f2ba44f5f8df502a169be5a8",
      feuille: "c5c8a637ba97b6ea637211352b439ae3",
    },
    empreintes: { plan: "8df91576a4109ae3", feuille: "8d6552cbb1794c09" },
  },
};
const IFC: Record<string, string> = { "1": "9abc0a6dfa5613087bdeb97457260f24", "2": "9abc0a6dfa5613087bdeb97457260f24" };

describe("version du calcul des documents", () => {
  afterEach(() => { vi.doUnmock("./version-calcul.js"); vi.resetModules(); });

  it("dessins : les octets sont ceux de la version annoncée ; s'ils changent, changer VERSION_CALCUL_DESSINS", () => {
    expect(dessins()).toEqual(DESSINS[VERSION_CALCUL_DESSINS]?.rendus);
    expect(empreintes()).toEqual(DESSINS[VERSION_CALCUL_DESSINS]?.empreintes);
  });

  it("maquette IFC : les octets sont ceux de la version annoncée ; s'ils changent, changer VERSION_CALCUL_IFC", () => {
    expect(ifc()).toBe(IFC[VERSION_CALCUL_IFC]);
  });

  it("première version : les entrées sont hachées comme avant ; au-delà, la version s'y ajoute", () => {
    const e = { a: 1 };
    expect(entreesVersionnees(e, "1")).toBe(e);
    expect(entreesVersionnees(e, "2")).toEqual({ a: 1, calcul: "2" });
  });

  it("calcul changé : mêmes modèle et paramètres, l'empreinte de la vue et celle d'une feuille même vide changent", async () => {
    const vide: ParamsFeuille = { ...feuille, vues: [] };
    const avant = { ...empreintes(), vide: empreinteFeuille(ETAT, vide, PROJET) };
    vi.resetModules();
    vi.doMock("./version-calcul.js", async (reel) => ({ ...(await reel<typeof import("./version-calcul.js")>()), VERSION_CALCUL_DESSINS: "suivante" }));
    const vues = await import("./vues.js");
    const feuilles = await import("./feuilles.js");
    expect(vues.empreinteVue(ETAT, paramsDeDefinition(ETAT.definitions["plan"]!))).not.toBe(avant.plan);
    expect(feuilles.empreinteFeuille(ETAT, feuille, PROJET)).not.toBe(avant.feuille);
    expect(feuilles.empreinteFeuille(ETAT, vide, PROJET)).not.toBe(avant.vide);
  });
});
