/**
 * F02, lot 4 « Pousser/Tirer et Épaissir étendus » (point 80, 30 novembre 2026) : dépouille, direction imposée, normale
 * moyenne, nappes jointives, refus motivés sans rien modifier.
 */
import { describe, expect, it } from "vitest";
import { type Id, type Modele, adoucirAretes, ajouterFaceContour, ajouterRectangle, contexte, estSolide, grouper, modeleVide, volume } from "./geometrie-libre.js";
import {
  ERREUR_DEPOUILLE_MOYENNE,
  ERREUR_DEPOUILLE_NAPPE,
  ERREUR_DEPOUILLE_TROP,
  ERREUR_DIRECTION_PARALLELE,
  ErreurPousserEtendu,
  epaissirEtendu,
  facesAdoucies,
  lireDepouille,
  pousserClassique,
  pousserEtendu,
} from "./pousser-etendu-f02.js";
import { boite, clicVers, partie, saisie, survolVers } from "./outils/essais-modification.js";
import { machinePousserTirer } from "./outils/pousser-tirer.js";
import { machineEpaissir } from "./outils/epaissir.js";
import { type Vec3, v3 } from "./vecteur.js";

const R = (r: Partial<{ depouille: number; direction: "normale" | "x" | "y" | "z" | "moyenne" }> = {}) => ({ depouille: 0, direction: "normale" as const, ...r });
const faceA = (m: Modele, test: (n: Vec3, pts: Vec3[]) => boolean): Id => {
  const c = contexte(m);
  const f = Object.values(c.faces).find((x) => test(x.normale, x.exterieur.map((s) => c.sommets[s]!.position)));
  if (!f) throw new Error("face introuvable");
  return f.id;
};
const sommetsZ = (m: Modele, z: number): Vec3[] =>
  Object.values(contexte(m).sommets)
    .map((s) => s.position)
    .filter((p) => Math.abs(p.z - z) < 1e-9)
    .sort((a, b) => a.x - b.x || a.y - b.y);
/** Volume du tout, regroupé (solide fermé exigé). */
function volumeTotal(m: Modele): number | null {
  const c = contexte(m);
  const g = grouper(m, [...Object.keys(c.faces), ...Object.keys(c.aretes)]);
  return estSolide(g.modele, g.occurrence) ? volume(g.modele, g.occurrence) : null;
}
const rect = (x0: number, y0: number, a: number, b: number): Modele => ajouterRectangle(modeleVide(), v3(x0, y0, 0), v3(a, 0, 0), v3(0, b, 0)).modele;

