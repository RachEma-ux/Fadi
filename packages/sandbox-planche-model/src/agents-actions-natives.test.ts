import {describe,expect,it} from "vitest";
import {executerAblanc,validerProposition,CONTRAT_ACTIONS_AGENT} from "./agents-planche.js";
import {simulerPropositionAgent} from "./agents-propositions.js";
import {lireScriptProposeAgent} from "./agents-script-propose.js";
import {ajouterRectangle,grouper,modeleVide,type Modele} from "./geometrie-libre.js";
import {creerLocal} from "./locaux.js";
import {ajouterNiveau,modifierSolFini,rattacherAuNiveau} from "./niveaux.js";
import {modifierBaie,poserBaie} from "./baies.js";
import {poserMurs} from "./murs.js";
import {menuiseriesDuModele,poserMenuiserie,suivreMenuiseries} from "./menuiseries-generees.js";
import {modifierDalle,poserDalle} from "./dalles.js";
import {modifierToiture,poserToiture} from "./toitures.js";
import {modifierEscalier,poserEscalier} from "./escaliers.js";
import {effetsNatifs,type IdActionNative} from "./agents-actions-natives.js";
import {v3} from "./vecteur.js";

const ok = <T extends {ok:boolean}>(r:T)=>{if(!r.ok)throw Error(JSON.stringify(r));return r as Extract<T,{ok:true}>;};
const rect=[v3(0,0,0),v3(8,0,0),v3(8,6,0),v3(0,6,0)];
const niveau=(m:Modele=modeleVide(),altitude=0)=>ok(ajouterNiveau(m,{nom:`Étage ${altitude}`,altitude,hauteur:3}));
const rectangle=()=>ajouterRectangle(modeleVide(),v3(0,0,0),v3(4,0,0),v3(0,3,0));
const proposition=(action:IdActionNative,params:object)=>ok(validerProposition({
  contrat:CONTRAT_ACTIONS_AGENT,nom:"Témoin natif",actions:[{action,params}]})).proposition;
function verifier(m:Modele, id:string, op:IdActionNative, params:object, direct:Modele){
  const p=proposition(op,params);
  const r=simulerPropositionAgent(m,1,{versionBase:1,portee:{genre:"selection",ids:[id]},demande:"Témoin",proposition:p});
  const resultat=ok(r);
  expect(resultat.modele).toEqual(direct);
  expect([...resultat.bilan.modifies,...resultat.bilan.effaces]).toContain(id);
}

