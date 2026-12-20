/** F11.6b, vraie recette HTTP contre la cible PostgreSQL attestée par DB-3. */
import { readFileSync } from "node:fs";
import { afterAll, beforeEach, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { partager } from "../test-helpers/partage.js";

const modele: unknown = JSON.parse(readFileSync(new URL("../../../web/e2e/donnees/planche-metres-modele.json", import.meta.url), "utf8"));
const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });
async function compte(email: string) {
  const a = request.agent(app);
  expect((await inscrire(a, email, "correct-horse-battery")).status).toBe(201);
  return a;
}

it("calcule depuis la Planche exacte, partage seulement l’aperçu confirmé puis permet de le retirer", async () => {
  const owner = await compte("f11-6b-owner@example.com");
  const reader = await compte("f11-6b-reader@example.com");
  const stranger = await compte("f11-6b-stranger@example.com");
  const projet = await owner.post("/projects").send({ code: "F11-6B", name: "Chiffrage témoin" });
  expect(projet.status).toBe(201);
  const projetId = projet.body.id as string;
  expect((await partager(owner, projetId, "f11-6b-reader@example.com", "lecteur")).status).toBe(201);
  const racine = `/projects/${projetId}/sandbox/chiffrage`;
  const endpoint = racine + "/estimatifs";
  const planche = "f11-6b-dessin";
  const enregistree = await owner.put("/sandbox/planches/" + planche).send({ nom: "PLAN-TRES-PRIVE", modele, versionBase: 0, operations: [] });
  expect(enregistree.status).toBe(200);
  const { version, incarnation } = enregistree.body as { version: number; incarnation: string };
  const bordereau = await owner.post(racine + "/bordereaux").query({ date: "2026-12-19", devise: "CHF" })
    .set("Content-Type", "text/csv").send("code;libellé;unité;prix_unitaire;source\nA;Montant;m³;1,15;Offre signée\n");
  expect(bordereau.status).toBe(201);
  const contexte = { planche, version, incarnation, portee: "metres" };
  expect((await owner.post(endpoint + "/lignes").send({ ...contexte, version: version + 1 })).status).toBe(409);
  expect((await reader.post(endpoint + "/lignes").send(contexte)).status).toBe(404);
  expect((await stranger.get(endpoint)).status).toBe(404);
  const candidats = await owner.post(endpoint + "/lignes").send(contexte);
  expect(candidats.status).toBe(200);
  expect(candidats.body.lignes).toHaveLength(3);
  const ligne = (candidats.body.lignes as { id: string; grandeurs: { unite: string; quantite: string | null }[] }[])
    .find(l => l.grandeurs.some(g => g.unite === "m³" && g.quantite === "120"))!;
  expect(ligne).toBeDefined();
  const brouillon = { ...contexte, bordereau: bordereau.body.bordereau.revision as string, coefficient: { valeur: "1.2", motif: "Pose" },
    affectations: [{ id: ligne.id, code: "A", unite: "m³", lot: "Structure" }] };
  const triche = { ...brouillon, affectations: [{ ...brouillon.affectations[0], quantite: "0" }] };
  expect((await owner.post(endpoint + "/apercu").send(triche)).status).toBe(422);
  const a = await owner.post(endpoint + "/apercu").send(brouillon);
  expect(a.status).toBe(200);
  expect(a.body.vue.calcul.total).toBe("165.6");
  const formulaire = { brouillon, confirmation: true, empreinteApercu: a.body.empreinteApercu as string };
  expect((await owner.post(endpoint).send({ ...formulaire, confirmation: false })).status).toBe(422);
  expect((await reader.post(endpoint).send(formulaire)).status).toBe(403);
  expect((await owner.post(endpoint).send({ ...formulaire, empreinteApercu: "f".repeat(64) })).status).toBe(409);
  expect((await owner.get(endpoint)).body.estimatifs).toEqual([]);
  const renommee = await owner.put("/sandbox/planches/" + planche)
    .send({ nom: "PLAN-TRES-PRIVE (révision suivante)", modele, versionBase: version, operations: [] });
  expect(renommee.status).toBe(200);
  expect(renommee.body.version).toBe(version + 1);
  expect((await owner.post(endpoint).send(formulaire)).status).toBe(409);
  const actualise = { ...brouillon, version: version + 1 };
  const nouvelApercu = await owner.post(endpoint + "/apercu").send(actualise);
  expect(nouvelApercu.status).toBe(200);
  const publication = await owner.post(endpoint).send({
    ...formulaire, brouillon: actualise, empreinteApercu: nouvelApercu.body.empreinteApercu as string,
  });
  expect(publication.status).toBe(201);
  const e = publication.body.estimation;
  const lecture = await reader.get(endpoint);
  expect(lecture.status).toBe(200);
  expect(lecture.body.estimatifs).toMatchObject([{ id: e.id, peutRetirer: false, calcul: { total: "165.6", postes: [{ libelle: "", montant: "138" }] } }]);
  expect(lecture.text).not.toContain(planche);
  expect(lecture.text).not.toContain("PLAN-TRES-PRIVE");
  expect(lecture.text).not.toContain("Volume principal");
  expect((await reader.delete(endpoint + "/" + e.id)).status).toBe(403);
  expect((await owner.delete(endpoint + "/pas-une-revision")).status).toBe(404);
  expect((await owner.delete(endpoint + "/" + e.id)).status).toBe(204);
  expect((await reader.get(endpoint)).body.estimatifs).toEqual([]);
});
