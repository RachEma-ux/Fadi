import { describe, expect, it } from "vitest";
import { verifierModele } from "./archive.js";
import { appliquerLot, CONTRAT_COMMANDES, type Commande } from "./commandes/index.js";
import { composerFeuilleDefinition } from "./documents/feuilles.js";
import { pdfFeuille } from "./documents/rendu-pdf.js";
import { svgFeuille } from "./documents/rendu-svg.js";
import { csvTableau, genererTableau, rapportQuantitesHtml } from "./documents/tableaux.js";
import { exporterIfc } from "./echanges/ifc.js";
import { csvQuantites } from "./echanges/plan.js";
import { modeleVide, type ModeleAtelier, type Occurrence } from "./modele.js";
import { commandesColler, copierSelection } from "./presse-papiers.js";
import { sansPreuvesTremie } from "./preuves-tremie.js";
import { detailsTrousDalles, quantites } from "./quantites.js";
import { m, pt, type Point2 } from "./unites.js";

const lot = (etat: ModeleAtelier, requestId: string, ...commands: Commande[]) =>
  appliquerLot(etat, { requestId, baseRevision: 0, contract: CONTRAT_COMMANDES, label: requestId, commands });
const rect = (x: number, y: number, l: number, h: number) => [pt(x,y),pt(x+l,y),pt(x+l,y+h),pt(x,y+h)];
const escalier: Commande = { type: "escalier.creer", params: { id: "e", niveauId: "n0", a: pt(1, 1), b: pt(5, 1),
  largeur: m(1), hauteurAFranchir: m(3), niveauDepartId: "n0", niveauArriveeId: "n1" } };
const tremie: Commande = { type: "escalier.tremie", params: { id: "e", dalleId: "d" } };
const dalle = (etat: ModeleAtelier) => etat.objets["d"] as Occurrence<"dalle">;
const base = (trous: Point2[][] = []) => lot(modeleVide(), "base",
  { type: "niveau.creer", params: { id: "n0", nom: "Rez", elevation: 0, hauteur: 3 } },
  { type: "niveau.creer", params: { id: "n1", nom: "Étage", elevation: 3, hauteur: 3 } },
  { type: "dalle.creer", params: { id: "d", niveauId: "n1", contour: rect(0,0,8,10), trous, epaisseur: m(.2) } },
  escalier,
).etat;
const fonction = "tremie-escalier";
const qualifie = () => lot(base([rect(1,7,1,1)]), "tremie", tremie).etat;
const trous = (etat: ModeleAtelier) => detailsTrousDalles(etat).find(d => d.dalleId === "d")?.trous ?? [];
const modifier = (params: Record<string, unknown>): Commande => ({ type:"objet.modifier", params: {id:"d", params} });

