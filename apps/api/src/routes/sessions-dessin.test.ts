/**
 * Dessiner à plusieurs (cas 4, lot C1, étape 6, D1-F19-034 ; option 11a) — intégration contre PostgreSQL : session
 * ouverte par l'hôte sur un projet, membres seuls, droit de dessiner lié au droit d'écrire au projet, opérations dans
 * l'ordre d'arrivée et reportées, conflit refusé, chacun n'annule que les siennes, clôture.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { ajouterRectangle, appliquerDeltaPlanche, EN_TETE_TRACES, deplacer, differencePlanche, grouper, modeleVide, modifierAnnotations, poserOmbres, pousserTirer, REGLAGES_DEFAUT, v3, type Modele } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { exportAccordeEnBase, partager } from "../test-helpers/partage.js";

const app = createApp();
const avant = process.env["FADI_TEMPS_REEL"];
beforeAll(() => { process.env["FADI_TEMPS_REEL"] = "1"; });
afterAll(async () => {
  if (avant === undefined) delete process.env["FADI_TEMPS_REEL"]; else process.env["FADI_TEMPS_REEL"] = avant;
  await pool.end();
});
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return { client, id: r.body.id as string };
}
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const rectangle = (m: Modele, x: number) => ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;

async function decor() {
  const hote = await compte("dessin-hote@example.com");
  const editeur = await compte("dessin-editeur@example.com");
  const lecteur = await compte("dessin-lecteur@example.com");
  const tiers = await compte("dessin-tiers@example.com");
  const p = await hote.client.post("/projects").send({ code: "DES-1", name: "Dessin à plusieurs" });
  expect(p.status).toBe(201);
  const projet = p.body.id as string;
  expect((await partager(hote.client, projet, "dessin-editeur@example.com", "editeur")).status).toBe(201);
  expect((await partager(hote.client, projet, "dessin-lecteur@example.com", "lecteur")).status).toBe(201);
  // La session montre le dessin entier : un lecteur la suit avec le droit d'export.
  await exportAccordeEnBase(projet, lecteur.id, true);
  const base = json(rectangle(modeleVide(), 0));
  const o = await hote.client.post(`/projects/${projet}/sessions-dessin`).send({ plancheId: "brouillon", nom: "Cuisine", modele: base, requestId: "req-1" });
  expect(o.status).toBe(201);
  return { hote, editeur, lecteur, tiers, projet, base, session: o.body.session.id as string };
}

describe("sessions de dessin — /projects/:id/sessions-dessin", () => {
  it("±0,00 de l'hôte : le même pour tous les participants, strict, et « non transmis » quand il manque", async () => {
    const d = await decor();
    const adresse = `/projects/${d.projet}/sessions-dessin`;
    const zero = { altitude: 42.84, systemeVertical: "EGM2008", statut: "estimee" };
    const ouvrir = (requestId: string, z?: unknown) => d.hote.client.post(adresse).send({ plancheId: "brouillon", nom: "Zéro", modele: d.base, requestId, ...(z === undefined ? {} : { zero: z }) });
    const o = await ouvrir("req-zero", zero);
    expect(o.status).toBe(201);
    const s = `${adresse}/${o.body.session.id as string}`;
    expect((await d.hote.client.post(`${s}/participants`).send({ userId: d.lecteur.id })).status).toBe(201);
    for (const c of [d.hote.client, d.lecteur.client]) expect((await c.get(s)).body.zero).toEqual(zero);
    expect((await d.lecteur.client.get(`${s}?depuis=0`)).body).not.toHaveProperty("zero");
    expect((await d.editeur.client.get(s)).status).toBe(404); // membre du projet, pas invité
    // Ouverte sans ±0,00 (ancienne version) : non transmis, jamais 0.
    expect((await d.hote.client.get(`${adresse}/${d.session}`)).body.zero).toBeNull();
    // Ni position, ni nord, ni site ; une altitude absente n'a ni système ni statut.
    for (const [i, z] of [{ ...zero, e: 1 }, { ...zero, nord: 0 }, { ...zero, altitude: "42" }, { ...zero, altitude: null }, { ...zero, statut: "verifiee" }].entries()) expect((await ouvrir(`req-refus-${i}`, z)).status).toBe(422);
  });

  it("adresse, parcelle, lieu et données qui situent : jamais enregistrés ni rendus, même envoyés ou déjà en base", async () => {
    const d = await decor(), adresse = `/projects/${d.projet}/sessions-dessin`;
    const reglages = { ...REGLAGES_DEFAUT, ficheProjet: { maitreOuvrage: "Client visible", adresse: "ADRESSE-TEMOIN", parcelle: "PARCELLE-TEMOIN" }, emplacement: { latitude: 1, longitude: 2, nord: 0, lieu: "LIEU-TEMOIN" }, donneesExtensions: { tierce: { note: "EXTENSION-TEMOIN" } } };
    const modele = json(modifierAnnotations(d.base, (a) => { a.reglages = reglages; }).modele);
    const o = await d.hote.client.post(adresse).send({ plancheId: "brouillon", nom: "Réserve", modele, requestId: "req-reserve", position: "emplacement" });
    expect(o.status).toBe(201);
    const id = o.body.session.id as string, s = `${adresse}/${id}`;
    await d.hote.client.post(`${s}/participants`).send({ userId: d.editeur.id });
    const delta = { annotations: { reglages: { ...reglages, ficheProjet: { maitreOuvrage: "Client visible", adresse: "ADRESSE-TEMOIN-2" } } } };
    const op = await d.hote.client.post(`${s}/operations`).send({ baseSeq: 0, delta, libelle: "Fiche", requestId: "op-reserve" });
    expect(op.status).toBe(201);
    const enBase = await pool.query("SELECT s.modele_base, o.delta FROM sandbox_sessions_dessin s JOIN sandbox_sessions_dessin_operations o ON o.session_id = s.id WHERE s.id = $1", [id]);
    expect(enBase.rows).toHaveLength(1);
    expect(JSON.stringify(enBase.rows)).toContain("Client visible");
    expect(JSON.stringify([enBase.rows, op.body])).not.toContain("-TEMOIN");
    // Session ouverte avant cette règle : ses données sont encore en base, elles ne sortent plus.
    await pool.query("UPDATE sandbox_sessions_dessin SET modele_base = $2 WHERE id = $1", [id, JSON.stringify(modele)]);
    await pool.query("UPDATE sandbox_sessions_dessin_operations SET delta = $2 WHERE session_id = $1", [id, JSON.stringify(delta)]);
    for (const url of [s, `${s}?depuis=0`]) {
      const vu = await d.editeur.client.get(url);
      expect(vu.status).toBe(200);
      expect(vu.body.moi).toBe(d.editeur.id);
      expect(JSON.stringify(vu.body)).not.toContain("-TEMOIN");
    }
  });

  it("refus par défaut : hôte muet ou d'une ancienne version, aucune position n'est enregistrée ni rendue, même posée ensuite", async () => {
    const d = await decor(), adresse = `/projects/${d.projet}/sessions-dessin`;
    const pointDeBase = { e: 2611111.5, n: 1222222.5, systeme: "EPSG:26191", rotation: 0 }, emplacement = { latitude: 33.61234, longitude: -7.76543, nord: 0 };
    const reglages = { ...REGLAGES_DEFAUT, ficheProjet: { maitreOuvrage: "Client visible" }, pointDeBase, emplacement };
    const modele = json(modifierAnnotations(d.base, (a) => { a.reglages = reglages; }).modele);
    const secrets = ["2611111", "1222222", "33.61234", "7.76543"];
    for (const [cle, annonce] of [["muet", { position: null }], ["ancien", {}]] as const) {
      const o = await d.hote.client.post(adresse).send({ plancheId: "brouillon", nom: cle, modele, requestId: `req-${cle}`, ...annonce });
      expect(o.status).toBe(201);
      const id = o.body.session.id as string, s = `${adresse}/${id}`;
      await d.hote.client.post(`${s}/participants`).send({ userId: d.editeur.id });
      const op = await d.hote.client.post(`${s}/operations`).send({ baseSeq: 0, delta: { annotations: { reglages: { ...reglages, ficheProjet: { maitreOuvrage: "Client visible 2" } } } }, libelle: "Fiche", requestId: `op-${cle}` });
      expect(op.status).toBe(201);
      const enBase = await pool.query("SELECT s.position, s.modele_base, o.delta FROM sandbox_sessions_dessin s JOIN sandbox_sessions_dessin_operations o ON o.session_id = s.id WHERE s.id = $1", [id]);
      const vu = await d.editeur.client.get(s);
      expect(vu.body.position).toBeNull();
      const tout = JSON.stringify([enBase.rows, op.body, vu.body]);
      expect(tout).toContain("Client visible 2");
      for (const x of secrets) expect(tout).not.toContain(x);
      const invite = await d.editeur.client.post(`${s}/operations`).send({ baseSeq: 1, delta: { annotations: { reglages: { ...REGLAGES_DEFAUT, pointDeBase } } }, libelle: "Position", requestId: `invite-${cle}` });
      expect([invite.status, invite.body.error]).toEqual([403, "position_hote"]);
    }
    expect((await d.hote.client.post(adresse).send({ plancheId: "brouillon", nom: "Autre", modele, requestId: "req-autre", position: "ailleurs" })).status).toBe(422);
  });

  it("ombre capturée sans Emplacement annoncé : ni enregistrée ni rendue ; un invité ne la retire pas, l'hôte, si", async () => {
    const d = await decor(), adresse = `/projects/${d.projet}/sessions-dessin`, p = [v3(30, 0, 0), v3(32, 0, 0), v3(32, 1, 0), v3(30, 1, 0)];
    const ombre = (heure: number) => ({ nom: `Ombre 21.06 ${heure} h 00`, cle: `c${heure}`, date: { mois: 6, jour: 21 }, heure, legale: true, azimut: 200, hauteur: 60, direction: v3(0, 0, 1),
      segments: p.map((a, i) => [a, p[(i + 1) % 4]!] as const), aire: 2, aireFace: 10, hypotheses: [], conformite: "non-evaluee" as const });
    const modele = json(poserOmbres(d.base, [ombre(14)], 2026).modele), occurrence = Object.keys(modele.racine.occurrences)[0]!;
    // Page de l'hôte ouverte avant la mise en ligne : arrêtée, rien n'est enregistré.
    const ancienne = await d.hote.client.post(adresse).send({ plancheId: "brouillon", nom: "Ombres", modele, requestId: "req-ombres" });
    expect([ancienne.status, ancienne.body.error]).toEqual([409, "page_a_recharger"]);
    const o = await d.hote.client.post(adresse).set(EN_TETE_TRACES, "1").send({ plancheId: "brouillon", nom: "Ombres", modele, requestId: "req-ombres" });
    expect(o.status).toBe(201);
    const s = `${adresse}/${o.body.session.id as string}`;
    await d.hote.client.post(`${s}/participants`).send({ userId: d.editeur.id });
    const depart = (await d.editeur.client.get(s)).body.modeleBase as Modele;
    expect(Object.keys(depart.racine.occurrences)).toEqual([occurrence]);
    // Une ombre de plus, sous un nom et sans description qui ne disent rien : sa balise la fait reconnaître.
    const seconde = poserOmbres(modele, [ombre(16)], 2026).modele, id = Object.keys(seconde.definitions).find((x) => !modele.definitions[x])!, { description: _d, ...reste } = seconde.definitions[id]!;
    const delta = differencePlanche(modele, { ...seconde, definitions: { ...seconde.definitions, [id]: { ...reste, nom: "Zone" } } });
    const refus = await d.hote.client.post(`${s}/operations`).send({ baseSeq: 0, delta, libelle: "Capturer l'ombre", requestId: "op-ancienne" });
    expect([refus.status, refus.body.error]).toEqual([409, "page_a_recharger"]);
    expect([(await d.hote.client.get(s)).status, (await d.hote.client.get(s).set(EN_TETE_TRACES, "1")).status]).toEqual([409, 200]);
    const ajout = await d.hote.client.post(`${s}/operations`).set(EN_TETE_TRACES, "1").send({ baseSeq: 0, delta, libelle: "Capturer l'ombre", requestId: "op-ombre" });
    expect(ajout.status).toBe(201);
    const effacer = (c: typeof d.hote.client, baseSeq: number, requestId: string) => c.post(`${s}/operations`).send({ baseSeq, delta: { racine: { occurrences: { [occurrence]: null } } }, libelle: "Effacer", requestId });
    expect((await effacer(d.editeur.client, 1, "op-invite")).status).toBe(201);
    const lire = async () => { const r = (await d.editeur.client.get(s)).body as { modeleBase: Modele; operations: { delta: Parameters<typeof appliquerDeltaPlanche>[1] }[] }; return { brut: JSON.stringify(r), dessin: r.operations.reduce((m, x) => appliquerDeltaPlanche(m, x.delta), r.modeleBase) }; };
    const vu = await lire();
    expect(vu.brut).not.toMatch(/Ombre \d|14 h 00|16 h 00|Zone|Ombre portée/);
    expect(vu.dessin.racine.occurrences[occurrence]).toBeDefined();
    expect(Object.values(vu.dessin.definitions).every((x) => Object.keys(x.contenu.aretes).length === 0)).toBe(true);
    const enBase = await pool.query("SELECT s.modele_base, o.delta FROM sandbox_sessions_dessin s JOIN sandbox_sessions_dessin_operations o ON o.session_id = s.id WHERE s.nom = 'Ombres'");
    expect(JSON.stringify(enBase.rows)).not.toMatch(/Ombre \d|Zone|Ombre portée/);
    expect((await effacer(d.hote.client, 2, "op-hote")).status).toBe(201);
    expect((await lire()).dessin.racine.occurrences[occurrence]).toBeUndefined();
  });

  it("un invité ne déclare, ne modifie ni ne retire le point de base ou l'Emplacement ; l'hôte, si", async () => {
    const d = await decor(), adresse = `/projects/${d.projet}/sessions-dessin`;
    const ouverte = await d.hote.client.post(adresse).send({ plancheId: "brouillon", nom: "Position", modele: d.base, requestId: "req-position", position: "les-deux" });
    expect(ouverte.status).toBe(201);
    const s = `${adresse}/${ouverte.body.session.id as string}`;
    await d.hote.client.post(`${s}/participants`).send({ userId: d.editeur.id });
    let n = 0;
    const envoyer = (c: typeof d.hote.client, baseSeq: number, r: object) => c.post(`${s}/operations`).send({ baseSeq, delta: { annotations: { reglages: { ...REGLAGES_DEFAUT, ...r } } }, libelle: "Position", requestId: `position-${n++}` });
    const pointDeBase = { e: 1, n: 2, systeme: "EPSG:26191", rotation: 0 }, emplacement = { latitude: 1, longitude: 2, nord: 0 };
    const refuse = async (baseSeq: number, r: object) => {
      const x = await envoyer(d.editeur.client, baseSeq, r);
      expect(x.status).toBe(403);
      expect(x.body.error).toBe("position_hote");
    };
    await refuse(0, { pointDeBase });
    await refuse(0, { emplacement });
    expect((await envoyer(d.hote.client, 0, { pointDeBase, emplacement })).status).toBe(201);
    await refuse(1, {});
    await refuse(1, { pointDeBase });
    await refuse(1, { pointDeBase: { ...pointDeBase, e: 3 }, emplacement });
    // Le reste de ses réglages passe, position de l'hôte intacte.
    expect((await envoyer(d.editeur.client, 1, { pointDeBase, emplacement, ficheProjet: { maitreOuvrage: "Client" } })).status).toBe(201);
    expect((await d.hote.client.get(s)).body.operations).toHaveLength(2);
  });

  it("F23.3 : une proposition appliquée via F19 garde le droit humain d’annuler et la provenance Agent",async()=>{
    const d=await decor(),h=d.hote.client;
    const url=`/projects/${d.projet}/sessions-dessin/${d.session}`;
    await h.post(`${url}/participants`).send({userId:d.editeur.id});
    expect((await h.put("/sandbox/planches/brouillon").send({nom:"Cuisine",modele:d.base,versionBase:0,operations:[]})).status).toBe(200);
    const jet=await h.post("/sandbox/agents/jetons").send({nom:"Témoin",motDePasse:"correct-horse-battery",plancheId:"brouillon"});
    expect(jet.status).toBe(201);
    const face=Object.keys(d.base.racine.faces)[0]!;
    const ids=[face,...Object.keys(d.base.racine.aretes)];
    const lot={versionBase:1,portee:{genre:"selection",ids},demande:"Déplacement",
      proposition:{contrat:"planche-actions/1",nom:"Opération agent témoin",actions:[{action:"deplacer",params:{elements:face,vecteur:[0,0,1]}}]}};
    const p=await request(app).post("/mcp/planche").set("Authorization",`Bearer ${jet.body.jeton}`)
      .send({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"planche_proposer",arguments:{plancheId:"brouillon",lot}}});
    expect(p.body.result.structuredContent.etat).toBe("attente");
    const id=p.body.result.structuredContent.propositionId as string;
    const l=(await h.get("/sandbox/agents/propositions/brouillon")).body.propositions[0];
    const delta=differencePlanche(d.base,deplacer(d.base,[face],v3(0,0,1)).modele)!;
    const donnees={baseSeq:0,delta,requestId:"f233-essai",libelle:"Nom navigateur ignoré",
      propositionAgent:{planche:"brouillon",id,empreinte:l.empreinte}};
    expect((await d.editeur.client.post(`${url}/operations`).send(donnees)).status).toBe(404);
    const a=await h.post(`${url}/operations`).send(donnees);
    expect(a.status).toBe(201);
    // Nouvel essai du même envoi (accusé perdu côté client) : rejoué, la proposition reste appliquée (revue Codex de #798).
    const rejeu=await h.post(`${url}/operations`).send(donnees);
    expect(rejeu.status).toBe(200);
    expect(rejeu.body).toMatchObject({seq:1,rejoue:true});
    const etat=await request(app).post("/mcp/planche").set("Authorization",`Bearer ${jet.body.jeton}`)
      .send({jsonrpc:"2.0",id:2,method:"tools/call",params:{name:"planche_proposition_etat",arguments:{plancheId:"brouillon",propositionId:id}}});
    expect(etat.body.result.structuredContent.etat).toBe("appliquee");
    const ops=(await d.editeur.client.get(url)).body.operations;
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({seq:1,auteur:"Agent",auteurId:d.hote.id,libelle:"Opération agent témoin"});
    const annule=differencePlanche(appliquerDeltaPlanche(d.base,ops[0].delta),d.base)!;
    expect((await h.post(`${url}/operations`).send({baseSeq:1,delta:annule,annule:1,requestId:"f233-annule",libelle:"Annuler"})).status).toBe(201);
  });

  it("dessin de départ de plus de 256 ko : lu par la limite dédiée de 16 Mo, pas refusé par la limite générale (codex PR #578)", async () => {
    const d = await decor();
    let gros = modeleVide();
    for (let i = 0; JSON.stringify(gros).length < 300_000; i++) gros = rectangle(gros, i * 2);
    const r = await d.hote.client.post(`/projects/${d.projet}/sessions-dessin`).send({ plancheId: "grande", nom: "Grande", modele: json(gros), requestId: "req-gros" });
    expect(r.status).toBe(201);
  });

  it("ouverture idempotente ; membres seuls invités ; un lecteur du projet suit en lecture ; tiers : 404", async () => {
    const d = await decor();
    const url = `/projects/${d.projet}/sessions-dessin`;
    const rejeu = await d.hote.client.post(url).send({ plancheId: "brouillon", nom: "Cuisine", modele: d.base, requestId: "req-1" });
    expect(rejeu.status).toBe(200);
    expect(rejeu.body.session.id).toBe(d.session);
    expect((await d.hote.client.post(`${url}/${d.session}/participants`).send({ userId: d.tiers.id })).status).toBe(422);
    expect((await d.hote.client.post(`${url}/${d.session}/participants`).send({ userId: d.lecteur.id, droit: "dessine" })).status).toBe(422);
    await exportAccordeEnBase(d.projet, d.lecteur.id, false);
    const refus = await d.hote.client.post(`${url}/${d.session}/participants`).send({ userId: d.lecteur.id });
    expect([refus.status, refus.body.error]).toEqual([422, "cible_sans_position"]);
    await exportAccordeEnBase(d.projet, d.lecteur.id, true);
    const l = await d.hote.client.post(`${url}/${d.session}/participants`).send({ userId: d.lecteur.id });
    expect(l.body.participants.find((p: { userId: string }) => p.userId === d.lecteur.id).droit).toBe("lecture");
    const e = await d.hote.client.post(`${url}/${d.session}/participants`).send({ userId: d.editeur.id });
    expect(e.body.participants.find((p: { userId: string }) => p.userId === d.editeur.id).droit).toBe("dessine");
    // Un participant ne gère pas la session ; un tiers ne la voit pas.
    expect((await d.editeur.client.post(`${url}/${d.session}/participants`).send({ userId: d.lecteur.id })).status).toBe(403);
    expect((await d.tiers.client.get(`${url}/${d.session}`)).status).toBe(404);
    const g = await d.editeur.client.get(`${url}/${d.session}`);
    expect(g.status).toBe(200);
    expect(g.body).toMatchObject({ droit: "dessine", operations: [] });
    expect(Object.keys(g.body.modeleBase.racine.faces)).toHaveLength(1);
    expect((await d.editeur.client.get(url)).body.sessions.map((s: { id: string }) => s.id)).toEqual([d.session]);
  });

  it("opérations dans l'ordre d'arrivée : la seconde, tracée sur la même base, est reportée ; conflit refusé ; lecture seule refusée", async () => {
    const d = await decor();
    const url = `/projects/${d.projet}/sessions-dessin/${d.session}`;
    await d.hote.client.post(`${url}/participants`).send({ userId: d.editeur.id });
    await d.hote.client.post(`${url}/participants`).send({ userId: d.lecteur.id });
    const a = differencePlanche(d.base, rectangle(d.base, 2))!;
    const b = differencePlanche(d.base, rectangle(d.base, 5))!;
    const r1 = await d.hote.client.post(`${url}/operations`).send({ baseSeq: 0, delta: a, libelle: "Rectangle", requestId: "op-1" });
    expect(r1.status).toBe(201);
    expect(r1.body.seq).toBe(1);
    const r2 = await d.editeur.client.post(`${url}/operations`).send({ baseSeq: 0, delta: b, libelle: "Rectangle", requestId: "op-1" });
    expect(r2.status).toBe(201);
    expect(r2.body.seq).toBe(2);
    expect(r2.body.delta).not.toEqual(b);
    // Rejeu de la même requête : même réponse, rien de plus.
    expect((await d.editeur.client.post(`${url}/operations`).send({ baseSeq: 0, delta: b, libelle: "Rectangle", requestId: "op-1" })).body).toMatchObject({ seq: 2, rejoue: true });
    const g = await d.lecteur.client.get(url);
    let m = g.body.modeleBase as Modele;
    for (const o of g.body.operations) m = appliquerDeltaPlanche(m, o.delta);
    expect(Object.keys(m.racine.faces)).toHaveLength(3);
    expect(g.body.operations.map((o: { auteurId: string }) => o.auteurId)).toEqual([d.hote.id, d.editeur.id]);
    // La même face poussée des deux côtés depuis la même base : la seconde est refusée, rien n'est écrit.
    const face = Object.keys(m.racine.faces)[0]!;
    const p1 = differencePlanche(m, pousserTirer(m, face, 1).modele)!;
    const p2 = differencePlanche(m, pousserTirer(m, face, 2).modele)!;
    expect((await d.hote.client.post(`${url}/operations`).send({ baseSeq: 2, delta: p1, libelle: "Pousser", requestId: "op-2" })).status).toBe(201);
    const k = await d.editeur.client.post(`${url}/operations`).send({ baseSeq: 2, delta: p2, libelle: "Pousser", requestId: "op-2" });
    expect(k.status).toBe(409);
    expect(k.body).toMatchObject({ error: "conflit", seq: 3 });
    expect(k.body.entrees.length).toBeGreaterThan(0);
    // Un lecteur du projet ne dessine pas.
    expect((await d.lecteur.client.post(`${url}/operations`).send({ baseSeq: 3, delta: a, libelle: "x", requestId: "op-9" })).status).toBe(403);
    // Le droit retiré à l'éditeur : ses opérations sont refusées.
    expect((await d.hote.client.patch(`${url}/participants/${d.editeur.id}`).send({ droit: "lecture" })).status).toBe(200);
    expect((await d.editeur.client.post(`${url}/operations`).send({ baseSeq: 3, delta: a, libelle: "x", requestId: "op-3" })).status).toBe(403);
  });

  it("chacun n'annule que ses opérations ; une annulation ne se rejoue pas ; rétablir puis annuler de nouveau ; clôture par l'hôte", async () => {
    const d = await decor();
    const url = `/projects/${d.projet}/sessions-dessin/${d.session}`;
    await d.hote.client.post(`${url}/participants`).send({ userId: d.editeur.id });
    const apres = rectangle(d.base, 3);
    const a = differencePlanche(d.base, apres)!;
    expect((await d.editeur.client.post(`${url}/operations`).send({ baseSeq: 0, delta: a, libelle: "Rectangle", requestId: "op-1" })).status).toBe(201);
    const inverse = differencePlanche(apres, d.base)!;
    expect((await d.hote.client.post(`${url}/operations`).send({ baseSeq: 1, delta: inverse, libelle: "Annuler", requestId: "u-1", annule: 1 })).status).toBe(403);
    expect((await d.editeur.client.post(`${url}/operations`).send({ baseSeq: 1, delta: inverse, libelle: "Annuler", requestId: "u-1", annule: 1 })).status).toBe(201);
    expect((await d.editeur.client.post(`${url}/operations`).send({ baseSeq: 2, delta: inverse, libelle: "Annuler", requestId: "u-2", annule: 1 })).status).toBe(409);
    // Rétablir = annuler son annulation ; l'opération rétablie peut de nouveau être annulée.
    expect((await d.editeur.client.post(`${url}/operations`).send({ baseSeq: 2, delta: a, libelle: "Rétablir", requestId: "r-1", annule: 2 })).status).toBe(201);
    expect((await d.editeur.client.post(`${url}/operations`).send({ baseSeq: 3, delta: inverse, libelle: "Annuler", requestId: "u-3", annule: 1 })).status).toBe(201);
    expect((await d.editeur.client.post(`${url}/clore`).send({})).status).toBe(403);
    const c = await d.hote.client.post(`${url}/clore`).send({});
    expect(c.body.session.statut).toBe("close");
    expect((await d.editeur.client.post(`${url}/operations`).send({ baseSeq: 4, delta: a, libelle: "x", requestId: "op-5" })).status).toBe(403);
    expect((await d.editeur.client.get(`/projects/${d.projet}/sessions-dessin`)).body.sessions).toEqual([]);
  });
  it("F19, lot 4 : réserver un objet ; l'opération d'un autre qui le touche est refusée ; l'auteur change librement ; libérer, retirer (hôte), départ", async () => {
    const d = await decor();
    const url = `/projects/${d.projet}/sessions-dessin/${d.session}`;
    await d.hote.client.post(`${url}/participants`).send({ userId: d.editeur.id });
    await d.hote.client.post(`${url}/participants`).send({ userId: d.lecteur.id });
    // Un groupe enregistré, puis réservé par l'éditeur.
    const groupe = grouper(d.base, [...Object.keys(d.base.racine.faces), ...Object.keys(d.base.racine.aretes)], { nom: "Abri", genre: "groupe" }).modele;
    expect((await d.hote.client.post(`${url}/operations`).send({ baseSeq: 0, delta: differencePlanche(d.base, groupe), libelle: "Grouper", requestId: "g-1" })).status).toBe(201);
    const occ = Object.keys(groupe.racine.occurrences)[0]!;
    expect((await d.editeur.client.post(`${url}/reservations`).send({ genre: "objet", cible: "o999" })).status).toBe(404);
    expect((await d.lecteur.client.post(`${url}/reservations`).send({ genre: "objet", cible: occ })).status).toBe(403);
    const r = await d.editeur.client.post(`${url}/reservations`).send({ genre: "objet", cible: occ });
    expect(r.status).toBe(201);
    expect(r.body.reservations).toMatchObject([{ genre: "objet", cible: occ, auteurId: d.editeur.id }]);
    expect((await d.editeur.client.post(`${url}/reservations`).send({ genre: "objet", cible: occ })).status).toBe(200);
    const deja = await d.hote.client.post(`${url}/reservations`).send({ genre: "objet", cible: occ });
    expect(deja.status).toBe(409);
    expect(deja.body).toMatchObject({ error: "deja_reservee", reservation: { auteurId: d.editeur.id } });
    expect((await d.lecteur.client.get(url)).body.reservations).toHaveLength(1);
    // L'hôte ne le déplace pas ; l'éditeur, si.
    const bouge = differencePlanche(groupe, deplacer(groupe, [occ], v3(0, 1, 0)).modele)!;
    const k = await d.hote.client.post(`${url}/operations`).send({ baseSeq: 1, delta: bouge, libelle: "Déplacer", requestId: "d-1" });
    expect(k.status).toBe(409);
    expect(k.body).toMatchObject({ error: "reservee", reservation: { cible: occ, auteurId: d.editeur.id } });
    expect((await d.editeur.client.post(`${url}/operations`).send({ baseSeq: 1, delta: bouge, libelle: "Déplacer", requestId: "d-1" })).status).toBe(201);
    // Libérer : son auteur, ou l'hôte (retirer) ; pas un autre participant.
    expect((await d.lecteur.client.delete(`${url}/reservations/objet/${occ}`)).status).toBe(403);
    expect((await d.hote.client.delete(`${url}/reservations/objet/${occ}`)).status).toBe(200);
    expect((await d.hote.client.get(url)).body.reservations).toEqual([]);
    // Le départ de son auteur la fait tomber.
    expect((await d.editeur.client.post(`${url}/reservations`).send({ genre: "objet", cible: occ })).status).toBe(201);
    expect((await d.editeur.client.delete(`${url}/participants/${d.editeur.id}`)).status).toBe(204);
    expect((await d.hote.client.get(url)).body.reservations).toEqual([]);
  });
});
