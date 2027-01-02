import { describe, it, expect } from "vitest";
import { COMPOSITION_INITIALE, FORMAT_DIAGRAMME, type DefinitionDiagramme, type Composition, type VueDiagramme } from "@parcours/geodata-model";
import { clePreuveEcriture, editerDiagramme, gabaritCompatible, initial, transition, type Etat, type Historique } from "./revisions-diagramme";
import { adapterRecit, avecRecit, avecVue, recitDe, vueDe, type Recit } from "./recit-diagramme";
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

describe("récit gardé quand la preuve tombe",()=>{
  const calque=(coucheId:string)=>({coucheId,versionId:"v1",visible:true,opacite:1,style:{mode:"categories" as const},filtre:null});
  const carte:Composition={...COMPOSITION_INITIALE,couches:["a","b","c"].map(calque)};
  const timeline:Recit=[{id:"un",instantMs:0,couches:["a"],titre:"Un"},{id:"deux",instantMs:1000,couches:["a","b"],titre:"Deux"},{id:"trois",instantMs:2000,couches:["c"]}];
  const definition:DefinitionDiagramme={
    format:FORMAT_DIAGRAMME,id:"temoin",revision:1,gabarit:{id:"superposition",version:"1"},
    demande:{format:"geospatial-diagram-reference/1",zone:{zoneId:"z",revision:1,crsSource:"OGC:CRS84"},
      composition:{carteId:"carte",revision:1},methode:{id:"temoin",version:"1"}},
    sources:[],decoupage:{mode:"aucun"},disponibilite:{etat:"disponible"},resultats:[],
    presentation:{carte,legende:[],masque:null,projection:"orthographique",espacementM:0,annotations:[],timeline},
  };
  const feuille={gabarit:"superposition",version:"1",orientation:"paysage",legende:"droite",terrain:null} as const;
  const etat:Etat={...initial(carte),definition,feuille};
  const sans=(...ids:string[])=>({...carte,couches:carte.couches.filter(k=>!ids.includes(k.coucheId))});
  it("filtre, version et gabarit gardent le récit entier",()=>{
    const filtre={propriete:"code",operateur:"egal",valeur:"a"} as const;
    for(const m of [{carte:{...carte,couches:carte.couches.map(k=>({...k,filtre}))}},
      {carte:{...carte,couches:carte.couches.map(k=>({...k,versionId:"v2"}))}},{feuille:{...feuille,gabarit:"situation" as const}}]){
      const suivant=editerDiagramme(etat,m);
      expect(suivant.definition).toBeUndefined();
      expect(suivant.recit).toEqual(timeline);
    }
  });
  it("un calque retiré quitte ses chapitres ; seul un chapitre resté sans calque disparaît",()=>{
    const {recit,perte}=adapterRecit(timeline,sans("b","c"));
    expect(recit?.map(c=>[c.id,c.couches])).toEqual([["un",["a"]],["deux",["a"]]]);
    expect(perte).toEqual({retires:["trois"],reduits:["Deux"]});
    expect(editerDiagramme(etat,{carte:sans("b","c")}).recit).toEqual(recit);
    expect(adapterRecit(timeline,sans("a","b","c"))).toEqual({perte:{retires:["Un","Deux","trois"],reduits:[]}});
    expect(adapterRecit(timeline,carte)).toEqual({recit:timeline});
  });
  it("suit les retraits suivants, s’annule, et revient avec la preuve nouvelle",()=>{
    const un=editerDiagramme(etat,{carte:sans("c")}),deux=editerDiagramme(un,{carte:sans("b","c")});
    expect(deux.recit?.map(c=>c.id)).toEqual(["un","deux"]);
    expect(deux.recit?.[1]?.couches).toEqual(["a"]);
    const h=transition(transition({present:etat,passe:[],futur:[]},un),deux);
    expect(transition(transition(h,"annuler"),"annuler").present.definition?.presentation.timeline).toBe(timeline);
    const {timeline:_ancien,...presentation}=definition.presentation;
    expect(avecRecit({...definition,presentation},recitDe(un),sans("c")).presentation.timeline?.map(c=>c.id)).toEqual(["un","deux"]);
    expect("timeline" in avecRecit({...definition,presentation},undefined,carte).presentation).toBe(false);
  });
  it("le point de vue 3D suit le même chemin : mis de côté avec la preuve, rendu avec elle (GEO-100)",()=>{
    const vue:VueDiagramme={type:"deux-points",azimutDeg:220,hauteurOeilM:12,zoom:1,cadre:[0,0]};
    const pose:Etat={...etat,definition:avecVue(definition,vue)};
    expect([vueDe(etat),vueDe(pose),pose.definition?.presentation.timeline]).toEqual([undefined,vue,timeline]);
    const sansPreuve=editerDiagramme(pose,{carte:sans("c")});
    expect([sansPreuve.definition,vueDe(sansPreuve)]).toEqual([undefined,vue]);
    expect(vueDe(editerDiagramme(sansPreuve,{carte:sans("b","c")}))).toEqual(vue);
    expect(vueDe({definition:avecVue(definition,vueDe(sansPreuve))})).toEqual(vue);
    expect("vue" in avecVue(pose.definition!,undefined).presentation).toBe(false);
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
