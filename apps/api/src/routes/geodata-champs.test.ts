/**
 * SU-6b (#687) — champs environnementaux et récits contre PostgreSQL (garde DB-3) : chargement réservé aux versions
 * citées publiées et qualifiées, révision immuable, retrait sans effacement, lecture sans valeur au niveau E0,
 * échantillonnage sans extrapolation ni zéro, récit évalué contre les révisions courantes.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { chargerChampsDans, type FichierChampsLivre } from "../lib/geodata/champs.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { couche, fichierChamps, recit } from "../test-helpers/champs.js";

const app = createApp();
const API = "/geodata/api";
const DROITS = { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise", commercial: "autorise", partage: "inconnu", telechargement: "inconnu", export: "inconnu" };

async function nettoyer() {
  await pool.query("DELETE FROM geodata_recits");
  await pool.query("DELETE FROM geodata_champs");
  await pool.query("DELETE FROM geodata_fichiers WHERE role = 'champ'");
  await pool.query("DELETE FROM geodata_versions WHERE source_id = 'gdsrc_champs'");
  await pool.query("DELETE FROM geodata_sources WHERE id = 'gdsrc_champs'");
}
beforeEach(async () => {
  await resetTestDatabase(pool, ["projects", "sessions", "users"]);
  await nettoyer();
  await pool.query("INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture) VALUES ('gdsrc_champs', 'essai-champs', 'Essai champs', 'Essai', 'climat', 'Essai')");
  const version = (id: string, etat: string, droits: unknown, n: string) => pool.query(
    `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, etat) VALUES ($1, 'gdsrc_champs', $1, $2, 'T', 'T', $3, 'EPSG:26191', $4)`,
    [id, n.repeat(64), JSON.stringify(droits), etat]);
  await version("gdver_ok", "publiee", DROITS, "a");
  await version("gdver_prep", "preparation", DROITS, "b");
  await version("gdver_noncom", "publiee", { ...DROITS, commercial: "inconnu" }, "c");
});
afterAll(async () => { await nettoyer(); await pool.end(); });

async function charger(...fichiers: { chemin: string; json: unknown }[]) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const livres: FichierChampsLivre[] = fichiers.map((f) => ({ chemin: f.chemin, contenu: Buffer.from(JSON.stringify(f.json)) }));
    const bilan = await chargerChampsDans(client, livres);
    await client.query("COMMIT");
    return bilan;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally { client.release(); }
}
async function compte() {
  const client = request.agent(app);
  expect((await inscrire(client, "champs@example.com", "correct-horse-battery")).status).toBe(201);
  return client;
}

describe("SU-6b — chargement des champs", () => {
  it("retient les couches qualifiées, refuse et dit les autres ; archive le fichier tel quel", async () => {
    const b = await charger({ chemin: "champs/essai.json", json: fichierChamps([
      couche("temp", "r1", "gdver_ok"), couche("prep", "r1", "gdver_prep"), couche("noncom", "r1", "gdver_noncom"), couche("absente", "r1", "gdver_x"),
    ], [recit("ilot", "1", [{ id: "temp", revision: "r1" }])]) });
    expect(b.couches.chargees).toBe(1);
    expect(b.couches.refusees.map((r) => r.id)).toEqual(["prep", "noncom", "absente"]);
    expect(b.couches.refusees[1]!.motifs.join()).toContain("commercial");
    expect(b.recits.charges).toBe(1);
    const [f] = (await pool.query("SELECT role, source_cle FROM geodata_fichiers WHERE chemin = 'champs/essai.json'")).rows;
    expect(f).toEqual({ role: "champ", source_cle: null });
    const [l] = (await pool.query("SELECT niveau, instants, sorte FROM geodata_champs WHERE id = 'temp'")).rows;
    expect(l).toEqual({ niveau: "E2", instants: ["2026-07-01T12:00:00Z", "2026-07-01T13:00:00Z"], sorte: "scalaire" });
  });

  it("idempotent ; révision immuable ; nouvelle révision → l'ancienne reste lisible, retirée ; couche plus livrée → retirée", async () => {
    const f1 = { chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r1", "gdver_ok")]) };
    await charger(f1);
    expect((await charger(f1)).couches).toMatchObject({ chargees: 0, inchangees: 1, retirees: 0 });
    const modifiee = couche("temp", "r1", "gdver_ok", { nature: "observed" });
    await expect(charger({ chemin: "champs/essai.json", json: fichierChamps([modifiee]) })).rejects.toThrow(/immuable/);
    expect((await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r2", "gdver_ok", { nature: "observed" })]) })).couches.chargees).toBe(1);
    const lignes = (await pool.query("SELECT revision, retire_le IS NULL AS courante FROM geodata_champs WHERE id = 'temp' ORDER BY revision")).rows;
    expect(lignes).toEqual([{ revision: "r1", courante: false }, { revision: "r2", courante: true }]);
    expect((await charger({ chemin: "champs/essai.json", json: fichierChamps([]) })).couches.retirees).toBe(1);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_champs")).rows[0].n).toBe(2);
  });

  it("un fichier invalide ne charge rien", async () => {
    await expect(charger(
      { chemin: "champs/a.json", json: fichierChamps([couche("temp", "r1", "gdver_ok")]) },
      { chemin: "champs/b.json", json: { schema: "autre" } },
    )).rejects.toThrow(/champs\/b.json/);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_champs")).rows[0].n).toBe(0);
  });
});

describe("SU-6b — API de lecture", () => {
  it("liste, couche, échantillon (interpolé, hors période/hors grille/lacune → null, jamais 0), révision remplacée lisible", async () => {
    await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r1", "gdver_ok")]) });
    const a = await compte();
    const l = await a.get(`${API}/champs`);
    expect(l.status).toBe(200);
    expect(l.body.champs).toEqual([expect.objectContaining({ id: "temp", revision: "r1", niveau: "E2", courante: true, capacites: { valeurs: true, legendeChiffree: true, animation: true, mention: "modelise" } })]);
    const c = await a.get(`${API}/champs/temp`);
    expect(c.body.couche.pas[0].grille.values).toEqual([10, 20, 30, 40]);
    expect(c.body.couche.resultat.methodologyRef).toBe("m1");
    const e = (q: string) => a.get(`${API}/champs/temp/echantillon?${q}`);
    expect((await e("x=0.5&y=0&instant=2026-07-01T12:00:00Z")).body).toMatchObject({ valeur: 15, niveau: "E2" });
    expect((await e("x=0&y=0&instant=2026-07-01T12:30:00Z")).body.valeur).toBe(15);
    expect((await e("x=1&y=1&instant=2026-07-01T13:00:00Z")).body).toMatchObject({ valeur: null, motif: "non-evaluee" });
    expect((await e("x=5&y=0&instant=2026-07-01T12:00:00Z")).body.valeur).toBeNull();
    expect((await e("x=0&y=0&instant=2026-07-02T12:00:00Z")).body.valeur).toBeNull();
    expect((await e("x=a&y=0&instant=2026-07-01T12:00:00Z")).status).toBe(400);
    expect((await a.get(`${API}/champs/inconnue`)).status).toBe(404);
    await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r2", "gdver_ok")]) });
    expect((await a.get(`${API}/champs/temp?revision=r1`)).body).toMatchObject({ revision: "r1", courante: false });
  });

  it("niveau illustratif (E0) : décrit, aucune valeur servie", async () => {
    await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("scen", "r1", "gdver_ok", { nature: "scenario", value: 42 })]) });
    const a = await compte();
    const c = await a.get(`${API}/champs/scen`);
    expect(c.body).toMatchObject({ niveau: "E0", capacites: { valeurs: false, mention: "illustratif" } });
    expect(c.body.couche.pas[0].grille.values).toBeNull();
    // La valeur du résultat E0 n'est pas servie ; sa provenance reste jointe.
    expect(c.body.couche.resultat).toMatchObject({ value: null, methodologyRef: "m1", qualityReportId: "q1" });
    expect((await a.get(`${API}/champs/scen/echantillon?x=0&y=0&instant=2026-07-01T12:00:00Z`)).body).toMatchObject({ valeur: null, motif: "niveau-illustratif" });
  });

  it("récit : évalué contre les révisions courantes ; référence périmée → E0 signalée", async () => {
    await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r1", "gdver_ok")], [recit("ilot", "1", [{ id: "temp", revision: "r1" }])]) });
    const a = await compte();
    expect((await a.get(`${API}/recits`)).body.recits).toEqual([{ id: "ilot", revision: "1", titre: "Récit ilot", niveau: "E2" }]);
    expect((await a.get(`${API}/recits/ilot`)).body.evaluation).toMatchObject({ niveau: "E2", motifs: [] });
    await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r2", "gdver_ok")], [recit("ilot", "1", [{ id: "temp", revision: "r1" }])]) });
    expect((await a.get(`${API}/recits/ilot`)).body.evaluation).toMatchObject({ niveau: "E0", motifs: ["revision-perimee"] });
  });

  it("version citée retirée après l'import : la couche (et ses anciennes révisions) n'est plus servie, le récit la dit inconnue", async () => {
    await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r1", "gdver_ok")], [recit("ilot", "1", [{ id: "temp", revision: "r1" }])]) });
    const a = await compte();
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', motif_retrait = 'Essai de retrait' WHERE id = 'gdver_ok'");
    expect((await a.get(`${API}/champs`)).body.champs).toEqual([]);
    const c = await a.get(`${API}/champs/temp`);
    expect(c.status).toBe(409);
    expect(c.body).toMatchObject({ error: "champ_non_qualifie", motifs: ["gdver_ok : version non publiée"] });
    expect((await a.get(`${API}/champs/temp?revision=r1`)).status).toBe(409);
    expect((await a.get(`${API}/champs/temp/echantillon?x=0&y=0&instant=2026-07-01T12:00:00Z`)).status).toBe(409);
    expect((await a.get(`${API}/recits/ilot`)).body.evaluation).toMatchObject({ niveau: "E0", motifs: ["reference-inconnue"] });
  });

  it("compte connecté exigé", async () => {
    expect((await request(app).get(`${API}/champs`)).status).toBe(401);
  });
});
