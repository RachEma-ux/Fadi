/** ASP-L16-1 : catalogue de sources du globe de Studio 05, contre la base réelle (DB-3). Contenus d'essai fictifs. */
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { CHEMIN_CATALOGUE_GLOBE, chargerCatalogueGlobe } from "../lib/studio05-catalogues.js";
import { inscrire } from "../test-helpers/inscription.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";

const importAuto = vi.hoisted(() => ({ etat: "desactive" }));
vi.mock("../lib/geodata/import-auto.js", async (original) => ({ ...await original<object>(), etatImportAuto: () => ({ ...importAuto, debut: null, fin: null, message: null }) }));

const app = createApp();
const api = "/studio05/api/catalogues";
const dossier = mkdtempSync(join(tmpdir(), "catalogue-globe-db-"));
const sources: string[] = [];

async function sourcePubliee(consultation: "autorise" | "refuse"): Promise<string> {
  const cle = "asp-l16-1-" + randomUUID();
  sources.push(cle);
  await pool.query("INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture) VALUES ($1, $1, 'Essai', 'Essai', 'climat', 'Essai')", [cle]);
  await pool.query(
    `INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, etat, qualification)
     VALUES ($1, $2, 'Essai', $3, 'Essai', 'Essai', $4::jsonb, 'EPSG:4326', 'publiee', 'qualifiee')`,
    [cle + "-v1", cle, "e".repeat(64), JSON.stringify({ consultation, stockage: "autorise", export: "refuse" })]);
  return cle;
}

function livrer(id: string, revision: string, cles: string[]) {
  mkdirSync(join(dossier, "registre"), { recursive: true });
  writeFileSync(join(dossier, CHEMIN_CATALOGUE_GLOBE), JSON.stringify({
    reference: { format: "studio.globe-catalogue-reference/1", catalogue: { id, revision }, geometrieAffichage: { id: "fond", revision: "1" }, dateInstantane: "2026-01-01", attribution: "Essai" },
    pays: [{ id: "P", nom: "Pays d'essai", marqueur: null }], fournisseurs: [{ id: "f", nom: "Producteur d'essai" }],
    notices: cles.map((cle) => ({ id: cle, paysId: "P", fournisseurId: "f", categories: [], titre: "Essai", theme: "climat", lien: null, periodeDeclaree: null, anneeDeclaree: null, derive: null, licenceDeclaree: "Essai" })),
  }));
  return chargerCatalogueGlobe(pool, dossier);
}

async function connecte() {
  const client = request.agent(app);
  expect((await inscrire(client, randomUUID() + "@example.com", "correct-horse-battery")).status).toBe(201);
  return client;
}

// Les révisions rangées ne s'effacent pas : chaque essai a son propre catalogue, et celui de la table vide passe en premier.
beforeEach(() => resetTestDatabase(pool, ["users", "sessions", "projects"]));
afterAll(async () => {
  rmSync(dossier, { recursive: true, force: true });
  try {
    await resetTestDatabase(pool, ["users", "sessions", "projects"]);
    await pool.query("DELETE FROM geodata_sources WHERE id = ANY($1::text[])", [sources]);
  } finally {
    await pool.end();
  }
});

