/**
 * Colorgram CG-C (#692) — intégration contre PostgreSQL (garde DB-3) : brouillon par compte × carte (création,
 * réhydratation exacte, conflit multi-onglets 409, plafond), palettes privées et favoris (isolation entre comptes,
 * révision attendue), style enregistré avec la carte (anciennes cartes sans style, composition inchangée, duplication),
 * export (le style n'emporte ni fond tiers ni secret et ne contourne aucun refus), catalogue vide puis chargé.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { appliquer, COMPOSITION_INITIALE, createColorgramSession, editColorgramSession, originalColorgramPalette, resolvePalette, type SessionColorgram } from "@parcours/geodata-model";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { chargerCatalogueDans, SCHEMA_AMBIANCES, SCHEMA_PALETTES_DEMO } from "../lib/geodata/colorgram.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => {
  await resetTestDatabase(pool, ["projects", "sessions", "users"]);
  await pool.query("DELETE FROM geodata_colorgram_palettes_demo");
  await pool.query("DELETE FROM geodata_colorgram_ambiances");
});
afterAll(async () => { await pool.end(); });

const API = "/geodata/api";
async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return client;
}
const meta = (id: string) => ({ id, at: "2026-12-05T17:00:00.000Z", action: id });
function session(carte: string, hex = "#123456"): SessionColorgram {
  const s = createColorgramSession(carte, "1", meta("h0"));
  const e = editColorgramSession(s, { type: "modifier", id: s.draft.colors[0]!.id, hex }, meta("h1"));
  if (!e.ok) throw new Error(e.path);
  const v = editColorgramSession(e.value, { type: "verrouiller", id: s.draft.colors[1]!.id, locked: true }, meta("h2"));
  if (!v.ok) throw new Error(v.path);
  return appliquer(v.value);
}

describe("Colorgram — brouillon par compte × carte", () => {
  it("crée, relit exactement (HEX, verrous, historique, curseur), remplace sous révision ; 409 sur révision périmée", async () => {
    const a = await compte("cg-a@example.com");
    const s = session("gdcarte_x");
    expect((await a.get(`${API}/colorgram/brouillons/gdcarte_x`)).status).toBe(404);
    const c = await a.put(`${API}/colorgram/brouillons/gdcarte_x`).send({ revisionAttendue: null, session: s });
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ carte: "gdcarte_x", revision: 1 });
    expect((await a.get(`${API}/colorgram/brouillons/gdcarte_x`)).body.session).toEqual(JSON.parse(JSON.stringify(s)));
    // Deuxième onglet qui crée aussi : conflit, l'état courant est renvoyé.
    const double = await a.put(`${API}/colorgram/brouillons/gdcarte_x`).send({ revisionAttendue: null, session: s });
    expect(double.status).toBe(409);
    expect(double.body).toMatchObject({ error: "revision_conflict", revisionCourante: 1 });
    const s2 = session("gdcarte_x", "#ABCDEF");
    const m = await a.put(`${API}/colorgram/brouillons/gdcarte_x`).send({ revisionAttendue: 1, session: s2 });
    expect(m.status).toBe(200);
    expect(m.body.revision).toBe(2);
    const perimee = await a.put(`${API}/colorgram/brouillons/gdcarte_x`).send({ revisionAttendue: 1, session: s });
    expect(perimee.status).toBe(409);
    expect(perimee.body.revisionCourante).toBe(2);
    expect(perimee.body.brouillon.session.draft.colors[0].hex).toBe("#ABCDEF");
    expect((await a.get(`${API}/colorgram/brouillons`)).body.brouillons.map((b: { carte: string }) => b.carte)).toEqual(["gdcarte_x"]);
    expect((await a.delete(`${API}/colorgram/brouillons/gdcarte_x`)).status).toBe(204);
    expect((await a.get(`${API}/colorgram/brouillons/gdcarte_x`)).status).toBe(404);
  });

  it("le brouillon n'écrase jamais une carte enregistrée", async () => {
    const a = await compte("cg-b@example.com");
    const carte = await a.post(`${API}/cartes`).send({ nom: "Casablanca", composition: COMPOSITION_INITIALE });
    const s = session(carte.body.id);
    expect((await a.put(`${API}/colorgram/brouillons/${carte.body.id}`).send({ revisionAttendue: null, session: s })).status).toBe(201);
    const relue = await a.get(`${API}/cartes/${carte.body.id}`);
    expect(relue.body).toMatchObject({ revision: 1, colorgram: null, composition: carte.body.composition });
  });

  it("entrées hostiles : autre carte, session corrompue, révision non entière, identifiant de carte invalide, champs inconnus écartés", async () => {
    const a = await compte("cg-c@example.com");
    const s = session("gdcarte_y");
    expect((await a.put(`${API}/colorgram/brouillons/gdcarte_z`).send({ revisionAttendue: null, session: s })).body).toMatchObject({ error: "session_invalide", details: "mapId" });
    expect((await a.put(`${API}/colorgram/brouillons/gdcarte_y`).send({ revisionAttendue: null, session: { ...s, cursor: -1 } })).status).toBe(400);
    expect((await a.put(`${API}/colorgram/brouillons/gdcarte_y`).send({ revisionAttendue: "1", session: s })).body.champs).toEqual(["revisionAttendue"]);
    expect((await a.put(`${API}/colorgram/brouillons/gdcarte_y`).send({ session: s })).status).toBe(400);
    expect((await a.get(`${API}/colorgram/brouillons/${encodeURIComponent("a b")}`)).status).toBe(400);
    const c = await a.put(`${API}/colorgram/brouillons/gdcarte_y`).send({ revisionAttendue: null, session: { ...s, cleFournisseur: "sk-secret", draft: { ...s.draft, tuiles: "https://x" } } });
    expect(c.status).toBe(201);
    const { rows } = await pool.query("SELECT session::text AS t FROM geodata_colorgram_brouillons");
    expect(rows[0].t).not.toMatch(/sk-secret|tuiles/);
  });

  it("isolation : un autre compte ne lit, n'écrase ni ne supprime le brouillon (même identifiant de carte) ; sans session : 401", async () => {
    const a = await compte("cg-d@example.com");
    const b = await compte("cg-e@example.com");
    await a.put(`${API}/colorgram/brouillons/gdcarte_p`).send({ revisionAttendue: null, session: session("gdcarte_p") });
    expect((await b.get(`${API}/colorgram/brouillons/gdcarte_p`)).status).toBe(404);
    expect((await b.get(`${API}/colorgram/brouillons`)).body.brouillons).toEqual([]);
    expect((await b.put(`${API}/colorgram/brouillons/gdcarte_p`).send({ revisionAttendue: 1, session: session("gdcarte_p", "#000000") })).status).toBe(404);
    expect((await b.delete(`${API}/colorgram/brouillons/gdcarte_p`)).status).toBe(404);
    // Le compte B crée son propre brouillon pour le même identifiant : deux lignes distinctes.
    expect((await b.put(`${API}/colorgram/brouillons/gdcarte_p`).send({ revisionAttendue: null, session: session("gdcarte_p", "#000000") })).status).toBe(201);
    expect((await a.get(`${API}/colorgram/brouillons/gdcarte_p`)).body.session.draft.colors[0].hex).toBe("#123456");
    expect((await request(app).get(`${API}/colorgram/brouillons/gdcarte_p`)).status).toBe(401);
    expect((await request(app).get(`${API}/colorgram/catalogue`)).status).toBe(401);
  });
});

describe("Colorgram — palettes privées et favoris", () => {
  it("enregistre, liste, renomme sous révision (409 si périmée), supprime avec son favori", async () => {
    const a = await compte("cg-f@example.com");
    const palette = originalColorgramPalette();
    const c = await a.post(`${API}/colorgram/palettes`).send({ nom: "  Nuit ", palette });
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ nom: "Nuit", revision: 1, palette });
    const id = c.body.id as string;
    expect((await a.get(`${API}/colorgram/palettes`)).body.palettes.map((p: { id: string }) => p.id)).toEqual([id]);
    const r = await a.patch(`${API}/colorgram/palettes/${id}`).send({ revisionAttendue: 1, nom: "Nuit 2" });
    expect(r.body).toMatchObject({ nom: "Nuit 2", revision: 2 });
    const perimee = await a.patch(`${API}/colorgram/palettes/${id}`).send({ revisionAttendue: 1, nom: "X" });
    expect(perimee.status).toBe(409);
    expect(perimee.body).toMatchObject({ revisionCourante: 2, palette: { nom: "Nuit 2" } });
    expect((await a.put(`${API}/colorgram/favoris/personnelle/${id}`)).status).toBe(204);
    expect((await a.put(`${API}/colorgram/favoris/personnelle/${id}`)).status).toBe(204);
    expect((await a.get(`${API}/colorgram/favoris`)).body.favoris).toMatchObject([{ genre: "personnelle", paletteId: id }]);
    expect((await a.delete(`${API}/colorgram/palettes/${id}`)).status).toBe(204);
    expect((await a.get(`${API}/colorgram/favoris`)).body.favoris).toEqual([]);
    expect((await a.get(`${API}/colorgram/palettes`)).body.palettes).toEqual([]);
  });

  it("refuse nom ou palette invalides ; un favori vers une palette inexistante ou d'un autre compte → 404", async () => {
    const a = await compte("cg-g@example.com");
    const b = await compte("cg-h@example.com");
    expect((await a.post(`${API}/colorgram/palettes`).send({ nom: "", palette: originalColorgramPalette() })).body.champs).toEqual(["nom"]);
    expect((await a.post(`${API}/colorgram/palettes`).send({ nom: "X", palette: { ...originalColorgramPalette(), mood: "Inventee" } })).body.error).toBe("palette_invalide");
    expect((await a.post(`${API}/colorgram/palettes`).send({ nom: "X", palette: "rouge" })).status).toBe(400);
    const c = await a.post(`${API}/colorgram/palettes`).send({ nom: "A", palette: originalColorgramPalette() });
    expect((await b.get(`${API}/colorgram/palettes`)).body.palettes).toEqual([]);
    expect((await b.patch(`${API}/colorgram/palettes/${c.body.id}`).send({ revisionAttendue: 1, nom: "Volée" })).status).toBe(404);
    expect((await b.delete(`${API}/colorgram/palettes/${c.body.id}`)).status).toBe(404);
    expect((await b.put(`${API}/colorgram/favoris/personnelle/${c.body.id}`)).status).toBe(404);
    expect((await a.put(`${API}/colorgram/favoris/demonstration/demo-inexistante`)).status).toBe(404);
    expect((await a.put(`${API}/colorgram/favoris/public/x`)).status).toBe(400);
    expect((await a.patch(`${API}/colorgram/palettes/pas-un-uuid`).send({ revisionAttendue: 1, nom: "X" })).status).toBe(404);
  });
});

describe("Colorgram — style enregistré avec la carte", () => {
  it("ancienne carte : colorgram null ; Enregistrer la carte porte le style résolu par le serveur, sous révision ; null revient aux défauts", async () => {
    const a = await compte("cg-i@example.com");
    const carte = await a.post(`${API}/cartes`).send({ nom: "Rabat", composition: COMPOSITION_INITIALE });
    expect(carte.body.colorgram).toBeNull();
    const palette = session(carte.body.id).applied;
    const style = resolvePalette(palette);
    const m = await a.put(`${API}/cartes/${carte.body.id}`).send({ revisionAttendue: 1, colorgram: { palette, styleRevision: style.styleRevision } });
    expect(m.status).toBe(200);
    expect(m.body).toMatchObject({ revision: 2, colorgram: { schemaVersion: 1, palette, style }, composition: carte.body.composition });
    // Révision périmée : 409, rien n'est écrit.
    expect((await a.put(`${API}/cartes/${carte.body.id}`).send({ revisionAttendue: 1, colorgram: null })).status).toBe(409);
    // Style incohérent (révision de style différente) : refusé.
    expect((await a.put(`${API}/cartes/${carte.body.id}`).send({ revisionAttendue: 2, colorgram: { palette, styleRevision: "faux" } })).body.error).toBe("colorgram_invalide");
    // Un enregistrement du nom seul garde le style.
    expect((await a.put(`${API}/cartes/${carte.body.id}`).send({ revisionAttendue: 2, nom: "Rabat 2" })).body.colorgram.style).toEqual(style);
    // Duplication : la copie garde le style.
    expect((await a.post(`${API}/cartes/${carte.body.id}/dupliquer`).send({})).body.colorgram.style).toEqual(style);
    const r = await a.put(`${API}/cartes/${carte.body.id}`).send({ revisionAttendue: 3, colorgram: null });
    expect(r.body).toMatchObject({ revision: 4, colorgram: null });
  });

  it("une carte créée par l'ancien client (sans champ colorgram) et une ligne rangée illisible restent lisibles, avec les défauts natifs", async () => {
    const a = await compte("cg-j@example.com");
    const carte = await a.post(`${API}/cartes`).send({ nom: "Ancienne" });
    expect(carte.status).toBe(201);
    await pool.query("UPDATE geodata_cartes SET colorgram = '{\"schemaVersion\":1,\"palette\":{\"faux\":true}}'::jsonb WHERE id = $1", [carte.body.id]);
    const r = await a.get(`${API}/cartes/${carte.body.id}`);
    expect(r.status).toBe(200);
    expect(r.body.colorgram).toBeNull();
    // Contrainte en base : une forme non versionnée est refusée.
    await expect(pool.query("UPDATE geodata_cartes SET colorgram = '[]'::jsonb WHERE id = $1", [carte.body.id])).rejects.toThrow();
  });

  it("export : le style n'emporte ni fond tiers ni secret et ne lève aucun refus de fond", async () => {
    const a = await compte("cg-k@example.com");
    const composition = { ...COMPOSITION_INITIALE, fond: "navigateur:maptiler-streets" };
    const carte = await a.post(`${API}/cartes`).send({ nom: "Fond tiers", composition, colorgram: { palette: { ...originalColorgramPalette(), cle: "sk-secret" }, fond: "maptiler" } });
    expect(carte.status).toBe(201);
    const { rows } = await pool.query("SELECT colorgram::text AS t FROM geodata_cartes WHERE id = $1", [carte.body.id]);
    expect(rows[0].t).not.toMatch(/sk-secret|maptiler|navigateur/);
    const exp = await a.post(`${API}/exports`).send({ carteId: carte.body.id, revisionAttendue: 1 });
    expect(exp.status).toBe(201);
    expect(exp.body.etat).toBe("refuse");
    expect(exp.body.refus.map((r: { titre: string }) => r.titre)).toContain("Fond de fournisseur");
    expect(JSON.stringify(exp.body)).not.toMatch(/sk-secret|#[0-9A-F]{6}/);
  });
});

describe("Colorgram — catalogue en base (D-GD-29)", () => {
  it("vide : états « vide », aucune donnée embarquée ; chargé par la chaîne d'import : ambiances et palettes lues en base", async () => {
    const a = await compte("cg-l@example.com");
    const vide = await a.get(`${API}/colorgram/catalogue`);
    expect(vide.body).toMatchObject({ ambiances: [], palettes: [], etats: { ambiances: "vide", palettes: "vide" } });
    const palette = { ...originalColorgramPalette(), colors: originalColorgramPalette().colors.slice(0, 4) };
    const demo = { ...palette, bindings: { ...palette.bindings, studyBoundary: null, water: null } };
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await chargerCatalogueDans(client, {
        ambiances: Buffer.from(JSON.stringify({ schema: SCHEMA_AMBIANCES, version: "essai", source: { libelle: "Essai", licence: null }, ambiances: [{ id: "Night", hue: 230, saturation: 30, lightness: 20 }] })),
        palettes: Buffer.from(JSON.stringify({ schema: SCHEMA_PALETTES_DEMO, version: "essai", source: { libelle: "Essai", licence: null }, palettes: [{ id: "demo-001", nom: "Brume", publieeLe: "2026-12-05", palette: demo }] })),
      });
      await client.query("COMMIT");
    } finally { client.release(); }
    const r = await a.get(`${API}/colorgram/catalogue`);
    expect(r.body.ambiances).toEqual([{ id: "Night", hue: 230, saturation: 30, lightness: 20 }]);
    expect(r.body.palettes).toEqual([{ id: "demo-001", nom: "Brume", publieeLe: "2026-12-05", palette: demo }]);
    expect(r.body.etats).toEqual({ ambiances: "chargees", palettes: "chargees" });
    expect(r.body.fichiers.map((f: { chemin: string }) => f.chemin)).toEqual(["colorgram/ambiances.json", "colorgram/palettes-demonstration.json"]);
    expect((await a.put(`${API}/colorgram/favoris/demonstration/demo-001`)).status).toBe(204);
  });
});
