import { describe, expect, it } from "vitest";
import { directionSoleilLecteur, eclairageLecteur } from "./lecteur-presentation.js";
import { eclairageDePresentation, eclairageDuCalcul, eclairementDuPixel, echelleDeLumiere, expositionEntre, lumiereDeLaScene, pixelsDeLumiere, poserLumiere, surfacesDeLumiere } from "./lumiere-gltf.js";
import { expositionDeVue, type CarteLumiere, type ReglagesLumiere, type SurfaceLumiere, SceneTropGrande, calculerLumiere, pasDeLumiere, preparerLumiere } from "./lumiere-scene.js";
import { ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { decomposerGlb, glbDeScene, lireAccesseurs, preparerScenePresentation } from "./scene-presentation.js";
import { v3 } from "./vecteur.js";

type V3 = readonly [number, number, number];
/** Boîte en repère glTF (Y en haut), faces vers le dehors. */
function boite([x0, y0, z0]: V3, [x1, y1, z1]: V3, couleur: V3 = [0.8, 0.8, 0.8], opacite = 1): SurfaceLumiere {
  const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const faces = [[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [7, 6, 2, 3], [0, 1, 5, 4]];
  const positions: number[] = [], indices: number[] = [];
  faces.forEach((s, k) => {
    for (const i of s) positions.push(...c[i]!);
    indices.push(4 * k, 4 * k + 1, 4 * k + 2, 4 * k, 4 * k + 2, 4 * k + 3);
  });
  return { positions, indices, couleur, opacite };
}
/** Pièce de 6 m sur 6, haute de 3 : une baie de 2 m au milieu du mur sud (z = 6), vitrée ou non. */
function piece(o: { baie?: boolean; vitre?: number; mur?: V3 } = {}): SurfaceLumiere[] {
  const mur = o.mur ?? [0.8, 0.8, 0.8];
  const sud = o.baie === false ? [boite([0, 0, 6], [6, 3, 6.2], mur)] : [boite([0, 0, 6], [2, 3, 6.2], mur), boite([4, 0, 6], [6, 3, 6.2], mur), boite([2, 2.5, 6], [4, 3, 6.2], mur)];
  return [boite([0, -0.2, 0], [6, 0, 6]), boite([0, 3, 0], [6, 3.2, 6]), boite([-0.2, 0, 0], [0, 3, 6], mur), boite([6, 0, 0], [6.2, 3, 6], mur), boite([0, 0, -0.2], [6, 3, 0], mur), ...sud, ...(o.vitre === undefined ? [] : [boite([2, 0, 6.08], [4, 2.5, 6.1], [1, 1, 1], o.vitre)])];
}
const JOUR: ReglagesLumiere = { pas: 0.5, rayons: 48, rebonds: 3, ciel: { haut: [1.5, 1.5, 1.5], bas: [0.2, 0.2, 0.2] }, soleil: { vers: [0, 0.5, 0.87], eclairement: [2.6, 2.5, 2.3] } };
/** Vert (≈ luminance) d'une surface de la carte, moyenne ou point par point. */
const lues = (c: CarteLumiere, k: number, choix: (i: number) => boolean = () => true) => {
  const p = c.pieces[k]!, r: number[] = [];
  p.origine.forEach((o, i) => choix(o) && r.push(c.valeurs[3 * (Math.floor(p.uv[2 * i + 1]!) * c.largeur + Math.floor(p.uv[2 * i]!)) + 1]!));
  return r.reduce((a, b) => a + b, 0) / r.length;
};
/** Dessus d'une boîte : sommets 16 à 19 ; z croissant = vers la baie. */
const dessus = (i: number) => i >= 16 && i < 20;

describe("lumière des pièces (X-357)", () => {
  it("la même scène donne la même carte, quel que soit le découpage du calcul", () => {
    const s = piece(), entiere = calculerLumiere(s, JOUR);
    const k = preparerLumiere(s, JOUR);
    const parts = (f: (de: number, a: number) => Float32Array) => {
      const r = new Float32Array(3 * k.cases);
      for (let de = 0; de < k.cases; de += 97) r.set(f(de, Math.min(k.cases, de + 97)), 3 * de);
      k.reunir(r);
      return r;
    };
    const soleil = parts((a, b) => k.direct(a, b));
    let avant: Float32Array = new Float32Array(3 * k.cases);
    for (let n = 0; n < k.passes; n++) avant = parts((a, b) => k.passe(n, avant, soleil, a, b));
    const decoupee = k.terminer(avant, soleil);
    expect(Buffer.from(decoupee.valeurs.buffer).equals(Buffer.from(entiere.valeurs.buffer))).toBe(true);
    expect(Math.min(...entiere.valeurs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...entiere.valeurs)).toBeLessThan(10);
  });

  it("une pièce fermée reste noire, une baie l'éclaire, une vitre laisse passer, un panneau opaque non", () => {
    const sol = (s: SurfaceLumiere[]) => lues(calculerLumiere(s, JOUR), 0, dessus);
    const ouverte = sol(piece());
    expect(sol(piece({ baie: false }))).toBeLessThan(0.02 * ouverte);
    expect(sol(piece({ vitre: 0.2 }))).toBeGreaterThan(0.4 * ouverte);
    expect(sol(piece({ vitre: 1 }))).toBeLessThan(0.05 * ouverte);
  });

  it("le dehors reçoit plus que le dedans, et la vue du dedans s'expose plus", () => {
    const c = calculerLumiere(piece(), { ...JOUR, vues: [{ position: [3, 1.6, 1], cible: [3, 1.5, 5], champ: 60 }, { position: [3, 10, 20], cible: [3, 1, 3], champ: 45 }] });
    expect(lues(c, 1, dessus)).toBeGreaterThan(2 * lues(c, 0, dessus));
    expect(c.expositions[0]).toBeGreaterThan(c.expositions[1]!);
    expect(c.expositions[1]).toBeGreaterThanOrEqual(1);
  });

  it("exposition : une pièce très sombre s'éclaire sans rattraper les autres, une large place au soleil borne la vue", () => {
    const vue = (l: number, soleil = 0) => Array.from({ length: 100 }, (_, i) => (i < soleil ? 0.3 : l));
    expect(expositionDeVue([])).toBe(1);
    expect(expositionDeVue(vue(0.5))).toBe(1);
    expect(expositionDeVue(vue(0.04))).toBeCloseTo(10, 6);
    expect(expositionDeVue(vue(0.00625))).toBeCloseTo(32, 6);
    expect(expositionDeVue(vue(0.001)) * 0.001).toBeLessThan(expositionDeVue(vue(0.00625)) * 0.00625);
    // Des taches de soleil ne changent rien ; un sol au soleil, si.
    expect(expositionDeVue(vue(0.016, 10))).toBeGreaterThan(16);
    expect(expositionDeVue(vue(0.016, 30))).toBeCloseTo(5, 6);
  });

  it("un mur coloré ne teinte les voisins que faiblement : la matière choisie reste reconnaissable", () => {
    const c = calculerLumiere(piece({ mur: [0.8, 0.25, 0.1] }), { ...JOUR, ciel: { haut: [1.5, 1.5, 1.5], bas: [1.5, 1.5, 1.5] }, soleil: null });
    const p = c.pieces[0]!;
    p.origine.forEach((o, i) => {
      if (!dessus(o)) return;
      const q = 3 * (Math.floor(p.uv[2 * i + 1]!) * c.largeur + Math.floor(p.uv[2 * i]!));
      expect(c.valeurs[q + 2]! / c.valeurs[q]!).toBeGreaterThan(0.6);
    });
  });

  it("finesse bornée : le pas grandit avec le projet, un projet démesuré est refusé en clair", () => {
    expect(pasDeLumiere([boite([0, 0, 0], [2, 2, 2])])).toBe(0.25);
    expect(pasDeLumiere([boite([0, 0, 0], [200, 10, 200])])).toBeGreaterThan(0.5);
    expect(() => preparerLumiere([boite([0, 0, 0], [3000, 1, 3000])], { ...JOUR, pas: 0.25 })).toThrow(SceneTropGrande);
  });

  it("la finesse vient des pièces : un terrain de 300 m porte ombre sans élargir leurs cases, ni tourner la grille", () => {
    const maison = piece(), sol: SurfaceLumiere = { ...boite([-150, -1, -150], [150, -0.3, 150]), alentours: true };
    // Un voisin en biais, bien plus long que la maison.
    const voisin: SurfaceLumiere = { positions: [-60, 0, 20, 60, 0, 50, 60, 30, 50, -60, 30, 20], indices: [0, 1, 2, 0, 2, 3], couleur: [0.6, 0.6, 0.6], opacite: 1, alentours: true };
    expect(pasDeLumiere([...maison, sol, voisin])).toBe(pasDeLumiere(maison));
    expect(pasDeLumiere([sol])).toBeGreaterThan(1);
    const r = { ...JOUR, pas: pasDeLumiere(maison) }, seule = preparerLumiere(maison, r), avec = preparerLumiere([...maison, sol, voisin], r);
    expect(avec.cases).toBeLessThan(seule.cases + 40_000);
    const vide = new Float32Array(3 * avec.cases), carte = avec.terminer(vide, vide), carteSeule = seule.terminer(new Float32Array(3 * seule.cases), new Float32Array(3 * seule.cases));
    // Mêmes cases sous chaque triangle de la maison : l'étendue de ses côtés, dans la carte, ne change pas.
    const etendue = (c: CarteLumiere, k: number) => {
      const { indices: t, uv } = c.pieces[k]!;
      return t.reduce((somme, a, i) => { const b = t[i % 3 === 2 ? i - 2 : i + 1]!; return somme + Math.hypot(uv[2 * b]! - uv[2 * a]!, uv[2 * b + 1]! - uv[2 * a + 1]!); }, 0);
    };
    maison.forEach((_, k) => expect(etendue(carte, k)).toBeCloseTo(etendue(carteSeule, k), 3));
  });

  it("l'image garde l'éclairement à 4 % près, du sombre au plein soleil", () => {
    const valeurs = new Float32Array([0, 0, 0, 0.004, 0.004, 0.0038, 0.35, 0.3, 0.22, 2.5, 2.4, 2.2]);
    const c = { largeur: 4, hauteur: 1, valeurs } as CarteLumiere;
    const px = pixelsDeLumiere(c);
    for (let i = 0; i < 4; i++) eclairementDuPixel(px, 4 * i).forEach((x, k) => expect(Math.abs(x - valeurs[3 * i + k]!)).toBeLessThanOrEqual(0.04 * valeurs[3 * i + k]! + 0.002));
  });

  it("écrite dans la scène, elle se relit ; géométrie, sommets et surfaces restent les mêmes", () => {
    let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    m = ajouterRectangle(m, v3(0, 0, 2.5), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const s = preparerScenePresentation(m), surfaces = surfacesDeLumiere(s.complete, s.moyennes);
    const carte = calculerLumiere(surfaces, { ...JOUR, vues: [] });
    const image = { octets: new Uint8Array([137, 80, 78, 71]), type: "image/png" as const };
    const lue = decomposerGlb(glbDeScene(poserLumiere(s.complete, carte, image, "cle")));
    const l = lumiereDeLaScene(lue)!;
    expect(l.lumiere).toMatchObject({ cle: "cle", largeur: carte.largeur, hauteur: carte.hauteur });
    expect([...l.image]).toEqual([...image.octets]);
    expect(lumiereDeLaScene(s.complete)).toBeNull();
    const aires = (x: typeof lue) => surfacesDeLumiere(x, new Map()).reduce((t, f) => {
      for (let i = 0; i < f.indices.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((e) => [0, 1, 2].map((k) => f.positions[3 * f.indices[i + e]! + k]!)) as [number[], number[], number[]];
        const u = b.map((q, k) => q - a[k]!), v = c.map((q, k) => q - a[k]!);
        t += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
      }
      return t;
    }, 0);
    expect(aires(lue)).toBeCloseTo(aires(s.complete), 3);
    // Les coordonnées visent les cases de la carte, au seizième de case.
    const [ex, ey] = echelleDeLumiere(l.lumiere), uv = lireAccesseurs(lue)[lue.json["meshes"][0].primitives[0].attributes.TEXCOORD_1]!;
    expect(ex * carte.largeur * 16).toBeCloseTo(65535);
    expect(ey * carte.hauteur * 16).toBeCloseTo(65535);
    expect(Math.max(...uv)).toBeLessThanOrEqual(Math.max(carte.largeur, carte.hauteur) * 16);
  });

  it("clé d'éclairage : celle du lecteur ; un autre soleil la change, la nuit et le soir ne se calculent pas", () => {
    const midi = { x: 0.2, y: -0.5, z: 0.84 }, cle = eclairageDePresentation(true, midi)!.cle;
    expect(eclairageDuCalcul(eclairageLecteur(true, midi), directionSoleilLecteur(true, midi))!.cle).toBe(cle);
    expect(eclairageDePresentation(true, { x: 0.5, y: -0.4, z: 0.76 })!.cle).not.toBe(cle);
    expect(eclairageDePresentation(true, { x: 1, y: 0, z: 0.03 })).toBeNull();
    expect(eclairageDePresentation(true, null)).toBeNull();
    // Environnement éteint : lumière neutre, qui ne dépend pas du soleil de la vue.
    expect(eclairageDePresentation(false, midi)!.cle).toBe(eclairageDePresentation(false, null)!.cle);
  });

  it("entre deux plans, l'exposition passe en proportion, sans saut", () => {
    expect([0, 0.5, 1, 2].map((p) => expositionEntre([1, 4], 0, p))).toEqual([1, 2, 4, 4]);
    expect(expositionEntre([], 3, 0.5)).toBe(1);
  });
});
