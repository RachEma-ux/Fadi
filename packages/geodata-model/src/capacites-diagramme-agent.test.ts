import { describe, it, expect } from "vitest";
import { admettreIntentionDiagrammeAgent, type ContexteDiagrammeAgent, type IntentionDiagrammeAgent } from "./capacites-diagramme-agent.js";
const portee={espaceId:"espace-1",projetId:"projet-1",varianteId:"variante-1",revisionId:"r-1"};
const source={coucheId:"terrain",versionId:"v1",qualifiee:true,disponible:true,
  droits:{consultation:"autorise",calcul:"autorise",export:"refuse"}};
const ctx:ContexteDiagrammeAgent={hote:"studio",portee,lectureAutorisee:true,propositionAutorisee:true,sourcesLues:[source]};
const demande=(intention:IntentionDiagrammeAgent)=>({intention,portee,sources:[{coucheId:"terrain",versionId:"v1"}]});

describe("GDE · pré-admission de capacités agent",()=>{
  it("distingue lecture, simulation sans effet externe, proposition à confirmer",()=>{
    expect(admettreIntentionDiagrammeAgent(ctx,demande("consulter"))).toEqual({ok:true,suite:"lecture"});
    expect(admettreIntentionDiagrammeAgent(ctx,demande("simuler"))).toEqual({ok:true,suite:"simulation-ephemere"});
    expect(admettreIntentionDiagrammeAgent(ctx,demande("proposer"))).toEqual({ok:true,suite:"proposition-a-confirmer"});
  });
  it("n'expose jamais confirmation, écriture, export ni proposition Planche",()=>{
    for(const intention of ["valider","ecrire","exporter"] as const)
      expect(admettreIntentionDiagrammeAgent(ctx,demande(intention))).toEqual({ok:false,cause:"intentions-non-exposees"});
    expect(admettreIntentionDiagrammeAgent({...ctx,hote:"planche"},demande("proposer"))).toEqual({ok:false,cause:"intentions-non-exposees"});
  });
  it("impose révision, variante et projet exacts indépendamment du contenu",()=>{
    for(const champ of Object.keys(portee)) {
      expect(admettreIntentionDiagrammeAgent(ctx,{...demande("simuler"),portee:{...portee,[champ]:"autre"}})).toEqual({ok:false,cause:"hors-portee"});
    }
  });
  it("refuse une version absente, retirée, provisoire ou répétée",()=>{
    for(const sourceLue of [{...source,disponible:false},{...source,qualifiee:false},{...source,versionId:"v2"}]) {
      expect(admettreIntentionDiagrammeAgent({...ctx,sourcesLues:[sourceLue]},demande("simuler"))).toEqual({ok:false,cause:"indisponible"});
    }
    expect(admettreIntentionDiagrammeAgent({...ctx,sourcesLues:[source,source]},demande("simuler"))).toEqual({ok:false,cause:"indisponible"});
  });
  it("un droit de consulter ne s'étend ni au calcul ni à la proposition",()=>{
    const lecture={...ctx,sourcesLues:[{...source,droits:{consultation:"autorise"}}]};
    expect(admettreIntentionDiagrammeAgent(lecture,demande("consulter")).ok).toBe(true);
    expect(admettreIntentionDiagrammeAgent(lecture,demande("simuler"))).toEqual({ok:false,cause:"droits"});
    expect(admettreIntentionDiagrammeAgent({...ctx,propositionAutorisee:false},demande("proposer"))).toEqual({ok:false,cause:"droits"});
  });
});
