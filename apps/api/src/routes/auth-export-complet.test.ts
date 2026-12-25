/**
 * Export personnel complet — intégration contre PostgreSQL : tout ce qui est au compte sort, à l'identique pour les
 * fichiers ; rien d'un autre compte ; ni mot de passe, ni jeton, ni lien d'accès.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { deplierZip, lireZip } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { LIMITES_DISQUE, preparerExport } from "../lib/donnees-compte/preparation.js";
import { sha256Hex } from "../lib/security/tokens.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { partagerEnBase, retirerPartageEnBase } from "../test-helpers/partage.js";

// La CI desserre cette limite pour toutes les suites ; ici, c'est la vraie qui est essayée.
vi.hoisted(() => { process.env["AUTH_IDENTIFIER_RATE_LIMIT"] = "10"; });

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

const CONTOUR = JSON.stringify({ type: "Polygon", coordinates: [[[-7.61, 33.5], [-7.6, 33.5], [-7.6, 33.51], [-7.61, 33.5]]] });

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return { client, id: r.body.id as string, email };
}
type Compte = Awaited<ReturnType<typeof compte>>;

/** Une ligne dans chaque module, marquée du nom du compte ; rend les octets et les jetons semés. */
async function semer(c: Compte, marque: string) {
  const projet = await c.client.post("/projects").send({ code: marque, name: `Projet ${marque}` });
  expect(projet.status).toBe(201);
  const zone = await c.client.post("/geodata/api/zones").send({ nature: "zone", nom: `Zone ${marque}`, geometrie: JSON.parse(CONTOUR) });
  expect(zone.status).toBe(201);
  const site = `site${randomUUID()}`;
  await pool.query("INSERT INTO sites_projet (id, proprietaire_id, nom, lieu, zone, zone_provenance) VALUES ($1, $2, $3, '', ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), 'dessin')", [site, c.id, `Site ${marque}`, CONTOUR]);
  // Plus gros qu'un lot de lecture et incompressible : le fichier doit ressortir octet pour octet.
  const fichier = randomBytes(200_000);
  await pool.query("INSERT INTO sites_fichiers (id, site_id, nom, type, taille, contenu) VALUES ($1, $2, $3, 'application/pdf', $4, $5)", [randomUUID(), site, `../plan ${marque}.pdf`, fichier.length, fichier]);
  await pool.query("INSERT INTO sandbox_planches (proprietaire_id, id, nom, modele, version, taille, incarnation) VALUES ($1, 'p1', $2, '{}', 1, 2, gen_random_uuid())", [c.id, `Planche ${marque}`]);
  const jeton = randomBytes(24).toString("base64url");
  await pool.query("INSERT INTO sandbox_consultations (jeton, proprietaire_id, nom, modele, mesure) VALUES ($1, $2, $3, '{}', false)", [jeton, c.id, `Lien ${marque}`]);
  const abime = randomUUID();
  await pool.query("INSERT INTO sandbox_references_fichiers (id, proprietaire_id, nom, format, taille, empreinte, contenu) VALUES ($1, $2, $3, 'kml', 3, $4, 'abc')", [abime, c.id, `Référence ${marque}`, "0".repeat(64)]);
  return { projet: projet.body.id as string, fichier, jeton };
}

const MOT = { password: "correct-horse-battery" };
const demander = (c: Compte) => c.client.post("/auth/me/export/complet").send(MOT);
const prendre = (c: Compte, billet: string) => c.client.get("/auth/me/export/complet").query({ billet });

async function exporter(c: Compte): Promise<Map<string, Buffer>> {
  const demande = await demander(c);
  expect(demande.status).toBe(200);
  expect(demande.headers["cache-control"]).toBe("private, no-store");
  const r = await prendre(c, demande.body.billet as string).buffer(true).parse((res, done) => {
    const morceaux: Buffer[] = [];
    res.on("data", (b: Buffer) => morceaux.push(b));
    res.on("end", () => done(null, Buffer.concat(morceaux)));
  });
  expect(r.status).toBe(200);
  expect(r.headers["content-type"]).toBe("application/zip");
  expect(r.headers["content-disposition"]).toMatch(/^attachment; filename="fadi-mes-donnees-\d{4}-\d{2}-\d{2}\.zip"$/);
  expect(r.headers["cache-control"]).toBe("private, no-store");
  const deplie = await deplierZip(new Uint8Array(r.body as Buffer));
  expect(deplie).toBeTruthy();
  return new Map(lireZip(deplie!)!.map((e) => [e.nom, Buffer.from(e.donnees)]));
}
const json = (m: Map<string, Buffer>, chemin: string) => JSON.parse(m.get(`donnees/${chemin}.json`)!.toString("utf8")) as Record<string, unknown>[];

