/**
 * Partage d'un estimatif du métré classé (F11.4), contre la cible PostgreSQL attestée par DB-3. L'interrupteur est
 * ouvert par l'essai seulement ; fermé, le refus est dans `sandbox-chiffrage-estimatifs.test.ts`.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import request from "supertest";
import type * as APart from "../lib/quantites-a-part.js";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { partager } from "../test-helpers/partage.js";

/** Ce qui arrive pendant la mesure, juste avant qu'elle ne rende ses lignes. */
const { pendant } = vi.hoisted(() => ({ pendant: { faire: null as (() => Promise<void>) | null } }));
vi.mock("../lib/partage-classe.js", () => ({ partageClasseOuvert: () => true }));
vi.mock("../lib/quantites-a-part.js", async (original) => {
  const vrai = await original<typeof APart>();
  const puis = async () => { const f = pendant.faire; pendant.faire = null; await f?.(); };
  return {
    ...vrai,
    lignesChiffrablesAPart: async (...a: Parameters<typeof vrai.lignesChiffrablesAPart>) => { const r = await vrai.lignesChiffrablesAPart(...a); await puis(); return r; },
    comparerEstimatifAPart: async (...a: Parameters<typeof vrai.comparerEstimatifAPart>) => { const r = await vrai.comparerEstimatifAPart(...a); await puis(); return r; },
  };
});

