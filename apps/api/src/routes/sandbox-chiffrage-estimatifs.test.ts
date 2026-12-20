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

it("compare la couverture native vérifiée et exporte le partage canonique sans révéler le dessin", async () => {
  const owner = await compte("f11-6c-owner@example.com");
  const reader = await compte("f11-6c-reader@example.com");
  const stranger = await compte("f11-6c-stranger@example.com");
  const projet = (await owner.post("/projects").send({ code: "F11-6C", name: "Source témoin" })).body.id as string;
  const autre = (await owner.post("/projects").send({ code: "F11-6CX", name: "Autre projet" })).body.id as string;
  const membre = await partager(owner, projet, "f11-6c-reader@example.com", "lecteur");
  expect(membre.status).toBe(201);
  const racine = `/projects/${projet}/sandbox/chiffrage`, e = racine + "/estimatifs";
  const planche = "f11-6c-privee";
  const dessin = structuredClone(modele) as { annotations: Record<string, unknown>; prochainId: number };
  dessin.annotations.variantes = { v69: { id: "v69", nom: "Variante sans terrasse privée", propres: [], masques: ["o39"] } };
  dessin.prochainId = 70;
  const enregistree = await owner.put("/sandbox/planches/" + planche).send({ nom: "PLAN PRIVE", modele: dessin, versionBase: 0, operations: [] });
  expect(enregistree.status).toBe(200);
  const { version, incarnation } = enregistree.body as { version: number; incarnation: string };
  const v = { planche, version, incarnation };
  const importPrix = async (montant: string) => {
    const r = await owner.post(racine + "/bordereaux").query({ date: "2026-12-19", devise: "CHF" }).set("Content-Type", "text/csv")
      .send(`code;libellé;unité;prix_unitaire;source\nA;Montant;pièce;${montant};=Source témoin\n`);
    expect(r.status).toBe(201);
    return r.body.bordereau.revision as string;
  };
  const revision = await importPrix("2.125");
  const l = await owner.post(e + "/lignes").send({ ...v, portee: "metres" });
  expect(l.body.lignes).toHaveLength(3);
  const brouillon = { ...v, portee: "metres", bordereau: revision, coefficient: { valeur: "1.20", motif: "Pose" },
    affectations: (l.body.lignes as { id: string }[]).map(({ id }) => ({ id, code: "A", unite: "pièce", lot: "=Lot témoin" })) };
  const a = await owner.post(e + "/apercu").send(brouillon);
  expect(a.status).toBe(200);
  expect(a.body.vue.calcul.evalues).toBe(3);
  const partageFige = await owner.post(e).send({ brouillon, confirmation: true, empreinteApercu: a.body.empreinteApercu });
  expect(partageFige.status).toBe(201);
  const estimatif = partageFige.body.estimation.id as string;
  await expect(pool.query("UPDATE sandbox_chiffrage_estimatifs SET calcule = calcule WHERE id = $1", [estimatif])).rejects.toMatchObject({ code: "QUERY_FAILED" });
  await expect(pool.query("UPDATE sandbox_chiffrage_affectations SET poste = poste WHERE estimatif_id = $1", [estimatif])).rejects.toMatchObject({ code: "QUERY_FAILED" });
  const csv = e + "/" + estimatif + "/csv";
  await importPrix("300");
  // Le CSV est un téléchargement : il exige le droit d'export (revue Codex P1 sur #821). Un nouveau lecteur ne l'a pas.
  expect((await reader.get(csv)).status).toBe(403);
  expect((await owner.patch(`/projects/${projet}/members/${membre.body.userId}`).send({ canExport: true })).status).toBe(200);
  const fr = await reader.get(csv).set("Accept-Language", "fr-CH");
  const en = await reader.get(csv).set("Accept-Language", "en-US");
  expect(fr.status).toBe(200);
  expect(fr.headers["cache-control"]).toBe("private, no-store");
  expect(fr.headers["content-disposition"]).toContain(`chiffrage-${estimatif}.csv`);
  expect(Buffer.from(fr.text).equals(Buffer.from(en.text))).toBe(true);
  expect(fr.text).toContain('"2.125"');
  expect(fr.text).toContain(`"'=Lot témoin"`);
  expect(fr.text).not.toMatch(/PRIVE|privée|o39|v69|Volume principal/);
  expect((await stranger.get(csv)).status).toBe(404);
  expect((await owner.get(`/projects/${autre}/sandbox/chiffrage/estimatifs/${estimatif}/csv`)).status).toBe(404);
  expect((await reader.post(e + "/comparaison-sources").send(v)).status).toBe(404);
  expect((await reader.post(e + "/comparer").send({ ...v, estimatif })).status).toBe(404);
  expect((await owner.post(e + "/comparaison-sources").send(v)).body.sources).toEqual([{ id: estimatif, portee: "metres", bordereau: revision }]);
  expect((await owner.post(e + "/comparer").send({ ...v, estimatif: "1".repeat(20) })).status).toBe(422);
  const comparaison = await owner.post(e + "/comparer").send({ ...v, estimatif });
  expect(comparaison.status).toBe(200);
  expect(comparaison.body).toEqual({ devise: "CHF", colonnes: [
    { variante: null, montant: a.body.vue.calcul.total, motif: null }, { variante: "v69", montant: null, motif: "couverture" },
  ] });
  const changee = await owner.put("/sandbox/planches/" + planche).send({ nom: "PLAN PRIVE V2", modele: dessin, versionBase: version, operations: [] });
  expect(changee.status).toBe(200);
  expect((await owner.post(e + "/comparer").send({ ...v, estimatif })).status).toBe(409);
  expect((await owner.post(e + "/comparer").send({ ...v, version: changee.body.version, estimatif })).status).toBe(404);
  expect((await reader.get(csv)).text).toBe(en.text); // export de la publication historique, pas recalcul du dessin.
  expect((await owner.delete(e + "/" + estimatif)).status).toBe(204);
  expect((await reader.get(csv)).status).toBe(404);
});

