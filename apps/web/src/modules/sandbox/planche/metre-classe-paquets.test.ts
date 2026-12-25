import { describe, expect, it } from "vitest";
import { DUREE_PAQUET_MS, menerPreparation } from "./metre-classe-paquets";

function banc(etapes: number, msParEtape: number) {
  let heure = 0, faites = 0;
  const file: (() => void)[] = [];
  const iterateur: Iterator<void, void> = { next: () => { heure += msParEtape; return ++faites > etapes ? { done: true, value: undefined } : { done: false, value: undefined }; } };
  return { iterateur, file, faites: () => faites, env: { maintenant: () => heure, plusTard: (f: () => void) => { file.push(f); } } };
}

describe("métré classé, premier calcul par paquets", () => {
  it("rend la main entre deux paquets et n'annonce la fin qu'une fois", () => {
    const b = banc(10, DUREE_PAQUET_MS / 2);
    let fins = 0, tours = 0;
    menerPreparation(b.iterateur, () => fins++, b.env);
    expect(b.faites()).toBe(0);
    while (b.file.length) { b.file.shift()!(); tours++; if (b.file.length) expect(fins).toBe(0); }
    expect([fins, tours, b.faites()]).toEqual([1, 6, 11]);
  });

  it("abandonné (modèle changé, panneau fermé) : plus aucune étape, aucune fin annoncée", () => {
    const b = banc(10, DUREE_PAQUET_MS);
    let fins = 0;
    const abandonner = menerPreparation(b.iterateur, () => fins++, b.env);
    b.file.shift()!();
    abandonner();
    while (b.file.length) b.file.shift()!();
    expect([fins, b.faites()]).toEqual([0, 1]);
  });
});
