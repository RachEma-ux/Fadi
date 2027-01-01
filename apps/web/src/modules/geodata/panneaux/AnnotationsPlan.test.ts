import { describe, expect, it } from "vitest";
import { COMPOSITION_INITIALE, type AnnotationPlan, type Composition, type PreuveRepere } from "@parcours/geodata-model";
import { initial, transition } from "../etat/revisions-diagramme";
import { preuvesARelire, revaliderAnnotations } from "./AnnotationsPlan";

describe("T08 · relecture des repères",()=>{
  const coucheId="temoin",versionId="v1";
  const carte:Composition={...COMPOSITION_INITIALE,couches:[{coucheId,versionId,visible:true,
    opacite:1,filtre:null,style:{mode:"categories"}}]};
  const preuve:PreuveRepere={statut:"mesure",source:"T08",titre:"T08",valeur:0,unite:"m",
    position:[0,0],code:"t",indicateurId:"i",methode:"T08",versionMethode:"v1"};
  const a:AnnotationPlan={coucheId,id:"a",position:[0,0],texte:"T08",repere:{preuve,versionId,
    format:"repere/1",crs:"OGC:CRS84",couleur:"#123456",angle:0,epaisseur:1,taille:20,trait:"continu"}};
  const present={...initial(carte),annotations:[a]};
  const historique={present,passe:[present],futur:[present]};
  it("conserve la mesure nulle si la preuve concorde",()=>{
    expect(revaliderAnnotations(historique,carte,[{coucheId,versionId,preuve}],[a]).present).toBe(present);
  });
  it("ne rétablit pas la preuve absente ou modifiée avec l’historique",()=>{
    for(const options of [[],[{coucheId,versionId,preuve:{...preuve,versionMethode:"v2"}}]]){
      const h=revaliderAnnotations(historique,carte,options,[a]);
      for(const etat of [h.present,transition(h,"annuler").present,transition(h,"retablir").present]){
        expect(etat.annotations?.[0]?.repere.preuve).toBeNull();
      }
    }
    expect(a.repere.preuve).toBe(preuve);
  });
  it("retire uniquement les preuves relues, y compris dans le passé et le futur",()=>{
    const b={...a,id:"b",repere:{...a.repere,preuve:{...preuve,indicateurId:"i1",valeur:1}}};
    const nouvelle={...b,repere:{...b.repere,preuve:{...preuve,indicateurId:"i3",valeur:3}}};
    const ajout={...a,id:"c"};
    const avant={...present,annotations:[a,b]};
    const apres={...present,annotations:[nouvelle,a,ajout]};
    const h=revaliderAnnotations({present:apres,passe:[avant],futur:[apres]},carte,[],avant.annotations);
    for(const e of [h.present,transition(h,"retablir").present]){
      expect(e.annotations?.map(x=>x.repere.preuve)).toEqual([nouvelle.repere.preuve,null,preuve]);
    }
    expect(transition(h,"annuler").present.annotations?.map(x=>x.repere.preuve)).toEqual([null,null]);
    expect(avant.annotations[0]?.repere.preuve).toBe(preuve);
  });
  it("L08 : relit aussi les preuves que seuls Annuler ou Rétablir remontrent",()=>{
    const nue={...present,annotations:[]};
    const h={present:nue,passe:[present],futur:[{...present,annotations:[{...a,repere:{...a.repere,preuve:{...preuve,versionMethode:"v2"}}}]}]};
    const lots=preuvesARelire(h,carte);
    expect(lots.map(l=>l.map(x=>x.repere.preuve))).toEqual([[h.passe[0]!.annotations[0]!.repere.preuve,h.futur[0]!.annotations[0]!.repere.preuve]]);
    const relu=revaliderAnnotations(h,carte,[],lots[0]!);
    for(const sens of ["annuler","retablir"] as const)expect(transition(relu,sens).present.annotations?.[0]?.repere.preuve).toBeNull();
    // Un repère déjà sans preuve, ou d'une autre version, n'est pas demandé.
    expect(preuvesARelire({...h,passe:[],futur:[{...present,annotations:[{...a,repere:{...a.repere,preuve:null}},
      {...a,repere:{...a.repere,versionId:"v0"}}]}]},carte)).toEqual([[]]);
  });
  it("L08 : au-delà de cent références, des lots dont chacun ne juge que les siennes",()=>{
    const beaucoup=Array.from({length:101},(_,i)=>({...a,id:"r"+i,repere:{...a.repere,preuve:{...preuve,code:"c"+i}}}));
    const plein={...present,annotations:beaucoup};
    const lots=preuvesARelire({present:plein,passe:[plein],futur:[]},carte);
    expect(lots.map(l=>l.length)).toEqual([100,1]);
    const h=revaliderAnnotations({present:plein,passe:[],futur:[]},carte,[],lots[1]!);
    expect(h.present.annotations?.map(x=>x.repere.preuve===null)).toEqual([...Array(100).fill(false),true]);
  });
  it("ignore une réponse liée à une carte remplacée",()=>{
    expect(revaliderAnnotations(historique,{...carte},[],[a])).toBe(historique);
  });
});
