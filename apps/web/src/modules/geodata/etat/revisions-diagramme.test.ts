import { describe, it, expect } from "vitest";
import { COMPOSITION_INITIALE, FORMAT_DIAGRAMME, type DefinitionDiagramme, type Composition } from "@parcours/geodata-model";
import { clePreuveEcriture, editerDiagramme, gabaritCompatible, initial, transition, type Historique } from "./revisions-diagramme";
import { valeursDiagramme } from "./diagramme";

describe("T03 historique de présentation",()=>{
  const premier=initial(COMPOSITION_INITIALE);
  const debut:Historique={present:premier,passe:[],futur:[]};
  it("préserve le gabarit et la version de la preuve avant envoi",()=>{
    const requis={id:"superposition",version:"1"};
    expect(gabaritCompatible(undefined,"situation","1")).toBe(true);
    expect(gabaritCompatible(requis,"superposition","1")).toBe(true);
    expect(gabaritCompatible(requis,"situation","1")).toBe(false);
    expect(gabaritCompatible(requis,"superposition","2")).toBe(false);
    expect(gabaritCompatible(requis,undefined,undefined)).toBe(false);
  });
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

describe("L09-R2 identité analytique",()=>{
  const carte:Composition={...COMPOSITION_INITIALE,couches:["a","b"].map(coucheId=>({
    coucheId,versionId:"v1",visible:true,opacite:1,style:{mode:"categories"},filtre:null,
  }))};
  const gabarit={id:"superposition",version:"1"} as const;
  const definition:DefinitionDiagramme={
    format:FORMAT_DIAGRAMME,id:"temoin",revision:1,gabarit,
    demande:{format:"geospatial-diagram-reference/1",zone:{zoneId:"z",revision:1,crsSource:"OGC:CRS84"},
      composition:{carteId:"carte",revision:1},methode:{id:"temoin",version:"1"}},
    sources:[],decoupage:{mode:"aucun"},disponibilite:{etat:"disponible"},resultats:[],
    presentation:{carte,legende:[],masque:null,projection:"orthographique",espacementM:0,annotations:[]},
  };
  const feuille={gabarit:gabarit.id,version:gabarit.version,orientation:"paysage",legende:"droite",terrain:null} as const;
  const etat={...initial(carte),definition,feuille};
  it("conserve la définition exacte pour les changements de présentation",()=>{
    const suivant=editerDiagramme(etat,{feuille:{...feuille,orientation:"portrait",legende:"dessous"},
      carte:{...carte,couches:[...carte.couches].reverse().map(k=>({...k,
        visible:false,opacite:0,style:{mode:"simple",couleur:"#006688"}}))}});
    expect(suivant.definition).toBe(definition);
    expect(suivant.preuveInvalidee).toBeUndefined();
  });
  it("une version, un filtre ou un retrait de couche invalide la preuve",()=>{
    for(const couches of [carte.couches.slice(1),carte.couches.map(k=>({...k,versionId:"v2"})),
      carte.couches.map(k=>({...k,filtre:{propriete:"code",operateur:"egal",valeur:"a"} as const}))]){
      const suivant=editerDiagramme(etat,{carte:{...carte,couches}});
      expect(suivant.definition).toBeUndefined();
      expect(suivant.preuveInvalidee).toBe("sources");
    }
  });
  it("le changement de gabarit est réversible par l’historique",()=>{
    const autre=editerDiagramme(etat,{feuille:{...feuille,gabarit:"situation"}});
    expect(autre.definition).toBeUndefined();
    expect(autre.preuveInvalidee).toBe("gabarit");
    const h=transition({present:etat,passe:[],futur:[]},autre);
    expect(transition(h,"annuler").present.definition).toBe(definition);
  });
});

describe("L05-R5 · identité de la preuve refusée à l’écriture",()=>{
  const zone={id:"zone",revision:1};
  const couche={coucheId:"a",versionId:"a1",opacite:1,visible:true,style:{mode:"categories" as const},filtre:null};
  const autre={...couche,coucheId:"b",versionId:"b1"};
  const carte={...COMPOSITION_INITIALE,couches:[couche,autre]};
  it("conserve le blocage pour un changement graphique, même après réordonnancement",()=>{
    const cle=clePreuveEcriture(zone,carte);
    expect(clePreuveEcriture(zone,{...carte,couches:[autre,{...couche,visible:false}]})).toBe(cle);
    expect(clePreuveEcriture(zone,{...carte,couches:[couche,{...autre,versionId:"b2"}]})).not.toBe(cle);
    expect(clePreuveEcriture({...zone,revision:2},carte)).not.toBe(cle);
    expect(carte.couches[0]).toBe(couche);
  });
  it("distingue une preuve recalculée d’une copie de la même preuve",()=>{
    const cle=clePreuveEcriture(zone,carte,[{id:"calcul-1"}]);
    expect(clePreuveEcriture(zone,structuredClone(carte),[{id:"calcul-1"}])).toBe(cle);
    expect(clePreuveEcriture(zone,carte,[{id:"calcul-2"}])).not.toBe(cle);
    expect(clePreuveEcriture(zone,carte)).not.toBe(cle);
  });
});
