/**
 * Planches du Sandbox enregistrées sur le serveur (écart 7 de l'audit des extensions, option A du 29.11.2026) —
 * intégration contre PostgreSQL : versions, conflit, dessin relu, opérations d'extension jugées, isolation des comptes.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import {drizzle} from "drizzle-orm/node-postgres";
import * as schema from "../db/schema.js";
import {lockProject} from "../lib/step-rows.js";
import {diffusionC5} from "../lib/planche-c3-c5-diffusion.js";
import { creerFeuille, poserRevision, preparerEmissionC5, ajouterRectangle, contenuJalon, modeleVide, poserJalon, registreCompte, registreVide, v3, type Modele } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { partager } from "../test-helpers/partage.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return client;
}
const dessin = (l = 4) => JSON.parse(JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(l, 0, 0), v3(0, 3, 0)).modele));

describe("Planches enregistrées sur le serveur — /sandbox/planches", () => {

  it("C5 conserve le jeu du jalon A et fait suivre trois signatures par qui peut approuver", async () => {
    const a=await compte("c5-emission@example.com");
    const b=await compte("c5-exterieur@example.com");
    const projet=(await a.post("/projects").send({code:"P.G4",name:"Émission"})).body.id;
    const url="/sandbox/planches/emissions/projets/"+projet;
    await request(app).get(url).expect(401);
    await b.get(url).expect(404);
    const f=creerFeuille(modeleVide(),{numero:"A101",nom:"Plan initial"});
    if(!f.ok)throw Error();
    const m=poserRevision(f.modele,{indice:"A",statut:"Partagé"}).modele;
    const date="2026-12-20T09:10:00.000Z";
    const j=poserJalon(registreVide(),m,{id:"j1",nom:"Premier",date});
    const actuel=poserRevision(m,{indice:"B",statut:"Brouillon"}).modele;
    await a.put("/sandbox/planches/p1").send({nom:"Plan",modele:actuel,versionBase:0,operations:[]});
    await a.put("/sandbox/planches/p1/versions").send({infos:{altitudeRef:null},registre:registreCompte(j.registre)}).expect(200);
    await a.put("/sandbox/planches/p1/jalons/j1").send({contenu:j.contenu}).expect(201);
    const preparer=(jeu:string)=>{
      const options={date,sorties:["pdf","dxf"],jeu,destinataire:"",schema:"IFC4",georef:false} as const;
      const r=preparerEmissionC5(j.jalon,m,options);
      if(!r.ok)throw Error(r.motif);
      const preuves={manifeste:r.lot.empreinteManifeste,sha256:r.sha256};
      return {preuves,archive:Buffer.from(r.lot.octets),demande:{...options,...preuves,planche:"p1",jalon:"j1",indice:"A",empreinte:j.jalon.empreinte}};
    };
    const {demande,preuves,archive}=preparer("Jeu");
    const depot=(client:typeof a,infos:typeof demande,octets=archive)=>client.post(url)
      .set("Content-Type","application/zip").set("X-Fadi-Emission",encodeURIComponent(JSON.stringify(infos))).send(octets);
    await depot(a,demande,Buffer.alloc(5242881)).expect(413);
    await depot(a,demande,Buffer.alloc(5242880)).expect(409);
    await depot(a,{...demande,indice:"B"}).expect(409);
    await depot(a,{...demande,sha256:"0".repeat(64)}).expect(409);
    await depot(b,demande).expect(404);
    const [x,y]=await Promise.all([depot(a,demande).expect(200),depot(a,demande).expect(200)]);
    expect(x.body.id).toBe(y.body.id);
    const piece=url+"/"+x.body.id;
    const verifier={...preuves,etape:"verifier",accord:true};
    const publier={...preuves,etape:"publier",accord:true};
    const decisions=piece+"/decisions";
    await a.post(decisions).send(publier).expect(409);
    await a.post(decisions).send({...verifier,etape:"approuver"}).expect(409);
    const liste=(await a.get(url).expect(200)).body;
    expect(liste.droits).toMatchObject({deposer:true,verifier:true});
    expect(liste.pieces).toHaveLength(1);
    expect(liste.pieces[0].decisions).toEqual([]);
    const auteur=(await pool.query("SELECT proprietaire_id FROM sandbox_emissions WHERE id=$1",[x.body.id])).rows[0].proprietaire_id;
    // Le déposant peut vérifier son paquet : le serveur le dit, un droit de dépôt seul ne suffit pas.
    await a.post(decisions).send({...verifier,sha256:"0".repeat(64)}).expect(409,{error:"empreinte"});
    await a.post(decisions).send(verifier).expect(200);
    const relue=(await a.get(url).expect(200)).body.pieces[0];
    expect(relue.valides).toEqual({verifier:true,approuver:false,publier:false});
    expect(relue.decisions).toHaveLength(1);
    const [verification]=relue.decisions;
    expect(verification).toMatchObject({etape:"verifier",accord:true,auteur,deposant:true});
    await a.post(decisions).send(publier).expect(409,{error:"decision"});
    await a.post(decisions).send({...verifier,etape:"approuver"}).expect(200);
    await a.post(decisions).send({...publier,sha256:"0".repeat(64)}).expect(409);
    await b.get(piece+"/archive").expect(404);
    expect((await partager(a,projet,"c5-exterieur@example.com","editeur")).status).toBe(201);
    const editor=(await b.get(url).expect(200)).body;
    expect(editor.droits).toMatchObject({deposer:true,verifier:false});
    await b.post(decisions).send(verifier).expect(403,{error:"droits"});
    // Sans publication, rien ne se diffuse ; le suivi dit quelle signature manque.
    const suivi=piece+"/diffusion";
    await request(app).post(suivi).send({...preuves,operation:{action:"suivi"}}).expect(401);
    const listeAcces=await a.post(suivi).send({...preuves,operation:{action:"suivi"}}).expect(200);
    expect(listeAcces.body).toMatchObject({publicationValide:false,comptes:[],acces:[],valides:{verifier:true,approuver:true,publier:false}});
    await a.post(suivi).send({...preuves,operation:{action:"diffuser",comptes:["b"]}}).expect(403);
    await a.post(suivi).send({...preuves,operation:{action:"suivi",publicationValide:true}}).expect(400);
    await a.post(suivi).send({...preuves,sha256:"0".repeat(64),operation:{action:"suivi"}}).expect(409);

    // Un paquet modifié est une autre pièce, sans aucune signature.
    const autreJeu=preparer("Autre jeu");
    const autrePiece=(await depot(a,autreJeu.demande,autreJeu.archive).expect(200)).body.id;
    expect(autrePiece).not.toBe(x.body.id);
    expect((await a.get(url).expect(200)).body.pieces.find((p:{id:string})=>p.id===autrePiece).decisions).toEqual([]);
    await a.post(decisions).send(publier).expect(200);

    // Le banc direct de la fonction, puis la route réelle : révoquer ferme aussi l'adresse de l'archive.
    const tiers=await compte("c5-tiers@example.com");
    expect((await partager(a,projet,"c5-tiers@example.com","editeur")).status).toBe(201);
    const membres=(await pool.query("SELECT user_id FROM project_effective_access WHERE project_id=$1 AND user_id<>$2 ORDER BY user_id",[projet,auteur])).rows;
    const comptes:string[]=membres.map(m=>m.user_id);
    expect(comptes).toHaveLength(2);
    const executer=async(user:string,operation:unknown)=>{
      const c=await pool.connect();
      try{
        return await drizzle(c,{schema}).transaction(async tx=>{
          await lockProject(tx,projet);
          return diffusionC5(c,tx,projet,user,{...preuves,id:x.body.id,archive},
            {publier:user===auteur,exporter:true},true,{...preuves,operation});
        });
      }finally{c.release();}
    };
    await b.get(piece+"/archive").expect(403,{error:"diffusion"});
    await expect(executer(auteur,{action:"diffuser",comptes:[...comptes,"absent"]})).rejects.toThrow("droits");
    await expect(executer(auteur,{action:"verifier",comptes})).resolves.toHaveProperty("comptes.length",2);
    const envois=await Promise.allSettled(comptes.map(()=>executer(auteur,{action:"diffuser",comptes})));
    expect(envois.filter(e=>e.status==="fulfilled")).toHaveLength(1);
    const consulter=async(user:string)=>{
      const r=await executer(user,{action:"suivi"});
      if(!("acces" in r))throw Error();
      expect(r.acces).toHaveLength(1);
      return r.acces[0]!;
    };
    const premier=comptes[0]!,second=comptes[1]!;
    const acces=(await consulter(premier)).id;
    await expect(executer(second,{action:"lire",acces})).rejects.toThrow("absent");
    await expect(executer(premier,{action:"lire",acces})).resolves.toEqual(archive);
    expect((await consulter(premier)).lectures).toBe(1);
    await expect(executer(second,{action:"revoquer",acces})).rejects.toThrow("droits");
    await executer(auteur,{action:"revoquer",acces});
    await expect(executer(premier,{action:"lire",acces})).rejects.toThrow("absent");
    await expect(executer(second,{action:"lire",acces:(await consulter(second)).id})).resolves.toEqual(archive);
    const clients=new Map<string,typeof a>();
    for(const client of [b,tiers])clients.set((await client.get("/auth/me").expect(200)).body.id,client);
    await clients.get(premier)!.get(piece+"/archive").expect(410,{error:"revoquee"});
    await clients.get(second)!.get(piece+"/archive").expect(200);
    expect((await consulter(second)).lectures).toBe(2);
    await a.post(suivi).send({...preuves,operation:{action:"revoquer",acces:(await consulter(second)).id}}).expect(200);
    await clients.get(second)!.get(piece+"/archive").expect(410,{error:"revoquee"});
    // Retiré du projet puis invité de nouveau : l'ancienne diffusion ne revient pas.
    await a.post(suivi).send({...preuves,operation:{action:"diffuser",comptes:[second]}}).expect(200);
    await a.delete("/projects/"+projet+"/members/"+second).expect(204);
    await clients.get(second)!.get(piece+"/archive").expect(404);
    expect((await partager(a,projet,clients.get(second)===b?"c5-exterieur@example.com":"c5-tiers@example.com","editeur")).status).toBe(201);
    await clients.get(second)!.get(piece+"/archive").expect(410,{error:"revoquee"});
    await tiers.post(suivi).send({...preuves,operation:{action:"diffuser",comptes}}).expect(403);
    await a.put("/projects/"+projet+"/lock").expect(200);
    expect((await b.get(url).expect(200)).body.droits.deposer).toBe(false);
    await depot(b,demande).expect(403);
    const lu=await a.get(piece+"/archive").buffer(true).parse((res,done)=>{const chunks:Buffer[]=[];res.on("data",(b:Buffer)=>chunks.push(b));res.on("end",()=>done(null,Buffer.concat(chunks)));}).expect(200);
    expect(lu.body).toEqual(archive);
  });

  it("exige un compte", async () => {
    expect((await request(app).get("/sandbox/planches")).status).toBe(401);
    expect((await request(app).put("/sandbox/planches/brouillon").send({ nom: "", modele: dessin(), versionBase: 0, operations: [] })).status).toBe(401);
  });

  it("crée, relit, avance la version ; une version périmée est un conflit et rien n'est écrit", async () => {
    const a = await compte("planches-a@example.com");
    const c = await a.put("/sandbox/planches/brouillon").send({ nom: " Maison ", modele: dessin(4), versionBase: 0, operations: [] });
    expect(c.status).toBe(200);
    expect(c.body).toMatchObject({ id: "brouillon", nom: "Maison", version: 1 });
    expect(c.headers["cache-control"]).toContain("no-store");
    const d5 = dessin(5);
    const m = await a.put("/sandbox/planches/brouillon").send({ nom: "Maison", modele: d5, versionBase: 1, operations: [] });
    expect(m.body.version).toBe(2);
    // Même dessin, même nom (réouverture) : rien n'est écrit, la version reste.
    const r = await a.put("/sandbox/planches/brouillon").send({ nom: "Maison", modele: d5, versionBase: 2, operations: [] });
    expect(r.status).toBe(200);
    expect(r.body.version).toBe(2);
    // Un autre onglet resté sur la version 1 : refusé, la version du serveur est rendue.
    const k = await a.put("/sandbox/planches/brouillon").send({ nom: "Maison", modele: dessin(9), versionBase: 1, operations: [] });
    expect(k.status).toBe(409);
    expect(k.body).toMatchObject({ error: "conflit", serveur: { id: "brouillon", version: 2 } });
    // Première synchronisation d'un autre navigateur (versionBase 0) sur une Planche existante : conflit, pas d'écrasement.
    expect((await a.put("/sandbox/planches/brouillon").send({ nom: "Autre", modele: dessin(7), versionBase: 0, operations: [] })).status).toBe(409);
    const g = await a.get("/sandbox/planches/brouillon");
    expect(g.status).toBe(200);
    expect(g.body.version).toBe(2);
    const xs = Object.values(g.body.modele.racine.sommets as Record<string, { position: { x: number } }>).map((s) => s.position.x);
    expect(Math.max(...xs)).toBe(5);
    const l = await a.get("/sandbox/planches");
    expect(l.body.planches).toHaveLength(1);
    expect(l.body.planches[0]).toMatchObject({ id: "brouillon", nom: "Maison", version: 2 });
    expect(l.body.planches[0].modele).toBeUndefined();
  });

  it("refuse un dessin illisible, un identifiant invalide et une opération d'extension non installée, sans rien écrire", async () => {
    const a = await compte("planches-b@example.com");
    const d = await a.put("/sandbox/planches/p1").send({ nom: "x", modele: { racine: 1 }, versionBase: 0, operations: [] });
    expect(d.status).toBe(400);
    expect(d.body.champs).toEqual(["modele"]);
    expect((await a.put("/sandbox/planches/a%20b").send({ nom: "x", modele: dessin(), versionBase: 0, operations: [] })).status).toBe(400);
    const o = await a.put("/sandbox/planches/p1").send({ nom: "x", modele: dessin(), versionBase: 0, operations: [{ extension: "inconnue", nom: "Escalier droit" }] });
    expect(o.status).toBe(422);
    expect(o.body).toMatchObject({ error: "operation_refusee", operation: { extension: "inconnue", nom: "Escalier droit", motif: "extension-non-installee" } });
    expect((await a.get("/sandbox/planches")).body.planches).toEqual([]);
  });

  it("isole les comptes et supprime seulement à la bonne version", async () => {
    const a = await compte("planches-c@example.com");
    const b = await compte("planches-d@example.com");
    await a.put("/sandbox/planches/p1").send({ nom: "A", modele: dessin(), versionBase: 0, operations: [] });
    expect((await b.get("/sandbox/planches/p1")).status).toBe(404);
    expect((await b.get("/sandbox/planches")).body.planches).toEqual([]);
    expect((await b.delete("/sandbox/planches/p1?version=1")).status).toBe(404);
    const x = await a.delete("/sandbox/planches/p1?version=2");
    expect(x.status).toBe(409);
    expect(x.body.serveur.version).toBe(1);
    expect((await a.delete("/sandbox/planches/p1?version=1")).status).toBe(204);
    expect((await a.get("/sandbox/planches/p1")).status).toBe(404);
  });

  it("F19, jalons sur le compte : informations et registre réunis, contenus contrôlés par l'empreinte, retirés avec la Planche", async () => {
    const a = await compte("planches-jalons@example.com");
    const b = await compte("planches-jalons-b@example.com");
    expect((await a.get("/sandbox/planches/p1/versions")).status).toBe(404);
    expect((await a.put("/sandbox/planches/p1/versions").send({ infos: { altitudeRef: null }, registre: registreCompte(registreVide()) })).status).toBe(404);
    await a.put("/sandbox/planches/p1").send({ nom: "A", modele: dessin(), versionBase: 0, operations: [] });
    const vide = await a.get("/sandbox/planches/p1/versions");
    expect(vide.status).toBe(200);
    expect(vide.body).toEqual({ infos: null, registre: registreCompte(registreVide()), jalons: [] });
    // Deux appareils posent chacun un jalon : le second envoi n'efface pas le premier.
    const m = dessin(4) as Modele;
    const j1 = poserJalon(registreVide(), m, { nom: "Esquisse", date: "2026-11-30T10:00:00.000Z", id: "j-1" });
    const j2 = poserJalon(registreVide(), dessin(6) as Modele, { nom: "Permis", date: "2026-11-30T11:00:00.000Z", id: "j-2" });
    const infos = { altitudeRef: 412.5, origine: { planche: "p0", nomPlanche: "Origine", jalon: "j-0", nomJalon: "Départ" } };
    const e1 = await a.put("/sandbox/planches/p1/versions").send({ infos, registre: registreCompte(j1.registre) });
    expect(e1.status).toBe(200);
    const e2 = await a.put("/sandbox/planches/p1/versions").send({ infos: { altitudeRef: 412.5 }, registre: registreCompte(j2.registre) });
    expect(e2.body.registre.jalons.map((j: { id: string }) => j.id)).toEqual(["j-2", "j-1"]);
    expect(e2.body.infos).toEqual({ altitudeRef: 412.5 });
    expect((await a.put("/sandbox/planches/p1/versions").send({ infos: { altitudeRef: "x" }, registre: registreCompte(registreVide()) })).status).toBe(400);
    expect((await a.put("/sandbox/planches/p1/versions").send({ infos, registre: { jalons: [] } })).status).toBe(400);
    // Contenu : l'empreinte du jalon fait foi ; rangé une fois, jamais réécrit.
    expect((await a.put("/sandbox/planches/p1/jalons/j-1").send({ contenu: contenuJalon(dessin(9) as Modele) })).status).toBe(400);
    expect((await a.put("/sandbox/planches/p1/jalons/j-9").send({ contenu: j1.contenu })).status).toBe(404);
    expect((await a.put("/sandbox/planches/p1/jalons/j-1").send({ contenu: j1.contenu })).status).toBe(201);
    expect((await a.put("/sandbox/planches/p1/jalons/j-1").send({ contenu: j1.contenu })).status).toBe(200);
    expect((await a.get("/sandbox/planches/p1/jalons/j-1")).body).toEqual({ contenu: j1.contenu });
    expect((await a.get("/sandbox/planches/p1/jalons/j-2")).status).toBe(404);
    expect((await a.get("/sandbox/planches/p1/versions")).body.jalons).toEqual(["j-1"]);
    // Un autre compte ne voit rien.
    expect((await b.get("/sandbox/planches/p1/versions")).status).toBe(404);
    expect((await b.get("/sandbox/planches/p1/jalons/j-1")).status).toBe(404);
    // Retirés avec la Planche.
    expect((await a.delete("/sandbox/planches/p1?version=1")).status).toBe(204);
    expect((await pool.query("SELECT 1 FROM sandbox_planches_jalons UNION ALL SELECT 1 FROM sandbox_planches_versions")).rowCount).toBe(0);
  });
});
