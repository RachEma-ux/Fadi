import { describe, it, expect } from "vitest";
import { COMPOSITION_INITIALE, type Composition } from "@parcours/geodata-model";
import { initial, transition, type Historique } from "./revisions-diagramme";
import { valeursDiagramme } from "./diagramme";

describe("T03 historique de présentation",()=>{
  const premier=initial(COMPOSITION_INITIALE);
  const debut:Historique={present:premier,passe:[],futur:[]};
  it("annule puis rétablit ensemble cadre, ordre, visibilité sans modifier l’original",()=>{
    const suivant=transition(debut,{...premier,mode:"cercle",traces:premier.traces.slice().reverse().map(t=>({...t,visible:false}))});
    const retour=transition(suivant,"annuler");
    expect(retour.present).toEqual(initial(COMPOSITION_INITIALE));
    expect(transition(retour,"retablir")).toEqual(suivant);
    expect(transition(retour,{...premier,mode:"polygone"}).futur).toEqual([]);
  });
  it("une nouvelle édition du filtre ne change ni la version ni la composition initiale",()=>{
    const carte:Composition={...COMPOSITION_INITIALE,couches:[{coucheId:"test",versionId:"v1",opacite:1,
      style:{mode:"categories"},visible:true,filtre:{propriete:"nature",operateur:"egal",valeur:"A"}}]};
    const h=transition(debut,{...premier,carte});
    expect(h.present.carte.couches[0]?.versionId).toBe("v1");
    expect(transition(h,"annuler").present.carte.couches).toEqual([]);
  });
  it("distingue zéro et absence documentée",()=>{
    expect(valeursDiagramme([{valeur:0,motifAbsence:null},{valeur:null,motifAbsence:"indisponible"}]))
      .toEqual([{valeur:0,motifAbsence:null},{valeur:null,motifAbsence:"indisponible"}]);
    expect(()=>valeursDiagramme([{valeur:null,motifAbsence:null}])).toThrow();
  });
});
