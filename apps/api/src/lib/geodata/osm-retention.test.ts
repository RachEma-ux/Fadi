import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { PURGES_OSM, purgerOsm, RETENTION_OSM_MAILLES_JOURS, RETENTION_OSM_REQUETES_JOURS } from "./osm-retention.js";

const MIGRATION = readFileSync(new URL("../../db/migrations/0126_geodata_osm_mailles.sql", import.meta.url), "utf8");

describe("GEO-OSM · migration 0126 et purge", () => {
  it("conventions : identité, contraintes nommées en _ck, aucun bigserial, journal en ajout seul", () => {
    expect(MIGRATION).not.toMatch(/bigserial/i);
    expect(MIGRATION).toMatch(/id bigint GENERATED ALWAYS AS IDENTITY/);
    // Tout CHECK est nommé et suffixé _ck.
    const checks = [...MIGRATION.matchAll(/^\s*(CONSTRAINT (\w+) )?CHECK/gm)];
    expect(checks.length).toBeGreaterThan(0);
    for (const c of checks) expect(c[2], c[0]).toMatch(/_ck$/);
    expect(MIGRATION).toMatch(/CREATE TRIGGER geodata_osm_requetes_no_update BEFORE UPDATE OR DELETE ON geodata_osm_requetes/);
    expect(MIGRATION).toMatch(/OLD\.faite_le < now\(\) - interval '30 days'/);
  });

  it("durées écrites : journal 30 jours (égale au déclencheur), cache 90 jours", () => {
    expect(RETENTION_OSM_REQUETES_JOURS).toBe(30);
    expect(RETENTION_OSM_MAILLES_JOURS).toBe(90);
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
