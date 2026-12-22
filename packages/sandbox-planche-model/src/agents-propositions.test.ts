import {describe,expect,it} from "vitest";
import { aContenuSite,ajouterRectangle,creerGroupeDepuisFaces,definirDonneesOccurrence,empreintePlanche,marquerSiteImporte,modeleVide,v3 } from "./index.js";
import { lireDemandeProposition,simulerPropositionAgent } from "./agents-propositions.js";
import { MAX_DUREE_SIMULATION_PROPOSITION_MS,MAX_TRAVAIL_PROPOSITION,executerAblanc } from "./agents-planche.js";
const m=ajouterRectangle(modeleVide(),v3(0,0,0),v3(2,0,0),v3(0,3,0)).modele;
const face=Object.keys(m.racine.faces)[0]!,arete=Object.keys(m.racine.aretes)[0]!;
const lot={versionBase:3,portee:{genre:"selection",ids:[face,...Object.keys(m.racine.aretes)]},demande:"Déplacer la face",
  proposition:{contrat:"planche-actions/1",nom:"Déplacement",actions:[{action:"deplacer",params:{vecteur:[0,0,1],elements:[face]}}]}};
describe("proposition confirmée de Planche",()=>{
  it("simule en utilisant la sélection autorisée, et refuse une version différente",()=>{
    const r=simulerPropositionAgent(m,3,lot);
    expect(r).toMatchObject({ok:true,bilan:{modifies:expect.arrayContaining([face])}});
    expect(simulerPropositionAgent(m,4,lot)).toEqual({ok:false,raison:"perimee"});
    expect(Object.values(m.racine.sommets).every(s=>s.position.z===0)).toBe(true);
  });
  it("garde la mémoire d'un site importé que la proposition efface ; un dessin sans site n'en reçoit pas",()=>{
    const t=creerGroupeDepuisFaces(m,[[[v3(9,0,0),v3(12,0,0),v3(12,3,0)]]],{nom:"Talus"});
    const avec=definirDonneesOccurrence(t.modele,t.occurrence,{"contexte-analyses":{a:1}} as never).modele;
    const efface=(x:typeof m,id:string)=>simulerPropositionAgent(x,3,{versionBase:3,portee:{genre:"selection",ids:[id]},demande:"Effacer",proposition:{contrat:"planche-actions/1",nom:"Effacer",actions:[{action:"effacer",params:{elements:[id]}}]}});
    const r=efface(avec,t.occurrence),sans=efface(t.modele,t.occurrence);
    if(!r.ok||!sans.ok)throw new Error("refusée");
    expect(Object.keys(r.modele.racine.occurrences)).toEqual([]);
    expect(aContenuSite(r.modele)).toBe(true);
    expect(aContenuSite(sans.modele)).toBe(false);
    // Le serveur et l'écran simulent chacun de leur côté : même résultat, même empreinte.
    const deux=efface(JSON.parse(JSON.stringify(avec)),t.occurrence);
    expect(deux.ok&&empreintePlanche(deux.modele)).toBe(empreintePlanche(r.modele));
    expect(empreintePlanche(marquerSiteImporte(r.modele))).toBe(empreintePlanche(r.modele));
  });
  it("refuse les effets indirects hors portée et la fausse identité",()=>{
    expect(simulerPropositionAgent(m,3,{...lot,portee:{genre:"selection",ids:[face]}})).toMatchObject({ok:false,raison:"portee",refus:{elements:expect.arrayContaining([arete])}});
    expect(simulerPropositionAgent(m,3,{...lot,portee:{genre:"groupe",id:"constructor"}})).toEqual({ok:false,raison:"portee"});
    expect(lireDemandeProposition({...lot,acteur:"Agent"})).toBeNull();
  });
  it("refuse la première étape hors portée même si une action ultérieure en efface l’effet",()=>{
    const p={...lot,portee:{genre:"selection",ids:[face]},proposition:{...lot.proposition,
      actions:[{action:"deplacer",params:{elements:face,vecteur:[0,0,1]}},{action:"deplacer",params:{elements:face,vecteur:[0,0,-1]}}]}};
    const r=simulerPropositionAgent(m,3,p);
    expect(r).toMatchObject({ok:false,raison:"portee",refus:{elements:expect.arrayContaining([arete])}});
  });
  it("ordonne les clés sans conserver les tableaux reçus ni accepter un lot hors catalogue",()=>{
    const initial=structuredClone(lot),r=lireDemandeProposition(initial);
    expect(Object.keys(r!.proposition.actions[0]!.params)).toEqual(["elements","vecteur"]);
    initial.proposition.actions[0]!.params.vecteur[0]=99;
    expect(r!.proposition.actions[0]!.params.vecteur).toEqual([0,0,1]);
    expect(lireDemandeProposition({...lot,proposition:{...lot.proposition,actions:[{action:"code",params:{}}]}})).toBeNull();
  });
  it("borne le travail cumulé : des copies enchaînées sur $0, $1… sont refusées avant d'épuiser la mémoire (revue Codex de #767)",()=>{
    const tout=[face,...Object.keys(m.racine.aretes)];
    const chaine={...lot,portee:{genre:"selection",ids:tout},proposition:{...lot.proposition,nom:"Copies",actions:[
      {action:"copier",params:{elements:tout,vecteur:[3,0,0],nombre:100}},
      {action:"copier",params:{elements:"$0",vecteur:[0,4,0],nombre:500}},
      {action:"copier",params:{elements:"$1",vecteur:[0,0,2],nombre:500}}]}};
    const r=simulerPropositionAgent(m,3,chaine);
    expect(r).toMatchObject({ok:false,raison:"refusee",refus:{genre:"budget",action:1}});
    const leger={...chaine,proposition:{...chaine.proposition,actions:[{action:"copier",params:{elements:tout,vecteur:[3,0,0],nombre:3}}]}};
    expect(simulerPropositionAgent(m,3,leger)).toMatchObject({ok:true});
    expect(MAX_TRAVAIL_PROPOSITION).toBeGreaterThan(5*3);
  });
  it("borne la durée de la simulation entière, contrôlée avant et après chaque étape (revue Codex A de #767)",()=>{
    const d=lireDemandeProposition(lot)!;
    const ids=[face,...Object.keys(m.racine.aretes)];
    let t=0;
    const lente=executerAblanc(d.proposition!,m,{portee:ids,selection:ids,controlerChaqueEtape:true,budget:true,horloge:()=>(t+=MAX_DUREE_SIMULATION_PROPOSITION_MS*0.75)});
    expect(lente).toMatchObject({ok:false,refus:{genre:"budget",action:0}});
    const rapide=executerAblanc(d.proposition!,m,{portee:ids,selection:ids,controlerChaqueEtape:true,budget:true,horloge:()=>0});
    expect(rapide.ok).toBe(true);
    // Le bilan final est mesuré : une horloge qui ne dépasse qu'à la toute dernière lecture refuse aussi.
    let lectures=0;const n=d.proposition!.actions.length*2+1;
    const finale=executerAblanc(d.proposition!,m,{portee:ids,selection:ids,controlerChaqueEtape:true,budget:true,
      horloge:()=>(++lectures>n?MAX_DUREE_SIMULATION_PROPOSITION_MS*2:0)});
    expect(finale).toMatchObject({ok:false,refus:{genre:"budget"}});
    expect(lectures).toBe(n+1);
    // Sans budget (Planche locale), l'horloge n'est pas consultée.
    expect(executerAblanc(d.proposition!,m,{horloge:()=>{throw new Error("horloge lue");}}).ok).toBe(true);
  });
});
