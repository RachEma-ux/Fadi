/**
 * Scène 3D de l'Atelier libérée pendant la création de son moteur (double montage de StrictMode, démontage rapide) : le
 * moteur arrivé après est libéré aussitôt ; ni contrôles, ni écouteurs, ni instrumentation ne sont installés.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

let terminer: (() => void) | null = null;
const moteur = { libere: false, localClippingEnabled: false, info: { render: { calls: 0, triangles: 0 } }, setPixelRatio() {}, setSize() {}, render() {}, setClearColor() {}, dispose() { moteur.libere = true; } };

vi.mock("../../../../lib/moteur-3d/initialisation", () => ({
  creerMoteur: () => new Promise((resolve) => { terminer = () => resolve({ moteur: "webgl2", rendu: moteur, repli: null }); }),
}));

afterEach(() => vi.unstubAllGlobals());

describe("Scene3D — libération pendant l'initialisation", () => {
  it("le moteur créé après la libération est libéré, rien n'est installé", async () => {
    const fenetre: { devicePixelRatio: number; fadiMesures3D?: unknown } = { devicePixelRatio: 1 };
    vi.stubGlobal("window", fenetre);
    const ecouteurs: string[] = [];
    const canevas = { addEventListener: (t: string) => ecouteurs.push(t), removeEventListener() {} } as unknown as HTMLCanvasElement;
    const { Scene3D } = await import("./scene3d");
    const s = new Scene3D(canevas);
    const p = s.initialiser(false);
    s.liberer();
    terminer!();
    expect(await p).toBe("webgl2");
    expect(moteur.libere).toBe(true);
    expect(ecouteurs).toEqual([]);
    expect(fenetre.fadiMesures3D).toBeUndefined();
  });
});
