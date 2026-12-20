import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DemandeExacte } from "./exact.worker";

const occt = vi.hoisted(() => ({ charger: vi.fn(), exporterStep: vi.fn() }));

vi.mock("@parcours/geometry-exact", () => ({ MoteurExact: { charger: occt.charger } }));
vi.mock("occt-wasm/dist/occt-wasm.wasm?url", () => ({ default: "/occt-test.wasm" }));

beforeEach(() => {
  vi.resetModules();
  occt.charger.mockReset();
  occt.exporterStep.mockReset();
});

afterEach(() => vi.unstubAllGlobals());

async function ouvrirWorkerAtelier(postMessage = vi.fn<(reponse: { id: number }) => void>()) {
  const portee = {
    onmessage: null as ((e: MessageEvent<DemandeExacte>) => Promise<void>) | null,
    postMessage,
  };
  vi.stubGlobal("self", portee);
  await import("./exact.worker");
  expect(portee.onmessage).toBeTypeOf("function");
  return (data: DemandeExacte) => portee.onmessage!(new MessageEvent("message", { data }));
}

it("transmet le BREP et la pose STEP d’Atelier au moteur, puis répond avec le même id", async () => {
  const brep = "QlJFUA==";
  const pose = { x: 3, y: -2, angleDeg: 90 };
  occt.charger.mockResolvedValue({ exporterStep: occt.exporterStep });
  occt.exporterStep.mockReturnValue("fichier STEP");
  const repondre = vi.fn();
  const envoyer = await ouvrirWorkerAtelier(repondre);

  await envoyer({ id: 7, nature: "step", brep, pose, wasm: "/atelier.wasm" });

  expect(occt.charger).toHaveBeenCalledWith({ wasm: "/atelier.wasm" });
  expect(occt.exporterStep).toHaveBeenCalledExactlyOnceWith(brep, pose);
  expect(repondre).toHaveBeenCalledExactlyOnceWith({ id: 7, valeur: "fichier STEP" });
});

it("répond à la première opération avant de distribuer la seconde après un chargement commun", async () => {
  const ordre: string[] = [];
  const moteur = { executer: (operation: number) => { ordre.push(`calcul ${operation}`); return operation; } };
  let terminerChargement!: (resultat: typeof moteur) => void;
  const chargement = new Promise<typeof moteur>((resoudre) => { terminerChargement = resoudre; });
  occt.charger.mockReturnValue(chargement);
  const repondre = vi.fn(({ id }: { id: number }) => { ordre.push(`réponse ${id}`); });
  const envoyer = await ouvrirWorkerAtelier(repondre);

  const premier = envoyer({ id: 1, nature: "operation", op: 1 });
  const second = envoyer({ id: 2, nature: "operation", op: 2 });
  expect(occt.charger).toHaveBeenCalledTimes(1);
  expect(ordre).toEqual([]);
  terminerChargement(moteur);
  await Promise.all([premier, second]);

  expect(ordre).toEqual(["calcul 1", "réponse 1", "calcul 2", "réponse 2"]);
});
