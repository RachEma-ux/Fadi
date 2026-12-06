import { describe, expect, it } from "vitest";
import { ajouterScenes, appliquerEtatScene } from "./balises-l4.js";
import type { Scene } from "./annotations.js";
import { lireModelePlanche } from "./delta.js";
import { modeleVide, modifierAnnotations } from "./geometrie-libre.js";
import { apercuNomsScenes, apercuPropagationScenes, appliquerNomsScenes, appliquerPropagationScenes } from "./scenes-lots.js";
import { scenesOrdonnees } from "./scenes-liste.js";
import { v3 } from "./vecteur.js";

const camera: Omit<Scene, "id" | "nom"> = {
  position: v3(5, 5, 8), cible: v3(0, 0, 0), projection: "parallele", champDeVision: 50,
};
const relire = (m: ReturnType<typeof modeleVide>) => lireModelePlanche(JSON.parse(JSON.stringify(m)))!;
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
function fixture() {
  const m = modifierAnnotations(modeleVide(), (a) => {
    a.balises.b1 = { id: "b1", nom: "A", couleur: "#ffffff", visible: true };
    a.plansDeCoupe.c1 = { id: "c1", nom: "Coupe", origine: v3(0, 0, 0), normale: v3(0, 0, 1), u: v3(1, 0, 0),
      w: v3(0, 1, 0), demiU: 1, demiW: 1, actif: true, inverse: false };
  }).modele;
  const r = ajouterScenes(m, [
    { ...camera, nom: "Source", ombres: false, soleil: { jour: 180, heure: 14 }, echelle: 50,
      etat: { balisesVisibles: [], plansActifs: ["c1"], masques: ["o1"], style: "filaire" },
      repere: { instantane: { origine: v3(1, 2, 3), x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) }, verrou: true, plan: "xy" } },
    { ...camera, nom: "Façade 2", echelle: 100, ombres: true, position: v3(8, 8, 6),
      etat: { plansActifs: [], masques: [], balisesVisibles: ["b1"], style: "monochrome" } },
    { ...camera, nom: "Caméra seule", position: v3(11, 0, 8), projection: "perspective" },
  ]);
  return { m: r.modele, source: r.extra[0]!, cible: r.extra[1]!, nue: r.extra[2]! };
}

describe("F14.2 : noms en lot", () => {
  it("prépare les noms puis ajoute toutes les scènes en une seule mutation", () => {
    const { m } = fixture();
    const d = { genre: "creer", scenes: [{ ...camera, nom: "A" }, { ...camera, nom: "B" }], motif: "Façade {n} Est", debut: 3 } as const;
    const a = ok(apercuNomsScenes(m, d));
    expect(a.lignes.map((l) => l.apres)).toEqual(["Façade 3 Est", "Façade 4 Est"]);
    expect(scenesOrdonnees(m)).toHaveLength(3);
    const r = ok(appliquerNomsScenes(m, d));
    expect(scenesOrdonnees(relire(r.modele)).slice(-2).map((s) => s.nom)).toEqual(a.lignes.map((l) => l.apres));
    expect(r.ids).toHaveLength(2);
  });

  it("renomme dans l'ordre natif ; une collision normalisée ou une cible disparue ne modifie rien", () => {
    const { m, source, cible, nue } = fixture();
    const refus = apercuNomsScenes(m, { genre: "renommer", cibles: [nue], motif: "FAÇADE {n}", debut: 2 });
    expect(refus).toMatchObject({ ok: false, erreur: "doublon", lignes: [{ doublon: true }] });
    expect(appliquerNomsScenes(m, { genre: "renommer", cibles: [nue, "absente"], motif: "Coupe {n}", debut: 2 })).toEqual({ ok: false, erreur: "absente" });
    expect(appliquerNomsScenes(m, { genre: "renommer", cibles: [nue], motif: "Sans numéro", debut: 2 })).toEqual({ ok: false, erreur: "motif" });
    const r = ok(appliquerNomsScenes(m, { genre: "renommer", cibles: [cible, source], motif: "Coupe {n}", debut: 4 }));
    expect(r.ids).toEqual([source, cible]);
    expect(r.modele.annotations!.scenes![source]).toEqual({ ...m.annotations!.scenes![source], nom: "Coupe 4" });
    expect(r.modele.annotations!.scenes![cible]).toEqual({ ...m.annotations!.scenes![cible], nom: "Coupe 5" });
    expect(r.modele.annotations!.scenes![nue]).toEqual(m.annotations!.scenes![nue]);
  });
});

