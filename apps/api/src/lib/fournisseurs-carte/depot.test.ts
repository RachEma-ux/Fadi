import { randomBytes } from "node:crypto";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ouvrirCleServeur, ouvrirJetonNavigateur, ouvrirSecret, poserSecret, type Ex } from "./depot.js";

/** T11-1 : le secret est scellé avant l'écriture et lié à sa ligne ; la base ne reçoit jamais la valeur en clair. */
const dialecte = new PgDialect();
const VALEUR = "valeur-de-recette-t11";
let ancienne: string | undefined;
beforeAll(() => { ancienne = process.env["FADI_ENCRYPTION_KEY"]; process.env["FADI_ENCRYPTION_KEY"] = randomBytes(32).toString("base64"); });
afterAll(() => { if (ancienne === undefined) delete process.env["FADI_ENCRYPTION_KEY"]; else process.env["FADI_ENCRYPTION_KEY"] = ancienne; });

function baseSimulee() {
  const ecrits: unknown[][] = [];
  const requetes: string[] = [];
  let scelle: string | null = null;
  const ex = {
    execute: async (q: SQL) => {
      const { sql, params } = dialecte.sqlToQuery(q);
      ecrits.push(params);
      requetes.push(sql);
      if (sql.includes("INSERT INTO fournisseurs_carte_secrets")) { scelle = String(params[2]); return { rows: [] }; }
      if (sql.includes("SELECT scelle")) return { rows: scelle ? [{ scelle }] : [] };
      return { rows: [] };
    },
  } as unknown as Ex;
  return { ex, ecrits, requetes, recopier: (s: string) => { scelle = s; }, scelle: () => scelle };
}

describe("dépôt des secrets", () => {
  it("écrit un scellé v2 sans la valeur, et le rouvre pour sa ligne", async () => {
    const b = baseSimulee();
    await poserSecret(b.ex, "openstreetmap", "cle-api", VALEUR, "u1");
    expect(JSON.stringify(b.ecrits)).not.toContain(VALEUR);
    expect(b.scelle()).toMatch(/^v2\./);
    expect(await ouvrirSecret(b.ex, "openstreetmap", "cle-api")).toBe(VALEUR);
  });

  it("un scellé recopié sous un autre fournisseur ne s'ouvre pas", async () => {
    const b = baseSimulee();
    await poserSecret(b.ex, "openstreetmap", "cle-api", VALEUR, "u1");
    await expect(ouvrirSecret(b.ex, "openaerialmap", "cle-api")).rejects.toThrow();
  });

  it("aucun secret posé : null", async () => {
    expect(await ouvrirSecret(baseSimulee().ex, "openstreetmap", "cle-api")).toBeNull();
  });

  it("revue de A (P1) : le jeton navigateur n'est lu que confirmé, la clé serveur que pour sa nature ; la confirmation est écrite", async () => {
    const b = baseSimulee();
    await poserSecret(b.ex, "maptiler", "jeton-navigateur", VALEUR, "u1", true);
    expect(b.requetes[0]).toMatch(/origine_confirmee/);
    expect(b.ecrits[0]).toContain(true);
    expect(JSON.stringify(b.ecrits)).not.toContain(VALEUR);
    expect(await ouvrirJetonNavigateur(b.ex, "maptiler")).toBe(VALEUR);
    expect(b.requetes.at(-1)).toMatch(/nature = 'jeton-navigateur' AND origine_confirmee$/);
    // le scellé du jeton est lié à sa nature : relu comme clé serveur, il ne s'ouvre pas
    await expect(ouvrirCleServeur(b.ex, "maptiler")).rejects.toThrow();
    expect(b.requetes.at(-1)).toMatch(/nature = \$\d+$/);
    expect(b.ecrits.at(-1)).toEqual(["maptiler", "cle-api"]);
  });
});