describe("F23.5 — actions natives et portée",()=>{
  it("local déclaré = commande native, inclut la face modifiée même sans géométrie déplacée",()=>{
    const x=rectangle(), face=Object.keys(x.modele.racine.faces)[0]!;
    verifier(x.modele,face,"declarerlocal",{face,numero:"01",nom:"Salon",usage:"Habitation"},
      ok(creerLocal(x.modele,face,{numero:"01",nom:"Salon",usage:"Habitation"})).modele);
    const r=executerAblanc(proposition("declarerlocal",{face,numero:"01",nom:"Salon"}),x.modele,{portee:["e-ailleurs"],controlerChaqueEtape:true});
    expect(r).toMatchObject({ok:false,refus:{genre:"hors_portee",elements:[face]}});
    expect(r.modele).toBe(x.modele);
  });
  it("rattache au niveau lu sans l’étendre à la portée de modification",()=>{
    const n=niveau();
    const f=ajouterRectangle(n.modele,rect[0]!,v3(4,0,0),v3(0,3,0)).modele;
    const g=grouper(f,Object.keys(f.racine.faces),{nom:"Objet"});
    const objet=Object.keys(g.modele.racine.occurrences)[0]!;
    const ref=rattacherAuNiveau(g.modele,[objet],n.id);
    if("erreur" in ref)throw Error(ref.erreur);
    verifier(g.modele,objet,"rattacherniveau",{objet,niveau:n.id},ref.modele);
    const faux=lireScriptProposeAgent(`planche.rattacherniveau("${objet}", "$0");`,"Témoin");
    expect(faux).toMatchObject({ok:false,motif:"parametres"});
  });
  it("redimensionne une baie de son mur, et refuse une baie qui déborde",()=>{
    const m=ok(poserMurs(modeleVide(),[[v3(0,0,0),v3(4,0,0)]],{epaisseur:.2,hauteur:2.5,reference:"axe"}));
    const id=m.ids[0]!;
    const b=ok(poserBaie(m.modele,id,{genre:"fenetre",distance:1,largeur:1.2,hauteur:1.2,allege:.9,vantaux:2,main:"gauche",cote:"gauche"}));
    const mur=b.modele.annotations!.murs![id]!.occurrence;
    verifier(b.modele,mur,"dimensionnerbaie",{mur,baie:b.id,largeur:1.3,hauteur:1.25},
      ok(modifierBaie(b.modele,id,b.id,{largeur:1.3,hauteur:1.25})).modele);
    const r=executerAblanc(proposition("dimensionnerbaie",{mur,baie:b.id,largeur:15,hauteur:1.25}),b.modele,{portee:[mur],controlerChaqueEtape:true});
    expect(r).toMatchObject({ok:false,refus:{genre:"action",cle:"natif"}});
    expect(r.modele).toBe(b.modele);
  });
  it("redimensionner une baie fait suivre sa menuiserie générée, comme dans la Planche (revue Codex de #767)",()=>{
    const m=ok(poserMurs(modeleVide(),[[v3(0,0,0),v3(5,0,0)]],{epaisseur:.3,hauteur:2.7,reference:"axe"}));
    const id=m.ids[0]!;
    const b=ok(poserBaie(m.modele,id,{genre:"fenetre",distance:1,largeur:1,hauteur:1.25,allege:.95,vantaux:1,main:"gauche",cote:"gauche"}));
    const P={dormant:.07,profondeur:.07,ouvrant:.06,vitrage:.024,seuil:.02,pose:"tableau",decalage:.1,colonnes:2,rangees:3,petitBois:.03} as const;
    const g=ok(poserMenuiserie(b.modele,id,b.id,P));
    const mur=g.modele.annotations!.murs![id]!.occurrence;
    // Portée : le mur seul. La menuiserie qui suit sa baie est une conséquence admise avec lui.
    const portee=[mur];
    const r=executerAblanc(proposition("dimensionnerbaie",{mur,baie:b.id,largeur:1.6,hauteur:1.25}),g.modele,{portee,controlerChaqueEtape:true});
    if(!r.ok)throw Error(JSON.stringify(r.refus));
    // Le modèle accepté est déjà suivi : rien ne reste à recalculer après la pose distante.
    expect(suivreMenuiseries(r.modele)).toBe(r.modele);
    const avant=g.modele.annotations!.menuiseriesGenerees![g.id]!,apres=r.modele.annotations!.menuiseriesGenerees![g.id]!;
    expect(menuiseriesDuModele(r.modele)).toHaveLength(1);
    expect(JSON.stringify(apres)).not.toBe(JSON.stringify(avant));
  });
  it("dalle et toiture : même remodélisation native, trémie et données de toit conservées",()=>{
    const tr=[v3(2,2,0),v3(3,2,0),v3(3,3,0),v3(2,3,0)];
    const d=ok(poserDalle(modeleVide(),rect,[tr],{epaisseur:.22,usage:"plancher",decalage:0},null));
    const dalle=d.modele.annotations!.dalles![d.id]!.occurrence;
    verifier(d.modele,dalle,"epaissirdalle",{dalle,epaisseur:.31},
      ok(modifierDalle(d.modele,d.id,{epaisseur:.31})).modele);
    const t=ok(poserToiture(d.modele,rect,{type:"deux-pans",pente:35,epaisseur:.25,decalage:3},null));
    const toiture=t.modele.annotations!.toitures![t.id]!.occurrence;
    verifier(t.modele,toiture,"epaissirtoiture",{toiture,epaisseur:.31},
      ok(modifierToiture(t.modele,t.id,{epaisseur:.31})).modele);
  });
  it("escalier natif reconnu : largeur et identité du natif, pas une volée simulée",()=>{
    const a=niveau(), b=niveau(a.modele,3);
    const m=ok(modifierSolFini(ok(modifierSolFini(b.modele,a.id,.03)).modele,b.id,.03)).modele;
    const e=ok(poserEscalier(m,v3(0,0,0),v3(4.2,0,0),{depart:a.id,arrivee:b.id,largeur:1,contremarches:16,paillasse:.18}));
    const escalier=e.modele.annotations!.escaliers![e.id]!.occurrence;
    verifier(e.modele,escalier,"elargirescalier",{escalier,largeur:1.3},ok(modifierEscalier(e.modele,e.id,{largeur:1.3})).modele);
  });
  it("recense les deux occurrences d'une définition partagée modifiée",()=>{
    const r=rectangle().modele;
    const g=grouper(r,Object.keys(r.racine.faces),{nom:"Groupe"}).modele;
    const o=Object.values(g.racine.occurrences)[0]!, d=g.definitions[o.definition]!;
    const avant={...g,racine:{...g.racine,occurrences:{...g.racine.occurrences,oTest:{...o,id:"oTest"}}}};
    const apres={...avant,definitions:{...avant.definitions,[d.id]:{...d,nom:"Autre nom"}}};
    expect(effetsNatifs(avant,apres)).toEqual([o.id,"oTest"].sort());
  });
});
