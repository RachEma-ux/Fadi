import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lirePdfRecu } from "@parcours/sandbox-planche-model";
import { PanneauPdfRecu } from "./panneau-pdf-recu";

const source=Buffer.from(readFileSync(new URL("../../../../e2e/fixtures/f156-temoin-reception.b64",import.meta.url),"utf8"),"base64");
const r=lirePdfRecu(source);
if(!r.ok) throw new Error(r.erreur);
const render=(reprendre:boolean,lecture=false)=>renderToStaticMarkup(
  <PanneauPdfRecu pdf={{nom:"Témoin",fichier:null,pages:r.pages}} choisie={0} onChoisir={()=>{}} mode={null} points={[]}
    onPoint={()=>{}} proposition={null} echelleBarre={null} longueurBarre="" onLongueurBarre={()=>{}} echelle="" onEchelle={()=>{}}
    confirmee={null} niveaux={[]} niveau={null} onNiveau={()=>{}} origine={{x:"0",y:"0"}} onOrigine={()=>{}}
    lecture={lecture} executer={()=>{}} disponibilite={()=>({disponible:true,motif:null})} erreur={null} note={null}
    regrouper="calque" onRegrouper={()=>{}} reprendreAplats={reprendre} onReprendreAplats={()=>{}} />,
);
describe("F15.6 · options natives du PDF reçu",()=>{
  it("affiche regroupement, motifs de non-reprise et aucun aplat par défaut",()=>{
    const html=render(false);
    expect(html).toMatch(/<select[^>]+data-planche-pdf-regrouper/);
    expect(html).toContain('value="calque" selected=""');
    expect(html).toContain("transparence");
    expect(html).not.toContain("data-planche-pdf-aplat=");
  });
  it("dessine les deux aplats lisibles avec le trou et bloque les options en lecture seule",()=>{
    const html=render(true,true);
    expect(html.match(/data-planche-pdf-aplat=/g)).toHaveLength(2);
    expect(html).toContain('fill-rule="evenodd"');
    expect(html).toMatch(/<select[^>]+disabled=""[^>]+data-planche-pdf-regrouper/);
  });
});