describe("catalogue de sources du globe (ASP-L16-1)", () => {
  it("exige une session et dit qu'une base sans import n'a pas de catalogue", async () => {
    expect((await request(app).get(`${api}/actif`)).status).toBe(401);
    const client = await connecte();
    const vide = await client.get(`${api}/actif`);
    expect(vide.status).toBe(200);
    expect(vide.body).toEqual({ catalogue: null, motif: "aucun_import" });
    expect((await client.get(`${api}/absent/versions/1`)).status).toBe(404);
    expect((await client.get(`${api}/%00/versions/9`)).status).toBe(404);
  });

  it("ne sert que les sources publiées et consultables, et le dit quand il n'en reste aucune", async () => {
    const [ouverte, refusee] = [await sourcePubliee("autorise"), await sourcePubliee("refuse")];
    const id = "essai-" + randomUUID();
    const client = await connecte();
    await livrer(id, "1", [ouverte, refusee]);
    const actif = await client.get(`${api}/actif`);
    expect(actif.body.catalogue.notices.map((n: { id: string }) => n.id)).toEqual([ouverte]);
    // La révision gardée par une étude reste entière ; la source qui n'est plus au catalogue y est nommée.
    const gardee = await client.get(`${api}/${id}/versions/1`);
    expect(gardee.body.notices).toHaveLength(2);
    expect(gardee.body.retirees).toEqual([refusee]);
    await livrer(id, "2", [refusee]);
    expect((await client.get(`${api}/actif`)).body).toEqual({ catalogue: null, motif: "non_consultable" });
  });

  it("se relance sans doublon et garde lisible la révision choisie par une étude", async () => {
    const cle = await sourcePubliee("autorise");
    const id = "essai-" + randomUUID();
    const client = await connecte();
    expect((await livrer(id, "1", [cle])).etat).toBe("charge");
    expect((await livrer(id, "1", [cle])).etat).toBe("inchange");
    await livrer(id, "2", [cle]);
    expect((await pool.query("SELECT revision FROM studio05_catalogues WHERE catalogue_id = $1 ORDER BY import_ordre", [id])).rows).toEqual([{ revision: "1" }, { revision: "2" }]);
    expect((await client.get(`${api}/actif`)).body.catalogue.reference.catalogue).toEqual({ id, revision: "2" });
    const gardee = await client.get(`${api}/${id}/versions/1`);
    expect(gardee.status).toBe(200);
    expect(gardee.body.reference.catalogue).toEqual({ id, revision: "1" });
    expect(gardee.body.retirees).toEqual([]);
  });

  it("dit une liste partielle tant que l'import livre ses sources, puis plus rien", async () => {
    const [livree, attendue] = [await sourcePubliee("autorise"), "asp-l16-1-" + randomUUID()];
    const id = "essai-" + randomUUID();
    const client = await connecte();
    const actif = async () => (await client.get(`${api}/actif`)).body as { catalogue: { notices: unknown[] } | null; chargement?: unknown; motif?: string };
    try {
      importAuto.etat = "en-cours";
      await livrer(id, "1", [livree, attendue]);
      expect((await actif()).chargement).toEqual({ chargees: 1, total: 2 });
      await livrer(id, "2", [attendue]);
      expect(await actif()).toEqual({ catalogue: null, motif: "en_cours" });
      await livrer(id, "3", [livree]);
      expect((await actif()).chargement).toBeUndefined();
    } finally {
      importAuto.etat = "termine";
    }
    await livrer(id, "4", [livree, attendue]);
    const fini = await actif();
    expect([fini.catalogue?.notices.length, fini.chargement]).toEqual([1, undefined]);
  });

  it("liste les versions gardées, la plus récente d'abord, à une session seulement", async () => {
    expect((await request(app).get(api)).status).toBe(401);
    const cle = await sourcePubliee("autorise");
    const id = "essai-" + randomUUID();
    const client = await connecte();
    await livrer(id, "1", [cle]);
    await livrer(id, "2", [cle, "asp-l16-1-" + randomUUID()]);
    const { versions } = (await client.get(api)).body as { versions: { id: string }[] };
    expect(versions.filter((v) => v.id === id)).toEqual([
      { id, revision: "2", instantaneDu: "2026-01-01", sources: 2 }, { id, revision: "1", instantaneDu: "2026-01-01", sources: 1 },
    ]);
  });

  it("une révision rangée ne change plus et ne s'efface pas", async () => {
    const id = "essai-" + randomUUID();
    await livrer(id, "1", [await sourcePubliee("autorise")]);
    for (const geste of ["UPDATE studio05_catalogues SET empreinte = repeat('0', 64)", "DELETE FROM studio05_catalogues"]) await pool.query(`DO $essai$
      BEGIN
        ${geste};
        RAISE EXCEPTION 'geste accepté';
      EXCEPTION WHEN SQLSTATE '23514' THEN
        IF SQLERRM <> 'studio05_catalogue_immuable' THEN RAISE; END IF;
      END $essai$`);
    expect((await pool.query("SELECT empreinte FROM studio05_catalogues WHERE catalogue_id = $1", [id])).rows[0].empreinte).not.toBe("0".repeat(64));
  });
});
