import { empreintePlanche,simulerPropositionAgent } from "@parcours/sandbox-planche-model";
/**
 * Agents de la Planche (famille F23, lot 1) — intégration contre PostgreSQL : jetons de la personne (mot de passe
 * redemandé, montrés une fois, portée, révocation), serveur MCP `/mcp/planche` (jeton seulement, origine étrangère
 * refusée, lecture de la version enregistrée dans la portée), journal, isolation des comptes.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { ajouterRectangle, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import type { PoolClient } from "pg";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { revokeUserAgentTokens } from "../lib/auth.js";
import { connexionAcceptation } from "./sandbox-agents.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
const MDP = "correct-horse-battery";
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, MDP);
  expect(r.status).toBe(201);
  return client;
}
type Client = Awaited<ReturnType<typeof compte>>;
const dessin = () => JSON.parse(JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele));
const enregistrer = async (c: Client, id: string, nom: string) => expect((await c.put(`/sandbox/planches/${id}`).send({ nom, modele: dessin(), versionBase: 0, operations: [] })).status).toBe(200);
const creerJeton = async (c: Client, plancheId: string | null, nom = "Claude bureau") => {
  const r = await c.post("/sandbox/agents/jetons").send({ nom, motDePasse: MDP, plancheId });
  expect(r.status).toBe(201);
  return r.body as { id: string; jeton: string; expireLe: string; plancheId: string | null };
};
let n = 0;
const mcp = (jeton: string, method: string, params?: unknown, entetes: Record<string, string> = {}) =>
  request(app).post("/mcp/planche").set({ Authorization: `Bearer ${jeton}`, ...entetes }).send({ jsonrpc: "2.0", id: ++n, method, ...(params === undefined ? {} : { params }) });
const outil = async (jeton: string, name: string, args: Record<string, unknown> = {}) => (await mcp(jeton, "tools/call", { name, arguments: args })).body.result as { isError: boolean; structuredContent: Record<string, any> };

describe("Agents de la Planche — jetons de la personne", () => {
  it("exige un compte ; le mot de passe est redemandé ; le jeton n'est montré qu'à la création", async () => {
    expect((await request(app).get("/sandbox/agents/jetons")).status).toBe(401);
    const a = await compte("agents-a@example.com");
    expect((await a.post("/sandbox/agents/jetons").send({ nom: "x", plancheId: null })).status).toBe(400);
    const faux = await a.post("/sandbox/agents/jetons").send({ nom: "x", motDePasse: "pas-le-bon", plancheId: null });
    expect(faux.status).toBe(403);
    expect(faux.body.error).toBe("invalid_password");
    expect((await a.post("/sandbox/agents/jetons").send({ nom: "x", motDePasse: MDP, plancheId: null, joursValidite: 91 })).status).toBe(400);
    const j = await creerJeton(a, "maison");
    expect(j.jeton.startsWith("fadi_pl_")).toBe(true);
    // 30 jours par défaut.
    expect(Math.round((new Date(j.expireLe).getTime() - Date.now()) / 86_400_000)).toBe(30);
    const l = await a.get("/sandbox/agents/jetons");
    expect(l.headers["cache-control"]).toContain("no-store");
    expect(l.body.jetons).toHaveLength(1);
    expect(l.body.jetons[0]).toMatchObject({ id: j.id, nom: "Claude bureau", plancheId: "maison", revoqueLe: null, dernierUsageLe: null });
    expect(JSON.stringify(l.body)).not.toContain(j.jeton);
    const brut = await pool.query("SELECT empreinte FROM sandbox_agents_jetons WHERE id = $1", [j.id]);
    expect(brut.rows[0].empreinte).toMatch(/^[0-9a-f]{64}$/);
    expect(brut.rows[0].empreinte).not.toContain(j.jeton);
  });

  it("révocation par la personne seulement ; un jeton révoqué n'ouvre plus rien", async () => {
    const a = await compte("agents-b@example.com");
    const b = await compte("agents-c@example.com");
    const j = await creerJeton(a, null);
    expect((await outil(j.jeton, "planche_lister")).isError).toBe(false);
    expect((await b.post(`/sandbox/agents/jetons/${j.id}/revoquer`)).status).toBe(404);
    expect((await a.post(`/sandbox/agents/jetons/${j.id}/revoquer`)).body).toEqual({ id: j.id, revoque: true });
    expect((await mcp(j.jeton, "ping")).status).toBe(401);
    expect((await a.get("/sandbox/agents/jetons")).body.jetons[0].revoqueLe).not.toBeNull();
  });

  it("la liste garde chaque jeton actif, même au-delà de 100 jetons révoqués plus récents", async () => {
    const a = await compte("agents-l@example.com");
    const ancien = await creerJeton(a, null, "Ancien actif");
    const id = (await pool.query("SELECT proprietaire_id FROM sandbox_agents_jetons WHERE id = $1", [ancien.id])).rows[0].proprietaire_id as string;
    await pool.query("UPDATE sandbox_agents_jetons SET cree_le = now() - interval '1 day' WHERE id = $1", [ancien.id]);
    await pool.query(
      `INSERT INTO sandbox_agents_jetons (id, proprietaire_id, nom, empreinte, planche_id, cree_le, expire_le, revoque_le)
       SELECT 'revoque-' || g, $1, 'r' || g, md5(g::text) || md5((g + 1000)::text), NULL, now(), now() + interval '30 days', now() FROM generate_series(1, 105) g`,
      [id],
    );
    const l = (await a.get("/sandbox/agents/jetons")).body.jetons as { id: string }[];
    expect(l).toHaveLength(101);
    expect(l.some((j) => j.id === ancien.id)).toBe(true);
  });

  it("tous les jetons d'un compte sont révoqués avec ceux de Studio (changement de mot de passe, suspension)", async () => {
    const a = await compte("agents-d@example.com");
    const j = await creerJeton(a, null);
    const id = (await pool.query("SELECT proprietaire_id FROM sandbox_agents_jetons WHERE id = $1", [j.id])).rows[0].proprietaire_id as string;
    expect(await revokeUserAgentTokens(id)).toBe(1);
    expect((await mcp(j.jeton, "ping")).status).toBe(401);
  });
});

describe("Agents de la Planche — serveur MCP /mcp/planche", () => {
  it("jeton seulement : sans jeton, avec un cookie de session ou un jeton inconnu, 401 ; origine étrangère 403 ; GET 405", async () => {
    const a = await compte("agents-e@example.com");
    expect((await request(app).post("/mcp/planche").send({ jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(401);
    expect((await a.post("/mcp/planche").send({ jsonrpc: "2.0", id: 1, method: "ping" })).status).toBe(401);
    expect((await mcp("fadi_pl_inconnu", "ping")).status).toBe(401);
    const j = await creerJeton(a, null);
    expect((await mcp(j.jeton, "ping", undefined, { Origin: "https://ailleurs.example" })).status).toBe(403);
    expect((await request(app).get("/mcp/planche")).status).toBe(405);
    const init = await mcp(j.jeton, "initialize", { protocolVersion: "2025-06-18" });
    expect(init.body.result.serverInfo.name).toBe("fadi-planche");
    expect((await mcp(j.jeton, "tools/list")).body.result.tools.map((t: { name: string }) => t.name)).toEqual(["planche_lister", "planche_lire", "planche_quantites", "planche_emprises", "planche_selection", "planche_capture", "planche_catalogue", "planche_proposer", "planche_proposition_etat", "planche_proposer_script"]);
  });

  it("connecteur personnalisé de claude.ai : origine de Claude admise, 401 avec WWW-Authenticate sans jeton, notification 202", async () => {
    const a = await compte("agents-k@example.com");
    const j = await creerJeton(a, null);
    const sans = await request(app).post("/mcp/planche").set({ Origin: "https://claude.ai" }).send({ jsonrpc: "2.0", id: 1, method: "ping" });
    expect(sans.status).toBe(401);
    expect(sans.headers["www-authenticate"]).toContain("Bearer");
    const init = await mcp(j.jeton, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-ai", version: "1" } }, { Origin: "https://claude.ai" });
    expect(init.status).toBe(200);
    expect(init.body.result.protocolVersion).toBe("2025-06-18");
    const notif = await request(app).post("/mcp/planche").set({ Authorization: `Bearer ${j.jeton}`, Origin: "https://claude.ai" }).send({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(notif.status).toBe(202);
    expect((await mcp(j.jeton, "tools/list", undefined, { Origin: "https://claude.com" })).status).toBe(200);
  });

  it("lit la version enregistrée sur le serveur, dans la portée du jeton seulement", async () => {
    const a = await compte("agents-f@example.com");
    await enregistrer(a, "maison", "Maison Morel");
    await enregistrer(a, "garage", "Garage");
    const une = await creerJeton(a, "maison");
    const toutes = await creerJeton(a, null, "Assistant portable");
    const l1 = await outil(une.jeton, "planche_lister");
    expect(l1.structuredContent.planches.map((p: { id: string }) => p.id)).toEqual(["maison"]);
    const l2 = await outil(toutes.jeton, "planche_lister");
    expect(l2.structuredContent.planches.map((p: { id: string }) => p.id).sort()).toEqual(["garage", "maison"]);
    const lu = await outil(une.jeton, "planche_lire", { plancheId: "maison" });
    expect(lu.isError).toBe(false);
    expect(lu.structuredContent).toMatchObject({ id: "maison", nom: "Maison Morel", version: 1, unite: "m" });
    expect(Object.keys(lu.structuredContent.modele.racine.faces)).toHaveLength(1);
    // Hors portée : introuvable, comme une Planche qui n'existe pas.
    const hors = await outil(une.jeton, "planche_lire", { plancheId: "garage" });
    expect(hors.isError).toBe(true);
    expect(hors.structuredContent.error).toBe("not_found");
    expect((await outil(toutes.jeton, "planche_lire", { plancheId: "absente" })).structuredContent.error).toBe("not_found");
    // Le dernier usage est noté.
    expect((await a.get("/sandbox/agents/jetons")).body.jetons.every((j: { dernierUsageLe: string | null }) => j.dernierUsageLe !== null)).toBe(true);
  });

  it("F23.4 lie le texte exact et le résultat canonique : refus sans preuve ou hors portée",async()=>{
    const a=await compte("f234-script@example.com");
    await enregistrer(a,"maison","Planche script");
    const j=await creerJeton(a,"maison");
    const cible={plancheId:"maison"};
    const avant=(await outil(j.jeton,"planche_lire",cible)).structuredContent;
    const face=Object.keys(avant.modele.racine.faces)[0]!;
    const ids=[face,...Object.keys(avant.modele.racine.aretes)];
    const source=`// Témoin exact
planche.deplacer(${JSON.stringify(face)}, [0,0,1]);`;
    const lot={versionBase:1,demande:"Témoin",nom:"Script confirmé",portee:{genre:"selection",ids},script:source};
    const proposer=async(d=lot)=>(await outil(j.jeton,"planche_proposer_script",{...cible,lot:d})).structuredContent;
    const l=(await proposer()).propositionId;
    const p=(await a.get("/sandbox/agents/propositions/maison")).body.propositions.find((x:{id:string})=>x.id===l);
    expect(p.demande.script).toBe(source);
    expect(p.bilan).toEqual({crees:[],modifies:[],effaces:[]});
    const adresse="/sandbox/agents/propositions/accepter";
    const ref={id:p.id,planche:"maison",empreinte:p.empreinte};
    expect((await a.post(adresse).send(ref)).status).toBe(409);
    const env=(await proposer({...lot,script:source+"\n// Libellé différent"})).propositionId;
    const q=(await a.get("/sandbox/agents/propositions/maison")).body.propositions.find((x:{id:string})=>x.id===env);
    expect(q.empreinte).not.toBe(p.empreinte);
    expect((await outil(j.jeton,"planche_lire",cible)).structuredContent.version).toBe(1);
    const canon=simulerPropositionAgent(avant.modele,1,q.demande);
    expect(canon.ok).toBe(true);
    if(!canon.ok)throw Error("résultat attendu");
    const ok=await a.post(adresse).send({id:q.id,planche:"maison",empreinte:q.empreinte,resultatScript:empreintePlanche(canon.modele)});
    expect(ok.status).toBe(200);
    expect(ok.body.version).toBe(2);
    const hist=(await a.get("/sandbox/agents/propositions/maison/journal")).body.propositions;
    expect(hist[0].demande.script).toBe(q.demande.script);
  });

  it("F23.3 : accusé de COMMIT perdu, l'acceptation est réconciliée par le journal et non rouverte (revue de #767)", async()=>{
    const a=await compte("f233-commit@example.com");
    await enregistrer(a,"maison","Planche test F23.3 commit");
    const j=await creerJeton(a,"maison");
    const avant=(await outil(j.jeton,"planche_lire",{plancheId:"maison"})).structuredContent;
    const cible=Object.keys(avant.modele.racine.faces)[0]!;
    const lot={versionBase:1,demande:"Déplacer la face",portee:{genre:"selection",ids:[cible,...Object.keys(avant.modele.racine.aretes)]},
      proposition:{contrat:"planche-actions/1",nom:"Déplacement confirmé",actions:[{action:"deplacer",params:{elements:cible,vecteur:[0,0,1]}}]}};
    await outil(j.jeton,"planche_proposer",{plancheId:"maison",lot});
    const p=(await a.get("/sandbox/agents/propositions/maison")).body.propositions[0];
    // Le COMMIT est réellement exécuté, puis la connexion « tombe » avant l'accusé. Le pool et ses connexions de test
    // sont figés (garde DB-3) : l'essai passe par le point d'ouverture de la route et enveloppe la connexion réelle.
    const espion=vi.spyOn(connexionAcceptation,"ouvrir").mockImplementationOnce(async()=>{
      const c=await pool.connect();
      return {
        query:async(...x:unknown[])=>{
          const r=await (c.query as (...y:unknown[])=>Promise<unknown>)(...x);
          if(x[0]==="COMMIT")throw new Error("connexion coupée après COMMIT");
          return r;
        },
        release:(e?:Error|boolean)=>c.release(e),
      } as unknown as PoolClient;
    });
    const ok=await a.post("/sandbox/agents/propositions/accepter").send({id:p.id,planche:"maison",empreinte:p.empreinte});
    espion.mockRestore();
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({version:2,reconciliee:true,libelle:"Déplacement confirmé"});
    // Un nouvel essai ne la dit pas « périmée » : elle n'est plus ouverte.
    expect((await a.post("/sandbox/agents/propositions/accepter").send({id:p.id,planche:"maison",empreinte:p.empreinte})).status).toBe(404);
    expect((await a.get("/sandbox/agents/propositions/maison/journal")).body.propositions).toHaveLength(1);
  });

  it("F23.3 : COMMIT sans accusé ni relecture, l'issue reste indéterminée puis est réconciliée sous verrou (revue de #767)", async()=>{
    const a=await compte("f233-indetermine@example.com");
    await enregistrer(a,"maison","Planche test F23.3 indéterminée");
    const j=await creerJeton(a,"maison");
    const avant=(await outil(j.jeton,"planche_lire",{plancheId:"maison"})).structuredContent;
    const cible=Object.keys(avant.modele.racine.faces)[0]!;
    const lot={versionBase:1,demande:"Déplacer la face",portee:{genre:"selection",ids:[cible,...Object.keys(avant.modele.racine.aretes)]},
      proposition:{contrat:"planche-actions/1",nom:"Déplacement confirmé",actions:[{action:"deplacer",params:{elements:cible,vecteur:[0,0,1]}}]}};
    const proposee=await outil(j.jeton,"planche_proposer",{plancheId:"maison",lot});
    const p=(await a.get("/sandbox/agents/propositions/maison")).body.propositions[0];
    const ref={id:p.id,planche:"maison",empreinte:p.empreinte};
    // COMMIT appliqué, accusé perdu, puis base injoignable pour la relecture : ni « appliquée » ni « absente ».
    const espion=vi.spyOn(connexionAcceptation,"ouvrir")
      .mockImplementationOnce(async()=>{
        const c=await pool.connect();
        return {query:async(...x:unknown[])=>{const r=await (c.query as (...y:unknown[])=>Promise<unknown>)(...x);if(x[0]==="COMMIT")throw new Error("connexion coupée après COMMIT");return r;},
          release:(e?:Error|boolean)=>c.release(e)} as unknown as PoolClient;
      })
      .mockImplementationOnce(async()=>{throw new Error("base injoignable");})
      .mockImplementationOnce(async()=>{throw new Error("base injoignable");});
    expect((await a.post("/sandbox/agents/propositions/accepter").send(ref)).status).toBe(500);
    // Gardée au panneau, marquée, pour un nouvel essai (contre-revue #767) ; vers l'agent, toujours en attente.
    expect((await a.get("/sandbox/agents/propositions/maison")).body.propositions).toMatchObject([{id:p.id,indeterminee:true,perimee:false}]);
    expect((await outil(j.jeton,"planche_proposition_etat",{plancheId:"maison",propositionId:proposee.structuredContent.propositionId})).structuredContent.etat).toBe("attente");
    // Base toujours injoignable : l'essai suivant ne réécrit rien et le dit.
    const encore=await a.post("/sandbox/agents/propositions/accepter").send(ref);
    expect(encore.status).toBe(503);
    expect(encore.body.error).toBe("indeterminee");
    espion.mockRestore();
    // Base rétablie : réconciliée par le journal, sous verrou, jamais « périmée » ni rejouée.
    const ok=await a.post("/sandbox/agents/propositions/accepter").send(ref);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({version:2,reconciliee:true,libelle:"Déplacement confirmé"});
    expect((await a.get("/sandbox/agents/propositions/maison/journal")).body.propositions).toHaveLength(1);
    expect((await a.post("/sandbox/agents/propositions/accepter").send(ref)).status).toBe(404);
  });

  it("F23.3 : COMMIT non appliqué et relecture impossible, puis absence attestée sous verrou : la proposition s'applique une fois", async()=>{
    const a=await compte("f233-absente@example.com");
    await enregistrer(a,"maison","Planche test F23.3 absente");
    const j=await creerJeton(a,"maison");
    const avant=(await outil(j.jeton,"planche_lire",{plancheId:"maison"})).structuredContent;
    const cible=Object.keys(avant.modele.racine.faces)[0]!;
    const lot={versionBase:1,demande:"Déplacer la face",portee:{genre:"selection",ids:[cible,...Object.keys(avant.modele.racine.aretes)]},
      proposition:{contrat:"planche-actions/1",nom:"Déplacement confirmé",actions:[{action:"deplacer",params:{elements:cible,vecteur:[0,0,1]}}]}};
    await outil(j.jeton,"planche_proposer",{plancheId:"maison",lot});
    const p=(await a.get("/sandbox/agents/propositions/maison")).body.propositions[0];
    const ref={id:p.id,planche:"maison",empreinte:p.empreinte};
    // La connexion tombe au moment du COMMIT, qui n'est pas appliqué (ROLLBACK à la place).
    const espion=vi.spyOn(connexionAcceptation,"ouvrir")
      .mockImplementationOnce(async()=>{
        const c=await pool.connect();
        return {query:async(...x:unknown[])=>{if(x[0]==="COMMIT"){await c.query("ROLLBACK");throw new Error("connexion coupée avant COMMIT");}return (c.query as (...y:unknown[])=>Promise<unknown>)(...x);},
          release:(e?:Error|boolean)=>c.release(e)} as unknown as PoolClient;
      })
      .mockImplementationOnce(async()=>{throw new Error("base injoignable");});
    expect((await a.post("/sandbox/agents/propositions/accepter").send(ref)).status).toBe(500);
    espion.mockRestore();
    expect((await outil(j.jeton,"planche_lire",{plancheId:"maison"})).structuredContent.version).toBe(1);
    const ok=await a.post("/sandbox/agents/propositions/accepter").send(ref);
    expect(ok.status).toBe(200);
    expect(ok.body.version).toBe(2);
    expect(ok.body.reconciliee).toBeUndefined();
    expect((await a.get("/sandbox/agents/propositions/maison/journal")).body.propositions).toHaveLength(1);
  });

  it("F23.3 : pool d'une connexion, relecture après libération ; absence attestée après l'échéance initiale, appliquée (contre-revue #767)", async()=>{
    const a=await compte("f233-pool@example.com");
    await enregistrer(a,"maison","Planche test F23.3 pool");
    const j=await creerJeton(a,"maison");
    const avant=(await outil(j.jeton,"planche_lire",{plancheId:"maison"})).structuredContent;
    const cible=Object.keys(avant.modele.racine.faces)[0]!;
    const lot={versionBase:1,demande:"Déplacer la face",portee:{genre:"selection",ids:[cible,...Object.keys(avant.modele.racine.aretes)]},
      proposition:{contrat:"planche-actions/1",nom:"Déplacement confirmé",actions:[{action:"deplacer",params:{elements:cible,vecteur:[0,0,1]}}]}};
    await outil(j.jeton,"planche_proposer",{plancheId:"maison",lot});
    const p=(await a.get("/sandbox/agents/propositions/maison")).body.propositions[0];
    const ref={id:p.id,planche:"maison",empreinte:p.empreinte};
    // Un seul jeton de connexion : une deuxième ouverture attend la libération de la première (100 ms au plus).
    let libre=true;
    const unique=async()=>{
      for(let i=0;!libre;i++){if(i>=10)throw new Error("pool épuisé");await new Promise(r=>setTimeout(r,10));}
      libre=false;const c=await pool.connect();
      return {c,release:(e?:Error|boolean)=>{libre=true;c.release(e);}};
    };
    const espion=vi.spyOn(connexionAcceptation,"ouvrir")
      .mockImplementationOnce(async()=>{
        const {c,release}=await unique();
        return {query:async(...x:unknown[])=>{if(x[0]==="COMMIT"){await c.query("ROLLBACK");throw new Error("connexion coupée avant COMMIT");}return (c.query as (...y:unknown[])=>Promise<unknown>)(...x);},release} as unknown as PoolClient;
      })
      .mockImplementationOnce(async()=>{const {c,release}=await unique();return {query:(...x:unknown[])=>(c.query as (...y:unknown[])=>Promise<unknown>)(...x),release} as unknown as PoolClient;});
    // Relecture possible une fois la connexion perdue rendue : absence attestée, proposition rouverte (500 de l'essai).
    expect((await a.post("/sandbox/agents/propositions/accepter").send(ref)).status).toBe(500);
    expect(espion).toHaveBeenCalledTimes(2);
    espion.mockRestore();
    expect((await a.get("/sandbox/agents/propositions/maison")).body.propositions).toMatchObject([{id:p.id}]);
    // Issue indéterminée puis absence attestée APRÈS l'échéance initiale : le nouvel accord s'applique.
    const ouvrir=vi.spyOn(connexionAcceptation,"ouvrir")
      .mockImplementationOnce(async()=>{
        const c=await pool.connect();
        return {query:async(...x:unknown[])=>{if(x[0]==="COMMIT"){await c.query("ROLLBACK");throw new Error("connexion coupée avant COMMIT");}return (c.query as (...y:unknown[])=>Promise<unknown>)(...x);},
          release:(e?:Error|boolean)=>c.release(e)} as unknown as PoolClient;
      })
      .mockImplementationOnce(async()=>{throw new Error("base injoignable");});
    expect((await a.post("/sandbox/agents/propositions/accepter").send(ref)).status).toBe(500);
    ouvrir.mockRestore();
    const maintenant=Date.now();
    const horloge=vi.spyOn(Date,"now").mockReturnValue(maintenant+60*60*1000);
    try{
      const ok=await a.post("/sandbox/agents/propositions/accepter").send(ref);
      expect(ok.status).toBe(200);
      expect(ok.body.version).toBe(2);
    }finally{horloge.mockRestore();}
    expect((await a.get("/sandbox/agents/propositions/maison/journal")).body.propositions).toHaveLength(1);
  });

  it("F23.3 : Planche retirée puis recréée pendant une issue indéterminée : jamais rouverte, périmée (contre-revue #767)", async()=>{
    const a=await compte("f233-incarnation@example.com");
    await enregistrer(a,"maison","Planche test F23.3 incarnation");
    const j=await creerJeton(a,"maison");
    const avant=(await outil(j.jeton,"planche_lire",{plancheId:"maison"})).structuredContent;
    const cible=Object.keys(avant.modele.racine.faces)[0]!;
    const lot={versionBase:1,demande:"Déplacer la face",portee:{genre:"selection",ids:[cible,...Object.keys(avant.modele.racine.aretes)]},
      proposition:{contrat:"planche-actions/1",nom:"Déplacement confirmé",actions:[{action:"deplacer",params:{elements:cible,vecteur:[0,0,1]}}]}};
    await outil(j.jeton,"planche_proposer",{plancheId:"maison",lot});
    const p=(await a.get("/sandbox/agents/propositions/maison")).body.propositions[0];
    const ref={id:p.id,planche:"maison",empreinte:p.empreinte};
    // COMMIT appliqué, accusé perdu, relecture impossible : indéterminée.
    const espion=vi.spyOn(connexionAcceptation,"ouvrir")
      .mockImplementationOnce(async()=>{
        const c=await pool.connect();
        return {query:async(...x:unknown[])=>{const r=await (c.query as (...y:unknown[])=>Promise<unknown>)(...x);if(x[0]==="COMMIT")throw new Error("connexion coupée après COMMIT");return r;},
          release:(e?:Error|boolean)=>c.release(e)} as unknown as PoolClient;
      })
      .mockImplementationOnce(async()=>{throw new Error("base injoignable");});
    expect((await a.post("/sandbox/agents/propositions/accepter").send(ref)).status).toBe(500);
    espion.mockRestore();
    // Retrait (le journal part avec la Planche) puis même identifiant recréé en version 1 : nouvelle incarnation.
    expect((await a.delete("/sandbox/planches/maison?version=2")).status).toBe(204);
    await enregistrer(a,"maison","Planche test F23.3 incarnation");
    const r=await a.post("/sandbox/agents/propositions/accepter").send(ref);
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("perimee");
    // Le retrait a révoqué le jeton ciblé : la version est relue par la personne (accès encore valide).
    const relue=await a.get("/sandbox/planches/maison");
    expect(relue.status).toBe(200);
    expect(relue.body.version).toBe(1);
    expect((await a.get("/sandbox/agents/propositions/maison/journal")).body.propositions).toEqual([]);
  });

  it("F23.3 : réconciliation seule d'une issue indéterminée, sans accord ni contrôle du dessin (contre-revue #767)", async()=>{
    const a=await compte("f233-reconcilier@example.com");
    await enregistrer(a,"maison","Planche test F23.3 réconcilier");
    const j=await creerJeton(a,"maison");
    const avant=(await outil(j.jeton,"planche_lire",{plancheId:"maison"})).structuredContent;
    const cible=Object.keys(avant.modele.racine.faces)[0]!;
    const lot={versionBase:1,demande:"Déplacer la face",portee:{genre:"selection",ids:[cible,...Object.keys(avant.modele.racine.aretes)]},
      proposition:{contrat:"planche-actions/1",nom:"Déplacement confirmé",actions:[{action:"deplacer",params:{elements:cible,vecteur:[0,0,1]}}]}};
    const coupe=(apresCommit:boolean)=>async()=>{
      const c=await pool.connect();
      return {query:async(...x:unknown[])=>{
        if(x[0]==="COMMIT"&&!apresCommit){await c.query("ROLLBACK");throw new Error("connexion coupée avant COMMIT");}
        const r=await (c.query as (...y:unknown[])=>Promise<unknown>)(...x);if(x[0]==="COMMIT")throw new Error("connexion coupée après COMMIT");return r;},
        release:(e?:Error|boolean)=>c.release(e)} as unknown as PoolClient;
    };
    // 1) COMMIT appliqué, issue indéterminée : la réconciliation seule rend la Planche appliquée, après l'échéance.
    await outil(j.jeton,"planche_proposer",{plancheId:"maison",lot});
    const p=(await a.get("/sandbox/agents/propositions/maison")).body.propositions[0];
    const ref={id:p.id,planche:"maison",empreinte:p.empreinte};
    expect((await a.post("/sandbox/agents/propositions/reconcilier").send(ref)).status).toBe(409);
    let espion=vi.spyOn(connexionAcceptation,"ouvrir").mockImplementationOnce(coupe(true)).mockImplementationOnce(async()=>{throw new Error("base injoignable");});
    expect((await a.post("/sandbox/agents/propositions/accepter").send(ref)).status).toBe(500);
    espion.mockRestore();
    // Une issue indéterminée ne se refuse pas (contre-revue #767, point 3) : elle reste à réconcilier.
    const refus=await a.post(`/sandbox/agents/propositions/maison/${p.id}/refuser`).send({empreinte:p.empreinte});
    expect(refus.status).toBe(409);
    expect(refus.body).toEqual({error:"indeterminee"});
    expect((await a.get("/sandbox/agents/propositions/maison")).body.propositions[0]).toMatchObject({id:p.id,indeterminee:true});
    const plusTard=Date.now()+60*60*1000;
    let horloge=vi.spyOn(Date,"now").mockReturnValue(plusTard);
    try{
      const ok=await a.post("/sandbox/agents/propositions/reconcilier").send(ref);
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({etat:"appliquee",planche:{version:2,reconciliee:true}});
    }finally{horloge.mockRestore();}
    expect((await a.post("/sandbox/agents/propositions/reconcilier").send(ref)).status).toBe(404);
    // 2) COMMIT non appliqué, issue indéterminée : « absente », la proposition redevient une proposition ordinaire.
    await outil(j.jeton,"planche_proposer",{plancheId:"maison",lot:{...lot,versionBase:2}});
    const q=(await a.get("/sandbox/agents/propositions/maison")).body.propositions[0];
    const refQ={id:q.id,planche:"maison",empreinte:q.empreinte};
    espion=vi.spyOn(connexionAcceptation,"ouvrir").mockImplementationOnce(coupe(false)).mockImplementationOnce(async()=>{throw new Error("base injoignable");});
    expect((await a.post("/sandbox/agents/propositions/accepter").send(refQ)).status).toBe(500);
    espion.mockRestore();
    horloge=vi.spyOn(Date,"now").mockReturnValue(plusTard);
    try{
      const abs=await a.post("/sandbox/agents/propositions/reconcilier").send(refQ);
      expect(abs.status).toBe(200);
      expect(abs.body).toEqual({etat:"absente"});
      const liste=(await a.get("/sandbox/agents/propositions/maison")).body.propositions;
      expect(liste).toHaveLength(1);
      expect(liste[0].indeterminee).toBeUndefined();
    }finally{horloge.mockRestore();}
    const relue=await a.get("/sandbox/planches/maison");
    expect(relue.body.version).toBe(2);
    expect((await a.get("/sandbox/agents/propositions/maison/journal")).body.propositions).toHaveLength(1);
  });

  it("F23.3 : proposition à blanc, isolation, accord unique et journal transactionnel", async()=>{
    const a=await compte("f233-a@example.com"),b=await compte("f233-b@example.com");
    await enregistrer(a,"maison","Planche test F23.3");
    await enregistrer(b,"maison","Autre compte");
    const j=await creerJeton(a,"maison"),autre=await creerJeton(a,"maison","Deuxième agent");
    const avant=(await outil(j.jeton,"planche_lire",{plancheId:"maison"})).structuredContent;
    const cible=Object.keys(avant.modele.racine.faces)[0]!;
    const ids=[cible,...Object.keys(avant.modele.racine.aretes)];
    const lot={versionBase:1,demande:"Déplacer la face",portee:{genre:"selection",ids},
      proposition:{contrat:"planche-actions/1",nom:"Déplacement confirmé",actions:[{action:"deplacer",params:{elements:cible,vecteur:[0,0,1]}}]}};
    const q={plancheId:"maison",lot};
    const p=await outil(j.jeton,"planche_proposer",q);
    expect(p.structuredContent.etat).toBe("attente");
    const id=p.structuredContent.propositionId as string;
    expect((await outil(autre.jeton,"planche_proposition_etat",{plancheId:"maison",propositionId:id})).structuredContent.etat).toBe("indisponible");
    expect((await b.get("/sandbox/agents/propositions/maison")).body.propositions).toEqual([]);
    const l=(await a.get("/sandbox/agents/propositions/maison")).body.propositions[0];
    expect(l.id).toBe(id);
    expect((await outil(j.jeton,"planche_lire",{plancheId:"maison"})).structuredContent).toEqual(avant);
    const adresse="/sandbox/agents/propositions/accepter";
    const reference={id,planche:"maison",empreinte:l.empreinte};
    expect((await b.post(adresse).send(reference)).status).toBe(404);
    const r=await a.post(adresse).send(reference);
    expect(r.status).toBe(200);
    expect(r.body.version).toBe(2);
    expect(r.body.libelle).toBe("Déplacement confirmé");
    expect((await a.post(adresse).send(reference)).status).toBe(404);
    const historique=(await a.get("/sandbox/agents/propositions/maison/journal")).body.propositions;
    expect(historique).toHaveLength(1);
    expect(historique[0]).toMatchObject({acteur:"agent",empreinte:l.empreinte,demande:{demande:lot.demande}});
    const replay=await a.post(`/sandbox/agents/propositions/maison/${id}/rejouer`);
    expect(replay.status).toBe(200);
    expect((await outil(j.jeton,"planche_lire",{plancheId:"maison"})).structuredContent.version).toBe(2);
    expect((await outil(j.jeton,"planche_proposer",q)).structuredContent.motif).toBe("perimee");
  });

  it("quantités natives versionnées : surface 12 m², volume non évalué et aucun changement de Planche", async () => {
    const a = await compte("agents-metres-a@example.com"), b = await compte("agents-metres-b@example.com");
    await enregistrer(a, "maison", "Maison Morel");
    await enregistrer(a, "garage", "Garage");
    await enregistrer(b, "maison", "Maison autre");
    const une = await creerJeton(a, "maison"), autre = await creerJeton(b, null), q = { plancheId: "maison" };
    const avant = await outil(une.jeton, "planche_lire", q);
    const mesure = await outil(une.jeton, "planche_quantites", q);
    expect(mesure.isError).toBe(false);
    expect(mesure.structuredContent).toMatchObject({ id: "maison", version: 1, source: "version_enregistree",
      unites: { aretes: "m", faces: "m²", volume: "m³" }, total: { aretes: 14, faces: 12, volume: null, volumeEtat: "non_evalue" } });
    expect(mesure.structuredContent).not.toHaveProperty("modele");
    expect((await outil(autre.jeton, "planche_quantites", q)).structuredContent.nom).toBe("Maison autre");
    expect((await outil(une.jeton, "planche_quantites", { plancheId: "garage" })).structuredContent.error).toBe("not_found");
    const apres = await outil(une.jeton, "planche_lire", q);
    expect(apres.structuredContent).toEqual(avant.structuredContent);
    const e = await pool.query("SELECT outil, planche_id FROM sandbox_agents_journal WHERE jeton_id = $1 AND outil = $2 ORDER BY planche_id NULLS LAST", [une.id, "planche_quantites"]);
    expect(e.rows).toEqual([{ outil: "planche_quantites", planche_id: "maison" }, { outil: "planche_quantites", planche_id: null }]);
  });

  it("capture : accord humain, même Planche/version et même jeton, une seule lecture", async () => {
    const a=await compte("agents-vue-a@example.com"), b=await compte("agents-vue-b@example.com");
    await enregistrer(a,"maison","A"); await enregistrer(b,"maison","B");
    const jet=await creerJeton(a,"maison"), autre=await creerJeton(a,"maison","Autre"), tiers=await creerJeton(b,"maison");
    const plancheId="maison", params={plancheId};
    const attente=await outil(jet.jeton,"planche_capture",params);
    expect(attente.structuredContent.etat).toBe("en_attente");
    const demandeId=attente.structuredContent.demandeId as string, appel={plancheId,demandeId};
    const chemin=`/sandbox/agents/vue/${demandeId}/reponse`;
    const png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bYQAAAAASUVORK5CYII=";
    const incarnation=(await a.get("/sandbox/planches/maison")).body.incarnation as string;
    const incarnationTiers=(await b.get("/sandbox/planches/maison")).body.incarnation as string;
    const don={version:1,incarnation,reponse:{type:"capture",png}};
    expect((await request(app).post(chemin).set("Authorization",`Bearer ${jet.jeton}`).send(don)).status).toBe(401);
    expect((await b.get(`/sandbox/agents/vue/maison?version=1&incarnation=${incarnationTiers}`)).body.demandes).toEqual([]);
    expect((await b.post(chemin).send(don)).status).toBe(404);
    expect((await a.post(chemin).send({...don,version:2})).status).toBe(404);
    expect((await outil(jet.jeton,"planche_capture",appel)).structuredContent.etat).toBe("en_attente");
    expect((await a.post(chemin).send({version:1,reponse:don.reponse})).status).toBe(404);
    expect((await a.post(chemin).send(don)).status).toBe(200);
    for(const j of [autre,tiers]){
      const r=await mcp(j.jeton,"tools/call",{name:"planche_capture",arguments:appel});
      expect(r.body.result.structuredContent.etat).toBe("non_evalue");
      expect(r.body.result.content.some((x:{type:string})=>x.type==="image")).toBe(false);
    }
    const r=await mcp(jet.jeton,"tools/call",{name:"planche_capture",arguments:appel});
    expect(r.body.result.content[1]).toEqual({type:"image",mimeType:"image/png",data:png});
    expect((await outil(jet.jeton,"planche_capture",appel)).structuredContent.etat).toBe("non_evalue");
    const suivante=(await outil(jet.jeton,"planche_capture",params)).structuredContent.demandeId as string;
    expect((await a.put("/sandbox/planches/maison").send({nom:"Nouvelle version",modele:dessin(),versionBase:1,operations:[]})).status).toBe(200);
    expect((await a.post(`/sandbox/agents/vue/${suivante}/reponse`).send(don)).status).toBe(404);
    expect((await outil(jet.jeton,"planche_capture",{plancheId,demandeId:suivante})).structuredContent.etat).toBe("non_evalue");
  });

  it("le retrait invalide la vue et le jeton ciblé même si l'identifiant revient en version 1",async()=>{
    const a=await compte("agents-incarnation@example.com");
    await enregistrer(a,"maison","Première édition");
    const avant=(await a.get("/sandbox/planches/maison")).body as {version:number;incarnation:string};
    const scope=await creerJeton(a,"maison"), global=await creerJeton(a,null);
    const params={plancheId:"maison"};
    const ancienne=(await outil(global.jeton,"planche_selection",params)).structuredContent.demandeId as string;
    const selection={type:"selection",ids:[],chemin:[]};
    expect((await a.post(`/sandbox/agents/vue/${ancienne}/reponse`).send({
      version:avant.version,incarnation:avant.incarnation,reponse:selection,
    })).status).toBe(200);
    expect((await a.delete("/sandbox/planches/maison?version=1")).status).toBe(204);
    await enregistrer(a,"maison","Deuxième édition");
    const apres=(await a.get("/sandbox/planches/maison")).body as {version:number;incarnation:string};
    expect(apres.version).toBe(avant.version);
    expect(apres.incarnation).not.toBe(avant.incarnation);
    expect((await mcp(scope.jeton,"ping")).status).toBe(401);
    expect((await outil(global.jeton,"planche_selection",{...params,demandeId:ancienne})).structuredContent).toMatchObject({
      etat:"non_evalue",resultat:null,motif:"incarnation_modifiee",
    });
    const nouvelle=(await outil(global.jeton,"planche_selection",params)).structuredContent.demandeId as string;
    expect((await a.get(`/sandbox/agents/vue/maison?version=1&incarnation=${avant.incarnation}`)).body.demandes).toEqual([]);
    expect((await a.get(`/sandbox/agents/vue/maison?version=1&incarnation=${apres.incarnation}`)).body.demandes).toMatchObject([{id:nouvelle}]);
    expect((await a.post(`/sandbox/agents/vue/${nouvelle}/reponse`).send({version:1,incarnation:avant.incarnation,reponse:selection})).status).toBe(404);
    expect((await a.post(`/sandbox/agents/vue/${nouvelle}/reponse`).send({version:1,incarnation:apres.incarnation,reponse:selection})).status).toBe(200);
    expect((await outil(global.jeton,"planche_selection",{...params,demandeId:nouvelle})).structuredContent.etat).toBe("evalue");
  });

  it("isole les comptes : le jeton d'un compte ne lit jamais les Planches d'un autre", async () => {
    const a = await compte("agents-g@example.com");
    const b = await compte("agents-h@example.com");
    await enregistrer(b, "maison", "Maison de B");
    const j = await creerJeton(a, null);
    expect((await outil(j.jeton, "planche_lister")).structuredContent.planches).toEqual([]);
    expect((await outil(j.jeton, "planche_lire", { plancheId: "maison" })).isError).toBe(true);
  });

  it("le journal garde ce que l'agent a fait et les gestes de la personne", async () => {
    const a = await compte("agents-i@example.com");
    await enregistrer(a, "maison", "Maison Morel");
    const j = await creerJeton(a, "maison");
    await outil(j.jeton, "planche_lire", { plancheId: "maison" });
    await outil(j.jeton, "planche_lister");
    await outil(j.jeton, "planche_lire", { plancheId: "garage" });
    const e = (await a.get("/sandbox/agents/journal")).body.evenements as { acteur: string; action: string; outil: string | null; plancheId: string | null; nomPlanche: string | null; nomJeton: string | null }[];
    expect(e.map((x) => [x.acteur, x.action, x.outil])).toEqual([
      ["agent", "outil.appeler", "planche_lire"],
      ["agent", "outil.appeler", "planche_lister"],
      ["agent", "outil.appeler", "planche_lire"],
      ["humain", "jeton.creer", null],
    ]);
    // Hors de la portée : la demande est notée, sans Planche.
    expect(e[0]).toMatchObject({ plancheId: null, nomPlanche: null });
    expect(e[2]).toMatchObject({ plancheId: "maison", nomPlanche: "Maison Morel", nomJeton: "Claude bureau" });
    const b = await compte("agents-j@example.com");
    expect((await b.get("/sandbox/agents/journal")).body.evenements).toEqual([]);
  });
});

/** La preuve des parties est jouée hors du fil des requêtes : la liste dit quand elle est faite. */
async function prouvee(liste:()=>Promise<{preuve:string;id:string;empreinte:string;ensembles?:unknown}[]>){
  for(let i=0;i<200;i++){
    const p=(await liste())[0]!;
    if(p.preuve!=="en-cours")return p;
    await new Promise(r=>setTimeout(r,50));
  }
  throw new Error("Preuve non rendue");
}
describe("F23 · décisions par indices de la proposition d’origine",()=>{
  async function preparer(){
    const a=await compte("decisions@example.com");
    const modele=[0,10,20].reduce((m,x)=>ajouterRectangle(m,v3(x,0,0),v3(2,0,0),v3(0,3,0)).modele,modeleVide());
    await a.put("/sandbox/planches/maison").send({nom:"Essai",modele,versionBase:0,operations:[]}).expect(200);
    const j=await creerJeton(a,"maison");
    const ids=Object.keys(modele.racine.faces);
    const lot={versionBase:1,demande:"Déplacer",portee:{genre:"selection",ids:[...ids,...Object.keys(modele.racine.aretes)]},
      proposition:{contrat:"planche-actions/1",nom:"Essai",actions:ids.map(id=>({action:"deplacer",params:{elements:[id],vecteur:[0,0,1]}}))}};
    await outil(j.jeton,"planche_proposer",{plancheId:"maison",lot});
    const liste=async()=>(await a.get("/sandbox/agents/propositions/maison")).body.propositions;
    const p=await prouvee(liste);
    expect(p.ensembles).toHaveLength(3);
    const ref={id:p.id,planche:"maison",empreinte:p.empreinte};
    const d={...ref,decision:crypto.randomUUID(),versionBase:1,version:1,choix:"refuser",indices:[1]};
    return {a,j,ref,d,liste,lot,modele};
  }
  const decision="/sandbox/agents/propositions/decider-selection";
  it("conserve le reliquat après refus, bloque l’accord entier et réconcilie sans réécrire",async()=>{
    const {a,j,ref,d,liste}=await preparer();
    for(const indices of [[],[1,1],[-1]])await a.post(decision).send({...d,indices}).expect(400);
    await a.post(decision).send({...d,actions:[]}).expect(400);
    for(const indices of [[3],[0,1,2]])await a.post(decision).send({...d,indices}).expect(409);
    expect((await a.post(decision).send(d).expect(200)).body).toMatchObject({version:1,restants:[0,2]});
    await a.post("/sandbox/agents/propositions/accepter").send(ref).expect(409);
    await a.post(decision).send(d).expect(409);
    await a.post(decision).send({...d,decision:crypto.randomUUID()}).expect(409);
    const suite={...d,decision:crypto.randomUUID(),choix:"accepter",indices:[2]};
    expect((await a.post(decision).send(suite).expect(200)).body).toMatchObject({version:2,restants:[0]});
    expect((await a.post("/sandbox/agents/propositions/relire-selection").send(suite).expect(200)).body.version).toBe(2);
    await a.post(decision).send({...suite,decision:crypto.randomUUID(),indices:[0]}).expect(409);
    expect(await liste()).toMatchObject([{fractionnee:true,version:2,ensembles:[{indice:0}]}]);
    await a.post(decision).send({...suite,decision:crypto.randomUUID(),version:2,indices:[0]}).expect(200);
    expect(await liste()).toEqual([]);
    const relire="/sandbox/agents/propositions/relire-selection";
    const ancien=(await a.post(relire).send(suite).expect(200)).body;
    expect(ancien).toMatchObject({version:2,verdictSeul:true});
    expect(ancien).not.toHaveProperty("modele");
    await a.post(relire).send({...suite,indices:[0]}).expect(409);
    await a.post(`/sandbox/agents/jetons/${j.id}/revoquer`).send({}).expect(200);
    await a.post(relire).send(suite).expect(409);
  });
  it("retire un reste périmé et garde la trace de ce qui a été décidé",async()=>{
    const {a,d,ref,liste,modele}=await preparer();
    await a.post(decision).send({...d,choix:"accepter"}).expect(200);
    await a.put("/sandbox/planches/maison").send({nom:"Essai",modele,versionBase:2,operations:[]}).expect(200);
    const [reste]=await liste();
    expect(reste).toMatchObject({fractionnee:true,perimee:true});
    expect(reste).not.toHaveProperty("ensembles");
    const refuser=`/sandbox/agents/propositions/maison/${ref.id}/refuser`;
    const autre=await compte("reste-autre@example.com");
    await autre.post(refuser).send({empreinte:ref.empreinte}).expect(404);
    await a.post(refuser).send({empreinte:ref.empreinte}).expect(200);
    await a.post(refuser).send({empreinte:ref.empreinte}).expect(409);
    expect(await liste()).toEqual([]);
    const journal=(await a.get("/sandbox/agents/propositions/maison/journal").expect(200)).body.propositions;
    expect(journal).toMatchObject([{id:ref.id,partielle:{acceptes:1,refuses:2}}]);
    expect((await a.get("/sandbox/planches/maison").expect(200)).body.version).toBe(3);
  });
  it("ne poursuit pas une proposition après révocation ou depuis un autre compte",async()=>{
    const {a,j,d}=await preparer();
    await a.post(decision).send(d).expect(200);
    const suite={...d,decision:crypto.randomUUID(),indices:[0],choix:"accepter"};
    const autre=await compte("autre-decision@example.com");
    await autre.post(decision).send(suite).expect(409);
    await a.post(`/sandbox/agents/jetons/${j.id}/revoquer`).send({}).expect(200);
    await a.post(decision).send(suite).expect(409);
  });
  it("libère quatre clôtures concurrentes avant le cinquième dépôt sans consulter le statut MCP",async()=>{
    const {a,j,lot,d,liste}=await preparer();
    let courant=d;
    for(let i=0;i<4;i++){
      await a.post(decision).send({...courant,indices:[0,1]}).expect(200);
      const fin={...courant,indices:[2],decision:crypto.randomUUID()};
      let signal!:()=>void,liberer!:()=>void;
      const reservee=new Promise<void>(resolve=>{signal=resolve;});
      const attente=new Promise<void>(resolve=>{liberer=resolve;});
      const espion=vi.spyOn(connexionAcceptation,"ouvrir").mockImplementationOnce(async()=>{
        signal();await attente;return pool.connect();
      });
      const retard=a.post(decision).send(fin).then(r=>r.status);
      try{
        await reservee;
        const b=await a.post(decision).send({...fin,decision:crypto.randomUUID()}).expect(200);
        expect(b.body).toMatchObject({restants:[],verdict:"refusee"});
      }finally{liberer();espion.mockRestore();}
      expect(await retard).toBe(409);
      const suite=await outil(j.jeton,"planche_proposer",{plancheId:"maison",lot});
      expect(suite.structuredContent.etat).toBe("attente");
      const p=await prouvee(liste);
      courant={...d,decision:crypto.randomUUID(),id:p.id,empreinte:p.empreinte};
    }
  });
  for(const mixte of [false,true])it("rend les quatre places et le verdict MCP de chaque clôture "+(mixte?"mixte":"refusée"),async()=>{
    const {a,j,lot,d,liste}=await preparer();
    let courant=d;
    for(let i=0;i<4;i++){
      await a.post(decision).send(courant).expect(200);
      const fin=await a.post(decision).send({...courant,decision:crypto.randomUUID(),indices:[0,2],choix:mixte?"accepter":"refuser"}).expect(200);
      const statut=await outil(j.jeton,"planche_proposition_etat",{plancheId:"maison",propositionId:courant.id});
      expect(statut.structuredContent.etat).toBe(mixte?"partielle":"refusee");
      expect(await liste()).toEqual([]);
      const version=fin.body.version;
      const suite=await outil(j.jeton,"planche_proposer",{plancheId:"maison",lot:{...lot,versionBase:version}});
      expect(suite.structuredContent.etat).toBe("attente");
      const p=await prouvee(liste);
      courant={...d,versionBase:version,version,decision:crypto.randomUUID(),id:p.id,empreinte:p.empreinte};
    }
  });
  for(const avant of [true,false])it("sérialise la session "+(avant?"avant":"après")+" la décision sur la même planche",async()=>{
    const ancien=process.env["FADI_TEMPS_REEL"];
    process.env["FADI_TEMPS_REEL"]="1";
    try{
      const {a,d,modele}=await preparer();
      const projet=await a.post("/projects").send({code:"SESSION-1",name:"Session F23"}).expect(201);
      const ouvrir=()=>a.post(`/projects/${projet.body.id}/sessions-dessin`).send({
        plancheId:"maison",nom:"Essai",modele,version:1,requestId:"session-f23"});
      const accepter=()=>a.post(decision).send({...d,choix:"accepter"});
      if(avant){await ouvrir().expect(201);await accepter().expect(409);}
      else{await accepter().expect(200);await ouvrir().expect(409);}
    }finally{
      if(ancien===undefined)delete process.env["FADI_TEMPS_REEL"];else process.env["FADI_TEMPS_REEL"]=ancien;
    }
  });
});
