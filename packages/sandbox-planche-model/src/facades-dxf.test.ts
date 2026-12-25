/** (FAA-440) Les quatre façades en DXF : un mètre du bâtiment pour un mètre du fichier, altitude 0 à y = 0. */
import { describe, expect, it } from "vitest";
import { relireDxf } from "./dxf-feuilles.js";
import { facadesEchelleCommune } from "./facades-communes.js";
import { type FacadeDxf, dxfFacadesCommunes } from "./facades-dxf.js";
import { type Modele, ajouterRectangle, ajouterSegment, grouper, modeleVide, modifierAnnotations, pousserTirer, statuerOccurrences } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

/** Boîte de 10 × 6 × 3 m, son coin bas en (0, 0, z). */
function boite(z = 0): Modele {
  const sol = ajouterRectangle(modeleVide(), v3(0, 0, z), v3(10, 0, 0), v3(0, 6, 0)).modele;
  const f = Object.values(sol.racine.faces)[0]!;
  return pousserTirer(sol, f.id, f.normale.z > 0 ? 3 : -3).modele;
}
const nord = (m: Modele, angle: number): Modele =>
  modifierAnnotations(m, (a) => {
    a.reglages = { ...a.reglages!, emplacement: { latitude: 33.5, longitude: -7.6, nord: angle } };
  }).modele;

/** Étendue relue dans le fichier lui-même : codes 10, 20, 11 et 21 de chaque LINE. */
function etendueDuFichier(dxf: string): [number, number, number, number] {
  const l = dxf.split("\n");
  const x: number[] = [], y: number[] = [];
  let entites = false, ligne = false;
  for (let i = 0; i + 1 < l.length; i += 2) {
    const code = l[i]!, v = l[i + 1]!;
    if (code === "2" && v === "ENTITIES") entites = true;
    else if (code === "0") {
      if (v === "ENDSEC") entites = false;
      ligne = entites && v === "LINE";
    } else if (ligne && (code === "10" || code === "11")) x.push(Number(v));
    else if (ligne && (code === "20" || code === "21")) y.push(Number(v));
  }
  return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
}
function facades(m: Modele): readonly FacadeDxf[] {
  const r = dxfFacadesCommunes(m);
  if (!r.ok) throw new Error(r.erreur);
  for (const v of r.vues) {
    const lu = relireDxf(v.dxf);
    expect(lu?.version).toBe("AC1015");
    expect(lu!.entites.LINE).toBeGreaterThan(0);
    expect(v.dxf).toContain("$INSUNITS\n70\n6\n");
    const [x0, x1, y0, y1] = etendueDuFichier(v.dxf);
    for (const [lue, dite] of [[x0, v.etendue.min.x], [x1, v.etendue.max.x], [y0, v.etendue.min.y], [y1, v.etendue.max.y]] as const) expect(lue).toBeCloseTo(dite, 6);
  }
  return r.vues;
}
const etendues = (m: Modele) => facades(m).map((v) => [v.fichier, ...etendueDuFichier(v.dxf)]);

describe("façades en DXF à l'échelle réelle (FAA-440)", () => {
  it("boîte de 10 × 6 × 3 m : étendue exacte sur chaque façade, en mètres, sans recentrage", () => {
    // x va vers la droite de la façade : au nord et à l'ouest, l'origine du dessin est à droite.
    expect(etendues(boite())).toEqual([
      ["axe-+Y.dxf", -10, 0, 0, 3],
      ["axe-+X.dxf", 0, 6, 0, 3],
      ["axe--Y.dxf", 0, 10, 0, 3],
      ["axe--X.dxf", -6, 0, 0, 3],
    ]);
  });

  it("objet posé à 2 m : y commence à 2 sur les quatre", () => {
    for (const [, , , y0, y1] of etendues(boite(2))) expect([y0, y1]).toEqual([2, 5]);
  });

  it("nord déclaré : fichiers nommés par façade ; tourné de 90°, la façade nord montre le petit côté", () => {
    const largeurs = (m: Modele) => facades(m).map((v) => [v.fichier, Math.round((v.etendue.max.x - v.etendue.min.x) * 1e6) / 1e6]);
    expect(largeurs(nord(boite(), 0))).toEqual([["nord.dxf", 10], ["est.dxf", 6], ["sud.dxf", 10], ["ouest.dxf", 6]]);
    expect(largeurs(nord(boite(), 90))).toEqual([["nord.dxf", 6], ["est.dxf", 10], ["sud.dxf", 6], ["ouest.dxf", 10]]);
    // À 30°, la largeur vue est celle de la boîte tournée ; la hauteur ne change pas.
    const biais = facades(nord(boite(), 30));
    expect(biais[0]!.etendue.max.x - biais[0]!.etendue.min.x).toBeCloseTo(10 * Math.cos(Math.PI / 6) + 6 * Math.sin(Math.PI / 6), 9);
    expect(biais.map((v) => [v.etendue.min.y, v.etendue.max.y])).toEqual([[0, 3], [0, 3], [0, 3], [0, 3]].map((c) => c.map((n) => expect.closeTo(n, 9))));
  });

  it("mêmes axes, même repère et mêmes noms que la série à l'échelle du papier, dont les résultats ne changent pas", () => {
    for (const m of [boite(), nord(boite(), 30)]) {
      const papier = facadesEchelleCommune(m, 100), reel = dxfFacadesCommunes(m);
      if (!papier.ok || !reel.ok) throw new Error("refus");
      expect(reel.repere).toBe(papier.facades.repere);
      expect(reel.vues.map((v) => [v.id, v.axeVue, v.fichier.replace(/dxf$/, "svg")])).toEqual(papier.facades.vues.map((v) => [v.id, v.axeVue, v.fichier]));
    }
  });

  it("traits vus seulement, sur le calque de leur statut", () => {
    const m = boite();
    const calques = (x: Modele) => facades(x).map((v) => relireDxf(v.dxf)!.calques.filter((c) => c !== "0"));
    expect(calques(m)).toEqual([["FADI_VU"], ["FADI_VU"], ["FADI_VU"], ["FADI_VU"]]);
    const g = grouper(m, [...Object.keys(m.racine.aretes), ...Object.keys(m.racine.faces)]);
    expect(calques(statuerOccurrences(g.modele, [g.occurrence], "a-demolir").modele)[0]).toEqual(["FADI_VU_A_DEMOLIR"]);
  });

  it("dessin vide, ou une façade sans aucun trait : refus qui nomme les façades, aucun fichier", () => {
    expect(dxfFacadesCommunes(modeleVide())).toEqual({ ok: false, erreur: "vide", facades: ["nord", "est", "sud", "ouest"] });
    // Un seul trait le long de Y : vu en bout depuis le nord et le sud.
    expect(dxfFacadesCommunes(ajouterSegment(modeleVide(), v3(0, 0, 0), v3(0, 4, 0)).modele)).toEqual({ ok: false, erreur: "vide", facades: ["nord", "sud"] });
  });

  it("le modèle n'est pas modifié", () => {
    const m = boite(), avant = JSON.stringify(m);
    dxfFacadesCommunes(m);
    expect(JSON.stringify(m)).toBe(avant);
  });
});
