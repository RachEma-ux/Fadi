import { beforeEach, expect, it, vi } from "vitest";
import { transaction } from "./depot.js";

const client = vi.hoisted(() => ({
  query: vi.fn(),
  release: vi.fn(),
}));

vi.mock("../../db/client.js", () => ({ pool: { connect: async () => client } }));

beforeEach(() => {
  client.query.mockReset().mockResolvedValue(undefined);
  client.release.mockClear();
});

it("fixe l’instantané en lecture seule dans le BEGIN avant toute attestation DB-3 ultérieure", async () => {
  const commandes: string[] = [];
  client.query.mockImplementation(async (sql: string) => {
    // Le pool gardé exécute une lecture d’attestation avant chaque instruction.
    commandes.push("attestation", sql);
  });

  await transaction((tx) => tx.query("SELECT 1"), { lectureSeule: true });

  expect(commandes).toEqual([
    "attestation", "BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY",
    "attestation", "SELECT 1",
    "attestation", "COMMIT",
  ]);
  expect(client.release).toHaveBeenCalledOnce();
});

it("conserve la transaction d’écriture et son rollback par défaut", async () => {
  const erreur = new Error("Échec d’écriture témoin");

  await expect(transaction(async () => { throw erreur; })).rejects.toBe(erreur);

  expect(client.query.mock.calls).toEqual([["BEGIN"], ["ROLLBACK"]]);
  expect(client.release).toHaveBeenCalledOnce();
});
