import { describe, expect, it } from "vitest";
import { detecterMursScan, poserPropositionScan, seuilOtsu, type ImageGrise, type PropositionScan } from "./murs-scan.js";
import { modeleVide } from "./geometrie-libre.js";
import { importerFond, type Fond } from "./fonds.js";
import { mursDuModele } from "./murs.js";
import { modifierAnnotations } from "./geometrie-libre.js";

/** Image blanche de L × H px ; `noir(x0, y0, x1, y1)` remplit un rectangle (bornes comprises). */
function image(L: number, H: number) {
  const gris = new Uint8Array(L * H).fill(250);
  const noir = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) gris[y * L + x] = 20;
  };
  return { img: { largeur: L, hauteur: H, gris } as ImageGrise, noir };
}

const R = { epaisseurMin: 0.08, epaisseurMax: 0.5, longueurMin: 0.5 };
const E = 0.02; // 2 cm par pixel
const resume = (p: PropositionScan) => ({ e: p.epaisseur, l: Math.round(p.longueur * 100) / 100, baies: p.baies.map((b) => `${b.genre} ${b.largeur.toFixed(2)} à ${b.distance.toFixed(2)}`) });

/**
 * Plan poché : rectangle de 10 × 8 m hors tout (murs de 0,30 m = 15 px), cloison de 0,10 m (5 px) au milieu, porte de
 * 0,90 m dans le mur du bas, fenêtre de 1,60 m dans le mur du haut (un trait fin de vitrage), 20 px de marge.
 */
function planPoche() {
  const { img, noir } = image(540, 440);
  const o = 20;
  const X = (m: number) => o + Math.round(m / E);
  noir(X(0), X(0), X(10) - 1, X(0.3) - 1); // haut (fenêtre plus bas)
  noir(X(0), X(7.7), X(10) - 1, X(8) - 1); // bas
  noir(X(0), X(0), X(0.3) - 1, X(8) - 1); // gauche
  noir(X(9.7), X(0), X(10) - 1, X(8) - 1); // droite
  noir(X(4.95), X(0.3), X(5.05) - 1, X(7.7) - 1); // cloison
  // Porte : 0,90 m à 2 m du bord gauche (papier).
  for (let y = X(7.7); y < X(8); y++) for (let x = X(2); x < X(2.9); x++) img.gris[y * 540 + x] = 250;
  // Fenêtre : 1,60 m à 6 m, un trait fin de vitrage au milieu de l'épaisseur.
  for (let y = X(0); y < X(0.3); y++) for (let x = X(6); x < X(7.6); x++) img.gris[y * 540 + x] = 250;
  noir(X(6), X(0.15), X(7.6) - 1, X(0.15));
  return img;
}

