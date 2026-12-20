/** Sélection Source : intégration PostgreSQL, uniquement sur la cible attestée par DB-3. */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../../app.js";
import { pool } from "../../db/client.js";
import { inscrire } from "../../test-helpers/inscription.js";
import { resetTestDatabase } from "../../testing/guarded-test-pool.js";
import { ecrireRetenuesSource, lireRetenuesSource } from "./source-retenues-stockage.js";

const app = createApp();

async function comptePourSource(email: string): Promise<string> {
  const compte = await inscrire(request.agent(app), email, "correct-horse-battery");
  expect(compte.status).toBe(201);
  return compte.body.id;
}

beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

describe("SRC-4a — stockage des sélections versionnées", () => {
  it("part d'une sélection vide, garde les références après relecture et isole les espaces", async () => {
    const utilisateurA = await comptePourSource("selection-a@example.test");
    const utilisateurB = await comptePourSource("selection-b@example.test");
    const selection = [{ ficheId: "fiche-test", versionId: "version-test" }];

    expect(await lireRetenuesSource(utilisateurA)).toEqual({ revision: 0, selection: [] });
    expect(await ecrireRetenuesSource(utilisateurA, 0, selection)).toEqual({ revision: 1, selection });
    expect(await lireRetenuesSource(utilisateurA)).toEqual({ revision: 1, selection });
    expect(await lireRetenuesSource(utilisateurB)).toEqual({ revision: 0, selection: [] });
  });

  it("n'accepte qu'une écriture par révision, de la création à la suppression de la dernière retenue", async () => {
    const utilisateur = await comptePourSource("selection-concurrente@example.test");
    const a = [{ ficheId: "a" }];
    const b = [{ ficheId: "b" }];

    const creations = await Promise.all([ecrireRetenuesSource(utilisateur, 0, a), ecrireRetenuesSource(utilisateur, 0, b)]);
    expect(creations.filter((choix) => choix === null)).toHaveLength(1);
    expect(await lireRetenuesSource(utilisateur)).toEqual(creations.find((choix) => choix !== null));

    const revisions = await Promise.all([ecrireRetenuesSource(utilisateur, 1, a), ecrireRetenuesSource(utilisateur, 1, b)]);
    expect(revisions.filter((choix) => choix === null)).toHaveLength(1);
    expect(await lireRetenuesSource(utilisateur)).toEqual(revisions.find((choix) => choix !== null));

    expect(await ecrireRetenuesSource(utilisateur, 2, [])).toEqual({ revision: 3, selection: [] });
    expect(await ecrireRetenuesSource(utilisateur, 2, b)).toBeNull();
    expect(await lireRetenuesSource(utilisateur)).toEqual({ revision: 3, selection: [] });
  });
});