describe("F14.2 : propagation sélective", () => {
  it("propager le style et les visibilités explicites n'invente pas les données non sélectionnées", () => {
    const { m, source, cible, nue } = fixture();
    const style = ok(appliquerPropagationScenes(m, { source, cibles: [cible, nue], options: ["style"] }));
    const lu = relire(style.modele);
    expect(lu.annotations!.scenes![nue]!.etat).toEqual({ style: "filaire" });
    expect(lu.annotations!.scenes![cible]!.etat).toEqual({ balisesVisibles: ["b1"], plansActifs: [], masques: [], style: "filaire" });
    expect(appliquerEtatScene(lu, lu.annotations!.scenes![nue]!.etat!)).toBe(lu);
    const vides = ok(appliquerPropagationScenes(lu, { source, cibles: [nue], options: ["balises"] }));
    const etat = vides.modele.annotations!.scenes![nue]!.etat!;
    expect(etat).toEqual({ style: "filaire", balisesVisibles: [] });
    const rappele = appliquerEtatScene(vides.modele, etat);
    expect(rappele.annotations!.balises.b1!.visible).toBe(false);
    expect(rappele.annotations!.plansDeCoupe.c1!.actif).toBe(true);
  });

  it("coche indépendamment les réglages ; l'échelle reste indépendante de la caméra et refuse une projection perspective", () => {
    const { m, source, cible, nue } = fixture();
    const d = { source, cibles: [nue, cible], options: ["soleil", "echelle", "repere", "masques"] } as const;
    const a = ok(apercuPropagationScenes(m, d));
    expect(a.lignes).toMatchObject([{ id: cible, echelleNonApplicable: false }, { id: nue, echelleNonApplicable: true }]);
    const r = ok(appliquerPropagationScenes(m, d));
    expect(r.modele.annotations!.scenes![cible]).toMatchObject({ nom: "Façade 2", position: v3(8, 8, 6), echelle: 50, ombres: false, soleil: { jour: 180, heure: 14 },
      repere: { plan: "xy" }, etat: { plansActifs: [], masques: ["o1"], balisesVisibles: ["b1"], style: "monochrome" } });
    expect(r.modele.annotations!.scenes![nue]!.echelle).toBeUndefined();
    expect(r.modele.annotations!.scenes![source]).toEqual(m.annotations!.scenes![source]);
    expect(ok(appliquerPropagationScenes(r.modele, d)).modele).toBe(r.modele);
  });

  it("refuse les cibles disparues et distingue champ non mémorisé d'un champ vide", () => {
    const { m, source, cible, nue } = fixture();
    expect(appliquerPropagationScenes(m, { source, cibles: [source], options: ["camera"] })).toEqual({ ok: false, erreur: "cibles" });
    expect(appliquerPropagationScenes(m, { source, cibles: ["absente"], options: ["camera"] })).toEqual({ ok: false, erreur: "absente" });
    const d = { source: nue, cibles: [cible], options: ["balises"] } as const;
    expect(ok(apercuPropagationScenes(m, d)).lignes[0]).toMatchObject({ changees: [], nonMemorisees: ["balises"] });
    expect(ok(appliquerPropagationScenes(m, d)).modele).toBe(m);
  });
});
