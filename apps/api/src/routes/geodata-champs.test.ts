/**
 * SU-6b (#687) — champs environnementaux et récits contre PostgreSQL (garde DB-3) : chargement réservé aux versions
 * citées publiées et qualifiées, révision immuable, retrait sans effacement, lecture sans valeur au niveau E0,
 * échantillonnage sans extrapolation ni zéro, récit évalué contre les révisions courantes ; récits enregistrés par compte.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { REVISIONS_PAR_RECIT } from "@parcours/geodata-model";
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
async function compte(email = "champs@example.com") {
  const client = request.agent(app);
  expect((await inscrire(client, email, "correct-horse-battery")).status).toBe(201);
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

describe("E57 — champ lu depuis la version publiée d'une source", () => {
  const octets = readFileSync(new URL("../../../../docs/geodata/sources/donnees/chirps-mar-precipitations-mensuelles-2025.tif", import.meta.url));
  const empreinte = createHash("sha256").update(octets).digest("hex");
  const cle = `essai-pluie-${SUFFIXE}`, chemin = `donnees/${cle}.tif`;
  const pas = [1, 2, 3].map((m) => ({ bande: m + 1, debut: `2025-0${m}-01`, fin: `2025-0${m}-${m === 2 ? 28 : 31}` }));
  const fichier = (o: object = {}) => ({ chemin: "champs/essai.json", json: { ...fichierChamps([]), couchesDeVersion: [
    { id: "pluie", sourceCle: cle, nature: "estimated", grandeur: "Cumul mensuel", unite: "mm", agregation: 1, decimales: 1, pas, ...o }] } });
  const archiver = () => pool.query("INSERT INTO geodata_fichiers (chemin, role, source_cle, type_media, taille, empreinte, contenu) VALUES ($1, 'donnees', $2, 'image/tiff', $3, $4, $5) ON CONFLICT (chemin) DO NOTHING", [chemin, cle, octets.length, empreinte, octets]);
  const V_PLUIE = `gdver_pluie_${SUFFIXE}`;
  const preparer = () => pool.query("INSERT INTO geodata_versions (id, source_id, libelle, empreinte, periode, licence, attribution, droits, crs_source, etat) VALUES ($1, $2, 'V', $3, 'Année 2025, par mois', 'CC BY 4.0', 'Crédit', $4, 'EPSG:4326', 'preparation') ON CONFLICT (id) DO NOTHING", [V_PLUIE, cle, empreinte, JSON.stringify(DROITS)]);
  const publier = async () => { await preparer(); await pool.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1 AND etat = 'preparation'", [V_PLUIE]); };
  beforeEach(async () => {
    await pool.query("DELETE FROM geodata_fichiers WHERE chemin = $1", [chemin]);
    await pool.query("INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture) VALUES ($1, $1, 'Pluie', 'Producteur', 'climat', 'Essai') ON CONFLICT (id) DO NOTHING", [cle]);
  });
  afterAll(async () => { await pool.query("DELETE FROM geodata_fichiers WHERE chemin = $1", [chemin]); });

  it("sans version publiée, puis sans fichier archivé : refusé et dit ; ensuite chargé, idempotent, série animable d'une estimation", async () => {
    await preparer();
    expect((await charger(fichier())).couches.refusees[0]!.motifs.join()).toContain("aucune version publiée");
    await publier();
    expect((await charger(fichier())).couches.refusees[0]!.motifs.join()).toContain("pas archivé");
    await archiver();
    expect((await charger(fichier())).couches).toMatchObject({ chargees: 1, refusees: [] });
    expect((await charger(fichier())).couches).toMatchObject({ chargees: 0, inchangees: 1, retirees: 0 });
    const a = await compte();
    const [c] = (await a.get(`${API}/champs`)).body.champs;
    expect(c).toMatchObject({ id: "pluie", niveau: "E1", nature: "estimated", animation: true, unite: "mm", grandeur: "Cumul mensuel", origines: [{ versionId: V_PLUIE, periode: "Année 2025, par mois", attribution: "Crédit" }] });
    const l = (await a.get(`${API}/champs/pluie`)).body;
    expect(l.couche.resultat.inputs[0]).toMatchObject({ datasetId: cle, versionId: V_PLUIE });
    expect(l.couche.pas[1].periode).toEqual({ debut: "2025-02-01", fin: "2025-02-28" });
    expect(l.legende).toMatchObject({ unite: "mm", pas: 3 });
    const e = async (x: number, y: number, instant: string) => (await a.get(`${API}/champs/pluie/echantillon?x=${x}&y=${y}&instant=${instant}`)).body.valeur;
    expect(await e(-7, 32, "2025-02-01T00:00:00Z")).toBeGreaterThan(0);
    // Entre deux mois, en mer ou hors de la grille : non évalué, jamais zéro ni moyenne.
    expect(await e(-7, 32, "2025-02-15T00:00:00Z")).toBeNull();
    expect(await e(-12, 34, "2025-02-01T00:00:00Z")).toBeNull();
    expect(await e(5, 32, "2025-02-01T00:00:00Z")).toBeNull();
  });

  it("autre description : nouvelle révision, l'ancienne retirée et lisible ; un pas seul ne s'anime pas", async () => {
    await publier(); await archiver();
    await charger(fichier());
    expect((await charger(fichier({ pas: pas.slice(0, 1) }))).couches).toMatchObject({ chargees: 1 });
    const a = await compte();
    expect((await a.get(`${API}/champs`)).body.champs).toEqual([expect.objectContaining({ id: "pluie", animation: false, instants: ["2025-01-01T00:00:00Z"] })]);
    expect((await pool.query("SELECT count(*)::int AS n FROM geodata_champs WHERE id = 'pluie'")).rows[0].n).toBe(2);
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
      id: "temp", revision: "r1", niveau: "E2", nature: "modelled", crs: "EPSG:26191", unite: "degC", grandeur: null, parPeriode: false,
      legende: { unite: "degC", min: 10, max: 40, sousMin: false, surMax: false, pas: 2 },
      origines: [expect.objectContaining({ versionId: V.ok, titre: "Essai champs", producteur: "Essai", attribution: "T", palette: null })],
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

describe("GWS-521 — récits enregistrés par compte (migration 0181)", () => {
  const MES = `${API}/mes-recits`;
  const etape = (o: Record<string, unknown> = {}) => ({ id: "e1", titre: "Îlot", texte: "Lecture.", references: [{ sorte: "champ", id: "temp", revision: "r1" }], ...o });
  const corps = (o: Record<string, unknown> = {}) => ({ titre: " Mon récit ", etapes: [etape()], ...o });
  const servir = (revision: string) => charger({ chemin: "champs/essai.json", json: fichierChamps([couche("temp", revision, V.ok)]) });

  it("crée, relit, révise et supprime ; l'ancienne révision reste lisible telle quelle et refuse toute réécriture", async () => {
    await servir("r1");
    const a = await compte();
    const c = await a.post(MES).send(corps());
    expect(c.status).toBe(201);
    expect(c.body).toMatchObject({ revision: 1, revisionCourante: 1, courant: true, recit: { titre: "Mon récit", revision: "1" }, evaluation: { niveau: "E2", motifs: [] } });
    const url = `${MES}/${c.body.recit.id}`;
    expect((await a.put(url).send(corps())).body).toMatchObject({ error: "invalid_input", champs: ["revisionAttendue"] });
    // Même contenu : aucune révision de plus.
    expect((await a.put(url).send({ ...corps(), revisionAttendue: 1 })).body.revision).toBe(1);
    const m = await a.put(url).send({ ...corps({ titre: "Suite" }), revisionAttendue: 1 });
    expect(m.body).toMatchObject({ revision: 2, recit: { titre: "Suite", revision: "2" } });
    const perimee = await a.put(url).send({ ...corps({ titre: "Autre" }), revisionAttendue: 1 });
    expect(perimee.status).toBe(409);
    expect(perimee.body).toMatchObject({ error: "revision_conflict", revisionCourante: 2 });
    expect((await a.get(`${url}?revision=1`)).body).toMatchObject({ revision: 1, revisionCourante: 2, courant: false, recit: { titre: "Mon récit" } });
    expect((await a.get(`${url}?revision=9`)).status).toBe(404);
    expect((await a.get(`${url}?revision=0`)).status).toBe(400);
    expect((await a.get(MES)).body.recits).toMatchObject([{ id: c.body.recit.id, revision: 2, titre: "Suite", etapes: 1, niveau: "E2" }]);
    // La base d'essai masque le code des erreurs SQL : le refus (check_violation, 23514) est constaté dans la base.
    await pool.query(`DO $$ BEGIN
      UPDATE geodata_recits_compte_revisions SET recit = '{}'::jsonb;
      RAISE EXCEPTION 'réécriture admise';
    EXCEPTION WHEN check_violation THEN NULL;
    END $$`);
    expect((await a.delete(url)).status).toBe(204);
    expect((await a.get(url)).status).toBe(404);
    expect((await pool.query("SELECT 1 FROM geodata_recits_compte_revisions WHERE recit_id = $1", [c.body.recit.id])).rowCount).toBe(0);
  });

  it("un récit reste à son compte : introuvable pour un autre, en lecture, en écriture et en suppression ; il part avec son espace", async () => {
    await servir("r1");
    const a = await compte(), b = await compte("champs-b@example.com");
    const id = (await a.post(MES).set("Idempotency-Key", "demande-0001").send(corps())).body.recit.id as string;
    expect((await b.get(MES)).body.recits).toEqual([]);
    expect((await b.get(`${MES}/${id}`)).status).toBe(404);
    expect((await b.get(`${MES}/${id}?revision=1`)).status).toBe(404);
    expect((await b.put(`${MES}/${id}`).send({ ...corps({ titre: "Pris" }), revisionAttendue: 1 })).status).toBe(404);
    expect((await b.delete(`${MES}/${id}`)).status).toBe(404);
    // La clé d'une demande n'ouvre jamais le récit d'un autre compte.
    const autre = await b.post(MES).set("Idempotency-Key", "demande-0001").send(corps());
    expect(autre.status).toBe(201);
    expect(autre.body.recit.id).not.toBe(id);
    expect((await a.get(`${MES}/${id}`)).body.recit.titre).toBe("Mon récit");
    expect((await request(app).get(MES)).status).toBe(401);
    await pool.query("DELETE FROM geodata_espaces WHERE id = (SELECT espace_id FROM geodata_recits_compte WHERE id = $1)", [id]);
    expect((await pool.query("SELECT 1 FROM geodata_recits_compte_revisions WHERE recit_id = $1", [id])).rowCount).toBe(0);
  });

  it("la même demande renvoyée rend le récit déjà créé, même envoyée deux fois à la fois", async () => {
    await servir("r1");
    const a = await compte();
    const envoyer = () => a.post(MES).set("Idempotency-Key", "demande-0001").send(corps());
    const [un, deux] = await Promise.all([envoyer(), envoyer()]);
    expect([un.status, deux.status].sort()).toEqual([200, 201]);
    expect(deux.body.recit.id).toBe(un.body.recit.id);
    expect((await a.get(MES)).body.recits).toHaveLength(1);
    // Même clé, autre contenu : refusé, et rien n'est créé. Le récit modifié depuis reste rendu à la demande d'origine.
    const autre = await a.post(MES).set("Idempotency-Key", "demande-0001").send(corps({ titre: "Autre récit" }));
    expect([autre.status, autre.body.error]).toEqual([409, "demande_differente"]);
    expect((await a.get(MES)).body.recits).toHaveLength(1);
    await a.put(`${MES}/${un.body.recit.id}`).send({ ...corps({ titre: "Récit repris" }), revisionAttendue: 1 });
    const reprise = await envoyer();
    expect([reprise.status, reprise.body.revision]).toEqual([200, 2]);
  });

  it("la même clé avec un autre contenu est dite (409), jamais répondue par le récit déjà créé, même révisé depuis", async () => {
    await servir("r1");
    const a = await compte();
    const creer = (o: Record<string, unknown> = {}) => a.post(MES).set("Idempotency-Key", "demande-0001").send(corps(o));
    const { recit } = (await creer()).body;
    expect((await creer({ titre: "Autre" })).body).toMatchObject({ error: "request_conflict" });
    await a.put(`${MES}/${recit.id}`).send({ ...corps({ titre: "Suite" }), revisionAttendue: 1 });
    await servir("r2");
    expect((await creer()).body).toMatchObject({ revision: 2, recit: { id: recit.id, titre: "Suite" } });
    expect((await creer({ titre: "Suite" })).status).toBe(409);
    expect((await a.get(MES)).body.recits).toHaveLength(1);
  });

  it("un enregistrement renvoyé après une réponse perdue rend la révision déjà faite", async () => {
    await servir("r1");
    const a = await compte();
    const url = `${MES}/${(await a.post(MES).send(corps())).body.recit.id}`;
    const reviser = () => a.put(url).send({ ...corps({ titre: "Suite" }), revisionAttendue: 1 });
    expect((await reviser()).body.revision).toBe(2);
    const renvoi = await reviser();
    expect([renvoi.status, renvoi.body.revision]).toEqual([200, 2]);
  });

  it("taille totale bornée ; révisions bornées : la première et les plus récentes restent", async () => {
    await servir("r1");
    const a = await compte();
    const long = (n: number) => corps({ etapes: Array.from({ length: 100 }, (_, i) => etape({ id: `e${i}`, texte: "a".repeat(n) })) });
    const trop = await a.post(MES).send(long(2000));
    expect(trop.body).toMatchObject({ error: "invalid_input", champs: ["etapes"], message: expect.stringContaining("200 ko au plus") });
    expect((await a.post(MES).send(long(1800))).status).toBe(201);
    const url = `${MES}/${(await a.post(MES).send(corps())).body.recit.id}`;
    for (let r = 1; r < REVISIONS_PAR_RECIT + 2; r++) expect((await a.put(url).send({ ...corps({ titre: `Titre ${r}` }), revisionAttendue: r })).body.revision).toBe(r + 1);
    const { rows } = await pool.query("SELECT revision FROM geodata_recits_compte_revisions WHERE recit_id = $1 ORDER BY revision", [url.slice(MES.length + 1)]);
    expect(rows.map((l) => l.revision)).toEqual([1, ...Array.from({ length: REVISIONS_PAR_RECIT - 1 }, (_, i) => i + 4)]);
    expect((await a.get(`${url}?revision=2`)).status).toBe(404);
    expect((await a.get(`${url}?revision=1`)).body.recit.titre).toBe("Mon récit");
  });

  it("refuse ce qui n'est pas servi ; une révision déjà citée puis remplacée est gardée et signalée, jamais corrigée", async () => {
    await servir("r1");
    const a = await compte();
    const refus = async (o: Record<string, unknown>) => { const r = await a.post(MES).send(corps(o)); expect(r.status).toBe(400); return r.body.champs; };
    expect(await refus({ titre: " " })).toEqual(["recit"]);
    expect(await refus({ etapes: [] })).toEqual(["recit.etapes"]);
    expect(await refus({ titre: "Avant\u0000après" })).toEqual(["titre"]);
    expect(await refus({ etapes: [etape(), etape()] })).toEqual(["etapes[1]"]);
    expect(await refus({ etapes: [etape({ references: [{ sorte: "champ", id: "temp", revision: "r9" }] })] })).toEqual(["etapes[0].references"]);
    expect(await refus({ etapes: [etape({ references: [{ sorte: "resultat", id: "res-temp", revision: "r1" }] })] })).toEqual(["etapes[0].references"]);
    expect(await refus({ etapes: [etape({ instant: "2030-01-01T00:00:00Z" })] })).toEqual(["etapes[0].instant"]);
    expect(await refus({ etapes: [etape({ vue: { centre: [10, 95], zoom: 8 } })] })).toEqual(["etapes[0].vue"]);
    const id = (await a.post(MES).send(corps())).body.recit.id as string;
    await servir("r2");
    expect((await a.get(`${MES}/${id}`)).body.evaluation).toMatchObject({ niveau: "E0", motifs: ["revision-perimee"] });
    const m = await a.put(`${MES}/${id}`).send({ ...corps({ titre: "Gardé" }), revisionAttendue: 1 });
    expect(m.status).toBe(200);
    expect(m.body.recit.etapes[0].references).toEqual([{ sorte: "champ", id: "temp", revision: "r1" }]);
    // La même révision remplacée ne peut pas être citée par un nouveau récit.
    expect(await refus({})).toEqual(["etapes[0].references"]);
  });
});
