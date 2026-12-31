import { describe, expect, it } from "vitest";
import { type Modele, contexte, deplacer, eclater, effacerEntites, grouper, modeleVide, verrouillerOccurrences } from "./geometrie-libre.js";
import { joindreMurs, scinderMur } from "./murs-scinder.js";
import { detacherMursToituresSupprimees, mursLiesToiture, mursVerrouillesLaisses, poserMurs } from "./murs.js";
import { apercuLucarne, modifierToiture, poserLucarne, poserToiture } from "./toitures.js";
import { activerVariante, creerVariante, suivreVariante } from "./variantes.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const CONTOUR = [v3(0, 0, 5), v3(10, 0, 5), v3(10, 8, 5), v3(0, 8, 5)];
/** Un pignon de 4 m monté à 7 m sous un toit à deux pans. */
const sousToit = () => {
  const w = ok(poserMurs(modeleVide(), [[v3(0.3, 1, 0), v3(0.3, 7, 0)]], { reference: "axe", epaisseur: 0.2, hauteur: 4 }));
  const r = ok(poserToiture(w.modele, CONTOUR, { type: "deux-pans", pente: (Math.atan(0.5) * 180) / Math.PI, epaisseur: 0.3, decalage: 0, murs: [w.ids[0]!] }, null, 0));
  return { m: r.modele, mur: w.ids[0]!, toit: r.id, groupe: r.modele.annotations!.toitures![r.id]!.occurrence };
};
const sommet = (m: Modele, mur: string) => Math.max(...Object.values(contexte(m, m.annotations!.murs![mur]!.occurrence).sommets).map((s) => s.position.z));

it("X-213 : l'aperçu de lucarne refuse un mur lié verrouillé ou retouché, comme la pose, et le nomme", () => {
  const { m, mur, toit } = sousToit();
  const o = m.annotations!.murs![mur]!.occurrence;
  const lucarne = { type: "jacobine" as const, pan: 0, centre: { x: 4, y: 2 }, largeur: 1, profondeur: 1.2, hauteur: 0.8 };
  expect(apercuLucarne(m, toit, lucarne).ok).toBe(true);
  expect(poserLucarne(m, toit, lucarne).ok).toBe(true);
  const verrouille = verrouillerOccurrences(m, [o], true).modele;
  const retouche = deplacer(m, [Object.keys(contexte(m, o).sommets)[0]!], v3(0, 0, 0.01), { dans: o }).modele;
  for (const [dessin, refus] of [[verrouille, { ok: false, erreur: "mur-verrouille", mur }], [retouche, { ok: false, erreur: "mur-modifie" }]] as const) {
    expect(apercuLucarne(dessin, toit, lucarne)).toEqual(refus);
    expect(poserLucarne(dessin, toit, lucarne)).toEqual(refus);
  }
});