describe("F02 lot 4 — dépouille", () => {
  it("face isolée 3 × 2 tirée de 1,20 m à 10° : dessus rétréci de 1,20 · tan 10° de chaque côté, tronc de pyramide fermé", () => {
    const m = rect(0, 0, 3, 2);
    const f = Object.keys(contexte(m).faces)[0]!;
    const r = pousserEtendu(m, [f], [1.2], R({ depouille: 10 }));
    const d = 1.2 * Math.tan((10 * Math.PI) / 180);
    const haut = sommetsZ(r.modele, 1.2);
    expect(haut).toHaveLength(4);
    expect(haut[0]!.x).toBeCloseTo(d, 9);
    expect(haut[0]!.y).toBeCloseTo(d, 9);
    expect(haut[3]!.x).toBeCloseTo(3 - d, 9);
    expect(haut[3]!.y).toBeCloseTo(2 - d, 9);
    // Prismatoïde : h/6 (B + b + 4 M), M = section à mi-hauteur.
    expect(volumeTotal(r.modele)).toBeCloseTo((1.2 / 6) * (6 + (3 - 2 * d) * (2 - 2 * d) + 4 * (3 - d) * (2 - d)), 6);
    expect(Object.keys(contexte(r.modele).faces)).toHaveLength(6);
  });

  it("angle négatif : les parois évasent", () => {
    const m = rect(0, 0, 3, 2);
    const f = Object.keys(contexte(m).faces)[0]!;
    const r = pousserEtendu(m, [f], [1], R({ depouille: -5 }));
    const haut = sommetsZ(r.modele, 1);
    expect(haut[0]!.x).toBeCloseTo(-Math.tan((5 * Math.PI) / 180), 9);
  });

  it("dessus d'une boîte tiré avec dépouille : parois neuves inclinées, le reste intact, solide fermé", () => {
    const m = boite(2, 2, 1);
    const dessus = faceA(m, (n) => n.z > 0.5);
    const r = pousserEtendu(m, [dessus], [0.5], R({ depouille: 20 }));
    const d = 0.5 * Math.tan((20 * Math.PI) / 180);
    expect(sommetsZ(r.modele, 1.5)[0]!.x).toBeCloseTo(d, 9);
    expect(sommetsZ(r.modele, 1)).toHaveLength(4);
    expect(contexte(r.modele).faces[dessus]).toBeDefined();
    const b = (2 - 2 * d) ** 2;
    expect(volumeTotal(r.modele)).toBeCloseTo(4 + (0.5 / 3) * (4 + b + Math.sqrt(4 * b)), 6);
  });

  it("creuser avec dépouille (distance négative) : la poche se resserre vers le fond, solide fermé", () => {
    const m = boite(2, 2, 1);
    const dessus = faceA(m, (n) => n.z > 0.5);
    const r = pousserEtendu(m, [dessus], [-0.5], R({ depouille: 20 }));
    const d = 0.5 * Math.tan((20 * Math.PI) / 180);
    expect(sommetsZ(r.modele, 0.5)[0]!.x).toBeCloseTo(d, 9);
    const b = (2 - 2 * d) ** 2;
    expect(volumeTotal(r.modele)).toBeCloseTo(4 - (0.5 / 3) * (4 + b + Math.sqrt(4 * b)), 6);
  });

  it("refus motivé : dépouille trop forte (les parois se croiseraient) — angle maximal donné, rien n'est modifié", () => {
    const m = rect(0, 0, 3, 2);
    const f = Object.keys(contexte(m).faces)[0]!;
    // Le dessus 3 × 2 disparaît quand 1,2 · tan α = 1 : α = 39,8°.
    const max = (Math.atan(1 / 1.2) * 180) / Math.PI;
    expect(() => pousserEtendu(m, [f], [1.2], R({ depouille: 45 }))).toThrow(ERREUR_DEPOUILLE_TROP(1.2, max));
    expect(ERREUR_DEPOUILLE_TROP(1.2, max)).toBe("Dépouille trop forte : à 1,20 m, les parois se croiseraient au-delà de 39,8°. Tapez un angle plus faible.");
  });

  it("dépouille avec normale moyenne, ou sur des faces jointives : refus motivés", () => {
    const m = boite(1, 1, 1);
    const c = contexte(m);
    const deux = Object.values(c.faces).filter((f) => f.normale.z > 0.5 || f.normale.x > 0.5).map((f) => f.id);
    expect(() => pousserEtendu(m, deux, [0.2], R({ depouille: 5, direction: "moyenne" }))).toThrow(ERREUR_DEPOUILLE_MOYENNE);
    expect(() => pousserEtendu(m, deux, [0.2], R({ depouille: 5 }))).toThrow(ERREUR_DEPOUILLE_NAPPE);
    expect(() => pousserEtendu(m, deux, [0.2], R({ depouille: 5 }))).toThrow(ErreurPousserEtendu);
  });

  it("saisie de la dépouille : degrés, virgule, signe ; hors de ]-90 ; 90[ refusée", () => {
    expect(lireDepouille("10")).toBe(10);
    expect(lireDepouille("-5,5")).toBe(-5.5);
    expect(lireDepouille("12°")).toBe(12);
    expect(lireDepouille("")).toBe(0);
    expect(lireDepouille("90")).toBeNull();
    expect(lireDepouille("abc")).toBeNull();
  });
});

