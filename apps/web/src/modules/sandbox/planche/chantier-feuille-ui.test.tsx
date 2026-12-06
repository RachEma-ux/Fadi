import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe,expect,it } from "vitest";
import { ajouterRectangle,creerFeuille,ajouterFenetre,creerReserve,modifierChantierFeuille,composerFeuille,modeleVide,v3 } from "@parcours/sandbox-planche-model";
import { PanneauChantierFeuille } from "./panneau-chantier-feuille";
import { ComparaisonDocumentaireUi } from "./comparaison-documentaire-ui";
import { t } from "../messages";
const ok=<T extends {ok:boolean}>(r:T):Extract<T,{ok:true}>=>{
  if(!r.ok) throw new Error(JSON.stringify(r));return r as Extract<T,{ok:true}>;
};
describe("C2 D8 dans la Planche",()=>{
  it("montre le PV préparé et la réserve dans la feuille, sans inclure les octets photo avant la demande",()=>{
    const sol=ajouterRectangle(modeleVide(),v3(0,0,0),v3(4,0,0),v3(0,3,0)).modele;
    const r=ok(creerReserve(sol,{point:v3(1,1,0),objet:null,aujourdhui:"2026-12-06",photo:"data:image/jpeg;base64,AAAB"}));
    const f=ok(creerFeuille(r.modele,{numero:"01",nom:"Local"}));
    const w=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:30}));
    const a=ok(modifierChantierFeuille(w.modele,f.id,{type:"lier",reserve:r.id,fenetre:w.id}));
    const b=ok(modifierChantierFeuille(a.modele,f.id,{type:"pv",reserves:[r.id]}));
    const feuille=b.modele.annotations!.feuilles![f.id]!;
    const page=composerFeuille(b.modele,feuille,{projet:"Projet",phase:"Phase",titre:"Titre",date:"Date",numero:"N°",indice:"Indice",echelles:"Échelles",vueDessus:"Dessus"});
    const h=renderToStaticMarkup(createElement(PanneauChantierFeuille,{modele:b.modele,feuille,composition:page,lecture:true,agir:()=>false,ouvrirReserve:()=>{},choisirFenetre:()=>{}}));
    expect(h).toContain('data-repere-visible="oui"');
    expect(h).toContain("data-planche-pv-apercu");
    expect(h).toContain(t("planche.d8.pv-selection",{n:"1"}));
    expect(h).not.toContain("AAAB");
    expect(h).not.toContain(t("planche.d8.pv-preparer"));
  });
  it("ne déclenche pas de rendu SVG lorsque le volet n’a pas été ouvert",()=>{
    const h=renderToStaticMarkup(createElement(ComparaisonDocumentaireUi,{modele:modeleVide(),variantes:[]}));
    expect(h).toContain("data-planche-comparaison-documentaire");
    expect(h).not.toContain("data:image/svg+xml");
  });
});
