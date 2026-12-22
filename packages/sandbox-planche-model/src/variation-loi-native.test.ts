import { describe, expect, it } from "vitest";
import { ajouterRectangle, appliquer, contexte, grouper, modeleVide } from "./geometrie-libre.js";
import { appliquerDeltaPlanche, differencePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { creerVariante, activerVariante, variantesDuModele } from "./variantes.js";
import { joindreImageVariation, proposerLoiNative } from "./variation-loi-native.js";
import { varierParLoi } from "./variation.js";

const p = (x: number, y = 0, z = 0) => ({ x, y, z });
const loi = { genre: "attracteur", point: p(0), autres: [p(4)], rayon: 2, courbe: "puissance", puissance: 2 } as const;
describe("F18.3 · varier selon une loi", () => {
  it("interpole par rapport à l’attracteur le plus proche et refuse une puissance invalide", () => {
    const points = [p(0), p(1), p(2), p(3), p(4)];
    expect(varierParLoi(loi, points, 1, 5)).toEqual([5, 2, 1, 2, 5]);
    expect(varierParLoi({ ...loi, point: p(4), autres: [p(0)] }, points, 1, 5)).toEqual([5, 2, 1, 2, 5]);
    expect(() => varierParLoi({ ...loi, puissance: 0 }, points, 1, 5)).toThrow(/positive/);
  });
  it("prépare une échelle native sur une occurrence sans changer la source", () => {
    const rectangle = ajouterRectangle(modeleVide(), p(0), p(2), p(0, 1)).modele;
    const groupe = grouper(rectangle, Object.keys(rectangle.racine.faces), { nom: "Lame" });
    const id = Object.keys(groupe.modele.racine.occurrences)[0]!;
    const ancienne = groupe.modele.racine.occurrences[id]!;
    const r = proposerLoiNative(groupe.modele, [id], { genre: "formule", formule: "1" }, "echelle", 1, 2);
    expect(r.ok).toBe(true);
    if (!r.ok) throw Error(r.raison);
    expect(r.valeurs).toEqual([2]);
    expect(r.apres).not.toBe(groupe.modele);
    expect(groupe.modele.racine.occurrences[id]).toBe(ancienne);
    expect(appliquer(contexte(r.apres).occurrences[id]!.transformation, p(1)).x - appliquer(contexte(r.apres).occurrences[id]!.transformation, p(0)).x).toBe(2);
    expect(proposerLoiNative(groupe.modele, [id], loi, "pousser", 1, 2)).toMatchObject({ ok: false, raison: "selection" });
    expect(proposerLoiNative(groupe.modele, [id], { genre: "formule", formule: "inconnue(x)" }, "echelle", 1, 2)).toMatchObject({ ok: false, raison: "loi" });
  });
  it("déplace une face selon une image projetée dans le plan yz", () => {
    const m = ajouterRectangle(modeleVide(), p(0, 0, 0), p(0, 2, 0), p(0, 0, 2)).modele;
    const id = Object.keys(m.racine.faces)[0]!;
    const r = proposerLoiNative(m, [id], {
      loi: { genre: "image", largeur: 2, hauteur: 1, gris: [0, 255], coin: p(0), taille: [2, 2] },
      u: p(0, 1, 0), haut: p(0, 0, 1),
    }, "dx", 0, 2);
    expect(r.ok).toBe(true);
    if (!r.ok) throw Error(r.raison);
    expect(r.valeurs).toEqual([1]);
    expect(Object.values(r.apres.racine.sommets).map((s) => s.position.x)).toEqual([1, 1, 1, 1]);
    expect(Object.values(m.racine.sommets).map((s) => s.position.x)).toEqual([0, 0, 0, 0]);
  });
  it("lie l’archive au document et la fait transiter par le vrai delta, sans mémoriser les pixels", () => {
    const avant = modeleVide();
    const original = { id: "sbxfond_178b38bb-5dad-4509-b376-750a94920b7f", type: "image/png", taille: 76, empreinte: "a".repeat(64) } as const;
    const avec = joindreImageVariation(avant, original);
    const delta = differencePlanche(avant, avec);
    expect(delta).not.toBeNull();
    expect(estDeltaPlanche(delta)).toBe(true);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(avec)))?.annotations?.imagesVariation).toEqual({ [original.id]: original });
    expect(appliquerDeltaPlanche(avant, delta!).annotations?.imagesVariation).toEqual({ [original.id]: original });
    expect(joindreImageVariation(avec, original)).toBe(avec);
    const mauvais = JSON.parse(JSON.stringify(avec));
    mauvais.annotations.imagesVariation[original.id].empreinte = "faux";
    expect(lireModelePlanche(mauvais)).toBeNull();
  });
  it("varie la copie d’un objet dans une variante active sans modifier l’original ni l’autre variante", () => {
    const rectangle = ajouterRectangle(modeleVide(), p(0), p(2), p(0, 1)).modele;
    const g = grouper(rectangle, Object.keys(rectangle.racine.faces), { nom: "Lame" });
    const id = Object.keys(g.modele.racine.occurrences)[0]!;
    const a = creerVariante(g.modele, "Témoin");
    if (!a.ok) throw Error(a.erreur);
    const b = creerVariante(a.modele, "Loi");
    if (!b.ok) throw Error(b.erreur);
    const original = b.modele.racine.occurrences[id];
    const r = proposerLoiNative(b.modele, [id], { genre: "formule", formule: "1" }, "dx", 0, 3);
    if (!r.ok) throw Error(r.raison);
    const nouv = r.selection[0]!;
    expect(nouv).not.toBe(id);
    expect(r.apres.racine.occurrences[id]).toBe(original);
    expect(r.apres.racine.occurrences[nouv]!.transformation[3]).toBe(3);
    expect(variantesDuModele(r.apres).find((x) => x.id === b.id)?.masques).toEqual([id]);
    const temoin = activerVariante(r.apres, a.id);
    if (!temoin.ok) throw Error(temoin.erreur);
    expect(temoin.modele.racine.occurrences[id]).toBe(original);
  });
});
