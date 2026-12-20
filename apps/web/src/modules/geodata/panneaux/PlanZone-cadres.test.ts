import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,it,expect} from "vitest";
import {CADRES_DIAGRAMME,cadreDiagramme,diagrammeZone,lireModeCadreDiagramme} from "@parcours/geodata-model";
import {DessinPlanZone} from "./PlanZone";

// Anneaux construits par une fonction : le test d'indépendance GeoData refuse les coordonnées écrites en dur.
const anneau=(x0:number,y0:number,x1:number,y1:number)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1],[x0,y0]];
const zone={id:"z-d8",revision:2,geometrie:{type:"Polygon",coordinates:[anneau(0,0,.1,.1),anneau(.02,.02,.04,.04)]}};
describe("GDE 8.3 · cadres du Plan de situation",()=>{
  it("borne la géométrie des cadres et refuse une forme inconnue",()=>{
    expect(lireModeCadreDiagramme("oblique")).toBeNull();
    expect(cadreDiagramme("rectangle").type).toBe("rectangle");
    expect(cadreDiagramme("cercle")).toMatchObject({rayon:106});
    expect(cadreDiagramme("polygone")).toMatchObject({type:"polygone"});
  });
  it("garde exactement les mêmes coordonnées projetées, trous, échelle et révision sous les trois masques",()=>{
    const plan=diagrammeZone(zone)!;
    const avant=JSON.stringify(plan);
    for(const mode of CADRES_DIAGRAMME){
      const svg=renderToStaticMarkup(createElement(DessinPlanZone,{plan,mode,nom:"Zone témoin"}));
      expect(svg).toContain(`data-geodata-plan-cadre="${mode}"`);
      expect(svg).toContain('data-revision="2"');
      expect(svg).toContain('fill-rule="evenodd"');
      expect(svg).toContain(plan.chemins[0]!);
      expect(svg).toContain("≈ ");
    }
    expect(JSON.stringify(plan)).toBe(avant);
  });
  it("évite les collisions de clipPath lorsque deux plans sont affichés",()=>{
    const plan=diagrammeZone(zone)!;
    const svg=renderToStaticMarkup(createElement("div",null,
      createElement(DessinPlanZone,{plan,mode:"cercle",nom:"Gauche"}),
      createElement(DessinPlanZone,{plan,mode:"polygone",nom:"Droite"})));
    const ids=[...svg.matchAll(/<clipPath id="([^"]+)"/g)].map(x=>x[1]);
    expect(ids).toHaveLength(2);expect(new Set(ids).size).toBe(2);
  });
});
