/**
 * Service de commandes de l'Atelier (lot 2) contre la vraie base `fadi_test` : idempotence (T06), unités (T03),
 * documents périmés (T07), conflits entre deux comptes (T08), droits et réservation (T10), annuler / rétablir,
 * import typé de P.118 et persistance par différentiel.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { partager, partagerEnBase } from "../test-helpers/partage.js";
import { readFileSync } from "node:fs";
import request from "supertest";
import { createApp } from "../app.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { pool } from "../db/client.js";
import { basculerAncienMoteur } from "../db/bascule.js";
import { inscrire } from "../test-helpers/inscription.js";
import { modeleVide as plancheVide } from "@parcours/sandbox-planche-model";
import { exampleNativeModel } from "../data/parcours.js";
import * as accesProjet from "../lib/owned-project.js";
import * as lectureAtelier from "../lib/atelier-modele.js";
import * as versionsAtelier from "../lib/atelier-versions.js";

const app = createApp();
const CONTRAT = "atelier-commands/3";
const m = (value: number) => ({ value, unit: "m" });
const pt = (x: number, y: number) => ({ x, y, frame: "local", unit: "m" });

async function resetDb() {
  await resetTestDatabase(pool, ["volumes", "atelier_outbox", "atelier_commands", "atelier_site", "atelier_problemes", "atelier_references", "atelier_groupes", "atelier_calques", "atelier_definitions", "atelier_relations", "atelier_objets", "atelier_niveaux", "parcels", "produced_documents", "project_comments", "programme_cases", "programme_repartitions", "project_steps", "step_files", "projects", "sessions", "users"]);
}
beforeAll(resetDb);
beforeEach(resetDb);
afterAll(async () => {
  await pool.end();
});

async function registerAndLogin(email: string) {
  const client = request.agent(app);
  const res = await inscrire(client, email, "correct-horse-battery");
  expect(res.status).toBe(201);
  return client;
}

async function projetVide(client: ReturnType<typeof request.agent>) {
  const created = await client.post("/projects").send({ code: "P.1", name: "Atelier test" });
  expect(created.status).toBe(201);
  return created.body.id as string;
}

const enveloppe = (requestId: string, baseRevision: number, commands: unknown[], label = "test") => ({ requestId, baseRevision, contract: CONTRAT, label, commands });
const niveau = { type: "niveau.creer", params: { id: "rdc", nom: "RDC", elevation: 0, hauteur: 3.2 } };
const mur = (id: string, dx = 4) => ({ type: "mur.tracer", params: { id, niveauId: "rdc", a: pt(0, 0), b: pt(dx, 0), epaisseur: m(0.2), hauteur: m(3.2) } });

describe("X-435 : dessin et révision du même instant", () => {
  const commande = (client: ReturnType<typeof request.agent>, pid: string, base: number, commandes: unknown[]) =>
    client.post(`/projects/${pid}/atelier/commands`).send(enveloppe(`instant-${base + 1}`, base, commandes));

  function apresAcces(ecrire: () => Promise<void>) {
    const original = accesProjet.projectOr404;
    return vi.spyOn(accesProjet, "projectOr404").mockImplementationOnce(async (...args) => {
      const projet = await original(...args);
      await ecrire();
      return projet;
    });
  }

  it("reconstitue r1 depuis r2 même si r3 est enregistrée avant la lecture des inverses", async () => {
    const client = await registerAndLogin("instant-historique@example.com");
    const pid = await projetVide(client);
    expect((await commande(client, pid, 0, [niveau, mur("m1")])).status).toBe(200);
    const r1 = (await client.get(`/projects/${pid}/atelier/model`)).body.modele;
    expect((await commande(client, pid, 1, [mur("m2")])).status).toBe(200);
    const original = versionsAtelier.remonterJournal;
    const journal = vi.spyOn(versionsAtelier, "remonterJournal").mockImplementationOnce(async (...args) => {
      expect((await commande(client, pid, 2, [mur("m3")])).status).toBe(200);
      return original(...args);
    });
    try {
      const resultat = await client.get(`/projects/${pid}/atelier/model?revision=1`);
      expect(journal).toHaveBeenCalledTimes(1);
      expect(resultat.status).toBe(200);
      expect(resultat.body).toMatchObject({ revision: 1, revisionCourante: 2, lectureSeule: true, modele: r1 });
      expect((await client.get(`/projects/${pid}/atelier/model`)).body.revision).toBe(3);
    } finally {
      journal.mockRestore();
    }
  });

  it("une entrée lourde, petite en base, est pesée à sa taille lue : refusée avant la lecture, et reconstituée si elle tient", async () => {
    const client = await registerAndLogin("instant-poids@example.com");
    const pid = await projetVide(client);
    expect((await commande(client, pid, 0, [niveau, mur("m1")])).status).toBe(200);
    expect((await commande(client, pid, 1, [mur("m2")])).status).toBe(200);
    const poser = (mo: number) => pool.query("UPDATE atelier_commands SET inverse = jsonb_set(inverse, '{params,diff}', COALESCE(inverse #> '{params,diff}', '{}') || jsonb_build_object('mo', $2::float)) WHERE project_id = $1 AND result_revision = 2", [pid, mo]);
    await poser(1e6);
    const refus = await client.get(`/projects/${pid}/atelier/model?revision=1`);
    expect(refus.status).not.toBe(200);
    expect(JSON.stringify(refus.body)).toContain("Relire cette révision demande environ");
    await poser(1);
    expect((await client.get(`/projects/${pid}/atelier/model?revision=1`)).status).toBe(200);
  });

  it("rapporte les révisions réellement lues par les routes secondaires et refuse un essai périmé", async () => {
    const client = await registerAndLogin("instant-lectures@example.com");
    const pid = await projetVide(client);
    const atelier = `/projects/${pid}/atelier`;
    expect((await commande(client, pid, 0, [niveau, mur("m1")])).status).toBe(200);
    const scenarios = [
      () => client.get(`${atelier}/collisions`),
      () => client.get(`${atelier}/references-externes`),
      () => client.get(`${atelier}/comparer?de=r:1&a=courante`),
    ];
    const lectures = [];
    for (const [index, lire] of scenarios.entries()) {
      const base = index + 1;
      const acces = apresAcces(async () => {
        expect((await commande(client, pid, base, [mur(`m${base + 1}`)])).status).toBe(200);
      });
      try {
        const resultat = await lire();
        expect(resultat.status).toBe(200);
        lectures.push(resultat.body);
      } finally {
        acces.mockRestore();
      }
    }
    const acces = apresAcces(async () => {
      expect((await commande(client, pid, 4, [mur("m5")])).status).toBe(200);
    });
    try {
      const essai = await client.post(`${atelier}/commands/essai`).send(enveloppe("essai-r4", 4, [mur("m6")]));
      expect(lectures[0]).toMatchObject({ revision: 2 });
      expect(lectures[1]).toMatchObject({ revision: 3 });
      expect(lectures[2]).toMatchObject({ de: { revision: 1 }, a: { revision: 4 } });
      expect(essai.status).toBe(409);
      expect(essai.body).toMatchObject({ motif: "revision", baseRevision: 4, revisionCourante: 5 });
    } finally {
      acces.mockRestore();
    }
  });

  it("lit ensemble les descripteurs et l’archive avec le modèle réellement enregistré", async () => {
    const client = await registerAndLogin("instant-catalogue@example.com");
    const pid = await projetVide(client);
    const projet = `/projects/${pid}`;
    expect((await commande(client, pid, 0, [niveau, mur("m1")])).status).toBe(200);
    expect((await client.get(`${projet}/documents/atelier/modele.ifc`)).status).toBe(200);
    const acces = apresAcces(async () => {
      expect((await commande(client, pid, 1, [mur("m2")])).status).toBe(200);
    });
    try {
      const catalogue = await client.get(`${projet}/documents`);
      expect(catalogue.status).toBe(200);
      expect(catalogue.body.modelRevision).toBe(2);
      expect(catalogue.body.documents).toEqual(expect.arrayContaining([expect.objectContaining({
        kind: "atelier-ifc", freshness: "perime", current: expect.objectContaining({ modelRevision: 2 }),
      })]));
    } finally {
      acces.mockRestore();
    }
    const accesArchive = apresAcces(async () => {
      expect((await commande(client, pid, 2, [mur("m3")])).status).toBe(200);
    });
    try {
      const archive = await client.get(`${projet}/archive`);
      expect(archive.status).toBe(200);
      expect(archive.body).toMatchObject({
        project: { modelRevision: 3 },
        manifeste: { identites: { revision: 3, objets: 3 } },
        modele: { etat: { objets: { m3: { id: "m3" } } } },
      });
      const production = await pool.query("SELECT model_revision FROM produced_documents WHERE project_id = $1 AND kind = 'archive-projet'", [pid]);
      expect(production.rows).toEqual([{ model_revision: 3 }]);
    } finally {
      accesArchive.mockRestore();
    }
  });

  it("signe la première archive Studio sans clé préexistante", async () => {
    const client = await registerAndLogin("archive-signature-initiale@example.com");
    const pid = await projetVide(client);
    const studio = await client.post(`/projects/${pid}/studio/studies`).send({ name: "Étude initiale" });
    expect(studio.status).toBe(201);
    vi.stubEnv("ARCHIVE_SIGNING_KEY", "");
    try {
      await pool.query("DELETE FROM archive_signing_keys WHERE id = $1", ["local"]);
      const compter = () => pool.query("SELECT count(*)::int AS total FROM archive_signing_keys WHERE id = $1", ["local"]);
      expect((await compter()).rows).toEqual([{ total: 0 }]);
      const archive = await client.get(`/projects/${pid}/archive`);
      expect(archive.status).toBe(200);
      expect(archive.body.studio.signature).toMatchObject({
        algorithm: "HMAC-SHA256", keyId: expect.stringMatching(/^db-/u), value: expect.stringMatching(/^[0-9a-f]{64}$/u),
      });
      expect((await compter()).rows).toEqual([{ total: 1 }]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("relit Harmonie dans le catalogue après un changement intercalé", async () => {
    const client = await registerAndLogin("catalogue-harmonie-instant@example.com");
    const pid = await projetVide(client);
    expect((await client.get(`/projects/${pid}/archive`)).status).toBe(200);
    const acces = apresAcces(async () => {
      await pool.query("UPDATE projects SET harmony = coalesce(harmony, '{}'::jsonb) || $2::jsonb WHERE id = $1",
        [pid, JSON.stringify({ workingAssumptionsV62: [] })]);
    });
    try {
      const catalogue = await client.get(`/projects/${pid}/documents`);
      expect(catalogue.status).toBe(200);
      expect(catalogue.body.documents).toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: "archive-projet", freshness: "perime" }),
      ]));
    } finally {
      acces.mockRestore();
    }
  });

  it("garde la copie et la liste des problèmes dans leur instantané malgré les enregistrements intercalés", async () => {
    const client = await registerAndLogin("copie-problemes-instant@example.com");
    const pid = await projetVide(client);
    expect((await commande(client, pid, 0, [niveau, mur("m1")])).status).toBe(200);
    const originale = lectureAtelier.chargerModeleEtRevision;
    const copieIntercalee = vi.spyOn(lectureAtelier, "chargerModeleEtRevision").mockImplementationOnce(async (...args) => {
      expect((await commande(client, pid, 1, [mur("m2")])).status).toBe(200);
      return originale(...args);
    });
    try {
      const copie = await client.post(`/projects/${pid}/copies`).send({ name: "Instantané r1" });
      expect(copie.status).toBe(201);
      const modele = await client.get(`/projects/${copie.body.id as string}/atelier/model`);
      expect(Object.keys(modele.body.modele.objets)).toEqual(["m1"]);
    } finally {
      copieIntercalee.mockRestore();
    }
    expect((await client.get(`/projects/${pid}/documents/atelier/modele.ifc`)).status).toBe(200);
    const problemeIntercale = vi.spyOn(lectureAtelier, "chargerModeleEtRevision").mockImplementationOnce(async (...args) => {
      const lu = await originale(...args);
      expect((await commande(client, pid, 2, [mur("m3")])).status).toBe(200);
      return lu;
    });
    try {
      const problemes = await client.get(`/projects/${pid}/atelier/problemes`);
      expect(problemes.status).toBe(200);
      expect(problemes.body.revision).toBe(2);
      expect(problemes.body.documentsPerimes).not.toEqual(expect.arrayContaining([expect.objectContaining({ kind: "atelier-ifc" })]));
    } finally {
      problemeIntercale.mockRestore();
    }
  });

  it("refuse d’enregistrer un dessin r1 quand r2 est validée avant le verrou", async () => {
    const client = await registerAndLogin("instant-dessin@example.com");
    const pid = await projetVide(client);
    expect((await commande(client, pid, 0, [niveau, mur("m1")])).status).toBe(200);
    const upload = (revision: string) => client.post(`/projects/${pid}/documents/dessins`)
      .set("Content-Type", "application/octet-stream").set("X-File-Name", "quantites.csv")
      .set("X-Model-Revision", revision).send(Buffer.from("mur;m1\n"));
    const acces = apresAcces(async () => {
      expect((await commande(client, pid, 1, [mur("m2")])).status).toBe(200);
    });
    try {
      const ancien = await upload("1");
      expect(ancien.status).toBe(409);
      expect(ancien.body).toEqual({ error: "conflit", motif: "revision", revision: 1 });
      const rows = await pool.query("SELECT model_revision FROM drawing_exports WHERE project_id = $1", [pid]);
      expect(rows.rows).toEqual([]);
      const courant = await upload("2");
      expect(courant.status).toBe(201);
      expect(courant.body.modelRevision).toBe(2);
    } finally {
      acces.mockRestore();
    }
  });

  it("enregistre un IFC à la révision de son dessin et borne son horodatage au journal de cette révision", async () => {
    const client = await registerAndLogin("instant-ifc@example.com");
    const pid = await projetVide(client);
    expect((await commande(client, pid, 0, [niveau, mur("m1")])).status).toBe(200);
    const acces = apresAcces(async () => {
      expect((await commande(client, pid, 1, [mur("m2")])).status).toBe(200);
      await pool.query("UPDATE atelier_commands SET created_at = '2026-12-01T02:03:04Z' WHERE project_id = $1 AND result_revision = 2", [pid]);
    });
    const originale = lectureAtelier.chargerModeleEtRevision;
    const instantane = vi.spyOn(lectureAtelier, "chargerModeleEtRevision").mockImplementationOnce(async (...args) => {
      const lu = await originale(...args);
      expect((await commande(client, pid, 2, [mur("m3")])).status).toBe(200);
      return lu;
    });
    try {
      const resultat = await client.get(`/projects/${pid}/documents/atelier/modele.ifc`);
      expect(resultat.status).toBe(200);
      expect(resultat.headers["x-model-revision"]).toBe("2");
      expect(resultat.headers["content-disposition"]).toMatch(/_revision_2\.ifc/);
      expect(resultat.text).toMatch(/FILE_NAME\([^\n]*2026-12-01T02:03:04/);
      const production = await pool.query("SELECT model_revision FROM produced_documents WHERE project_id = $1 AND kind = 'atelier-ifc'", [pid]);
      expect(production.rows).toEqual([{ model_revision: 2 }]);
      expect((await client.get(`/projects/${pid}/atelier/model`)).body.revision).toBe(3);
    } finally {
      acces.mockRestore();
      instantane.mockRestore();
    }

    const creerPlanche = { type: "planche.creer", params: { id: "planche", nom: "Esquisse", niveauId: "rdc", modele: plancheVide() } };
    expect((await commande(client, pid, 3, [creerPlanche])).status).toBe(200);
    const accesPlanche = apresAcces(async () => {
      expect((await commande(client, pid, 4, [mur("m5")])).status).toBe(200);
    });
    try {
      const planche = await client.get(`/projects/${pid}/atelier/planches/planche/export.ifc`);
      expect(planche.status).toBe(200);
      expect(planche.text).toMatch(/FILE_NAME\('[^']*_revision_5\.ifc'/);
    } finally {
      accesPlanche.mockRestore();
    }
  });
});

describe("POST /projects/:id/atelier/commands", () => {
  it("valide un lot, avance la révision, journalise, et rejoue une requête répétée sans réappliquer (T06)", async () => {
    const client = await registerAndLogin("cmd@example.com");
    const pid = await projetVide(client);
    const premier = await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("r1", 0, [niveau, mur("m1")], "Niveau et mur"));
    expect(premier.status).toBe(200);
    expect(premier.body).toMatchObject({ revision: 1, applique: [{ type: "niveau.creer", objetIds: ["rdc"] }, { type: "mur.tracer", objetIds: ["m1"] }] });
    expect(premier.body.effets.crees.sort()).toEqual(["m1", "rdc"]);
    const rejoue = await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("r1", 0, [niveau, mur("m1")], "Niveau et mur"));
    expect(rejoue.status).toBe(200);
    expect(rejoue.body).toMatchObject({ revision: 1, rejouee: true });
    const modele = await client.get(`/projects/${pid}/atelier/model`);
    expect(modele.status).toBe(200);
    expect(modele.body.revision).toBe(1);
    expect(Object.keys(modele.body.modele.objets)).toEqual(["m1"]);
    expect(modele.body.modele.objets.m1.params.a).toEqual(pt(0, 0));
    expect((await client.get(`/projects/${pid}`)).body.modelRevision).toBe(1);
    const journal = await client.get(`/projects/${pid}/atelier/journal?apres=0`);
    expect(journal.body.entrees).toHaveLength(1);
    expect(journal.body.entrees[0]).toMatchObject({ kind: "commande", requestId: "r1", baseRevision: 0, resultRevision: 1, label: "Niveau et mur" });
    // Export de l'historique en CSV (D-045).
    const csv = await client.get(`/projects/${pid}/atelier/journal.csv`).buffer(true).parse((r, cb) => { let d = ""; r.setEncoding("utf8"); r.on("data", (c: string) => (d += c)); r.on("end", () => cb(null, d)); });
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toMatch(/text\/csv/);
    expect(String(csv.body)).toMatch(/^\uFEFFrevision;date;nature;libelle;auteur;crees;modifies;supprimes\r\n1;[^;]+;modification;Niveau et mur;[^;]*@[^;]+;2;0;0\r\n$/);
    const outbox = await pool.query("SELECT event_type, processed_at IS NOT NULL AS done FROM atelier_outbox WHERE project_id = $1", [pid]);
    expect(outbox.rows).toEqual([{ event_type: "atelier.commande.validee", done: true }]);
  });

  it("refuse une grandeur sans unité (400, T03) et une commande inconnue, sans toucher à la révision", async () => {
    const client = await registerAndLogin("units@example.com");
    const pid = await projetVide(client);
    const sansUnite = await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("u1", 0, [niveau, { type: "mur.tracer", params: { niveauId: "rdc", a: pt(0, 0), b: pt(4, 0), epaisseur: 0.2 } }]));
    expect(sansUnite.status).toBe(400);
    expect(sansUnite.body.erreur).toBe("invalide");
    expect(sansUnite.body.details[0].chemin).toBe("commands[1].epaisseur");
    expect(sansUnite.body.details[0].message).toMatch(/unité incompatible/);
    const inconnue = await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("u2", 0, [{ type: "mur.voler", params: {} }]));
    expect(inconnue.status).toBe(400);
    const malForme = await client.post(`/projects/${pid}/atelier/commands`).send({ requestId: "u3", baseRevision: 0, contract: "autre", commands: [] });
    expect(malForme.status).toBe(400);
    expect((await client.get(`/projects/${pid}`)).body.modelRevision).toBe(0);
    expect((await client.get(`/projects/${pid}/atelier/model`)).status).toBe(404);
  });

  it("deux modifications du même objet au même instant : une seule passe, l'autre est refusée en 409 sans rien écraser (O62)", async () => {
    const owner = await registerAndLogin("owner-simult@example.com");
    const editor = await registerAndLogin("editor-simult@example.com");
    const pid = await projetVide(owner);
    expect((await partager(owner, pid, "editor-simult@example.com", "editeur")).status).toBe(201);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("s0", 0, [niveau, mur("m1")]))).status).toBe(200);
    const envoi = (client: typeof owner, id: string, hauteur: number) => client.post(`/projects/${pid}/atelier/commands`).send(enveloppe(id, 1, [{ type: "mur.modifier", params: { id: "m1", params: { hauteur: m(hauteur) } } }]));
    const reponses = await Promise.all([envoi(owner, "s1", 2.5), envoi(editor, "s2", 2.8)]);
    expect(reponses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(reponses.find((r) => r.status === 409)!.body).toMatchObject({ motif: "revision", baseRevision: 1, revisionCourante: 2, conflits: [{ objetId: "m1" }] });
    const lu = (await owner.get(`/projects/${pid}/atelier/model`)).body;
    expect(lu.revision).toBe(2);
    expect(lu.modele.objets.m1.params.hauteur).toEqual(m(reponses[0].status === 200 ? 2.5 : 2.8));
  });

  it("répond 409 détaillé sur une révision de base dépassée, avec les objets touchés entre-temps (T08)", async () => {
    const owner = await registerAndLogin("owner-conf@example.com");
    const editor = await registerAndLogin("editor-conf@example.com");
    const pid = await projetVide(owner);
    expect((await partager(owner, pid, "editor-conf@example.com", "editeur")).status).toBe(201);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("c1", 0, [niveau, mur("m1")]))).status).toBe(200);
    // Les deux lisent la révision 1 ; le propriétaire modifie m1 d'abord.
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("c2", 1, [{ type: "mur.modifier", params: { id: "m1", params: { epaisseur: m(0.3) } } }], "Épaisseur"))).status).toBe(200);
    const stale = await editor.post(`/projects/${pid}/atelier/commands`).send(enveloppe("c3", 1, [{ type: "mur.modifier", params: { id: "m1", params: { hauteur: m(2.8) } } }]));
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ erreur: "conflit", motif: "revision", baseRevision: 1, revisionCourante: 2 });
    expect(stale.body.conflits).toHaveLength(1);
    expect(stale.body.conflits[0]).toMatchObject({ objetId: "m1", revision: 2 });
    expect(stale.body.conflits[0].etatServeur.params.epaisseur).toEqual(m(0.3));
    // Rebase explicite : même lot sur la révision courante, validé.
    const rebase = await editor.post(`/projects/${pid}/atelier/commands`).send(enveloppe("c3", 2, [{ type: "mur.modifier", params: { id: "m1", params: { hauteur: m(2.8) } } }]));
    expect(rebase.status).toBe(200);
    expect(rebase.body.revision).toBe(3);
    const modele = (await owner.get(`/projects/${pid}/atelier/model`)).body.modele;
    expect(modele.objets.m1.params).toMatchObject({ epaisseur: m(0.3), hauteur: m(2.8) });
    // Un objet supprimé par autrui ne réapparaît pas : précondition → 409.
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("c4", 3, [{ type: "mur.supprimer", params: { id: "m1" } }]))).status).toBe(200);
    const fantome = await editor.post(`/projects/${pid}/atelier/commands`).send(enveloppe("c5", 4, [{ type: "mur.modifier", params: { id: "m1", params: { hauteur: m(3) } } }]));
    expect(fantome.status).toBe(409);
    expect(fantome.body.motif).toBe("precondition");
  });

  it("applique les droits : lecteur refusé (403), étranger introuvable (404), réservation d'autrui (423) (T10)", async () => {
    const owner = await registerAndLogin("owner-rights@example.com");
    const reader = await registerAndLogin("reader-rights@example.com");
    const stranger = await registerAndLogin("stranger-rights@example.com");
    const pid = await projetVide(owner);
    expect((await partager(owner, pid, "reader-rights@example.com", "lecteur")).status).toBe(201);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("d1", 0, [niveau]))).status).toBe(200);
    expect((await reader.get(`/projects/${pid}/atelier/model`)).status).toBe(200);
    expect((await reader.post(`/projects/${pid}/atelier/commands`).send(enveloppe("d2", 1, [mur("m1")]))).status).toBe(403);
    expect((await stranger.get(`/projects/${pid}/atelier/model`)).status).toBe(404);
    expect((await stranger.post(`/projects/${pid}/atelier/commands`).send(enveloppe("d3", 1, [mur("m1")]))).status).toBe(404);
    // Réservation d'édition par le propriétaire : un éditeur est refusé 423.
    const editor = await registerAndLogin("editor-rights@example.com");
    expect((await partager(owner, pid, "editor-rights@example.com", "editeur")).status).toBe(201);
    expect((await owner.put(`/projects/${pid}/lock`)).status).toBe(200);
    const locked = await editor.post(`/projects/${pid}/atelier/commands`).send(enveloppe("d4", 1, [mur("m1")]));
    expect(locked.status).toBe(423);
    expect((await owner.get(`/projects/${pid}`)).body.modelRevision).toBe(1);
  });

  it("annule et rétablit par le journal : chaque inverse est une nouvelle microversion, l'état revient exactement", async () => {
    const client = await registerAndLogin("undo@example.com");
    const pid = await projetVide(client);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("a1", 0, [niveau]))).status).toBe(200);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("a2", 1, [mur("m1")], "Mur"))).status).toBe(200);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("a3", 2, [{ type: "ouverture.poser", params: { id: "p1", classe: "porte", murHoteId: "m1", position: 0.5, largeur: m(0.9), hauteur: m(2.1) } }], "Porte"))).status).toBe(200);
    const avant = (await client.get(`/projects/${pid}/atelier/model`)).body.modele;
    const undo1 = await client.post(`/projects/${pid}/atelier/commands/annuler`).send({ requestId: "undo-1", baseRevision: 3 });
    expect(undo1.status).toBe(200);
    expect(undo1.body.revision).toBe(4);
    expect(undo1.body.effets.supprimes).toEqual(["p1"]);
    let modele = (await client.get(`/projects/${pid}/atelier/model`)).body.modele;
    expect(Object.keys(modele.objets)).toEqual(["m1"]);
    const undo2 = await client.post(`/projects/${pid}/atelier/commands/annuler`).send({ requestId: "undo-2", baseRevision: 4 });
    expect(undo2.body.revision).toBe(5);
    modele = (await client.get(`/projects/${pid}/atelier/model`)).body.modele;
    expect(Object.keys(modele.objets)).toEqual([]);
    const redo1 = await client.post(`/projects/${pid}/atelier/commands/retablir`).send({ requestId: "redo-1", baseRevision: 5 });
    expect(redo1.status).toBe(200);
    expect(redo1.body.revision).toBe(6);
    const redo2 = await client.post(`/projects/${pid}/atelier/commands/retablir`).send({ requestId: "redo-2", baseRevision: 6 });
    expect(redo2.body.revision).toBe(7);
    modele = (await client.get(`/projects/${pid}/atelier/model`)).body.modele;
    expect(JSON.stringify(modele)).toBe(JSON.stringify(avant));
    // Plus rien à rétablir ; une révision de base périmée est refusée aussi pour une annulation.
    expect((await client.post(`/projects/${pid}/atelier/commands/retablir`).send({ requestId: "redo-3", baseRevision: 7 })).status).toBe(409);
    expect((await client.post(`/projects/${pid}/atelier/commands/annuler`).send({ requestId: "undo-3", baseRevision: 6 })).status).toBe(409);
    // Une nouvelle commande après une annulation vide la pile de rétablissement.
    expect((await client.post(`/projects/${pid}/atelier/commands/annuler`).send({ requestId: "undo-4", baseRevision: 7 })).status).toBe(200);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("a4", 8, [mur("m2", 2)]))).status).toBe(200);
    expect((await client.post(`/projects/${pid}/atelier/commands/retablir`).send({ requestId: "redo-4", baseRevision: 9 })).status).toBe(409);
    const journal = (await client.get(`/projects/${pid}/atelier/journal?apres=0`)).body.entrees as { kind: string; resultRevision: number }[];
    expect(journal.map((e) => e.kind)).toEqual(["commande", "commande", "commande", "annulation", "annulation", "retablissement", "retablissement", "annulation", "commande"]);
    expect(journal.map((e) => e.resultRevision)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("exécute à blanc sans transaction (essai) et liste les problèmes", async () => {
    const client = await registerAndLogin("essai@example.com");
    const pid = await projetVide(client);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("e1", 0, [niveau, mur("m1"), { type: "ouverture.poser", params: { id: "p1", classe: "porte", murHoteId: "m1", position: 0.5, largeur: m(0.9), hauteur: m(2.1) } }]))).status).toBe(200);
    const essai = await client.post(`/projects/${pid}/atelier/commands/essai`).send(enveloppe("e2", 1, [{ type: "mur.scinder", params: { id: "m1", t: 0.2 } }]));
    expect(essai.status).toBe(200);
    expect(essai.body.ok).toBe(true);
    expect(essai.body.effets.crees).toHaveLength(2);
    expect((await client.get(`/projects/${pid}`)).body.modelRevision).toBe(1);
    const refus = await client.post(`/projects/${pid}/atelier/commands/essai`).send(enveloppe("e3", 1, [{ type: "mur.scinder", params: { id: "m1", t: 0.5 } }]));
    expect(refus.status).toBe(409);
    expect(refus.body.conflits[0].motif).toMatch(/emprise/);
    const problemes = await client.get(`/projects/${pid}/atelier/problemes`);
    expect(problemes.status).toBe(200);
    expect(problemes.body).toMatchObject({ revision: 1, references: [], problemes: [], documentsPerimes: [] });
    expect(problemes.body.bilan).toHaveProperty("reserves");
  });
});

describe("modèle typé de l'exemple P.118 et fraîcheur des documents", () => {
  it("importe P.118 dans le modèle typé à l'import de l'exemple et sert ses niveaux", async () => {
    const client = await registerAndLogin("p118-typed@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    expect(imported.status).toBe(201);
    const pid = imported.body.id as string;
    const modele = await client.get(`/projects/${pid}/atelier/model`);
    expect(modele.status).toBe(200);
    expect(modele.body.revision).toBe(1);
    expect(modele.body.nativeId).toBe("p118-demo-v819");
    expect(Object.keys(modele.body.modele.niveaux)).toHaveLength(6);
    expect(Object.keys(modele.body.modele.objets)).toHaveLength(1754);
    expect(modele.body.modele.site.parcelle.crs).toBe("EPSG:26191");
    const rdc = await client.get(`/projects/${pid}/atelier/model/niveaux/rdc`);
    expect(rdc.status).toBe(200);
    expect(rdc.body.niveau).toMatchObject({ nom: "RDC", elevation: 0, hauteur: 3.2 });
    expect(rdc.body.objets.filter((o: { classe: string }) => o.classe === "mur")).toHaveLength(39);
    const journal = (await client.get(`/projects/${pid}/atelier/journal?apres=0`)).body.entrees;
    expect(journal[0]).toMatchObject({ label: "Import de l'exemple P.118", resultRevision: 1 });
    const problemes = (await client.get(`/projects/${pid}/atelier/problemes`)).body;
    expect(problemes.problemes.length).toBe(37);
  });

  it("un projet déjà importé ne suit pas le corpus de l'exemple : le modèle est copié à l'import (Façade P.118)", async () => {
    const client = await registerAndLogin("p118-copie@example.com");
    const pid = (await client.post("/examples/p118-exemple-complet/import")).body.id as string;
    const avant = (await client.get(`/projects/${pid}/atelier/model`)).body;
    // Le jeu natif en mémoire est altéré (un mur de façade déplacé de 1 m) : le projet importé n'en voit rien.
    const natif = exampleNativeModel("p118-exemple-complet")!;
    const niveaux = (natif.domains["floorDesign"] as { levels: Record<string, { walls: { id: string; a: [number, number] }[] }> }).levels;
    const mur = niveaux["rdc"]!.walls.find((w) => w.id === "EX118-rdc-EXT-0")!;
    const a = mur.a;
    mur.a = [a[0] + 1, a[1]];
    try {
      const apres = (await client.get(`/projects/${pid}/atelier/model`)).body;
      expect(apres.revision).toBe(avant.revision);
      expect(apres.modele).toEqual(avant.modele);
      // Un nouvel import, lui, lit le jeu courant : la copie est bien faite à l'import, pas à la lecture.
      const pid2 = (await client.post("/examples/p118-exemple-complet/import")).body.id as string;
      const neuf = (await client.get(`/projects/${pid2}/atelier/model`)).body.modele;
      expect(neuf).not.toEqual(avant.modele);
    } finally {
      mur.a = a;
    }
  }, 30_000);

  it("périme les documents produits avant une commande validée (T07) et ne réécrit que le différentiel", async () => {
    const client = await registerAndLogin("fresh@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    const copy = await client.post(`/projects/${pid}/copies`).send({ name: "Copie de travail" });
    expect(copy.status).toBe(201);
    const wid = copy.body.id as string;
    expect((await client.get(`/projects/${wid}/documents/surfaces`)).status).toBe(200);
    const docsAvant = (await client.get(`/projects/${wid}/documents`)).body.documents as { kind: string; freshness: string | null }[];
    expect(docsAvant.find((d) => d.kind === "tableau-surfaces")?.freshness).toBe("a-jour");
    const revision = (await client.get(`/projects/${wid}`)).body.modelRevision as number;
    const objetsAvant = await pool.query("SELECT id, model_revision FROM atelier_objets WHERE project_id = $1 AND id = 'EX118-mezz-W-009'", [wid]);
    const r = await client.post(`/projects/${wid}/atelier/commands`).send(enveloppe("f1", revision, [{ type: "mur.modifier", params: { id: "EX118-mezz-W-009", params: { hauteur: m(2.9) } } }], "Hauteur mezzanine"));
    expect(r.status).toBe(200);
    expect(r.body.revision).toBe(revision + 1);
    const docsApres = (await client.get(`/projects/${wid}/documents`)).body.documents as { kind: string; freshness: string | null }[];
    expect(docsApres.find((d) => d.kind === "tableau-surfaces")?.freshness).toBe("perime");
    const objetsApres = await pool.query("SELECT id, model_revision FROM atelier_objets WHERE project_id = $1 AND id = 'EX118-mezz-W-009'", [wid]);
    expect(objetsApres.rows[0].model_revision).toBe(objetsAvant.rows[0].model_revision + 1);
    const inchanges = await pool.query("SELECT count(*)::int AS n FROM atelier_objets WHERE project_id = $1 AND model_revision = $2", [wid, revision + 1]);
    expect(inchanges.rows[0].n).toBe(1);
    const problemes = (await client.get(`/projects/${wid}/atelier/problemes`)).body;
    expect(problemes.documentsPerimes.some((d: { kind: string }) => d.kind === "tableau-surfaces")).toBe(true);
  }, 30_000);

  it("archive version 2 : le modèle typé fait l'aller-retour à l'identique ; un modèle altéré est refusé en entier", async () => {
    const client = await registerAndLogin("archive-type@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = imported.body.id as string;
    const archive = JSON.parse((await client.get(`/projects/${pid}/archive`)).text);
    expect(archive.version).toBe(2);
    // Manifeste du paquet natif (lot 6) : versions, unités, repères, identités, catalogues.
    expect(archive.manifeste).toMatchObject({ format: "fadi-paquet-natif", version: 1, schemas: { archive: 2, modeleAtelier: 1, contratCommandes: CONTRAT, ifc: "IFC4X3_ADD2" }, unites: { longueur: "m", angle: "deg" }, identites: { revision: 1 } });
    expect(archive.manifeste.identites.empreinteModele).toMatch(/^[0-9a-f]{16}$/);
    expect(archive.manifeste.reperes.cadastral.crs).toBe(archive.modele.etat.site.parcelle.crs);
    const futur = await client.post("/projects/import").set("Content-Type", "application/json").send({ ...archive, manifeste: { ...archive.manifeste, version: 99 } });
    expect(futur.status).toBe(422);
    expect(futur.body.message).toMatch(/version plus récente/);
    const retour = await client.post("/projects/import").set("Content-Type", "application/json").send(archive);
    expect(retour.status).toBe(201);
    const copie = retour.body.projects[0].id as string;
    const avant = (await client.get(`/projects/${pid}/atelier/model`)).body.modele;
    const apres = (await client.get(`/projects/${copie}/atelier/model`)).body.modele;
    expect(apres).toEqual(avant);
    // Une grandeur sans unité dans l'archive : refus 422, aucun projet créé.
    const murId = Object.keys(archive.modele.etat.objets).find((k) => archive.modele.etat.objets[k].classe === "mur")!;
    archive.modele.etat.objets[murId].params.epaisseur = 0.2;
    const nb = (await client.get("/projects")).body.length;
    const refus = await client.post("/projects/import").set("Content-Type", "application/json").send(archive);
    expect(refus.status).toBe(422);
    expect(refus.body.error).toBe("archive_model");
    expect(refus.body.details.some((d: string) => d.includes(murId))).toBe(true);
    expect((await client.get("/projects")).body.length).toBe(nb);
  }, 30_000);

  it("bascule : un projet resté sur l'ancien magasin du moteur V14 est repris dans le modèle typé, puis les anciennes tables disparaissent", async () => {
    const client = await registerAndLogin("bascule@example.com");
    const pid = (await client.post("/projects").send({ code: "P.OLD", name: "Ancien moteur" })).body.id as string;
    const jeu = JSON.parse(readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url), "utf8")) as { nativeId: string; registry: unknown; domains: Record<string, unknown> };
    // Base telle qu'avant le lot 4 : la table de l'ancien moteur existe et porte le dessin du projet.
    await pool.query("CREATE TABLE IF NOT EXISTS atelier_store (project_id text NOT NULL REFERENCES projects (id) ON DELETE CASCADE, key text NOT NULL, value jsonb NOT NULL, revision integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (project_id, key))");
    const p = "design.v13.";
    const lignes: [string, unknown][] = [[`${p}activeProject`, jeu.nativeId], [`${p}registry`, [jeu.registry]], ...Object.entries(jeu.domains).map(([d, v]) => [`${p}project.${jeu.nativeId}.${d}`, v] as [string, unknown])];
    for (const [key, value] of lignes) await pool.query("INSERT INTO atelier_store (project_id, key, value) VALUES ($1, $2, $3)", [pid, key, JSON.stringify(value)]);
    await pool.query("UPDATE projects SET model_revision = 3 WHERE id = $1", [pid]);
    const r = await basculerAncienMoteur(pool);
    expect(r).toEqual({ convertis: 1, supprimees: true });
    const model = (await client.get(`/projects/${pid}/atelier/model`)).body;
    expect(Object.keys(model.modele.objets)).toHaveLength(1754);
    expect(model.revision).toBe(3);
    const journal = (await client.get(`/projects/${pid}/atelier/journal?apres=0`)).body.entrees;
    expect(journal[0].label).toBe("Reprise du dessin de l'ancien Atelier (bascule)");
    expect((await pool.query("SELECT to_regclass('public.atelier_store') AS t")).rows[0].t).toBeNull();
    // Idempotente : une seconde passe ne fait rien.
    expect(await basculerAncienMoteur(pool)).toEqual({ convertis: 0, supprimees: false });
  });

  it("BD-1.8 : un projet du magasin sans projet actif lisible annule la bascule (rien n'est supprimé), sauf abandon explicite", async () => {
    const client = await registerAndLogin("bascule-sans-actif@example.com");
    const pid = (await client.post("/projects").send({ code: "P.ORPH", name: "Magasin sans projet actif" })).body.id as string;
    await pool.query("CREATE TABLE IF NOT EXISTS atelier_store (project_id text NOT NULL REFERENCES projects (id) ON DELETE CASCADE, key text NOT NULL, value jsonb NOT NULL, revision integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (project_id, key))");
    await pool.query("INSERT INTO atelier_store (project_id, key, value) VALUES ($1, 'design.v13.registry', '[]')", [pid]);
    await expect(basculerAncienMoteur(pool)).rejects.toThrow(/Bascule de l'Atelier annulée : 1 projet du magasin sans projet actif lisible/);
    expect((await pool.query("SELECT to_regclass('public.atelier_store') AS t")).rows[0].t).toBe("atelier_store");
    expect((await pool.query("SELECT count(*)::int AS n FROM atelier_store WHERE project_id = $1", [pid])).rows[0].n).toBe(1);
    process.env["FADI_BASCULE_IGNORER_SANS_ACTIF"] = "1";
    try {
      expect(await basculerAncienMoteur(pool)).toEqual({ convertis: 0, supprimees: true });
    } finally {
      delete process.env["FADI_BASCULE_IGNORER_SANS_ACTIF"];
    }
    expect((await pool.query("SELECT to_regclass('public.atelier_store') AS t")).rows[0].t).toBeNull();
  });
});

describe("documents dérivés de l'Atelier au catalogue (lot 5)", () => {
  it("vue et feuille produites à la révision courante (PDF, DXF, SVG), à jour puis périmées après une commande ; tableaux identiques d'une génération à l'autre", async () => {
    const client = await registerAndLogin("docs@example.com");
    const pid = await projetVide(client);
    const r = await client.post(`/projects/${pid}/atelier/commands`).send(
      enveloppe("d1", 0, [
        niveau,
        mur("m1", 6),
        { type: "vue.creer", params: { id: "v1", type: "plan", titre: "Plan du RDC", echelle: 50, niveauId: "rdc" } },
        { type: "feuille.creer", params: { id: "f1", titre: "Plans", numero: "A-101", format: "A3", orientation: "paysage", vues: [{ vueId: "v1", x: 150, y: 180 }] } },
      ]),
    );
    expect(r.status).toBe(200);
    const pdf = await client.get(`/projects/${pid}/documents/atelier/feuilles/f1.pdf`).buffer(true).parse((res, cb) => {
      const parts: Buffer[] = [];
      res.on("data", (c: Buffer) => parts.push(c));
      res.on("end", () => cb(null, Buffer.concat(parts)));
    });
    expect(pdf.status).toBe(200);
    expect(pdf.headers["content-type"]).toBe("application/pdf");
    expect((pdf.body as Buffer).subarray(0, 8).toString("latin1")).toBe("%PDF-1.4");
    expect(pdf.headers["x-model-revision"]).toBe("1");
    const dxf = await client.get(`/projects/${pid}/documents/atelier/vues/v1.dxf`);
    expect(dxf.status).toBe(200);
    expect(dxf.text).toContain("AC1009");
    const svg = await client.get(`/projects/${pid}/documents/atelier/vues/v1.svg`);
    expect(svg.status).toBe(200);
    const csv1 = await client.get(`/projects/${pid}/documents/atelier/tableaux/murs.csv`);
    const csv2 = await client.get(`/projects/${pid}/documents/atelier/tableaux/murs.csv`);
    expect(csv1.status).toBe(200);
    expect(csv1.text).toBe(csv2.text);
    let cat = (await client.get(`/projects/${pid}/documents`)).body.documents as { kind: string; group: string; freshness: string | null }[];
    expect(cat.find((d) => d.kind === "atelier-feuille-f1-pdf")).toMatchObject({ group: "atelier", freshness: "a-jour" });
    expect(cat.find((d) => d.kind === "atelier-vue-v1-dxf")!.freshness).toBe("a-jour");
    expect(cat.find((d) => d.kind === "atelier-vue-v1-pdf")!.freshness).toBeNull();
    await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("d2", 1, [{ type: "objet.modifier", params: { id: "m1", params: { epaisseur: m(0.3) } } }]));
    cat = (await client.get(`/projects/${pid}/documents`)).body.documents;
    expect(cat.find((d) => d.kind === "atelier-feuille-f1-pdf")!.freshness).toBe("perime");
    expect((await client.get(`/projects/${pid}/documents/atelier/feuilles/inconnue.pdf`)).status).toBe(404);
    expect((await client.get(`/projects/${pid}/documents/atelier/tableaux/f1.pdf`)).status).toBe(404);
  });
});

describe("échanges IFC (lot 6)", () => {
  it("P.118 exporté au catalogue (IFC 4.3, reproductible), réimporté dans un autre projet en représentations, avec rapport ; réimport sans doublon", async () => {
    const client = await registerAndLogin("ifc@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = (await client.post(`/projects/${imported.body.id as string}/copies`).send({ name: "P.118 IFC" })).body.id as string; // la référence refuse toute écriture du modèle (D-194)
    const lireTexte = (res: request.Response) => res.text ?? "";
    const ifc = await client.get(`/projects/${pid}/documents/atelier/modele.ifc`);
    expect(ifc.status).toBe(200);
    expect(ifc.headers["content-type"]).toMatch(/application\/x-step/);
    expect(ifc.headers["content-disposition"]).toMatch(/_revision_1\.ifc/);
    const texte = lireTexte(ifc);
    expect(texte).toContain("FILE_SCHEMA(('IFC4X3_ADD2'));");
    expect(lireTexte(await client.get(`/projects/${pid}/documents/atelier/modele.ifc`))).toBe(texte);
    const docs = (await client.get(`/projects/${pid}/documents`)).body.documents as { kind: string; freshness: string | null }[];
    expect(docs.find((d) => d.kind === "atelier-ifc")!.freshness).toBe("a-jour");
    const source = (await client.get(`/projects/${pid}/atelier/model`)).body.modele;
    const murs = Object.values(source.objets as Record<string, { classe: string }>).filter((o) => o.classe === "mur").length;

    const cible = await projetVide(client);
    const refus = await client.post(`/projects/${cible}/atelier/import-ifc`).set("Content-Type", "application/octet-stream").send(Buffer.from("pas un ifc"));
    expect(refus.status).toBe(400);
    const r = await client.post(`/projects/${cible}/atelier/import-ifc`).set("Content-Type", "application/octet-stream").set("X-File-Name", encodeURIComponent("P118 révision 1.ifc")).send(Buffer.from(texte));
    expect(r.status).toBe(200);
    expect(r.body.source).toBe("P118 révision 1.ifc");
    expect(r.body.lots).toBeGreaterThan(1);
    expect(r.body.revision).toBe(r.body.lots);
    const murIfc = r.body.rapport.classes.find((l: { classe: string }) => l.classe === "IfcWall");
    expect(murIfc).toMatchObject({ source: murs, cible: murs });
    expect(r.body.rapport.remarques.some((t: string) => t.includes("pas de parcelle"))).toBe(true);
    const modele = (await client.get(`/projects/${cible}/atelier/model`)).body.modele;
    const importes = Object.values(modele.objets as Record<string, { classe: string; params: { globalId: string } }>).filter((o) => o.classe === "objet-importe");
    expect(importes.length).toBe(r.body.rapport.classes.filter((l: { classe: string }) => l.classe !== "IfcAnnotation").reduce((n: number, l: { cible: number }) => n + l.cible, 0));
    // Annotations : les textes et les cotes de la source reviennent en textes et en traits (non associatifs).
    const annot = r.body.rapport.classes.find((l: { classe: string }) => l.classe === "IfcAnnotation");
    const textesSource = Object.values(source.objets as Record<string, { classe: string; params: { texte?: string } }>).filter((o) => o.classe === "texte");
    const textesImportes = Object.values(modele.objets as Record<string, { classe: string; params: { texte: string } }>).filter((o) => o.classe === "texte");
    expect(annot.cible).toBeGreaterThan(0);
    expect(textesImportes.map((t) => t.params.texte).sort()).toEqual(textesSource.map((t) => t.params.texte!).sort());
    expect(Object.keys(modele.niveaux).length).toBe(Object.keys(source.niveaux).length);
    // Fichier d'un autre logiciel en millimètres : type, couches de matériaux et propriétés repris tels quels ; annotation.
    const autre = await projetVide(client);
    const mm = readFileSync(new URL("../../test-corpus/ifc/materiaux-mm.ifc", import.meta.url));
    const rm = await client.post(`/projects/${autre}/atelier/import-ifc`).set("Content-Type", "application/octet-stream").set("X-File-Name", "materiaux-mm.ifc").send(mm);
    expect(rm.status).toBe(200);
    const mmModele = (await client.get(`/projects/${autre}/atelier/model`)).body.modele;
    const mur = Object.values(mmModele.objets as Record<string, { classe: string; params: { ifcClasse: string }; proprietes: Record<string, { valeur: unknown; unite?: string; provenance: string; statut: string }> }>).find((o) => o.classe === "objet-importe" && o.params.ifcClasse === "IfcWall")!;
    expect(mur.proprietes["ifc:type"]).toMatchObject({ valeur: "Mur beton 200", provenance: "import", statut: "declaree" });
    expect(mur.proprietes["ifc:materiaux"]!.valeur).toBe("Beton 180 mm ; Enduit 20 mm");
    expect(mur.proprietes["ifc:epaisseurCouches"]).toMatchObject({ valeur: 0.2, unite: "m" });
    expect(mur.proprietes["ifc:Pset_WallCommon.IsExternal"]!.valeur).toBe(true);
    expect(mur.proprietes["ifc:Pset_WallCommon.ThermalTransmittance"]).toMatchObject({ valeur: 0.25, unite: "IfcThermalTransmittanceMeasure" });
    const note = Object.values(mmModele.objets as Record<string, { classe: string; params: { texte: string; position: { x: number; y: number } } }>).find((o) => o.classe === "texte")!;
    expect(note.params.texte).toBe("Facade nord");
    expect(note.params.position).toMatchObject({ x: 0.5, y: -0.5 });
    // Le même fichier une seconde fois : aucun objet en double.
    const encore = await client.post(`/projects/${cible}/atelier/import-ifc`).set("Content-Type", "application/octet-stream").send(Buffer.from(texte));
    expect(encore.status).toBe(200);
    expect((await client.get(`/projects/${cible}/atelier/model`)).body.modele.objets).toEqual(modele.objets);
    // Droits : un étranger ne voit ni n'importe rien.
    const etranger = await registerAndLogin("ifc-etranger@example.com");
    expect((await etranger.post(`/projects/${cible}/atelier/import-ifc`).set("Content-Type", "application/octet-stream").send(Buffer.from(texte))).status).toBe(404);
    expect((await etranger.get(`/projects/${pid}/documents/atelier/modele.ifc`)).status).toBe(404);
    // Une commande périme l'export au catalogue.
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("apres-ifc", 1, [{ type: "niveau.modifier", params: { id: Object.keys(source.niveaux)[0], nom: "Renommé" } }]))).status).toBe(200);
    const apres = (await client.get(`/projects/${pid}/documents`)).body.documents as { kind: string; freshness: string | null }[];
    expect(apres.find((d) => d.kind === "atelier-ifc")!.freshness).toBe("perime");
  }, 60_000);
});

describe("versions, variantes, publications, verrous (lot 7)", () => {
  const modele = async (client: ReturnType<typeof request.agent>, pid: string, revision?: number) => (await client.get(`/projects/${pid}/atelier/model${revision === undefined ? "" : `?revision=${revision}`}`)).body;
  const envoyer = async (client: ReturnType<typeof request.agent>, pid: string, id: string, base: number, commands: unknown[]) => client.post(`/projects/${pid}/atelier/commands`).send(enveloppe(id, base, commands, id));

  it("révision passée reconstituée exactement ; version nommée immuable, comparée, restaurée en une nouvelle révision", async () => {
    const client = await registerAndLogin("versions@example.com");
    const pid = await projetVide(client);
    expect((await envoyer(client, pid, "v1", 0, [niveau, mur("m1"), mur("m2", 6)])).status).toBe(200);
    const r1 = (await modele(client, pid)).modele;
    expect((await envoyer(client, pid, "v2", 1, [{ type: "objet.modifier", params: { id: "m1", params: { epaisseur: m(0.3) } } }])).status).toBe(200);
    expect((await envoyer(client, pid, "v3", 2, [{ type: "objet.supprimer", params: { id: "m2" } }])).status).toBe(200);
    const passe = await modele(client, pid, 1);
    expect(passe).toMatchObject({ revision: 1, revisionCourante: 3, lectureSeule: true });
    expect(passe.modele).toEqual(r1);
    expect((await modele(client, pid, 0)).modele.objets).toEqual({});
    expect((await client.get(`/projects/${pid}/atelier/model?revision=9`)).status).toBe(404);
    expect((await client.get(`/projects/${pid}/atelier/model?revision=-1`)).status).toBe(400);
    // Version nommée à la révision 1, nom unique (casse ignorée).
    const v = await client.post(`/projects/${pid}/atelier/versions`).send({ nom: "Esquisse", revision: 1 });
    expect(v.status).toBe(201);
    expect(v.body).toMatchObject({ nom: "Esquisse", revision: 1 });
    expect((await client.post(`/projects/${pid}/atelier/versions`).send({ nom: "esquisse" })).status).toBe(409);
    expect((await client.get(`/projects/${pid}/atelier/versions/${v.body.id}`)).body.modele).toEqual(r1);
    const cmp = await client.get(`/projects/${pid}/atelier/comparer?de=v:${v.body.id}&a=courante`);
    expect(cmp.body.difference).toMatchObject({ ajoutes: [], supprimes: [{ id: "m2" }], modifies: [{ id: "m1", champs: ["epaisseur"] }] });
    // Restaurer : nouvelle révision, état identique à la version ; l'historique reste.
    const rest = await client.post(`/projects/${pid}/atelier/versions/${v.body.id}/restaurer`).send({ requestId: "rest-1", baseRevision: 3 });
    expect(rest.status).toBe(200);
    expect(rest.body.revision).toBe(4);
    expect((await modele(client, pid)).modele).toEqual(r1);
    expect((await client.get(`/projects/${pid}/atelier/comparer?de=v:${v.body.id}`)).body.difference.identiques).toBe(true);
    expect((await client.post(`/projects/${pid}/atelier/versions/${v.body.id}/restaurer`).send({ requestId: "rest-2", baseRevision: 4 })).body).toMatchObject({ revision: 4, inchange: true });
    // Lecteur : consulter oui, créer non.
    const lecteur = await registerAndLogin("versions-lecteur@example.com");
    expect((await partager(client, pid, "versions-lecteur@example.com", "lecteur")).status).toBe(201);
    expect((await lecteur.get(`/projects/${pid}/atelier/versions`)).body.versions).toHaveLength(1);
    expect((await lecteur.post(`/projects/${pid}/atelier/versions`).send({ nom: "X" })).status).toBe(403);
  });

  it("variante créée, modifiée, fusionnée par rejeu validé ; conflit explicite entre deux comptes, fusion refusée puis acceptée « variante prioritaire »", async () => {
    const owner = await registerAndLogin("variante@example.com");
    const pid = await projetVide(owner);
    expect((await envoyer(owner, pid, "t1", 0, [niveau, mur("m1"), mur("m2", 6)])).status).toBe(200);
    const cree = await owner.post(`/projects/${pid}/atelier/variantes`).send({ nom: "Façade ouverte" });
    expect(cree.status).toBe(201);
    const vid = cree.body.id as string;
    const infos = (await owner.get(`/projects/${vid}/atelier/variantes`)).body;
    expect(infos.tronc).toMatchObject({ id: pid, nom: "Façade ouverte", forkRevision: 1, statut: "ouverte" });
    const base = infos.tronc.baseRevision as number;
    // Dans la variante : une porte sur m1, un nouveau mur créé sans identifiant (identifiant engendré), puis modifié.
    expect((await envoyer(owner, vid, "var-1", base, [{ type: "ouverture.poser", params: { id: "p1", classe: "porte", murHoteId: "m1", position: 0.5, largeur: m(0.9), hauteur: m(2.1) } }, { type: "mur.tracer", params: { niveauId: "rdc", a: pt(0, 3), b: pt(4, 3), epaisseur: m(0.2), hauteur: m(3) } }])).status).toBe(200);
    const nouveau = Object.keys((await modele(owner, vid)).modele.objets).find((k) => !["m1", "m2", "p1"].includes(k))!;
    expect((await envoyer(owner, vid, "var-2", base + 1, [{ type: "objet.modifier", params: { id: nouveau, params: { epaisseur: m(0.25) } } }, { type: "objet.modifier", params: { id: "m2", params: { hauteur: m(2.8) } } }])).status).toBe(200);
    let essai = (await owner.get(`/projects/${pid}/atelier/variantes/${vid}/fusion`)).body;
    expect(essai.affectes).toEqual({ crees: [nouveau, "p1"].sort(), modifies: ["m2"], supprimes: [] });
    expect(essai.conflits).toEqual([]);
    expect(essai.rejeu).toEqual({ ok: true });
    // Un second compte modifie m2 dans le tronc : conflit explicite.
    const editeur = await registerAndLogin("variante-editeur@example.com");
    expect((await partager(owner, pid, "variante-editeur@example.com", "editeur")).status).toBe(201);
    expect((await envoyer(editeur, pid, "t2", 1, [{ type: "objet.modifier", params: { id: "m2", params: { hauteur: m(3.5) } } }])).status).toBe(200);
    essai = (await owner.get(`/projects/${pid}/atelier/variantes/${vid}/fusion`)).body;
    expect(essai.conflits).toEqual([{ objetId: "m2", tronc: { label: "t2", revision: 2 }, variante: { label: "var-2", revision: base + 2 } }]);
    const refus = await owner.post(`/projects/${pid}/atelier/variantes/${vid}/fusion`).send({ baseRevision: 2 });
    expect(refus.status).toBe(409);
    expect(refus.body).toMatchObject({ motif: "fusion", conflits: [{ objetId: "m2" }] });
    const ok = await owner.post(`/projects/${pid}/atelier/variantes/${vid}/fusion`).send({ baseRevision: 2, strategie: "variante-prioritaire" });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ revision: 4, lots: 2 });
    const tronc = (await modele(owner, pid)).modele;
    const variante = (await modele(owner, vid)).modele;
    expect(tronc.objets).toEqual(variante.objets);
    expect((await owner.get(`/projects/${pid}/atelier/variantes`)).body.variantes[0]).toMatchObject({ id: vid, statut: "fusionnee", fusionRevision: 4 });
    const rien = await owner.post(`/projects/${pid}/atelier/variantes/${vid}/fusion`).send({ baseRevision: 4 });
    expect(rien.status).toBe(409);
    expect(rien.body.motif).toBe("rien-a-fusionner");
    // Seconde fusion (D-023) : seuls les lots nouveaux de la variante sont rejoués ; conflits depuis la dernière fusion.
    expect((await envoyer(owner, vid, "var-3", base + 2, [{ type: "objet.modifier", params: { id: nouveau, params: { hauteur: m(2.6) } } }])).status).toBe(200);
    expect((await envoyer(owner, pid, "t3", 4, [{ type: "objet.modifier", params: { id: "m1", params: { hauteur: m(3.1) } } }])).status).toBe(200);
    essai = (await owner.get(`/projects/${pid}/atelier/variantes/${vid}/fusion`)).body;
    expect(essai).toMatchObject({ dejaFusionnes: 2, lots: [{ label: "var-3" }], conflits: [], rejeu: { ok: true }, tronc: { depuis: "derniere-fusion", lotsDepuisBifurcation: 1 } });
    expect((await envoyer(owner, pid, "t4", 5, [{ type: "objet.modifier", params: { id: nouveau, params: { hauteur: m(3.3) } } }])).status).toBe(200);
    essai = (await owner.get(`/projects/${pid}/atelier/variantes/${vid}/fusion`)).body;
    expect(essai.conflits.map((c: { objetId: string }) => c.objetId)).toEqual([nouveau]);
    const second = await owner.post(`/projects/${pid}/atelier/variantes/${vid}/fusion`).send({ baseRevision: 6, strategie: "variante-prioritaire" });
    expect(second.status).toBe(200);
    expect(second.body).toMatchObject({ revision: 7, lots: 1 });
    const apres = (await modele(owner, pid)).modele;
    expect(apres.objets[nouveau].params.hauteur.value).toBe(2.6);
    expect(apres.objets["m1"].params.hauteur.value).toBe(3.1);
    // Mise à jour de la variante depuis le tronc (D-136) : seuls les lots du tronc absents de la variante (t2, t3, t4
    // n'y sont pas ; var-1..3 y sont nés) sont repris ; une fusion suivante les sait déjà présents.
    // Lot propre à la variante (pas encore fusionné) sur m1, que le tronc a aussi modifié (t3) : conflit.
    expect((await envoyer(owner, vid, "var-4", (await modele(owner, vid)).revision, [{ type: "objet.modifier", params: { id: "m1", params: { epaisseur: m(0.22) } } }])).status).toBe(200);
    const vRev = (await modele(owner, vid)).revision as number;
    let maj = (await owner.get(`/projects/${pid}/atelier/variantes/${vid}/mise-a-jour`)).body;
    expect(maj.lots.map((l: { label: string }) => l.label)).toEqual(["t2", "t3", "t4"]);
    expect(maj.rejeu).toEqual({ ok: true });
    expect(maj.variante.lotsPropres).toBe(1);
    expect(maj.conflits.map((c: { objetId: string }) => c.objetId)).toEqual(["m1"]);
    expect((await owner.post(`/projects/${pid}/atelier/variantes/${vid}/mise-a-jour`).send({ baseRevision: vRev })).status).toBe(409);
    const prise = await owner.post(`/projects/${pid}/atelier/variantes/${vid}/mise-a-jour`).send({ baseRevision: vRev, strategie: "tronc-prioritaire" });
    expect(prise.status).toBe(200);
    expect(prise.body).toMatchObject({ lots: 3, revision: vRev + 3 });
    const vApres = (await modele(owner, vid)).modele;
    expect(vApres.objets["m1"].params.hauteur.value).toBe(3.1);
    expect((await owner.get(`/projects/${vid}/atelier/variantes`)).body.tronc.syncRevision).toBe(7);
    maj = (await owner.get(`/projects/${pid}/atelier/variantes/${vid}/mise-a-jour`)).body;
    expect(maj.lots).toEqual([]);
    expect((await owner.post(`/projects/${pid}/atelier/variantes/${vid}/mise-a-jour`).send({ baseRevision: vRev + 3 })).body.motif).toBe("rien-a-reprendre");
    // La fusion suivante ne rejoue pas les lots repris du tronc : seulement var-4.
    expect((await owner.get(`/projects/${pid}/atelier/variantes/${vid}/fusion`)).body.lots.map((l: { label: string }) => l.label)).toEqual(["var-4"]);
    expect(vApres.objets["m1"].params.epaisseur.value).toBe(0.22);
    // Un étranger ne voit pas la variante.
    const etranger = await registerAndLogin("variante-etranger@example.com");
    expect((await etranger.get(`/projects/${pid}/atelier/variantes/${vid}/fusion`)).status).toBe(404);
  });

  it("publication figée (T12) : version, catalogues et documents retrouvés exactement ; restaurable après des modifications", async () => {
    const client = await registerAndLogin("publication@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const pid = (await client.post(`/projects/${imported.body.id as string}/copies`).send({ name: "P.118 publication" })).body.id as string; // la référence refuse toute écriture du modèle (D-194)
    const avant = (await modele(client, pid)).modele;
    const pub = await client.post(`/projects/${pid}/atelier/publications`).send({ nom: "Permis de construire" });
    expect(pub.status).toBe(201);
    expect(pub.body).toMatchObject({ nom: "Permis de construire", revision: 1, catalogues: { contratCommandes: CONTRAT, schemaIfc: "IFC4X3_ADD2" } });
    const kinds = (pub.body.documents as { kind: string }[]).map((d) => d.kind);
    expect(kinds).toEqual(expect.arrayContaining(["atelier-ifc", "atelier-quantites", "atelier-tableau-pieces"]));
    const detail = (await client.get(`/projects/${pid}/atelier/publications/${pub.body.id}`)).body;
    expect(detail).toMatchObject({ revision: 1, version: { revision: 1 }, ecarts: [] });
    // Chaque fichier est restitué tel qu'il a été figé (SHA-256 du contenu = identifiant du volume).
    const crypto = await import("node:crypto");
    for (const d of detail.documents as { volumeId: string; kind: string }[]) {
      const f = await client.get(`/projects/${pid}/atelier/publications/${pub.body.id}/fichiers/${d.volumeId}`).buffer(true).parse((res, cb) => {
        const parts: Buffer[] = [];
        res.on("data", (c: Buffer) => parts.push(c));
        res.on("end", () => cb(null, Buffer.concat(parts)));
      });
      expect(f.status).toBe(200);
      expect(crypto.createHash("sha256").update(f.body as Buffer).digest("hex")).toBe(d.volumeId);
    }
    // Le tableau des pièces publié est celui que le catalogue produit à la même révision.
    const csvPublie = detail.documents.find((d: { kind: string }) => d.kind === "atelier-tableau-pieces");
    const csvCatalogue = await client.get(`/projects/${pid}/documents/atelier/tableaux/pieces.csv`);
    expect(crypto.createHash("sha256").update(csvCatalogue.text).digest("hex")).toBe(csvPublie.volumeId);
    // La conception continue ; la publication se restaure avec sa version.
    const premierMur = Object.keys(avant.objets).find((k) => avant.objets[k].classe === "mur")!;
    expect((await envoyer(client, pid, "apres-pub", 1, [{ type: "objet.supprimer", params: { id: premierMur, avecHeberges: true } }])).status).toBe(200);
    const rest = await client.post(`/projects/${pid}/atelier/publications/${pub.body.id}/restaurer`).send({ requestId: "rest-pub", baseRevision: 2 });
    expect(rest.status).toBe(200);
    expect(rest.body).toMatchObject({ revision: 3, publication: pub.body.id, ecartsCatalogues: [] });
    expect((await modele(client, pid)).modele.objets).toEqual(avant.objets);
    expect((await client.get(`/projects/${pid}/atelier/publications`)).body.publications).toHaveLength(1);
  }, 60_000);

  it("verrous logiques fins : objet et niveau réservés refusent les lots d'un autre compte (423), levés par l'auteur ou le propriétaire", async () => {
    const owner = await registerAndLogin("verrous@example.com");
    const pid = await projetVide(owner);
    expect((await envoyer(owner, pid, "l1", 0, [niveau, mur("m1"), mur("m2", 6)])).status).toBe(200);
    const editeur = await registerAndLogin("verrous-editeur@example.com");
    expect((await partager(owner, pid, "verrous-editeur@example.com", "editeur")).status).toBe(201);
    expect((await owner.post(`/projects/${pid}/atelier/verrous`).send({ cles: ["m1"], motif: "Reprise structurelle" })).status).toBe(201);
    expect((await owner.post(`/projects/${pid}/atelier/verrous`).send({ cles: ["inconnu"] })).status).toBe(404);
    const refus = await envoyer(editeur, pid, "e1", 1, [{ type: "objet.modifier", params: { id: "m1", params: { epaisseur: m(0.3) } } }]);
    expect(refus.status).toBe(423);
    expect(refus.body).toMatchObject({ erreur: "verrou", verrous: [{ cle: "m1", auteur: "verrous@example.com", motif: "Reprise structurelle" }] });
    expect((await envoyer(editeur, pid, "e2", 1, [{ type: "objet.modifier", params: { id: "m2", params: { epaisseur: m(0.3) } } }])).status).toBe(200);
    expect((await envoyer(owner, pid, "o1", 2, [{ type: "objet.modifier", params: { id: "m1", params: { epaisseur: m(0.25) } } }])).status).toBe(200);
    expect((await editeur.post(`/projects/${pid}/atelier/verrous`).send({ cles: ["m1"] })).status).toBe(423);
    expect((await editeur.delete(`/projects/${pid}/atelier/verrous/m1`)).status).toBe(403);
    // Niveau entier : aucun objet créé ni modifié dessus par autrui.
    expect((await editeur.post(`/projects/${pid}/atelier/verrous`).send({ cles: ["niveau:rdc"], minutes: 5 })).status).toBe(201);
    expect((await envoyer(owner, pid, "o2", 3, [mur("m3", 12)])).status).toBe(423);
    const liste = (await owner.get(`/projects/${pid}/atelier/verrous`)).body.verrous;
    expect(liste.map((v: { cle: string; moi: boolean }) => [v.cle, v.moi])).toEqual([["m1", true], ["niveau:rdc", false]]);
    expect((await owner.delete(`/projects/${pid}/atelier/verrous/niveau%3Ardc`)).status).toBe(204);
    expect((await envoyer(owner, pid, "o3", 3, [mur("m3", 12)])).status).toBe(200);
    expect((await owner.get(`/projects/${pid}/atelier/collisions`)).body.collisions).toEqual([]);
  });
});

describe("automatisation et assistant (lot 8, T19)", () => {
  const script = (client: ReturnType<typeof request.agent>, pid: string, action: "essai" | "executer", body: Record<string, unknown>) => client.post(`/projects/${pid}/atelier/scripts/trame-poteaux/${action}`).send(body);
  const trame = { niveauId: "rdc", nx: 3, ny: 2, px: 5, py: 4, hauteur: 3 };

  it("un script de trame de poteaux passe par les mêmes commandes et les mêmes refus qu'un utilisateur", async () => {
    const owner = await registerAndLogin("script@example.com");
    const pid = await projetVide(owner);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("s0", 0, [niveau]))).status).toBe(200);
    // Essai : aperçu, rien d'écrit.
    const essai = await script(owner, pid, "essai", { parametres: trame });
    expect(essai.status).toBe(200);
    expect(essai.body.commandes).toHaveLength(6);
    expect(essai.body.effets.crees).toHaveLength(6);
    expect((await owner.get(`/projects/${pid}`)).body.modelRevision).toBe(1);
    // Exécution : un lot ordinaire, journalisé sous le nom du script.
    const ex = await script(owner, pid, "executer", { parametres: trame, requestId: "trame-1", baseRevision: 1 });
    expect(ex.status).toBe(200);
    expect(ex.body).toMatchObject({ revision: 2, script: { id: "trame-poteaux", version: 1 } });
    const journal = (await owner.get(`/projects/${pid}/atelier/journal`)).body.entrees;
    expect(journal.at(-1)).toMatchObject({ label: "Script « Trame de poteaux » v1", resultRevision: 2 });
    // Les mêmes commandes envoyées à la main (même requestId) donnent exactement les mêmes objets.
    const autre = await projetVide(owner);
    expect((await owner.post(`/projects/${autre}/atelier/commands`).send(enveloppe("s0", 0, [niveau]))).status).toBe(200);
    expect((await owner.post(`/projects/${autre}/atelier/commands`).send(enveloppe("trame-1", 1, essai.body.commandes))).status).toBe(200);
    const objets = async (p: string) => (await owner.get(`/projects/${p}/atelier/model`)).body.modele.objets;
    expect(await objets(autre)).toEqual(await objets(pid));
    // Mêmes refus : révision périmée (409), niveau verrouillé par autrui (423), lecteur (403), paramètre invalide (400).
    expect((await script(owner, pid, "executer", { parametres: trame, requestId: "trame-2", baseRevision: 1 })).status).toBe(409);
    const editeur = await registerAndLogin("script-editeur@example.com");
    expect((await partager(owner, pid, "script-editeur@example.com", "editeur")).status).toBe(201);
    expect((await editeur.post(`/projects/${pid}/atelier/verrous`).send({ cles: ["niveau:rdc"] })).status).toBe(201);
    const verrou = await script(owner, pid, "executer", { parametres: { ...trame, ox: 30 }, requestId: "trame-3", baseRevision: 2 });
    expect(verrou.status).toBe(423);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("main-3", 2, [{ type: "poteau.creer", params: { niveauId: "rdc", point: pt(40, 0), formeId: "rectangle", largeur: m(0.3), profondeur: m(0.3), hauteur: m(3) } }]))).status).toBe(423);
    const lecteur = await registerAndLogin("script-lecteur@example.com");
    expect((await partager(owner, pid, "script-lecteur@example.com", "lecteur")).status).toBe(201);
    expect((await script(lecteur, pid, "executer", { parametres: trame, requestId: "trame-4", baseRevision: 2 })).status).toBe(403);
    const sansHauteur = await script(owner, pid, "essai", { parametres: { niveauId: "rdc" } });
    expect(sansHauteur.status).toBe(400);
    expect(sansHauteur.body.details[0].message).toMatch(/Hauteur.*requis/);
  });

  it("bibliothèque versionnée : un script du projet est enregistré en versions immuables ; les identifiants intégrés sont réservés", async () => {
    const owner = await registerAndLogin("biblio@example.com");
    const pid = await projetVide(owner);
    const s = { id: "reperes", nom: "Repères", parametres: [{ nom: "n", type: "entier", min: 1, max: 5 }], pour: [{ variable: "i", de: 1, a: "n" }], commandes: [{ type: "texte.creer", params: { niveauId: "rdc", position: { x: "=i * 2", y: 0, frame: "local", unit: "m" }, texte: "R{i}" } }] };
    expect((await owner.post(`/projects/${pid}/atelier/scripts`).send({ script: s })).body.version).toBe(1);
    expect((await owner.post(`/projects/${pid}/atelier/scripts`).send({ script: { ...s, nom: "Repères numérotés" } })).body.version).toBe(2);
    expect((await owner.get(`/projects/${pid}/atelier/scripts/reperes/versions`)).body.versions.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    const liste = (await owner.get(`/projects/${pid}/atelier/scripts`)).body;
    expect(liste.integres.map((x: { id: string }) => x.id)).toEqual(["trame-poteaux", "enceinte-rectangulaire", "plans-par-niveau"]);
    expect(liste.projet).toMatchObject([{ id: "reperes", nom: "Repères numérotés", version: 2, versions: 2 }]);
    expect((await owner.post(`/projects/${pid}/atelier/scripts`).send({ script: { ...s, id: "trame-poteaux" } })).status).toBe(409);
    expect((await owner.post(`/projects/${pid}/atelier/scripts`).send({ script: { ...s, commandes: [{ type: "interne.restaurer", params: {} }] } })).status).toBe(400);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("b0", 0, [niveau]))).status).toBe(200);
    const ex = await owner.post(`/projects/${pid}/atelier/scripts/reperes/executer`).send({ parametres: { n: 3 }, version: 1, requestId: "rep-1", baseRevision: 1 });
    expect(ex.status).toBe(200);
    expect(Object.values((await owner.get(`/projects/${pid}/atelier/model`)).body.modele.objets as Record<string, { params: { texte: string } }>).map((o) => o.params.texte).sort()).toEqual(["R1", "R2", "R3"]);
  });

  it("assistant : une proposition n'écrit rien sans accord ; accord → exécution validée ; refus ; cache des séquences validées", async () => {
    const client = await registerAndLogin("assistant@example.com");
    const imported = await client.post("/examples/p118-exemple-complet/import");
    const ref = imported.body.id as string;
    const pid = (await client.post(`/projects/${ref}/copies`).send({ name: "Assistant" })).body.id as string;
    const rev0 = (await client.get(`/projects/${pid}`)).body.modelRevision as number;
    const p = await client.post(`/projects/${pid}/atelier/assistant/propositions`).send({ intention: "Feuilles et quantités" });
    expect(p.status).toBe(201);
    expect(p.body).toMatchObject({ statut: "proposee", regle: "feuilles-quantites", generateur: "regles-fadi/1", fournisseur: null, depuisCache: false });
    expect(p.body.hypotheses.length).toBeGreaterThan(0);
    expect(p.body.iterations.length).toBeLessThanOrEqual(3);
    expect((await client.get(`/projects/${pid}`)).body.modelRevision).toBe(rev0);
    const acc = await client.post(`/projects/${pid}/atelier/assistant/propositions/${p.body.id}/accepter`).send({ requestId: "acc-1", baseRevision: rev0 });
    expect(acc.status).toBe(200);
    expect(acc.body.revision).toBe(rev0 + 1);
    const defs = Object.values((await client.get(`/projects/${pid}/atelier/model`)).body.modele.definitions as Record<string, { classe: string }>);
    expect(defs.filter((d) => d.classe === "vue")).toHaveLength(6);
    expect((await client.post(`/projects/${pid}/atelier/assistant/propositions/${p.body.id}/accepter`).send({ requestId: "acc-2", baseRevision: rev0 + 1 })).status).toBe(409);
    // Même intention : la séquence en cache n'est plus applicable (plans déjà créés) ; les règles ne proposent plus rien.
    const p2 = (await client.post(`/projects/${pid}/atelier/assistant/propositions`).send({ intention: "feuilles ET quantites" })).body;
    expect(p2).toMatchObject({ statut: "proposee", depuisCache: false, commandes: [] });
    // Trame de poteaux : refusée, puis acceptée, puis resservie depuis le cache.
    const t1 = (await client.post(`/projects/${pid}/atelier/assistant/propositions`).send({ intention: "trame de poteaux 2 x 2 tous les 4 m hauteur 3", niveauId: "rdc" })).body;
    expect(t1.statut).toBe("proposee");
    expect((await client.post(`/projects/${pid}/atelier/assistant/propositions/${t1.id}/refuser`)).body.statut).toBe("refusee");
    expect((await client.post(`/projects/${pid}/atelier/assistant/propositions/${t1.id}/accepter`).send({ requestId: "acc-3", baseRevision: rev0 + 1 })).status).toBe(409);
    const t2 = (await client.post(`/projects/${pid}/atelier/assistant/propositions`).send({ intention: "trame de poteaux 2 x 2 tous les 4 m hauteur 3", niveauId: "rdc" })).body;
    expect((await client.post(`/projects/${pid}/atelier/assistant/propositions/${t2.id}/accepter`).send({ requestId: "acc-4", baseRevision: rev0 + 1 })).status).toBe(200);
    const t3 = (await client.post(`/projects/${pid}/atelier/assistant/propositions`).send({ intention: "Trame de poteaux 2 × 2 tous les 4 m hauteur 3", niveauId: "rdc" })).body;
    expect(t3).toMatchObject({ statut: "proposee", depuisCache: true });
    expect(t3.commandes).toEqual(t2.commandes);
    expect((await client.get(`/projects/${pid}/atelier/assistant/propositions`)).body.propositions.map((x: { statut: string }) => x.statut)).toEqual(["proposee", "acceptee", "refusee", "proposee", "acceptee"]);
    // Depuis Harmonie, sans fournisseur : les réserves du bilan annotées sur les objets concernés.
    const h = (await client.post(`/projects/${pid}/atelier/assistant/propositions`).send({ intention: "Annoter les réserves Harmonie" })).body;
    expect(h).toMatchObject({ statut: "proposee", regle: "reserves-harmonie" });
    expect(h.explication).toMatch(/réserve/);
  }, 60_000);
});

describe("essais de l'Architecture V4 §12 (lot 9)", () => {
  it("calcul ancien terminé tardivement : une production de la révision n livrée après n + 1 reste rattachée à n, périmée, sans écraser une production plus récente", async () => {
    const { recordProducedDocument } = await import("../lib/documents.js");
    const client = await registerAndLogin("tardif@example.com");
    const pid = await projetVide(client);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("t1", 0, [niveau, mur("m1")]))).status).toBe(200);
    const docs1 = (await client.get(`/projects/${pid}/documents`)).body.documents as { kind: string; label: string; fileName: string; stepNumber: number | null; current: { modelRevision: number; inputHash: string }; freshness: string | null; produced: { modelRevision: number } | null }[];
    const murs1 = docs1.find((d) => d.kind === "atelier-tableau-murs")!;
    expect(murs1.current.modelRevision).toBe(1);
    // Le calcul commence à la révision 1 ; pendant ce temps, une commande produit la révision 2.
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("t2", 1, [mur("m2", 6)]))).status).toBe(200);
    // Livraison tardive : la production porte la révision et l'empreinte de son départ.
    await recordProducedDocument((await import("../db/client.js")).db, pid, { kind: murs1.kind, label: murs1.label, fileName: murs1.fileName, modelRevision: 1, inputHash: murs1.current.inputHash, stepNumber: murs1.stepNumber }, new Date());
    let murs = ((await client.get(`/projects/${pid}/documents`)).body.documents as typeof docs1).find((d) => d.kind === "atelier-tableau-murs")!;
    expect(murs).toMatchObject({ produced: { modelRevision: 1 }, freshness: "perime", current: { modelRevision: 2 } });
    // Production à jour (révision 2), puis une autre livraison tardive de la révision 1 : la plus récente reste.
    expect((await client.get(`/projects/${pid}/documents/atelier/tableaux/murs.csv`)).status).toBe(200);
    await recordProducedDocument((await import("../db/client.js")).db, pid, { kind: murs1.kind, label: murs1.label, fileName: murs1.fileName, modelRevision: 1, inputHash: murs1.current.inputHash, stepNumber: murs1.stepNumber }, new Date());
    murs = ((await client.get(`/projects/${pid}/documents`)).body.documents as typeof docs1).find((d) => d.kind === "atelier-tableau-murs")!;
    expect(murs).toMatchObject({ produced: { modelRevision: 2 }, freshness: "a-jour" });
  });
});

describe("compléments : historique d'un objet, réutilisation de modèle", () => {
  it("historique d'un objet : créé, modifié, supprimé (avec ses successeurs), dans l'ordre, avec l'auteur", async () => {
    const client = await registerAndLogin("historique@example.com");
    const pid = await projetVide(client);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("h1", 0, [niveau, mur("m1", 6)]))).status).toBe(200);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("h2", 1, [{ type: "objet.modifier", params: { id: "m1", params: { epaisseur: m(0.3) } } }]))).status).toBe(200);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("h3", 2, [{ type: "mur.scinder", params: { id: "m1", t: 0.5 } }]))).status).toBe(200);
    const h = (await client.get(`/projects/${pid}/atelier/objets/m1/historique`)).body;
    expect(h.existe).toBe(false);
    expect(h.entrees.map((e: { action: string; revision: number }) => [e.action, e.revision])).toEqual([["cree", 1], ["modifie", 2], ["supprime", 3]]);
    expect(h.entrees[2].successeurs).toHaveLength(2);
    expect(h.entrees[0].auteur).toBe("historique@example.com");
    const etranger = await registerAndLogin("historique-etranger@example.com");
    expect((await etranger.get(`/projects/${pid}/atelier/objets/m1/historique`)).status).toBe(404);
  });

  it("verrous d'objet et de groupe (D-052) : persistés, relus, et opposés aux lots suivants", async () => {
    const client = await registerAndLogin("verrous-objets@example.com");
    const pid = await projetVide(client);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("v1", 0, [niveau, mur("m1", 6), { type: "mur.tracer", params: { id: "m2", niveauId: "rdc", a: pt(0, 5), b: pt(4, 5), epaisseur: m(0.2), hauteur: m(3.2) } }]))).status).toBe(200);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("v2", 1, [{ type: "objet.verrouiller", params: { ids: ["m1"] } }, { type: "groupe.creer", params: { id: "g", nom: "G" }, cibles: ["m2"] }, { type: "groupe.modifier", params: { id: "g", verrouille: true } }]))).status).toBe(200);
    const modele = (await client.get(`/projects/${pid}/atelier/model`)).body.modele;
    expect(modele.objets.m1.verrouille).toBe(true);
    expect("verrouille" in modele.objets.m2).toBe(false);
    expect(modele.groupes.g).toEqual({ id: "g", nom: "G", verrouille: true });
    const refus = await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("v3", 2, [{ type: "transformer.deplacer", params: { dx: 1, dy: 0 }, cibles: ["m2"] }]));
    expect(refus.status).toBe(409);
    expect(JSON.stringify(refus.body)).toMatch(/groupe verrouillé/);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("v4", 2, [{ type: "objet.verrouiller", params: { ids: ["m1"], verrouille: false } }]))).status).toBe(200);
    expect("verrouille" in (await client.get(`/projects/${pid}/atelier/model`)).body.modele.objets.m1).toBe(false);
  });

  it("commentaires attachés à une entrée du journal (D-055) : fil par révision, réponses rattachées, révision inconnue refusée", async () => {
    const client = await registerAndLogin("journal-commentaires@example.com");
    const pid = await projetVide(client);
    expect((await client.post(`/projects/${pid}/atelier/commands`).send(enveloppe("jc1", 0, [niveau, mur("m1", 6)]))).status).toBe(200);
    const c1 = await client.post(`/projects/${pid}/collaboration/comments`).send({ body: "Mur à vérifier avec le BET", atelierRevision: 1 });
    expect(c1.status).toBe(201);
    expect(c1.body).toMatchObject({ atelierRevision: 1, stepNumber: null, parentId: null });
    const r1 = await client.post(`/projects/${pid}/collaboration/comments`).send({ body: "Vu", parentId: c1.body.id });
    expect(r1.body).toMatchObject({ atelierRevision: 1, parentId: c1.body.id });
    expect((await client.post(`/projects/${pid}/collaboration/comments`).send({ body: "Hors fil", stepNumber: 3 })).status).toBe(201);
    const fil = (await client.get(`/projects/${pid}/collaboration/comments?revision=1`)).body;
    expect(fil.map((c: { body: string }) => c.body)).toEqual(["Mur à vérifier avec le BET", "Vu"]);
    expect((await client.post(`/projects/${pid}/collaboration/comments`).send({ body: "?", atelierRevision: 99 })).status).toBe(404);
  });

  it("reprise depuis un autre projet : aperçu sans écriture, exécution en une révision, source modifiée entre-temps → 409, source illisible → 404", async () => {
    const client = await registerAndLogin("reprise@example.com");
    const reference = (await client.post("/examples/p118-exemple-complet/import")).body.id as string;
    const source = (await client.post(`/projects/${reference}/copies`).send({ name: "P.118 source" })).body.id as string; // modifiée plus bas : la référence refuse toute écriture (D-194)
    const cible = await projetVide(client);
    expect((await client.post(`/projects/${cible}/atelier/commands`).send(enveloppe("c0", 0, [niveau]))).status).toBe(200);
    const corps = { source: { projectId: source }, options: { familles: ["architecture"], niveaux: ["rdc"] } };
    const apercu = await client.post(`/projects/${cible}/atelier/reprise/apercu`).send(corps);
    expect(apercu.status).toBe(200);
    expect(apercu.body.rapport.niveaux).toEqual([{ source: "RDC", cible: "RDC", action: "apparie" }]);
    expect(apercu.body.ajouts.objets).toBeGreaterThan(0);
    expect((await client.get(`/projects/${cible}`)).body.modelRevision).toBe(1);
    const ok = await client.post(`/projects/${cible}/atelier/reprise`).send({ ...corps, empreinteSource: apercu.body.rapport.source.empreinte, requestId: "rep-1", baseRevision: 1 });
    expect(ok.status).toBe(200);
    expect(ok.body.revision).toBe(2);
    const modele = (await client.get(`/projects/${cible}/atelier/model`)).body.modele;
    expect(Object.keys(modele.objets).length).toBe(apercu.body.ajouts.objets);
    expect(Object.values(modele.objets as Record<string, { proprietes: Record<string, { provenance: string }> }>).every((o) => o.proprietes["reprise:origine"]?.provenance === "import")).toBe(true);
    // Source modifiée entre l'aperçu et la validation.
    const apercu2 = (await client.post(`/projects/${cible}/atelier/reprise/apercu`).send({ ...corps, options: { familles: ["espaces"], niveaux: ["rdc"] } })).body;
    const murSource = Object.keys((await client.get(`/projects/${source}/atelier/model`)).body.modele.objets).find((k) => k.includes("rdc-W"))!;
    expect((await client.post(`/projects/${source}/atelier/commands`).send(enveloppe("s1", 1, [{ type: "objet.modifier", params: { id: murSource, params: { epaisseur: m(0.31) } } }]))).status).toBe(200);
    expect((await client.post(`/projects/${cible}/atelier/reprise`).send({ source: { projectId: source }, options: { familles: ["espaces"], niveaux: ["rdc"] }, empreinteSource: apercu2.rapport.source.empreinte, requestId: "rep-2", baseRevision: 2 })).status).toBe(409);
    // Projet bibliothèque (définitions seules, aucun objet) : repris comme bibliothèque partagée.
    const biblio = await projetVide(client);
    expect((await client.post(`/projects/${biblio}/atelier/commands`).send(enveloppe("bib0", 0, [{ type: "type.definir", params: { id: "ext", classe: "mur", nom: "Mur extérieur bibliothèque" } }]))).status).toBe(200);
    const apercuBib = await client.post(`/projects/${cible}/atelier/reprise/apercu`).send({ source: { projectId: biblio }, options: { familles: ["definitions"] } });
    expect(apercuBib.status).toBe(200);
    expect(apercuBib.body.ajouts.definitions).toBe(1);
    const etranger = await registerAndLogin("reprise-etranger@example.com");
    const sienne = await projetVide(etranger);
    expect((await etranger.post(`/projects/${sienne}/atelier/reprise/apercu`).send(corps)).status).toBe(404);
  }, 60_000);

  it("références externes : rattacher une publication d'un autre projet, état et traits, publication plus récente, mise à jour, cycles et droits", async () => {
    const client = await registerAndLogin("refext@example.com");
    const a = await projetVide(client);
    const b = await projetVide(client);
    expect((await client.post(`/projects/${a}/atelier/commands`).send(enveloppe("a0", 0, [niveau]))).status).toBe(200);
    expect((await client.post(`/projects/${b}/atelier/commands`).send(enveloppe("b0", 0, [niveau, mur("mb", 5)]))).status).toBe(200);
    const pub1 = (await client.post(`/projects/${b}/atelier/publications`).send({ nom: "B v1" })).body;
    expect((await client.get(`/projects/${b}/atelier/publications/${pub1.id}`)).body.niveaux).toEqual([{ id: "rdc", nom: "RDC" }]);
    const rattacher = (id: string, pub: { id: string; revision: number; empreinte: string }, extra: Record<string, unknown> = {}) => ({
      type: "refexterne.rattacher",
      params: { id, nom: "Voisin B", projetSourceId: b, publicationId: pub.id, revisionSource: pub.revision, empreinteSource: pub.empreinte, niveauSourceId: "rdc", niveauId: "rdc", position: pt(10, 0), angle: { value: 90, unit: "deg" }, calqueId: null, ...extra },
    });
    // Empreinte fausse, niveau source absent, projet lui-même : refusés.
    expect((await client.post(`/projects/${a}/atelier/commands`).send(enveloppe("r0", 1, [rattacher("ref-b", { ...pub1, empreinte: "x" })]))).status).toBe(409);
    expect((await client.post(`/projects/${a}/atelier/commands`).send(enveloppe("r0b", 1, [rattacher("ref-b", pub1, { niveauSourceId: "zz" })]))).status).toBe(409);
    expect((await client.post(`/projects/${a}/atelier/commands`).send(enveloppe("r0c", 1, [rattacher("ref-b", pub1, { projetSourceId: a })]))).body.motif).toBe("reference-circulaire");
    expect((await client.post(`/projects/${a}/atelier/commands`).send(enveloppe("r1", 1, [rattacher("ref-b", pub1)]))).status).toBe(200);
    let refs = (await client.get(`/projects/${a}/atelier/references-externes`)).body.references;
    expect(refs).toHaveLength(1);
    expect(refs[0].etat).toBe("a-jour");
    expect(refs[0].representation.traits.length).toBeGreaterThan(0);
    // Rotation de 90° puis translation (10 ; 0) : le mur de B (x de 0 à 5) devient vertical en x ≈ 10.
    expect(refs[0].representation.traits.every((t: { a: { x: number } }) => Math.abs(t.a.x - 10) < 0.2)).toBe(true);
    // Rien n'est copié : le modèle de A n'a aucun objet.
    expect(Object.keys((await client.get(`/projects/${a}/atelier/model`)).body.modele.objets)).toHaveLength(0);
    // Nouvelle publication de B → « plus récente », différences consultables avant d'épingler.
    expect((await client.post(`/projects/${b}/atelier/commands`).send(enveloppe("b1", 1, [mur("mb2", 3)]))).status).toBe(200);
    const pub2 = (await client.post(`/projects/${b}/atelier/publications`).send({ nom: "B v2" })).body;
    refs = (await client.get(`/projects/${a}/atelier/references-externes?traits=non`)).body.references;
    expect(refs[0].etat).toBe("plus-recente");
    expect(refs[0].representation).toBeNull();
    const maj = (await client.get(`/projects/${a}/atelier/references-externes/ref-b/mise-a-jour`)).body;
    expect(maj.differences.ajoutes).toBe(1);
    expect(maj.representation.change).toBe(true);
    expect((await client.post(`/projects/${a}/atelier/commands`).send(enveloppe("r2", 2, [rattacher("ref-b", pub2)]))).status).toBe(200);
    expect((await client.get(`/projects/${a}/atelier/references-externes`)).body.references[0].etat).toBe("a-jour");
    // Cycle par chaîne : A publie (avec sa référence vers B) ; B ne peut pas référencer cette publication.
    const pubA = (await client.post(`/projects/${a}/atelier/publications`).send({ nom: "A v1" })).body;
    const cycle = await client.post(`/projects/${b}/atelier/commands`).send(enveloppe("bc", 2, [{ type: "refexterne.rattacher", params: { nom: "A", projetSourceId: a, publicationId: pubA.id, revisionSource: pubA.revision, empreinteSource: pubA.empreinte, niveauSourceId: "rdc", niveauId: "rdc", position: pt(0, 0), calqueId: null } }]));
    expect(cycle.status).toBe(409);
    expect(cycle.body.motif).toBe("reference-circulaire");
    // Un compte qui ne lit pas B ne peut ni rattacher ni voir la représentation.
    const etranger = await registerAndLogin("refext-etranger@example.com");
    const sien = await projetVide(etranger);
    expect((await etranger.post(`/projects/${sien}/atelier/commands`).send(enveloppe("e0", 0, [niveau, rattacher("x", pub2)]))).status).toBe(404);
    // Documents : le plan du niveau dessine la référence avec les droits du demandeur.
    expect((await client.post(`/projects/${a}/atelier/commands`).send(enveloppe("v1", 3, [{ type: "vue.creer", params: { id: "va", type: "plan", titre: "Rez A", echelle: 100, niveauId: "rdc" } }]))).status).toBe(200);
    const brut = (r: request.Test) => r.buffer(true).parse((res, cb) => { let d = ""; res.setEncoding("utf8"); res.on("data", (c: string) => (d += c)); res.on("end", () => cb(null, d)); });
    const svg = await brut(client.get(`/projects/${a}/documents/atelier/vues/va.svg`));
    expect(svg.status).toBe(200);
    expect(String(svg.body)).toContain("<line");
    const etrangerB = await registerAndLogin("refext-membre@example.com");
    const membre = await partager(client, a, "refext-membre@example.com", "lecteur");
    expect(membre.status).toBe(201);
    // Écart E2 : un nouveau lecteur n'exporte pas ; le propriétaire lui accorde l'export pour produire la vue.
    expect((await client.patch(`/projects/${a}/members/${membre.body.userId}`).send({ canExport: true })).status).toBe(200);
    // Un membre de A qui ne lit pas B : la vue se produit, la référence n'est pas dessinée (moins de traits).
    const svgMembre = await brut(etrangerB.get(`/projects/${a}/documents/atelier/vues/va.svg`));
    expect(svgMembre.status).toBe(200);
    expect((String(svgMembre.body).match(/<line/g) ?? []).length).toBeLessThan((String(svg.body).match(/<line/g) ?? []).length);
    // Publication écrite sous un contrat antérieur encore accepté : lue comme les autres.
    for (const ancien of ["atelier-commands/1", "atelier-commands/2"]) {
      await pool.query("UPDATE atelier_publications SET catalogues = catalogues || jsonb_build_object('contratCommandes', $2::text) WHERE id = $1", [pub2.id, ancien]);
      const lue = (await client.get(`/projects/${a}/atelier/references-externes`)).body.references[0];
      expect(lue.etat).toBe("a-jour");
      expect(lue.representation).not.toBeNull();
    }
    // Publication écrite sous un contrat plus récent : « non lisible », conservée, jamais redessinée ; rattachement refusé.
    await pool.query("UPDATE atelier_publications SET catalogues = catalogues || '{\"contratCommandes\":\"atelier-commands/9\"}'::jsonb WHERE id = $1", [pub2.id]);
    const nl = (await client.get(`/projects/${a}/atelier/references-externes`)).body.references[0];
    expect(nl).toMatchObject({ etat: "non-lisible", representation: null });
    const refusNl = await client.post(`/projects/${a}/atelier/commands`).send(enveloppe("r-nl", 4, [rattacher("ref-nl", pub2)]));
    expect(refusNl.status).toBe(409);
    expect(refusNl.body.motif).toBe("non-lisible");
    // Réparer (D-031) : repointer explicitement la référence non lisible vers une publication lisible ; calage gardé.
    const repare = await client.post(`/projects/${a}/atelier/commands`).send(enveloppe("r-rep", 4, [{ type: "refexterne.rattacher", params: { id: "ref-b", reparer: true, projetSourceId: b, publicationId: pub1.id, revisionSource: pub1.revision, empreinteSource: pub1.empreinte, niveauSourceId: "rdc" } }]));
    expect(repare.status).toBe(200);
    const reparee = (await client.get(`/projects/${a}/atelier/references-externes`)).body.references[0];
    expect(reparee.params).toMatchObject({ publicationId: pub1.id, position: { x: 10, y: 0 } });
    expect(reparee.representation).not.toBeNull();
    // Détacher : la référence disparaît, annulable.
    expect((await client.post(`/projects/${a}/atelier/commands`).send(enveloppe("r3", 5, [{ type: "refexterne.detacher", params: { id: "ref-b" } }]))).status).toBe(200);
    expect((await client.get(`/projects/${a}/atelier/references-externes`)).body.references).toHaveLength(0);
  }, 60_000);
});

describe("notifications ciblées (D-081)", () => {
  it("l'auteur d'un objet est notifié quand un autre compte le modifie ; pas pour ses propres modifications", async () => {
    const owner = await registerAndLogin("owner-notif@example.com");
    const editor = await registerAndLogin("editor-notif@example.com");
    const pid = await projetVide(owner);
    expect((await partager(owner, pid, "editor-notif@example.com", "editeur")).status).toBe(201);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("n1", 0, [niveau, mur("m1"), mur("m2", 6)]))).status).toBe(200);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("n2", 1, [{ type: "mur.modifier", params: { id: "m2", params: { hauteur: m(3) } } }], "Moi"))).status).toBe(200);
    expect((await editor.post(`/projects/${pid}/atelier/commands`).send(enveloppe("n3", 2, [{ type: "mur.modifier", params: { id: "m1", params: { epaisseur: m(0.3) } } }], "Épaisseur de m1"))).status).toBe(200);
    const n = (await owner.get("/notifications")).body.items.filter((x: { kind: string }) => x.kind === "modification");
    expect(n).toHaveLength(1);
    expect(n[0].text).toMatch(/editor-notif@example\.com a modifié 1 de vos objets .*Épaisseur de m1.*m1/);
    expect((await editor.get("/notifications")).body.items.filter((x: { kind: string }) => x.kind === "modification")).toHaveLength(0);
  });
});

describe("verrou transmis (D-089)", () => {
  it("l'auteur transmet son verrou à un éditeur, qui en est notifié ; un lecteur est refusé", async () => {
    const owner = await registerAndLogin("owner-verrou@example.com");
    const editor = await registerAndLogin("editor-verrou@example.com");
    await registerAndLogin("lecteur-verrou@example.com");
    const pid = await projetVide(owner);
    expect((await partager(owner, pid, "editor-verrou@example.com", "editeur")).status).toBe(201);
    expect((await partager(owner, pid, "lecteur-verrou@example.com", "lecteur")).status).toBe(201);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("v1", 0, [niveau, mur("m1")]))).status).toBe(200);
    expect((await owner.post(`/projects/${pid}/atelier/verrous`).send({ cles: ["m1"], motif: "reprise" })).status).toBe(201);
    expect((await owner.post(`/projects/${pid}/atelier/verrous/m1/transferer`).send({ email: "lecteur-verrou@example.com" })).status).toBe(422);
    const t = await owner.post(`/projects/${pid}/atelier/verrous/m1/transferer`).send({ email: "editor-verrou@example.com" });
    expect(t.status).toBe(200);
    expect(t.body.auteur).toBe("editor-verrou@example.com");
    const v = (await editor.get(`/projects/${pid}/atelier/verrous`)).body.verrous;
    expect(v[0]).toMatchObject({ cle: "m1", moi: true });
    const n = (await editor.get("/notifications")).body.items.filter((x: { kind: string }) => x.kind === "verrou");
    expect(n[0].text).toMatch(/owner-verrou@example\.com vous a transmis le verrou de m1/);
    expect((await owner.post(`/projects/${pid}/atelier/verrous/m1/transferer`).send({ email: "owner-verrou@example.com" })).status).toBe(200); // le propriétaire peut le reprendre
  });
});

describe("réservation par zone et notifications de prise et de libération (D-143)", () => {
  it("une zone réservée refuse les lots d'autrui qui touchent un objet dedans ; prise et libération notifiées aux autres", async () => {
    const owner = await registerAndLogin("owner-zone@example.com");
    const editor = await registerAndLogin("editor-zone@example.com");
    const pid = await projetVide(owner);
    expect((await partager(owner, pid, "editor-zone@example.com", "editeur")).status).toBe(201);
    const zone = { type: "objet.creer", params: { id: "z1", classe: "zone", niveauId: "rdc", params: { contour: [pt(-1, -1), pt(5, -1), pt(5, 1), pt(-1, 1)], trous: [], nom: "Aile nord" } } };
    const loin = { type: "mur.tracer", params: { id: "m2", niveauId: "rdc", a: pt(0, 10), b: pt(4, 10), epaisseur: m(0.2), hauteur: m(3.2) } };
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("z0", 0, [niveau, mur("m1"), loin, zone]))).status).toBe(200);
    expect((await owner.post(`/projects/${pid}/atelier/verrous`).send({ cles: ["zone:m1"] })).status).toBe(404); // m1 n'est pas une zone
    expect((await owner.post(`/projects/${pid}/atelier/verrous`).send({ cles: ["zone:z1"], motif: "Façade" })).status).toBe(201);
    const refus = await editor.post(`/projects/${pid}/atelier/commands`).send(enveloppe("z1", 1, [{ type: "mur.modifier", params: { id: "m1", params: { hauteur: m(3) } } }]));
    expect(refus.status).toBe(423);
    expect(refus.body.verrous[0]).toMatchObject({ cle: "zone:z1", auteur: "owner-zone@example.com" });
    // Entrer dans la zone est aussi refusé ; un mur hors de la zone reste modifiable.
    expect((await editor.post(`/projects/${pid}/atelier/commands`).send(enveloppe("z2", 1, [{ type: "transformer.deplacer", params: { dx: 0, dy: -10 }, cibles: ["m2"] }]))).status).toBe(423);
    expect((await editor.post(`/projects/${pid}/atelier/commands`).send(enveloppe("z3", 1, [{ type: "mur.modifier", params: { id: "m2", params: { hauteur: m(3) } } }]))).status).toBe(200);
    let n = (await editor.get("/notifications")).body.items.filter((x: { kind: string }) => x.kind === "verrou");
    expect(n[0].text).toMatch(/owner-zone@example\.com a réservé la zone Aile nord dans .* jusqu'à/);
    expect((await owner.delete(`/projects/${pid}/atelier/verrous/zone:z1`)).status).toBe(204);
    n = (await editor.get("/notifications")).body.items.filter((x: { kind: string }) => x.kind === "verrou");
    expect(n[0].text).toMatch(/owner-zone@example\.com a libéré la zone Aile nord/);
    expect((await owner.get("/notifications")).body.items.filter((x: { kind: string }) => x.kind === "verrou")).toHaveLength(0); // pas ses propres verrous
    expect((await editor.post(`/projects/${pid}/atelier/commands`).send(enveloppe("z4", 2, [{ type: "mur.modifier", params: { id: "m1", params: { hauteur: m(3) } } }]))).status).toBe(200);
  });
});

describe("péremption d'un export (D-110)", () => {
  it("l'auteur d'un export est notifié quand un autre compte modifie ensuite le modèle ; pas pour ses propres changements", async () => {
    const owner = await registerAndLogin("owner-perime@example.com");
    const editor = await registerAndLogin("editor-perime@example.com");
    const pid = await projetVide(owner);
    expect((await partager(owner, pid, "editor-perime@example.com", "editeur")).status).toBe(201);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("p1", 0, [niveau, mur("m1")]))).status).toBe(200);
    const ex = await owner.post(`/projects/${pid}/documents/dessins`).set("Content-Type", "application/octet-stream").set("X-File-Name", "quantites.csv").set("X-Export-Kind", "csv").set("X-Model-Revision", String((await owner.get(`/projects/${pid}`)).body.modelRevision)).send(Buffer.from("a;b\n"));
    expect(ex.status).toBe(201);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("p2", 1, [{ type: "mur.modifier", params: { id: "m1", params: { hauteur: m(3) } } }], "Moi"))).status).toBe(200);
    expect((await owner.get("/notifications")).body.items.filter((x: { kind: string }) => x.kind === "peremption")).toHaveLength(0);
    expect((await editor.post(`/projects/${pid}/atelier/commands`).send(enveloppe("p3", 2, [{ type: "mur.modifier", params: { id: "m1", params: { epaisseur: m(0.3) } } }], "Épaisseur"))).status).toBe(200);
    const n = (await owner.get("/notifications")).body.items.filter((x: { kind: string }) => x.kind === "peremption");
    expect(n).toHaveLength(1);
    expect(n[0].text).toMatch(/« quantites\.csv » \(révision 1\) est périmé : editor-perime@example\.com a modifié le modèle .*révision 3.*Épaisseur/);
  });
});

describe("problèmes : classes IFC à vérifier (D-111)", () => {
  it("une classe IFC déclarée hors de l'annexe C est listée dans les problèmes", async () => {
    const owner = await registerAndLogin("owner-annexec@example.com");
    const pid = await projetVide(owner);
    expect((await owner.post(`/projects/${pid}/atelier/commands`).send(enveloppe("c1", 0, [niveau, mur("m1"), { type: "propriete.definir", params: { id: "m1", nom: "classeIfc", valeur: "IfcDoor" } }]))).status).toBe(200);
    const p = (await owner.get(`/projects/${pid}/atelier/problemes`)).body;
    expect(p.classesIfc).toHaveLength(1);
    expect(p.classesIfc[0]).toMatchObject({ objetId: "m1", declaree: "IfcDoor", attendues: ["IfcWall"] });
  });
});

describe("référence protégée : refus serveur (D-016 tranchée, D-194)", () => {
  it("refuse toute écriture du modèle sur la référence importée (403 reference-protegee, rien d'écrit), laisse lire, essayer, copier, et accepte la même écriture sur la copie", async () => {
    const client = await registerAndLogin("reference@example.com");
    const ref = (await client.post("/examples/p118-exemple-complet/import")).body.id as string;
    expect((await client.get(`/projects/${ref}`)).body.exampleMode).toBe("reference");
    const avant = (await client.get(`/projects/${ref}/atelier/model`)).body as { revision: number; modele: { objets: Record<string, unknown> } };
    expect(avant.revision).toBe(1);
    const nbObjets = Object.keys(avant.modele.objets).length;
    const lot = enveloppe("ref-1", 1, [{ type: "mur.tracer", params: { id: "m-ref", niveauId: Object.keys((avant.modele as { niveaux?: Record<string, unknown> }).niveaux ?? { rdc: 1 })[0], a: pt(0, 0), b: pt(4, 0), epaisseur: m(0.2), hauteur: m(3.2) } }], "Mur sur la référence");

    // Commandes, annuler / rétablir, imports, nuages : refusés nommément, même motif, même message que l'Atelier.
    const refus = await client.post(`/projects/${ref}/atelier/commands`).send(lot);
    expect(refus.status).toBe(403);
    expect(refus.body).toMatchObject({ error: "forbidden", motif: "reference-protegee", role: "proprietaire" });
    expect(refus.body.message).toMatch(/^Exemple protégé : la référence n'est jamais modifiée/);
    expect((await client.post(`/projects/${ref}/atelier/commands/annuler`).send({ requestId: "ref-a", baseRevision: 1 })).body.motif).toBe("reference-protegee");
    expect((await client.post(`/projects/${ref}/atelier/commands/retablir`).send({ requestId: "ref-r", baseRevision: 1 })).body.motif).toBe("reference-protegee");
    expect((await client.post(`/projects/${ref}/atelier/import-ifc`).set("Content-Type", "application/x-step").send("ISO-10303-21;")).body.motif).toBe("reference-protegee");
    expect((await client.post(`/projects/${ref}/atelier/import-step`).set("Content-Type", "application/x-step").send("ISO-10303-21;")).body.motif).toBe("reference-protegee");
    expect((await client.post(`/projects/${ref}/atelier/nuages`).set("Content-Type", "text/plain").send("0 0 0\n")).body.motif).toBe("reference-protegee");
    // Scripts exécutés, propositions acceptées, reprise, restauration : refusés aussi (ils écrivent le modèle par le même chemin).
    const script = { id: "s-ref", nom: "Mur", version: 0, parametres: [], commandes: [{ type: "mur.tracer", params: { id: "m-s", niveauId: "rdc", a: pt(0, 0), b: pt(1, 0), epaisseur: m(0.2), hauteur: m(3) } }] };
    const cree = await client.post(`/projects/${ref}/atelier/scripts`).send({ script });
    expect(cree.status).toBe(201); // la bibliothèque n'est pas le modèle
    expect((await client.post(`/projects/${ref}/atelier/scripts/s-ref/executer`).send({ requestId: "ref-s", baseRevision: 1 })).body.motif).toBe("reference-protegee");
    expect((await client.post(`/projects/${ref}/atelier/reprise`).send({ source: { projectId: ref }, options: {}, empreinteSource: "x", requestId: "ref-p", baseRevision: 1 })).body.motif).toBe("reference-protegee");
    expect((await client.post(`/projects/${ref}/atelier/versions/v0/restaurer`).send({ requestId: "ref-v", baseRevision: 1 })).body.motif).toBe("reference-protegee");
    // La transmission de la parcelle (étape 01) écrit le modèle par des commandes internes : refusée aussi.
    const parcelles = (await client.get(`/projects/${ref}/parcels`)).body.files as { id: string }[];
    expect(parcelles.length).toBeGreaterThan(0);
    const transmit = await client.post(`/projects/${ref}/parcels/${parcelles[0]!.id}/transmit`).send({});
    expect(transmit.status).toBe(403);
    expect(transmit.body.motif).toBe("reference-protegee");

    // Rien n'a été écrit : même révision, même nombre d'objets, journal vide de ces requêtes.
    const apres = (await client.get(`/projects/${ref}/atelier/model`)).body as { revision: number; modele: { objets: Record<string, unknown> } };
    expect(apres.revision).toBe(1);
    expect(Object.keys(apres.modele.objets).length).toBe(nbObjets);

    // Ce qui n'écrit pas le modèle reste permis : lecture, essai à blanc, proposition de l'assistant, version nommée, publication, copie.
    expect((await client.post(`/projects/${ref}/atelier/commands/essai`).send(lot)).status).toBe(200);
    const prop = await client.post(`/projects/${ref}/atelier/assistant/propositions`).send({ intention: "feuilles et quantités" });
    expect(prop.status).toBe(201);
    expect((await client.post(`/projects/${ref}/atelier/assistant/propositions/${prop.body.id}/accepter`).send({ requestId: "ref-acc", baseRevision: 1 })).body.motif).toBe("reference-protegee");
    expect((await client.post(`/projects/${ref}/atelier/versions`).send({ nom: "Référence" })).status).toBe(201);
    expect((await client.post(`/projects/${ref}/atelier/publications`).send({ nom: "Référence publiée" })).status).toBe(201);
    // Le refus est inconditionnel : un verrou d'édition posé par un autre membre ne le transforme pas en 423.
    const editeur = await registerAndLogin("reference-editeur@example.com");
    // X.2-02 (P-12) : la référence ne se partage plus (403) ; un membre antérieur à cette règle (posé en base) peut encore
    // tenir la réservation d'édition.
    expect((await partager(client, ref, "reference-editeur@example.com", "editeur")).body).toMatchObject({ motif: "reference-protegee" });
    await partagerEnBase(ref, (await editeur.get("/auth/me")).body.id as string, "editeur");
    expect((await editeur.put(`/projects/${ref}/lock`).send({})).status).toBe(200);
    const sousVerrou = await client.post(`/projects/${ref}/atelier/commands`).send(lot);
    expect(sousVerrou.status).toBe(403);
    expect(sousVerrou.body.motif).toBe("reference-protegee");
    expect((await editeur.delete(`/projects/${ref}/lock`)).status).toBe(204);
    const copie = await client.post(`/projects/${ref}/copies`).send({ name: "Copie de travail" });
    expect(copie.status).toBe(201);
    const wid = copie.body.id as string;
    expect((await client.get(`/projects/${wid}`)).body.exampleMode).toBe("editable");
    const ok = await client.post(`/projects/${wid}/atelier/commands`).send(lot);
    expect(ok.status).toBe(200);
    expect(ok.body.revision).toBe(2);
    expect((await client.get(`/projects/${ref}/atelier/model`)).body.revision).toBe(1);
  });
});

describe("LOD-5 · réouverture native BCF en DB-3", () => {
  it("Atelier : réouvre les composants et le point de vue sur la révision source, sans modifier la géométrie", async () => {
    const { atelierIfcProduitsBcf, exporterBcf, importerBcf, guidStable, vues3D } = await import("@parcours/atelier-model");
    const client = await registerAndLogin("lod5-atelier@example.com");
    const pid = await projetVide(client);
    const base = `/projects/${pid}/atelier`;
    expect((await client.post(`${base}/commands`).send(enveloppe("lod5-geometrie", 0, [niveau, mur("m1")]))).status).toBe(200);
    const sourceHttp = await client.get(`${base}/model?revision=1`);
    expect(sourceHttp.status).toBe(200);
    const { nativeId, modele } = sourceHttp.body;
    const source = { flux: "atelier" as const, projet: pid, modele: nativeId, revision: 1 };
    const projet = { id: pid, nom: "Atelier test", code: "P.1" };
    const horodatage = "2026-10-05T10:00:00Z";
    const produits = atelierIfcProduitsBcf(modele, { projet, revision: 1, horodatage });
    expect(produits.get("m1")).toMatch(/^[0-3][0-9A-Za-z_$]{21}$/);
    const camera = { position: { x: 2, y: -3, z: 4 }, cible: { x: 0, y: 0, z: 1 } };
    expect((await client.post(`${base}/commands`).send(enveloppe("lod5-vue", 1, [{
      type: "vue3d.enregistrer", params: { id: "v-lod5", nom: "Témoin", camera, liaisonBcf: { source, objets: ["m1"] } },
    }]))).status).toBe(200);
    const courant = await client.get(`${base}/model`);
    expect(courant.body.revision).toBe(2);
    expect(courant.body.modele.objets).toEqual(modele.objets);
    const preuves = [{ source, produits }];
    const fichiers = exporterBcf(courant.body.modele, { projet, preuves, horodatage, auteur: "recette", champDeVision: 45 }).fichiers;
    expect(importerBcf(fichiers, 10, []).vues[0]?.liaisonBcf?.objets).toEqual([]);
    const vue = importerBcf(fichiers, 10, preuves).vues[0]!;
    expect(vue).toMatchObject({ camera, liaisonBcf: { source, objets: ["m1"], importee: { sujet: guidStable(`vue3d|${pid}|v-lod5`) } } });
    expect((await client.post(`${base}/commands`).send(enveloppe("lod5-reprise", 2, [{
      type: "vue3d.enregistrer", params: { id: "v-importee", nom: "Réimport", camera: vue.camera, liaisonBcf: vue.liaisonBcf },
    }]))).status).toBe(200);
    const rouvert = await client.get(`${base}/model`);
    const historique = await client.get(`${base}/model?revision=1`);
    expect(rouvert.body.revision).toBe(3);
    expect(rouvert.body.modele.objets).toEqual(modele.objets);
    expect(vues3D(rouvert.body.modele).find(v => v.id === "v-importee")?.params.liaisonBcf).toEqual(vue.liaisonBcf);
    expect(historique.body.modele).toEqual(modele);
  });

  it("Q07-b P.118 : révision privée relue, liaison BCF conservée et écriture interdite au lecteur", async () => {
    const { appliquerLot, atelierIfcAncragesBcf, exporterBcf, importerBcf, vues3D } = await import("@parcours/atelier-model");
    const auteur = await registerAndLogin("q07b-auteur@example.com");
    const lecteur = await registerAndLogin("q07b-lecteur@example.com");
    const importe = await auteur.post("/examples/p118-exemple-complet/import");
    expect(importe.status).toBe(201);
    expect(importe.body.exampleMode).toBe("reference");
    const original = `/projects/${importe.body.id}/atelier/model`;
    const originalAvant = (await auteur.get(original)).body;
    const cree = await auteur.post(`/projects/${importe.body.id}/copies`).send({ name: "Q07-b · copie privée" });
    expect(cree.status).toBe(201);
    const pid = cree.body.id as string;
    // La réponse de création de copie ne porte que id, code et nom : le mode se lit sur le projet.
    expect((await auteur.get(`/projects/${pid}`)).body.exampleMode).toBe("editable");
    const base = `/projects/${pid}/atelier`;
    expect((await partager(auteur, pid, "q07b-lecteur@example.com", "lecteur")).status).toBe(201);
    const r1 = await auteur.get(`${base}/model?revision=1`);
    expect(r1.status).toBe(200);
    expect(r1.body.revision).toBe(1);
    const { modele, nativeId } = r1.body;
    expect(modele.objets).toEqual(originalAvant.modele.objets);
    const source = { flux: "atelier" as const, projet: pid, modele: nativeId, revision: 1 };
    const projet = { id: pid, nom: cree.body.name as string, code: cree.body.code as string };
    const horodatage = "2026-12-20T00:00:00.000Z";
    const preuve = { source, ...atelierIfcAncragesBcf(modele, { projet, revision: 1, horodatage }) };
    const mur = "EX118-rdc-W-009", ne = "EX118-rdc-EXT-0";
    expect(preuve.produits.has(mur)).toBe(true);
    expect(preuve.produits.has(ne)).toBe(false);
    const camera = { position: { x: 2, y: -3, z: 4 }, cible: { x: 0, y: 0, z: 1 } };
    const vueLocale = appliquerLot(modele, { requestId: "q07b-source", baseRevision: 1, contract: CONTRAT, label: "Q07-b",
      commands: [{ type: "vue3d.enregistrer", params: {
        id: "q07b-source", nom: "Revue P.118", camera, liaisonBcf: { source, objets: [mur] },
      } }],
    }).etat;
    const bcf = exporterBcf(vueLocale, { projet, horodatage, auteur: "Recette", champDeVision: 45, preuves: [preuve] }).fichiers;
    const vue = importerBcf(bcf, 10, [preuve]).vues[0]!;
    expect(vue).toMatchObject({ camera, liaisonBcf: { objets: [mur], source } });
    expect(importerBcf(bcf, 10, [{ ...preuve, source: { ...source, revision: 2 } }]).vues[0]?.liaisonBcf?.objets).toEqual([]);
    const commande = enveloppe("q07b-reprise", 1, [{ type: "vue3d.enregistrer", params: {
      id: "q07b-reprise", nom: vue.nom, camera: vue.camera, liaisonBcf: vue.liaisonBcf,
    } }]);
    expect((await lecteur.post(`${base}/commands`).send(commande)).status).toBe(403);
    expect((await auteur.get(`${base}/model`)).body.revision).toBe(1);
    expect((await auteur.post(`${base}/commands`).send(commande)).status).toBe(200);
    const relu = await auteur.get(`${base}/model`);
    expect(relu.body.revision).toBe(2);
    expect(relu.body.modele.objets).toEqual(modele.objets);
    expect(vues3D(relu.body.modele).find(v => v.id === "q07b-reprise")?.params.liaisonBcf).toEqual(vue.liaisonBcf);
    expect((await auteur.get(`${base}/model?revision=1`)).body.modele).toEqual(modele);
    expect((await auteur.get(original)).body).toEqual(originalAvant);
  }, 120_000);

  it("PL2-038 : observation rattachée au noyau d'ascenseur, relue sur la même révision et refusée au lecteur", async () => {
    const { atelierIfcAncragesBcf, empreinteDe, exporterBcf, importerBcf, vues3D } = await import("@parcours/atelier-model");
    const auteur = await registerAndLogin("pl2038-auteur@example.com");
    const lecteur = await registerAndLogin("pl2038-lecteur@example.com");
    const pid = await projetVide(auteur);
    expect((await partager(auteur, pid, "pl2038-lecteur@example.com", "lecteur")).status).toBe(201);
    const base = `/projects/${pid}/atelier`;
    // La gaine touche la face du mur m1 (0,1 m de son axe) : sans contact, le noyau serait refusé.
    const gaine = [pt(1, 0.1), pt(3, 0.1), pt(3, 2.5), pt(1, 2.5)];
    expect((await auteur.post(`${base}/commands`).send(enveloppe("pl2038-noyau", 0, [
      niveau,
      { type: "niveau.creer", params: { id: "r1", nom: "R+1", elevation: 3.2, hauteur: 3.2 } },
      { type: "niveau.creer", params: { id: "r2", nom: "R+2", elevation: 6.4, hauteur: 3.2 } },
      mur("m1"),
      { type: "dalle.creer", params: { id: "dalle", nom: "Dalle", niveauId: "r1", contour: [pt(0, 0), pt(6, 0), pt(6, 5), pt(0, 5)], trous: [gaine], epaisseur: m(0.25) } },
      { type: "objet.creer", params: { id: "gaine", classe: "espace", niveauId: "rdc", params: { polygones: [{ contour: gaine, trous: [] }], nom: "Gaine", niveauHautId: "r2" } } },
      { type: "noyau.ascenseur.enregistrer", params: { nom: "Noyau", gaineId: "gaine", murIds: ["m1"], tremies: [{ dalleId: "dalle", empreinteContour: empreinteDe(gaine) }] } },
    ]))).status).toBe(200);
    const { modele, nativeId } = (await auteur.get(`${base}/model?revision=1`)).body;
    const noyau = (Object.values(modele.objets) as { id: string; classe: string }[]).find((o) => o.classe === "noyau:ascenseur")!.id;
    const source = { flux: "atelier" as const, projet: pid, modele: nativeId, revision: 1 };
    const projet = { id: pid, nom: "Atelier test", code: "P.1" };
    const horodatage = "2026-12-25T00:00:00.000Z";
    const preuve = { source, ...atelierIfcAncragesBcf(modele, { projet, revision: 1, horodatage }) };
    expect(preuve.produits.get(noyau)).toMatch(/^[0-3][0-9A-Za-z_$]{21}$/);
    const camera = { position: { x: 2, y: -3, z: 4 }, cible: { x: 0, y: 0, z: 1 } };
    const observation = enveloppe("pl2038-vue", 1, [{ type: "vue3d.enregistrer", params: { id: "v-noyau", nom: "Observation", camera, liaisonBcf: { source, objets: [noyau] } } }]);
    expect((await lecteur.post(`${base}/commands`).send(observation)).status).toBe(403);
    expect((await auteur.get(`${base}/model`)).body.revision).toBe(1);
    expect((await auteur.post(`${base}/commands`).send(observation)).status).toBe(200);
    // Le lecteur relit l'observation et son noyau, sans pouvoir la modifier.
    const relu = await lecteur.get(`${base}/model`);
    expect(relu.body.revision).toBe(2);
    expect(vues3D(relu.body.modele).find((v) => v.id === "v-noyau")?.params.liaisonBcf).toMatchObject({ source, objets: [noyau] });
    const fichiers = exporterBcf(relu.body.modele, { projet, preuves: [preuve], horodatage, auteur: "recette", champDeVision: 45 }).fichiers;
    expect(importerBcf(fichiers, 10, [preuve]).vues[0]).toMatchObject({ liaisonBcf: { source, objets: [noyau] } });
    expect(importerBcf(fichiers, 10, [{ ...preuve, source: { ...source, revision: 2 } }]).vues[0]?.liaisonBcf?.objets).toEqual([]);
  });

  it("Studio : le sujet BCF ancre object_ids et revision_id sur le produit exact, jamais après changement de tête", async () => {
    const { STUDIO_CONTRACT, studioExporterBcf, studioGuidBcf, studioLireBcf, studioSujetsBcf } = await import("@parcours/atelier-model");
    const client = await registerAndLogin("lod5-studio@example.com");
    const lecteur = await registerAndLogin("lod5-lecteur@example.com");
    const pid = await projetVide(client);
    expect((await partager(client, pid, "lod5-lecteur@example.com", "lecteur")).status).toBe(201);
    const created = await client.post(`/projects/${pid}/studio/studies`).send({ name: "Coordination" });
    expect(created.status).toBe(201);
    const { study, variant } = created.body;
    const base = `/projects/${pid}/studio/studies/${study.id}/variants/${variant.id}`;
    const commande = (requestId: string, baseRevisionId: string, commands: unknown[]) =>
      client.post(`${base}/commands`).send({ requestId, contractVersion: STUDIO_CONTRACT, baseRevisionId, commands });
    const ajout = await commande("lod5-boite", variant.headRevisionId, [{ toolId: "studio.solide.boite", params: { id: "b1", type: "box", placement: { origin: { x: 0, y: 0, z: 0 }, rotation: 0 }, width: 2, depth: 1, height: 3 } }]);
    expect(ajout.status).toBe(200);
    const revision = ajout.body.revision.id as string;
    const ifc = await client.get(`${base}/export?format=ifc&revision=${revision}`).buffer(true).parse((res, cb) => {
      let corps = ""; res.setEncoding("utf8"); res.on("data", (s: string) => { corps += s; }); res.on("end", () => cb(null, corps));
    });
    expect(ifc.status).toBe(200);
    const guidIfc = /IFCBUILDINGELEMENTPROXY\('([^']+)',\$,'b1'/.exec(String(ifc.body))?.[1];
    expect(guidIfc).toMatch(/^[0-3][0-9A-Za-z_$]{21}$/);
    const projet = { id: pid, nom: "Projet" };
    const vue = { guid: studioGuidBcf("vue-db3"), composants: [guidIfc!], camera: {
      type: "perspective" as const, position: { x: 2, y: -3, z: 4 }, direction: { x: 0, y: 1, z: 0 }, haut: { x: 0, y: 0, z: 1 }, champ: 50,
    } };
    const fichier = (sujet: string, rev: string) => ({ fichierBase64: Buffer.from(studioExporterBcf(studioSujetsBcf([{
      issueId: sujet, guidOrigine: sujet, titre: "Coordination IFC", description: "Témoin", statut: "Open", categorie: null, gravite: null,
      creeLe: "2026-10-05T10:00:00Z", auteur: "recette", responsable: null, objets: [], journal: [], vue,
      provenance: { sujet, vue: vue.guid, source: { flux: "studio", projet: pid, etude: study.id, variante: variant.id, revision: rev } },
    }]), projet)).toString("base64") });
    const sujet = studioGuidBcf("ancre-db3");
    expect((await lecteur.post(`${base}/observations/bcf`).send(fichier(sujet, revision))).status).toBe(403);
    const imp = await client.post(`${base}/observations/bcf`).send(fichier(sujet, revision));
    expect(imp.status).toBe(200);
    const id = imp.body.crees[0].observationId;
    const lireAncre = (id: string) => pool.query("SELECT revision_id, object_ids FROM studio_comments WHERE id = $1", [id]);
    expect((await lireAncre(id)).rows).toEqual([{ revision_id: revision, object_ids: ["b1"] }]);
    const exp = await client.get(`${base}/observations/bcf`).buffer(true).parse((res, cb) => {
      const parts: Buffer[] = []; res.on("data", (c: Buffer) => parts.push(c)); res.on("end", () => cb(null, Buffer.concat(parts)));
    });
    expect(exp.status).toBe(200);
    expect((await studioLireBcf(exp.body as Buffer)).sujets[0]).toMatchObject({ guid: sujet, vue, provenance: { source: { revision } } });
    const suivante = await commande("lod5-deplacer", revision, [{ toolId: "studio.solide.deplacer", params: { id: "b1", dx: 0.5, dy: 0, dz: 0 } }]);
    expect(suivante.status).toBe(200);
    const ancien = await client.post(`${base}/observations/bcf`).send(fichier(studioGuidBcf("ancienne-db3"), revision));
    expect(ancien.status).toBe(200);
    expect((await lireAncre(ancien.body.crees[0].observationId)).rows).toEqual([{ revision_id: null, object_ids: [] }]);
    expect((await lireAncre(id)).rows).toEqual([{ revision_id: revision, object_ids: ["b1"] }]);
  });
});
