import express from "express";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";
const query = vi.hoisted(()=>vi.fn());
vi.mock("../db/client.js",()=>({pool:{query,connect:async()=>({query,release(){}})}}));
import { scenariosStudio05 } from "./studio05-scenarios.js";
const app=express();
app.use(express.json(),(req,_res,next)=>{req.user={id:"owner"} as NonNullable<typeof req.user>;next();},scenariosStudio05);
const transfer={revisionEtude:1,producteur:"01",sourceId:"variant",revisionSource:"r2",objetId:"segment"};
const doc={schemaVersion:"studio-document/1",units:"m",frame:"local-2d",objects:[{type:"line",id:"segment",start:{x:1,y:2},end:{x:3,y:4}}]};
function pilot(study:number|null,source:string|null,retry=false) {
  query.mockImplementation(async(sql:string,args?:unknown[])=>{
    if(sql.startsWith("SELECT revision FROM studio05_etudes")){expect(args).toEqual(["1","owner"]);return {rows:study?[{revision:study}]:[]};}
    if(sql.includes("SELECT r.id AS revision")){expect(args).toEqual(["owner","variant"]);return {rows:source?[{revision:source,auteur:"author",document:doc}]:[]};}
    if(sql.startsWith("INSERT INTO studio05_scenarios"))return {rows:retry?[]:[{id:"12"}]};
    if(sql.startsWith("SELECT id FROM studio05_scenarios"))return {rows:[{id:"12"}]};
    return {rows:[]};
  });
}
beforeEach(()=>{query.mockReset();});
it.each([[null,"r2",404],[1,null,404],[2,"r2",409],[1,"r3",409]] as const)("arrête la réception au statut %s/%s/%i", async(study,source,status)=>{
  pilot(study,source);
  await request(app).post("/studies/1/scenarios").send(transfer).expect(status);
  expect(query.mock.calls.some(([sql])=>String(sql).startsWith("INSERT"))).toBe(false);
});
it("refuse les champs injectés et le segment absent",async()=>{
  pilot(1,"r2");
  await request(app).post("/studies/1/scenarios").send({...transfer,compte:"other"}).expect(400);
  expect(query).not.toHaveBeenCalled();
  await request(app).post("/studies/1/scenarios").send({...transfer,objetId:"missing"}).expect(422);
});
it.each([false,true])("renvoie le reçu stable après réception explicite (rejeu %s)",async retry=>{
  pilot(1,"r2",retry);
  const {body}=await request(app).post("/studies/1/scenarios").send(transfer).expect(retry?200:201);
  expect(body).toMatchObject({id:"12",revisionSource:"r2",revisionEtude:1,segment:{id:"segment",unite:"m",repere:"local-2d"}});
  expect(query.mock.calls.map(([sql])=>String(sql)).filter(sql=>/^(INSERT|UPDATE|DELETE)/.test(sql))).toHaveLength(1);
});
