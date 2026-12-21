/**
 * GDE-b D3 (migration 0076) sur la base PostGIS créée, migrée et attestée par le job API DB-3 : présence de la table
 * geodata_diagrammes et de son déclencheur, refus du doublon, de la modification et de la suppression directes,
 * suppression en cascade avec l'espace ou l'auteur seulement.
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { pool } from "../db/client.js";

afterAll(async () => { await pool.end(); });

const definition = (id: string, revision: number, zoneId: string) => ({
  id, revision, format: "geospatial-diagram/1", demande: { zone: { zoneId } },
});

async function jeu() {
  const auteur = randomUUID(), espace = randomUUID(), id = randomUUID(), zoneId = randomUUID();
  await pool.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')", [auteur, `${auteur}@example.invalid`]);
  await pool.query("INSERT INTO geodata_espaces(id,proprietaire_id) VALUES ($1,$2)", [espace, auteur]);
  const inserer = (revision: number, etat = "brouillon") => pool.query(
    `INSERT INTO geodata_diagrammes(espace_id,auteur_id,id,revision,zone_id,nom,etat,definition,traces)
     VALUES ($1,$2,$3,$4,$5,'D3',$6,$7,'[]'::jsonb)`,
    [espace, auteur, id, revision, zoneId, etat, JSON.stringify(definition(id, revision, zoneId))]);
  const compter = async () => Number((await pool.query(
    "SELECT count(*) FROM geodata_diagrammes WHERE id=$1", [id])).rows[0].count);
  return { auteur, espace, id, inserer, compter };
}

describe("GeoData — stockage des diagrammes (GDE-b D3, migration 0076)", () => {
  it("la table, sa clé primaire et son déclencheur d'immuabilité existent", async () => {
    const table = await pool.query("SELECT to_regclass('public.geodata_diagrammes') AS t");
    expect(table.rows[0].t).toBe("geodata_diagrammes");
    const declencheur = await pool.query(`SELECT tgenabled FROM pg_trigger
      WHERE tgrelid='public.geodata_diagrammes'::regclass AND tgname='geodata_diagrammes_immuables' AND NOT tgisinternal`);
    expect(declencheur.rowCount).toBe(1);
    expect(declencheur.rows[0].tgenabled).toBe("O");
    const cle = await pool.query(`SELECT 1 FROM pg_constraint
      WHERE conrelid='public.geodata_diagrammes'::regclass AND contype='p'`);
    expect(cle.rowCount).toBe(1);
  });

  it("refuse le doublon, la modification et la suppression directes ; la publication ajoute une révision", async () => {
    const j = await jeu();
    try {
      await j.inserer(1);
      await expect(j.inserer(1)).rejects.toMatchObject({ code: "23505" });
      await j.inserer(2, "publie");
      await expect(pool.query("UPDATE geodata_diagrammes SET nom='Autre' WHERE id=$1", [j.id]))
        .rejects.toThrow(/immuable/);
      await expect(pool.query("DELETE FROM geodata_diagrammes WHERE id=$1 AND revision=1", [j.id]))
        .rejects.toThrow(/immuable/);
      expect(await j.compter()).toBe(2);
    } finally {
      await pool.query("DELETE FROM geodata_espaces WHERE id=$1", [j.espace]);
      await pool.query("DELETE FROM users WHERE id=$1", [j.auteur]);
    }
  });

  it("supprime les révisions en cascade avec l'espace, puis avec l'auteur", async () => {
    const parEspace = await jeu();
    await parEspace.inserer(1);
    await pool.query("DELETE FROM geodata_espaces WHERE id=$1", [parEspace.espace]);
    expect(await parEspace.compter()).toBe(0);
    await pool.query("DELETE FROM users WHERE id=$1", [parEspace.auteur]);

    const parAuteur = await jeu();
    await parAuteur.inserer(1);
    await pool.query("DELETE FROM users WHERE id=$1", [parAuteur.auteur]);
    expect(await parAuteur.compter()).toBe(0);
  });
});