describe("F02 lot 4 — direction imposée et pousser multiple", () => {
  it("trois faces dont une en pente, selon le bleu (Z) : toutes montent de 0,80 m à la verticale", () => {
    let m = rect(0, 0, 1.2, 1.2);
    m = ajouterFaceContour(m, [v3(2.2, 0, 0), v3(3.4, 0, 0), v3(3.4, 1.2, 0.6), v3(2.2, 1.2, 0.6)], v3(0, -0.6, 1.2)).modele;
    m = ajouterRectangle(m, v3(4.4, 0, 0), v3(1.2, 0, 0), v3(0, 1.2, 0)).modele;
    const faces = Object.keys(contexte(m).faces);
    expect(faces).toHaveLength(3);
    const r = pousserEtendu(m, faces, [0.8], R({ direction: "z" }));
    const ps = Object.values(contexte(r.modele).sommets).map((s) => s.position);
    for (const p of [v3(0, 0, 0.8), v3(1.2, 1.2, 0.8), v3(2.2, 0, 0.8), v3(3.4, 1.2, 1.4), v3(5.6, 1.2, 0.8)]) {
      expect(ps.some((q) => Math.abs(q.x - p.x) + Math.abs(q.y - p.y) + Math.abs(q.z - p.z) < 1e-9), JSON.stringify(p)).toBe(true);
    }
    // Pente poussée à la verticale : prisme oblique de base 1,2 × 1,2 (projetée) et de hauteur 0,8.
    expect(volumeTotal(r.modele)).toBeCloseTo(3 * 1.2 * 1.2 * 0.8, 6);
  });

  it("faces jointives selon le rouge (X) : une seule nappe, sans paroi entre elles", () => {
    const m = boite(1, 1, 1);
    const est = faceA(m, (n) => n.x > 0.5);
    const r = pousserEtendu(m, [est], [0.5], R({ direction: "x" }));
    // Axe parallèle à la normale : le pousser d'aujourd'hui (prolonge les murs, 6 faces).
    expect(pousserClassique(m, [est], R({ direction: "x" }))).toBe(true);
    expect(Object.keys(contexte(r.modele).faces)).toHaveLength(6);
    expect(volumeTotal(r.modele)).toBeCloseTo(1.5, 9);
  });

  it("refus motivé : direction parallèle à une face poussée — rien n'est modifié", () => {
    const m = boite(1, 1, 1);
    const dessus = faceA(m, (n) => n.z > 0.5);
    expect(() => pousserEtendu(m, [dessus], [0.5], R({ direction: "x" }))).toThrow(ERREUR_DIRECTION_PARALLELE);
  });

  it("face en pente d'un toit poussée selon Z : solide fermé, volume ajouté = aire projetée × hauteur", () => {
    // Prisme triangulaire (toit à un pan) : base 2 × 1, pan de z = 1 (y = 0) à z = 0 (y = 1)... on le construit en boîte puis
    // on pousse le pan supérieur d'une boîte rabotée : ici la face supérieure inclinée d'un coin.
    let m = modeleVide();
    const A = v3(0, 0, 0), B = v3(2, 0, 0), C = v3(2, 1, 0), D = v3(0, 1, 0), E = v3(0, 0, 1), F = v3(2, 0, 1);
    m = ajouterFaceContour(m, [A, D, C, B], v3(0, 0, -1)).modele;
    m = ajouterFaceContour(m, [A, B, F, E], v3(0, -1, 0)).modele;
    m = ajouterFaceContour(m, [A, E, D], v3(-1, 0, 0)).modele;
    m = ajouterFaceContour(m, [B, C, F], v3(1, 0, 0)).modele;
    m = ajouterFaceContour(m, [E, F, C, D], v3(0, 1, 1)).modele;
    const pan = faceA(m, (n) => n.y > 0.1 && n.z > 0.1);
    expect(volumeTotal(m)).toBeCloseTo(1, 9);
    const r = pousserEtendu(m, [pan], [0.3], R({ direction: "z" }));
    expect(volumeTotal(r.modele)).toBeCloseTo(1 + 2 * 1 * 0.3, 6);
  });
});

