import express from "express";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";
const pilote=vi.hoisted(()=>({query:vi.fn()}));
vi.mock("../db/client.js",()=>({pool:{query:pilote.query}}));
import { publications05 } from "./studio05-publications.js";
const id="ab5a729b-bdda-4d21-9493-00e5893df431";
const source={id:"src",empreinte:"sha",titre:"T",licence:"L",attribution:"A"};
const rapport={format:"studio05.rapport/1",etude:"1",revision:2,auteur:"a",titre:"Test",sources:[source],contexte:[],recit:[],limites:["L"]};
const app=express();
app.use(express.json());
app.use((req,_res,next)=>{req.user={id:req.get("x-test-user")??"a"} as NonNullable<typeof req.user>;next();});
app.use(publications05);
beforeEach(()=>{vi.resetAllMocks();});
it("refuse un transfert sans destinataire ou à un module inconnu avant toute lecture", async()=>{
  await request(app).post("/publications/"+id+"/transmissions").send({destinataire:"",module:"inconnu"}).expect(400);
  expect(pilote.query).not.toHaveBeenCalled();
});
it("refuse le téléchargement après révocation du droit de source",async()=>{
  pilote.query.mockImplementation(async(sql:string)=>({rows:sql.includes("SELECT p.rapport,p.auteur FROM studio05_publications")?[{rapport,auteur:"a"}]:sql.includes("geodata_espaces")?[{id:"espace-a"}]:[]}));
  await request(app).get("/publications/"+id+"/rapport.html").expect(404);
  expect(pilote.query.mock.calls.some(([sql])=>sql.includes("droits->>'export'='autorise'"))).toBe(true);
});
it("le compte émetteur ne peut pas confirmer le reçu du destinataire",async()=>{
  pilote.query.mockImplementation(async(sql:string,args:string[])=>({rows:sql.includes("FROM studio05_envois e JOIN") && args[1]==="dest"?[{rapport:{...rapport,sources:[]},auteur:"a"}]:[]}));
  await request(app).post("/transmissions/"+id+"/reception").set("x-test-user","a").expect(404);
  expect(pilote.query.mock.calls.some(([sql])=>sql.startsWith("UPDATE"))).toBe(false);
});
it("confirme le reçu du bon compte avec une date idempotente",async()=>{
  pilote.query.mockImplementation(async(sql:string,args:string[])=>({rows:sql.includes("FROM studio05_envois e JOIN") && args[1]==="dest"?[{rapport:{...rapport,sources:[]},auteur:"a"}]:sql.startsWith("UPDATE")?[{id,recu_le:"2026-12-08"}]:[]}));
  const {body}=await request(app).post("/transmissions/"+id+"/reception").set("x-test-user","dest").expect(200);
  expect(body.id).toBe(id);expect(pilote.query.mock.calls.some(([sql])=>sql.includes("coalesce(recu_le,now())"))).toBe(true);
});
it("présente un manifeste typé en attente de reçu puis horodaté par la réception",async()=>{
  const date=new Date("2026-12-08T08:00:00Z");
  for(const recu of [null,date]) {
    pilote.query.mockImplementation(async()=>({rows:[{id,publication:id,destinataire:"dest",module:"Parcours",recu_le:recu,auteur:"a",rapport:{...rapport,sources:[]}}]}));
    const {body}=await request(app).get("/transmissions/"+id+"/manifeste").expect(200);
    expect(body.module).toBe("Parcours");expect(body.manifeste.format).toBe("studio.parcours-handoff/1");expect(body.manifeste.recu).toEqual(recu?{id,revision:date.toISOString()}:null);
  }
});
