import { expect, it, vi } from "vitest";
vi.mock("./acces.js", () => ({ requete: async (sql: string, v: unknown[], ex: { query: (s: string, v: unknown[]) => Promise<{ rows: unknown[] }> }) => (await ex.query(sql, v)).rows }));
import { utilisationsDesVersions } from "./utilisation-versions.js";

const executeur = (rows: unknown[]) => { const query = vi.fn(async () => ({ rows })); return { ex: { query } as never, query }; };

it("une version que rien ne désigne vaut zéro, jamais absente ; identifiants demandés une seule fois", async () => {
  const { ex, query } = executeur([{ version_id: "v1", cartes: 3, diagrammes: 1 }]);
  const r = await utilisationsDesVersions(["v1", "v2", "v1"], ex);
  expect([...r]).toEqual([["v1", { cartes: 3, diagrammes: 1 }], ["v2", { cartes: 0, diagrammes: 0 }]]);
  expect((query.mock.calls as unknown[][])[0]![1]).toEqual([["v1", "v2"]]);
});

it("ni nom ni propriétaire ne sort de la requête ; aucune version demandée, aucune requête", async () => {
  const { ex, query } = executeur([]);
  await utilisationsDesVersions(["v1"], ex);
  const sortie = String((query.mock.calls as unknown[][])[0]![0]).split(/\)\s*SELECT version_id/)[1] ?? "";
  expect(sortie).not.toMatch(/nom|proprietaire|auteur/);
  query.mockClear();
  expect((await utilisationsDesVersions([], ex)).size).toBe(0);
  expect(query).not.toHaveBeenCalled();
});
