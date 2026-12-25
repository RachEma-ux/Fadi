import {describe,expect,it} from "vitest";
import {creerFilePropositionsAgents,DUREE_PROPOSITION_AGENT_MS,MAX_PROPOSITION_EN_ATTENTE_PAR_COMPTE,MAX_PROPOSITION_TERMINEE_PAR_COMPTE} from "./agents-propositions-pont.js";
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
  it("issue indéterminée (revue de #767) : listée et marquée, « attente » vers l'agent, sans expiration, réconciliable",()=>{
    let t=0;
    const a=creerFilePropositionsAgents({maintenant:()=>t,id:()=>"x",programmer:()=>{}});
    const p=a.ajouter(data)!;
    const r=a.reserver("a","p1",p.id,"sha")!;
    expect(r.indeterminee).toBe(false);
    r.fermer("indeterminee");
    // Le panneau la garde avec son bouton de reprise (contre-revue #767).
    expect(a.lister("a","p1")).toMatchObject([{id:p.id,indeterminee:true}]);
    expect(a.statut(k,p.id)).toBe("attente");
    a.revoquer("a","j1");
    t+=DUREE_PROPOSITION_AGENT_MS*2;
    const r2=a.reserver("a","p1",p.id,"sha")!;
    expect(r2.indeterminee).toBe(true);
    expect(r2.courante()).toBe(false);
    // Absence attestée après l'échéance initiale : le nouvel accord ouvre une fenêtre neuve.
    r2.rouvrir();
    expect(r2.indeterminee).toBe(true);
    expect(r2.courante()).toBe(true);
    r2.fermer("appliquee");
    expect(a.reserver("a","p1",p.id,"sha")).toBeNull();
    const q=creerFilePropositionsAgents({maintenant:()=>0,id:()=>"y",programmer:()=>{}});
    const pq=q.ajouter(data)!;
    q.reserver("a","p1",pq.id,"sha")!.fermer("indeterminee");
    const rq=q.reserver("a","p1",pq.id,"sha")!;
    rq.rouvrir();
    expect(rq.courante()).toBe(true);
    rq.fermer("attente");
    expect(q.lister("a","p1").map((x)=>x.id)).toEqual([pq.id]);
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
  it("limite par compte, propositions en attente seulement : deux comptes ne se gênent pas",()=>{
    let i=0;
    const a=creerFilePropositionsAgents({maintenant:()=>0,id:()=>String(++i),programmer:()=>{}}),b={...data,compte:"b",jeton:"jb"};
    const gardee=a.ajouter(b)!,refusees=Array.from({length:200},()=>{
      const p=a.ajouter(data)!;a.reserver("a","p1",p.id,"sha")!.fermer("refusee");return p.id;
    });
    for(let n=0;n<MAX_PROPOSITION_EN_ATTENTE_PAR_COMPTE;n++)expect(a.ajouter(data)).not.toBeNull();
    expect(a.ajouter(data)).toBeNull();
    // L'autre compte garde sa proposition, et toute sa place.
    expect(a.statut(b,gardee.id)).toBe("attente");
    for(let n=1;n<MAX_PROPOSITION_EN_ATTENTE_PAR_COMPTE;n++)expect(a.ajouter(b)).not.toBeNull();
    expect(a.ajouter(b)).toBeNull();
    expect(a.lister("b","p1").map((p)=>p.id)).toContain(gardee.id);
    // Les dernières issues répondent encore, les plus anciennes du même compte sont oubliées.
    expect(a.statut(k,refusees.at(-1)!)).toBe("refusee");
    expect(refusees.filter((id)=>a.statut(k,id)==="refusee").length).toBeLessThanOrEqual(MAX_PROPOSITION_TERMINEE_PAR_COMPTE);
  });
});
