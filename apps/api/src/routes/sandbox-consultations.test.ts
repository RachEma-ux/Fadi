/**
 * Liens de consultation de la Planche (cas 4, étape 7d : D11-F18-018) — intégration contre PostgreSQL : création d'une
 * copie figée (dessin relu, champ fautif nommé), lecture publique sans compte, révocation, échéance, isolation.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createHash } from "node:crypto";
import { ajouterReference, referencesDe, pieceVisaC5, consignerRetourC5, retoursC5, ajouterDepuisBibliotheque, ajouterRectangle, ajouterSegments, modeleVide, v3, type Modele } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { LIENS_ACTIFS_MAX } from "./sandbox-consultations.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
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
const dessin = () => JSON.parse(JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele));

describe("Liens de consultation — /sandbox/consultations et /consultation/api", () => {
  it("101 retire les avis du dépôt et des anciens liens publics, sans modifier la Planche privée", async () => {
    const a=await compte("consult-visa@example.com");
    const r=ajouterReference(dessin(),{nom:"Essai",format:"ifc",echelle:1,triangles:1,date:"2026-12-20",
      fichier:{id:"sbxref_123e4567-e89b-12d3-a456-426614174000",empreinte:"a".repeat(64),taille:1234}});
    if(!r.ok)throw Error(r.erreur);
    const piece=pieceVisaC5(r.modele,referencesDe(r.modele)[0]!,[0,0,0,1,0,0,0,1,0],0,"Essai")!;
    const m=consignerRetourC5(dessin(),{piece:{...piece,sha256:"b".repeat(64)},indice:"A",auteur:"PRIVE_101",source:"Essai",date:"2026-12-20",avis:"À revoir"})!;
    expect(retoursC5(m)).toHaveLength(1);
    const plan="/sandbox/planches/p1";
    const sauve=await a.put(plan).send({nom:"Plan",modele:m,versionBase:0,operations:[]});
    expect(sauve.status).toBeGreaterThanOrEqual(200);
    expect(sauve.status).toBeLessThan(300);
    const c=await a.post("/sandbox/consultations").send({nom:"Test",modele:m,mesure:true,echeance:null}).expect(201);
    const jeton=c.body.lien.jeton;
    const publicSansAvis=async()=>{
      const p=await request(app).get(`/consultation/api/${jeton}`).expect(200);
      expect(JSON.stringify(p.body)).not.toContain("PRIVE_101");
      expect(retoursC5(p.body.modele)).toEqual([]);
    };
    const depot=await pool.query("SELECT modele FROM sandbox_consultations WHERE jeton=$1",[jeton]);
    expect(JSON.stringify(depot.rows)).not.toContain("PRIVE_101");
    await publicSansAvis();
    await pool.query("UPDATE sandbox_consultations SET modele=$1 WHERE jeton=$2",[JSON.stringify(m),jeton]);
    await publicSansAvis();
    expect(retoursC5((await a.get(plan).expect(200)).body.modele)).toEqual(retoursC5(m));
  });

  it("crée une copie figée, la lit sans compte, la révoque", async () => {
    const a = await compte("consult-a@example.com");
    const m = dessin();
    const c = await a.post("/sandbox/consultations").send({ nom: " Maison Rivaz ", modele: m, echeance: null, mesure: true });
    expect(c.status).toBe(201);
    const jeton = c.body.lien.jeton as string;
    expect(jeton).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(c.body.lien).toMatchObject({ nom: "Maison Rivaz", echeance: null, mesure: true, revoqueLe: null });
    expect((await a.get("/sandbox/consultations")).body.liens.map((l: { jeton: string }) => l.jeton)).toEqual([jeton]);
    // Sans compte : le dessin figé, lecture seule.
    const p = await request(app).get(`/consultation/api/${jeton}`);
    expect(p.status).toBe(200);
    expect(p.headers["cache-control"]).toContain("no-store");
    expect(p.body).toMatchObject({ nom: "Maison Rivaz", mesure: true, copieJusqua: null });
    const entree = { nom: "Copie", modele: m, mesure: false };
    for (const dureeHeures of [0, -1, "1", 1e100, 721]) {
      expect((await a.post("/sandbox/consultations").send({ ...entree, dureeHeures })).body.champs).toEqual(["dureeHeures"]);
    }
    const copie = await a.post("/sandbox/consultations").send({ ...entree, dureeHeures: 0.5 });
    const hors = (await request(app).get("/consultation/api/" + copie.body.lien.jeton)).body;
    expect(Date.parse(hors.copieJusqua) - Date.parse(hors.creeLe)).toBe(1800000);
    const fin = await a.post("/sandbox/consultations").send({ ...entree, dureeHeures: 720, echeance: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10) });
    const plafonnee = (await request(app).get("/consultation/api/" + fin.body.lien.jeton)).body;
    // L'échéance du lien passe avant la durée : la copie finit à minuit, heure de Zurich, quelques jours plus tard.
    expect(new Date(plafonnee.copieJusqua).toLocaleTimeString("fr-CH", { timeZone: "Europe/Zurich" })).toBe("00:00:00");
    expect(Date.parse(plafonnee.copieJusqua) - Date.parse(plafonnee.creeLe)).toBeLessThan(5 * 86_400_000);
    const longue = await a.post("/sandbox/consultations").send({ ...entree, dureeHeures: 720 });
    const trente = (await request(app).get("/consultation/api/" + longue.body.lien.jeton)).body;
    expect(Date.parse(trente.copieJusqua) - Date.parse(trente.creeLe)).toBe(30 * 86_400_000);
    expect(Object.keys(p.body.modele.racine.faces)).toHaveLength(1);
    // Révoqué : indisponible, sans dire pourquoi.
    const r = await a.post(`/sandbox/consultations/${jeton}/revoquer`).send({});
    expect(r.status).toBe(200);
    expect(r.body.lien.revoqueLe).not.toBeNull();
    const q = await request(app).get(`/consultation/api/${jeton}`);
    expect(q.status).toBe(404);
    expect(q.body.error).toBe("indisponible");
  });

  it("échéance passée : indisponible ; échéance future : lisible ; champ fautif nommé", async () => {
    const a = await compte("consult-b@example.com");
    expect((await a.post("/sandbox/consultations").send({ nom: "", modele: dessin(), mesure: true })).body.champs).toEqual(["nom"]);
    expect((await a.post("/sandbox/consultations").send({ nom: "A", modele: dessin(), mesure: true, echeance: "2026-02-31" })).body.champs).toEqual(["echeance"]);
    expect((await a.post("/sandbox/consultations").send({ nom: "A", modele: { racine: 3 }, mesure: true })).body.champs).toEqual(["modele"]);
    expect((await a.post("/sandbox/consultations").send({ nom: "A", modele: dessin(), mesure: "oui" })).body.champs).toEqual(["mesure"]);
    const passe = await a.post("/sandbox/consultations").send({ nom: "A", modele: dessin(), mesure: false, echeance: "2020-01-01" });
    expect((await request(app).get(`/consultation/api/${passe.body.lien.jeton}`)).status).toBe(404);
    const futur = await a.post("/sandbox/consultations").send({ nom: "A", modele: dessin(), mesure: false, echeance: "2099-12-31" });
    const lu = await request(app).get(`/consultation/api/${futur.body.lien.jeton}`);
    expect(lu.status).toBe(200);
    expect(lu.body.mesure).toBe(false);
    expect((await request(app).get("/consultation/api/inconnu")).status).toBe(404);
  });

  it("le lien suit l'état du compte : actif lisible, sinon même réponse qu'un lien inconnu", async () => {
    const a = await compte("consult-etat@example.com");
    const id = (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", ["consult-etat@example.com"])).rows[0]!.id;
    const jeton = (await a.post("/sandbox/consultations").send({ nom: "Maison", modele: dessin(), mesure: true })).body.lien.jeton as string;
    const lire = async (j: string) => { const r = await request(app).get(`/consultation/api/${j}`); return { statut: r.status, corps: r.body as unknown, robots: r.headers["x-robots-tag"] }; };
    const inconnu = await lire("x".repeat(32));
    expect(inconnu.statut).toBe(404);
    expect((await lire(jeton)).statut).toBe(200);
    const demande = await a.delete("/auth/me").send({ password: "correct-horse-battery", confirm: "SUPPRIMER" });
    expect(demande.status).toBe(202);
    expect(await lire(jeton)).toEqual(inconnu);
    const annulation = decodeURIComponent((demande.body.mail.link as string).split("#jeton=")[1]!);
    expect((await request(app).post("/auth/cancel-deletion").send({ token: annulation })).status).toBe(200);
    expect((await lire(jeton)).statut).toBe(200);
    for (const etat of ["suspended", "closed"]) {
      await pool.query("UPDATE users SET status = $1 WHERE id = $2", [etat, id]);
      expect(await lire(jeton), etat).toEqual(inconnu);
    }
  });

  it("compte exigé pour créer ; un autre compte ne voit ni ne révoque", async () => {
    expect((await request(app).get("/sandbox/consultations")).status).toBe(401);
    const a = await compte("consult-c@example.com");
    const b = await compte("consult-d@example.com");
    const c = await a.post("/sandbox/consultations").send({ nom: "A", modele: dessin(), mesure: true });
    expect((await b.get("/sandbox/consultations")).body.liens).toEqual([]);
    expect((await b.post(`/sandbox/consultations/${c.body.lien.jeton}/revoquer`).send({})).status).toBe(404);
    expect((await request(app).get(`/consultation/api/${c.body.lien.jeton}`)).status).toBe(200);
  });

  it("accepte un dessin au-delà de la limite générale de 256 ko", async () => {
    const a = await compte("consult-e@example.com");
    // 800 rectangles posés en une seule opération (un rectangle par opération recopie le modèle : plus de 20 s).
    const segments = Array.from({ length: 800 }, (_, i) => [v3(i * 5, 0, 0), v3(i * 5 + 4, 0, 0), v3(i * 5 + 4, 3, 0), v3(i * 5, 3, 0)]).flatMap((p) => p.map((a, k) => [a, p[(k + 1) % 4]!] as const));
    const grand = JSON.parse(JSON.stringify(ajouterSegments(modeleVide(), segments).modele));
    expect(JSON.stringify(grand).length).toBeGreaterThan(256 * 1024);
    const c = await a.post("/sandbox/consultations").send({ nom: "Grand", modele: grand, mesure: true });
    expect(c.status).toBe(201);
  });
  it("tous les liens actifs restent listés (révocables) ; 200 liens actifs au plus → 409 limite", async () => {
    const a = await compte("consult-f@example.com");
    const id = (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", ["consult-f@example.com"])).rows[0]!.id;
    // 199 liens actifs anciens, puis 250 liens révoqués plus récents (ils repousseraient les actifs d'une liste « 200 derniers »).
    await pool.query(
      `INSERT INTO sandbox_consultations (jeton, proprietaire_id, nom, modele, mesure, cree_le)
       SELECT md5('actif' || i), $1, 'Actif ' || i, '{}'::jsonb, true, now() - interval '30 days' + i * interval '1 second' FROM generate_series(1, $2::int) i`,
      [id, LIENS_ACTIFS_MAX - 1],
    );
    await pool.query(
      `INSERT INTO sandbox_consultations (jeton, proprietaire_id, nom, modele, mesure, cree_le, revoque_le)
       SELECT md5('revoque' || i), $1, 'Révoqué ' || i, '{}'::jsonb, true, now() - interval '1 day' + i * interval '1 second', now() FROM generate_series(1, 250) i`,
      [id],
    );
    expect((await a.post("/sandbox/consultations").send({ nom: "Dernier", modele: dessin(), mesure: true })).status).toBe(201);
    const trop = await a.post("/sandbox/consultations").send({ nom: "Trop", modele: dessin(), mesure: true });
    expect(trop.status).toBe(409);
    expect(trop.body.error).toBe("limite");
    const liens = (await a.get("/sandbox/consultations")).body.liens as { jeton: string; revoqueLe: string | null }[];
    expect(liens.filter((l) => l.revoqueLe === null)).toHaveLength(LIENS_ACTIFS_MAX);
    expect(liens.filter((l) => l.revoqueLe !== null)).toHaveLength(200);
    // Révoquer libère une place.
    const plusAncien = liens.filter((l) => l.revoqueLe === null).at(-1)!.jeton;
    expect((await a.post(`/sandbox/consultations/${plusAncien}/revoquer`).send({})).status).toBe(200);
    expect((await a.post("/sandbox/consultations").send({ nom: "Après", modele: dessin(), mesure: true })).status).toBe(201);
  });

  it("(F12, lot 5c) texture servie par le serveur : lisible par le lien sans compte, seulement si le dessin l'emploie", async () => {
    await pool.query("DELETE FROM sandbox_textures_derives");
    await pool.query("DELETE FROM sandbox_textures");
    const png = (largeur: number, hauteur: number, graine: number) => {
      const b = Buffer.alloc(64);
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
      b.writeUInt32BE(13, 8);
      b.write("IHDR", 12, "latin1");
      b.writeUInt32BE(largeur, 16);
      b.writeUInt32BE(hauteur, 20);
      b.writeUInt32BE(graine, 33);
      return b;
    };
    const a = await compte("consult-tex@example.com");
    const deposer = (octets: Buffer) => a.post("/sandbox/textures").set("Content-Type", "application/octet-stream").set("X-Fadi-Nom", "brique.png").send(octets);
    const employee = png(8000, 4000, 1);
    const autre = png(16, 16, 2);
    expect((await deposer(employee)).status).toBe(201);
    expect((await deposer(autre)).status).toBe(201);
    const e = createHash("sha256").update(employee).digest("hex");
    const x = createHash("sha256").update(autre).digest("hex");
    const ajout = ajouterDepuisBibliotheque(dessin() as Modele, {
      id: "brique", version: 1, nom: "Brique", categorie: "Maçonnerie", couleur: "#a0522d", source: "Fiche d'essai 2026",
      texture: { empreinte: e, largeur: 2, hauteur: 1, licence: "CC0", largeurPx: 8000, hauteurPx: 4000, type: "image/png" },
    });
    if (ajout.deja) throw new Error("matière déjà là");
    const c = await a.post("/sandbox/consultations").send({ nom: "Textures", modele: JSON.parse(JSON.stringify(ajout.modele)), echeance: null, mesure: false });
    expect(c.status).toBe(201);
    const jeton = c.body.lien.jeton as string;
    const sansCompte = request(app);
    const etat = await sansCompte.get(`/consultation/api/${jeton}/textures/${e}`);
    expect(etat.status).toBe(200);
    expect(etat.body.texture).toMatchObject({ empreinte: e, pixels: { largeur: 8000, hauteur: 4000 } });
    // Les trois adresses de texture suivent aussi l'état du compte.
    const adresses = ["", "/original", "/derives/1k.webp"].map((f) => `/consultation/api/${jeton}/textures/${e}${f}`);
    await pool.query("UPDATE users SET deletion_requested_at = now() WHERE email = $1", ["consult-tex@example.com"]);
    for (const adresse of adresses) {
      const r = await request(app).get(adresse);
      expect({ statut: r.status, corps: r.body }, adresse).toEqual({ statut: 404, corps: { error: "indisponible", message: "Lien indisponible." } });
    }
    await pool.query("UPDATE users SET deletion_requested_at = NULL WHERE email = $1", ["consult-tex@example.com"]);
    const original = await request(app).get(`/consultation/api/${jeton}/textures/${e}/original`).buffer(true).parse((res, cb) => {
      const morceaux: Buffer[] = [];
      res.on("data", (k: Buffer) => morceaux.push(k));
      res.on("end", () => cb(null, Buffer.concat(morceaux)));
    });
    expect(original.status).toBe(200);
    expect(Buffer.compare(original.body as Buffer, employee)).toBe(0);
    // Dérivé pas encore produit : 404 comme par le compte.
    expect((await request(app).get(`/consultation/api/${jeton}/textures/${e}/derives/1k.webp`)).status).toBe(404);
    // Une image rangée que le dessin n'emploie pas : le jeton ne l'ouvre pas.
    expect((await request(app).get(`/consultation/api/${jeton}/textures/${x}`)).status).toBe(404);
    expect((await request(app).get(`/consultation/api/${jeton}/textures/${x}/original`)).status).toBe(404);
    // Lien révoqué : plus rien.
    expect((await a.post(`/sandbox/consultations/${jeton}/revoquer`).send({})).status).toBe(200);
    expect((await request(app).get(`/consultation/api/${jeton}/textures/${e}/original`)).status).toBe(404);
    await pool.query("DELETE FROM sandbox_textures_derives");
    await pool.query("DELETE FROM sandbox_textures");
  });
});
