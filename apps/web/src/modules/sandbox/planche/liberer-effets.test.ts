/**
 * Revue #810 (P2) — témoin de libération des effets du lecteur : ouverture avec halo et étalonnage, bascule en version
 * allégée, fermeture puis réouverture. Composeur et passes three.js réels (aucun WebGL : les cibles ne sont jamais
 * envoyées au GPU) ; chaque cible de rendu créée doit émettre « dispose » exactement une fois.
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { CopyShader } from "three/addons/shaders/CopyShader.js";
import { libererComposeur } from "./liberer-effets";

const moteur = { getPixelRatio: () => 1, getSize: (v: THREE.Vector2) => v.set(320, 200) } as unknown as THREE.WebGLRenderer;

/** Relève les cibles de rendu d'un objet (et de ses tableaux), et compte leurs « dispose ». */
function suivreCibles(objets: readonly object[], comptes: Map<THREE.WebGLRenderTarget, number>) {
  const voir = (v: unknown) => {
    if (v instanceof THREE.WebGLRenderTarget && !comptes.has(v)) {
      comptes.set(v, 0);
      v.addEventListener("dispose", () => comptes.set(v, comptes.get(v)! + 1));
    }
  };
  for (const o of objets) for (const v of Object.values(o)) Array.isArray(v) ? v.forEach(voir) : voir(v);
}

/** Ouverture du lecteur : le composeur n'existe qu'avec des effets (halo et/ou étalonnage), comme dans l'hôte. */
function ouvrir(effets: boolean, comptes: Map<THREE.WebGLRenderTarget, number>) {
  if (!effets) return null;
  const c = new EffectComposer(moteur);
  c.addPass(new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera()));
  c.addPass(new UnrealBloomPass(new THREE.Vector2(320, 200), 0.55, 0.6, 0.82));
  c.addPass(new ShaderPass(CopyShader));
  c.addPass(new OutputPass());
  suivreCibles([c, ...c.passes], comptes);
  return c;
}

describe("lecteur de présentation — libération des effets (revue #810)", () => {
  it("ouverture complète, version allégée, fermeture, réouverture : chaque cible libérée une fois, aucune oubliée", () => {
    const comptes = new Map<THREE.WebGLRenderTarget, number>();
    const premiere = ouvrir(true, comptes);
    const ciblesHalo = (premiere!.passes[1] as UnrealBloomPass).renderTargetsHorizontal.length;
    expect(ciblesHalo).toBeGreaterThan(0);
    const avant = comptes.size;
    // Bascule en version allégée : l'hôte démonte le lecteur complet et remonte sans composeur.
    libererComposeur(premiere!);
    expect([...comptes.values()].every((n) => n === 1)).toBe(true);
    const allegee = ouvrir(false, comptes);
    expect(allegee).toBeNull();
    expect(comptes.size).toBe(avant);
    // Fermeture de la version allégée (rien à libérer), puis réouverture avec effets et fermeture.
    const seconde = ouvrir(true, comptes);
    expect(comptes.size).toBe(avant * 2);
    libererComposeur(seconde!);
    expect([...comptes.values()].every((n) => n === 1)).toBe(true);
  });

  it("une passe présente deux fois n'est libérée qu'une fois, le composeur toujours en dernier", () => {
    const ordre: string[] = [];
    const passe = { dispose: () => ordre.push("passe") };
    libererComposeur({ passes: [passe, passe, {}], dispose: () => ordre.push("composeur") });
    expect(ordre).toEqual(["passe", "composeur"]);
  });

  it("sans la libération des passes, le halo garderait ses cibles : composer.dispose() seul ne suffit pas", () => {
    const comptes = new Map<THREE.WebGLRenderTarget, number>();
    const c = ouvrir(true, comptes)!;
    c.dispose();
    expect([...comptes.values()].some((n) => n === 0)).toBe(true);
  });
});