it("F11.4 : exige la catégorie entière et ne reçoit ni unité, ni code, ni quantité du client", async () => {
  const owner = await compte("f11-4-owner@example.com");
  const reader = await compte("f11-4-reader@example.com");
  const projet = await owner.post("/projects").send({ code: "F11-4", name: "Métré classé témoin" });
  expect(projet.status).toBe(201);
  expect((await partager(owner, projet.body.id, "f11-4-reader@example.com", "lecteur")).status).toBe(201);
  const racine = `/projects/${projet.body.id}/sandbox/chiffrage`;
  const planche = "f11-4-classee";
  const dessin = structuredClone(modele) as { annotations: Record<string, unknown> };
  dessin.annotations.classementMetre = {
    version: 1,
    categories: [{ id: "cat1", lot: "Structure", codeOuvrage: "A", libelle: "Compartiments", unite: "m³" }],
    regles: [], affectations: ["o28", "o39"].map(id => ({ chemin: [id], categorieId: "cat1" })),
  };
  const s = await owner.put("/sandbox/planches/" + planche).send({ nom: "PRIVÉ", modele: dessin, versionBase: 0, operations: [] });
  expect(s.status).toBe(200);
  const contexte = { planche, version: s.body.version, incarnation: s.body.incarnation, portee: "metre-classe" };
  const e = racine + "/estimatifs";
  expect((await reader.post(e + "/lignes").send(contexte)).status).toBe(404);
  expect((await owner.post(e + "/lignes").send({ ...contexte, version: contexte.version + 1 })).status).toBe(409);
  const l = await owner.post(e + "/lignes").send(contexte);
  expect(l.status).toBe(200);
  expect(l.body.lignes.map((x: { grandeurs: { quantite: unknown }[] }) => x.grandeurs[0]?.quantite)).toEqual(["120", null]);
  expect(l.body.lignes.every((x: Record<string, unknown>) => !Object.hasOwn(x, "chemins"))).toBe(true);
  const b = await owner.post(racine + "/bordereaux").query({ date: "2026-12-20", devise: "CHF" })
    .set("Content-Type", "text/csv").send("code;libellé;unité;prix_unitaire;source\nA;Montant;m³;1,15;Offre signée\n");
  expect(b.status).toBe(201);
  const ids = l.body.lignes.map(({ id }: { id: string }) => ({ id }));
  const demande = { ...contexte, bordereau: b.body.bordereau.revision, affectations: ids, coefficient: null };
  for (const intrus of [{ code: "FAUX" }, { lot: "FAUX" }, { unite: "u" }, { quantite: "0" }]) {
    expect((await owner.post(e + "/apercu").send({ ...demande, affectations: [{ ...ids[0], ...intrus }, ids[1]] })).status).toBe(422);
  }
  expect((await owner.post(e + "/apercu").send({ ...demande, affectations: [ids[0]] })).status).toBe(422);
  const a = await owner.post(e + "/apercu").send(demande);
  expect(a.status).toBe(200);
  expect(a.body.vue.calcul).toMatchObject({ total: "138", evalues: 1, nombre: 2 });
  const form = { brouillon: demande, confirmation: true, empreinteApercu: a.body.empreinteApercu };
  expect((await reader.post(e).send(form)).status).toBe(403);
  const publie = await owner.post(e).send(form);
  expect(publie.status).toBe(201);
  const lu = await reader.get(e);
  expect(lu.body.estimatifs[0].portee).toBe("metre-classe");
  expect(lu.body.estimatifs[0].calcul.postes.map((x: { quantite: unknown }) => x.quantite)).toEqual(["120", null]);
  expect(JSON.stringify(lu.body)).not.toContain("f11-4-classee");
  expect((await owner.delete(`${e}/${publie.body.estimation.id}`)).status).toBe(204);
});