describe("murs depuis un plan scanné (cas 4, lot C1, suite point 5b)", () => {
  it("seuil d'Otsu entre trait et papier ; image d'un seul ton : pas de seuil", () => {
    const s = seuilOtsu(planPoche().gris);
    expect(s).not.toBeNull();
    expect(s!).toBeGreaterThanOrEqual(20);
    expect(s!).toBeLessThan(250);
    expect(seuilOtsu(new Uint8Array(100).fill(200))).toBeNull();
  });

  it("plan poché : 4 murs de 0,30 m d'axe en axe, une cloison de 0,10 m ; porte et fenêtre relevées", () => {
    const r = detecterMursScan(planPoche(), E, R);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const p = r.propositions.map(resume);
    expect(p).toHaveLength(5);
    // Murs extérieurs : 10 − 0,30 = 9,70 m et 8 − 0,30 = 7,70 m d'axe en axe.
    const ext = p.filter((x) => x.e === 0.3).map((x) => x.l).sort();
    expect(ext).toHaveLength(4);
    // Au pixel près (2 cm).
    [7.7, 7.7, 9.7, 9.7].forEach((l, i) => expect(Math.abs(ext[i]! - l)).toBeLessThanOrEqual(0.02));
    const cloison = p.find((x) => x.e === 0.1)!;
    expect(cloison.l).toBeCloseTo(7.7, 1);
    const baies = p.flatMap((x) => x.baies).sort();
    expect(baies).toEqual(["fenetre 1.60 à 5.85", "porte 0.90 à 1.85"]);
    for (const x of r.propositions) expect(x.ecart).toBeLessThan(0.005);
    expect(r.propositions.map((x) => x.id)).toEqual(["m1", "m2", "m3", "m4", "m5"]);
  });

  it("plan au trait : paires de traits fins, épaisseur hors tout, jonction en T sans baie", () => {
    const { img, noir } = image(540, 440);
    const o = 20;
    const X = (m: number) => o + Math.round(m / E);
    const cadre = (a: number, b: number, c: number, d: number) => {
      noir(X(a), X(b), X(c), X(b) + 1);
      noir(X(a), X(d), X(c), X(d) + 1);
      noir(X(a), X(b), X(a) + 1, X(d));
      noir(X(c), X(b), X(c) + 1, X(d) + 1);
    };
    // Mur de 0,30 m : traits de 2 px, extérieur 0..10 × 0..8, intérieur coupé par une cloison au trait en x = 5.
    cadre(0, 0, 10, 8);
    noir(X(0.3) - 2, X(0.3) - 2, X(4.95), X(0.3) - 1); // intérieur haut gauche
    noir(X(5.05), X(0.3) - 2, X(9.7) + 1, X(0.3) - 1); // intérieur haut droit
    noir(X(0.3) - 2, X(7.7), X(9.7) + 1, X(7.7) + 1); // intérieur bas
    noir(X(0.3) - 2, X(0.3) - 2, X(0.3) - 1, X(7.7) + 1); // intérieur gauche
    noir(X(9.7), X(0.3) - 2, X(9.7) + 1, X(7.7) + 1); // intérieur droit
    noir(X(4.95), X(0.3) - 2, X(4.95) + 1, X(7.7)); // cloison, trait gauche
    noir(X(5.05), X(0.3) - 2, X(5.05) + 1, X(7.7)); // cloison, trait droit
    const r = detecterMursScan(img, E, R);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const p = r.propositions.map(resume);
    const ext = p.filter((x) => x.e >= 0.29 && x.e <= 0.35);
    expect(ext).toHaveLength(4);
    expect(ext.every((x) => x.baies.length === 0)).toBe(true);
    expect(p.some((x) => x.e >= 0.1 && x.e <= 0.15 && x.l > 7)).toBe(true);
  });

  it("refus : réglage illisible, image d'un seul ton, rien de trouvé", () => {
    expect(detecterMursScan(planPoche(), E, { ...R, epaisseurMax: 0.05 })).toMatchObject({ ok: false, erreur: "reglage" });
    expect(detecterMursScan({ largeur: 10, hauteur: 10, gris: new Uint8Array(100).fill(255) }, E, R)).toMatchObject({ ok: false, erreur: "contraste" });
    const { img, noir } = image(100, 100);
    noir(10, 10, 12, 12);
    expect(detecterMursScan(img, E, R)).toMatchObject({ ok: false, erreur: "aucun" });
  });

  it("accepter une proposition : un mur à l'altitude du fond, épaisseur relevée, baie posée ; fond non calé refusé", () => {
    const img = planPoche();
    const r = detecterMursScan(img, E, R);
    if (!r.ok) throw new Error("détection");
    const f = importerFond(modeleVide(), { nom: "releve.png", image: "data:image/png;base64,AAAA", largeurPx: 540, hauteurPx: 440, altitude: 0 });
    if (!f.ok) throw new Error(f.erreur);
    const q = { hauteur: 2.5, baie: { hauteur: 1.35, allege: 0.95, vantaux: 2 as const }, niveau: null };
    expect(poserPropositionScan(f.modele, f.id, r.propositions[0]!, q)).toMatchObject({ ok: false, erreur: "non-cale" });
    const cale = modifierAnnotations(f.modele, (a) => {
      const x = a.fonds[f.id]! as Fond;
      a.fonds[f.id] = { ...x, cale: true, pose: { echelle: E, rotation: 0, x: 0, y: 0 } };
    }).modele;
    const avecPorte = r.propositions.find((x) => x.baies.some((b) => b.genre === "porte"))!;
    const a = poserPropositionScan(cale, f.id, avecPorte, q);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    const murs = mursDuModele(a.modele);
    expect(murs).toHaveLength(1);
    expect(murs[0]!.epaisseur).toBe(0.3);
    expect(murs[0]!.hauteur).toBe(2.5);
    expect(murs[0]!.axe[0]!.z).toBe(0);
    const b = murs[0]!.baies![0]!;
    expect(b.genre).toBe("porte");
    expect(b.largeur).toBeCloseTo(0.9, 6);
    expect(b.allege).toBe(0);
    expect(b.hauteur).toBeCloseTo(2.3, 6);
  });
});