const app = createApp();
beforeEach(async () => { pendant.faire = null; await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

const PRIVE = "Compartiments secrets";
/** `complet` : seul l'objet mesurable est classé ; sinon un second objet, ouvert, reste non évalué. */
function dessin(complet: boolean) {
  const d = JSON.parse(readFileSync(new URL("../../../web/e2e/donnees/planche-metres-modele.json", import.meta.url), "utf8")) as { annotations: Record<string, unknown> };
  d.annotations.classementMetre = { version: 1, categories: [{ id: "cat1", lot: "Structure", codeOuvrage: "A", libelle: PRIVE, unite: "m³" }], regles: [],
    affectations: (complet ? ["o28"] : ["o28", "o39"]).map(id => ({ chemin: [id], categorieId: "cat1" })) };
  return d;
}
async function compte(email: string) {
  const a = request.agent(app);
  expect((await inscrire(a, email, "correct-horse-battery")).status).toBe(201);
  return a;
}
async function preparer(nom: string, complet = false) {
  const proprietaire = await compte(`${nom}-p@example.com`), auteur = await compte(`${nom}-a@example.com`), lecteur = await compte(`${nom}-l@example.com`);
  const projet = (await proprietaire.post("/projects").send({ code: nom.toUpperCase(), name: "Partage témoin" })).body.id as string;
  const membre = await partager(proprietaire, projet, `${nom}-a@example.com`, "editeur");
  expect(membre.status).toBe(201);
  expect((await partager(proprietaire, projet, `${nom}-l@example.com`, "lecteur")).status).toBe(201);
  await pool.query("UPDATE users SET display_name = 'Camille Témoin' WHERE email = $1", [`${nom}-p@example.com`]);
  const racine = `/projects/${projet}/sandbox/chiffrage`, e = racine + "/estimatifs", planche = `${nom}-dessin`;
  const s = await auteur.put("/sandbox/planches/" + planche).send({ nom: "PLAN PRIVE", modele: dessin(complet), versionBase: 0, operations: [] });
  expect(s.status).toBe(200);
  const b = await proprietaire.post(racine + "/bordereaux").query({ date: "2026-12-22", devise: "CHF" }).set("Content-Type", "text/csv")
    .send("code;libellé;unité;prix_unitaire;source\nA;Montant;m³;1,15;Offre signée\n");
  expect(b.status).toBe(201);
  const contexte = { planche, version: s.body.version as number, incarnation: s.body.incarnation as string, portee: "metre-classe" };
  const lignes = (await auteur.post(e + "/lignes").send(contexte)).body.lignes as { id: string }[];
  const brouillon = { ...contexte, bordereau: b.body.bordereau.revision as string, coefficient: null, affectations: lignes.map(({ id }) => ({ id })) as { id: string; libellePartage?: string }[] };
  const apercevoir = async (x = brouillon) => {
    const a = await auteur.post(e + "/apercu").send(x);
    expect(a.status).toBe(200);
    return { apercu: a.body as { vue: unknown; empreinteApercu: string }, form: { brouillon: x, confirmation: true, empreinteApercu: a.body.empreinteApercu as string } };
  };
  const renommer = async () => expect((await auteur.put("/sandbox/planches/" + planche).send({ nom: "PLAN PRIVE 2", modele: dessin(complet), versionBase: contexte.version, operations: [] })).status).toBe(200);
  return { proprietaire, auteur, lecteur, projet, membreId: membre.body.userId as string, e, planche, contexte, brouillon, apercevoir, renommer };
}
const total = async () => Number((await pool.query("SELECT count(*) AS n FROM sandbox_chiffrage_estimatifs")).rows[0].n);

it("partage exactement l'aperçu confirmé : libellé saisi, libellé vide, jamais le texte privé ; puis se retire", async () => {
  const t = await preparer("pc1");
  const [premiere, seconde] = t.brouillon.affectations;
  const x = { ...t.brouillon, affectations: [{ ...premiere!, libellePartage: "Béton du rez" }, seconde!] };
  const { apercu, form } = await t.apercevoir(x);
  expect(apercu).toMatchObject({ partageOuvert: true, horsBordereau: [], lecteurs: [{ nom: "Camille Témoin", role: "proprietaire" }, { nom: null, role: "lecteur" }],
    vue: { calcul: { total: "138", evalues: 1, nombre: 2, postes: [{ libelle: "Béton du rez", lot: "Structure", code: "A" }, { libelle: "", lot: "Structure", code: "A", montant: null }] } } });
  expect(JSON.stringify(apercu)).not.toMatch(/@example\.com|secrets/);
  // Une autre saisie que celle de l'aperçu, ou aucun droit d'écriture : rien n'est écrit.
  expect((await t.auteur.post(t.e).send({ ...form, brouillon: t.brouillon })).body).toEqual({ error: "apercu_change" });
  expect((await t.lecteur.post(t.e).send(form)).status).toBe(403);
  expect((await t.auteur.post(t.e).send({ ...form, brouillon: { ...x, affectations: [{ ...premiere!, libelle: PRIVE }, seconde!] } })).status).toBe(422);
  expect(await total()).toBe(0);
  const p = await t.auteur.post(t.e).send(form);
  expect(p.status).toBe(201);
  const id = p.body.estimation.id as string;
  const lu = await t.lecteur.get(t.e);
  const { vue } = apercu as { vue: Record<string, unknown> };
  expect(lu.body.estimatifs).toEqual([{ ...vue, id, partageLe: expect.stringMatching(/^20/), peutRetirer: false }]);
  expect(lu.text).not.toMatch(/secrets|PRIVE|pc1-dessin|o28|o39|cat1/);
  // Lecteur sans droit d'export : pas de fichier. L'éditeur en reçoit un, sans rien de plus que l'écran.
  expect((await t.lecteur.get(`${t.e}/${id}/csv`)).status).toBe(403);
  const csv = await t.auteur.get(`${t.e}/${id}/csv`);
  expect(csv.status).toBe(200);
  expect(csv.text).toContain('"Béton du rez"');
  expect(csv.text).not.toMatch(/secrets|PRIVE|pc1-dessin|o28|o39|cat1|[0-9a-f]{64}/);
  // Le retrait appartient à l'auteur ou au propriétaire, et vaut dès la lecture suivante.
  expect((await t.lecteur.delete(`${t.e}/${id}`)).status).toBe(403);
  expect((await t.proprietaire.delete(`${t.e}/${id}`)).status).toBe(204);
  expect((await t.lecteur.get(t.e)).body.estimatifs).toEqual([]);
  expect((await t.auteur.get(`${t.e}/${id}/csv`)).status).toBe(404);
});

it("l'auteur devenu lecteur retire encore son estimatif, et rien d'autre ; parti, seul le propriétaire le peut", async () => {
  const t = await preparer("pc8");
  const { form } = await t.apercevoir();
  const publier = async () => (await t.auteur.post(t.e).send(form)).body.estimation.id as string;
  const premier = await publier(), second = await publier();
  // Un nom fait d'un caractère invisible est celui d'un membre sans nom.
  await pool.query("UPDATE users SET display_name = $2 WHERE email = $1", ["pc8-l@example.com", "\u200b"]);
  expect((await t.auteur.post(t.e + "/apercu").send(t.brouillon)).body.lecteurs).toContainEqual({ nom: null, role: "lecteur" });
  expect((await t.proprietaire.patch(`/projects/${t.projet}/members/${t.membreId}`).send({ role: "lecteur" })).status).toBe(200);
  const retirables = async (qui: typeof t.auteur) => (await qui.get(t.e)).body.estimatifs.map((x: { id: string; peutRetirer: boolean }) => [x.id, x.peutRetirer]);
  expect(await retirables(t.auteur)).toEqual([[second, true], [premier, true]]);
  expect(await retirables(t.lecteur)).toEqual([[second, false], [premier, false]]);
  expect((await t.auteur.post(t.e).send(form)).status).toBe(403);
  expect((await t.lecteur.delete(`${t.e}/${premier}`)).status).toBe(403);
  expect((await t.auteur.delete(`${t.e}/${premier}`)).status).toBe(204);
  // Déjà retiré, ou d'un autre : le lecteur est refusé de la même façon.
  expect((await t.auteur.delete(`${t.e}/${premier}`)).status).toBe(403);
  // Parti du projet, il n'y voit plus rien ; son estimatif reste, le propriétaire peut le retirer.
  expect((await t.proprietaire.delete(`/projects/${t.projet}/members/${t.membreId}`)).status).toBeLessThan(300);
  expect((await t.auteur.delete(`${t.e}/${second}`)).status).toBe(404);
  expect((await t.lecteur.delete(`${t.e}/${second}`)).status).toBe(403);
  expect(await retirables(t.proprietaire)).toEqual([[second, true]]);
  expect((await t.proprietaire.delete(`${t.e}/${second}`)).status).toBe(204);
  expect(await total()).toBe(0);
});

it("ne publie rien si la Planche, le droit ou l'accès changent pendant la mesure", async () => {
  const t = await preparer("pc2");
  const { form } = await t.apercevoir();
  pendant.faire = t.renommer;
  const changee = await t.auteur.post(t.e).send(form);
  expect([changee.status, changee.body]).toEqual([409, { error: "planche_changee" }]);
  const u = await preparer("pc3"), { form: f } = await u.apercevoir();
  pendant.faire = async () => { expect((await u.proprietaire.delete(`/projects/${u.projet}/members/${u.membreId}`)).status).toBeLessThan(300); };
  expect((await u.auteur.post(u.e).send(f)).status).toBe(404);
  expect(await total()).toBe(0);
});

it("un autre projet, une autre personne : introuvable ou refusé", async () => {
  const t = await preparer("pc4"), autre = await preparer("pc5");
  const { form } = await t.apercevoir();
  expect((await t.auteur.post(autre.e).send(form)).status).toBe(404);
  expect((await autre.auteur.post(t.e).send(form)).status).toBe(404);
  // Le propriétaire du projet n'a pas la Planche de l'auteur : il ne peut ni la mesurer, ni la publier.
  expect((await t.proprietaire.post(t.e + "/lignes").send(t.contexte)).status).toBe(404);
  expect((await t.proprietaire.post(t.e).send(form)).status).toBe(404);
  const id = (await t.auteur.post(t.e).send(form)).body.estimation.id as string;
  expect((await autre.lecteur.get(t.e)).status).toBe(404);
  expect((await autre.auteur.delete(`${autre.e}/${id}`)).status).toBe(404);
  expect(await total()).toBe(1);
});

it("compare un estimatif classé sans garder de verrou ; une ligne non évaluée ou un changement en cours ne donnent aucun coût", async () => {
  const t = await preparer("pc6", true);
  const id = (await t.auteur.post(t.e).send((await t.apercevoir()).form)).body.estimation.id as string;
  const { portee: _portee, ...source } = t.contexte;
  const demande = { ...source, estimatif: id };
  expect((await t.auteur.post(t.e + "/comparer").send(demande)).body).toEqual({ devise: "CHF", colonnes: [{ variante: null, montant: "138", motif: null }] });
  expect((await t.proprietaire.post(t.e + "/comparer").send(demande)).status).toBe(404);
  pendant.faire = async () => { expect((await t.auteur.delete(`${t.e}/${id}`)).status).toBe(204); };
  expect((await t.auteur.post(t.e + "/comparer").send(demande)).status).toBe(404);
  const u = await preparer("pc7");
  const partiel = (await u.auteur.post(u.e).send((await u.apercevoir()).form)).body.estimation.id as string;
  const { portee: _p, ...s } = u.contexte;
  expect((await u.auteur.post(u.e + "/comparer").send({ ...s, estimatif: partiel })).body.colonnes).toEqual([{ variante: null, montant: null, motif: "couverture" }]);
  pendant.faire = u.renommer;
  expect((await u.auteur.post(u.e + "/comparer").send({ ...s, estimatif: partiel })).status).toBe(409);
});
