/**
 * SU-6b (#687) — champs environnementaux et récits contre PostgreSQL (garde DB-3) : chargement réservé aux versions
 * citées publiées et qualifiées, révision immuable, retrait sans effacement, lecture sans valeur au niveau E0,
 * échantillonnage sans extrapolation ni zéro, récit évalué contre les révisions courantes.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { chargerChampsDans, type FichierChampsLivre } from "../lib/geodata/champs.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";
import { couche as coucheEssai, fichierChamps, recit } from "../test-helpers/champs.js";

const app = createApp();
const API = "/geodata/api";
const DROITS = { consultation: "autorise", stockage: "autorise", calcul: "autorise", tuiles: "autorise", commercial: "autorise", partage: "inconnu", telechargement: "inconnu", export: "inconnu" };

// Une version commune publiée ne s'efface pas (INV-07, déclencheur `geodata_versions_immuables`) : source et versions
// d'essai portent un suffixe propre à l'exécution et restent en base ; seuls champs, récits et fichiers sont nettoyés.
const SUFFIXE = randomUUID().slice(0, 8);
const SOURCE = `gdsrc_champs_${SUFFIXE}`;
const V = { ok: `gdver_ok_${SUFFIXE}`, prep: `gdver_prep_${SUFFIXE}`, noncom: `gdver_noncom_${SUFFIXE}`, aRetirer: `gdver_retrait_${SUFFIXE}` };
const couche = (id: string, revision: string, versionId: string, o: Parameters<typeof coucheEssai>[3] = {}) => coucheEssai(id, revision, versionId, { sourceId: SOURCE, ...o });
const version = (id: string, etat: string, droits: unknown) => pool.query(
  `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, etat) VALUES ($1, $2, $1, encode(sha256(convert_to($1, 'UTF8')), 'hex'), 'T', 'T', $3, 'EPSG:26191', $4) ON CONFLICT (id) DO NOTHING`,
  [id, SOURCE, JSON.stringify(droits), etat]);

async function nettoyer() {
  await pool.query("DELETE FROM geodata_recits");
  await pool.query("DELETE FROM geodata_champs");
  await pool.query("DELETE FROM geodata_fichiers WHERE role = 'champ'");
}
// La remise à zéro (TRUNCATE … CASCADE depuis users) emporte aussi les versions d'essai : source et versions sont
// recréées après elle, avant chaque essai (ON CONFLICT : rien n'est effacé si elles ont survécu).
beforeEach(async () => {
  await resetTestDatabase(pool, ["projects", "sessions", "users"]);
  await nettoyer();
  await pool.query("INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture) VALUES ($1, $1, 'Essai champs', 'Essai', 'climat', 'Essai') ON CONFLICT (id) DO NOTHING", [SOURCE]);
  await version(V.ok, "publiee", DROITS);
  await version(V.prep, "preparation", DROITS);
  await version(V.noncom, "publiee", { ...DROITS, commercial: "inconnu" });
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
      couche("temp", "r1", V.ok), couche("prep", "r1", V.prep), couche("noncom", "r1", V.noncom), couche("absente", "r1", "gdver_inconnue"),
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
    const f1 = { chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r1", V.ok)]) };
    await charger(f1);
    expect((await charger(f1)).couches).toMatchObject({ chargees: 0, inchangees: 1, retirees: 0 });
    const modifiee = couche("temp", "r1", V.ok, { nature: "observed" });
    await expect(charger({ chemin: "champs/essai.json", json: fichierChamps([modifiee]) })).rejects.toThrow(/immuable/);
    expect((await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r2", V.ok, { nature: "observed" })]) })).couches.chargees).toBe(1);
    const lignes = (await pool.query("SELECT revision, retire_le IS NULL AS courante FROM geodata_champs WHERE id = 'temp' ORDER BY revision")).rows;
    expect(lignes).toEqual([{ revision: "r1", courante: false }, { revision: "r2", courante: true }]);
    expect((await charger({ chemin: "champs/essai.json", json: fichierChamps([]) })).couches.retirees).toBe(1);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_champs")).rows[0].n).toBe(2);
  });

  it("un fichier invalide ne charge rien", async () => {
    await expect(charger(
      { chemin: "champs/a.json", json: fichierChamps([couche("temp", "r1", V.ok)]) },
      { chemin: "champs/b.json", json: { schema: "autre" } },
    )).rejects.toThrow(/champs\/b.json/);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_champs")).rows[0].n).toBe(0);
  });
});

describe("SU-6b — API de lecture", () => {
  it("liste, couche, échantillon (interpolé, hors période/hors grille/lacune → null, jamais 0), révision remplacée lisible", async () => {
    await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r1", V.ok)]) });
    const a = await compte();
    const l = await a.get(`${API}/champs`);
    expect(l.status).toBe(200);
    expect(l.body.champs).toEqual([expect.objectContaining({ id: "temp", revision: "r1", niveau: "E2", courante: true, capacites: { valeurs: true, legendeChiffree: true, animation: true, mention: "modelise" } })]);
    const c = await a.get(`${API}/champs/temp`);
    expect(c.body.couche.pas[0].grille.values).toEqual([10, 20, 30, 40]);
    expect(c.body.couche.resultat.methodologyRef).toBe("m1");
    const e = (q: string) => a.get(`${API}/champs/temp/echantillon?${q}`);
    // Coordonnée absente, vide ou faite d'espaces : refusée, jamais lue comme zéro.
    for (const q of ["x=0", "x=&y=0", "x=0&y=", "x=%20&y=0"]) expect((await e(`${q}&instant=2026-07-01T12:00:00Z`)).status, q).toBe(400);
    expect((await e("x=0.5&y=0&instant=2026-07-01T12:00:00Z")).body).toMatchObject({ valeur: 15, niveau: "E2" });
    expect((await e("x=0&y=0&instant=2026-07-01T12:30:00Z")).body.valeur).toBe(15);
    expect((await e("x=1&y=1&instant=2026-07-01T13:00:00Z")).body).toMatchObject({ valeur: null, motif: "non-evaluee" });
    expect((await e("x=5&y=0&instant=2026-07-01T12:00:00Z")).body.valeur).toBeNull();
    expect((await e("x=0&y=0&instant=2026-07-02T12:00:00Z")).body.valeur).toBeNull();
    expect((await e("x=a&y=0&instant=2026-07-01T12:00:00Z")).status).toBe(400);
    expect((await a.get(`${API}/champs/inconnue`)).status).toBe(404);
    await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r2", V.ok)]) });
    expect((await a.get(`${API}/champs/temp?revision=r1`)).body).toMatchObject({ revision: "r1", courante: false });
    expect((await a.get(`${API}/champs/temp?vue=contexte`)).status).toBe(400);
    expect((await a.get(`${API}/champs/temp?revision=inconnue&vue=contexte`)).status).toBe(404);
    const contexte = await a.get(`${API}/champs/temp?revision=r1&vue=contexte`);
    expect(contexte.status).toBe(200);
    expect(contexte.body).toEqual({
      id: "temp", revision: "r1", niveau: "E2", crs: "EPSG:26191", unite: "degC",
      methode: "m1", rapportQualite: "q1", sources: [{ datasetId: SOURCE, versionId: V.ok }],
      instants: ["2026-07-01T12:00:00Z", "2026-07-01T13:00:00Z"], animation: true,
      grille: { x0: 0, y0: 0, dx: 1, dy: 1, xmax: 1, ymax: 1 },
    });
    expect((await e("revision=r1&x=0.5&y=0&instant=2026-07-01T12:00:00Z")).body).toMatchObject({
      id: "temp", revision: "r1", niveau: "E2", crs: "EPSG:26191", unite: "degC", valeur: 15,
    });
  });

  it("niveau illustratif (E0) : décrit, aucune valeur servie", async () => {
    await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("scen", "r1", V.ok, { nature: "scenario", value: 42 })]) });
    const a = await compte();
    const c = await a.get(`${API}/champs/scen`);
    expect(c.body).toMatchObject({ niveau: "E0", capacites: { valeurs: false, mention: "illustratif" } });
    expect(c.body.couche.pas[0].grille.values).toBeNull();
    const contexte = await a.get(`${API}/champs/scen?revision=r1&vue=contexte`);
    expect(contexte.status).toBe(200);
    expect(contexte.body).toMatchObject({ id: "scen", revision: "r1", niveau: "E0", animation: false, rapportQualite: "q1" });
    expect(contexte.body.grille).not.toHaveProperty("values");
    expect(contexte.body).not.toHaveProperty("couche");
    // La valeur du résultat E0 n'est pas servie ; sa provenance reste jointe.
    expect(c.body.couche.resultat).toMatchObject({ value: null, methodologyRef: "m1", qualityReportId: "q1" });
    expect((await a.get(`${API}/champs/scen/echantillon?x=0&y=0&instant=2026-07-01T12:00:00Z`)).body).toMatchObject({ valeur: null, motif: "niveau-illustratif" });
  });

  it("récit : évalué contre les révisions courantes ; référence périmée → E0 signalée", async () => {
    await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r1", V.ok)], [recit("ilot", "1", [{ id: "temp", revision: "r1" }])]) });
    const a = await compte();
    expect((await a.get(`${API}/recits`)).body.recits).toEqual([{ id: "ilot", revision: "1", titre: "Récit ilot", niveau: "E2" }]);
    expect((await a.get(`${API}/recits/ilot`)).body.evaluation).toMatchObject({ niveau: "E2", motifs: [] });
    await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r2", V.ok)], [recit("ilot", "1", [{ id: "temp", revision: "r1" }])]) });
    expect((await a.get(`${API}/recits/ilot`)).body.evaluation).toMatchObject({ niveau: "E0", motifs: ["revision-perimee"] });
  });

  it("version citée retirée après l'import : la couche (et ses anciennes révisions) n'est plus servie, le récit la dit inconnue", async () => {
    await version(V.aRetirer, "publiee", DROITS);
    await charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", "r1", V.aRetirer)], [recit("ilot", "1", [{ id: "temp", revision: "r1" }])]) });
    const a = await compte();
    await pool.query("UPDATE geodata_versions SET etat = 'retiree', retiree_le = now(), motif_retrait = 'Essai de retrait' WHERE id = $1", [V.aRetirer]);
    expect((await a.get(`${API}/champs`)).body.champs).toEqual([]);
    const c = await a.get(`${API}/champs/temp`);
    expect(c.status).toBe(409);
    expect(c.body).toMatchObject({ error: "champ_non_qualifie", motifs: [`${V.aRetirer} : version non publiée`] });
    expect((await a.get(`${API}/champs/temp?revision=r1`)).status).toBe(409);
    expect((await a.get(`${API}/champs/temp?revision=r1&vue=contexte`)).status).toBe(409);
    expect((await a.get(`${API}/champs/temp/echantillon?revision=r1&x=0&y=0&instant=2026-07-01T12:00:00Z`)).status).toBe(409);
    expect((await a.get(`${API}/champs/temp/echantillon?x=0&y=0&instant=2026-07-01T12:00:00Z`)).status).toBe(409);
    expect((await a.get(`${API}/recits/ilot`)).body.evaluation).toMatchObject({ niveau: "E0", motifs: ["reference-inconnue"] });
  });

  it("compte connecté exigé", async () => {
    expect((await request(app).get(`${API}/champs`)).status).toBe(401);
  });
});
