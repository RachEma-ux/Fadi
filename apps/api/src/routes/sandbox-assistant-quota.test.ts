/**
 * F23.6-Q (DB-3) : quota par compte des générations de l'assistant intégré, sur la base jetable attestée de la CI.
 * Comptage par le journal d'audit (`account.assistant.generation`), fenêtre glissante, délai avant nouvel essai,
 * réservation atomique sous verrou consultatif (demandes simultanées), refus tracé, comptes indépendants.
 * La route (429, Retry-After, aperçu non consommé) est prouvée avec une doublure dans sandbox-assistant.test.ts.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { ACTION_GENERATION, ACTION_QUOTA_ATTEINT, controlerQuotaAssistant, type ContexteGeneration } from "../lib/sandbox-assistant-quota.js";

beforeAll(async () => { await resetTestDatabase(pool, ["sessions", "users"]); });
afterAll(async () => { await pool.end(); });

const contexte = (compte: string, service: string | null = "service-temoin"): ContexteGeneration =>
  ({ compte, projet: "projet-temoin", planche: "planche-temoin", service, ip: "203.0.113.7" });
const lignes = async (compte: string, action: string) =>
  (await pool.query("SELECT target_type, target_id, metadata, ip FROM admin.audit_log WHERE actor_id = $1 AND action = $2 ORDER BY id", [compte, action])).rows;

describe("F23.6-Q : quota des générations de l'assistant sur base réelle", () => {
  it("compte les générations réservées, refuse au-delà avec le délai de la fenêtre et trace le refus", async () => {
    const compte = `quota-${randomUUID()}`, regle = { max: 2, fenetreMinutes: 60 };
    // Un contrôle à blanc ne consomme rien.
    expect(await controlerQuotaAssistant(contexte(compte, null), regle, false)).toBeNull();
    expect(await lignes(compte, ACTION_GENERATION)).toEqual([]);
    expect(await controlerQuotaAssistant(contexte(compte), regle, true)).toBeNull();
    expect(await controlerQuotaAssistant(contexte(compte), regle, true)).toBeNull();
    const posees = await lignes(compte, ACTION_GENERATION);
    expect(posees).toHaveLength(2);
    expect(posees[0]).toEqual({ target_type: "project", target_id: "projet-temoin", ip: "203.0.113.7",
      metadata: { planche: "planche-temoin", service: "service-temoin", limite: 2, fenetreMinutes: 60 } });
    for (const reserver of [false, true]) {
      const d = await controlerQuotaAssistant(contexte(compte), regle, reserver);
      expect(d).toMatchObject({ limite: 2, fenetreMinutes: 60 });
      expect(d!.reessayerDansS).toBeGreaterThan(3500);
      expect(d!.reessayerDansS).toBeLessThanOrEqual(3600);
    }
    expect(await lignes(compte, ACTION_GENERATION)).toHaveLength(2);
    expect(await lignes(compte, ACTION_QUOTA_ATTEINT)).toHaveLength(2);
    // Avant la vérification du projet, le refus ne porte que sur le compte et ne se note qu'une fois par fenêtre.
    for (let i = 0; i < 5; i++) expect(await controlerQuotaAssistant(contexte(compte, null), regle, false)).not.toBeNull();
    const refus = await lignes(compte, ACTION_QUOTA_ATTEINT);
    expect(refus).toHaveLength(2);
    expect(refus[0]).toEqual({ target_type: null, target_id: null, ip: "203.0.113.7", metadata: { limite: 2, fenetreMinutes: 60 } });
    expect(refus[1]).toMatchObject({ target_type: "project", target_id: "projet-temoin" });
    // Un autre compte garde toute sa limite.
    expect(await controlerQuotaAssistant(contexte(`quota-${randomUUID()}`), regle, true)).toBeNull();
  });

  it("fenêtre glissante : une génération sortie de la fenêtre ne compte plus ; le délai suit la plus ancienne qui doit sortir", async () => {
    const compte = `quota-${randomUUID()}`;
    const poser = (minutes: number) => pool.query(
      "INSERT INTO admin.audit_log (actor_id, action, target_type, target_id, metadata, created_at) VALUES ($1, $2, 'project', 'projet-temoin', '{}', now() - make_interval(mins => $3::int))",
      [compte, ACTION_GENERATION, minutes]);
    await poser(61);
    await poser(59);
    expect(await controlerQuotaAssistant(contexte(compte), { max: 2, fenetreMinutes: 60 }, false)).toBeNull();
    const d = await controlerQuotaAssistant(contexte(compte), { max: 1, fenetreMinutes: 60 }, true);
    expect(d).toMatchObject({ limite: 1, fenetreMinutes: 60 });
    expect(d!.reessayerDansS).toBeGreaterThanOrEqual(55);
    expect(d!.reessayerDansS).toBeLessThanOrEqual(61);
  });

  it("dans la transaction de l'appelant : une réservation annulée avec elle ne compte pas, validée elle compte", async () => {
    const compte = `quota-${randomUUID()}`, regle = { max: 1, fenetreMinutes: 10 };
    await expect(db.transaction(async (tx) => {
      expect(await controlerQuotaAssistant(contexte(compte), regle, true, tx)).toBeNull();
      throw new Error("décision abandonnée");
    })).rejects.toThrow("décision abandonnée");
    expect(await lignes(compte, ACTION_GENERATION)).toEqual([]);
    expect(await db.transaction((tx) => controlerQuotaAssistant(contexte(compte), regle, true, tx))).toBeNull();
    expect(await controlerQuotaAssistant(contexte(compte), regle, false)).toMatchObject({ limite: 1 });
  });

  it("demandes simultanées du même compte : jamais plus de réservations que la limite", async () => {
    const compte = `quota-${randomUUID()}`, regle = { max: 3, fenetreMinutes: 10 };
    const r = await Promise.all(Array.from({ length: 8 }, () => controlerQuotaAssistant(contexte(compte), regle, true)));
    expect(r.filter((x) => x === null)).toHaveLength(3);
    expect(await lignes(compte, ACTION_GENERATION)).toHaveLength(3);
    expect(await lignes(compte, ACTION_QUOTA_ATTEINT)).toHaveLength(5);
  });
});