describe("G1-007 : murs d'une toiture supprimée", () => {
  it("le mur reprend sa hauteur, garde son groupe et se scinde de nouveau", () => {
    const { m, mur, toit, groupe } = sousToit();
    expect(sommet(m, mur)).toBeCloseTo(7, 8);
    expect(scinderMur(m, mur, 3)).toEqual({ ok: false, erreur: "modifie" });
    const apres = detacherMursToituresSupprimees(m, effacerEntites(m, [groupe]).modele);
    expect(mursLiesToiture(apres, toit)).toEqual([]);
    expect(sommet(apres, mur)).toBeCloseTo(4, 8);
    expect(apres.annotations!.murs![mur]!.occurrence).toBe(m.annotations!.murs![mur]!.occurrence);
    expect(scinderMur(apres, mur, 3).ok).toBe(true);
  });
  it("une toiture modifiée, éclatée ou mise dans un groupe garde ses murs", () => {
    const { m, mur, toit, groupe } = sousToit();
    for (const apres of [ok(modifierToiture(m, toit, { pente: 40 })).modele, eclater(m, groupe).modele, grouper(m, [groupe], { genre: "groupe" }).modele]) {
      expect(detacherMursToituresSupprimees(m, apres)).toBe(apres);
      expect(mursLiesToiture(apres, toit)).toEqual([mur]);
    }
  });
  it("sous une toiture mise dans un groupe, le mur ne se scinde ni ne se joint", () => {
    const { m, mur, toit, groupe } = sousToit();
    const groupee = grouper(m, [groupe], { genre: "groupe" }).modele;
    expect(scinderMur(groupee, mur, 3)).toEqual({ ok: false, erreur: "modifie" });
    const suite = ok(poserMurs(groupee, [[v3(0.3, 7, 0), v3(0.3, 9, 0)]], { reference: "axe", epaisseur: 0.2, hauteur: 4 }));
    expect(joindreMurs(suite.modele, mur, suite.ids[0]!).ok).toBe(false);
    expect(mursLiesToiture(suite.modele, toit)).toEqual([mur]);
  });
  it("toiture rangée dans un groupe, même d'un groupe : scinder et joindre refusent encore ; le groupe supprimé, le mur se scinde", () => {
    const { m, mur, groupe } = sousToit();
    const suite = ok(poserMurs(m, [[v3(0.3, 7, 0), v3(0.3, 9, 0)]], { reference: "axe", epaisseur: 0.2, hauteur: 4 }));
    const un = grouper(suite.modele, [groupe], { genre: "groupe" });
    const deux = grouper(un.modele, [un.occurrence], { genre: "groupe" });
    for (const range of [un, deux]) {
      expect(scinderMur(range.modele, mur, 3)).toEqual({ ok: false, erreur: "modifie" });
      expect(joindreMurs(range.modele, mur, suite.ids[0]!).ok).toBe(false);
      expect(scinderMur(effacerEntites(range.modele, [range.occurrence]).modele, mur, 3).ok).toBe(true);
    }
  });
  it("toiture éclatée : ses faces ne sont plus une toiture, le premier « Scinder » rend sa hauteur au mur", () => {
    const { m, mur, groupe } = sousToit();
    const r = ok(scinderMur(eclater(m, groupe).modele, mur, 3));
    expect(Object.values(r.modele.annotations!.murs!).every((w) => !w.profilToiture)).toBe(true);
  });
  it("un mur verrouillé reste tel quel, il est nommé, et se scinde une fois déverrouillé", () => {
    const { m, mur, groupe } = sousToit();
    const o = m.annotations!.murs![mur]!.occurrence;
    const verrouille = verrouillerOccurrences(m, [o], true).modele, efface = effacerEntites(verrouille, [groupe]).modele;
    expect(detacherMursToituresSupprimees(verrouille, efface)).toBe(efface);
    expect(mursVerrouillesLaisses(verrouille, efface)).toEqual([mur]);
    expect(scinderMur(efface, mur, 3)).toEqual({ ok: false, erreur: "mur-verrouille", mur });
    const libre = verrouillerOccurrences(efface, [o], false).modele;
    const r = ok(scinderMur(libre, mur, 3));
    expect(Object.values(r.modele.annotations!.murs!).every((w) => !w.profilToiture)).toBe(true);
  });
  it("un dessin où la toiture était déjà supprimée : le mur se scinde et se joint, sans rien changer à l'ouverture", () => {
    const { m, mur, groupe } = sousToit();
    const ancien = effacerEntites(m, [groupe]).modele;
    expect(detacherMursToituresSupprimees(ancien, ancien)).toBe(ancien);
    const suite = ok(poserMurs(ancien, [[v3(0.3, 7, 0), v3(0.3, 9, 0)]], { reference: "axe", epaisseur: 0.2, hauteur: 4 }));
    expect(joindreMurs(suite.modele, mur, suite.ids[0]!).ok).toBe(true);
    expect(scinderMur(ancien, mur, 3).ok).toBe(true);
  });
  it("supprimée dans une variante, la toiture de la base n'est que masquée : le mur la garde", () => {
    const { m, mur, toit, groupe } = sousToit();
    const v = ok(creerVariante(m, "A"));
    const actif = ok(activerVariante(v.modele, v.id)).modele;
    const apres = suivreVariante(actif, effacerEntites(actif, [groupe]).modele);
    expect(apres.racine.occurrences[groupe]).toBeDefined();
    expect(detacherMursToituresSupprimees(actif, apres)).toBe(apres);
    expect(mursLiesToiture(apres, toit)).toEqual([mur]);
  });
});
