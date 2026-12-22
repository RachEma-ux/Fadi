import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { decisionK5Studio05 as decisionK5Id, idDecisionK5Studio05 as idDecisionK5 } from "@parcours/domain-model";
import { executeurDeTransaction } from "./executeur-transaction.js";

describe("Studio 05 · exécuteur de transaction et identifiants K5 (ASP-L14d, sans base)", () => {
  it("rejoue une requête à paramètres positionnels sur la transaction, paramètres liés et non interpolés", async () => {
    const recues: SQL[] = [];
    const ex = executeurDeTransaction({ execute: async (q: SQL) => { recues.push(q); return { rows: [{ ok: 1 }] }; } } as never);
    const r = await ex.query("SELECT 1 FROM t WHERE a = ANY($1::text[]) AND b = $2 AND c = $1::text[] FOR SHARE OF t", [["x", "y"], "l'auteur"]);
    expect(r.rows).toEqual([{ ok: 1 }]);
    const { sql: texte, params } = new PgDialect().sqlToQuery(recues[0]!);
    expect(texte).toBe("SELECT 1 FROM t WHERE a = ANY($1::text[]) AND b = $2 AND c = $3::text[] FOR SHARE OF t");
    expect(params).toEqual([["x", "y"], "l'auteur", ["x", "y"]]);
  });

  it("préfixe les décisions de Studio 05 et ne reconnaît que les siennes", () => {
    expect(decisionK5Id("42")).toBe("s05-42");
    expect(idDecisionK5("s05-42")).toBe("42");
    expect(idDecisionK5("42")).toBeNull();
    expect(idDecisionK5("s05-0")).toBeNull();
    expect(idDecisionK5("s05-4x")).toBeNull();
    expect(idDecisionK5("s06-42")).toBeNull();
  });
});
