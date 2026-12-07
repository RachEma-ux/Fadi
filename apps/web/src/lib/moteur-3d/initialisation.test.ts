/**
 * Initialisation commune du moteur 3D (ADR-MOTEUR3D-01, étape 4) : WebGL2 par défaut ; WebGPU demandé n'est retenu qu'avec
 * un navigateur qui l'expose, un adaptateur, la règle de l'hôte et une vue qui sait le rendre ; sinon repli déclaré.
 */
import { describe, expect, it } from "vitest";
import { choisirMoteur, creerMoteur, estRepliSilencieux, type RenduMoteur } from "./initialisation";

const gpuAvec = (adaptateur: unknown) => ({ requestAdapter: async () => adaptateur });
const faux = (nom: string): RenduMoteur & { nom: string } => ({ nom, setPixelRatio() {}, setSize() {}, render() {}, dispose() {}, localClippingEnabled: false });
const canevas = {} as HTMLCanvasElement;

describe("choisirMoteur — décision sans contexte", () => {
  it("WebGL2 demandé (défaut) : retenu sans condition", async () => {
    expect(await choisirMoteur("webgl2", undefined)).toEqual({ demande: "webgl2", moteur: "webgl2", repli: null });
  });

  it("WebGPU demandé : repli déclaré sans navigator.gpu, sans adaptateur ou en erreur", async () => {
    expect((await choisirMoteur("webgpu", undefined)).repli).toEqual({ raison: "webgpu-absent", detail: "navigator.gpu absent" });
    expect((await choisirMoteur("webgpu", gpuAvec(null))).repli?.raison).toBe("adaptateur-absent");
    expect((await choisirMoteur("webgpu", { requestAdapter: async () => { throw new Error("perte du contexte"); } })).repli).toEqual({ raison: "erreur-webgpu", detail: "perte du contexte" });
  });

  it("la règle de l'hôte est évaluée après l'adaptateur et peut refuser", async () => {
    let appels = 0;
    const regle = () => { appels++; return { autorisee: false, detail: "non qualifié" }; };
    expect((await choisirMoteur("webgpu", undefined, { regle })).repli?.raison).toBe("webgpu-absent");
    expect(appels).toBe(0);
    expect(await choisirMoteur("webgpu", gpuAvec({}), { regle })).toEqual({ demande: "webgpu", moteur: "webgl2", repli: { raison: "regle", detail: "non qualifié" } });
    expect(appels).toBe(1);
  });

  it("une vue qui ne sait pas rendre WebGPU replie ; sans restriction, WebGPU est retenu", async () => {
    expect((await choisirMoteur("webgpu", gpuAvec({}), { rendus: new Set(["webgl2"]) })).repli).toEqual({ raison: "moteur-non-rendu", detail: "webgpu" });
    expect(await choisirMoteur("webgpu", gpuAvec({}))).toEqual({ demande: "webgpu", moteur: "webgpu", repli: null });
  });
});

describe("creerMoteur — création sur le canevas", () => {
  const ouvrirWebGl2 = (_c: HTMLCanvasElement, p: object) => Object.assign(faux("webgl2"), { parametres: p });

  it("WebGL2 demandé : WebGL2 avec les paramètres de l'hôte, WebGPU jamais essayé", async () => {
    let essais = 0;
    const c = await creerMoteur(canevas, "webgl2", { powerPreference: "high-performance", gpu: gpuAvec({}), ouvrirWebGl2, ouvrirWebGpu: async () => { essais++; return faux("webgpu"); } });
    expect(c.moteur).toBe("webgl2");
    expect(c.repli).toBeNull();
    expect(essais).toBe(0);
    expect((c.rendu as unknown as { parametres: object }).parametres).toEqual({ canvas: canevas, antialias: true, powerPreference: "high-performance" });
  });

  it("WebGPU demandé et ouvert : WebGPU", async () => {
    const c = await creerMoteur(canevas, "webgpu", { gpu: gpuAvec({}), ouvrirWebGl2, ouvrirWebGpu: async () => faux("webgpu") });
    expect(c.moteur).toBe("webgpu");
    expect((c.rendu as unknown as { nom: string }).nom).toBe("webgpu");
  });

  it("WebGPU demandé mais absent ou en erreur : WebGL2 et repli déclaré", async () => {
    const absent = await creerMoteur(canevas, "webgpu", { gpu: null, ouvrirWebGl2 });
    expect(absent).toMatchObject({ moteur: "webgl2", repli: { raison: "webgpu-absent" } });
    const erreur = await creerMoteur(canevas, "webgpu", { gpu: gpuAvec({}), ouvrirWebGl2, ouvrirWebGpu: async () => { throw new Error("init refusée"); } });
    expect(erreur).toMatchObject({ moteur: "webgl2", repli: { raison: "erreur-webgpu", detail: "init refusée" } });
  });

  it("sans adaptateur GPU : le canevas n'est jamais touché par WebGPU, WebGL2 créé, repli « adaptateur absent »", async () => {
    let essais = 0;
    const c = await creerMoteur(canevas, "webgpu", { gpu: gpuAvec(null), ouvrirWebGl2, ouvrirWebGpu: async () => { essais++; return faux("webgpu"); } });
    expect(essais).toBe(0);
    expect(c).toMatchObject({ moteur: "webgl2", repli: { raison: "adaptateur-absent" } });
    expect((c.rendu as unknown as { nom: string }).nom).toBe("webgl2");
    const enErreur = await creerMoteur(canevas, "webgpu", { gpu: { requestAdapter: async () => { throw new Error("adaptateur refusé"); } }, ouvrirWebGl2, ouvrirWebGpu: async () => { essais++; return faux("webgpu"); } });
    expect(essais).toBe(0);
    expect(enErreur).toMatchObject({ moteur: "webgl2", repli: { raison: "erreur-webgpu", detail: "adaptateur refusé" } });
  });

  it("WebGPURenderer replié sur son moteur WebGL2 : gardé (jamais libéré, le contexte resterait perdu), annoncé WebGL2 avec repli", async () => {
    let libere = false;
    let webgl2Cree = 0;
    const replie = Object.assign(faux("webgpu-replie"), { backend: { isWebGPUBackend: false }, dispose() { libere = true; } });
    expect(estRepliSilencieux(replie)).toBe(true);
    expect(estRepliSilencieux(Object.assign(faux("webgpu"), { backend: { isWebGPUBackend: true } }))).toBe(false);
    expect(estRepliSilencieux(faux("double sans backend"))).toBe(false);
    const c = await creerMoteur(canevas, "webgpu", { gpu: gpuAvec({}), ouvrirWebGl2: (cv, p) => { webgl2Cree++; return ouvrirWebGl2(cv, p); }, ouvrirWebGpu: async () => replie });
    expect(c).toMatchObject({ moteur: "webgl2", repli: { raison: "erreur-webgpu", detail: "WebGPU non ouvert : moteur de repli WebGL2 de three/webgpu" } });
    expect(c.rendu).toBe(replie);
    expect(libere).toBe(false);
    expect(webgl2Cree).toBe(0);
  });
});