describe("LOD-4b : qualification native d’un trou de dalle", () => {
  it("ne qualifie que la trémie native et refuse un deuxième percement atomiquement", () => {
    const e = qualifie();
    expect(trous(e).map(t => t.fonction)).toEqual([null, fonction]);
    expect(dalle(e).params.preuvesTremies?.[0]).toMatchObject({ version: 1, origine: "escalier.tremie", dalleId: "d", escalierId: "e" });
    const avant = JSON.stringify(e);
    expect(() => lot(e, "double", tremie)).toThrow(/chevauche/);
    expect(JSON.stringify(e)).toBe(avant);
    expect(trous(JSON.parse(avant))).toEqual(trous(e));
    // Un import d’archive est une nouvelle acquisition, pas l’ouverture d’une révision
    // native conservée par le serveur. Les méta-paramètres fournis ne font pas preuve.
    const importe = verifierModele(JSON.parse(avant));
    expect(importe.ok).toBe(true);
    if (!importe.ok) throw new Error("Le modèle archivé doit rester lisible.");
    expect(trous(importe.modele).map((t) => t.fonction)).toEqual([null, null]);
  });

  it("ne qualifie pas un escalier sans niveau haut attesté, sans changer le percement historique", () => {
    const e = lot(base(), "niveau-inconnu", {type:"objet.modifier",params:{id:"e",params:{niveauArriveeId:null}}}, tremie).etat;
    expect(dalle(e).params.trous).toHaveLength(1);
    expect(dalle(e).params.preuvesTremies).toBeUndefined();
    expect(trous(e)[0]?.fonction).toBeNull();
  });

  it("une transformation conserve le trou géométrique mais invalide sa provenance ; l’inverse la restaure", () => {
    const e = qualifie();
    const deplace = lot(e, "déplacement", {type:"transformer.deplacer",params:{dx:1,dy:0,cibles:["d"]}});
    expect(dalle(deplace.etat).params.trous).toHaveLength(2);
    expect(trous(deplace.etat).map(t=>t.fonction)).toEqual([null,null]);
    expect(lot(deplace.etat, "annuler-transformation", deplace.inverse).etat).toEqual(e);
  });

  it("conserve l'origine après retrait, même si l’identifiant d’escalier est ensuite réutilisé ; annuler/rétablir exact", () => {
    const e = qualifie();
    const retire = lot(e, "retirer-escalier", { type:"objet.supprimer", params:{id:"e"} });
    expect(retire.effets.modifies).toContain("d");
    expect(trous(retire.etat)[1]).toMatchObject({ fonction, escalierRetire: true });
    expect(trous(lot(retire.etat, "autre-escalier", escalier).etat)[1]).toMatchObject({ fonction, escalierRetire: true });
    const annule = lot(retire.etat, "annuler-retrait", retire.inverse);
    expect(annule.etat).toEqual(e);
    expect(lot(annule.etat, "retablir-retrait", annule.inverse).etat).toEqual(retire.etat);
  });

  it("la suppression stricte du premier contour ne déplace pas la preuve vers un autre trou", () => {
    const e = qualifie(), [a,b] = dalle(e).params.trous;
    const retire = lot(e, "retire-premier", modifier({trous:[b]})).etat;
    expect(trous(retire)).toEqual([{ ...trous(e)[1]!, rang: 1 }]);
    const autre = lot(e, "retire-trémie", modifier({trous:[a]})).etat;
    expect(trous(autre).map(t => t.fonction)).toEqual([null]);
    const recree = lot(autre, "recree-même", modifier({trous:[a,b]})).etat;
    expect(trous(recree).map(t => t.fonction)).toEqual([null,null]);
  });

  it("garde la preuve au renommage mais ne la transfère pas à un remplacement identique ou à un doublon", () => {
    const e = qualifie(), [a,b] = dalle(e).params.trous;
    expect(trous(lot(e, "renommer", modifier({nom:"Renommée"})).etat)).toEqual(trous(e));
    expect(trous(lot(e, "réécriture", modifier({trous:[a,b]})).etat).every(t => t.fonction === null)).toBe(true);
    const doublon = lot(e, "dupliquer", modifier({trous:[a,b,b]})).etat;
    expect(trous(doublon).every(t => t.fonction === null)).toBe(true);
    expect(trous(lot(doublon, "retire-doublon", modifier({trous:[a,b]})).etat)[1]!.fonction).toBeNull();
  });

  it("interdit l’injection par paramètres génériques et ne copie pas la preuve avec le presse-papiers", () => {
    const e = qualifie(), q = dalle(e).params;
    const fabrique = lot(base(q.trous), "injection", modifier({preuvesTremies:q.preuvesTremies})).etat;
    expect(dalle(fabrique).params.preuvesTremies).toBeUndefined();
    const pp = copierSelection(e, ["d"]);
    expect(pp.objets[0]?.params).not.toHaveProperty("preuvesTremies");
    const collage = commandesColler(e, pp, "n1", {dx:10,dy:0});
    const copie = lot(e, "coller", ...collage.commandes).etat;
    expect(detailsTrousDalles(copie).find(x => x.dalleId !== "d")?.trous.map(t => t.fonction)).toEqual([null,null]);
    expect(trous(copie)).toEqual(trous(e));
  });

  it("conserve IFC/PDF/SVG et les deux CSV octet pour octet à géométrie/révision égales", () => {
    const e = lot(qualifie(), "feuille",
      {type:"vue.creer",params:{id:"v",type:"plan",titre:"Niveau 1",echelle:50,niveauId:"n1"}},
      {type:"feuille.creer",params:{id:"f",titre:"Dalles",numero:"A-201",format:"A3",orientation:"paysage"}},
      {type:"feuille.placer",params:{id:"f",vueId:"v",x:130,y:100}},
    ).etat;
    const sans = {...e,objets:{...e.objets,d:sansPreuvesTremie(dalle(e))}};
    const projet = {id:"p",nom:"Témoin",code:"T"}, options={projet,revision:3,horodatage:"2026-12-19T00:00:00Z"};
    expect(quantites(e)).toEqual(quantites(sans));
    expect(exporterIfc(e,options).contenu).toBe(exporterIfc(sans,options).contenu);
    expect(csvQuantites(e)).toBe(csvQuantites(sans));
    const t = genererTableau(e,"synthese"), s = genererTableau(sans,"synthese");
    expect(csvTableau(t)).toBe(csvTableau(s));
    expect(t.empreinte).toBe(s.empreinte);
    expect(t.sousSections?.[0]?.lignes[2]?.[7]).toBe("trémie d’escalier");
    expect(rapportQuantitesHtml(e,projet,3)).not.toBe(rapportQuantitesHtml(sans,projet,3));
    const avec=composerFeuilleDefinition(e,"f",3,projet)!, autre=composerFeuilleDefinition(sans,"f",3,projet)!;
    expect(avec.empreinte).toBe(autre.empreinte);
    expect(svgFeuille(avec)).toBe(svgFeuille(autre));
    expect(pdfFeuille(avec)).toEqual(pdfFeuille(autre));
  });
});
