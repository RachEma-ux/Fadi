/** C2 D7 : le vrai handler d’émission avec une connexion simulée ; aucune écoute réseau ni base partagée. */
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ajouterFenetre, ajouterRectangle, creerFeuilleDepuisGabarit, lierRoleDocumentaire, modeleVide,
  modifierFeuille, poserTerrainSite } from "@parcours/sandbox-planche-model";
const m = vi.hoisted(() => ({ query: vi.fn(), release: vi.fn(), source: vi.fn(), usage: vi.fn() }));
vi.mock("../db/client.js", () => ({ pool: { connect: async () => ({ query: m.query, release:m.release }) } }));
vi.mock("../lib/geodata/acces.js", () => ({geodataActive:()=>true}));
vi.mock("../lib/geodata/terrain/services.js", () => ({
  terrainActive: () => true,
  sourcePubliee: m.source,
  exigerUsage: m.usage,
  ServiceRefuse: class extends Error {},
}));
import { ServiceRefuse } from "../lib/geodata/terrain/services.js";
import { sandboxEditionsFeuillesRouter } from "./sandbox-editions-feuilles.js";

const ok = <T extends {ok:boolean}>(r:T): Extract<T,{ok:true}> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T,{ok:true}>;
};
function preparation(site: boolean) {
  const a={x:0,y:0,z:0}, b={x:4,y:0,z:0}, c={x:0,y:3,z:0};
  const brut= site ? poserTerrainSite(modeleVide(), [[[a,b,c]]], {
    produit:"MNT",largeur:4,profondeur:3,pas:1,zero:0,referenceVerticale:"test",
    sources:[{versionId:"version-de-releve"}],points:3,lacunes:0,triangles:1,charge:"2026-12-06T00:00:00Z",
  },"Terrain").modele : ajouterRectangle(modeleVide(),a,b,c).modele;
  const f=ok(creerFeuilleDepuisGabarit(brut,site?"site":"pc2","Pièce",100));
  const v=ok(ajouterFenetre(f.modele,f.id,{scene:null,coupe:"aucune",echelle:100,x:40,y:40}));
  const li=site?ok(lierRoleDocumentaire(v.modele,f.id,"site",v.id)):v;
  return ok(modifierFeuille(li.modele,f.id,{indice:"A"}));
}
async function requete(site:boolean, organisation: string | null = null) {
  const feuille=preparation(site);
  m.query.mockImplementation(async (sql:string, args?: unknown[]) => {
    if (sql.includes("FROM sandbox_planches WHERE")) return {rows:[{version:2,modele:JSON.parse(JSON.stringify(feuille.modele))}]};
    if (sql.includes("count(*)")) return {rows:[{n:0}]};
    if (sql.startsWith("SELECT 1 FROM organization_memberships")) return {rows:[{}], rowCount:1};
    if (sql.startsWith("INSERT INTO sandbox_feuille_editions")) return {rows:[{
      jeton:args?.[7],jeton_courant:args?.[8],nom:args?.[9],indice:args?.[3],version_planche:2,
      sha256:args?.[10],organisation_id:organisation,cree_le:new Date("2026-12-06T00:00:00Z"),revoque_le:null,
    }]};
    return {rows:[]};
  });
  const res={etat:200,body:null as unknown,status(code:number){this.etat=code;return this;},json(body:unknown){this.body=body;return this;}};
  const route=sandboxEditionsFeuillesRouter.stack.find(x=>x.route?.path==="/:id/feuilles/:feuille/editions" && x.route?.stack[0]?.method==="post")!;
  const post=route.route!.stack[0]!.handle;
  await post({params:{id:"p1",feuille:feuille.id},user:{id:"proprietaire"},body:{tentative:"essai-2026",indice:"A",version:2,organisation}} as unknown as Request,res as unknown as Response,vi.fn());
  return res;
}
describe("C2 D7 · émission D6 et droits du relevé",()=>{
  beforeEach(()=>vi.resetAllMocks());
  it("annule un gabarit incomplet avant toute insertion même si l’indice existe",async()=>{
    expect(await requete(false)).toMatchObject({etat:422,body:{error:"gabarit_incomplet"}});
    expect(m.query.mock.calls.some(([s])=>s.startsWith("INSERT"))).toBe(false);
    expect(m.query).toHaveBeenCalledWith("ROLLBACK");
  });
  it("ne remplace pas une version retirée et ne révèle aucun de ses libellés",async()=>{
    m.source.mockRejectedValue(new ServiceRefuse(404,"not_found","information privée"));
    expect(await requete(true)).toMatchObject({etat:422,body:{error:"gabarit_incomplet"}});
    expect(m.source.mock.calls.map(([,id])=>id)).toEqual(["version-de-releve"]);
    expect(m.query.mock.calls.some(([s])=>s.startsWith("INSERT"))).toBe(false);
  });
  it("exige le droit de partage si l’édition est destinée à une organisation",async()=>{
    m.source.mockResolvedValue({titre:"Terrain",attribution:"Producteur",id:"version-de-releve"});
    m.usage.mockImplementation((_s,usage)=>{if(usage==="partage") throw new ServiceRefuse(403,"usage_refuse","non autorisé");});
    expect(await requete(true,"org1")).toMatchObject({etat:422});
    expect(m.usage.mock.calls.map(([,u])=>u)).toEqual(["export","partage"]);
  });
  it("fige un PDF avec l’attribution autorisée dans la transaction",async()=>{
    m.source.mockResolvedValue({titre:"Terrain autorise",attribution:"Producteur",id:"version-de-releve"});
    expect(await requete(true)).toMatchObject({etat:201,body:{indice:"A"}});
    const insert=m.query.mock.calls.find(([s])=>s.startsWith("INSERT INTO sandbox_feuille_editions"));
    expect(Buffer.isBuffer(insert?.[1]?.[11])).toBe(true);
    expect(m.query).toHaveBeenCalledWith("COMMIT");
  });
});
