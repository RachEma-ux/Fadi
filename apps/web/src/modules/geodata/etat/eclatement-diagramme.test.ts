import { describe, expect, it } from "vitest";
import { animerEclatement, decalagesEclates, DUREE_ECLATEMENT_MS, type HorlogeEclatement } from "./eclatement-diagramme";

function temoin() {
  let instant = 0;
  let numero = 0;
  const images = new Map<number, (t: number) => void>();
  const horloge: HorlogeEclatement = {
    maintenant: () => instant,
    demander: rappel => { images.set(++numero, rappel); return numero; },
    annuler: id => { images.delete(id); },
  };
  const poser = (t: number) => {
    instant = t;
    for (const [id, rappel] of [...images]) {
      images.delete(id);
      rappel(t);
    }
  };
  const poses: number[] = [];
  return { animation: animerEclatement(horloge, d => poses.push(d)), images, poses, poser };
}

describe("GDE-L07 · Espacement de présentation", () => {
  it("garde le rang du calque masqué et suit un nouvel ordre après réaffichage", () => {
    const espacementDuTemoin = 6;
    expect(decalagesEclates([0, 1, 2], espacementDuTemoin)).toEqual([0, 6, 12]);
    expect(decalagesEclates([0, 2], espacementDuTemoin)).toEqual([0, 12]);
    expect(decalagesEclates([2, 1, 0], espacementDuTemoin)).toEqual([12, 6, 0]);
    expect(decalagesEclates([2, 1, 0], 0)).toEqual([0, 0, 0]);
  });

  it("accepte les distances finies et signale les valeurs impossibles sans les borner", () => {
    expect(decalagesEclates([0, 1], 1e200)).toEqual([0, 1e200]);
    expect(decalagesEclates([0, 2], Number.MAX_VALUE)).toBeNull();
    expect(decalagesEclates([0, 2], -1)).toBeNull();
    expect(decalagesEclates([0, 2], Infinity)).toBeNull();
    expect(decalagesEclates([0, 1.5], 3)).toBeNull();
  });

  it("applique une transition exacte depuis zéro et rassemble sans dérive", () => {
    const { poser, animation, poses, images } = temoin();
    expect(animation.fixer(8, false)).toBe(true);
    poser(DUREE_ECLATEMENT_MS / 2);
    expect(poses).toEqual([4]);
    poser(DUREE_ECLATEMENT_MS);
    expect(poses).toEqual([4, 8]);
    expect(images.size).toBe(0);
    animation.fixer(0, false);
    poser(DUREE_ECLATEMENT_MS * 1.5);
    poser(DUREE_ECLATEMENT_MS * 2);
    expect(poses).toEqual([4, 8, 4, 0]);
    expect(decalagesEclates([0, 1, 2], poses.at(-1)!)).toEqual([0, 0, 0]);
  });

  it("repart de la pose affichée et ignore les rappels de la transition interrompue", () => {
    const { poser, animation, poses, images } = temoin();
    animation.fixer(8, false);
    poser(DUREE_ECLATEMENT_MS / 2);
    const obsolete = [...images.values()][0]!;
    animation.fixer(0, false);
    obsolete(DUREE_ECLATEMENT_MS);
    expect(poses).toEqual([4]);
    poser(DUREE_ECLATEMENT_MS);
    expect(poses).toEqual([4, 2]);
    poser(DUREE_ECLATEMENT_MS * 1.5);
    expect(poses).toEqual([4, 2, 0]);
  });

  it("applique immédiatement la réduction des animations, même après une interruption", () => {
    const { poser, animation, poses, images } = temoin();
    animation.fixer(8, false);
    poser(DUREE_ECLATEMENT_MS / 2);
    expect(animation.fixer(-1, true)).toBe(false);
    expect(images.size).toBe(1);
    expect(animation.fixer(8, true)).toBe(true);
    expect(poses).toEqual([4, 8]);
    expect(images.size).toBe(0);
    animation.fixer(0, true);
    expect(poses).toEqual([4, 8, 0]);
  });

  it("arrête les images lors du démontage ou du retrait des droits", () => {
    const { poser, animation, poses, images } = temoin();
    animation.fixer(8, false);
    poser(DUREE_ECLATEMENT_MS / 2);
    const obsolete = [...images.values()][0]!;
    animation.liberer();
    expect(images.size).toBe(0);
    obsolete(DUREE_ECLATEMENT_MS);
    expect(animation.fixer(0, true)).toBe(false);
    expect(poses).toEqual([4]);
  });
});
