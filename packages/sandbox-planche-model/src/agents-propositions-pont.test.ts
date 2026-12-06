import {describe,expect,it} from "vitest";
import {creerFilePropositionsAgents,DUREE_PROPOSITION_AGENT_MS} from "./agents-propositions-pont.js";
import {lireDemandeProposition} from "./agents-propositions.js";
const demande=lireDemandeProposition({versionBase:1,demande:"Déplacer",
  portee:{genre:"groupe",id:"o1"},proposition:{contrat:"planche-actions/1",nom:"Déplacement",actions:[{action:"deplacer",params:{elements:"o1",vecteur:[1,0,0]}}]}})!;
const k={compte:"a",jeton:"j1",planche:"p1"},data={...k,demande,empreinte:"sha",base:"base",nomJeton:"Agent",bilan:{crees:[],modifies:["o1"],effaces:[]}};
describe("file des propositions explicites",()=>{
  it("isole compte, jeton, Planche et empreinte ; consommation unique",()=>{
    const a=creerFilePropositionsAgents({maintenant:()=>0,id:()=>"x",programmer:()=>{}});
    const p=a.ajouter(data)!;
    expect(a.lister("b","p1")).toEqual([]);
    expect(a.statut({...k,jeton:"j2"},p.id)).toBe("indisponible");
    expect(a.reserver("a","p1",p.id,"autre")).toBeNull();
    expect(a.reserver("a","p2",p.id,"sha")).toBeNull();
    const r=a.reserver("a","p1",p.id,"sha")!;
    expect(a.reserver("a","p1",p.id,"sha")).toBeNull();
    expect(r.courante()).toBe(true);
    r.fermer("appliquee");r.fermer("attente");
    expect(a.statut(k,p.id)).toBe("appliquee");
    expect(a.reserver("a","p1",p.id,"sha")).toBeNull();
  });
  it("l’expiration et la révocation annulent même un accord pendant un traitement",()=>{
    let t=1,i=0;
    const a=creerFilePropositionsAgents({maintenant:()=>t,id:()=>String(++i),programmer:()=>{}});
    const p=a.ajouter(data)!;
    const r=a.reserver("a","p1",p.id,"sha")!;
    a.revoquer("a","j1");expect(r.courante()).toBe(false);
    r.fermer("appliquee");expect(a.statut(k,p.id)).toBe("refusee");
    const q=a.ajouter(data)!;
    const r2=a.reserver("a","p1",q.id,"sha")!;
    t+=DUREE_PROPOSITION_AGENT_MS;expect(r2.courante()).toBe(false);
    r2.fermer("perimee");expect(a.statut(k,q.id)).toBe("indisponible");
  });
});
