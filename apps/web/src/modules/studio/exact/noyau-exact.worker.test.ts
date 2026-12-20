import { afterEach, expect, it, vi } from "vitest";
import type { DemandeNoyauExact } from "./noyau-exact.worker";

vi.mock("@parcours/geometry-exact", () => ({
  MoteurExact: {
    charger: async () => ({}),
    instancesCreees: 1,
    memoireWasmOctets: () => 65_536,
  },
}));
vi.mock("occt-wasm/dist/occt-wasm.wasm?url", () => ({ default: "/occt-test.wasm" }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("conserve le suivi EX-062 du Worker Studio en l’absence de Resource Timing", async () => {
  const portee = {
    onmessage: null as ((e: MessageEvent<DemandeNoyauExact>) => Promise<void>) | null,
    postMessage: vi.fn(),
  };
  vi.stubGlobal("self", portee);
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([]);
  await import("./noyau-exact.worker");

  const demande: DemandeNoyauExact = { id: 9, nature: "charger" };
  expect(portee.onmessage).toBeTypeOf("function");
  await portee.onmessage!(new MessageEvent("message", { data: demande }));

  expect(portee.postMessage).toHaveBeenCalledExactlyOnceWith({
    id: 9,
    valeur: { pret: true },
    suivi: { instances: 1, wasm: null, chargementMs: expect.any(Number), memoireWasm: 65_536 },
  });
});