describe("/auth/me/export/complet", () => {
  it("rend toutes les données du compte, ses fichiers et ses projets, et rien d'un autre compte", async () => {
    const a = await compte("export-a@example.com");
    const b = await compte("export-b@example.com");
    const deA = await semer(a, "TEMOINA");
    const deB = await semer(b, "TEMOINB");
    // A a commenté le projet de B : son commentaire sort, pas le projet.
    await pool.query("INSERT INTO project_comments (id, project_id, author_id, author_email, body) VALUES ($1, $2, $3, $4, 'Avis TEMOINA')", [randomUUID(), deB.projet, a.id, a.email]);
    await pool.query("INSERT INTO project_comments (id, project_id, author_id, author_email, body) VALUES ($1, $2, $3, $4, 'Réponse TEMOINB')", [randomUUID(), deB.projet, b.id, b.email]);

    const lu = await exporter(a);
    expect(json(lu, "compte/profil")[0]).toMatchObject({ id: a.id, email: a.email });
    expect(json(lu, "projets/liste").map((p) => p["code"])).toEqual(["TEMOINA"]);
    expect(json(lu, "contributions/commentaires").map((x) => x["body"])).toEqual(["Avis TEMOINA"]);
    expect(json(lu, "geodata/zones")[0]).toMatchObject({ nom: "Zone TEMOINA", geom: { type: "Polygon" } });
    expect(json(lu, "sites/sites")[0]).toMatchObject({ nom: "Site TEMOINA", zone: { type: "Polygon" } });
    expect(json(lu, "planches/planches")[0]).toMatchObject({ nom: "Planche TEMOINA" });
    expect(json(lu, "planches/consultations")[0]).toMatchObject({ nom: "Lien TEMOINA" });

    const [ligne] = json(lu, "sites/fichiers");
    const chemin = ligne!["fichier"] as string;
    expect(chemin).toMatch(/^fichiers\/sites\/fichiers\/0001-/);
    expect(chemin).not.toContain("/../");
    expect(lu.get(chemin)!.equals(deA.fichier)).toBe(true);

    // Un fichier abîmé ne fait pas échouer l'export : il est signalé, jamais remis comme bon.
    expect(json(lu, "planches/references")[0]).toMatchObject({ nom: "Référence TEMOINA", fichier: null });
    expect(lu.get("LISEZMOI.txt")!.toString("utf8")).toContain("ATTENTION, 1 fichier(s)");

    const projets = [...lu.keys()].filter((n) => n.startsWith("projets/"));
    expect(projets).toHaveLength(1);
    expect(JSON.parse(lu.get(projets[0]!)!.toString("utf8")).project.name).toBe("Projet TEMOINA");

    const { rows: [secrets] } = await pool.query<{ mot: string; session: string }>("SELECT u.password_hash AS mot, s.token_hash AS session FROM users u JOIN sessions s ON s.user_id = u.id WHERE u.id = $1", [a.id]);
    for (const [nom, contenu] of lu) {
      const texte = contenu.toString("utf8");
      for (const interdit of ["TEMOINB", b.id, b.email, deA.jeton, sha256Hex(deA.jeton), secrets!.mot, secrets!.session]) expect(texte.includes(interdit), `${nom} contient ${interdit.slice(0, 8)}`).toBe(false);
    }
    const { rows: journal } = await pool.query("SELECT metadata FROM admin.audit_log WHERE action = 'account.export' AND actor_id = $1", [a.id]);
    expect(journal).toEqual([{ metadata: { format: "complet" } }]);
  });

  it("ne joint pas le contenu d'un projet que le compte n'a plus le droit d'exporter, mais garde ses textes", async () => {
    const a = await compte("export-d@example.com");
    const b = await compte("export-e@example.com");
    const projet = (await b.client.post("/projects").send({ code: "DEB", name: "Projet de B" })).body.id as string;
    const sien = (await a.client.post("/projects").send({ code: "DEA", name: "Projet de A" })).body.id as string;
    for (const [p, nom] of [[projet, "dessin-de-b.svg"], [sien, "dessin-de-a.svg"]] as const) {
      await pool.query("INSERT INTO drawing_exports (id, project_id, kind, file_name, mime, content, size, view, model_revision, native_hash, created_by) VALUES ($1, $2, 'plan', $3, 'image/svg+xml', convert_to($3, 'UTF8'), 15, '{}', 1, 'h', $4)", [randomUUID(), p, nom, a.id]);
      await pool.query("INSERT INTO project_comments (id, project_id, author_id, author_email, body) VALUES ($1, $2, $3, $4, $5)", [randomUUID(), p, a.id, a.email, `Avis sur ${nom}`]);
    }
    const lu = await exporter(a);
    expect(json(lu, "projets/dessins-produits").map((d) => d["nom"])).toEqual(["dessin-de-a.svg"]);
    expect([...lu.values()].some((c) => c.toString("utf8") === "dessin-de-b.svg")).toBe(false);
    expect(json(lu, "contributions/commentaires")).toHaveLength(2);
    expect(lu.get("LISEZMOI.txt")!.toString("utf8")).toMatch(/le droit d'exporter le contenu de ces projets\r\n  Dessins produits par le compte \(1\)/);
  });

  it("demande le mot de passe ; un billet ne sert qu'une fois, dans la session qui l'a reçu", async () => {
    expect((await request(app).get("/auth/me/export/complet")).status).toBe(401);
    expect((await request(app).post("/auth/me/export/complet").send(MOT)).status).toBe(401);
    const a = await compte("export-c@example.com");
    expect((await a.client.get("/auth/me/export/complet")).status).toBe(410);
    expect((await a.client.post("/auth/me/export/complet").send({})).status).toBe(400);

    const billet = (await demander(a)).body.billet as string;
    const autre = request.agent(app);
    expect((await autre.post("/auth/login").send({ email: a.email, ...MOT })).status).toBe(200);
    expect((await autre.get("/auth/me/export/complet").query({ billet })).status).toBe(410);
    expect((await prendre(a, `${billet}x`)).status).toBe(410);
    expect((await a.client.head("/auth/me/export/complet").query({ billet })).status).toBe(410);
    expect((await prendre(a, billet)).status).toBe(200);
    expect((await prendre(a, billet)).status).toBe(410);
  });

  it("ne prépare qu'un export à la fois par compte, et dit l'attente", async () => {
    const a = await compte("export-f@example.com");
    const reponses = await Promise.all([demander(a), demander(a)]);
    expect(reponses.map((r) => r.status).sort()).toEqual([200, 429]);
    const refus = reponses.find((r) => r.status === 429)!;
    expect([refus.headers["retry-after"], refus.body.error]).toEqual(["60", "export_busy"]);
    // Une archive prête que personne n'a prise est remplacée : son billet ne vaut plus rien.
    const ancien = reponses.find((r) => r.status === 200)!.body.billet as string;
    const nouveau = (await demander(a)).body.billet as string;
    expect((await prendre(a, ancien)).status).toBe(410);
    expect((await prendre(a, nouveau)).status).toBe(200);
  });

  it("des archives prêtes ne retiennent personne, et la limite des essais joue toujours", async () => {
    const [a, b, c] = [await compte("export-h@example.com"), await compte("export-i@example.com"), await compte("export-j@example.com")];
    const billets: [Compte, string][] = [];
    for (const x of [a, b, c]) billets.push([x, (await demander(x)).body.billet as string]);
    for (const [x, billet] of billets) expect((await prendre(x, billet)).status).toBe(200);
    // Chaque archive rendue compte pour un essai.
    const statuts = [];
    for (let i = 0; i < 10; i++) statuts.push((await a.client.post("/auth/me/export/complet").send(MOT)).body.error ?? "billet");
    expect(statuts.at(0)).toBe("billet");
    expect(statuts.at(-1)).toBe("too_many_attempts");
  });

  it("une archive trop grosse est refusée pendant la lecture d'un extrait, sans gêner un autre export", async () => {
    const [a, b] = [await compte("export-gros@example.com"), await compte("export-voisin@example.com")];
    await semer(b, "VOISIN");
    // Lignes peu compressibles, lues par lots : la borne est franchie entre deux lots.
    const { rows: [espace] } = await pool.query("INSERT INTO geodata_espaces (id, type, proprietaire_id) VALUES ($1, 'personnel', $2) ON CONFLICT DO NOTHING RETURNING id", [randomUUID(), a.id]);
    await pool.query(`INSERT INTO geodata_zones (id, espace_id, auteur_id, nature, nom, provenance, geom)
      SELECT gen_random_uuid()::text, $1, $2, 'zone', md5(g::text) || md5((g + 1)::text), 'dessin', ST_SetSRID(ST_GeomFromGeoJSON($3), 4326) FROM generate_series(1, 20000) g`, [espace.id, a.id, CONTOUR]);
    const petit = { ...LIMITES_DISQUE, libre: 0, bloc: 1000, archive: 300_000 };
    const [gros, voisin] = await Promise.all([
      preparerExport(a.id, "s", "1.1.1.1", new Date(), () => false, 0, petit),
      preparerExport(b.id, "s", "2.2.2.2", new Date(), () => false, 0, { ...LIMITES_DISQUE, libre: 0 }),
    ]);
    expect(gros).toEqual({ refus: "taille" });
    expect("billet" in voisin).toBe(true);
    // Le même compte passe avec la vraie borne.
    expect("billet" in await preparerExport(a.id, "s", "1.1.1.1", new Date(), () => false, 0, { ...LIMITES_DISQUE, libre: 0 })).toBe(true);
  });

  it("à l'écran qui le demande, dit l'attente derrière un export de la même connexion, puis donne le billet ou le refus", async () => {
    const a = await compte("export-n@example.com");
    const suivre = async () => {
      const r = await demander(a).set("Accept", "application/x-ndjson, application/json").buffer(true).parse((res, fin) => { let t = ""; res.on("data", (b: Buffer) => { t += b.toString(); }); res.on("end", () => fin(null, t)); });
      return { r, lignes: (r.body as string).trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>) };
    };
    let fini = false;
    const devant = preparerExport("essai-devant", "s", "127.0.0.1", new Date(), () => fini, undefined, { ...LIMITES_DISQUE, total: 0 });
    const attente = suivre();
    setTimeout(() => { fini = true; }, 500);
    const { r, lignes } = await attente;
    expect("refus" in await devant).toBe(true);
    expect([r.status, r.headers["content-type"], r.headers["cache-control"]]).toEqual([200, "application/x-ndjson; charset=utf-8", "private, no-store, no-transform"]);
    expect(lignes.slice(0, -1)).toEqual([{ suivi: "connexion" }, { suivi: "preparation" }]);
    expect((await prendre(a, lignes.at(-1)!["billet"] as string)).status).toBe(200);
    // Un mot de passe refusé garde son statut : rien n'est commencé.
    expect((await a.client.post("/auth/me/export/complet").set("Accept", "application/x-ndjson").send({ password: "mauvais-mot" })).status).toBe(403);
  });

  it("un serveur plein n'use pas les essais de mot de passe", async () => {
    const a = await compte("export-m@example.com");
    let fini = false;
    const occuper = (n: string, adresse: string) => preparerExport(`essai-${n}`, "s", adresse, new Date(), () => fini, undefined, { ...LIMITES_DISQUE, total: 0 });
    // Deux préparations qui attendent du disque, puis deux demandes en file depuis l'adresse de l'essai.
    const autres = [occuper("1", "x"), occuper("2", "y"), occuper("3", "127.0.0.1"), occuper("4", "127.0.0.1")];
    for (let i = 0; i < 12; i++) expect((await demander(a)).body.error).toBe("export_busy");
    fini = true;
    expect((await Promise.all(autres)).every((r) => "refus" in r)).toBe(true);
    expect((await demander(a)).body.billet).toBeTruthy();
  });

  it("un lecteur sans droit d'export, ou dont l'accès est retiré ou échu, ne reçoit pas le contenu du projet", async () => {
    const [a, b] = [await compte("export-k@example.com"), await compte("export-l@example.com")];
    const cas = [["ouvert", true], ["ferme", false], ["retire", true], ["echu", true]] as const;
    for (const [nom, droit] of cas) {
      const projet = (await b.client.post("/projects").send({ code: nom, name: nom })).body.id as string;
      await partagerEnBase(projet, a.id, "lecteur", { canExport: droit });
      if (nom === "retire") await retirerPartageEnBase(projet, a.id);
      if (nom === "echu") {
        const r = await pool.query("UPDATE project_participations SET access_expires_at = now() - interval '1 hour' WHERE project_id = $1 AND person_id = (SELECT id FROM people WHERE user_id = $2)", [projet, a.id]);
        expect(r.rowCount).toBe(1);
      }
      await pool.query("INSERT INTO drawing_exports (id, project_id, kind, file_name, mime, content, size, view, model_revision, native_hash, created_by) VALUES ($1, $2, 'plan', $3, 'image/svg+xml', 'x', 1, '{}', 1, 'h', $4)", [randomUUID(), projet, nom, a.id]);
    }
    expect(json(await exporter(a), "projets/dessins-produits").map((d) => d["nom"])).toEqual(["ouvert"]);
  });

  it("compte les mots de passe refusés comme la connexion, jusqu'au verrouillage", async () => {
    const a = await compte("export-g@example.com");
    for (let i = 0; i < 5; i++) expect((await a.client.post("/auth/me/export/complet").send({ password: "mauvais-mot" })).status).toBe(403);
    const { rows } = await pool.query("SELECT failed_login_count AS n, locked_until > now() AS verrou FROM users WHERE id = $1", [a.id]);
    expect(rows).toEqual([{ n: 5, verrou: true }]);
    const refus = await demander(a);
    expect([refus.status, refus.body.error]).toEqual([429, "too_many_attempts"]);
    expect((await request(app).post("/auth/login").send({ email: a.email, ...MOT })).status).toBe(401);
  });
});
