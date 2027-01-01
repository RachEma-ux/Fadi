import { beforeEach, describe, expect, it, vi } from "vitest";
import { ajouterRectangle, grouper, modeleVide, v3 } from "@parcours/sandbox-planche-model";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("../db/client.js", () => ({ pool: { query } }));
import { gestionnairesMcpPlanche } from "./sandbox-agents.js";
const modele = ajouterRectangle(modeleVide(), v3(0,0,0), v3(4,0,0), v3(0,3,0)).modele;
const date = new Date("2026-12-06T12:00:00Z");
const fiche = { id:"a4",nom:"Plan A",version:4,modifie_le:date,modele };
const a = gestionnairesMcpPlanche({ proprietaireId:"A",jetonId:"ja",portee:"a4" });

beforeEach(() => query.mockReset());
describe("F23.2 · quantités du modèle enregistré", () => {
  it("réutilise le métré et n'écrit que le journal, avec volume null pour une face ouverte", async () => {
    query.mockResolvedValueOnce({ rows:[fiche] }).mockResolvedValueOnce({ rows:[] });
    const r = await a.appelerOutil("planche_quantites",{ plancheId:"a4" });
    expect(r).toMatchObject({ erreur:false,contenu:{version:4,source:"version_enregistree",
      unites:{aretes:"m",faces:"m²",volume:"m³"}, total:{aretes:14,faces:12,volume:null,volumeEtat:"non_evalue"} } });
    expect(r.contenu).not.toHaveProperty("modele");
    expect(query.mock.calls).toHaveLength(2);
    expect(query.mock.calls[0]?.[0]).toMatch(/^SELECT .*proprietaire_id = \$1 AND id = \$2$/);
    expect(query.mock.calls[0]?.[1]).toEqual(["A","a4"]);
    expect(query.mock.calls[1]?.[0]).toMatch(/^INSERT INTO sandbox_agents_journal/);
    expect(query.mock.calls[1]?.[1]?.slice(1)).toEqual(["A","ja","agent","outil.appeler","planche_quantites","a4"]);
  });
  it("n'évalue pas un modèle illisible et ne transforme pas l'absence en zéro",async()=>{
    query.mockResolvedValueOnce({rows:[{...fiche,modele:{}}]}).mockResolvedValueOnce({rows:[]});
    expect(await a.appelerOutil("planche_quantites",{plancheId:"a4"})).toMatchObject({
      erreur:false,contenu:{version:4,etat:"non_evalue",quantites:null},
    });
  });
  const repete=(n:number)=>{
    const ids=[...Object.keys(modele.racine.faces),...Object.keys(modele.racine.aretes)];
    const t=grouper(modele,ids,{nom:"Panneau répété",genre:"composant"});
    const o=t.modele.racine.occurrences[t.occurrence]!;
    return {...t.modele,racine:{...t.modele.racine,
      occurrences:Object.fromEntries(Array.from({length:n},(_,i)=>{
        const id="o-"+i; return [id,{...o,id}];
      })),
    }};
  };
  it("au-delà de la garde de l'API, mesure un grand dessin dans le processus séparé",async()=>{
    query.mockResolvedValueOnce({rows:[{...fiche,modele:repete(10_000)}]}).mockResolvedValueOnce({rows:[]});
    const r=await a.appelerOutil("planche_quantites",{plancheId:"a4"});
    expect(r).toMatchObject({erreur:false,contenu:{version:4,source:"version_enregistree",etat:"evalue",total:{aretes:140_000,faces:120_000,volume:null,volumeEtat:"non_evalue"},lignesOmises:0}});
    expect(r.contenu).not.toHaveProperty("quantites");
  },60_000);
  it("annonce le dépassement en unités partagées et ne livre ni total ni lignes tronqués",async()=>{
    query.mockResolvedValueOnce({rows:[{...fiche,modele:repete(100_000)}]}).mockResolvedValueOnce({rows:[]});
    const r=await a.appelerOutil("planche_quantites",{plancheId:"a4"});
    expect(r).toMatchObject({erreur:false,contenu:{version:4,etat:"non_evalue",motif:"budget_metres_depasse",quantites:null}});
    expect(r.contenu).not.toHaveProperty("total");
    expect(r.contenu).not.toHaveProperty("lignes");
    expect(r.contenu).not.toHaveProperty("encombrement");
  },60_000);
  it("hors portée : journal anonyme sans lire de Planche",async()=>{
    query.mockResolvedValueOnce({rows:[]});
    expect(await a.appelerOutil("planche_quantites",{plancheId:"b1"})).toMatchObject({erreur:true,contenu:{error:"not_found"}});
    expect(query.mock.calls).toHaveLength(1);
    expect(query.mock.calls[0]?.[0]).toMatch(/^INSERT INTO sandbox_agents_journal/);
    expect(query.mock.calls[0]?.[1]?.at(-1)).toBeNull();
  });
});