describe("F02 lot 4 — normale moyenne", () => {
  /** Quart de cylindre de 4 facettes (rayon 1,5, longueur 2,4) reliées par des arêtes adoucies. */
  function arc(): { m: Modele; faces: Id[]; pts: [number, number][] } {
    const N = 4;
    const pts = Array.from({ length: N + 1 }, (_, i) => {
      const a = (Math.PI / 2) * (i / N);
      return [1.5 * Math.cos(a), 1.5 * Math.sin(a)] as [number, number];
    });
    let m = modeleVide();
    for (let i = 0; i < N; i++) {
      const [x0, z0] = pts[i]!;
      const [x1, z1] = pts[i + 1]!;
      m = ajouterFaceContour(m, [v3(x0, 0, z0), v3(x1, 0, z1), v3(x1, 2.4, z1), v3(x0, 2.4, z0)], v3((x0 + x1) / 2, 0, (z0 + z1) / 2)).modele;
    }
    const c = contexte(m);
    const internes = Object.values(c.aretes).filter((a) => {
      const p = c.sommets[a.a]!.position;
      const q = c.sommets[a.b]!.position;
      return Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.z - q.z) < 1e-9 && p.x > 1e-9 && p.z > 1e-9;
    });
    m = adoucirAretes(m, internes.map((a) => a.id), true).modele;
    return { m, faces: Object.keys(contexte(m).faces), pts };
  }

  it("faces reliées par des arêtes adoucies : normale moyenne d'office", () => {
    const { m, faces } = arc();
    expect(facesAdoucies(m, faces)).toBe(true);
    expect(facesAdoucies(boite(1, 1, 1), Object.keys(boite(1, 1, 1).racine.faces))).toBe(false);
  });

  it("chaque sommet part selon la moyenne des normales de ses faces : surface décalée jointive, facettes adoucies", () => {
    const { m, faces, pts } = arc();
    const r = pousserEtendu(m, faces, [0.25], R({ direction: "moyenne" }));
    const c = contexte(r.modele);
    const ps = Object.values(c.sommets).map((s) => s.position);
    // Sommet intérieur (45°) : sur le rayon, à 1,5 + 0,25.
    const k = Math.SQRT1_2 * 1.75;
    expect(ps.some((p) => Math.abs(p.x - k) < 1e-9 && Math.abs(p.z - k) < 1e-9 && Math.abs(p.y) < 1e-9)).toBe(true);
    // 4 facettes décalées + 4 d'origine (nappe isolée gardée) + parois : 2 extrémités + 2 × 4 bouts.
    expect(Object.keys(c.faces)).toHaveLength(4 + 4 + 2 + 8);
    expect(Object.values(c.aretes).filter((a) => a.adoucie).length).toBeGreaterThanOrEqual(3 * 2);
    expect(pts).toHaveLength(5);
  });

  it("Épaissir : dépouille et direction imposée, faces d'origine gardées (coque fermée)", () => {
    const m = rect(0, 0, 2, 2);
    const f = Object.keys(contexte(m).faces)[0]!;
    const r = epaissirEtendu(m, [f], [0.4], R({ depouille: 15 }));
    const d = 0.4 * Math.tan((15 * Math.PI) / 180);
    const b = (2 - 2 * d) ** 2;
    expect(volumeTotal(r.modele)).toBeCloseTo((0.4 / 3) * (4 + b + Math.sqrt(4 * b)), 6);
    // Sans dépouille ni axe : l'Épaissir d'aujourd'hui.
    expect(volumeTotal(epaissirEtendu(m, [f], [0.4], R()).modele)).toBeCloseTo(1.6, 9);
  });
});

