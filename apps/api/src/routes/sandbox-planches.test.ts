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
import { db, pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { exportAccordeEnBase, partager, partagerEnBase, retirerPartageEnBase } from "../test-helpers/partage.js";
import { fermerDiffusions } from "../lib/fin-participation.js";
import { activateProjectParticipation } from "../lib/project-invitations-db.js";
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
    const membres=(await pool.query("SELECT user_id FROM project_effective_access WHERE project_id=$1 AND user_id<>$2 AND can_export ORDER BY user_id",[projet,auteur])).rows;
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
    await b.get(piece+"/contenu").expect(403,{error:"droits"});
    // Qui signe sans droit d'export lit la composition du paquet, jamais l'archive.
    const signataire=await compte("c5-signataire@example.com");
    expect((await partager(a,projet,"c5-signataire@example.com","lecteur")).status).toBe(201);
    const signe=(await signataire.get("/auth/me").expect(200)).body.id;
    await pool.query(`INSERT INTO project_role_assignments(id,participation_id,role,scope_type,origin)
      SELECT 'pra_signe',pp.id,'approbateur','projet','attribution' FROM project_participations pp JOIN people pe ON pe.id=pp.person_id
      WHERE pp.project_id=$1 AND pe.user_id=$2`,[projet,signe]);
    await signataire.get(piece+"/archive").expect(403,{error:"droits"});
    const composition=(await signataire.get(piece+"/contenu").expect(200)).body;
    expect(composition).toMatchObject(preuves);
    expect(composition.fichiers).toHaveLength(2);
    for(const f of composition.fichiers)expect(f).toEqual({nom:expect.any(String),type:expect.stringMatching(/^(PDF|DXF)$/),contenu:expect.any(String),taille:expect.any(Number),sha256:expect.stringMatching(/^[0-9a-f]{64}$/)});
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

  type Banc={a:Awaited<ReturnType<typeof compte>>;b:Awaited<ReturnType<typeof compte>>;projet:string;auteur:string;membre:string};
  const statut=async({a,projet,membre}:Banc,change:string)=>{
    const id=(await pool.query("SELECT pp.id FROM project_participations pp JOIN people pe ON pe.id=pp.person_id WHERE pp.project_id=$1 AND pe.user_id=$2 AND pp.status<>'terminee'",[projet,membre])).rows[0].id;
    expect((await a.post(`/projects/${projet}/participants/${id}/status`).send({change})).status).toBe(200);
  };
  const attribuer=async({a,projet,membre}:Banc,role:string)=>{
    const id=(await pool.query("SELECT pp.id FROM project_participations pp JOIN people pe ON pe.id=pp.person_id WHERE pp.project_id=$1 AND pe.user_id=$2 AND pp.status<>'terminee'",[projet,membre])).rows[0].id;
    const pose=await a.post(`/projects/${projet}/participants/${id}/roles`).send({role,scopeType:"projet"});
    expect(pose.status).toBe(201);
    return {retirer:()=>a.delete(`/projects/${projet}/participants/${id}/roles/${pose.body.id}`).expect(200),participation:id as string};
  };
  const FINS:readonly [string,boolean,(x:Banc)=>Promise<unknown>][]=[
    ["retrait du membre",true,({a,projet,membre})=>a.delete(`/projects/${projet}/members/${membre}`).expect(204)],
    ["départ du membre",true,({b,projet,membre})=>b.delete(`/projects/${projet}/members/${membre}`).expect(204)],
    ["fin par statut",true,x=>statut(x,"terminer")],
    ["retrait du partage",true,({projet,membre})=>retirerPartageEnBase(projet,membre)],
    ["invitation de plus acceptée par un membre actif",false,async({projet,auteur,membre})=>{
      await pool.query("INSERT INTO people(id,display_name) VALUES ('per_fiche','Fiche')");
      await pool.query("INSERT INTO project_participations(id,project_id,person_id,status) VALUES ('ppa_fiche',$1,'per_fiche','contact')",[projet]);
      const invitation={projectId:projet,participationId:"ppa_fiche",projectRole:"editeur",proposedRoles:null,invitedBy:auteur,accessExpiresAt:null};
      await db.transaction(tx=>activateProjectParticipation(tx,invitation as unknown as Parameters<typeof activateProjectParticipation>[1],membre,null));
    }],
    ["rôle retiré puis rendu",false,async x=>{
      const {retirer,participation}=await attribuer(x,"concepteur");
      await pool.query("DELETE FROM project_role_assignments WHERE participation_id=$1 AND origin='acces'",[participation]);
      await retirer();await attribuer(x,"concepteur");
    }],
    ["export retiré puis rendu",false,async({a,projet,membre})=>{
      const fiche=(corps:object)=>a.patch(`/projects/${projet}/members/${membre}`).send(corps).expect(200);
      await fiche({role:"lecteur",canExport:true});await fiche({canExport:false});await fiche({canExport:true});
    }],
    ["éditeur, lecteur, puis éditeur",false,async({a,projet,membre})=>{
      for(const role of ["lecteur","editeur"])await a.patch(`/projects/${projet}/members/${membre}`).send({role}).expect(200);
    }],
    ["lecteur qui garde l'export",false,async({a,projet,membre})=>{
      await a.patch(`/projects/${projet}/members/${membre}`).send({role:"lecteur",canExport:true}).expect(200);
    }],
    ["rôle de plus retiré à un membre actif",false,async x=>{await (await attribuer(x,"relecteur")).retirer();}],
    ["suspension puis réactivation",false,async x=>{await statut(x,"suspendre");await statut(x,"reactiver");}],
    ["suspension du compte",false,({auteur,membre})=>db.transaction(tx=>fermerDiffusions(tx,null,membre,auteur))],
  ];
  const GARDEES=["invitation de plus acceptée par un membre actif","rôle de plus retiré à un membre actif","lecteur qui garde l'export"];
  it.each(FINS)("C5, accès aux paquets : %s",async(_nom,inviter,finir)=>{
    const a=await compte("c5-fin-a@example.com"),b=await compte("c5-fin-b@example.com");
    const id=async(client:typeof a)=>(await client.get("/auth/me").expect(200)).body.id as string;
    const auteur=await id(a),membre=await id(b);
    const projets:string[]=[];
    for(const code of ["P.F1","P.F2"])projets.push((await a.post("/projects").send({code,name:"Fin"})).body.id);
    const h="a".repeat(64),emissions:string[]=[];
    for(const p of projets){
      expect((await partager(a,p,"c5-fin-b@example.com","editeur")).status).toBe(201);
      const e=(await pool.query(`INSERT INTO sandbox_emissions(id,projet_id,proprietaire_id,planche_id,incarnation,jalon_id,nom,indice,contenu_sha,manifeste_sha,archive_sha,archive,partage_le)
        VALUES (gen_random_uuid(),$1,$2,'p1',gen_random_uuid(),'j1','Jeu.zip','A',$3,$3,$3,'x',now()) RETURNING id`,[p,auteur,h])).rows[0].id;
      await pool.query("INSERT INTO sandbox_diffusions_c5(id,emission,diffuseur,destinataire) VALUES (gen_random_uuid(),$1,$2,$3)",[e,auteur,membre]);
      emissions.push(e);
    }
    const actives=async()=>(await pool.query("SELECT emission FROM sandbox_diffusions_c5 WHERE revoque_le IS NULL AND destinataire=$1 ORDER BY emission",[membre])).rows.map(r=>r.emission);
    expect(await actives()).toEqual([...emissions].sort());
    await finir({a,b,projet:projets[0]!,auteur,membre});
    if(inviter)expect((await partager(a,projets[0]!,"c5-fin-b@example.com","editeur")).status).toBe(201);
    // L'autre projet n'est touché que par la suspension du compte entier.
    const attendues=GARDEES.includes(_nom)?[...emissions].sort():_nom==="suspension du compte"?[]:[emissions[1]];
    expect(await actives()).toEqual(attendues);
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
    expect(vide.body).toEqual({ infos: null, registre: registreCompte(registreVide()), jalons: [], historique: [] });
    // Deux appareils posent chacun un jalon : le second envoi n'efface pas le premier.
    const m = dessin(4) as Modele;
    const j1 = poserJalon(registreVide(), m, { nom: "Esquisse", date: "2026-11-30T10:00:00.000Z", id: "j-1" });
    const j2 = poserJalon(registreVide(), dessin(6) as Modele, { nom: "Permis", date: "2026-11-30T11:00:00.000Z", id: "j-2" });
    const infos = { altitudeRef: 412.5, origine: { planche: "p0", nomPlanche: "Origine", jalon: "j-0", nomJalon: "Départ" } };
    const e1 = await a.put("/sandbox/planches/p1/versions").send({ infos, registre: registreCompte(j1.registre) });
    expect(e1.status).toBe(200);
    const e2 = await a.put("/sandbox/planches/p1/versions").send({ infos: { altitudeRef: 412.5 }, registre: registreCompte(j2.registre) });
    expect(e2.body.registre.jalons.map((j: { id: string }) => j.id)).toEqual(["j-2", "j-1"]);
    // Sans base lue, une information connue absente de l'envoi n'est pas effacée.
    expect(e2.body.infos).toEqual(infos);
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
    // Un jalon porte le dessin entier : ni la limite générale des corps JSON, ni les guillemets doublés ne l'arrêtent.
    const releve = (n: number) => ({ ...modeleVide(), definitions: { releve: { id: "releve", nom: "Relevé", genre: "composant", contenu: modeleVide().racine, description: '"'.repeat(n) } } }) as unknown as Modele;
    for (const [id, n, statut] of [["j-3", 200_000, 201], ["j-4", 3_500_000, 201], ["j-5", 5_000_000, 413]] as const) {
      const j = poserJalon(registreVide(), releve(n), { nom: id, date: "2026-12-22T15:00:00.000Z", id });
      expect((await a.put("/sandbox/planches/p1/versions").send({ infos, registre: registreCompte(j.registre) })).status).toBe(200);
      expect([id, (await a.put(`/sandbox/planches/p1/jalons/${id}`).send({ contenu: j.contenu })).status]).toEqual([id, statut]);
      if (statut === 201) expect((await a.get(`/sandbox/planches/p1/jalons/${id}`)).body.contenu === j.contenu).toBe(true);
    }
    // Un autre compte ne voit rien.
    expect((await b.get("/sandbox/planches/p1/versions")).status).toBe(404);
    expect((await b.get("/sandbox/planches/p1/jalons/j-1")).status).toBe(404);
    // Retirés avec la Planche.
    expect((await a.delete("/sandbox/planches/p1?version=1")).status).toBe(204);
    expect((await pool.query("SELECT 1 FROM sandbox_planches_jalons UNION ALL SELECT 1 FROM sandbox_planches_versions")).rowCount).toBe(0);
  });

  it("±0,00 : « non lu » n'efface rien ; l'effacement voulu passe et laisse sa trace ; un contenu illisible n'est jamais écrasé", async () => {
    const a = await compte("planches-zero@example.com");
    const registre = registreCompte(registreVide());
    const adresse = "/sandbox/planches/p1/versions";
    const connu = { altitudeRef: 42.84, altitudeQualite: { systemeVertical: "EGM2008", statut: "estimee" } };
    const envoyer = (corps: object) => a.put(adresse).send({ registre, ...corps });
    await a.put("/sandbox/planches/p1").send({ nom: "A", modele: dessin(), versionBase: 0, operations: [] });
    expect((await envoyer({ infos: connu, base: null })).body).toMatchObject({ infos: connu, historique: [] });
    // Navigateur d'avant la base, lecture en échec, onglet resté sur « aucun » : rien ne s'efface.
    for (const base of [undefined, null, { altitudeRef: null }]) expect((await envoyer({ infos: { altitudeRef: null }, base })).body.infos).toEqual(connu);
    expect((await envoyer({ infos: connu, base: { altitudeRef: "x" } })).status).toBe(400);
    // Geste : effacé depuis la valeur lue, avec la valeur d'avant dans l'historique.
    const efface = await envoyer({ infos: { altitudeRef: null }, base: connu });
    expect(efface.body.infos).toEqual({ altitudeRef: null });
    expect(efface.body.historique).toMatchObject([{ champ: "altitude", geste: "efface", avant: connu }]);
    expect((await a.get(adresse)).body.historique).toEqual(efface.body.historique);
    // Rangé mais illisible : ni lu comme vide, ni remplacé.
    await pool.query("UPDATE sandbox_planches_versions SET infos = '{\"altitudeRef\":\"?\"}'::jsonb");
    expect((await a.get(adresse)).body.error).toBe("illisible");
    expect((await envoyer({ infos: connu, base: null })).status).toBe(409);
    expect((await pool.query("SELECT infos FROM sandbox_planches_versions")).rows[0].infos).toEqual({ altitudeRef: "?" });
  });

  it("la position ne sort qu'avec le droit d'export sur chaque projet où le compte a rattaché sa Planche", async () => {
    const a = await compte("exportable-a@example.com"), b = await compte("exportable-b@example.com");
    const url = "/sandbox/planches/p1/position-exportable";
    const dit = async () => (await a.get(url).expect(200)).body;
    await request(app).get(url).expect(401);
    await a.get(url).expect(404);
    await a.put("/sandbox/planches/p1").send({ nom: "Plan", modele: dessin(), versionBase: 0, operations: [] });
    expect(await dit()).toEqual({ accordee: true });
    await b.get(url).expect(404);
    const moi = (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = 'exportable-a@example.com'")).rows[0]!.id;
    const [sien, autre] = [(await a.post("/projects").send({ name: "Le sien" })).body.id as string, (await b.post("/projects").send({ name: "D'un autre" })).body.id as string];
    await partagerEnBase(autre, moi, "editeur");
    for (const p of [sien, autre]) await a.post(`/projects/${p}/contenus`).send({ genre: "planche", cible: "p1" }).expect(204);
    expect(await dit()).toEqual({ accordee: true });
    // Un seul projet sans export suffit à refuser ; le droit accordé, puis le rattachement retiré, rouvrent.
    await partagerEnBase(autre, moi, "lecteur");
    expect(await dit()).toEqual({ accordee: false });
    await exportAccordeEnBase(autre, moi, true);
    expect(await dit()).toEqual({ accordee: true });
    await exportAccordeEnBase(autre, moi, false);
    const lien = (await pool.query<{ id: string }>("SELECT id FROM projets_contenus WHERE projet_id = $1", [autre])).rows[0]!.id;
    await a.delete(`/projects/${autre}/contenus/${lien}`).expect(204);
    expect(await dit()).toEqual({ accordee: true });
  });
});
