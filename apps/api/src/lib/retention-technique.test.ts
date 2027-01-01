import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { configRetention, DUREE_RETENTION_JOURS, JOURS_MAX, PURGES, retentionActive, runRetentionTechnique } from "./retention-technique.js";

describe("BD-6.1 — purge des données techniques", () => {
  it("30 jours par défaut (D-BD-11) ; « desactive » coupe une catégorie, toutes coupées = aucune connexion", async () => {
    expect(DUREE_RETENTION_JOURS).toBe(30);
    expect(configRetention({})).toEqual({ sessionsJours: 30, jetonsJours: 30, courrielsJours: 30, studioJobsJours: null });
    expect(configRetention({ FADI_RETENTION_JETONS_JOURS: "desactive" })).toEqual({ sessionsJours: 30, jetonsJours: null, courrielsJours: 30, studioJobsJours: null });
    const c = configRetention({ FADI_RETENTION_SESSIONS_JOURS: "desactive", FADI_RETENTION_JETONS_JOURS: "desactive", FADI_RETENTION_COURRIELS_JOURS: "desactive" });
    expect(c).toEqual({ sessionsJours: null, jetonsJours: null, courrielsJours: null, studioJobsJours: null });
    expect(retentionActive(c)).toBe(false);
    const pool = { connect: vi.fn() } as unknown as Pool;
    await expect(runRetentionTechnique(pool, c)).resolves.toEqual({ sessions: 0, jetons: 0, courriels: 0, "studio-jobs": 0 });
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it("durées invalides refusées ; les courriels gardent au moins 2 jours (quota glissant de 24 h)", () => {
    expect(() => configRetention({ FADI_RETENTION_SESSIONS_JOURS: "0" })).toThrow(/FADI_RETENTION_SESSIONS_JOURS/);
    expect(() => configRetention({ FADI_RETENTION_COURRIELS_JOURS: "1" })).toThrow(/au moins 2/);
    expect(() => configRetention({ FADI_RETENTION_JETONS_JOURS: "trente" })).toThrow(/FADI_RETENTION_JETONS_JOURS/);
    expect(configRetention({ FADI_RETENTION_SESSIONS_JOURS: "45" })).toMatchObject({ sessionsJours: 45, jetonsJours: 30 });
  });

  it("par lots, seulement les catégories configurées, sous verrou consultatif ; verrou occupé = rien", async () => {
    const appels: string[] = [];
    const lots = [5_000, 12];
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes("pg_try_advisory_lock")) { appels.push("verrou"); return { rows: [{ ok: true }] }; }
        if (sql.includes("pg_advisory_unlock")) { appels.push("deverrou"); return { rows: [] }; }
        appels.push(sql === PURGES.sessions ? "sessions" : sql === PURGES.courriels ? "courriels" : "autre");
        return { rowCount: sql === PURGES.sessions ? lots.shift() ?? 0 : 3 };
      }),
      release: vi.fn(),
    };
    const pool = { connect: async () => client } as unknown as Pool;
    const bilan = await runRetentionTechnique(pool, { sessionsJours: 30, jetonsJours: null, courrielsJours: 90 });
    expect(bilan).toEqual({ sessions: 5_012, jetons: 0, courriels: 3, "studio-jobs": 0 });
    expect(appels).toEqual(["verrou", "sessions", "sessions", "courriels", "deverrou"]);
    expect(client.release).toHaveBeenCalledOnce();

    const occupe = { query: vi.fn(async () => ({ rows: [{ ok: false }] })), release: vi.fn() };
    await expect(runRetentionTechnique({ connect: async () => occupe } as unknown as Pool, { sessionsJours: 30, jetonsJours: null, courrielsJours: null }))
      .resolves.toMatchObject({ ignore: "verrou-occupe", sessions: 0 });
  });

  it.each(["SESSIONS", "JETONS", "COURRIELS", "STUDIO_JOBS"])("%s : une durée qui sortirait des dates de PostgreSQL est refusée au réglage", (categorie) => {
    const nom = `FADI_RETENTION_${categorie}_JOURS`;
    expect(Object.values(configRetention({ [nom]: "1000000" }))).toContain(JOURS_MAX);
    for (const trop of ["1000001", "2500000", "2147483647", "2147483648"]) expect(() => configRetention({ [nom]: trop })).toThrow(`${nom} dépasse 1000000 jours`);
  });

  it("Studio est désactivé à l'installation et utilise les lots et le verrou de rétention une fois activé", async () => {
    const seules = {
      FADI_RETENTION_SESSIONS_JOURS: "desactive",
      FADI_RETENTION_JETONS_JOURS: "desactive",
      FADI_RETENTION_COURRIELS_JOURS: "desactive",
    };
    expect(retentionActive(configRetention({ ...seules, FADI_RETENTION_STUDIO_JOBS_JOURS: "  " }))).toBe(false);
    expect(retentionActive(configRetention({ ...seules, FADI_RETENTION_STUDIO_JOBS_JOURS: "desactive" }))).toBe(false);
    expect(() => configRetention({ ...seules, FADI_RETENTION_STUDIO_JOBS_JOURS: "-1" })).toThrow(/FADI_RETENTION_STUDIO_JOBS_JOURS/);
    expect(() => configRetention({ ...seules, FADI_RETENTION_STUDIO_JOBS_JOURS: "1.5" })).toThrow(/FADI_RETENTION_STUDIO_JOBS_JOURS/);
    const config = configRetention({ ...seules, FADI_RETENTION_STUDIO_JOBS_JOURS: "17" });
    expect(retentionActive(config)).toBe(true);

    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [{ ok: true }] })
      .mockResolvedValueOnce({ rowCount: 5_000 })
      .mockResolvedValueOnce({ rowCount: 3 })
      .mockResolvedValueOnce({ rows: [] });
    const release = vi.fn();
    const pool = { connect: async () => ({ query, release }) } as unknown as Pool;
    await expect(runRetentionTechnique(pool, config)).resolves.toEqual({ sessions: 0, jetons: 0, courriels: 0, "studio-jobs": 5_003 });
    expect(query.mock.calls).toEqual([
      ["SELECT pg_try_advisory_lock(hashtext('fadi:retention-technique')) AS ok"],
      [PURGES["studio-jobs"], [17, 5_000]],
      [PURGES["studio-jobs"], [17, 5_000]],
      ["SELECT pg_advisory_unlock(hashtext('fadi:retention-technique'))"],
    ]);
    expect(release).toHaveBeenCalledOnce();
  });
});