describe("F02 lot 4 — outils : barre d'options, aperçu, un seul pas", () => {
  it("Pousser/Tirer : groupes Dépouille (champ, °) et Direction, sans raccourci ; 0° et Normale par défaut", () => {
    const p = partie(machinePousserTirer, boite(2, 2, 1), [], ",");
    const o = p.vue().options!;
    const dep = o.find((x) => x.id === "depouille")!;
    expect(dep).toMatchObject({ valeur: "0", valeurs: [], champ: { unite: "°" } });
    const dir = o.find((x) => x.id === "direction")!;
    expect(dir.valeur).toBe("normale");
    expect(dir.valeurs.map((v) => v.id)).toEqual(["normale", "x", "y", "z", "moyenne"]);
    expect(dir.valeurs.every((v) => v.raccourci === undefined)).toBe(true);
    p.configurer("depouille", "abc");
    expect(p.vue().erreur).toContain("Dépouille : tapez un angle");
  });

  it("dépouille 20° : aperçu du dessus rétréci, consigne, un seul pas, correction tapée avec la même dépouille", () => {
    const p = partie(machinePousserTirer, boite(2, 2, 1), [], ",");
    p.configurer("depouille", "20");
    p.jouer(clicVers(v3(1, 1, 1)), survolVers(v3(1, 1, 1.5), v3(1, 0, 0)));
    const v = p.vue();
    expect(v.consigne).toContain("Dépouille 20° : parois inclinées vers l'intérieur");
    expect(v.apercu.faces.length).toBe(1);
    p.jouer(saisie("0,5"));
    expect(p.operations).toEqual(["Pousser/Tirer"]);
    const d = 0.5 * Math.tan((20 * Math.PI) / 180);
    expect(sommetsZ(p.modele, 1.5)[0]!.x).toBeCloseTo(d, 9);
    p.jouer(saisie("0,4"));
    expect(p.operations).toEqual(["Pousser/Tirer (corrigé)"]);
    expect(sommetsZ(p.modele, 1.4)[0]!.x).toBeCloseTo(0.4 * Math.tan((20 * Math.PI) / 180), 9);
  });

  it("refus motivé dit avant de valider, puis à la validation : rien n'est modifié", () => {
    const m = rect(0, 0, 3, 2);
    const p = partie(machinePousserTirer, m, [], ",");
    p.configurer("depouille", "45");
    p.jouer(clicVers(v3(1, 1, 0)), survolVers(v3(1, 1, 1.2), v3(1, 0, 0)));
    p.jouer(saisie("1,2"));
    expect(p.vue().erreur).toContain("Dépouille trop forte : à 1,20 m, les parois se croiseraient au-delà de 39,8°.");
    expect(p.modele).toBe(m);
  });

  it("plusieurs faces selon le bleu (Z) : aperçu de toutes les faces, consigne, une seule opération", () => {
    let m = rect(0, 0, 1.2, 1.2);
    m = ajouterRectangle(m, v3(4.4, 0, 0), v3(1.2, 0, 0), v3(0, 1.2, 0)).modele;
    const faces = Object.keys(contexte(m).faces);
    const p = partie(machinePousserTirer, m, faces, ",");
    p.configurer("direction", "z");
    p.jouer(clicVers(v3(0.6, 0.6, 0)), survolVers(v3(0.6, 0.6, 0.8), v3(1, 0, 0)));
    const v = p.vue();
    expect(v.apercu.faces).toHaveLength(2);
    expect(v.consigne).toContain("2 faces poussées ensemble : aperçu de toutes les faces.");
    expect(v.consigne).toContain("Direction imposée : bleu (Z).");
    expect(p.vue().options!.find((o) => o.id === "etendue")!.valeurs.find((x) => x.id === "face")!.disponible).toBe(false);
    p.jouer(saisie("0,8"));
    expect(p.operations).toEqual(["Pousser/Tirer"]);
    expect(volumeTotal(p.modele)).toBeCloseTo(2 * 1.2 * 1.2 * 0.8, 6);
  });

  it("faces adoucies présélectionnées : « Normale moyenne » d'office", () => {
    let m = modeleVide();
    m = ajouterFaceContour(m, [v3(0, 0, 0), v3(1, 0, 0), v3(1, 1, 0), v3(0, 1, 0)], v3(0, 0, 1)).modele;
    m = ajouterFaceContour(m, [v3(1, 0, 0), v3(2, 0, 0.3), v3(2, 1, 0.3), v3(1, 1, 0)], v3(-0.3, 0, 1)).modele;
    const c = contexte(m);
    const pli = Object.values(c.aretes).find((a) => c.sommets[a.a]!.position.x === 1 && c.sommets[a.b]!.position.x === 1)!;
    m = adoucirAretes(m, [pli.id], true).modele;
    const p = partie(machinePousserTirer, m, Object.keys(contexte(m).faces), ",");
    expect(p.vue().options!.find((o) => o.id === "direction")!.valeur).toBe("normale");
    p.jouer(clicVers(v3(0.5, 0.5, 0)));
    expect(p.vue().options!.find((o) => o.id === "direction")!.valeur).toBe("moyenne");
    p.jouer(saisie("0,2"));
    expect(p.operations).toEqual(["Pousser/Tirer"]);
    // Sommet du pli : parti selon la moyenne des deux normales (surface décalée jointive, sans jour).
    const nm = normalizeV(v3(-0.3 / Math.hypot(0.3, 1), 0, 1 + 1 / Math.hypot(0.3, 1)));
    const att = v3(1 + 0.2 * nm.x, 0, 0.2 * nm.z);
    expect(Object.values(contexte(p.modele).sommets).some((s) => Math.abs(s.position.x - att.x) + Math.abs(s.position.y) + Math.abs(s.position.z - att.z) < 1e-9)).toBe(true);
  });

  it("Épaissir : mêmes groupes (Normale moyenne grisée), dépouille appliquée en un pas", () => {
    const m = rect(0, 0, 2, 2);
    const p = partie(machineEpaissir, m, [], ",");
    const dir = p.vue().options!.find((o) => o.id === "direction")!;
    expect(dir.valeurs.find((v) => v.id === "moyenne")!.disponible).toBe(false);
    p.configurer("depouille", "15");
    p.jouer(clicVers(v3(1, 1, 0)), survolVers(v3(1, 1, 0.4), v3(1, 0, 0)));
    expect(p.vue().apercu.faces).toHaveLength(1);
    p.jouer(saisie("0,4"));
    expect(p.operations).toEqual(["Épaissir"]);
    const d = 0.4 * Math.tan((15 * Math.PI) / 180);
    const b = (2 - 2 * d) ** 2;
    expect(volumeTotal(p.modele)).toBeCloseTo((0.4 / 3) * (4 + b + Math.sqrt(4 * b)), 6);
  });
});

function normalizeV(v: Vec3): Vec3 {
  const l = Math.hypot(v.x, v.y, v.z);
  return v3(v.x / l, v.y / l, v.z / l);
}
