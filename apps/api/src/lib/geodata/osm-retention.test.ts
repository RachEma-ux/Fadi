import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { PURGES_OSM, purgerOsm, RETENTION_OSM_MAILLES_JOURS, RETENTION_OSM_REQUETES_JOURS } from "./osm-retention.js";

const MIGRATION = readFileSync(new URL("../../db/migrations/0126_geodata_osm_mailles.sql", import.meta.url), "utf8");

describe("GEO-OSM · migration 0126 et purge", () => {
  it("conventions : identité, contraintes nommées en _ck, aucun bigserial, journal en ajout seul", () => {
    expect(MIGRATION).not.toMatch(/bigserial/i);
    expect(MIGRATION).toMatch(/id bigint GENERATED ALWAYS AS IDENTITY/);
    // Tout CHECK est nommé et suffixé _ck ; seule exception, la contrainte existante des rôles de geodata_fichiers,
    // redéfinie sous son nom d'origine (0023, 0028, 0033) pour ajouter le rôle « connecteur ».
    const sql = MIGRATION.replace(/--.*$/gm, "");
    const checks = [...sql.matchAll(/\bCHECK\b/g)].length;
    const nommes = [...sql.matchAll(/CONSTRAINT (\w+)\s+CHECK\b/g)].map((c) => c[1]!);
    expect(checks).toBeGreaterThan(0);
    expect(nommes).toHaveLength(checks);
    for (const n of nommes) if (n !== "geodata_fichiers_role_check") expect(n).toMatch(/_ck$/);
    expect(sql).toMatch(/'champ', 'connecteur'\)\) NOT VALID;/);
    expect(MIGRATION).toMatch(/CREATE TRIGGER geodata_osm_requetes_no_update BEFORE UPDATE OR DELETE ON geodata_osm_requetes/);
    expect(MIGRATION).toMatch(/OLD\.faite_le < now\(\) - interval '30 days'/);
  });

  it("l'heure d'une requête est posée par la base, jamais antidatée ; aucun REVOKE (revue P3-5)", () => {
    expect(MIGRATION).toMatch(/CREATE TRIGGER geodata_osm_requetes_heure BEFORE INSERT ON geodata_osm_requetes/);
    expect(MIGRATION).toMatch(/NEW\.faite_le := now\(\);/);
    expect(MIGRATION.replace(/--.*$/gm, "")).not.toMatch(/\bREVOKE\b/i);
  });

  it("durées écrites : journal 30 jours (égale au déclencheur), cache 90 jours", () => {
    expect(RETENTION_OSM_REQUETES_JOURS).toBe(30);
    expect(RETENTION_OSM_MAILLES_JOURS).toBe(90);
  });

  it("une maille lue se compte depuis sa dernière lecture réussie : une relecture qui échoue ne la prolonge pas (revue P3-2)", () => {
    expect(PURGES_OSM.mailles).toMatch(/etat = 'lue' AND lue_le < now\(\)/);
    expect(PURGES_OSM.mailles).toMatch(/etat = 'non-evaluee' AND tentee_le < now\(\)/);
    expect(PURGES_OSM.mailles).toContain("(espace_id, couche, maille) IN");
  });

  it("par lots, sous verrou consultatif ; verrou occupé = rien", async () => {
    const appels: unknown[][] = [];
    const lots = [5_000, 2];
    const client = {
      query: vi.fn(async (sql: string, v?: unknown[]) => {
        if (sql.includes("pg_try_advisory_lock")) return { rows: [{ ok: true }] };
        if (sql.includes("pg_advisory_unlock")) return { rows: [] };
        appels.push([sql === PURGES_OSM.requetes ? "requetes" : "mailles", ...(v ?? [])]);
        return { rowCount: sql === PURGES_OSM.requetes ? lots.shift() ?? 0 : 4 };
      }),
      release: vi.fn(),
    };
    expect(await purgerOsm({ connect: async () => client } as unknown as Pool)).toEqual({ requetes: 5_002, mailles: 4 });
    expect(appels).toEqual([["requetes", 30, 5_000], ["requetes", 30, 5_000], ["mailles", 90, 5_000]]);
    expect(client.release).toHaveBeenCalledOnce();
    const occupe = { query: vi.fn(async () => ({ rows: [{ ok: false }] })), release: vi.fn() };
    expect(await purgerOsm({ connect: async () => occupe } as unknown as Pool)).toEqual({ requetes: 0, mailles: 0, ignore: "verrou-occupe" });
  });
});
