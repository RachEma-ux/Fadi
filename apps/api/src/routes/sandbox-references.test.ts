/**
 * Fichiers des références verrouillées (cas 4, lot C4, étape 3) — intégration contre PostgreSQL : le fichier reçu rangé
 * tel quel avec son empreinte, relu à l'identique par son compte seul ; contenu conforme au format annoncé ; même
 * fichier rangé une fois.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { MoteurExact } from "@parcours/geometry-exact";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { contenuConforme, crochetsEssaiLectureStep, stepTermine } from "./sandbox-references.js";
import { LIMITE_CORPS_STEP_OCTETS } from "../lib/sandbox-step.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return client;
}
/** OBJ d'essai au-delà de la limite générale de 256 ko. */
const OBJ = Buffer.from(`# relevé\n${"v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n".repeat(12000)}`);
const IFC = Buffer.from("ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n");
const STL = (() => {
  const b = Buffer.alloc(84 + 50);
  b.writeUInt32LE(1, 80);
  return b;
})();

describe("Fichiers des références — /sandbox/references", () => {
  it("range le fichier tel quel, le relit à l'identique ; même fichier rangé une fois", async () => {
    const a = await compte("references-a@example.com");
    const r = await a.post("/sandbox/references").set("Content-Type", "application/octet-stream").set("X-Fadi-Format", "obj").set("X-Fadi-Nom", encodeURIComponent("relevé.obj")).send(OBJ);
    expect(r.status).toBe(201);
    expect(r.body.fichier).toMatchObject({ nom: "relevé.obj", format: "obj", taille: OBJ.length, empreinte: createHash("sha256").update(OBJ).digest("hex") });
    expect(r.body.fichier.id).toMatch(/^sbxref_[0-9a-f-]{36}$/);
    const lu = await a.get(`/sandbox/references/${r.body.fichier.id}`).buffer(true).parse((res, fin) => { const b: Buffer[] = []; res.on("data", (c: Buffer) => b.push(c)); res.on("end", () => fin(null, Buffer.concat(b))); });
    expect(lu.status).toBe(200);
    expect(lu.headers["cache-control"]).toContain("no-store");
    expect(Buffer.compare(lu.body as Buffer, OBJ)).toBe(0);
    const encore = await a.post("/sandbox/references").set("Content-Type", "application/octet-stream").set("X-Fadi-Format", "obj").set("X-Fadi-Nom", "autre.obj").send(OBJ);
    expect(encore.status).toBe(200);
    expect(encore.body.fichier.id).toBe(r.body.fichier.id);
    expect((await pool.query("SELECT count(*)::int AS n FROM sandbox_references_fichiers")).rows[0].n).toBe(1);
    expect((await a.post("/sandbox/references").set("Content-Type", "application/octet-stream").set("X-Fadi-Format", "ifc").set("X-Fadi-Nom", "a.ifc").send(IFC)).status).toBe(201);
    expect((await a.post("/sandbox/references").set("Content-Type", "application/octet-stream").set("X-Fadi-Format", "stl").set("X-Fadi-Nom", "a.stl").send(STL)).status).toBe(201);
  });

  it("format conforme, nom exigé, compte exigé, fichier d'un autre compte introuvable", async () => {
    expect((await request(app).post("/sandbox/references").set("Content-Type", "application/octet-stream").set("X-Fadi-Format", "obj").set("X-Fadi-Nom", "a.obj").send(OBJ)).status).toBe(401);
    const a = await compte("references-b@example.com");
    const b = await compte("references-c@example.com");
    expect((await a.post("/sandbox/references").set("Content-Type", "application/octet-stream").set("X-Fadi-Format", "ifc").set("X-Fadi-Nom", "a.ifc").send(OBJ)).status).toBe(415);
    expect((await a.post("/sandbox/references").set("Content-Type", "application/octet-stream").set("X-Fadi-Format", "dwg").set("X-Fadi-Nom", "a.dwg").send(OBJ)).status).toBe(415);
    expect((await a.post("/sandbox/references").set("Content-Type", "application/octet-stream").set("X-Fadi-Format", "obj").send(OBJ)).body.champs).toEqual(["nom"]);
    const r = await a.post("/sandbox/references").set("Content-Type", "application/octet-stream").set("X-Fadi-Format", "obj").set("X-Fadi-Nom", "a.obj").send(OBJ);
    expect((await b.get(`/sandbox/references/${r.body.fichier.id}`)).status).toBe(404);
  });

  it("archive le LAZ original au compte, refuse une fausse extension ou un format waveform", async () => {
    const a = await compte("references-laz@example.com");
    const b = await compte("references-laz-temoin@example.com");
    const chemin = "../../../web/e2e/fixtures/nuage-laz/";
    const vrai = readFileSync(new URL(`${chemin}nuage-7.laz`, import.meta.url));
    const las = readFileSync(new URL(`${chemin}nuage-7.las`, import.meta.url));
    const envoyer = (octets: Buffer) => a.post("/sandbox/references").set("Content-Type", "application/octet-stream")
      .set("X-Fadi-Format", "laz").set("X-Fadi-Nom", "releve.laz").send(octets);
    expect((await envoyer(las)).status).toBe(415);
    const waveform = Buffer.from(vrai);
    waveform[104] = 128 + 10;
    expect((await envoyer(waveform)).status).toBe(415);
    const archive = await envoyer(vrai);
    expect(archive.status).toBe(201);
    expect(archive.body.fichier).toMatchObject({ format: "laz", taille: vrai.length, empreinte: createHash("sha256").update(vrai).digest("hex") });
    const url = `/sandbox/references/${archive.body.fichier.id}`;
    const relecture = await a.get(url).buffer(true).parse((res, fin) => {
      const morceaux:Buffer[]=[];
      res.on("data",(c:Buffer)=>morceaux.push(c));
      res.on("end",()=>fin(null,Buffer.concat(morceaux)));
    });
    expect(relecture.status).toBe(200);
    expect(relecture.body).toEqual(vrai);
    expect((await b.get(url)).status).toBe(404);
  });

  it("FBX : archive du fichier exact, refus de la substitution et lecture privée", async () => {
    const oktets=readFileSync(new URL("../../../web/e2e/fixtures/planche-fbx-synthetique.fbx",import.meta.url));
    const a=await compte("reference-fbx-a@example.com"), b=await compte("reference-fbx-b@example.com");
    const sauver=(data:Buffer)=>a.post("/sandbox/references").set("Content-Type","application/octet-stream")
      .set("X-Fadi-Format","fbx").set("X-Fadi-Nom","temoin.fbx").send(data);
    expect((await sauver(IFC)).status).toBe(415);
    const r=await sauver(oktets);
    expect(r.status).toBe(201);
    expect(r.body.fichier).toMatchObject({format:"fbx",empreinte:createHash("sha256").update(oktets).digest("hex")});
    const id=r.body.fichier.id;
    const lu=await a.get(`/sandbox/references/${id}`).buffer(true)
      .parse((res,fin)=>{const o:Buffer[]=[];res.on("data",(q:Buffer)=>o.push(q));res.on("end",()=>fin(null,Buffer.concat(o)));});
    expect(lu.status).toBe(200);expect(lu.body).toEqual(oktets);
    expect((await b.get(`/sandbox/references/${id}`)).status).toBe(404);
  });

  it("STEP : prélecture sans écriture puis archive et relecture privées après confirmation", async () => {
    const a = await compte("reference-step-a@example.com"), b = await compte("reference-step-b@example.com");
    const moteur = await MoteurExact.charger();
    const profil = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 }, { x: 0, y: 2 }];
    const step = Buffer.from(moteur.exporterStepPieces([{ nom: "Bloc", solides: [{ extrusion: { profil, z0: 0, hauteur: 3 } }] }], {
      horodatage: "2026-12-19T00:00:00", nomFichier: "temoin-sandbox.step",
    }));
    const prelecture = "/sandbox/references/lire-step";
    expect((await request(app).post(prelecture).type("application/octet-stream").send(step)).status).toBe(401);
    const ifc = Buffer.from("ISO-10303-21; HEADER; FILE_SCHEMA(('IFC4')); ENDSEC; DATA; ENDSEC; END-ISO-10303-21;");
    expect((await a.post(prelecture).type("application/octet-stream").send(ifc)).status).toBe(415);
    const tronque = step.subarray(0, step.lastIndexOf("END-ISO-10303-21"));
    const refus = await a.post(prelecture).type("application/octet-stream").send(tronque);
    expect(refus.status).toBe(422);
    expect(refus.body).toMatchObject({ error: "step_fichier" });
    const lu = await a.post(prelecture).type("application/octet-stream").send(step);
    expect(lu.status, JSON.stringify(lu.body)).toBe(200);
    expect(lu.headers["cache-control"]).toBe("private, no-store");
    expect(lu.body).toMatchObject({ lecture: { format: "step", axeFichier: "z", uniteFichier: 1 }, uniteSource: { metresParUnite: 0.001 }, chemins: [["Bloc"]] });
    expect((await pool.query("SELECT count(*)::int AS n FROM sandbox_references_fichiers")).rows[0].n).toBe(0);

    const archiver = (octets: Buffer) => a.post("/sandbox/references").type("application/octet-stream")
      .set("X-Fadi-Format", "step").set("X-Fadi-Nom", "temoin.stp").send(octets);
    expect((await archiver(ifc)).status).toBe(415);
    // Archive directe d'un STEP tronqué avant END-ISO : même refus que la prélecture, rien d'écrit (revue Codex C).
    const archiveTronquee = await archiver(tronque);
    expect(archiveTronquee.status).toBe(422);
    expect(archiveTronquee.body).toMatchObject({ error: "step_fichier" });
    expect((await pool.query("SELECT count(*)::int AS n FROM sandbox_references_fichiers")).rows[0].n).toBe(0);
    const archive = await archiver(step);
    expect(archive.status).toBe(201);
    expect(archive.body.fichier).toMatchObject({ format: "step", nom: "temoin.stp", empreinte: createHash("sha256").update(step).digest("hex") });
    const id = archive.body.fichier.id as string;
    const encore = await archiver(step);
    expect(encore.status).toBe(200);
    expect(encore.body.fichier.id).toBe(id);
    const donnees = await a.get(`/sandbox/references/${id}`);
    expect(donnees.status).toBe(200);
    expect(donnees.body).toEqual(step);
    const url = `/sandbox/references/${id}/scene-step`;
    const relu = await a.get(url);
    expect(relu.status).toBe(200);
    expect(relu.body).toEqual(lu.body);
    expect((await b.get(url)).status).toBe(404);
    expect((await b.get(`/sandbox/references/${id}`)).status).toBe(404);

    // Une archive historique pouvait enregistrer un STEP mécanique comme IFC sur la seule signature Part 21.
    const ancien = Buffer.concat([step, Buffer.from("\n")]);
    const empreinte = createHash("sha256").update(ancien).digest("hex");
    const archiveAncienne = await pool.query<{ id: string }>(
      `INSERT INTO sandbox_references_fichiers (id, proprietaire_id, nom, format, taille, empreinte, contenu)
       SELECT 'sbxref_step_ancien', id, 'ancien.ifc', 'ifc', $1, $2, $3 FROM users WHERE email = $4
       RETURNING id`,
      [ancien.length, empreinte, ancien, "reference-step-a@example.com"],
    );
    const identifiantAncien = archiveAncienne.rows[0]!.id;
    expect((await a.get(`/sandbox/references/${identifiantAncien}/scene-step`)).status).toBe(404);
    const conflit = await archiver(ancien);
    expect(conflit.status).toBe(409);
    expect(conflit.body).toEqual({ error: "reference_format_conflict" });
    const ancienRelu = await a.get(`/sandbox/references/${identifiantAncien}`);
    expect(ancienRelu.headers["x-fadi-format"]).toBe("ifc");
    expect(ancienRelu.body).toEqual(ancien);
  });

  it("STEP : une seule lecture par processus, la seconde reçoit 429 step_occupe puis la suivante passe (B8.3b)", async () => {
    const a = await compte("reference-step-occupe@example.com");
    const moteur = await MoteurExact.charger();
    const profil = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 }, { x: 0, y: 2 }];
    const step = Buffer.from(moteur.exporterStepPieces([{ nom: "Bloc", solides: [{ extrusion: { profil, z0: 0, hauteur: 3 } }] }], {
      horodatage: "2026-12-21T00:00:00", nomFichier: "temoin-occupe.step",
    }));
    const lire = () => a.post("/sandbox/references/lire-step").type("application/octet-stream").send(step);
    // La première lecture prend le verrou puis attend dans le crochet de témoin : la seconde part à coup sûr pendant
    // qu'elle le tient, sans dépendre de l'ordre d'arrivée ni de la durée de lecture.
    let pris!: () => void, liberer!: () => void;
    const verrouPris = new Promise<void>((r) => { pris = r; });
    const liberation = new Promise<void>((r) => { liberer = r; });
    crochetsEssaiLectureStep.verrouPris = async () => {
      crochetsEssaiLectureStep.verrouPris = null;
      pris();
      await liberation;
    };
    try {
      const premiere = lire().then((r) => r);
      await verrouPris;
      const seconde = await lire();
      expect({ status: seconde.status, body: seconde.body, retry: seconde.headers["retry-after"] }).toEqual({ status: 429, body: { error: "step_occupe" }, retry: "1" });
      liberer();
      expect((await premiere).status).toBe(200);
      expect((await lire()).status).toBe(200);
    } finally {
      crochetsEssaiLectureStep.verrouPris = null;
      liberer();
    }
  }, 60_000);

  it("STEP : corps borné à 40 Mio en prélecture comme en archive, refus à 40 Mio + 1 sans rien écrire (B8.3b)", async () => {
    const a = await compte("reference-step-limite@example.com");
    expect(LIMITE_CORPS_STEP_OCTETS).toBe(40 * 1024 * 1024);
    const entete = Buffer.from("ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN'));\nENDSEC;\nDATA;\n");
    const trop = Buffer.concat([entete, Buffer.alloc(LIMITE_CORPS_STEP_OCTETS + 1 - entete.length, 0x20)]);
    expect(trop.length).toBe(LIMITE_CORPS_STEP_OCTETS + 1);
    const prelecture = await a.post("/sandbox/references/lire-step").type("application/octet-stream").send(trop);
    expect(prelecture.status).toBe(413);
    expect(prelecture.body).toEqual({ error: "step_limite" });
    const archive = await a.post("/sandbox/references").type("application/octet-stream")
      .set("X-Fadi-Format", "step").set("X-Fadi-Nom", "trop.step").send(trop);
    expect(archive.status).toBe(413);
    expect(archive.body).toEqual({ error: "step_limite" });
    expect((await pool.query("SELECT count(*)::int AS n FROM sandbox_references_fichiers")).rows[0].n).toBe(0);
  }, 60_000);

  it("STEP terminé : END-ISO-10303-21 en fin de fichier, blancs et commentaires tolérés après (F15.3)", () => {
    const corps = "ISO-10303-21; HEADER; FILE_SCHEMA(('AP214')); ENDSEC; DATA; ENDSEC; ";
    expect(stepTermine(Buffer.from(corps + "END-ISO-10303-21;\n"))).toBe(true);
    expect(stepTermine(Buffer.from(corps + "END-ISO-10303-21 ; /* fin */ \r\n"))).toBe(true);
    expect(stepTermine(Buffer.from(corps))).toBe(false);
    expect(stepTermine(Buffer.from(corps + "END-ISO-10303-21"))).toBe(false);
    expect(stepTermine(Buffer.from(corps + "END-ISO-10303-21; #1 = X();"))).toBe(false);
  });

  it("signatures : IFC, STL ASCII et binaire, OBJ texte, PDF", () => {
    expect(contenuConforme("ifc", IFC)).toBe(true);
    expect(contenuConforme("stl", STL)).toBe(true);
    expect(contenuConforme("stl", Buffer.from("solid x\nfacet normal 0 0 1\n"))).toBe(true);
    expect(contenuConforme("obj", Buffer.from("o a\nv 1 2 3\n"))).toBe(true);
    expect(contenuConforme("obj", Buffer.from([0, 1, 2]))).toBe(false);
    expect(contenuConforme("stl", Buffer.alloc(100))).toBe(false);
    expect(contenuConforme("ifczip", Buffer.from([0x50, 0x4b, 0x03, 0x04, 0]))).toBe(true);
    expect(contenuConforme("ifczip", IFC)).toBe(false);
    // F15, lot 1 : le SVG ouvert est archivé tel quel.
    expect(contenuConforme("svg", Buffer.from('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L1 1"/></svg>'))).toBe(true);
    expect(contenuConforme("svg", Buffer.from("<html><body></body></html>"))).toBe(false);
    const fbx=Buffer.alloc(27);
    Buffer.from("Kaydara FBX Binary  \x00\x1a\x00","latin1").copy(fbx);
    fbx.writeUInt32LE(7400,23);
    expect(contenuConforme("fbx",fbx)).toBe(true);
    expect(contenuConforme("fbx",fbx.subarray(0,24))).toBe(false);
    expect(contenuConforme("fbx",Buffer.from("FBXHeaderExtension: {\n FBXVersion: 7400\n}"))).toBe(true);
    expect(contenuConforme("fbx",Buffer.from("glTF data from another format"))).toBe(false);
    expect(contenuConforme("glb", Buffer.from("glTF\x02\0\0\0\0\0\0\0", "latin1"))).toBe(true);
    expect(contenuConforme("gltf", Buffer.from('{"asset":{"version":"2.0"}}'))).toBe(true);
    // « asset » après un gros tampon intégré (au-delà des 64 premiers Kio) : accepté ; JSON sans « asset » : refusé.
    expect(contenuConforme("gltf", Buffer.from(`{"buffers":[{"uri":"data:application/octet-stream;base64,${"A".repeat(100_000)}"}],"asset":{"version":"2.0"}}`))).toBe(true);
    expect(contenuConforme("gltf", Buffer.from('{"buffers":[]}'))).toBe(false);
    expect(contenuConforme("ply", Buffer.from("ply\nformat ascii 1.0\n"))).toBe(true);
    expect(contenuConforme("3mf", Buffer.from([0x50, 0x4b, 0x03, 0x04, 0]))).toBe(true);
    expect(contenuConforme("dae", Buffer.from('<?xml version="1.0"?><COLLADA version="1.4.1">'))).toBe(true);
    expect(contenuConforme("3ds", Buffer.from([0x4d, 0x4d, 6, 0, 0, 0]))).toBe(true);
    expect(contenuConforme("glb", IFC)).toBe(false);
    expect(contenuConforme("dae", IFC)).toBe(false);
    // Nuages de points (lot C4, étape 7f).
    expect(contenuConforme("las", Buffer.concat([Buffer.from("LASF"), Buffer.alloc(300)]))).toBe(true);
    expect(contenuConforme("las", Buffer.from("LASF"))).toBe(false);
    expect(contenuConforme("xyz", Buffer.from("1.5 2 3\n4 5 6\n"))).toBe(true);
    expect(contenuConforme("pts", Buffer.from("2\n1;2;3 120\n4,5,6\n"))).toBe(true);
    expect(contenuConforme("xyz", Buffer.from([0, 1, 2]))).toBe(false);
    expect(contenuConforme("xyz", Buffer.from("bonjour\n"))).toBe(false);
    // PDF reçu (lot C4, étape 4).
    expect(contenuConforme("pdf", Buffer.from("%PDF-1.7\n%\xe2\xe3\n1 0 obj"))).toBe(true);
    expect(contenuConforme("pdf", Buffer.from("PDF ou pas"))).toBe(false);
  });
});
