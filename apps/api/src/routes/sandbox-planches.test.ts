/**
 * Planches du Sandbox enregistrées sur le serveur (écart 7 de l'audit des extensions, option A du 29.11.2026) —
 * intégration contre PostgreSQL : versions, conflit, dessin relu, opérations d'extension jugées, isolation des comptes.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { aContenuSite, marquerSiteImporte, creerFeuille, poserRevision, preparerEmissionC5, ajouterRectangle, contenuJalon, modeleVide, poserJalon, registreCompte, registreVide, v3, type Modele } from "@parcours/sandbox-planche-model";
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

  it("C5 conserve le jeu du jalon A et bloque la vérification sans capacité attestée", async () => {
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
    await a.post(decisions).send(verifier).expect(403,{error:"verification"});
    await a.post(decisions).send({...verifier,accord:false}).expect(403);
    await a.post(decisions).send({...verifier,etape:"approuver"}).expect(409);
    const liste=(await a.get(url).expect(200)).body;
    expect(liste.droits).toMatchObject({deposer:true,verifier:false});
    expect(liste.pieces).toHaveLength(1);
    expect(liste.pieces[0].decisions).toEqual([]);
    // Historique antérieur à la fermeture de la vérification.
    const auteur=(await pool.query("SELECT proprietaire_id FROM sandbox_emissions WHERE id=$1",[x.body.id])).rows[0].proprietaire_id;
    await pool.query("INSERT INTO sandbox_emissions_decisions VALUES ($1,'verifier',true,$2,now()),($1,'approuver',true,$2,now())",[x.body.id,auteur]);
    const relue=(await a.get(url).expect(200)).body.pieces[0];
    expect(relue.valides).toEqual({verifier:false,approuver:false,publier:false});
    expect(relue.decisions).toHaveLength(2);
    await a.post(decisions).send(publier).expect(403,{error:"verification"});
    await a.post(decisions).send({...publier,sha256:"0".repeat(64)}).expect(409);
    await b.get(piece+"/archive").expect(404);
    expect((await partager(a,projet,"c5-exterieur@example.com","editeur")).status).toBe(201);
    const editor=(await b.get(url).expect(200)).body;
    expect(editor.droits).toMatchObject({deposer:true,verifier:false});
    await b.post(decisions).send(verifier).expect(403,{error:"verification"});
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
    // L'ordre des champs ne compte pas : c'est encore le même dessin.
    const autreOrdre = Object.fromEntries(Object.entries(d5 as object).reverse());
    expect((await a.put("/sandbox/planches/brouillon").send({ nom: "Maison", modele: autreOrdre, versionBase: 2, operations: [] })).body.version).toBe(2);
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

  it("STW-1069 : un onglet d'une ancienne version efface le terrain sans le dire, la Planche s'en souvient", async () => {
    const a = await compte("planches-site@example.com");
    const envoyer = (modele: unknown, versionBase: number) => a.put("/sandbox/planches/brouillon").send({ nom: "Maison", modele, versionBase, operations: [] }).expect(200);
    const avec = JSON.parse(JSON.stringify(marquerSiteImporte(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele)));
    await envoyer(avec, 0);
    expect((await envoyer(dessin(5), 1)).body.version).toBe(2);
    expect(aContenuSite((await a.get("/sandbox/planches/brouillon")).body.modele as Modele)).toBe(true);
    // Le même vieil onglet renvoie le même dessin : rien n'a changé, la version reste.
    expect((await envoyer(dessin(5), 2)).body.version).toBe(2);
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
    for (const [id, n, statut] of [["j-3", 200_000, 201], ["j-4", 7_500_000, 201], ["j-5", 9_000_000, 413]] as const) {
      const j = poserJalon(registreVide(), releve(n), { nom: id, date: "2026-12-22T15:00:00.000Z", id });
      expect((await a.put("/sandbox/planches/p1/versions").send({ infos, registre: registreCompte(j.registre) })).status).toBe(200);
      expect([id, (await a.put(`/sandbox/planches/p1/jalons/${id}`).send({ contenu: j.contenu })).status]).toEqual([id, statut]);
      if (statut === 201) expect((await a.get(`/sandbox/planches/p1/jalons/${id}`)).body.contenu === j.contenu).toBe(true);
    }
    // Dessin de 9 Mo gardé et relu ; 17 Mo refusés, sauf pour une Planche déjà gardée plus lourde (limite abaissée depuis).
    const envoyer = (n: number, versionBase: number) => a.put("/sandbox/planches/lourde").send({ nom: "Lourde", modele: JSON.parse(JSON.stringify(releve(n))), versionBase, operations: [] });
    expect((await envoyer(4_500_000, 0)).status).toBe(200);
    expect((await a.get("/sandbox/planches/lourde")).body).toMatchObject({ id: "lourde", version: 1, modele: { definitions: { releve: { description: '"'.repeat(4_500_000) } } } });
    expect((await envoyer(8_900_000, 1)).status).toBe(413);
    await pool.query("UPDATE sandbox_planches SET taille = $1 WHERE id = 'lourde'", [18 * 1024 * 1024]);
    expect((await envoyer(8_900_000, 1)).status).toBe(200);
    expect((await a.delete("/sandbox/planches/lourde?version=2")).status).toBe(204);
    // C'est le dessin écrit qui est pesé, pas l'envoi : sans guillemets à doubler, la limite est la même.
    // Un dessin déjà gardé plus lourd peut rester ou diminuer.
    const ecrire = (n: number, versionBase: number) => a.put("/sandbox/planches/pesee").send({ nom: "Pesée", modele: { ...releve(0), definitions: { releve: { ...releve(0).definitions["releve"], description: "x".repeat(n) } } }, versionBase, operations: [] });
    const taille = async () => (await pool.query<{ taille: number }>("SELECT taille FROM sandbox_planches WHERE id = 'pesee'")).rows[0]?.taille;
    const Mio = 1024 * 1024;
    expect((await ecrire(16 * Mio + 1000, 0)).status).toBe(413);
    expect(await taille()).toBeUndefined();
    expect((await ecrire(16 * Mio - 5000, 0)).status).toBe(200);
    expect((await ecrire(16 * Mio + 1000, 1)).status).toBe(413);
    expect(await taille()).toBeLessThanOrEqual(16 * Mio);
    await pool.query("UPDATE sandbox_planches SET taille = $1 WHERE id = 'pesee'", [17 * Mio]);
    expect((await ecrire(17 * Mio + 1000, 1)).status).toBe(413);
    expect((await ecrire(16 * Mio + 2000, 1)).status).toBe(200);
    expect((await ecrire(16 * Mio + 5000, 2)).status).toBe(413);
    expect((await ecrire(1000, 2)).status).toBe(200);
    expect((await a.delete("/sandbox/planches/pesee?version=3")).status).toBe(204);
    // Un autre compte ne voit rien.
    expect((await b.get("/sandbox/planches/p1/versions")).status).toBe(404);
    expect((await b.get("/sandbox/planches/p1/jalons/j-1")).status).toBe(404);
    // Retirés avec la Planche.
    expect((await a.delete("/sandbox/planches/p1?version=1")).status).toBe(204);
    expect((await pool.query("SELECT 1 FROM sandbox_planches_jalons UNION ALL SELECT 1 FROM sandbox_planches_versions")).rowCount).toBe(0);
    // Dessins de 9 à 30 Mo, chacun lu dans un processus neuf : plus long que les 20 s communes sur une machine chargée.
  }, 90_000);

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
});
