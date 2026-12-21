import { QueryClient } from "@tanstack/react-query";
import { persistQueryClientRestore } from "@tanstack/react-query-persist-client";
import { expect, it, vi } from "vitest";
import { localStore } from "./local-store";
import { persistOptions, queryPersistenceStore } from "./query-persister";

vi.mock("./local-store", () => ({
  localStore: { getValue: vi.fn(), setValueChecked: vi.fn(), removeValue: vi.fn() },
}));

it("restaure la file sans détail de revue si la purge IndexedDB échoue", async () => {
  const variables = { projectId: "projet", texte: "Saisie en attente" };
  const queryKey = ["revue-equipe", "projet", "paquet"];
  const ancien = JSON.stringify({
    buster: persistOptions.buster, timestamp: Date.now(),
    clientState: {
      queries: [{ queryKey, queryHash: JSON.stringify(queryKey), state: { status: "success", data: "Note privée" } }],
      mutations: [{ mutationKey: ["saisie"], state: { status: "pending", isPaused: true, variables } }],
    },
  });
  vi.mocked(localStore.getValue).mockResolvedValue(ancien);
  vi.mocked(localStore.setValueChecked).mockRejectedValue(new Error("Stockage indisponible"));
  const queryClient = new QueryClient();
  await persistQueryClientRestore({ ...persistOptions, queryClient });
  expect(localStore.setValueChecked).toHaveBeenCalledOnce();
  expect(localStore.removeValue).not.toHaveBeenCalled();
  expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  expect(queryClient.getMutationCache().getAll().map(m => m.state)).toMatchObject([{ isPaused: true, variables }]);
  expect(queryPersistenceStore.get().failedProjects).toEqual(["projet"]);
  queryClient.clear();
});
