/**
 * Scène 3D de l'Atelier libérée pendant la création de son moteur (double montage de StrictMode, démontage rapide) : le
 * moteur arrivé après est libéré aussitôt ; ni contrôles, ni écouteurs, ni instrumentation ne sont installés.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
// Import statique : three.js est chargé à la collecte, pas dans le délai du test (vi.mock est hissé, le double reste en place).
import { Scene3D } from "./scene3d";

let terminer: (() => void) | null = null;
const moteur = { libere: false, localClippingEnabled: false, info: { render: { calls: 0, triangles: 0 } }, setPixelRatio() {}, setSize() {}, render() {}, setClearColor() {}, dispose() { moteur.libere = true; } };

let sonde: ((abandonne: () => boolean) => void) | null = null;

vi.mock("../../../../lib/moteur-3d/initialisation", async (importOriginal) => {
  const reel = await importOriginal<typeof import("../../../../lib/moteur-3d/initialisation")>();
  return {
    MoteurAbandonne: reel.MoteurAbandonne,
    // Double de `creerMoteur` : avec une sonde, se comporte comme le noyau (abandon contrôlé après l'adaptateur).
    creerMoteur: (_c: unknown, _d: unknown, options: { abandonne?: () => boolean }) => new Promise((resolve, reject) => {
      terminer = () => {
        if (sonde && options.abandonne?.()) { reject(new reel.MoteurAbandonne()); return; }
        resolve({ moteur: "webgl2", rendu: moteur, repli: null });
      };
      sonde?.(options.abandonne ?? (() => false));
    }),
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  terminer = null; // le double du test précédent ne doit jamais servir au suivant
});

describe("Scene3D — libération pendant l'initialisation", () => {
  it("le moteur créé après la libération est libéré, rien n'est installé", async () => {
    const fenetre: { devicePixelRatio: number; fadiMesures3D?: unknown } = { devicePixelRatio: 1 };
    vi.stubGlobal("window", fenetre);
    const ecouteurs: string[] = [];
    const canevas = { addEventListener: (t: string) => ecouteurs.push(t), removeEventListener() {} } as unknown as HTMLCanvasElement;
    const s = new Scene3D(canevas);
    const p = s.initialiser(false);
    s.liberer();
    await vi.waitFor(() => expect(terminer).not.toBeNull()); // le double de creerMoteur a été appelé
    terminer!();
    expect(await p).toBe("webgl2");
    expect(moteur.libere).toBe(true);
    expect(ecouteurs).toEqual([]);
    expect(fenetre.fadiMesures3D).toBeUndefined();
  });

  it("scène libérée pendant la sonde de l'adaptateur : la création est abandonnée, aucun moteur ne prend le canevas", async () => {
    const fenetre: { devicePixelRatio: number; fadiMesures3D?: unknown } = { devicePixelRatio: 1 };
    vi.stubGlobal("window", fenetre);
    const ecouteurs: string[] = [];
    const canevas = { addEventListener: (t: string) => ecouteurs.push(t), removeEventListener() {} } as unknown as HTMLCanvasElement;
    let abandonLu = false;
    sonde = () => { abandonLu = true; };
    moteur.libere = false;
    const s = new Scene3D(canevas);
    const p = s.initialiser(true);
    s.liberer();
    await vi.waitFor(() => expect(terminer).not.toBeNull()); // le double de creerMoteur a été appelé
    terminer!(); // fin de la sonde : le double consulte `abandonne`, vrai, et lève `MoteurAbandonne` comme le noyau
    expect(await p).toBe("webgl2");
    expect(abandonLu).toBe(true);
    expect(moteur.libere).toBe(false); // aucun moteur créé, donc aucun contexte libéré sur le canevas
    expect(ecouteurs).toEqual([]);
    expect(fenetre.fadiMesures3D).toBeUndefined();
    sonde = null;
  });
});
