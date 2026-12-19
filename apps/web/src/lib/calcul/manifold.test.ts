/**
 * Noyau manifold-3d partagé (ADR-COMPUTE-01, lot B4), revue de Codex D sur #770 :
 * - un échec transitoire du chargement n'est pas mémorisé : la demande suivante réessaie, dans le noyau et dans les
 *   adaptateurs des deux Planches (essais `booleens-manifold-reprise.test.ts` de chaque module) ; une réussite reste
 *   partagée (un seul module) ;
 * - les objets WASM construits sont libérés même quand une construction ou la lecture du résultat lève.
 * Module manifold-3d simulé (aucun WASM chargé).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

let essais = 0;
let echouerPremier = true;
const fauxModule = { setup: vi.fn() };

vi.mock("manifold-3d", () => ({
  default: async () => {
    essais += 1;
    if (echouerPremier && essais === 1) throw new Error("réseau coupé");
    return fauxModule;
  },
}));

afterEach(() => {
  essais = 0;
  echouerPremier = true;
  vi.resetModules();
});

describe("chargement de manifold-3d", () => {
  it("réessaie après un rejet, puis partage le module chargé", async () => {
    const { chargerManifold } = await import("./manifold");
    await expect(chargerManifold()).rejects.toThrow("réseau coupé");
    const m1 = await chargerManifold();
    const m2 = await chargerManifold();
    expect(m1).toBe(fauxModule);
    expect(m2).toBe(m1);
    expect(essais).toBe(2);
  });

  it("déduplique les demandes simultanées (un seul chargement en cours)", async () => {
    echouerPremier = false;
    const { chargerManifold } = await import("./manifold");
    const [a, b] = await Promise.all([chargerManifold(), chargerManifold()]);
    expect(a).toBe(b);
    expect(essais).toBe(1);
  });
});

describe("libération des objets WASM", () => {
  const banc = (o: { bLeve?: boolean; lectureLeve?: boolean }) => {
    const detruits: string[] = [];
    let n = 0;
    const objet = (nom: string) => ({
      nom,
      delete: () => detruits.push(nom),
      getMesh: () => {
        if (o.lectureLeve) throw new Error("lecture impossible");
        return { numProp: 3, vertProperties: new Float32Array(9), triVerts: new Uint32Array([0, 1, 2]), faceID: undefined };
      },
    });
    const M = {
      Mesh: class { merge() {} },
      Manifold: Object.assign(
        function Manifold(this: unknown) {
          n += 1;
          if (o.bLeve && n === 2) throw new Error("B invalide");
          return objet(n === 1 ? "A" : "B");
        },
        { union: () => objet("R"), difference: () => objet("R"), intersection: () => objet("R") },
      ),
    };
    return { M, detruits };
  };
  const tri = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], triangles: [0, 1, 2] };

  it("libère A quand la construction de B lève", async () => {
    const { operationsBooleennes } = await import("./manifold");
    const { M, detruits } = banc({ bLeve: true });
    expect(() => operationsBooleennes(M as never).union(tri, tri)).toThrow("B invalide");
    expect(detruits).toEqual(["A"]);
  });

  it("libère A, B et le résultat quand la lecture du résultat lève", async () => {
    const { operationsBooleennes } = await import("./manifold");
    const { M, detruits } = banc({ lectureLeve: true });
    expect(() => operationsBooleennes(M as never).union(tri, tri)).toThrow("lecture impossible");
    expect(detruits.sort()).toEqual(["A", "B", "R"]);
  });

  it("libère A, B et le résultat dans le cas nominal", async () => {
    const { operationsBooleennes } = await import("./manifold");
    const { M, detruits } = banc({});
    const r = operationsBooleennes(M as never).union(tri, tri);
    expect(r.triangles).toEqual([0, 1, 2]);
    expect(detruits.sort()).toEqual(["A", "B", "R"]);
  });
});
