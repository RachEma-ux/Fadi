import { beforeEach, describe, expect, it, vi } from "vitest";
import { creerNoyauOcctWorker } from "./occt-worker";

const occt = vi.hoisted(() => {
  const moteur = { executer: vi.fn() };
  return { moteur, charger: vi.fn<() => Promise<typeof moteur>>(), instances: 0 };
});

vi.mock("@parcours/geometry-exact", () => ({
  MoteurExact: {
    charger: occt.charger,
    get instancesCreees() { return occt.instances; },
    memoireWasmOctets: () => occt.instances === 0 ? null : 65_536,
  },
}));
vi.mock("occt-wasm/dist/occt-wasm.wasm?url", () => ({ default: "/occt-test.wasm" }));

beforeEach(() => {
  occt.instances = 0;
  occt.moteur.executer.mockReset();
  occt.charger.mockReset().mockImplementation(async () => {
    occt.instances += 1;
    return occt.moteur;
  });
});

describe("noyau OCCT des Workers", () => {
  it("charge à la première demande et partage le chargement en cours au sein d’un noyau", async () => {
    const premier = creerNoyauOcctWorker();
    const second = creerNoyauOcctWorker();
    const op = { type: "extrusion" };
    const solide = { brep: "QlJFUA==" };
    occt.moteur.executer.mockReturnValue(solide);

    expect(occt.charger).not.toHaveBeenCalled();
    const chargement = premier.charger("/premier.wasm");
    expect(premier.charger()).toBe(chargement);
    const moteur = await chargement;
    expect(premier.executer(moteur, { nature: "operation", op })).toBe(solide);
    expect(occt.charger).toHaveBeenCalledExactlyOnceWith({ wasm: "/premier.wasm" });
    expect(occt.moteur.executer).toHaveBeenCalledExactlyOnceWith(op);
    expect(premier.mesures()).toEqual({ instances: 1, chargementMs: expect.any(Number), memoireWasm: 65_536 });
    expect(second.mesures().chargementMs).toBeNull();

    await expect(second.charger("/second.wasm")).resolves.toBe(occt.moteur);
    expect(occt.charger).toHaveBeenCalledTimes(2);
    expect(occt.charger).toHaveBeenLastCalledWith({ wasm: "/second.wasm" });
  });

  it("réessaie après un rejet du chargement et conserve le moteur chargé", async () => {
    const noyau = creerNoyauOcctWorker();
    occt.charger.mockRejectedValueOnce(new Error("chargement interrompu"));

    await expect(noyau.charger("/indisponible.wasm")).rejects.toThrow("chargement interrompu");
    expect(noyau.mesures()).toEqual({ instances: 0, chargementMs: null, memoireWasm: null });
    const reprise = noyau.charger();
    await expect(reprise).resolves.toBe(occt.moteur);
    expect(noyau.charger()).toBe(reprise);
    expect(occt.charger).toHaveBeenCalledTimes(2);
    expect(occt.charger).toHaveBeenLastCalledWith({ wasm: "/occt-test.wasm" });
  });
});
